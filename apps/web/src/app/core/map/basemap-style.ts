import { layers, namedFlavor } from '@protomaps/basemaps';
import type { StyleSpecification } from 'maplibre-gl';
import {
  RELIEF_MAX_ZOOM,
  RELIEF_MIN_ZOOM,
  RELIEF_TILE_SIZE,
  RELIEF_TILES_FILE,
} from '@voie-libre/shared';
import {
  PUBLIC_RELIEF_MAX_ZOOM,
  RELIEF_PROTOCOL,
  type ReliefSourceKind,
} from './relief-source';
import { wayLayers } from './way-levels';
import { PALETTE } from './palette';

/** Name of the vector source in the style; the Protomaps layers refer to it. */
export const BASEMAP_SOURCE = 'protomaps';

/** The PMTiles archive of the region, relative to the basemap URL. */
export const BASEMAP_TILES_FILE = 'basemap.pmtiles';

/** Full URL of the PMTiles archive; it is also the key the offline copy is stored under. */
export function basemapTilesUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${BASEMAP_TILES_FILE}`;
}

/** Name of the elevation source and of the hillshade layer drawn from it. */
export const RELIEF_SOURCE = 'relief';
/** How much the ground is raised in 3D: a little over true scale, so that hills read well. */
export const TERRAIN_EXAGGERATION = 1.3;
export const RELIEF_LAYER = 'relief';
/** The hillshade goes under this layer: above the land cover, under water, roads and labels. */
const RELIEF_BEFORE = 'water';

/** Full URL of the archive of elevation tiles (see scripts/build-relief-tiles.ts). */
export function reliefTilesUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${RELIEF_TILES_FILE}`;
}

/** The only external host the map can call, and only when the user turns the aerial photos on. */
export const IMAGERY_HOST = 'data.geopf.fr';
export const IMAGERY_SOURCE = 'imagery';
export const IMAGERY_LAYER = 'imagery';
/** IGN Géoplateforme, layer `ORTHOIMAGERY.ORTHOPHOTOS`: 256 px JPEG tiles, Web Mercator, zooms 6 to 19. */
export const IMAGERY_TILES = `https://${IMAGERY_HOST}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

export interface BasemapStyleOptions {
  /** Draws the hillshade. With the local source, only when the archive of elevation tiles exists. */
  relief?: boolean;
  /** Where the elevations come from; the public terrain tiles unless said otherwise. */
  reliefSource?: ReliefSourceKind;
  /** Draws the ways by how well they suit this profile (`road`, `gravel`, `trail`). */
  ways?: string | null;
  /** Draws the IGN's aerial photos under the roads and the names. Calls an external server. */
  imagery?: boolean;
  /** Raises the ground by the elevation tiles and adds a sky, for a tilted view. Needs `relief`. */
  terrain?: boolean;
}

/**
 * Map style over the local basemap. Tiles, glyphs and sprites all come from `baseUrl`
 * (see scripts/download-basemap.sh), so the map never calls an external domain, unless `imagery`.
 *
 * `language` picks the label names (`name:<language>`, falling back to the local name). Protomaps
 * only generates the label layers when a language is given.
 *
 * With `relief`, a hillshade computed by MapLibre from the local elevation tiles is drawn under
 * the water and the roads (over the photos, when there are some). With `ways`, the roads, tracks
 * and paths are drawn again in three colours by how well they suit the profile, above the roads
 * and under the labels. With `imagery`, the IGN's aerial photos take the place of the basemap's
 * land, water and buildings; the roads and the names stay on top of them.
 */
export function buildBasemapStyle(
  baseUrl: string,
  language: string,
  options: BasemapStyleOptions = {},
): StyleSpecification {
  const base = baseUrl.replace(/\/+$/, '');
  const sources: StyleSpecification['sources'] = {};
  let styleLayers = layers(BASEMAP_SOURCE, namedFlavor('light'), {
    lang: language,
  }) as StyleSpecification['layers'];

  if (options.imagery) {
    sources[IMAGERY_SOURCE] = {
      type: 'raster',
      tiles: [IMAGERY_TILES],
      tileSize: 256,
      minzoom: 6,
      maxzoom: 19,
      // Attribution is shown by the MapView template, translated.
    };
    styleLayers = withImageryLayer(styleLayers);
  }
  if (options.ways) {
    styleLayers = withWayLayers(
      styleLayers,
      wayLayers(BASEMAP_SOURCE, options.ways),
    );
  }
  if (options.relief) {
    sources[RELIEF_SOURCE] =
      (options.reliefSource ?? 'public') === 'public'
        ? {
            type: 'raster-dem',
            // The protocol reads a tile kept offline first, then the public server.
            tiles: [`${RELIEF_PROTOCOL}://{z}/{x}/{y}`],
            encoding: 'terrarium',
            tileSize: 256,
            minzoom: 0,
            maxzoom: PUBLIC_RELIEF_MAX_ZOOM,
            // Attribution is shown by the MapView template, translated.
          }
        : {
            type: 'raster-dem',
            url: `pmtiles://${reliefTilesUrl(base)}`,
            encoding: 'terrarium',
            tileSize: RELIEF_TILE_SIZE,
            minzoom: RELIEF_MIN_ZOOM,
            maxzoom: RELIEF_MAX_ZOOM,
          };
    // Under the water; with photos (which replace the water), right over them.
    const water = styleLayers.findIndex((layer) => layer.id === RELIEF_BEFORE);
    const photos = styleLayers.findIndex((layer) => layer.id === IMAGERY_LAYER);
    const index =
      water !== -1 ? water : photos !== -1 ? photos + 1 : styleLayers.length;
    styleLayers = [
      ...styleLayers.slice(0, index),
      {
        id: RELIEF_LAYER,
        type: 'hillshade',
        source: RELIEF_SOURCE,
        paint: {
          // Soft: the roads, the route and the names must stay easy to read.
          'hillshade-exaggeration': 0.35,
          'hillshade-shadow-color': PALETTE.hillshade.shadow,
          'hillshade-highlight-color': PALETTE.hillshade.highlight,
          'hillshade-accent-color': PALETTE.hillshade.accent,
        },
      },
      ...styleLayers.slice(index),
    ];
  }
  return styleOf(
    base,
    sources,
    styleLayers,
    !!options.terrain && !!options.relief,
  );
}

