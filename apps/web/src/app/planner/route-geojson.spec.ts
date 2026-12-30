import {
  gradesToGeoJson,
  routesToGeoJson,
  surfacesToGeoJson,
} from './route-geojson';

describe('routesToGeoJson', () => {
  const a: [number, number, number][] = [
    [3, 45, 400],
    [3.1, 45.1, 410],
  ];
  const b: [number, number, number][] = [
    [3, 45, 400],
    [3.2, 45.2, 420],
  ];

  it('draws one line per route and flags the selected one', () => {
    const collection = routesToGeoJson([a, b], 1);
    expect(collection.features.map((f) => f.properties)).toEqual([
      { index: 0, selected: false, lane: 0, along: -1 },
      { index: 1, selected: true, lane: 0, along: -1 },
    ]);
    expect(collection.features[0].geometry).toEqual({
      type: 'LineString',
      coordinates: a,
    });
  });

  it('cuts the selected route where its lane changes and leaves the others on the centre', () => {
    const route: [number, number, number][] = [
      [3, 45, 400],
      [3.1, 45, 400],
      [3.2, 45, 400],
      [3.3, 45, 400],
    ];
    const collection = routesToGeoJson([a, route], 1, [0, 1, 1]);
    const pieces = collection.features.filter((f) => f.properties.selected);
    const lanes = pieces.map((f) => f.properties.lane);
    expect(lanes[0]).toBe(0);
    expect(lanes.at(-1)).toBe(1);
    // Another route stays on the centre, unshaded.
    expect(collection.features[0].properties).toEqual({
      index: 0,
      selected: false,
      lane: 0,
      along: -1,
    });
    // The selected route is shaded from 0 to 1 along its length, in order.
    const alongs = pieces.map((f) => f.properties.along);
    expect(alongs[0]).toBeGreaterThan(0);
    expect(alongs.at(-1)).toBeLessThan(1);
    expect(alongs).toEqual([...alongs].sort((x, y) => x - y));
    // The pieces join: each starts where the one before it ends.
    pieces.slice(1).forEach((f, i) => {
      expect(f.geometry.coordinates[0]).toEqual(
        pieces[i].geometry.coordinates.at(-1),
      );
    });
  });

  it('is empty without routes', () => {
    expect(routesToGeoJson([], 0).features).toEqual([]);
  });
});

describe('surfacesToGeoJson', () => {
  const geometry: [number, number, number][] = [
    [3, 45, 0],
    [3.1, 45, 0],
    [3.2, 45, 0],
    [3.3, 45, 0],
  ];

  it('cuts the route into one line per run of one category, sharing their end vertices', () => {
    const { features } = surfacesToGeoJson(geometry, 'ppu');
    expect(features.map((f) => f.properties.code)).toEqual(['p', 'u']);
    expect(features[0].geometry.coordinates).toEqual(geometry.slice(0, 3));
    expect(features[1].geometry.coordinates).toEqual(geometry.slice(2, 4));
  });

  it('cuts a run of one category where the lane changes', () => {
    const geometry: [number, number, number][] = [
      [3, 45, 400],
      [3.1, 45, 400],
      [3.2, 45, 400],
      [3.3, 45, 400],
    ];
    const collection = surfacesToGeoJson(geometry, 'ppp', [0, 0, -1]);
    expect(collection.features.map((f) => f.properties)).toEqual([
      { code: 'p', lane: 0 },
      { code: 'p', lane: -1 },
    ]);
  });

  it('draws nothing when the codes do not fit the geometry', () => {
    expect(surfacesToGeoJson(geometry, 'pp').features).toEqual([]);
    expect(surfacesToGeoJson([], '').features).toEqual([]);
  });
});

describe('gradesToGeoJson', () => {
  // About 111 m per step: 20 m up, then 20 m down (18 %).
  const hill: [number, number, number][] = Array.from(
    { length: 11 },
    (_, i) => [3, 45 + i * 0.001, 100 + (i <= 5 ? i : 10 - i) * 20],
  );

  it('cuts the route into runs of one band, covering all of it', () => {
    const { features } = gradesToGeoJson(hill, true);
    expect(features.length).toBeGreaterThan(1);
    expect(features[0].geometry.coordinates[0]).toEqual(hill[0]);
    expect(features.at(-1)!.geometry.coordinates.at(-1)).toEqual(hill.at(-1));
  });

  it('gives a descent the flat band when it is not coloured', () => {
    const bands = (colour: boolean) =>
      gradesToGeoJson(hill, colour).features.map((f) => f.properties.band);
    expect(bands(true).at(-1)).toBe(4);
    expect(bands(false).at(-1)).toBe(0);
  });

  it('has nothing for a route without two points', () => {
    expect(gradesToGeoJson([], true).features).toEqual([]);
  });
});
