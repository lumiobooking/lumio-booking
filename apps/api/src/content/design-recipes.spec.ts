import { RECIPES_BY_TRADE, recipesFor, suitsCount } from './design-recipes';

describe('rt607 which looks a post is offered', () => {
  it('offers a nail post three different looks', () => {
    const r = recipesFor('nail', 1, 4);
    expect(r).toHaveLength(3);
    expect(new Set(r.map((x) => x.key)).size).toBe(3);
  });
  it('never offers a look that needs more photos than the post has', () => {
    for (let d = 0; d < 31; d += 1) for (const x of recipesFor('NAIL', 1, d)) expect(x.min).toBe(1);
  });
  it('walks through the whole library over a month, so the feed does not repeat', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 31; d += 1) for (const x of recipesFor('NAIL', 4, d, null, 1)) seen.add(x.key);
    expect(seen.size).toBe(RECIPES_BY_TRADE.NAIL.filter((r) => suitsCount(r.key, 1)).length);
  });
  it('gives a post on consecutive days a different first look', () => {
    expect(recipesFor('NAIL', 1, 10)[0].key).not.toBe(recipesFor('NAIL', 1, 11)[0].key);
  });
  it('gives each trade its own wardrobe: a restaurant never gets the nail shade row, a nail salon never the paper slip', () => {
    const keys = (t: string) => RECIPES_BY_TRADE[t].map((r) => r.key);
    expect(keys('RESTAURANT')).not.toContain('shade-row'); expect(keys('NAIL')).not.toContain('paper-slip');
    expect(keys('RESTAURANT')[0]).toBe('paper-slip'); expect(keys('CAFE')[0]).toBe('kraft-label'); expect(keys('SPA')[0]).toBe('calm-band'); expect(keys('DENTAL')[0]).toBe('clean-card');
  });
  it.each(Object.keys(RECIPES_BY_TRADE))('%s: three different looks for a one-photo post, every day of the month', (t) => {
    for (let d = 1; d <= 31; d += 1) { const r = recipesFor(t, 1, d); expect(r).toHaveLength(3); expect(new Set(r.map((x) => x.key)).size).toBe(3); }
  });
  it('a trade we do not know wears the clean wardrobe', () => {
    expect(recipesFor('GARDEN', 1, 0)[0].key).toBe('clean-card'); expect(recipesFor(null, 1, 0)).toHaveLength(3);
  });
  it('offers nothing to a post with no photo', () => {
    expect(recipesFor('NAIL', 0, 1)).toEqual([]);
  });
});

import { recipeOptions } from './autopilot';
describe('rt611 autopilot\'s own photo posts get the same three looks', () => {
  it('three recipes, each beside a stand-in composition, nothing drawn yet', () => {
    const o = recipeOptions('NAIL', 1, 5);
    expect(o.options).toHaveLength(3); expect(o.rendered).toEqual([]);
    for (const x of o.options!) { expect(x.recipe).toBeTruthy(); expect(x.compose).toBeTruthy(); expect(x.name).toBeTruthy(); }
  });
  it('a post with no photo gets none', () => { expect(recipeOptions('NAIL', 0, 1)).toEqual({}); });
});

describe('rt617 designing a post again offers NEW looks', () => {
  it.each(Object.keys(RECIPES_BY_TRADE))('%s: the next turn shares no look with this one, for a one-photo and a three-photo post', (t) => {
    for (const photos of [1, 3]) for (let d = 1; d <= 31; d += 1) {
      const now = recipesFor(t, photos, d).map((r) => r.key); const again = recipesFor(t, photos, d + 1).map((r) => r.key);
      expect(again.filter((k) => now.includes(k))).toEqual([]);
    }
  });
});
