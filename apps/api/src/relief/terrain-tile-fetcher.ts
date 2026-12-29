import { httpGet } from '../routing/http-get';
import type { TileFetcher } from './terrain-tiles-provider';

/** Where the public terrain tiles are (the same server the map's relief is drawn from). */
export const DEFAULT_TERRAIN_TILES_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** Reads terrain tiles over HTTP(S) from a URL template with `{z}`, `{x}` and `{y}`. */
export function httpTileFetcher(
  template: string,
  timeoutMs = 10_000,
): TileFetcher {
  return async (z, x, y) => {
    const url = template
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Terrain tile ${z}/${x}/${y}: timed out`)),
        timeoutMs,
      );
    });
    try {
      const response = await Promise.race([httpGet(url), timeout]);
      // A tile the server does not have (S3 answers 403 for a missing key): no data there.
      if (response.status === 404 || response.status === 403) return null;
      if (!response.ok) {
        throw new Error(`Terrain tile ${z}/${x}/${y}: HTTP ${response.status}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  };
}
