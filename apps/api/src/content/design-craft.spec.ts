/**
 * rt691 — the twenty looks made by hand, and which trade wears them.
 * (Every one of them also passes the recipe checker: recipe-check.spec.)
 */
import { RECIPES_BY_TRADE, recipesFor, withCraft } from './design-recipes';
import { CRAFT_RECIPES } from '../../../web/src/lib/design-recipes-craft';
import { GRID_SAFE_X, SHEET, gridSafe } from '../../../web/src/lib/design-recipe';

const craft = (t: string) => RECIPES_BY_TRADE[t].filter((r) => r.key.startsWith('craft-')).map((r) => r.key);

describe('rt691 twenty looks made by hand', () => {
  it('there are twenty, each its own, each named in both languages', () => {
    expect(CRAFT_RECIPES).toHaveLength(20);
    expect(new Set(CRAFT_RECIPES.map((r) => r.key)).size).toBe(20);
    for (const r of CRAFT_RECIPES) { expect(r.key.startsWith('craft-')).toBe(true); expect(r.name.vi).toBeTruthy(); expect(r.name.en).toBeTruthy(); }
  });
  it('every trade wears them: all twenty for a nail salon, at least seventeen anywhere', () => {
    expect(craft('NAIL')).toHaveLength(20);
    for (const t of Object.keys(RECIPES_BY_TRADE)) expect(craft(t).length).toBeGreaterThanOrEqual(17);
  });
  it('what does not suit a trade is left out there: no paint dabs for food, nothing loud for a clinic', () => {
    for (const t of ['RESTAURANT', 'FAST_FOOD', 'CAFE', 'DENTAL']) expect(craft(t)).not.toContain('craft-shade-dabs');
    expect(craft('DENTAL')).not.toContain('craft-riso'); expect(craft('DENTAL')).not.toContain('craft-cut-letters');
    expect(craft('LASH')).toContain('craft-shade-dabs');
  });
  it('a trade keeps its own first look, and never shows two hand-made looks running', () => {
    expect(RECIPES_BY_TRADE.RESTAURANT[0].key).toBe('paper-slip'); expect(RECIPES_BY_TRADE.SPA[0].key).toBe('calm-band');
    const own = [{ key: 'a', name: 'A', min: 1 }, { key: 'b', name: 'B', min: 1 }];
    const woven = withCraft(own, 0).map((r) => r.key);
    expect(woven.slice(0, 4)).toEqual(['a', 'craft-taped-print', 'b', 'craft-instant-stack']);
    expect(withCraft(own, 0, ['craft-taped-print']).map((r) => r.key)).not.toContain('craft-taped-print');
  });
  it('two trades do not meet them in the same order', () => {
    expect(craft('NAIL')[0]).not.toBe(craft('RESTAURANT')[0]); expect(craft('CAFE')[0]).not.toBe(craft('SPA')[0]);
  });
  it('a one-photo post is never offered the look that needs two', () => {
    for (const t of Object.keys(RECIPES_BY_TRADE)) for (let d = 0; d < 60; d += 1) expect(recipesFor(t, 1, d).map((r) => r.key)).not.toContain('craft-this-or-that');
  });
  it('a shop is offered hand-made looks through its own wardrobe, like any other look', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 60; d += 1) for (const r of recipesFor('NAIL', 3, d, { id: 'tenant-a' })) seen.add(r.key);
    expect([...seen].some((k) => k.startsWith('craft-'))).toBe(true);
  });
  it('a word and the paper under it turn about one centre: no feed text box is moved by the photo-grid rule', () => {
    const lo = SHEET.w * GRID_SAFE_X; const hi = SHEET.w * (1 - GRID_SAFE_X);
    for (const r of CRAFT_RECIPES) for (const l of r.layers) {
      if (l.k !== 'text') continue;
      expect(l.x).toBeGreaterThanOrEqual(lo); expect(l.x + l.w).toBeLessThanOrEqual(hi); expect(gridSafe(l)).toBe(l);
    }
  });
  it('no look carries words of its own: the only text layers are the post\u2019s four roles', () => {
    for (const r of CRAFT_RECIPES) for (const l of [...r.layers, ...r.wide]) {
      if (l.k === 'text') expect(['headline', 'cta', 'salon', 'link']).toContain(l.role);
      expect(JSON.stringify(l)).not.toMatch(/"(text|label|words)":/);
    }
  });
});
