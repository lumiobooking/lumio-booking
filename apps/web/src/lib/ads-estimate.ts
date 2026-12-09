/**
 * The ads proposal's arithmetic, kept pure so the slider and the tests agree.
 * Equal split between Google and Facebook; every result is an estimate shown
 * as a range, never a promise.
 */
export interface AdsRates { cpcGoogle: number; cpcMeta: number; bookGoogle: number; bookMeta: number; show: number }

export interface AdsEstimate {
  half: number; spend: number;
  clicks: number; perCustomer: number;
  customers: number; low: number; high: number;
  keep: number; breakEven: number; returnVisits: number;
  level: 'thin' | 'floor' | 'suggested' | 'big';
}

/** What `budget` dollars a day for 30 days works out to, at these rates. */
export function estimateAds(budget: number, ticket: number, keepPct: number, r: AdsRates): AdsEstimate {
  const b = Math.max(0, budget); const half = b / 2;
  const g = r.cpcGoogle > 0 ? (half / r.cpcGoogle) * 30 : 0;
  const f = r.cpcMeta > 0 ? (half / r.cpcMeta) * 30 : 0;
  const customers = g * r.bookGoogle * r.show + f * r.bookMeta * r.show;
  const clicks = g + f;
  const spend = b * 30;
  const keep = Math.max(1, Math.round(ticket * (keepPct / 100)));
  const breakEven = Math.ceil(spend / keep);
  const returnVisits = customers > 0 ? Math.max(0, Math.ceil(breakEven / customers - 1)) : 0;
  return {
    half, spend,
    clicks: Math.round(clicks / 10) * 10,
    perCustomer: customers > 0 ? Math.round(clicks / customers) : 0,
    customers: Math.round(customers),
    low: Math.max(customers > 0 ? 1 : 0, Math.round(customers * 0.7)),
    high: Math.round(customers * 1.3),
    keep, breakEven, returnVisits,
    level: b < 20 ? 'thin' : b < 30 ? 'floor' : b <= 45 ? 'suggested' : 'big',
  };
}

export const MARKET_RATES: AdsRates = { cpcGoogle: 4.6, cpcMeta: 1.3, bookGoogle: 0.1, bookMeta: 0.03, show: 0.85 };
