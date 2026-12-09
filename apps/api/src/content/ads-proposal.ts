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

/** US market, end of 2026 (WordStream/LocaliQ beauty: $4.62 CPC, 10.35% CVR; Meta local beauty clicks ≈ $1–1.5). */
export const DEFAULT_RATES: AdsRates = { cpcGoogle: 4.6, cpcMeta: 1.3, bookGoogle: 0.1, bookMeta: 0.03, show: 0.85 };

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
  decision: AdsDecision | null;
}

export const DEFAULT_PROPOSAL: AdsProposalConfig = {
  enabled: false, title: 'Kế hoạch quảng cáo', greetName: '', staffName: '', staffPhone: '',
  budget: 30, min: 10, max: 60, ticket: null, keepPct: 40, payer: 'lumio', rates: DEFAULT_RATES, decision: null,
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
