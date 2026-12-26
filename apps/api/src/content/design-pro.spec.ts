/**
 * rt692 — a designer's collection for each trade: six looks per manner, worn only by the trades of that manner.
 * (Every one of them also passes the recipe checker: recipe-check.spec.)
 */
import { RECIPES_BY_TRADE, recipesFor, withPro } from './design-recipes';
import { PRO_BY_MANNER, PRO_RECIPES } from '../../../web/src/lib/design-recipes-pro';
import { GRID_SAFE_X, SHEET } from '../../../web/src/lib/design-recipe';

const pro = (t: string) => RECIPES_BY_TRADE[t].filter((r) => r.key.startsWith('pro-')).map((r) => r.key).sort();
const keys = (m: keyof typeof PRO_BY_MANNER) => PRO_BY_MANNER[m].map((r) => r.key).sort();

describe('rt692 a designer collection per trade', () => {
  it('thirty looks, six per manner, each its own', () => {
    expect(PRO_RECIPES).toHaveLength(30); expect(new Set(PRO_RECIPES.map((r) => r.key)).size).toBe(30);
    for (const m of Object.keys(PRO_BY_MANNER) as (keyof typeof PRO_BY_MANNER)[]) expect(PRO_BY_MANNER[m]).toHaveLength(6);
  });
  it('each trade wears the six of its own manner and none of another', () => {
    for (const t of ['NAIL', 'LASH', 'HAIR']) expect(pro(t)).toEqual(keys('BEAUTY'));
    for (const t of ['SPA', 'MASSAGE']) expect(pro(t)).toEqual(keys('CALM'));
    for (const t of ['RESTAURANT', 'FAST_FOOD']) expect(pro(t)).toEqual(keys('FOOD'));
    expect(pro('CAFE')).toEqual(keys('CAFE'));
    for (const t of ['DENTAL', 'REAL_ESTATE', 'SERVICE']) expect(pro(t)).toEqual(keys('CLEAN'));
  });
  it('the API names each look as the renderer does', () => {
    const names = new Map(PRO_RECIPES.map((r) => [r.key, r.name.vi]));
    for (const t of Object.keys(RECIPES_BY_TRADE)) for (const r of RECIPES_BY_TRADE[t]) if (r.key.startsWith('pro-')) expect(r.name).toBe(names.get(r.key));
  });
  it('a trade keeps its own first look; the designer looks are spread, not bunched', () => {
    expect(RECIPES_BY_TRADE.RESTAURANT[0].key).toBe('paper-slip'); expect(RECIPES_BY_TRADE.NAIL[0].key).toBe('taped-polaroid');
    const at = RECIPES_BY_TRADE.NAIL.map((r, i) => (r.key.startsWith('pro-') ? i : -1)).filter((i) => i >= 0);
    for (let i = 1; i < at.length; i += 1) expect(at[i] - at[i - 1]).toBeGreaterThan(2);
    const own = Array.from({ length: 4 }, (_, i) => ({ key: `o${i}`, name: 'x', min: 1 }));
    expect(withPro(own, [{ key: 'p0', name: 'p', min: 1 }, { key: 'p1', name: 'p', min: 1 }]).map((r) => r.key)).toEqual(['o0', 'p0', 'o1', 'o2', 'p1', 'o3']);
  });
  it('an unknown trade is given the clear-and-trusted collection', () => {
    const seen = new Set<string>(); for (let d = 0; d < 80; d += 1) for (const r of recipesFor('SOMETHING_NEW', 1, d)) seen.add(r.key);
    expect([...seen].some((k) => keys('CLEAN').includes(k))).toBe(true);
    expect([...seen].some((k) => keys('FOOD').includes(k))).toBe(false);
  });
  it('feed type stays inside the photo-grid band; only the post\u2019s four roles are drawn', () => {
    const lo = SHEET.w * GRID_SAFE_X; const hi = SHEET.w * (1 - GRID_SAFE_X);
    for (const r of PRO_RECIPES) {
      for (const l of r.layers) if (l.k === 'text') { expect(l.x).toBeGreaterThanOrEqual(lo); expect(l.x + l.w).toBeLessThanOrEqual(hi); }
      for (const l of [...r.layers, ...r.wide]) if (l.k === 'text') expect(['headline', 'cta', 'salon', 'link']).toContain(l.role);
    }
  });
});
