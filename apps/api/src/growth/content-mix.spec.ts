import { contentMix } from './content-mix';

describe('contentMix (rt461)', () => {
  it('speaks the trade: nail, restaurant, massage differ', () => {
    const nail = contentMix('NAIL', false), food = contentMix('RESTAURANT', false), mas = contentMix('MASSAGE', false);
    expect(nail.pillars[0].label).toMatch(/nail/i);
    expect(food.pillars[0].label).toMatch(/Món ăn/);
    expect(mas.pillars[0].label).toMatch(/massage/i);
    expect(nail.swaps.some((s) => /gel|pedicure|dip/i.test(s.better))).toBe(true);
    expect(food.swaps.some((s) => /pho|banh|lunch|table/i.test(s.better))).toBe(true);
    expect(mas.swaps.some((s) => /nail/i.test(s.better))).toBe(false);
  });
  it('shares add to 100 and every trade has 5 pillars and 6 swaps', () => {
    for (const t of ['NAIL', 'HAIR', 'LASH', 'SPA', 'MASSAGE', 'DENTAL', 'BEAUTY', 'RESTAURANT', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'FAST_FOOD', 'SERVICE', 'REAL_ESTATE'] as const) {
      const m = contentMix(t, false);
      expect(m.pillars.reduce((a, p) => a + p.pct, 0)).toBe(100);
      expect(m.pillars).toHaveLength(5);
      expect(m.swaps).toHaveLength(6);
    }
  });
  it('writes Vietnamese captions for a Vietnam salon', () => {
    expect(contentMix('NAIL', true).swaps[0].better).toMatch(/Chiều nay/);
    expect(contentMix('RESTAURANT', true).swaps[0].better).toMatch(/bàn/);
  });
});
