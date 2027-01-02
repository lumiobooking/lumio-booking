/** rt767 — the work is put where it can be seen: in a template's box, in a clip that moves, in a photo look with words over it. */
import { frameOn, type Box } from './reel-frame';
import { cleanSubject, detailOf, liven, placeIn, windowsIn, type Subject } from './design-clear';
import { aimAtTime, aimedOf, guessPath, momentsOf, seenScores, type Moment } from './subject-look';

const at = (v: ReturnType<typeof frameOn>, b: Box) => ({ l: v.x + b[0] * v.w, t: v.y + b[1] * v.h, r: v.x + b[2] * v.w, b: v.y + b[3] * v.h });
describe('a source in a box', () => {
  it('always fills the box, and the work stays whole in it wherever it stood in the picture', () => {
    for (const [pw, ph] of [[1080, 1920], [1920, 1080], [1000, 1000]]) for (const [bw, bh] of [[1080, 1920], [900, 900], [930, 400], [500, 580]]) for (const c of [[0.2, 0.2], [0.8, 0.25], [0.5, 0.8], [0.15, 0.85]]) {
      const b: Box = [c[0] - 0.1, c[1] - 0.07, c[0] + 0.1, c[1] + 0.07]; const v = frameOn(pw, ph, bw, bh, b, { z: 1.9 }); const q = at(v, b);
      expect(v.x).toBeLessThanOrEqual(0.01); expect(v.y).toBeLessThanOrEqual(0.01); expect(v.x + v.w).toBeGreaterThanOrEqual(bw - 0.01); expect(v.y + v.h).toBeGreaterThanOrEqual(bh - 0.01); expect(v.gap).toBeLessThan(0.02);
      expect(q.l).toBeGreaterThanOrEqual(-1); expect(q.r).toBeLessThanOrEqual(bw + 1); expect(q.t).toBeGreaterThanOrEqual(-1); expect(q.b).toBeLessThanOrEqual(bh + 1);
    }
  });
  it('work low in the picture is lifted above the words when words lie there, and never otherwise', () => {
    const low: Box = [0.35, 0.68, 0.65, 0.84]; const up = frameOn(1080, 1920, 1080, 1920, low, { ay: 0.235, room: 0.34, lift: true }); expect(at(up, low).b).toBeLessThan(1000); expect(up.gap).toBeGreaterThan(0); expect(up.gap).toBeLessThanOrEqual(1920 * 0.42 + 1);
    expect(frameOn(1080, 1920, 1080, 1920, low, { ay: 0.235, room: 0.34 }).gap).toBe(0);
  });
  it('a close-up asked for is taken back when the work would run out of the box', () => { expect(frameOn(1000, 1000, 500, 500, [0.1, 0.1, 0.9, 0.9], { z: 2 }).w).toBeLessThan(600); });
  it('nothing known: the middle, as before', () => { const v = frameOn(1000, 2000, 500, 500, null, {}); expect(v.w).toBe(500); expect(v.y).toBeCloseTo(250 - 520, 0); });
});

describe('a clip that moves', () => {
  const path: Moment[] = [{ t: 1, box: [0, 0, 0.2, 0.2], best: [0.1, 0.1] }, { t: 3, box: [0.6, 0.6, 0.8, 0.8], best: [0.7, 0.7] }];
  it('is followed from one moment to the next', () => { expect(aimAtTime(path, 0).best).toEqual([0.1, 0.1]); expect(aimAtTime(path, 9).best).toEqual([0.7, 0.7]); const m = aimAtTime(path, 2); expect(m.best[0]).toBeCloseTo(0.4, 5); expect(m.box[2]).toBeCloseTo(0.5, 5); });
  it('three to eight moments, all inside it', () => { for (const d of [0, 0.2, 2, 5, 14, 90]) { const m = momentsOf(d); expect(m.length).toBeLessThanOrEqual(8); for (const t of m) { expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThanOrEqual(Math.max(d, 0)); } } expect(momentsOf(2)).toHaveLength(3); });
  it('the long look lands where the product is there', () => { const D = 6; const asked = momentsOf(D); const only = [{ ...path[0], t: asked[asked.length - 1] }]; const s = seenScores(Array.from({ length: 12 }, () => 1), 0.5, only, D); expect(s[0]).toBeLessThan(0.2); expect(s[11]).toBe(1); expect(seenScores([1, 1], 0.5, null, D)).toEqual([1, 1]); });
  it('a broken answer is no answer', () => { expect(aimedOf({ done: true, subject: { box: [0, 0, 2, 1] }, path: [{ t: 'x' }, null] })).toEqual({ subject: null, path: null }); expect(aimedOf(null)).toEqual({ subject: null, path: null }); expect(cleanSubject({ box: [0.1, 0.1, 0.11, 0.9] })).toBeNull(); });
});

