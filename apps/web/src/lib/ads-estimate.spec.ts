import { budgetEfficiency, estimateAds, MARKET_RATES, paybackOf, visitLadder, visitsWithin } from './ads-estimate';

const nail = { laborPct: 50, suppliesPct: 8, cardPct: 3, offer: 5, returnPct: 45, everyWeeks: 4, feeMonthly: 0 };

describe('rt380 reach → customers', () => {
  it('a $30 day gives a believable first month, as a range', () => {
    const e = estimateAds(30, 55, 40, MARKET_RATES);
    expect(e.spend).toBe(900);
    expect(e.customers).toBeGreaterThanOrEqual(14);
    expect(e.customers).toBeLessThanOrEqual(24);
    expect(e.low).toBeLessThan(e.customers); expect(e.high).toBeGreaterThan(e.customers);
  });
  it('has a sweet spot: too little cannot learn, too much saturates a small radius', () => {
    expect(budgetEfficiency(10)).toBeLessThan(1);
    expect(budgetEfficiency(30)).toBe(1);
    expect(budgetEfficiency(60)).toBeLessThan(1);
    const per = (b: number) => estimateAds(b, 55, 40, MARKET_RATES).spend / estimateAds(b, 55, 40, MARKET_RATES).customers;
    expect(per(30)).toBeLessThan(per(10));
    expect(per(30)).toBeLessThan(per(60));
  });
});

describe('rt380 customer → visits (Boulevard ladder)', () => {
  it('45 % come twice, 70 % of those a third time, 79 % a fourth', () => {
    const p = visitLadder(45, 5);
    expect(p[1]).toBeCloseTo(0.45); expect(p[2]).toBeCloseTo(0.315); expect(p[3]).toBeCloseTo(0.249, 2);
  });
  it('a nail customer averages about 3 visits in a year', () => {
    expect(visitsWithin(12, 45, 4)).toBeGreaterThan(2.8);
    expect(visitsWithin(12, 45, 4)).toBeLessThan(3.8);
    expect(visitsWithin(1, 45, 4)).toBeLessThan(visitsWithin(3, 45, 4));
  });
});

describe('rt380 lời lỗ thật, theo thời gian', () => {
  const e = estimateAds(30, 55, 40, MARKET_RATES);
  const p = paybackOf(e, 55, nail);
  it('a $55 visit leaves the salon about $21', () => { expect(p.keep).toBe(21.45); });
  it('month one is the price of the customers; it comes back as they return', () => {
    expect(p.net.m1).toBeLessThan(0);
    expect(p.net.m3).toBeGreaterThan(p.net.m1);
    expect(p.net.m12).toBeGreaterThan(p.net.m6);
    expect(p.net.m12).toBeGreaterThan(0);
    expect(p.perDollar12).toBeGreaterThan(1);
    expect(p.breakEvenMonth).not.toBeNull();
  });
  it('in the sweet spot a bigger budget is not a bigger loss over the year', () => {
    const at = (b: number) => paybackOf(estimateAds(b, 55, 40, MARKET_RATES), 55, nail).net.m12;
    expect(at(30)).toBeGreaterThan(at(20));
    expect(at(30)).toBeGreaterThan(at(10));
  });
  it('says what return rate is needed, and a fee is a cost', () => {
    expect(p.returnNeeded12).toBeGreaterThan(0);
    expect(p.returnNeeded12).toBeLessThan(45);
    expect(paybackOf(e, 55, { ...nail, feeMonthly: 300 }).cost).toBe(1200);
  });
});

describe('rt382 plain words for the owner', () => {
  const p = paybackOf(estimateAds(30, 55, 40, MARKET_RATES), 55, nail);
  it('about 1 in 3 new customers becomes a regular, who comes ~8 times a year', () => {
    expect(Math.round(1 / p.regularShare)).toBe(3);
    expect(p.regularVisitsYear).toBeGreaterThan(6);
    expect(p.regularVisitsYear).toBeLessThan(11);
    expect(p.regularKeptYear).toBeGreaterThan(p.perCustomerCost);
  });
  it('year two keeps adding (regulars keep coming)', () => {
    expect(p.net.m24).toBeGreaterThan(p.net.m12);
  });
});

