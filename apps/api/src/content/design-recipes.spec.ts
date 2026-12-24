import { RECIPES_BY_TRADE, recipesFor } from './design-recipes';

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
    for (let d = 1; d <= 31; d += 1) for (const x of recipesFor('NAIL', 3, d)) seen.add(x.key);
    expect(seen.size).toBe(RECIPES_BY_TRADE.NAIL.length);
  });
  it('gives a post on consecutive days a different first look', () => {
    expect(recipesFor('NAIL', 1, 10)[0].key).not.toBe(recipesFor('NAIL', 1, 11)[0].key);
  });
  it('offers nothing to a trade that has no recipes yet (it keeps its compositions)', () => {
    expect(recipesFor('CAFE', 3, 1)).toEqual([]);
    expect(recipesFor(null, 3, 1)).toEqual([]);
  });
  it('offers nothing to a post with no photo', () => {
    expect(recipesFor('NAIL', 0, 1)).toEqual([]);
  });
});