describe('a photo window partly under something', () => {
  const N = 22; const seen = (f: (u: number, v: number) => boolean) => Uint8Array.from({ length: N * N }, (_, k) => (f((k % N) / N, Math.floor(k / N) / N) ? 1 : 0)); const s: Subject = { box: [0.3, 0.6, 0.7, 0.8], best: [0.5, 0.7] };
  it('the photo slides until the work is in the part that is seen', () => {
    const r = placeIn({ w: 1080, h: 1350, zoom: 1 }, seen((_u, v) => v < 0.55), 1080, 1920, s); expect(r.share).toBe(1); expect(r.laid.y + 0.784 * r.laid.h).toBeLessThan((13 / 22) * 1350 + 1); /* squares 0–12 are open; the outer 8 % of the box is margin */
    expect(r.laid.x).toBeLessThanOrEqual(0); expect(r.laid.y + r.laid.h).toBeGreaterThanOrEqual(1350);
  });
  it('a look that leaves it no place says so', () => { expect(placeIn({ w: 1080, h: 1350, zoom: 1 }, seen((_u, v) => v < 0.12), 1080, 1350, s).share).toBeLessThan(0.4); });
  it('a close-up is of the best point, not of the middle', () => { const r = placeIn({ w: 400, h: 400, zoom: 2 }, seen(() => true), 1000, 1000, { box: [0, 0, 1, 1], best: [0.2, 0.3] }); expect(r.share).toBe(1); expect(r.laid.x + 0.2 * r.laid.w).toBeGreaterThan(0); expect(r.laid.x + 0.2 * r.laid.w).toBeLessThan(400); expect(r.laid.x + 0.5 * r.laid.w).toBeGreaterThan(200); });
  it('a blurred ground is no window; a polaroid\'s window is its picture, not its card', () => { const w = windowsIn([{ k: 'photo', blur: 20, x: 0, y: 0, w: 1, h: 1 }, { k: 'fill' }, { k: 'photo', polaroid: true, x: 0, y: 0, w: 100, h: 130 }], 2); expect(w).toHaveLength(1); expect(w[0]).toMatchObject({ at: 2, i: 0 }); expect(w[0].h).toBeLessThan(110); });
});

describe('rt768 a photo nobody could read is still not cut on an empty part of it', () => {
  // 40×40 picture, flat but for a busy patch round (cx, cy)
  const pic = (cx: number, cy: number, amp = 200) => { const d = new Uint8ClampedArray(40 * 40 * 4).fill(120); for (let y = 0; y < 40; y += 1) for (let x = 0; x < 40; x += 1) if (Math.hypot(x - cx * 40, y - cy * 40) < 6 && (x + y) % 2) d[(y * 40 + x) * 4] = 120 + amp / 2; return detailOf(d, 40, 40); };
  it('an empty middle gives way to where there is something to see; the photo still fills the window', () => {
    const r = { x: -250, y: -250, dw: 1000, dh: 1000 }; const to = liven(r, 500, 500, pic(0.15, 0.8)); const X = 0.15 * 1000 + to.x; const Y = 0.8 * 1000 + to.y;
    expect(X).toBeGreaterThan(0); expect(X).toBeLessThan(500); expect(Y).toBeGreaterThan(0); expect(Y).toBeLessThan(500); expect(to.x).toBeLessThanOrEqual(0); expect(to.x + to.dw).toBeGreaterThanOrEqual(500); expect(to.y).toBeLessThanOrEqual(0); expect(to.y + to.dh).toBeGreaterThanOrEqual(500);
  });
  it('a crop that shows something is left alone, and so is a flat picture, or one that could not be looked at', () => { const r = { x: -250, y: -250, dw: 1000, dh: 1000 }; expect(liven(r, 500, 500, pic(0.5, 0.5))).toBe(r); expect(liven(r, 500, 500, pic(0.5, 0.5, 0))).toBe(r); expect(liven(r, 500, 500, null)).toBe(r); });
});

describe('rt769 a clip nobody could read', () => {
  const at = (cx: number, cy: number) => { const d = new Uint8ClampedArray(23 * 40 * 4).fill(120); for (let y = 0; y < 40; y += 1) for (let x = 0; x < 23; x += 1) if (Math.hypot(x / 23 - cx, (y / 40 - cy) * 1.7) < 0.2 && (x + y) % 2) d[(y * 23 + x) * 4] = 230; return detailOf(d, 23, 40); };
  const holds = (m: Moment, cx: number, cy: number) => { expect(m.box[0]).toBeLessThan(cx); expect(m.box[2]).toBeGreaterThan(cx); expect(m.box[1]).toBeLessThan(cy); expect(m.box[3]).toBeGreaterThan(cy); for (const v of [...m.box, ...m.best]) { expect(v).toBeGreaterThanOrEqual(-1e-9); expect(v).toBeLessThanOrEqual(1 + 1e-9); } };
  it('is framed where there is most to see, and followed as it moves', () => { const g = guessPath([{ t: 1, m: at(0.3, 0.25) }, { t: 2, m: null }, { t: 3, m: at(0.65, 0.75) }])!; expect(g.map((m) => m.t)).toEqual([1, 3]); holds(g[0], 0.3, 0.25); holds(g[1], 0.65, 0.75); expect(Math.hypot(g[1].best[0] - 0.65, g[1].best[1] - 0.75)).toBeLessThan(0.2); });
  it('the point of an older reading is kept while something is there, and left when nothing is', () => { holds(guessPath([{ t: 0, m: at(0.5, 0.5) }], [0.45, 0.55])![0], 0.45, 0.55); holds(guessPath([{ t: 0, m: at(0.5, 0.7) }], [0.3, 0.15])![0], 0.5, 0.7); });
  it('no picture, no guess', () => { expect(guessPath([])).toBeNull(); expect(guessPath([{ t: 0, m: null }])).toBeNull(); });
});
