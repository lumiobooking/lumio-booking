/**
 * What a daily ad budget works out to for a local nail salon or restaurant —
 * the plan link's ads proposal (components/AdsProposal.tsx). Pure; tested.
 *
 * rt380 — THE MODEL, AND WHERE EACH NUMBER COMES FROM
 *
 *  Reach → customers (first 30 days)
 *   · Google search "nail salon near me": $2–5 a click for nail keywords
 *     (graphed.com, Google Ads for Nail Salons) → $3.00 outside the priciest
 *     metros; 12 % of clicks call, ask directions or book; 75 % of those come.
 *   · Facebook / Instagram (people nearby, the salon's videos): about $1.20 a
 *     click, 3 % book, 85 % come.
 *   · Month one is the learning month: about 80 % of the customers a settled
 *     campaign brings.
 *   · Budget has a sweet spot. Under ~$15 a day the platforms never get
 *     enough results to learn; over ~$40 in a 5-mile radius the same people
 *     see the ad again and each extra dollar finds fewer new ones.
 *
 *  Customer → visits (Boulevard, 11 M appointments 2022–23)
 *   · 45 % of first-time clients come a 2nd time; 70 % of those a 3rd; 79 % of
 *     those a 4th; after that ~88 % keep coming each visit. A nail regular
 *     comes about every 4 weeks.
 *
 *  Visit → money the business keeps
 *   · The bill minus the technician's share, supplies and the card fee — not
 *     the whole bill. Rent and power are left out: paid with or without ads.
 *
 *  Not counted (upside, not promised): friends they bring, new reviews, people
 *  who saw the ad and walked in without saying so.
 */
export interface AdsRates { cpcGoogle: number; cpcMeta: number; bookGoogle: number; bookMeta: number; show: number;
  /** rt548: money units per US dollar of budget, for the sweet spot only (VN: 1.000đ units, 7.5 ≈ 150.000đ ↔ $20) */
  budgetScale?: number }
export type AdsCurrency = 'USD' | 'VND';
/** rt548: one amount as the owner reads it — "$20" or "150.000đ" (VN money fields are in 1.000đ). */
export function adsMoney(n: number, cur: AdsCurrency | undefined): string {
  return cur === 'VND' ? `${Math.round(n * 1000).toLocaleString('vi-VN')}đ` : `$${Math.round(n).toLocaleString('en-US')}`;
}
/** rt548: said aloud — "150 nghìn đồng", "4,5 triệu đồng", "20 đô". */
export function adsMoneySpoken(n: number, cur: AdsCurrency | undefined): string {
  if (cur !== 'VND') return `${Math.round(n)} đô`;
  const k = Math.round(n);
  return k >= 1000 ? `${(Math.round(k / 100) / 10).toLocaleString('vi-VN')} triệu đồng` : `${k} nghìn đồng`;
}
export const MARKET_RATES: AdsRates = { cpcGoogle: 3.0, cpcMeta: 1.2, bookGoogle: 0.12, bookMeta: 0.03, show: 0.8 };

export interface AdsEstimate {
  half: number; spend: number; clicks: number; perCustomer: number;
  /** first 30 days, learning month included */
  customers: number; low: number; high: number;
  /** how well this budget buys customers, 0–1 (the sweet spot is 1) */
  efficiency: number;
  level: 'thin' | 'floor' | 'suggested' | 'big';
}

/** Below ~$15/day the platforms cannot learn; above ~$40 a small radius saturates. */
export function budgetEfficiency(b: number): number {
  if (b < 15) return 0.8;
  if (b < 20) return 0.92;
  if (b <= 40) return 1;
  return Math.round(Math.pow(40 / b, 0.35) * 1000) / 1000;
}
const LEARNING = 0.8;

export function estimateAds(budget: number, _ticket: number, _keepPct: number, r: AdsRates): AdsEstimate {
  const b = Math.max(0, budget);
  const half = b / 2;
  const g = (half / r.cpcGoogle) * 30;
  const f = (half / r.cpcMeta) * 30;
  const scaled = b / (r.budgetScale ?? 1);
  const efficiency = budgetEfficiency(scaled);
  // Google: show rate for calls / directions is lower than for bookings — use 75 % there, the rate's own for Meta
  const settled = g * r.bookGoogle * Math.min(r.show, 0.75) + f * r.bookMeta * Math.max(r.show, 0.85);
  const customers = Math.max(0, Math.round(settled * efficiency * LEARNING));
  const clicks = Math.round((g + f) / 10) * 10;
  return {
    half: Math.round(half * 100) / 100, spend: b * 30, clicks,
    perCustomer: customers > 0 ? Math.round(clicks / customers) : 0,
    customers, low: Math.max(1, Math.round(customers * 0.7)), high: Math.max(1, Math.round(customers * 1.3)),
    efficiency,
    level: scaled < 15 ? 'thin' : scaled < 20 ? 'floor' : scaled <= 40 ? 'suggested' : 'big',
  };
}

