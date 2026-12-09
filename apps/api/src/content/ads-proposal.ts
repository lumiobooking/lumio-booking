/**
 * The ads proposal on the client's plan link: a budget the salon slides, the
 * customers and the payback it works out to, and a yes (or "call me back")
 * the Lumio team hears about. Kept per tenant in settings (key `ads_proposal`),
 * written by the Lumio team only. Pure; tested.
 *
 * Nothing here promises a number of customers: the page shows estimates as a
 * range from market rates (later the salon's own), and the copy says so.
 */

export const ADS_PROPOSAL_KEY = 'ads_proposal';

export interface AdsRates {
  /** dollars per click */
  cpcGoogle: number; cpcMeta: number;
  /** share of clicks that book */
  bookGoogle: number; bookMeta: number;
  /** share of bookings that come */
  show: number;
}

/** rt380 — a local nail salon, US, end of 2026: nail keywords $2–5 a click (→ $3), 12 % call / book / ask directions; Meta ≈ $1.20 a click, 3 % book. See web lib/ads-estimate. */
export const DEFAULT_RATES: AdsRates = { cpcGoogle: 3.0, cpcMeta: 1.2, bookGoogle: 0.12, bookMeta: 0.03, show: 0.8 };

/**
 * rt379 — WHAT A VISIT REALLY LEAVES THE SALON. "Ad spend minus the bill" is
 * not profit: the technician's share, the polish and gel, and the card fee
 * come off every visit first. Defaults by line of business; the team can set
 * a salon's own. Rent, power and the like are left out on purpose — the salon
 * pays them with or without the ads.
 */
export interface AdsEconomics {
  /** technician / staff share of the bill, % (nail: commission 40–60 %) */
  laborPct: number;
  /** polish, gel, tips, disposables — or food cost for a restaurant, % */
  suppliesPct: number;
  /** card processing (and delivery-app cut for a restaurant), % */
  cardPct: number;
  /** dollars off a new customer's first visit (the ad's offer) */
  offer: number;
  /** of the new customers, the share who come a 2nd time, % (Boulevard: 45 on average, 70 in the best salons) */
  returnPct: number;
  /** kept for configs saved before rt380; unused */
  returnVisits: number;
  /** a regular comes about every N weeks (nail ≈ 4, restaurant ≈ 5) */
  everyWeeks: number;
  /** Lumio's management fee a month, dollars; 0 = not shown */
  feeMonthly: number;
}
export const ECONOMICS: Record<'SALON' | 'RESTAURANT', AdsEconomics> = {
  SALON: { laborPct: 50, suppliesPct: 8, cardPct: 3, offer: 5, returnPct: 45, returnVisits: 5, everyWeeks: 4, feeMonthly: 0 },
  RESTAURANT: { laborPct: 30, suppliesPct: 32, cardPct: 3, offer: 5, returnPct: 35, returnVisits: 4, everyWeeks: 5, feeMonthly: 0 },
};
/** A salon's own numbers over the defaults; a missing or bad field keeps the default. */
export function cleanEconomics(v: unknown, base: AdsEconomics): AdsEconomics {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const labor = Math.round(num(o.laborPct, 0, 90, base.laborPct));
  const supplies = Math.round(num(o.suppliesPct, 0, 80, base.suppliesPct));
  const card = num(o.cardPct, 0, 30, base.cardPct);
  // never more than 95 % off the bill in total: card first, then supplies give way
  const cardOk = Math.min(card, Math.max(0, 95 - labor));
  const suppliesOk = Math.min(supplies, Math.max(0, 95 - labor - cardOk));
  return {
    laborPct: labor, suppliesPct: Math.round(suppliesOk), cardPct: Math.round(cardOk * 10) / 10,
    offer: Math.round(num(o.offer, 0, 200, base.offer)),
    returnPct: Math.round(num(o.returnPct, 0, 100, base.returnPct)),
    returnVisits: Math.round(num(o.returnVisits, 0, 26, base.returnVisits)),
    everyWeeks: Math.round(num(o.everyWeeks, 1, 26, base.everyWeeks)),
    feeMonthly: Math.round(num(o.feeMonthly, 0, 20_000, base.feeMonthly)),
  };
}

/** Only the fields the team actually set, each made safe — the rest follow the line-of-business defaults. */
function ownEconomics(o: Record<string, unknown>): Partial<AdsEconomics> | null {
  const safe = cleanEconomics(o, ECONOMICS.SALON);
  const out: Partial<AdsEconomics> = {};
  for (const k of Object.keys(safe) as (keyof AdsEconomics)[]) if (o[k] !== undefined && o[k] !== null && o[k] !== '') out[k] = safe[k];
  return Object.keys(out).length ? out : null;
}

