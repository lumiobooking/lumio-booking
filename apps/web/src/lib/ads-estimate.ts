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

/**
 * rt379 — LỜI LỖ THẬT. A visit leaves the salon the bill minus the
 * technician's share, the supplies and the card fee — not the whole bill.
 * The first month is the price of the new customers; whether it pays is
 * decided by how many come back. Rent and power are left out: the salon pays
 * them with or without the ads.
 */
export interface AdsEconomics { laborPct: number; suppliesPct: number; cardPct: number; offer: number; returnPct: number; returnVisits: number; feeMonthly: number }
export interface Payback {
  /** dollars off each visit */
  labor: number; supplies: number; card: number;
  /** what one visit really leaves the salon */
  keep: number;
  /** the same for a new customer's first visit, after the offer */
  firstKeep: number;
  /** ads + fee */
  cost: number;
  /** kept from the first visits, and the first month's result (negative = spent more than kept) */
  firstKept: number; month1: number;
  returners: number; laterVisits: number; laterKept: number;
  /** after 6 months */
  sixMonths: number;
  /** what each new customer costs, and the visits (first included) it takes one to cover that */
  perCustomerCost: number; visitsToCover: number;
  /** the share of new customers who must come back for six months to break even, % (null = not reachable) */
  breakEvenReturnPct: number | null;
}
const r2 = (n: number) => Math.round(n * 100) / 100;
export function paybackOf(e: Pick<AdsEstimate, 'spend' | 'customers'>, ticket: number, x: AdsEconomics): Payback {
  const labor = r2(ticket * x.laborPct / 100);
  const supplies = r2(ticket * x.suppliesPct / 100);
  const card = r2(ticket * x.cardPct / 100);
  const keep = Math.max(0, r2(ticket - labor - supplies - card));
  const firstKeep = Math.max(0, r2(keep - x.offer));
  const cost = e.spend + x.feeMonthly;
  const c = Math.max(0, e.customers);
  const firstKept = Math.round(c * firstKeep);
  const month1 = firstKept - cost;
  const returners = Math.round(c * x.returnPct / 100);
  const laterVisits = returners * x.returnVisits;
  const laterKept = Math.round(c * (x.returnPct / 100) * x.returnVisits * keep);
  const perCustomerCost = c > 0 ? Math.round(cost / c) : cost;
  const visitsToCover = keep > 0 ? Math.max(1, Math.ceil((perCustomerCost + x.offer) / keep)) : Infinity;
  const perReturner = x.returnVisits * keep;
  const need = c > 0 && perReturner > 0 ? (cost - c * firstKeep) / (c * perReturner) : Infinity;
  return {
    labor, supplies, card, keep, firstKeep, cost, firstKept, month1, returners, laterVisits, laterKept,
    sixMonths: month1 + laterKept, perCustomerCost, visitsToCover,
    breakEvenReturnPct: Number.isFinite(need) && need <= 1 ? Math.max(0, Math.ceil(need * 100)) : null,
  };
}
