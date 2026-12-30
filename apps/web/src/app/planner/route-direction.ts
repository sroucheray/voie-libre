import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { LngLat3 } from './planner-map-driver';

/** How far apart (m) two passes may lie and still be the same stretch. */
const SAME_WAY_METERS = 12;
/** Samples are taken every so many meters along a segment. */
const SAMPLE_METERS = 8;
/** Opposite directions: the cosine of the angle between two segments is below this. */
const OPPOSITE_COSINE = -0.5;
/** The same direction: the cosine of the angle between two segments is above this. */
const SAME_COSINE = 0.5;
/**
 * Two passes in the same direction are two passes only when this far apart along the route: a
 * straight line, or a gentle bend, always lies close to itself.
 */
const SAME_PASS_GAP_METERS = 100;
/** A stretch shorter than this between two of the same lane is not a stretch of its own. */
const SHORT_STRETCH_METERS = 30;

/**
 * The side a stretch is drawn on, to tell the passes over the same place apart. `0`: the centre,
 * a place passed once. `1`: to the right of the way of travel. `-1`: to the left.
 *
 * Passes in opposite directions both take `1`: each lies to the right of its own way, so they part
 * by themselves. Of two passes in the same direction the first takes `1` and the later one `-1`.
 */
export type Lane = -1 | 0 | 1;

/** A stretch of the route on one lane. */
export interface LaneRun {
  lane: Lane;
  /** Vertices `from` to `to`, both included. */
  from: number;
  to: number;
}

interface Sample {
  x: number;
  y: number;
  /** Unit direction of the segment it comes from. */
  dx: number;
  dy: number;
  segment: number;
  /** Meters along the route. */
  along: number;
}

/**
 * The lane of each segment of a route: `0` unless most of it lies within a few meters of another
 * part of the route (going the other way, or the same way but much later or earlier). The two
 * passes need not share vertices, only the place.
 */
export function segmentLanes(geometry: LngLat3[]): Lane[] {
  const count = geometry.length - 1;
  if (count < 1) return [];
  const lat0 = (geometry[0][1] * Math.PI) / 180;
  const metersPerLon = 111_320 * Math.cos(lat0);
  const metersPerLat = 110_540;
  const points = geometry.map(([lon, lat]) => ({
    x: lon * metersPerLon,
    y: lat * metersPerLat,
  }));

  const samples: Sample[] = [];
  const bySegment: Sample[][] = [];
  let travelled = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const own: Sample[] = [];
    bySegment.push(own);
    if (length < 0.5) continue;
    const dx = (b.x - a.x) / length;
    const dy = (b.y - a.y) / length;
    const steps = Math.max(1, Math.round(length / SAMPLE_METERS));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const sample = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        dx,
        dy,
        segment: i,
        along: travelled + length * t,
      };
      own.push(sample);
      samples.push(sample);
    }
    travelled += length;
  }

  // A grid of the cell size of the tolerance: a sample only meets the ones in the nine cells around.
  const cell = SAME_WAY_METERS;
  const key = (cx: number, cy: number) => `${cx},${cy}`;
  const grid = new Map<string, Sample[]>();
  for (const sample of samples) {
    const k = key(Math.floor(sample.x / cell), Math.floor(sample.y / cell));
    const list = grid.get(k);
    if (list) list.push(sample);
    else grid.set(k, [sample]);
  }
  /** What the other passes near a sample are: going the other way, or the same way before or after it. */
  const meet = (sample: Sample) => {
    const found = { opposite: false, before: false, after: false };
    const cx = Math.floor(sample.x / cell);
    const cy = Math.floor(sample.y / cell);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (const other of grid.get(key(gx, gy)) ?? []) {
          if (other.segment === sample.segment) continue;
          if (Math.hypot(other.x - sample.x, other.y - sample.y) > cell)
            continue;
          const cosine = other.dx * sample.dx + other.dy * sample.dy;
          if (cosine < OPPOSITE_COSINE) found.opposite = true;
          else if (
            cosine > SAME_COSINE &&
            Math.abs(other.along - sample.along) > SAME_PASS_GAP_METERS
          ) {
            if (other.along < sample.along) found.before = true;
            else found.after = true;
          }
        }
      }
    }
    return found;
  };

  const lanes: Lane[] = bySegment.map((own) => {
    if (own.length === 0) return 0;
    let opposite = 0;
    let before = 0;
    let after = 0;
    for (const sample of own) {
      const found = meet(sample);
      if (found.opposite) opposite++;
      else if (found.before) before++;
      else if (found.after) after++;
    }
    if (opposite * 2 >= own.length) return 1;
    if ((before + after) * 2 >= own.length) return before >= after ? -1 : 1;
    return 0;
  });
  // A segment too short to have samples takes the lane of the one before it (a vertex, not a stretch).
  for (let i = 1; i < count; i++) {
    if (bySegment[i].length === 0) lanes[i] = lanes[i - 1];
  }

  // A short stretch between two of the same lane is a turn at the tip of an out-and-back, or a
  // vertex of the way back: it takes the lane of its neighbours.
  const lengths = points
    .slice(1)
    .map((b, i) => Math.hypot(b.x - points[i].x, b.y - points[i].y));
  let runs = cutLanes(lanes);
  for (let i = 1; i < runs.length - 1; i++) {
    if (runs[i - 1].lane !== runs[i + 1].lane) continue;
    const meters = lengths
      .slice(runs[i].from, runs[i].to)
      .reduce((sum, length) => sum + length, 0);
    if (meters >= SHORT_STRETCH_METERS) continue;
    for (let k = runs[i].from; k < runs[i].to; k++) lanes[k] = runs[i - 1].lane;
    runs = cutLanes(lanes);
    i = Math.max(0, i - 2);
  }
  return lanes;
}

/** Consecutive segments of one lane, as runs of vertices. */
function cutLanes(lanes: readonly Lane[]): LaneRun[] {
  const runs: LaneRun[] = [];
  for (let i = 0; i < lanes.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.lane === lanes[i]) last.to = i + 1;
    else runs.push({ lane: lanes[i], from: i, to: i + 1 });
  }
  return runs;
}

/** The route cut into stretches of one lane. */
export function laneRuns(geometry: LngLat3[]): LaneRun[] {
  return cutLanes(segmentLanes(geometry));
}

/**
 * Cuts the vertices `from` to `to` of a route where its lane changes: one piece per lane, each with
 * the vertices it covers (`to` of a piece is `from` of the next, so they join).
 */
export function splitByLane(
  geometry: LngLat3[],
  from: number,
  to: number,
  lanes: readonly Lane[],
): { lane: Lane; coordinates: LngLat3[] }[] {
  const pieces: { lane: Lane; coordinates: LngLat3[] }[] = [];
  let start = from;
  for (let i = from + 1; i <= to; i++) {
    if (i === to || lanes[i] !== lanes[start]) {
      pieces.push({
        lane: lanes[start] ?? 0,
        coordinates: geometry.slice(start, i + 1),
      });
      start = i;
    }
  }
  return pieces;
}

/** The route as one line per lane run, for the layer that draws the arrows. */
export function directionToGeoJson(
  geometry: LngLat3[],
): FeatureCollection<LineString, { lane: Lane }> {
  const features: Feature<LineString, { lane: Lane }>[] = laneRuns(
    geometry,
  ).map((run) => ({
    type: 'Feature',
    properties: { lane: run.lane },
    geometry: {
      type: 'LineString',
      coordinates: geometry.slice(run.from, run.to + 1),
    },
  }));
  return { type: 'FeatureCollection', features };
}
