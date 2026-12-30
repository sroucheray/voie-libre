import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { LngLat3 } from './planner-map-driver';
import { buildProfile, gradeRuns } from './elevation-profile';
import { surfaceRuns, type SurfaceCode } from './route-surface';
import { splitByLane, type Lane } from './route-direction';

/** How many pieces the line of a route that has lanes is cut into, to shade it from start to end. */
const SHADE_STEPS = 100;

/** Meters along the route at each vertex. */
function distancesAlong(geometry: LngLat3[]): number[] {
  const along = [0];
  const metersPerLon =
    111_320 * Math.cos(((geometry[0]?.[1] ?? 0) * Math.PI) / 180);
  for (let i = 1; i < geometry.length; i++) {
    const [lon, lat] = geometry[i];
    const [lon0, lat0] = geometry[i - 1];
    along.push(
      along[i - 1] +
        Math.hypot((lon - lon0) * metersPerLon, (lat - lat0) * 110_540),
    );
  }
  return along;
}

/**
 * One line per route. `selected` tells the style which one to emphasise, and `index` lets a
 * click on an alternative tell which route was hit. The selected route is cut where its `lanes`
 * change, each piece carrying its `lane` (the side it is drawn on); the others are on the centre.
 * A selected route that has lanes is also cut into about a hundred pieces, each with its place
 * `along` the route from 0 to 1, to be shaded from its start to its end; any other has -1.
 */
export function routesToGeoJson(
  routes: LngLat3[][],
  selected: number,
  lanes: readonly Lane[] = [],
): FeatureCollection<
  LineString,
  { index: number; selected: boolean; lane: Lane; along: number }
> {
  const shaded = lanes.some((lane) => lane !== 0);
  const features: Feature<
    LineString,
    { index: number; selected: boolean; lane: Lane; along: number }
  >[] = routes.flatMap((coordinates, index) => {
    if (index !== selected) {
      return [feature(coordinates, index, false, 0, -1)];
    }
    const distances = shaded ? distancesAlong(coordinates) : [];
    const total = distances.at(-1) ?? 0;
    const cuts = new Set<number>();
    if (shaded && total > 0) {
      let step = 1;
      distances.forEach((meters, i) => {
        if (meters >= (step * total) / SHADE_STEPS) {
          cuts.add(i);
          step = Math.floor((meters * SHADE_STEPS) / total) + 1;
        }
      });
    }
    return splitByLane(coordinates, 0, coordinates.length - 1, lanes, cuts).map(
      (piece) => {
        const last = piece.first + piece.coordinates.length - 1;
        const along =
          shaded && total > 0
            ? (distances[piece.first] + distances[last]) / 2 / total
            : -1;
        return feature(piece.coordinates, index, true, piece.lane, along);
      },
    );
  });
  return { type: 'FeatureCollection', features };
}

function feature(
  coordinates: LngLat3[],
  index: number,
  selected: boolean,
  lane: Lane,
  along: number,
): Feature<
  LineString,
  { index: number; selected: boolean; lane: Lane; along: number }
> {
  return {
    type: 'Feature',
    properties: { index, selected, lane, along },
    geometry: { type: 'LineString', coordinates },
  };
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
