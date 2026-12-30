import type { LngLat } from '../core/map/map-factory';

/** One stop at most for each stretch of this length: a 30 km track gets at most ten. */
export const TRACE_STOP_SPACING_METERS = 3000;
/** A track that never strays more than this from a straight line between two of its points gets no stop there. */
export const TRACE_STOP_TOLERANCE_METERS = 50;

const METERS_PER_DEGREE = 111_320;

/** The vertices of a line as flat metres around its first point, which is exact enough for a route. */
function toMeters(
  geometry: readonly (readonly number[])[],
): [number, number][] {
  const [lng0, lat0] = geometry[0];
  const scale = Math.cos((lat0 * Math.PI) / 180);
  return geometry.map(
    (p) =>
      [
        (p[0] - lng0) * scale * METERS_PER_DEGREE,
        (p[1] - lat0) * METERS_PER_DEGREE,
      ] as [number, number],
  );
}

/** Distance from `p` to the segment `a`-`b`, in metres. */
function distanceToSegment(
  p: readonly number[],
  a: readonly number[],
  b: readonly number[],
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared,
          ),
        );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * The vertices of a track to turn into stops, in order, so that a route calculated through them
 * keeps the shape of the track instead of taking the shortest way between its ends. The ends
 * themselves are never in the list.
 *
 * It is a Douglas-Peucker simplification with a budget: the vertex that strays furthest from the
 * straight line of its stretch comes first, then the next furthest, and so on until there are as
 * many as the track's length allows (one for each {@link TRACE_STOP_SPACING_METERS}) or `budget`,
 * or until nothing strays more than {@link TRACE_STOP_TOLERANCE_METERS}. A short or almost
 * straight track gets none.
 */
export function traceStopIndexes(
  geometry: readonly (readonly number[])[],
  budget: number,
): number[] {
  if (geometry.length < 3 || budget < 1) return [];
  const flat = toMeters(geometry);
  let length = 0;
  for (let i = 1; i < flat.length; i++) {
    length += Math.hypot(
      flat[i][0] - flat[i - 1][0],
      flat[i][1] - flat[i - 1][1],
    );
  }
  const wanted = Math.min(
    budget,
    Math.floor(length / TRACE_STOP_SPACING_METERS),
  );
  if (wanted < 1) return [];

  interface Stretch {
    from: number;
    to: number;
    far: number;
    distance: number;
  }
  const stretchOf = (from: number, to: number): Stretch => {
    let far = -1;
    let distance = 0;
    for (let i = from + 1; i < to; i++) {
      const d = distanceToSegment(flat[i], flat[from], flat[to]);
      if (d > distance) {
        distance = d;
        far = i;
      }
    }
    return { from, to, far, distance };
  };

  const stretches = [stretchOf(0, flat.length - 1)];
  const chosen: number[] = [];
  while (chosen.length < wanted) {
    let best = -1;
    for (let i = 0; i < stretches.length; i++) {
      if (
        stretches[i].far >= 0 &&
        (best < 0 || stretches[i].distance > stretches[best].distance)
      ) {
        best = i;
      }
    }
    if (best < 0 || stretches[best].distance < TRACE_STOP_TOLERANCE_METERS)
      break;
    const { from, to, far } = stretches[best];
    chosen.push(far);
    stretches.splice(best, 1, stretchOf(from, far), stretchOf(far, to));
  }
  return chosen.sort((a, b) => a - b);
}

const same = (a: LngLat, b: LngLat) => a[0] === b[0] && a[1] === b[1];

/**
 * The points of an edit of a two-point imported track, with the stops of the track put between
 * its ends: `old` is the two points before the edit, `next` the points the edit asks for. The
 * stops follow the ends where they went (a moved or reversed end, a loop closed on its start), a
 * new place goes among them where it falls along the track, and a place added after the end goes
 * after it. Anything else (a point removed, a list that is not two points) is left as it is.
 */
export function withTraceStops(
  old: readonly LngLat[],
  next: LngLat[],
  geometry: readonly (readonly number[])[],
  indexes: readonly number[],
): LngLat[] {
  if (old.length !== 2 || next.length < 2 || indexes.length === 0) return next;
  const [a, b] = old;
  const stops = indexes.map((i) => [geometry[i][0], geometry[i][1]] as LngLat);
  if (next.length === 2) {
    return same(next[0], b) && same(next[1], a)
      ? [next[0], ...[...stops].reverse(), next[1]]
      : [next[0], ...stops, next[1]];
  }
  if (next.length !== 3 || !same(next[0], a)) return next;
  if (same(next[2], b)) {
    // A place between the ends: among the stops, at the place of its nearest vertex of the track.
    const place = next[1];
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < geometry.length; i++) {
      const d =
        (geometry[i][0] - place[0]) ** 2 + (geometry[i][1] - place[1]) ** 2;
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    const before = indexes.filter((i) => i < nearest).length;
    return [a, ...stops.slice(0, before), place, ...stops.slice(before), b];
  }
  if (same(next[1], b)) return [a, ...stops, b, next[2]];
  return next;
}
