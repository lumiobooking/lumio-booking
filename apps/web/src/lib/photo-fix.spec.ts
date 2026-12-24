import { castFix, fixTables, isNoFix, keptAfterTurn, NO_FIX, readFix, tiltOf, toneFix } from './photo-fix';

/** w×h picture from a function of (x, y) → [r, g, b]. */
function paint(w: number, h: number, f: (x: number, y: number) => [number, number, number]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const [r, g, b] = f(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return d;
}
const gray = (w: number, h: number, f: (x: number, y: number) => number) => { const g = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) g[y * w + x] = f(x, y); return g; };
/** Shelves: soft-edged bars every 24 px, leaning `deg` clockwise. */
const shelves = (deg: number) => { const a = (deg * Math.PI) / 180; return gray(200, 160, (x, y) => 125 + 85 * Math.sin((2 * Math.PI * (y * Math.cos(a) - x * Math.sin(a))) / 24)); };

describe('rt596 photo fix — levels and the middle tone', () => {
  it('a full-range, normally lit picture is left exactly as it is', () => {
    const d = paint(64, 64, (x, y) => { const v = Math.round(((x + y) / 126) * 255); return [v, v, v]; });
    expect(toneFix(d)).toEqual({ black: 0, white: 255, gamma: 1 });
  });
  it('a flat, washed-out picture is stretched a little at both ends, never hard', () => {
    const d = paint(64, 64, (x) => { const v = 70 + Math.round((x / 63) * 110); return [v, v, v]; });   // 70..180
    const t = toneFix(d);
    expect(t.black).toBeGreaterThan(0); expect(t.black).toBeLessThanOrEqual(32);
    expect(t.white).toBeLessThan(255); expect(t.white).toBeGreaterThanOrEqual(214);
  });
  it('a dark picture has its middle lifted, within a gentle limit', () => {
    const d = paint(64, 64, (x) => { const v = x < 60 ? 20 + Math.round((x / 59) * 40) : 250; return [v, v, v]; });
    const t = toneFix(d);
    expect(t.gamma).toBeLessThan(1); expect(t.gamma).toBeGreaterThanOrEqual(0.8);
  });
  it('a bright, airy picture is never darkened — that is a look, not a fault', () => {
    const d = paint(64, 64, (x) => { const v = x < 4 ? 5 : 200 + Math.round((x / 63) * 55); return [v, v, v]; });
    expect(toneFix(d).gamma).toBe(1);
  });
});

describe('rt596 photo fix — the colour cast', () => {
  it('white things under yellow lamps are pulled back toward white, by no more than 7 %', () => {
    const d = paint(64, 64, (x) => (x > 48 ? [236, 222, 196] : [90, 70, 50]));
    const [r, g, b] = castFix(d);
    expect(r).toBeLessThan(1); expect(b).toBeGreaterThan(1);
    for (const v of [r, g, b]) { expect(v).toBeGreaterThanOrEqual(0.93); expect(v).toBeLessThanOrEqual(1.07); }
  });
  it('neutral highlights mean no cast: nothing is touched', () => {
    expect(castFix(paint(64, 64, (x) => (x > 48 ? [230, 230, 228] : [80, 60, 40])))).toEqual([1, 1, 1]);
  });
  it('a brightest thing that is plainly coloured (a red sign, skin, wood) is not mistaken for a cast', () => {
    expect(castFix(paint(64, 64, (x) => (x > 48 ? [240, 150, 120] : [60, 60, 60])))).toEqual([1, 1, 1]);
  });
  it('blown-out pixels say nothing about colour', () => {
    expect(castFix(paint(64, 64, (x) => (x > 48 ? [255, 255, 255] : [60, 60, 60])))).toEqual([1, 1, 1]);
  });
});

describe('rt596 photo fix — the tilt', () => {
  it('level shelves are left alone', () => { expect(tiltOf(shelves(0), 200, 160)).toBe(0); });
  it('shelves leaning 3° are read as about 3°, either way', () => {
    expect(tiltOf(shelves(3), 200, 160)).toBeGreaterThan(2); expect(tiltOf(shelves(3), 200, 160)).toBeLessThan(4);
    expect(tiltOf(shelves(-3), 200, 160)).toBeLessThan(-2); expect(tiltOf(shelves(-3), 200, 160)).toBeGreaterThan(-4);
  });
  it('a lean under 1.2° is not worth a turn', () => { expect(tiltOf(shelves(0.6), 200, 160)).toBe(0); });
  it('a steep diagonal is a composition, not a mistake: no turn', () => { expect(tiltOf(shelves(20), 200, 160)).toBe(0); });
  it('a picture with no straight lines (a round bowl, soft noise) is never turned', () => {
    const bowl = gray(200, 160, (x, y) => (Math.hypot(x - 100, y - 80) < 60 ? 200 : 50));
    expect(tiltOf(bowl, 200, 160)).toBe(0);
    let s = 7; const noise = gray(200, 160, () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % 256; });
    expect(tiltOf(noise, 200, 160)).toBe(0);
    expect(tiltOf(gray(200, 160, () => 128), 200, 160)).toBe(0);
  });
  it('a tiny picture is not judged', () => { expect(tiltOf(new Uint8ClampedArray(100), 10, 10)).toBe(0); });
});

describe('rt596 photo fix — applying it', () => {
  it('no fix is the identity table', () => {
    const [r] = fixTables(NO_FIX);
    expect(isNoFix(NO_FIX)).toBe(true);
    expect([r[0], r[17], r[128], r[255]]).toEqual([0, 17, 128, 255]);
  });
  it('levels map black to 0 and white to 255; a lift raises the middle; a gain moves one channel only', () => {
    const [r, g] = fixTables({ black: 20, white: 220, gamma: 0.8, gain: [1.05, 1, 1], turn: 0 });
    expect(g[20]).toBe(0); expect(g[220]).toBe(255); expect(g[120]).toBeGreaterThan(128);
    expect(r[120]).toBeGreaterThan(g[120]);
  });
  it('a turn keeps the largest upright rectangle: a little is lost, more for a bigger turn', () => {
    expect(keptAfterTurn(1000, 800, 0)).toBe(1);
    const a = keptAfterTurn(1000, 800, 2); const b = keptAfterTurn(1000, 800, 5);
    expect(a).toBeLessThan(1); expect(a).toBeGreaterThan(0.94); expect(b).toBeLessThan(a); expect(b).toBeGreaterThan(0.88);
  });
  it('a good picture reads as needing nothing at all', () => {
    const d = paint(96, 96, (x, y) => { const v = Math.round(((x * 7 + y * 13) % 256)); return [v, v, v]; });
    expect(isNoFix(readFix(d, 96, 96))).toBe(true);
  });
});
