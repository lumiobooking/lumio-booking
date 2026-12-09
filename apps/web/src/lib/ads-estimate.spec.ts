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
