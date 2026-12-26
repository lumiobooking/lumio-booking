/**
 * rt654 — the shop's seal looks before it lands: never on lettering, a label or an ornament.
 */
import { CALM, CORNERS, WORDS, logoShape, patchEnergy, patchHard, pickCorner, sealBox, sealCost } from './design-seal';

const patch = (w: number, h: number, paint: (x: number, y: number) => number) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const v = paint(x, y); const i = (y * w + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
  return d;
};

describe('rt654 — where the seal goes', () => {
  it('a flat ground and a soft gradient are calm; a small label in a flat corner is not', () => {
    expect(patchEnergy(patch(216, 216, () => 120), 216, 216)).toBe(0);
    expect(patchEnergy(patch(216, 216, (x) => 80 + x / 4), 216, 216)).toBeLessThanOrEqual(CALM);
    // a page number on a plate: 100×56 of light on dark, the rest flat — an average barely moves, the share of edges does
    const label = patch(216, 216, (x, y) => (x > 90 && x < 190 && y > 20 && y < 76 ? ((x + y) % 14 < 7 ? 240 : 30) : 60));
    expect(patchEnergy(label, 216, 216)).toBeGreaterThan(CALM);
  });
  it('takes the owner\'s corner (top right) when it is calm, the next calm one when it is not, the calmest when none is', () => {
    expect(pickCorner({ tr: 0.2, tl: 0, br: 0, bl: 0 })).toBe('tr');
    expect(pickCorner({ tr: 9, tl: 0.4, br: 0, bl: 0 })).toBe('tl');
    expect(pickCorner({ tr: 9, tl: 8, br: 1.1, bl: 0 })).toBe('br');
    expect(pickCorner({ tr: 9, tl: 8, br: 7, bl: 5 })).toBe('bl');
    expect(CORNERS[0]).toBe('tr');
  });
  it('sits inside the picture with a margin, a fifth of its short side across', () => {
    for (const c of CORNERS) {
      const b = sealBox(1080, 1350, c);
      expect(b.d).toBe(216);
      expect(b.cx - b.d / 2).toBeGreaterThanOrEqual(50); expect(b.cx + b.d / 2).toBeLessThanOrEqual(1030);
      expect(b.cy - b.d / 2).toBeGreaterThanOrEqual(50); expect(b.cy + b.d / 2).toBeLessThanOrEqual(1300);
    }
    expect(sealBox(1200, 900, 'tr').d).toBe(180);
  });
});


/** rt689 — the logo file is read before it is drawn, so any shop's upload sits well in the seal. */
describe('rt689 logoShape', () => {
  const N = 40;
  const patch = (paint: (x: number, y: number) => [number, number, number, number]) => {
    const px = new Uint8ClampedArray(N * N * 4);
    for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) px.set(paint(x, y), (y * N + x) * 4);
    return px;
  };
  const rect = { x: 0, y: 0, w: N, h: N };
  const inMark = (x: number, y: number) => x >= 12 && x < 28 && y >= 14 && y < 26;

  it('a gold mark on a black square: the ground is black and the wide margins are cut off', () => {
    const s = logoShape(patch((x, y) => (inMark(x, y) ? [212, 175, 55, 255] : [0, 0, 0, 255])), N, rect);
    expect(s.kind).toBe('ground');
    expect(s.bg).toEqual([0, 0, 0]);
    expect(s.box.w).toBeLessThan(0.5);
    expect(s.box.x).toBeGreaterThan(0.2);
    expect(s.box.x + s.box.w).toBeLessThan(0.8);
  });
  it('a dark mark on a transparent ground keeps a white disc; a pale one asks for a dark disc', () => {
    const dark = logoShape(patch((x, y) => (inMark(x, y) ? [20, 20, 20, 255] : [0, 0, 0, 0])), N, rect);
    expect(dark).toMatchObject({ kind: 'mark', bg: null, light: false });
    expect(dark.box.w).toBeLessThan(0.5);
    expect(logoShape(patch((x, y) => (inMark(x, y) ? [255, 250, 240, 255] : [0, 0, 0, 0])), N, rect).light).toBe(true);
  });
  it('a picture that fills its frame is used whole, never trimmed against a ground it does not have', () => {
    const s = logoShape(patch((x, y) => [x * 6, y * 6, 120, 255]), N, rect);
    expect(s).toMatchObject({ kind: 'picture', bg: null, box: { x: 0, y: 0, w: 1, h: 1 } });
  });
  it('a wide wordmark drawn into the patch with empty bands above and below is read inside its own rectangle', () => {
    const r = { x: 0, y: 12, w: N, h: 16 };   // a 40×16 logo, contained
    const s = logoShape(patch((x, y) => (y >= 12 && y < 28 ? (x >= 4 && x < 36 && y >= 16 && y < 24 ? [30, 30, 30, 255] : [255, 255, 255, 255]) : [0, 0, 0, 0])), N, r);
    expect(s.kind).toBe('ground');
    expect(s.bg).toEqual([255, 255, 255]);
    expect(s.box.h).toBeLessThan(0.75);
  });
});


/** rt690 — the seal keeps off lettering: a headline is worse ground than a photograph, though it has fewer edges. */
describe('rt690 lettering under the seal', () => {
  const N = 120;
  const patch = (paint: (x: number, y: number) => number) => { const px = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) { const v = paint(x, y); px.set([v, v, v, 255], (y * N + x) * 4); } return px; };
  // big cream letters on a dark photo: wide flat bars, few edges for their area
  const headline = patch((x, y) => (Math.floor(x / 24) % 2 === 0 && y > 20 && y < 100 ? 235 : 40));
  // a photograph's texture: many small changes, none of them hard
  const texture = patch((x, y) => 110 + ((x * 7 + y * 13) % 5) * 9);
  it('big type has hard edges, a photograph has texture — and the type costs more', () => {
    expect(patchHard(headline, N, N)).toBeGreaterThan(WORDS);
    expect(patchHard(texture, N, N)).toBe(0);
    expect(patchEnergy(texture, N, N)).toBeGreaterThan(patchEnergy(headline, N, N));   // by texture alone the headline looked calmer: the old mistake
    expect(sealCost(patchEnergy(headline, N, N), patchHard(headline, N, N))).toBeGreaterThan(sealCost(patchEnergy(texture, N, N), patchHard(texture, N, N)));
  });
  it('the corner with the headline is the last one taken', () => {
    const cost = (px: Uint8ClampedArray) => sealCost(patchEnergy(px, N, N), patchHard(px, N, N));
    expect(pickCorner({ tr: cost(headline), tl: cost(headline), br: cost(texture), bl: cost(headline) })).toBe('br');
  });
  it('a smaller seal sits in the same corner, inside the picture', () => {
    const full = sealBox(1080, 1350, 'bl'); const small = sealBox(1080, 1350, 'bl', 0.62);
    expect(small.d).toBeLessThan(full.d);
    expect(small.cx - small.d / 2).toBe(full.cx - full.d / 2);
    expect(small.cy + small.d / 2).toBe(full.cy + full.d / 2);
  });
});
