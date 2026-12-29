import { decodePng } from './png-decode';
import type {
  ElevationPosition,
  ElevationProvider,
} from './elevation-provider';

/** Reads one tile as the bytes of a PNG, or `null` when the source has no such tile. */
export type TileFetcher = (
  z: number,
  x: number,
  y: number,
) => Promise<Buffer | null>;

/**
 * The zoom the elevations are read at. The data under the tiles is about 30 m apart, which zoom 12
 * already shows (27 m per pixel at 45° N): deeper tiles only cost more downloads.
 */
export const TERRAIN_ZOOM = 12;

const TILE_SIZE = 256;
const WORLD_PIXELS = 2 ** TERRAIN_ZOOM * TILE_SIZE;
/** The latitude the Web Mercator map stops at. */
const MAX_LATITUDE = 85.05112878;
/** Tiles fetched at once for one request. */
const FETCH_CONCURRENCY = 8;

/** Where the world pixel `x`, `y` (zoom {@link TERRAIN_ZOOM}) of a position is, as fractions of pixels. */
function worldPixel(point: ElevationPosition): { x: number; y: number } | null {
  if (Math.abs(point.lat) > MAX_LATITUDE) return null;
  const sin = Math.sin((point.lat * Math.PI) / 180);
  return {
    x: ((point.lon + 180) / 360) * WORLD_PIXELS,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * WORLD_PIXELS,
  };
}

/** The "Terrarium" encoding: red × 256 + green + blue / 256, minus 32768, in meters. */
function terrariumElevations(file: Buffer): Float32Array {
  const png = decodePng(file);
  if (png.width !== TILE_SIZE || png.height !== TILE_SIZE) {
    throw new Error(`Unexpected terrain tile size ${png.width}x${png.height}`);
  }
  const values = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let i = 0; i < values.length; i++) {
    const at = i * png.channels;
    values[i] =
      png.data[at] * 256 + png.data[at + 1] + png.data[at + 2] / 256 - 32768;
  }
  return values;
}

/**
 * Elevations from public "Terrarium" terrain tiles (the same source the map's relief is drawn
 * from): each point is read at zoom {@link TERRAIN_ZOOM}, interpolated bilinearly between the four
 * surrounding pixels, which may lie in neighbouring tiles. Decoded tiles stay in memory (the least
 * recently used one is dropped beyond `cacheSize`).
 *
 * A tile the source does not have gives no data for the points in it (`null`); a source that
 * cannot be reached throws, so that the caller can tell "unavailable" from "no data".
 *
 * Data: Terrain Tiles on AWS (Mapzen; NASA, ESA and other sources).
 */
export class TerrainTilesElevationProvider implements ElevationProvider {
  readonly source = 'terrain' as const;

  /** Decoded tiles by `x/y`, oldest first (a Map keeps insertion order). */
  private readonly tiles = new Map<string, Promise<Float32Array | null>>();

  constructor(
    private readonly fetchTile: TileFetcher,
    private readonly cacheSize = 64,
  ) {}

  async elevations(points: ElevationPosition[]): Promise<(number | null)[]> {
    // Where each point reads: the pixel at the top left of its four neighbours, and the weights.
    const reads = points.map((point) => {
      const pixel = worldPixel(point);
      if (!pixel) return null;
      // Pixel centres are at +0.5.
      const px = pixel.x - 0.5;
      const py = pixel.y - 0.5;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      return { x0, y0, fx: px - x0, fy: py - y0 };
    });

    // Every tile the points touch, read once, a few at a time.
    const needed = new Set<string>();
    for (const read of reads) {
      if (!read) continue;
      for (const [dx, dy] of CORNERS) {
        needed.add(tileKey(read.x0 + dx, read.y0 + dy));
      }
    }
    const loaded = new Map<string, Float32Array | null>();
    const queue = [...needed];
    await Promise.all(
      Array.from(
        { length: Math.min(FETCH_CONCURRENCY, queue.length) },
        async () => {
          for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
            loaded.set(key, await this.tile(key));
          }
        },
      ),
    );

    const at = (x: number, y: number): number | null => {
      if (y < 0 || y >= WORLD_PIXELS) return null;
      // Longitude wraps around the world.
      const wrapped = ((x % WORLD_PIXELS) + WORLD_PIXELS) % WORLD_PIXELS;
      const tile = loaded.get(tileKey(wrapped, y));
      if (!tile) return null;
      return tile[(y % TILE_SIZE) * TILE_SIZE + (wrapped % TILE_SIZE)];
    };

    return reads.map((read) => {
      if (!read) return null;
      const { x0, y0, fx, fy } = read;
      const corners = [
        [at(x0, y0), (1 - fx) * (1 - fy)],
        [at(x0 + 1, y0), fx * (1 - fy)],
        [at(x0, y0 + 1), (1 - fx) * fy],
        [at(x0 + 1, y0 + 1), fx * fy],
      ] as const;
      // A pixel without data is left out and the others are re-weighted.
      let sum = 0;
      let weight = 0;
      for (const [value, w] of corners) {
        if (value !== null && w > 0) {
          sum += value * w;
          weight += w;
        }
      }
      return weight > 0 ? Math.round((sum / weight) * 10) / 10 : null;
    });
  }

  /** The decoded tile `key` (`x/y` of the tile), from memory or the source. */
  private tile(key: string): Promise<Float32Array | null> {
    const cached = this.tiles.get(key);
    if (cached) {
      // Used now: it moves to the end of the line of what gets dropped.
      this.tiles.delete(key);
      this.tiles.set(key, cached);
      return cached;
    }
    const [x, y] = key.split('/').map(Number);
    const loading = this.fetchTile(TERRAIN_ZOOM, x, y).then((file) =>
      file ? terrariumElevations(file) : null,
    );
    this.tiles.set(key, loading);
    // A failure is not kept: the next request tries again.
    loading.catch(() => {
      if (this.tiles.get(key) === loading) this.tiles.delete(key);
    });
    while (this.tiles.size > this.cacheSize) {
      this.tiles.delete(this.tiles.keys().next().value as string);
    }
    return loading;
  }
}

const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

/** The key of the tile that holds the world pixel `x`, `y` (wrapped in longitude by the caller). */
function tileKey(x: number, y: number): string {
  const lon = ((x % WORLD_PIXELS) + WORLD_PIXELS) % WORLD_PIXELS;
  return `${Math.floor(lon / TILE_SIZE)}/${Math.floor(Math.max(0, Math.min(WORLD_PIXELS - 1, y)) / TILE_SIZE)}`;
}