/**
 * Over the photos the roads are drawn half transparent, and their casing nearly gone: the basemap's
 * plain white would hide the ground it is meant to show. Railways keep their own (already soft) style.
 */
export const ROADS_ON_PHOTOS_OPACITY = 0.5;
export const ROAD_CASINGS_ON_PHOTOS_OPACITY = 0.15;

function softenedRoad(
  layer: StyleSpecification['layers'][number],
): StyleSpecification['layers'][number] {
  if (
    layer.type !== 'line' ||
    !('source-layer' in layer) ||
    layer['source-layer'] !== 'roads' ||
    layer.id.startsWith('roads_rail')
  ) {
    return layer;
  }
  const opacity = layer.id.includes('casing')
    ? ROAD_CASINGS_ON_PHOTOS_OPACITY
    : ROADS_ON_PHOTOS_OPACITY;
  return { ...layer, paint: { ...layer.paint, 'line-opacity': opacity } };
}

/**
 * The photos replace every filled layer (land, water, buildings): roads (softened, see above) and
 * labels stay.
 */
function withImageryLayer(
  basemap: StyleSpecification['layers'],
): StyleSpecification['layers'] {
  const kept = basemap
    .filter((layer) => layer.type !== 'fill')
    .map(softenedRoad);
  const background = kept.findIndex((layer) => layer.type === 'background');
  return [
    ...kept.slice(0, background + 1),
    { id: IMAGERY_LAYER, type: 'raster', source: IMAGERY_SOURCE },
    ...kept.slice(background + 1),
  ];
}

/** The way layers go before the first label layer: above every road, under the names. */
function withWayLayers(
  basemap: StyleSpecification['layers'],
  ways: StyleSpecification['layers'],
): StyleSpecification['layers'] {
  const at = basemap.findIndex((layer) => layer.type === 'symbol');
  const index = at === -1 ? basemap.length : at;
  return [...basemap.slice(0, index), ...ways, ...basemap.slice(index)];
}

function styleOf(
  base: string,
  sources: StyleSpecification['sources'],
  styleLayers: StyleSpecification['layers'],
  terrain: boolean,
): StyleSpecification {
  return {
    version: 8,
    glyphs: `${base}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${base}/sprites/v4/light`,
    sources: {
      [BASEMAP_SOURCE]: {
        type: 'vector',
        url: `pmtiles://${basemapTilesUrl(base)}`,
        // Attribution is shown by the MapView template, translated.
      },
      ...sources,
    },
    layers: styleLayers,
    ...(terrain
      ? {
          terrain: {
            source: RELIEF_SOURCE,
            exaggeration: TERRAIN_EXAGGERATION,
          },
          sky: {
            'sky-color': '#a9cde6',
            'horizon-color': '#e9eff2',
            'fog-color': '#e9eff2',
            'sky-horizon-blend': 0.5,
            'horizon-fog-blend': 0.5,
            'fog-ground-blend': 0.6,
          },
        }
      : {}),
  };
}
