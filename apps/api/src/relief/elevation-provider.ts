/** The data behind the elevations: Copernicus GLO-30 tiles on disk, or the public terrain tiles. */
export type ElevationDataSource = 'copernicus' | 'terrain';

/** A WGS84 position in decimal degrees. */
export interface ElevationPosition {
  lon: number;
  lat: number;
}

/**
 * Gives the ground elevation of points. Sits behind an interface like routing, geocoding and
 * tiles: the data source (Copernicus tiles today) can change without touching the app.
 */
export interface ElevationProvider {
  /** Which data the elevations come from: the web app credits it next to the profile. */
  readonly source: ElevationDataSource;

  /**
   * One elevation in meters per point, in the same order, or `null` where the source has no data
   * (outside the downloaded tiles, or no-data cells).
   */
  elevations(points: ElevationPosition[]): Promise<(number | null)[]>;
}
