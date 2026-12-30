import {
  analyseLanes,
  directionToGeoJson,
  laneRuns,
  offsetLine,
  segmentLanes,
  splitByLane,
} from './route-direction';
import type { LngLat3 } from './planner-map-driver';

// About 111 m per 0.001 degree of latitude.
const line = (n: number, lonOffset = 0): LngLat3[] =>
  Array.from({ length: n }, (_, i) => [3 + lonOffset, 45 + i * 0.001, 300]);

describe('laneRuns', () => {
  it('has nothing for fewer than two points', () => {
    expect(laneRuns([])).toEqual([]);
    expect(laneRuns(line(1))).toEqual([]);
  });

  it('keeps a route passed once on the centre, all the way', () => {
    expect(laneRuns(line(20))).toEqual([{ lane: 0, from: 0, to: 19 }]);
  });

  it('puts both ways of an out-and-back to the right of their own way', () => {
    const out = line(10);
    const back = [...out].reverse();
    expect(laneRuns([...out, ...back.slice(1)])).toEqual([
      { lane: 1, from: 0, to: 18 },
    ]);
  });

  it('still finds the way back when it lies a few meters off the way out', () => {
    const out = line(10);
    // 0.00005 degrees of longitude is about 4 m.
    const back = line(10, 0.00005).reverse();
    expect(laneRuns([...out, ...back]).every((run) => run.lane === 1)).toBe(
      true,
    );
  });

  it('keeps a way back that is another road on the centre', () => {
    const out = line(10);
    // 0.002 degrees of longitude is about 150 m away.
    const back = line(10, 0.002).reverse();
    expect(laneRuns([...out, ...back]).every((run) => run.lane === 0)).toBe(
      true,
    );
  });

  it('splits a stem ridden both ways from a loop ridden once', () => {
    const stem = line(6);
    // A loop to the east, ridden once, from the end of the stem.
    const loop: LngLat3[] = [
      [3.002, 45.005, 300],
      [3.004, 45.003, 300],
      [3.003, 45.001, 300],
      [3.001, 45.0, 300],
    ];
    const lanes = laneRuns([...stem, ...loop, ...[...stem].reverse()]).map(
      (run) => run.lane,
    );
    expect(lanes[0]).toBe(1);
    expect(lanes).toContain(0);
    expect(lanes.at(-1)).toBe(1);
  });

  it('puts the first of two passes in the same direction on the right and the later on the left', () => {
    // The same street twice, with a long detour between the two passes.
    const street = line(10);
    const detour: LngLat3[] = [
      [3.01, 45.009, 300],
      [3.02, 45.0, 300],
      [3.0, 44.99, 300],
    ];
    const lanes = segmentLanes([...street, ...detour, ...street]);
    expect(lanes[0]).toBe(1);
    expect(lanes.at(-1)).toBe(-1);
    // The detour is passed once.
    expect(lanes[10]).toBe(0);
  });

  it('does not take a straight line, or a bend, for two passes', () => {
    const bend: LngLat3[] = [
      ...line(10),
      ...Array.from({ length: 10 }, (_, i): LngLat3 => [
        3 + (i + 1) * 0.001,
        45.009,
        300,
      ]),
    ];
    expect(segmentLanes(bend).every((lane) => lane === 0)).toBe(true);
  });
});

describe('passes', () => {
  it('numbers the passes over a place in the order they are ridden', () => {
    const out = line(10);
    const { lanes, passes } = analyseLanes([...out, ...[...out].reverse()]);
    expect(lanes.every((lane) => lane === 1)).toBe(true);
    expect(passes[0]).toBe(1);
    expect(passes.at(-1)).toBe(2);
  });

  it('numbers a place passed once 1, and a third pass 3', () => {
    const street = line(10);
    const detour: LngLat3[] = [
      [3.01, 45.009, 300],
      [3.02, 45.0, 300],
      [3.0, 44.99, 300],
    ];
    const { passes } = analyseLanes([
      ...street,
      ...detour,
      ...street,
      ...detour,
      ...street,
    ]);
    expect(passes[0]).toBe(1);
    // The detour of 1000 m between each pass is far apart enough to count.
    expect(Math.max(...passes)).toBe(3);
    expect(passes.at(-1)).toBe(3);
  });

  it('has no pass but 1 on a route taken once', () => {
    expect(analyseLanes(line(20)).passes.every((pass) => pass === 1)).toBe(
      true,
    );
  });
});

describe('splitByLane', () => {
  it('cuts where the lane changes, the pieces joining at their ends', () => {
    const geometry = line(5);
    const pieces = splitByLane(geometry, 0, 4, [0, 0, 1, 1]);
    expect(pieces.map((piece) => piece.lane)).toEqual([0, 1]);
    expect(pieces[0].coordinates).toEqual(geometry.slice(0, 3));
    expect(pieces[1].coordinates).toEqual(geometry.slice(2, 5));
  });

  it('keeps one piece when the lane does not change', () => {
    const geometry = line(5);
    expect(splitByLane(geometry, 1, 3, [0, 1, 1, 1])).toEqual([
      { lane: 1, first: 1, coordinates: geometry.slice(1, 4) },
    ]);
  });
});

describe('directionToGeoJson', () => {
  it('has one line per lane and pass, with both', () => {
    const out = line(6);
    const geo = directionToGeoJson([...out, ...[...out].reverse().slice(1)]);
    expect(geo.features.map((f) => f.properties)).toEqual([
      { lane: 1, pass: 1 },
      { lane: 1, pass: 2 },
    ]);
  });
});

describe('offsetLine', () => {
  it('moves a line to the right of its way, to the left when negative', () => {
    // North along a meridian: the right is east (more longitude).
    const north = line(3);
    const right = offsetLine(north, 10);
    const left = offsetLine(north, -10);
    expect(
      right.every((p, i) => p[0] > north[i][0] && p[1] === north[i][1]),
    ).toBe(true);
    expect(left.every((p, i) => p[0] < north[i][0])).toBe(true);
    // About 10 m of longitude at 45 degrees: 10 / (111320 * cos 45).
    expect(right[0][0] - 3).toBeCloseTo(
      10 / (111_320 * Math.cos(Math.PI / 4)),
      6,
    );
  });

  it('leaves a line alone when there is nothing to move', () => {
    const north = line(3);
    expect(offsetLine(north, 0)).toBe(north);
    expect(offsetLine([north[0]], 5)).toEqual([north[0]]);
  });

  it('puts the way back on the other side of the street', () => {
    const north = line(3);
    const south = [...north].reverse();
    expect(offsetLine(north, 5)[0][0]).toBeGreaterThan(3);
    expect(offsetLine(south, 5)[0][0]).toBeLessThan(3);
  });
});