/**
 * rt379/380 — LỜI LỖ THẬT, THEO THỜI GIAN. The first month buys the customers;
 * the money comes back as they return. Shown at 1, 3, 6 and 12 months for one
 * 30-day run, so a bigger budget is not read as "a bigger loss".
 */
export interface AdsEconomics {
  laborPct: number; suppliesPct: number; cardPct: number; offer: number;
  /** share of new customers who come a 2nd time, % (Boulevard average 45) */
  returnPct: number;
  /** kept for older configs; unused since rt380 */
  returnVisits?: number;
  /** a regular comes about every N weeks (nail ≈ 4) */
  everyWeeks?: number;
  feeMonthly: number;
}
export interface Payback {
  labor: number; supplies: number; card: number;
  keep: number; firstKeep: number;
  cost: number; perCustomerCost: number;
  /** each new customer's expected visits within the horizon (first visit included) */
  visits: { m1: number; m3: number; m6: number; m12: number; m24: number };
  /** money kept minus money spent, by months after the start */
  net: { m1: number; m3: number; m6: number; m12: number; m24: number };
  /** rt382: plain-words facts for the owner — share of new customers who become regulars (3rd visit), a regular's visits a year, what a regular leaves a year */
  regularShare: number; regularVisitsYear: number; regularKeptYear: number;
  /** money the business keeps in 12 months for each $1 spent */
  perDollar12: number;
  /** first month (1–24) by which it is back to even, or null */
  breakEvenMonth: number | null;
  /** the 2nd-visit share needed to be even within 12 months, % (null = not reachable) */
  returnNeeded12: number | null;
}

/** P(k-th visit), k = 1…n: the Boulevard ladder scaled to this business's 2nd-visit share. */
export function visitLadder(secondPct: number, n: number): number[] {
  const p2 = Math.max(0, Math.min(1, secondPct / 100));
  const out = [1, p2, p2 * 0.7, p2 * 0.7 * 0.79];
  while (out.length < n) out.push(out[out.length - 1] * 0.88);
  return out.slice(0, Math.max(1, n));
}
/** Expected visits per new customer within `months`, one visit every `everyWeeks`. */
export function visitsWithin(months: number, secondPct: number, everyWeeks: number): number {
  const n = 1 + Math.floor((months * 4.345) / Math.max(1, everyWeeks));
  return Math.round(visitLadder(secondPct, n).reduce((a, x) => a + x, 0) * 100) / 100;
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
  const weeks = x.everyWeeks ?? 4;
  const kept = (v: number, pct = x.returnPct) => c * firstKeep + c * Math.max(0, visitsWithin(v, pct, weeks) - 1) * keep;
  const visits = { m1: visitsWithin(1, x.returnPct, weeks), m3: visitsWithin(3, x.returnPct, weeks), m6: visitsWithin(6, x.returnPct, weeks), m12: visitsWithin(12, x.returnPct, weeks), m24: visitsWithin(24, x.returnPct, weeks) };
  const net = { m1: Math.round(kept(1) - cost), m3: Math.round(kept(3) - cost), m6: Math.round(kept(6) - cost), m12: Math.round(kept(12) - cost), m24: Math.round(kept(24) - cost) };
  let breakEvenMonth: number | null = null;
  for (let m = 1; m <= 24; m++) if (kept(m) >= cost) { breakEvenMonth = m; break; }
  // a regular = came a 3rd time; their visits in the first year, once they are regular
  const ladder = visitLadder(x.returnPct, 1 + Math.floor((12 * 4.345) / Math.max(1, weeks)));
  const regularShare = ladder[2] ?? 0;
  const regularVisitsYear = regularShare > 0 ? Math.round((2 + ladder.slice(2).reduce((a, v) => a + v, 0) / regularShare) * 10) / 10 : 0;
  let returnNeeded12: number | null = null;
  for (let pct = 0; pct <= 100; pct++) if (kept(12, pct) >= cost) { returnNeeded12 = pct; break; }
  return {
    labor, supplies, card, keep, firstKeep, cost,
    perCustomerCost: c > 0 ? Math.round(cost / c) : cost,
    visits, net,
    regularShare, regularVisitsYear, regularKeptYear: Math.round(regularVisitsYear * keep),
    perDollar12: cost > 0 ? Math.round((kept(12) / cost) * 100) / 100 : 0,
    breakEvenMonth, returnNeeded12,
  };
}

