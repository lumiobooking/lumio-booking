
import { GRID_SAFE_X, gridSafe, SHEET as TALL } from './design-recipe';
import { ALL_RECIPES as EVERY } from './design-recipes';
describe('rt627 words stay where Facebook’s photo grid still shows them', () => {
  const lo = TALL.w * GRID_SAFE_X; const hi = TALL.w * (1 - GRID_SAFE_X);
  it('on every look, no word sits in the outer tenth of the width once drawn', () => {
    for (const r of Object.values(EVERY)) for (const l of r.layers) {
      if (l.k !== 'text') continue; const g = gridSafe(l);
      if (Math.abs(g.rot ?? 0) === 90) { const cx = g.x + g.w / 2; expect(cx - g.h / 2).toBeGreaterThanOrEqual(lo - 0.5); expect(cx + g.h / 2).toBeLessThanOrEqual(hi + 0.5); continue; }
      if (g === l && (l.x < lo || l.x + l.w > hi)) { expect(Math.min(l.x + l.w, hi) - Math.max(l.x, lo)).toBeLessThan(120); continue; } // the rare box too small to narrow
      expect(g.x).toBeGreaterThanOrEqual(lo); expect(g.x + g.w).toBeLessThanOrEqual(hi); expect(g.w).toBeGreaterThanOrEqual(120);
    }
  });
  it('a box already inside is left exactly as it was; height and everything else are never touched', () => {
    const inside = { k: 'text' as const, role: 'headline' as const, face: 'soft' as const, c: 'ink' as const, max: 90, x: 200, y: 40, w: 600, h: 200 };
    expect(gridSafe(inside)).toBe(inside);
    const wide = { ...inside, x: 64, w: 952 }; const g = gridSafe(wide);
    expect([g.x, g.w, g.y, g.h, g.max]).toEqual([lo, hi - lo, 40, 200, 90]);
  });
  it('a name set up the side moves in whole, keeping its length', () => {
    const rail = { k: 'text' as const, role: 'salon' as const, face: 'display' as const, c: 'cream' as const, max: 90, x: -505, y: 620, w: 1200, h: 110, rot: -90 };
    const g = gridSafe(rail); expect(g.w).toBe(1200); expect(g.h).toBe(110); expect(g.x + g.w / 2 - g.h / 2).toBeCloseTo(lo, 5);
  });
});
