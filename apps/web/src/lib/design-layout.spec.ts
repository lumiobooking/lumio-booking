import { coverRect, ease, holdsFor, inkOn, luma, musicPlan, popIn, textZone, wordTimes } from './design-layout';

describe('rt367 trade-aware layout', () => {
  it('a crop slides toward the subject, never past the picture\'s edge', () => {
    // a wide 2000×1000 photo into a 1080×1350 frame: the crop moves left/right only
    const mid = coverRect(2000, 1000, 1080, 1350);
    expect(mid.y).toBe(0);
    expect(mid.x).toBeCloseTo((1080 - mid.dw) / 2);
    expect(coverRect(2000, 1000, 1080, 1350, 1, 0, 0.5).x).toBe(0);
    expect(coverRect(2000, 1000, 1080, 1350, 1, 1, 0.5).x).toBeCloseTo(1080 - mid.dw);
    const left = coverRect(2000, 1000, 1080, 1350, 1, 0.2, 0.5);
    expect(left.x).toBeLessThanOrEqual(0); expect(left.x).toBeGreaterThan(mid.x);
  });

  it('reel words stay clear of the platform\'s buttons; cover words keep a margin', () => {
    const top = textZone(1080, 1920, 'top', true); const bottom = textZone(1080, 1920, 'bottom', true);
    expect(top.top).toBeGreaterThanOrEqual(1920 * 0.12);
    expect(bottom.bottom).toBeLessThanOrEqual(1920 * 0.78);
    expect(top.bottom).toBeLessThanOrEqual(bottom.top + 1);
    expect(textZone(1080, 1350, 'bottom', false).bottom).toBeCloseTo(1350 * 0.96);
  });

  it('ink follows the light behind the words; the middle grey asks for a veil', () => {
    expect(luma(255, 255, 255)).toBeCloseTo(1); expect(luma(0, 0, 0)).toBe(0);
    expect(inkOn(0.8)).toEqual({ ink: 'dark', veil: false });
    expect(inkOn(0.05)).toEqual({ ink: 'light', veil: false });
    expect(inkOn(0.3).veil).toBe(true);
  });

  it('eases in and out within 0–1', () => {
    expect(ease(0)).toBe(0); expect(ease(1)).toBe(1); expect(ease(0.5)).toBeCloseTo(0.5);
    expect(ease(-3)).toBe(0); expect(ease(9)).toBe(1);
  });

  it('music follows the trade\'s mood in today\'s styles: ambient for a spa, garage for fast food, no drums when calm', () => {
    expect(musicPlan('calm')).toMatchObject({ genre: 'ambient', kick: false, hat: false, pump: 0 });
    expect(musicPlan('elegant').genre).toBe('dreamy');
    expect(musicPlan('warm')).toMatchObject({ genre: 'lofi_house', crackle: true });
    expect(musicPlan('upbeat')).toMatchObject({ genre: 'garage', kick: true });
    expect(musicPlan('upbeat').swing).toBeGreaterThan(musicPlan('warm').swing);
    expect(musicPlan('upbeat').bpm).toBeGreaterThan(musicPlan('calm').bpm);
    expect(musicPlan(undefined).genre).toBe('chill_pop');
  });

  it('kinetic type: words land one at a time and pop in, overshooting a little', () => {
    expect(wordTimes(3)).toEqual([0.15, 0.28, 0.41]);
    expect(wordTimes(0)).toEqual([]);
    expect(popIn(-0.1)).toEqual({ scale: 0.82, alpha: 0 });
    expect(popIn(0.13).scale).toBeGreaterThan(1);
    expect(popIn(0.5)).toEqual({ scale: 1, alpha: 1 });
  });

  it('photo holds follow the trade\'s pace, within sane bounds, five photos at most', () => {
    expect(holdsFor(3, 3)).toEqual([3, 3, 3]);
    expect(holdsFor(7, 1.6)).toEqual([1.6, 1.6, 1.6, 1.6, 1.6]);
    expect(holdsFor(2, 9)).toEqual([3.2, 3.2]);
    expect(holdsFor(0, 2)).toEqual([]);
  });
});
