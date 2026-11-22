/** What the drawer shows at a given height: more parts as it grows. */
export type ProfileTier = 'low' | 'medium' | 'tall';

/** The tallest the drawer goes, as a share of the window: the map keeps the rest. */
export const MAX_SHARE = 0.6;

/** The height of the first opening, as a share of the window. */
export const DEFAULT_SHARE = 0.3;

/** One press of an arrow key moves the top edge by this share of the window. */
export const KEY_STEP_SHARE = 0.02;

/** Below this height (in rem) only the thin curve and the cursor figure fit. */
export const LOW_MAX_REM = 11;

/** Below this height (in rem) the axes and grade bands fit; above it everything does. */
export const MEDIUM_MAX_REM = 20;

export interface HeightLimits {
  /** The folded bar. */
  min: number;
  /** `MAX_SHARE` of the window, never under `min`. */
  max: number;
}

/** The lowest and highest heights in pixels for a window; `bar` is the height of the folded bar. */
export function heightLimits(windowHeight: number, bar: number): HeightLimits {
  return {
    min: bar,
    max: Math.max(bar, Math.round(windowHeight * MAX_SHARE)),
  };
}

export function clampHeight(height: number, limits: HeightLimits): number {
  return Math.min(limits.max, Math.max(limits.min, height));
}

/** A stored share read back: anything that is not a share between 0 and the maximum becomes the default. */
export function sanitizeShare(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(MAX_SHARE, value)
    : DEFAULT_SHARE;
}

export function heightOfShare(share: number, windowHeight: number): number {
  return Math.round(share * windowHeight);
}

export function shareOfHeight(height: number, windowHeight: number): number {
  return windowHeight > 0 ? height / windowHeight : DEFAULT_SHARE;
}

/** An arrow key on the handle: up makes the drawer taller, down shorter, kept inside the limits. */
export function stepHeight(
  height: number,
  up: boolean,
  windowHeight: number,
  limits: HeightLimits,
): number {
  const step = Math.round(windowHeight * KEY_STEP_SHARE);
  return clampHeight(height + (up ? step : -step), limits);
}

/** The parts to show at `height`; `rem` is the size of a rem in pixels. */
export function tierOf(height: number, rem = 16): ProfileTier {
  if (height < LOW_MAX_REM * rem) return 'low';
  return height < MEDIUM_MAX_REM * rem ? 'medium' : 'tall';
}