export interface AdsDecision { choice: 'approve' | 'callback'; budget: number; by: string; at: string }

export interface AdsProposalConfig {
  enabled: boolean;
  /** "Kế hoạch tháng 12" */
  title: string;
  /** how the letter greets the owner: "chị Hạnh" */
  greetName: string;
  staffName: string;
  staffPhone: string;
  /** dollars a day: the suggestion and the slider's ends (step $5) */
  budget: number; min: number; max: number;
  /** average ticket override in dollars; null = from the salon's own bookings */
  ticket: number | null;
  /** share the salon keeps of a ticket after paying the technician, % */
  keepPct: number;
  /** who pays the ad account: Lumio's account (the salon pays Lumio) or the salon's own */
  payer: 'lumio' | 'salon';
  rates: AdsRates;
  /** rt379: the salon's own cost numbers; null = the defaults for its line of business */
  economics: Partial<AdsEconomics> | null;
  decision: AdsDecision | null;
}

export const DEFAULT_PROPOSAL: AdsProposalConfig = {
  enabled: false, title: 'Kế hoạch quảng cáo', greetName: '', staffName: '', staffPhone: '',
  budget: 30, min: 10, max: 60, ticket: null, keepPct: 40, payer: 'lumio', rates: DEFAULT_RATES, economics: null, decision: null,
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const step5 = (n: number) => Math.round(n / 5) * 5;
const text = (v: unknown, max: number, d = '') => String(v ?? d).replace(/\s+/g, ' ').trim().slice(0, max);

/** A stored or submitted config, made safe and consistent. */
export function cleanProposal(v: unknown, base: AdsProposalConfig = DEFAULT_PROPOSAL): AdsProposalConfig {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const r = (o.rates && typeof o.rates === 'object' ? o.rates : {}) as Record<string, unknown>;
  const min = step5(num(o.min, 5, 200, base.min));
  const max = Math.max(min + 5, step5(num(o.max, 10, 500, base.max)));
  const budget = Math.min(max, Math.max(min, step5(num(o.budget, 5, 500, base.budget))));
  const d = o.decision as Record<string, unknown> | null | undefined;
  return {
    enabled: o.enabled === undefined ? base.enabled : o.enabled === true,
    title: text(o.title, 60, base.title) || base.title,
    greetName: text(o.greetName, 40, base.greetName),
    staffName: text(o.staffName, 40, base.staffName),
    staffPhone: text(o.staffPhone, 24, base.staffPhone).replace(/[^\d+()\-.\s]/g, ''),
    budget, min, max,
    ticket: o.ticket === null || o.ticket === '' ? null : o.ticket === undefined ? base.ticket : num(o.ticket, 10, 1000, 55),
    keepPct: Math.round(num(o.keepPct, 10, 100, base.keepPct)),
    payer: o.payer === 'salon' ? 'salon' : o.payer === 'lumio' ? 'lumio' : base.payer,
    rates: {
      cpcGoogle: num(r.cpcGoogle, 0.2, 50, base.rates.cpcGoogle),
      cpcMeta: num(r.cpcMeta, 0.1, 20, base.rates.cpcMeta),
      bookGoogle: num(r.bookGoogle, 0.005, 0.6, base.rates.bookGoogle),
      bookMeta: num(r.bookMeta, 0.002, 0.4, base.rates.bookMeta),
      show: num(r.show, 0.3, 1, base.rates.show),
    },
    economics: o.economics === undefined ? base.economics
      : o.economics && typeof o.economics === 'object' ? ownEconomics(o.economics as Record<string, unknown>) : null,
    decision: d === undefined ? base.decision
      : d && (d.choice === 'approve' || d.choice === 'callback')
        ? { choice: d.choice, budget: step5(num(d.budget, 5, 500, budget)), by: text(d.by, 60), at: text(d.at, 40) }
        : null,
  };
}

/** The salon's own average ticket, from its completed bookings (dollars, to the nearest $5), or null. */
export function averageTicket(priceCents: number[]): number | null {
  const xs = priceCents.filter((c) => Number.isFinite(c) && c >= 500 && c <= 100_000);
  if (xs.length < 10) return null;
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length / 100;
  return Math.max(10, step5(avg));
}

/** The salon's answer from the link: who, which budget, yes or call me. Throws a message the owner can read. */
export function cleanDecision(cfg: AdsProposalConfig, body: unknown, now: Date): AdsDecision {
  const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const by = text(o.name, 60);
  if (!by) throw new Error('Cho Lumio biết tên người duyệt nhé.');
  const choice = o.choice === 'callback' ? 'callback' : o.choice === 'approve' ? 'approve' : null;
  if (!choice) throw new Error('Chọn duyệt kế hoạch hoặc nhờ gọi lại.');
  const b = Number(o.budget);
  if (choice === 'approve' && (!Number.isFinite(b) || b < cfg.min || b > cfg.max || b % 5 !== 0)) throw new Error(`Số tiền mỗi ngày phải từ $${cfg.min} đến $${cfg.max}.`);
  return { choice, budget: choice === 'approve' ? b : cfg.budget, by, at: now.toISOString() };
}

/** Where the salon is, for "giá quảng cáo ở …". */
export function marketWord(market: string | null | undefined): { vi: string; en: string } {
  switch (String(market ?? '').toUpperCase()) {
    case 'CA': return { vi: 'Canada', en: 'Canada' };
    case 'AU': return { vi: 'Úc', en: 'Australia' };
    default: return { vi: 'Mỹ', en: 'the US' };
  }
}

/**
 * rt381 — "NGHE ĐỌC" WITHOUT ASKING THE OWNER TO INSTALL ANYTHING. The
 * browser's own voice needs a Vietnamese voice on the device (most Windows
 * PCs have none), so the server reads the letter with the same AI voice the
 * videos use. The words are built here from the salon's own plan — never from
 * text a visitor sends — so the endpoint cannot be used to read anything else.
 */
/** First-month customers for a daily budget — the same model as the web (lib/ads-estimate). */
export function firstMonthCustomers(budget: number, r: AdsRates): number {
  const half = budget / 2;
  const g = (half / r.cpcGoogle) * 30;
  const f = (half / r.cpcMeta) * 30;
  const eff = budget < 15 ? 0.8 : budget < 20 ? 0.92 : budget <= 40 ? 1 : Math.pow(40 / budget, 0.35);
  return Math.max(0, Math.round((g * r.bookGoogle * Math.min(r.show, 0.75) + f * r.bookMeta * Math.max(r.show, 0.85)) * eff * 0.8));
}
export function speechText(cfg: Pick<AdsProposalConfig, 'greetName' | 'rates' | 'staffName'>, budget: number, lang: 'vi' | 'en'): string {
  const c = firstMonthCustomers(budget, cfg.rates);
  const low = Math.max(1, Math.round(c * 0.7));
  const high = Math.max(1, Math.round(c * 1.3));
  const half = Math.round(budget / 2);
  if (lang === 'en') {
    return `Hi ${cfg.greetName || 'there'}. This month we focus on one thing: bringing new customers to your salon. `
      + `We run ads for thirty days at ${budget} dollars a day: ${half} on Google, for people searching for a salon nearby, and ${half} on Facebook and Instagram, for people living close by. `
      + `We expect about ${low} to ${high} new customers in the first month. The first month buys the customers; the money comes back as they return. `
      + `Every Monday we message you the real numbers. To change the budget or pause, just message us and we adjust the same day.`;
  }
  const greet = (cfg.greetName || 'anh chị').trim();
  const first = greet.split(/\s+/)[0]?.toLowerCase() ?? '';
  const you = ['anh', 'chị', 'cô', 'chú', 'bác', 'em'].includes(first) ? first : 'anh chị';
  return `${greet.charAt(0).toUpperCase()}${greet.slice(1)} ơi. Tháng này em tập trung một việc: đưa khách mới tới tiệm. `
    + `Em chạy quảng cáo ba mươi ngày, mỗi ngày ${budget} đô. ${half} đô cho Google, để người đang tìm tiệm gần đây thấy tiệm. ${half} đô cho Facebook và Instagram, để người sống quanh tiệm thấy video của tiệm. `
    + `Tháng đầu dự tính có khoảng ${low} đến ${high} khách mới. Tháng đầu là tiền bỏ ra để có khách, tiền về dần khi khách quay lại. `
    + `Thứ Hai nào em cũng nhắn ${you} số khách thật. ${you.charAt(0).toUpperCase()}${you.slice(1)} chỉ cần hỏi khách mới: biết tiệm qua đâu. Muốn đổi mức hay tạm ngưng, ${you} nhắn em, em chỉnh trong ngày.`
    + (cfg.staffName ? ` Em là ${cfg.staffName}, Lumio Agency.` : '');
}