import { estimateFor } from './ads-estimate';

describe('rt383 four cases', () => {
  const at = (sc: 'bad' | 'avg' | 'good' | 'great', t = 55) => { const { e, returnPct } = estimateFor(sc, 30, MARKET_RATES); return { e, p: paybackOf(e, t, { ...nail, returnPct }) }; };
  it('ranks from a poorly-set-up salon to a busy, well-reviewed one', () => {
    expect(at('bad').p.net.m12).toBeLessThan(0);
    expect(at('avg').p.net.m12).toBeGreaterThan(0);
    expect(at('good').p.perDollar12).toBeGreaterThan(at('avg').p.perDollar12);
    expect(at('great').p.perDollar12).toBeGreaterThan(at('good').p.perDollar12);
    expect(at('great').e.customers).toBeGreaterThan(at('avg').e.customers);
  });
  it('the usual case follows the team\'s own return rate', () => {
    expect(estimateFor('avg', 30, MARKET_RATES, 55).returnPct).toBe(55);
    expect(estimateFor('good', 30, MARKET_RATES, 55).returnPct).toBe(60);
  });
});

import { monthlyRun } from './ads-estimate';

describe('rt384 month by month, running every month', () => {
  const run = (sc: 'bad' | 'avg' | 'good' | 'great') => monthlyRun(sc, 30, 55, nail, MARKET_RATES, 6);
  it('the usual salon: month 1 buys customers, about even by month 3, ahead in total by month 6', () => {
    const r = run('avg');
    expect(r[0].net).toBeLessThan(0);
    expect(r[1].net).toBeGreaterThan(r[0].net);
    expect(Math.abs(r[2].net)).toBeLessThan(150);
    expect(r[3].net).toBeGreaterThan(0);
    expect(r[5].total).toBeGreaterThanOrEqual(0);
  });
  it('more returning visits every month as earlier customers keep coming', () => {
    const r = run('avg');
    for (let i = 1; i < r.length; i++) expect(r[i].returnVisits).toBeGreaterThan(r[i - 1].returnVisits);
  });
  it('a weak setup keeps losing, a great one pays from month one', () => {
    expect(run('bad')[5].total).toBeLessThan(0);
    expect(run('great')[0].net).toBeGreaterThan(0);
  });
});

describe('rt385 the whole salon, not just the owner', () => {
  it('a usual salon at $30/day: by month 12 the ads bring ~80 visits a month, $4k+ paid, $2k+ for the technicians', () => {
    const y = monthlyRun('avg', 30, 55, nail, MARKET_RATES, 12)[11];
    expect(y.visits).toBeGreaterThan(70);
    expect(y.revenue).toBeGreaterThan(4000);
    expect(y.laborPaid).toBeGreaterThan(2000);
    expect(y.net).toBeGreaterThan(0);
  });
  it('when the owner does the work, the technician share stays with the family', () => {
    const hired = monthlyRun('avg', 30, 55, nail, MARKET_RATES, 12)[11];
    const own = monthlyRun('avg', 30, 55, { ...nail, laborPct: 0 }, MARKET_RATES, 12)[11];
    expect(own.net - hired.net).toBe(hired.laborPaid);
  });
});

import { adsMoney, adsMoneySpoken, estimateAds as est548 } from './ads-estimate';
describe('rt548 — đồng for a Vietnamese shop', () => {
  it('writes and speaks đồng, dollars unchanged', () => {
    expect(adsMoney(150, 'VND')).toBe('150.000đ');
    expect(adsMoney(20, 'USD')).toBe('$20');
    expect(adsMoney(20, undefined)).toBe('$20');
    expect(adsMoneySpoken(4500, 'VND')).toBe('4,5 triệu đồng');
  });
  it('150.000đ a day sits in the sweet spot, like $20 in the US', () => {
    const vn = est548(150, 0, 0, { cpcGoogle: 2.5, cpcMeta: 0.8, bookGoogle: 0.12, bookMeta: 0.04, show: 0.85, budgetScale: 7.5 });
    expect(vn.level).toBe('suggested');
    expect(vn.efficiency).toBe(1);
  });
});
