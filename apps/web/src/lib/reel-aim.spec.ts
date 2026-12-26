/**
 * rt695 — every shot of a reel is framed on the work, where the reading of its file says the work is.
 */
import { AIM_MAX_ZOOM, aimAt, paintShot, reelPalette, reelPlan, REEL_FORMATS } from './reel-format';
import { coverRect } from './design-layout';
import { focusOf } from '../../../api/src/content/autopilot.service';

describe('rt695 a reel looks at the work', () => {
  it('with no point known, the framing is exactly as it was', () => {
    expect(aimAt(1.2, [0.42, 0.46], null)).toEqual({ zoom: 1.2, focus: [0.42, 0.46] });
    expect(aimAt(1, [0.5, 0.5], undefined)).toEqual({ zoom: 1, focus: [0.5, 0.5] });
    expect(aimAt(1, [0.5, 0.5], [NaN, 0.5])).toEqual({ zoom: 1, focus: [0.5, 0.5] });
  });
  it('the crop is centred on the work, keeping only a small part of the framing\u2019s own drift', () => {
    const a = aimAt(1, [0.5, 0.5], [0.7, 0.8]); expect(a.focus[0]).toBeCloseTo(0.7); expect(a.focus[1]).toBeCloseTo(0.8);
    const b = aimAt(1.4, [0.42, 0.46], [0.7, 0.8]); expect(Math.abs(b.focus[0] - 0.7)).toBeLessThan(0.05); expect(Math.abs(b.focus[1] - 0.8)).toBeLessThan(0.05);
  });
  it('a clip the shape of the frame is stepped into, so the crop has room to move — never past what stays sharp', () => {
    expect(aimAt(1, [0.5, 0.5], [0.5, 0.5]).zoom).toBe(1); // work already in the middle: no step in
    expect(aimAt(1, [0.5, 0.5], [0.5, 0.8]).zoom).toBeGreaterThan(1.3);
    for (const at of [[0, 0], [1, 1], [0.95, 0.05]] as const) expect(aimAt(1, [0.5, 0.5], at).zoom).toBeLessThanOrEqual(AIM_MAX_ZOOM);
    expect(aimAt(1.5, [0.5, 0.5], [0.5, 0.55]).zoom).toBe(1.5); // a closer framing is never pulled back
  });
  it('in a phone clip (9:16 in a 9:16 frame) the work really moves toward the middle of the screen', () => {
    const W = 1080; const H = 1920; const at: [number, number] = [0.7, 0.8];
    const where = (zoom: number, focus: [number, number]) => { const c = coverRect(1080, 1920, W, H, zoom, focus[0], focus[1]); return [(c.x + at[0] * c.dw) / W, (c.y + at[1] * c.dh) / H]; };
    const before = where(1, [0.5, 0.5]); const a = aimAt(1, [0.5, 0.5], at); const after = where(a.zoom, a.focus);
    expect(before).toEqual([0.7, 0.8]); // untouched: the work sits low and to the right
    expect(Math.abs(after[1] - 0.5)).toBeLessThan(Math.abs(before[1] - 0.5) - 0.1); expect(Math.abs(after[0] - 0.5)).toBeLessThan(Math.abs(before[0] - 0.5));
    expect(after[0]).toBeGreaterThan(0.1); expect(after[0]).toBeLessThan(0.9); expect(after[1]).toBeLessThan(0.9); // and it is on screen
  });
  it('every format paints with points for some sources and none for others', () => {
    const grad = { addColorStop: () => undefined };
    const base: Record<string, unknown> = { canvas: { width: 1080, height: 1920 }, measureText: (t: string) => ({ width: String(t).length * 20 }), createLinearGradient: () => grad, createRadialGradient: () => grad };
    const ctx = new Proxy(base, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: (o, k: string, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
    const pal = reelPalette('#B4533C', null);
    for (const f of REEL_FORMATS) { const plan = reelPlan(f, 3, 5); plan.shots.forEach((s, i) => expect(() => paintShot(ctx, 1080, 1920, plan, i, s.len / 2, [], pal, null, 'craft', [[0.2, 0.8], null])).not.toThrow()); }
  });
  it('the API sends the point the reading found, and nothing for a file never read', () => {
    expect(focusOf({ fx: 0.713, fy: 0.801, tone: 'light', shot: 'detail' })).toEqual([0.71, 0.8]);
    expect(focusOf({ focus: [0.2, 0.9] })).toEqual([0.2, 0.9]);
    expect(focusOf(null)).toBeNull(); expect(focusOf(undefined)).toBeNull(); expect(focusOf('x')).toBeNull();
    const far = focusOf({ fx: 7, fy: -2 })!; expect(far[0]).toBeLessThanOrEqual(1); expect(far[1]).toBeGreaterThanOrEqual(0);
  });
});