/**
 * rt383 — FOUR CASES, NOT ONE GUESS. The same budget brings very different
 * results to different salons. What moves it: reviews and photos on Google
 * Maps (more clicks turn into bookings), whether booking online is easy, how
 * many first-timers come back, and walk-ins / referrals the ads set off.
 */
export type AdsScenario = 'bad' | 'avg' | 'good' | 'great';
export const SCENARIOS: Record<AdsScenario, { bookGoogle: number; bookMeta: number; cpc: number; returnPct: number; lift: number }> = {
  /** under 4.3 stars, few photos, phone-only booking: fewer clicks book, few come back; a crowded area costs more a click */
  bad: { bookGoogle: 0.07, bookMeta: 0.02, cpc: 1.15, returnPct: 30, lift: 0 },
  /** the usual: ~4.5 stars, online booking, the average salon's 45 % second visits */
  avg: { bookGoogle: 0.12, bookMeta: 0.03, cpc: 1, returnPct: 45, lift: 0 },
  /** 4.7+ stars, good photos, online booking and reminders; +10 % walk-ins / referrals the ads set off */
  good: { bookGoogle: 0.15, bookMeta: 0.04, cpc: 1, returnPct: 60, lift: 0.1 },
  /** a busy, well-reviewed salon with trending sets: the best salons' 70 %; +20 % walk-ins / referrals */
  great: { bookGoogle: 0.18, bookMeta: 0.05, cpc: 0.95, returnPct: 70, lift: 0.2 },
};
/** The estimate for one case. `ownReturn` (the team's number for this salon) replaces the usual case's 45 %. */
export function estimateFor(sc: AdsScenario, budget: number, r: AdsRates, ownReturn?: number): { e: AdsEstimate; returnPct: number } {
  const s = SCENARIOS[sc];
  const rates = { ...r, bookGoogle: s.bookGoogle, bookMeta: s.bookMeta, cpcGoogle: r.cpcGoogle * s.cpc, cpcMeta: r.cpcMeta * s.cpc };
  const base = estimateAds(budget, 0, 0, rates);
  const customers = Math.round(base.customers * (1 + s.lift));
  const e: AdsEstimate = {
    ...base, customers,
    low: Math.max(1, Math.round(customers * 0.8)), high: Math.max(1, Math.round(customers * 1.2)),
    perCustomer: customers > 0 ? Math.round(base.clicks / customers) : 0,
  };
  return { e, returnPct: sc === 'avg' && ownReturn ? ownReturn : s.returnPct };
}

/**
 * rt384 — MONTH BY MONTH, RUNNING EVERY MONTH. Each month brings a new group of
 * customers (fewer in month one while the platforms learn, ~10 % more from
 * month three as the campaign is tuned and reviews build up), and every
 * earlier group keeps coming back — so the monthly result climbs.
 */
export interface MonthRow { month: number; newCustomers: number; returnVisits: number; kept: number; spent: number; net: number; total: number;
  /** rt385: the whole salon, not just the owner — visits from the ads, what customers pay, what the technicians earn */
  visits: number; revenue: number; laborPaid: number }
const RAMP = [0.8, 1, 1.1];
export function monthlyRun(sc: AdsScenario, budget: number, ticket: number, x: AdsEconomics, r: AdsRates, months = 6, ownReturn?: number): MonthRow[] {
  const { e, returnPct } = estimateFor(sc, budget, r, ownReturn);
  const settled = e.customers / LEARNING;
  const labor = ticket * x.laborPct / 100, supplies = ticket * x.suppliesPct / 100, card = ticket * x.cardPct / 100;
  const keep = Math.max(0, ticket - labor - supplies - card);
  const first = Math.max(0, keep - x.offer);
  const weeks = x.everyWeeks ?? 4;
  const V = (m: number) => (m <= 0 ? 0 : visitsWithin(m, returnPct, weeks));
  const spent = budget * 30 + x.feeMonthly;
  const groups: number[] = [];
  const out: MonthRow[] = [];
  let total = 0;
  for (let k = 0; k < months; k++) {
    const n = settled * (RAMP[k] ?? RAMP[RAMP.length - 1]);
    groups.push(n);
    let back = 0;
    groups.forEach((c, j) => { const d = k - j; const v = V(d + 1) - V(d); back += d === 0 ? c * (v - 1) : c * v; });
    const kept = n * first + back * keep;
    const net = kept - spent;
    total += net;
    const visits = n + back;
    out.push({ month: k + 1, newCustomers: Math.round(n), returnVisits: Math.round(back), kept: Math.round(kept), spent, net: Math.round(net), total: Math.round(total),
      visits: Math.round(visits), revenue: Math.round(visits * ticket - n * x.offer), laborPaid: Math.round(visits * labor) });
  }
  return out;
}
