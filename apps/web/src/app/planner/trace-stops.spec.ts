import { describe, expect, it } from 'vitest';
import type { LngLat } from '../core/map/map-factory';
import {
  TRACE_STOP_SPACING_METERS,
  traceStopIndexes,
  withTraceStops,
} from './trace-stops';

/** A track of `count` vertices going east along a latitude, bending north by `bend` degrees at the middle. */
function track(
  count: number,
  step: number,
  bend = 0,
): [number, number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const middle = count / 2;
    const lat = 45 + bend * (1 - Math.abs(i - middle) / middle);
    return [3 + i * step, lat, 100];
  });
}

describe('traceStopIndexes', () => {
  it('gives no stop to a straight track, however long', () => {
    expect(traceStopIndexes(track(200, 0.001), 18)).toEqual([]);
  });

  it('gives no stop to a track shorter than one stretch', () => {
    // 20 vertices 0.0001 degrees apart: about 150 m, with a clear bend.
    expect(traceStopIndexes(track(20, 0.0001, 0.001), 18)).toEqual([]);
  });

  it('puts a stop at the bend of a long track, never at its ends', () => {
    const geometry = track(101, 0.001, 0.05);
    const indexes = traceStopIndexes(geometry, 18);
    expect(indexes.length).toBeGreaterThan(0);
    expect(indexes).toContain(50);
    expect(indexes.every((i) => i > 0 && i < geometry.length - 1)).toBe(true);
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
  });

  it('keeps at most one stop for each stretch, and no more than the budget', () => {
    // A zigzag of about 80 km: plenty of bends.
    const zigzag: [number, number, number][] = Array.from(
      { length: 400 },
      (_, i) => [3 + i * 0.002, 45 + (i % 20 < 10 ? 0 : 0.02), 100],
    );
    const lengthMeters = 400 * 0.002 * 111_320 * Math.cos((45 * Math.PI) / 180);
    const wanted = Math.floor(lengthMeters / TRACE_STOP_SPACING_METERS);
    expect(wanted).toBeGreaterThan(18);
    expect(traceStopIndexes(zigzag, 18)).toHaveLength(18);
    expect(traceStopIndexes(zigzag, 5)).toHaveLength(5);
    expect(traceStopIndexes(zigzag, 0)).toEqual([]);
  });

  it('copes with a loop, whose ends are the same place', () => {
    const loop: [number, number, number][] = Array.from(
      { length: 100 },
      (_, i) => {
        const angle = (i / 99) * 2 * Math.PI;
        return [3 + 0.05 * Math.cos(angle), 45 + 0.05 * Math.sin(angle), 100];
      },
    );
    const indexes = traceStopIndexes(loop, 18);
    expect(indexes.length).toBeGreaterThan(0);
    expect(indexes.every((i) => i > 0 && i < 99)).toBe(true);
  });
});

describe('withTraceStops', () => {
  const geometry = track(101, 0.001, 0.05);
  const indexes = [25, 50, 75];
  const a = [geometry[0][0], geometry[0][1]] as LngLat;
  const b = [geometry[100][0], geometry[100][1]] as LngLat;
  const stop = (i: number) => [geometry[i][0], geometry[i][1]] as LngLat;

  it('puts the stops between the ends when an end moves', () => {
    const moved: LngLat = [3.2, 45.2];
    expect(withTraceStops([a, b], [a, moved], geometry, indexes)).toEqual([
      a,
      stop(25),
      stop(50),
      stop(75),
      moved,
    ]);
    expect(withTraceStops([a, b], [a, b], geometry, indexes)).toEqual([
      a,
      stop(25),
      stop(50),
      stop(75),
      b,
    ]);
  });

  it('reverses the stops with the ends', () => {
    expect(withTraceStops([a, b], [b, a], geometry, indexes)).toEqual([
      b,
      stop(75),
      stop(50),
      stop(25),
      a,
    ]);
  });

  it('puts a new place among the stops where it falls along the track', () => {
    const near60: LngLat = [geometry[60][0], geometry[60][1] + 0.01];
    expect(withTraceStops([a, b], [a, near60, b], geometry, indexes)).toEqual([
      a,
      stop(25),
      stop(50),
      near60,
      stop(75),
      b,
    ]);
    const near5: LngLat = [geometry[5][0], geometry[5][1] + 0.01];
    expect(withTraceStops([a, b], [a, near5, b], geometry, indexes)[1]).toEqual(
      near5,
    );
  });

  it('puts a place added after the end after it, and closes a loop through the stops', () => {
    const after: LngLat = [3.5, 45.5];
    expect(withTraceStops([a, b], [a, b, after], geometry, indexes)).toEqual([
      a,
      stop(25),
      stop(50),
      stop(75),
      b,
      after,
    ]);
    expect(withTraceStops([a, b], [a, b, a], geometry, indexes)).toEqual([
      a,
      stop(25),
      stop(50),
      stop(75),
      b,
      a,
    ]);
  });

  it('leaves alone what is not an edit of the two ends', () => {
    expect(withTraceStops([a, b], [a], geometry, indexes)).toEqual([a]);
    expect(withTraceStops([a, b], [a, b], geometry, [])).toEqual([a, b]);
    const three: LngLat[] = [a, [3.1, 45.1], b];
    expect(withTraceStops(three, [a, b], geometry, indexes)).toEqual([a, b]);
  });
});
