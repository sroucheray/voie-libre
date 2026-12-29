import { makePng } from './png-decode.spec';
import {
  TERRAIN_ZOOM,
  TerrainTilesElevationProvider,
  type TileFetcher,
} from './terrain-tiles-provider';

const TILE = 256;
const WORLD = 2 ** TERRAIN_ZOOM * TILE;

/** The Terrarium bytes of an elevation: red × 256 + green + blue / 256, minus 32768. */
function encode(elevation: number): [number, number, number] {
  const shifted = elevation + 32768;
  const r = Math.floor(shifted / 256);
  const g = Math.floor(shifted - r * 256);
  const b = Math.round((shifted - r * 256 - g) * 256);
  return [r, g, b];
}

/** A tile whose pixel at column `px`, row `py` is `at(px, py)` meters. */
function tilePng(at: (px: number, py: number) => number): Buffer {
  const rows = Array.from({ length: TILE }, (_, py) =>
    Array.from({ length: TILE }, (_, px) => encode(at(px, py))).flat(),
  );
  return makePng(rows, TILE, 3, [4]);
}

/** The longitude and latitude of the world pixel `x`, `y` (its top left corner). */
function lonLatOfPixel(x: number, y: number) {
  const lon = (x / WORLD) * 360 - 180;
  const lat =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / WORLD))) * 180) / Math.PI;
  return { lon, lat };
}

/** The centre of the world pixel `x`, `y` is where its own elevation is read exactly. */
const centre = (x: number, y: number) => lonLatOfPixel(x + 0.5, y + 0.5);

// Tile 2107/1493 is near Clermont-Ferrand: its top left pixel is world pixel (2107 × 256, 1493 × 256).
const TX = 2107;
const TY = 1493;
const X0 = TX * TILE;
const Y0 = TY * TILE;

describe('TerrainTilesElevationProvider', () => {
  /** Elevation of a world pixel: a slope east (2 m a pixel) and south (5 m a pixel). */
  const world = (x: number, y: number) => 300 + 2 * (x - X0) + 5 * (y - Y0);

  function provider(fetchTile: TileFetcher = fakeFetch) {
    return new TerrainTilesElevationProvider(fetchTile);
  }
  const fakeFetch = jest.fn<ReturnType<TileFetcher>, Parameters<TileFetcher>>(
    async (z, x, y) => tilePng((px, py) => world(x * TILE + px, y * TILE + py)),
  );
  beforeEach(() => fakeFetch.mockClear());

  it('says where the elevations come from', () => {
    expect(provider().source).toBe('terrain');
  });

  it('reads the elevation of the pixel a point is the centre of', async () => {
    const point = centre(X0 + 10, Y0 + 20);
    const [value] = await provider().elevations([point]);
    expect(value).toBeCloseTo(world(X0 + 10, Y0 + 20), 0);
  });

  it('interpolates between the four pixels around a point', async () => {
    // The corner shared by four pixels: the sample lies half a pixel from each centre, so on a
    // plane it is the plane at the middle of the four.
    const point = lonLatOfPixel(X0 + 11, Y0 + 21);
    const [value] = await provider().elevations([point]);
    expect(value).toBeCloseTo(world(X0 + 10.5, Y0 + 20.5), 1);
  });

  it('asks for the tile at the zoom of the map, once for points in the same tile', async () => {
    await provider().elevations([
      centre(X0 + 10, Y0 + 20),
      centre(X0 + 100, Y0 + 200),
    ]);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    expect(fakeFetch).toHaveBeenCalledWith(TERRAIN_ZOOM, TX, TY);
  });

  it('reads across the edge of a tile from the neighbour', async () => {
    // On the last column of a tile, half a pixel to the east is the first column of the next.
    const point = lonLatOfPixel(X0 + TILE, Y0 + 30.5);
    const [value] = await provider().elevations([point]);
    expect(value).toBeCloseTo(world(X0 + TILE - 0.5, Y0 + 30), 1);
    const asked = fakeFetch.mock.calls.map(([, x, y]) => `${x}/${y}`).sort();
    expect(asked).toEqual([`${TX}/${TY}`, `${TX + 1}/${TY}`]);
  });

  it('keeps tiles in memory for the next request', async () => {
    const reader = provider();
    await reader.elevations([centre(X0 + 10, Y0 + 20)]);
    await reader.elevations([centre(X0 + 11, Y0 + 21)]);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it('drops the tile used the longest ago beyond its cache size', async () => {
    const reader = new TerrainTilesElevationProvider(fakeFetch, 2);
    const inTile = (n: number) => centre(X0 + n * TILE + 50, Y0 + 50);
    await reader.elevations([inTile(0)]);
    await reader.elevations([inTile(1)]);
    await reader.elevations([inTile(2)]);
    fakeFetch.mockClear();
    await reader.elevations([inTile(2)]);
    expect(fakeFetch).not.toHaveBeenCalled();
    await reader.elevations([inTile(0)]);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it('gives null where the source has no tile, and the other points their value', async () => {
    const reader = provider(async (z, x, y) =>
      x === TX ? tilePng(() => 123) : null,
    );
    const values = await reader.elevations([
      centre(X0 + 50, Y0 + 50),
      centre(X0 + 5 * TILE, Y0 + 50),
    ]);
    expect(values[0]).toBeCloseTo(123, 0);
    expect(values[1]).toBeNull();
  });

  it('leaves out the pixels of a missing neighbour tile and uses the others', async () => {
    const reader = provider(async (z, x, y) =>
      x === TX ? tilePng(() => 200) : null,
    );
    const [value] = await reader.elevations([
      lonLatOfPixel(X0 + TILE, Y0 + 30.5),
    ]);
    expect(value).toBeCloseTo(200, 0);
  });

  it('gives null beyond the latitudes of the map', async () => {
    expect(
      await provider().elevations([
        { lon: 0, lat: 89 },
        { lon: 0, lat: -89 },
      ]),
    ).toEqual([null, null]);
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it('fails when the source cannot be reached, and tries again the next time', async () => {
    let fail = true;
    const reader = provider(async () => {
      if (fail) throw new Error('offline');
      return tilePng(() => 77);
    });
    const point = centre(X0 + 50, Y0 + 50);
    await expect(reader.elevations([point])).rejects.toThrow('offline');
    fail = false;
    expect((await reader.elevations([point]))[0]).toBeCloseTo(77, 0);
  });

  it('fails on a tile that is not the size of a terrain tile', async () => {
    const small = makePng([[1, 2, 3]], 1, 3, [0]);
    await expect(
      provider(async () => small).elevations([centre(X0 + 50, Y0 + 50)]),
    ).rejects.toThrow('size');
  });

  it('reads negative elevations (below sea level)', async () => {
    const [value] = await provider(async () => tilePng(() => -12.5)).elevations(
      [centre(X0 + 50, Y0 + 50)],
    );
    expect(value).toBeCloseTo(-12.5, 0);
  });
});
