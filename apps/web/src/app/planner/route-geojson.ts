import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { LngLat3 } from './planner-map-driver';
import { buildProfile, gradeRuns } from './elevation-profile';
import { surfaceRuns, type SurfaceCode } from './route-surface';
import { splitByLane, type Lane } from './route-direction';

/**
 * One line per route. `selected` tells the style which one to emphasise, and `index` lets a
 * click on an alternative tell which route was hit. The selected route is cut where its `lanes`
 * change, each piece carrying its `lane` (the side it is drawn on); the others are on the centre.
 */
export function routesToGeoJson(
  routes: LngLat3[][],
  selected: number,
  lanes: readonly Lane[] = [],
): FeatureCollection<
  LineString,
  { index: number; selected: boolean; lane: Lane }
> {
  const features: Feature<
    LineString,
    { index: number; selected: boolean; lane: Lane }
  >[] = routes.flatMap((coordinates, index) =>
    (index === selected
      ? splitByLane(coordinates, 0, coordinates.length - 1, lanes)
      : [{ lane: 0 as Lane, coordinates }]
    ).map((piece) => ({
      type: 'Feature' as const,
      properties: { index, selected: index === selected, lane: piece.lane },
      geometry: { type: 'LineString' as const, coordinates: piece.coordinates },
    })),
  );
  return { type: 'FeatureCollection', features };
}

/**
 * The route cut into runs of one category, to draw it in the colour of what it rides on. Empty
 * when the codes do not fit the geometry.
 */
export function surfacesToGeoJson(
  geometry: LngLat3[],
  surfaces: string,
  lanes: readonly Lane[] = [],
): FeatureCollection<LineString, { code: SurfaceCode; lane: Lane }> {
  if (surfaces.length !== geometry.length - 1) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: surfaceRuns(surfaces).flatMap((run) =>
      splitByLane(geometry, run.from, run.to, lanes).map((piece) => ({
        type: 'Feature' as const,
        properties: { code: run.code, lane: piece.lane },
        geometry: {
          type: 'LineString' as const,
          coordinates: piece.coordinates,
        },
      })),
    ),
  };
}

/**
 * The route cut into runs of one grade band, to draw it in the colours of the elevation profile.
 * With `colourDescents` false the descents take the band of a flat stretch. Empty for a route
 * without a profile.
 */
export function gradesToGeoJson(
  geometry: LngLat3[],
  colourDescents: boolean,
  lanes: readonly Lane[] = [],
): FeatureCollection<LineString, { band: number; lane: Lane }> {
  const profile = buildProfile(geometry);
  if (!profile) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: gradeRuns(profile, colourDescents).flatMap((run) =>
      splitByLane(geometry, run.from, run.to, lanes).map((piece) => ({
        type: 'Feature' as const,
        properties: { band: run.band, lane: piece.lane },
        geometry: {
          type: 'LineString' as const,
          coordinates: piece.coordinates,
        },
      })),
    ),
  };
}
