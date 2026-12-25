/**
 * rt654 — the shop's seal looks before it lands: never on lettering, a label or an ornament.
 */
import { CALM, CORNERS, patchEnergy, pickCorner, sealBox } from './design-seal';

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
