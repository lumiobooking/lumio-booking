import { averageTicket, cleanDecision, currencyOf, firstMonthCustomers, moneySpoken, moneyText, prepItems, proposalFor, ratesFor, trialSpeech, DEFAULT_RATES } from './ads-proposal';

describe('rt548 — ads proposal for a Vietnamese shop', () => {
  it('reads the currency from the market', () => {
    expect(currencyOf('VN')).toBe('VND');
    expect(currencyOf('us')).toBe('USD');
    expect(currencyOf(null)).toBe('USD');
  });

  it('writes đồng the Vietnamese way, dollars unchanged', () => {
    expect(moneyText(150, 'VND')).toBe('150.000đ');
    expect(moneyText(4500, 'VND')).toBe('4.500.000đ');
    expect(moneyText(20, 'USD')).toBe('$20');
    expect(moneySpoken(150, 'VND')).toBe('150 nghìn đồng');
    expect(moneySpoken(4500, 'VND')).toBe('4,5 triệu đồng');
    expect(moneySpoken(20, 'USD')).toBe('20 đô');
  });

  it('a VN plan saved in dollars before rt548 falls back to the VN starting plan', () => {
    const c = proposalFor({ enabled: true, budget: 20, min: 10, max: 60, trialDaily: 20, stopCost: 40, greetName: 'chị Nắng' }, 'VND');
    expect(c.currency).toBe('VND');
    expect(c.trialDaily).toBe(150);
    expect(c.stopCost).toBe(30);
    expect(c.greetName).toBe('chị Nắng');
    expect(c.enabled).toBe(true);
  });

  it('a VN plan saved in đồng keeps the team numbers, with room up to 2 triệu a day', () => {
    const c = proposalFor({ currency: 'VND', min: 100, max: 1500, budget: 300, trialDaily: 300, stopCost: 25 }, 'VND');
    expect([c.min, c.max, c.trialDaily, c.stopCost]).toEqual([100, 1500, 300, 25]);
  });

  it('a US salon is untouched', () => {
    const c = proposalFor({ trialDaily: 25 }, 'USD');
    expect(c.currency).toBe('USD');
    expect(c.trialDaily).toBe(25);
  });

  it('VN click prices give a sensible first month at 150.000đ a day, same shape as $20 in the US', () => {
    const vn = firstMonthCustomers(150, ratesFor('VND'));
    const us = firstMonthCustomers(20, DEFAULT_RATES);
    expect(vn).toBeGreaterThan(us); // đồng buy more clicks than dollars buy in the US
    expect(vn).toBeLessThan(400);
  });

  it('the average ticket of a VN shop is read in 1.000đ (đồng have no cents)', () => {
    expect(averageTicket(Array(12).fill(55_000), 'VND')).toBe(55);
    expect(averageTicket(Array(12).fill(5500), 'USD')).toBe(55);
  });

  it('the letter speaks đồng and café words — never "đô" or "đặt hẹn"', () => {
    const t = trialSpeech('chị Nắng', 'Huy', true, { days: 14, daily: 150, stop: 30 }, 'vi', { cur: 'VND', food: true });
    expect(t).toContain('150 nghìn đồng');
    expect(t).toContain('4,5 triệu đồng');
    expect(t).not.toMatch(/đô\b|đặt hẹn|sổ hẹn|tiệm/);
    const us = trialSpeech('chị Hạnh', '', true, { days: 14, daily: 20, stop: 40 }, 'vi');
    expect(us).toContain('20 đô');
  });

  it('a wrong budget is refused in đồng', () => {
    const cfg = proposalFor({ currency: 'VND', min: 50, max: 500 }, 'VND');
    expect(() => cleanDecision(cfg, { name: 'Nắng', choice: 'approve', budget: 7 }, new Date())).toThrow('50.000đ');
  });

  it('the prep list for a VN café uses Vietnamese searches, km and motorbike distance, no booking page', () => {
    const cfg = proposalFor({ currency: 'VND', prep: { search: true, targeting: true, bookingLink: true } }, 'VND');
    const items = prepItems(cfg, { restaurant: true, metric: false, vn: true, cafe: true });
    const all = items.map((i) => i.vi).join(' | ');
    expect(all).toContain('quán cà phê gần đây');
    expect(all).toContain('xe máy');
    expect(all).not.toMatch(/near me|dặm|lái xe|đặt hẹn/);
  });
});
