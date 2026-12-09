import { estimateAds, MARKET_RATES } from './ads-estimate';

describe('ads proposal estimate', () => {
  it('$30 a day: about 440 clicks, 1 customer in ~26 clicks, 12–22 new customers, 41 visits to pay back', () => {
    const e = estimateAds(30, 55, 40, MARKET_RATES);
    expect(e).toMatchObject({ half: 15, spend: 900, clicks: 440, perCustomer: 26, low: 12, high: 22, keep: 22, breakEven: 41, returnVisits: 2, level: 'suggested' });
  });
  it('the advice follows the budget', () => {
    expect(estimateAds(10, 55, 40, MARKET_RATES).level).toBe('thin');
    expect(estimateAds(20, 55, 40, MARKET_RATES).level).toBe('floor');
    expect(estimateAds(50, 55, 40, MARKET_RATES).level).toBe('big');
  });
  it('a bigger ticket pays back sooner', () => {
    expect(estimateAds(30, 110, 40, MARKET_RATES).breakEven).toBeLessThan(estimateAds(30, 55, 40, MARKET_RATES).breakEven);
  });
  it('never divides by zero', () => {
    const e = estimateAds(0, 55, 40, MARKET_RATES);
    expect(e).toMatchObject({ clicks: 0, customers: 0, low: 0, perCustomer: 0, returnVisits: 0 });
    expect(estimateAds(30, 55, 40, { ...MARKET_RATES, cpcGoogle: 0, cpcMeta: 0 }).clicks).toBe(0);
  });
});

import { paybackOf } from './ads-estimate';

describe('rt379 lời lỗ thật', () => {
  const nail = { laborPct: 50, suppliesPct: 8, cardPct: 3, offer: 5, returnPct: 35, returnVisits: 5, feeMonthly: 0 };
  const est = estimateAds(30, 55, 40, MARKET_RATES);
  const p = paybackOf(est, 55, nail);
  it('a $55 visit leaves the salon about $21, not $55', () => {
    expect(p.labor).toBe(27.5); expect(p.supplies).toBe(4.4); expect(p.card).toBe(1.65);
    expect(p.keep).toBe(21.45);
  });
  it('the first month is the price of the customers — never shown as profit', () => {
    expect(p.month1).toBeLessThan(0);
    expect(p.cost).toBe(900);
  });
  it('the payback comes from the customers who return, and says how many must', () => {
    expect(p.laterKept).toBeGreaterThan(0);
    expect(p.breakEvenReturnPct).toBeGreaterThan(0);
    expect(p.breakEvenReturnPct).toBeLessThanOrEqual(100);
    const none = paybackOf(est, 55, { ...nail, returnPct: 0 });
    expect(none.sixMonths).toBe(none.month1);
  });
  it('a management fee is a cost too', () => {
    expect(paybackOf(est, 55, { ...nail, feeMonthly: 300 }).cost).toBe(1200);
  });
});
