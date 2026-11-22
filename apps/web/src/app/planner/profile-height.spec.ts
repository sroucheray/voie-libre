import {
  clampHeight,
  DEFAULT_SHARE,
  heightLimits,
  heightOfShare,
  KEY_STEP_SHARE,
  MAX_SHARE,
  sanitizeShare,
  shareOfHeight,
  stepHeight,
  tierOf,
} from './profile-height';

describe('profile height', () => {
  const limits = heightLimits(1000, 44);

  it('goes from the folded bar to 60 % of the window', () => {
    expect(limits).toEqual({ min: 44, max: 600 });
  });

  it('never lets the maximum fall under the bar in a tiny window', () => {
    expect(heightLimits(50, 44)).toEqual({ min: 44, max: 44 });
  });

  it('clamps a height between the limits', () => {
    expect(clampHeight(10, limits)).toBe(44);
    expect(clampHeight(300, limits)).toBe(300);
    expect(clampHeight(900, limits)).toBe(600);
  });

  it('turns a share into pixels and back', () => {
    expect(heightOfShare(0.3, 1000)).toBe(300);
    expect(shareOfHeight(300, 1000)).toBeCloseTo(0.3);
    expect(shareOfHeight(300, 0)).toBe(DEFAULT_SHARE);
  });

  it('reads back a stored share, or the default for anything else', () => {
    expect(sanitizeShare(0.4)).toBe(0.4);
    expect(sanitizeShare(0.9)).toBe(MAX_SHARE);
    for (const bad of [0, -1, NaN, Infinity, '0.4', null, undefined]) {
      expect(sanitizeShare(bad)).toBe(DEFAULT_SHARE);
    }
  });

  it('moves by a step of the window with the arrow keys, inside the limits', () => {
    const step = 1000 * KEY_STEP_SHARE;
    expect(stepHeight(300, true, 1000, limits)).toBe(300 + step);
    expect(stepHeight(300, false, 1000, limits)).toBe(300 - step);
    expect(stepHeight(595, true, 1000, limits)).toBe(600);
    expect(stepHeight(50, false, 1000, limits)).toBe(44);
  });

  it('picks the tier by height, at the thresholds in rem', () => {
    expect(tierOf(44)).toBe('low');
    expect(tierOf(11 * 16 - 1)).toBe('low');
    expect(tierOf(11 * 16)).toBe('medium');
    expect(tierOf(20 * 16 - 1)).toBe('medium');
    expect(tierOf(20 * 16)).toBe('tall');
  });

  it('counts the thresholds in the size of the rem it is given', () => {
    expect(tierOf(200, 20)).toBe('low');
    expect(tierOf(200, 10)).toBe('tall');
  });
});
