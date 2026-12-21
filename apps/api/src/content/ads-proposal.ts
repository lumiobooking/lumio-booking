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
  /** rt548: how many money units make one US dollar's worth of ad budget (VND: units of 1.000đ, 150k ≈ $20) — for the sweet spot only */
  budgetScale?: number;
}

/**
 * rt548 — VIETNAM IS NOT THE US. A café in Vietnam pays in đồng, clicks cost a
 * fraction of a US click and a 150.000đ day is a normal budget. For a VN tenant
 * every money number in the proposal is in units of 1.000đ ("150" = 150.000đ),
 * so all the arithmetic and the bounds stay the same shape.
 */
export type AdsCurrency = 'USD' | 'VND';
export function currencyOf(market: string | null | undefined): AdsCurrency {
  return String(market ?? '').toUpperCase() === 'VN' ? 'VND' : 'USD';
}
/** One amount as the owner reads it: "$20" or "150.000đ". */
export function moneyText(n: number, cur: AdsCurrency): string {
  return cur === 'VND' ? `${Math.round(n * 1000).toLocaleString('vi-VN')}đ` : `$${Math.round(n).toLocaleString('en-US')}`;
}
/** Said aloud in Vietnamese: "150 nghìn đồng", "4,5 triệu đồng", "20 đô". */
export function moneySpoken(n: number, cur: AdsCurrency): string {
  if (cur !== 'VND') return `${Math.round(n)} đô`;
  const k = Math.round(n);
  return k >= 1000 ? `${(Math.round(k / 100) / 10).toLocaleString('vi-VN')} triệu đồng` : `${k} nghìn đồng`;
}

/** rt380 — a local nail salon, US, end of 2026: nail keywords $2–5 a click (→ $3), 12 % call / book / ask directions; Meta ≈ $1.20 a click, 3 % book. See web lib/ads-estimate. */
export const DEFAULT_RATES: AdsRates = { cpcGoogle: 3.0, cpcMeta: 1.2, bookGoogle: 0.12, bookMeta: 0.03, show: 0.8 };
/**
 * rt548 — Vietnam, end of 2026, in units of 1.000đ: a local café / food keyword on
 * Google ≈ 2.000–3.500đ a click (→ 2.500đ), ~12 % call, ask directions or message;
 * Facebook/Instagram ≈ 600–1.200đ a click (→ 800đ), ~4 % come by. Most customers
 * walk in, so "show" is high.
 */
export const DEFAULT_RATES_VN: AdsRates = { cpcGoogle: 2.5, cpcMeta: 0.8, bookGoogle: 0.12, bookMeta: 0.04, show: 0.85, budgetScale: 7.5 };
export function ratesFor(cur: AdsCurrency): AdsRates { return cur === 'VND' ? DEFAULT_RATES_VN : DEFAULT_RATES; }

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
/** rt548: a café / quán in Vietnam, in 1.000đ: staff ≈ 20 % of the bill, ingredients ≈ 30 %, cash or bank QR (no card fee), 10.000đ off the first visit, regulars about every 2 weeks. */
export const ECONOMICS_VN: Record<'SALON' | 'RESTAURANT', AdsEconomics> = {
  SALON: { laborPct: 45, suppliesPct: 10, cardPct: 0, offer: 20, returnPct: 45, returnVisits: 5, everyWeeks: 4, feeMonthly: 0 },
  RESTAURANT: { laborPct: 20, suppliesPct: 30, cardPct: 0, offer: 10, returnPct: 40, returnVisits: 6, everyWeeks: 2, feeMonthly: 0 },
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

export interface AdsDecision { choice: 'approve' | 'callback'; budget: number; by: string; at: string; /** rt388: what was agreed — the trial, or the groundwork first */ plan?: 'ongoing' | 'trial' | 'foundation' }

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
  /** rt388: the trial the link offers — days, dollars a day, and the cost per new customer at which the team stops */
  trialDays: number; trialDaily: number; stopCost: number;
  /** rt388: 'auto' reads the salon's own numbers; the team can say ready / not ready itself */
  readiness: 'auto' | 'ready' | 'not_ready';
  /** rt389: what the team has set up for the ads — each ticked by the team, shown to the owner only when ticked */
  prep: Partial<Record<PrepKey, boolean>>;
  /** rt389: the area the ads cover, in miles (US) or km (CA/AU); null = "close by" */
  radius: number | null;
  /** rt389: the first-visit offer the ads carry, in the team's words */
  offerText: string;
  decision: AdsDecision | null;
  /** rt548: the unit every money field is in — 'VND' = units of 1.000đ. A config saved before rt548 has none (dollars). */
  currency?: AdsCurrency;
}

export const DEFAULT_PROPOSAL: AdsProposalConfig = {
  enabled: false, title: 'Kế hoạch quảng cáo', greetName: '', staffName: '', staffPhone: '',
  budget: 30, min: 10, max: 60, ticket: null, keepPct: 40, payer: 'lumio', rates: DEFAULT_RATES, economics: null, trialDays: 14, trialDaily: 20, stopCost: 40, readiness: 'auto', prep: {}, radius: null, offerText: '', decision: null,
};

/** rt548: a Vietnamese salon's starting plan, in 1.000đ — 150.000đ a day, 50.000–500.000đ on the slider, stop at 30.000đ a new customer. */
export const DEFAULT_PROPOSAL_VN: AdsProposalConfig = {
  ...DEFAULT_PROPOSAL, budget: 150, min: 50, max: 500, trialDaily: 150, stopCost: 30, currency: 'VND',
};
const MONEY_FIELDS = ['budget', 'min', 'max', 'ticket', 'trialDaily', 'stopCost', 'economics'] as const;
/**
 * rt548: the stored config for this tenant's market. A Vietnamese salon's plan
 * saved before rt548 held dollars ("20"); read as 1.000đ that is a 20.000đ
 * day — so those money fields fall back to the VN starting plan instead.
 */
export function proposalFor(stored: unknown, cur: AdsCurrency): AdsProposalConfig {
  const o = { ...((stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>) };
  if (cur !== 'VND') return cleanProposal(o, DEFAULT_PROPOSAL);
  if (o.currency !== 'VND') for (const k of MONEY_FIELDS) delete o[k];
  return cleanProposal({ ...o, currency: 'VND' }, DEFAULT_PROPOSAL_VN);
}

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
  const currency: AdsCurrency = o.currency === 'VND' ? 'VND' : o.currency === 'USD' ? 'USD' : (base.currency ?? 'USD');
  // rt548: đồng budgets go higher (2.000 = 2 triệu đồng a day)
  const top = currency === 'VND' ? 2000 : 500;
  const min = step5(num(o.min, 5, currency === 'VND' ? 1000 : 200, base.min));
  const max = Math.max(min + 5, step5(num(o.max, 10, top, base.max)));
  const budget = Math.min(max, Math.max(min, step5(num(o.budget, 5, top, base.budget))));
  const d = o.decision as Record<string, unknown> | null | undefined;
  return {
    enabled: o.enabled === undefined ? base.enabled : o.enabled === true,
    title: text(o.title, 60, base.title) || base.title,
    greetName: text(o.greetName, 40, base.greetName),
    staffName: text(o.staffName, 40, base.staffName),
    staffPhone: text(o.staffPhone, 24, base.staffPhone).replace(/[^\d+()\-.\s]/g, ''),
    budget, min, max,
    ticket: o.ticket === null || o.ticket === '' ? null : o.ticket === undefined ? base.ticket : num(o.ticket, 10, currency === 'VND' ? 5000 : 1000, 55),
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
    trialDays: Math.round(num(o.trialDays, 7, 60, base.trialDays ?? 14)),
    trialDaily: Math.min(max, Math.max(min, step5(num(o.trialDaily, 5, top, base.trialDaily ?? 20)))),
    stopCost: Math.round(num(o.stopCost, 5, top, base.stopCost ?? 40)),
    readiness: o.readiness === 'ready' || o.readiness === 'not_ready' || o.readiness === 'auto' ? o.readiness : (base.readiness ?? 'auto'),
    prep: o.prep === undefined ? (base.prep ?? {}) : cleanPrep(o.prep),
    radius: o.radius === null || o.radius === '' ? null : o.radius === undefined ? (base.radius ?? null) : Math.round(num(o.radius, 1, 50, 5)),
    offerText: o.offerText === undefined ? (base.offerText ?? '') : text(o.offerText, 60),
    decision: d === undefined ? base.decision
      : d && (d.choice === 'approve' || d.choice === 'callback')
        ? { choice: d.choice, budget: step5(num(d.budget, 0, top, budget)), by: text(d.by, 60), at: text(d.at, 40), ...(d.plan === 'ongoing' || d.plan === 'trial' || d.plan === 'foundation' ? { plan: d.plan } : {}) }
        : null,
    currency,
  };
}

/** The salon's own average ticket, from its completed bookings (dollars, to the nearest $5), or null. */
export function averageTicket(priceCents: number[], cur: AdsCurrency = 'USD'): number | null {
  // rt548: đồng have no cents — 55.000đ is stored as 55000; the answer is in 1.000đ
  const [lo, hi, per] = cur === 'VND' ? [5_000, 10_000_000, 1000] : [500, 100_000, 100];
  const xs = priceCents.filter((c) => Number.isFinite(c) && c >= lo && c <= hi);
  if (xs.length < 10) return null;
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length / per;
  return Math.max(10, step5(avg));
}

/** The salon's answer from the link: who, which budget, yes or call me. Throws a message the owner can read. */
export function cleanDecision(cfg: AdsProposalConfig, body: unknown, now: Date): AdsDecision {
  const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const by = text(o.name, 60);
  if (!by) throw new Error('Cho Lumio biết tên người duyệt nhé.');
  const choice = o.choice === 'callback' ? 'callback' : o.choice === 'approve' ? 'approve' : null;
  if (!choice) throw new Error('Chọn duyệt kế hoạch hoặc nhờ gọi lại.');
  // rt388: the owner agrees to the trial at the team's terms, or to the groundwork first — never a budget they typed
  // rt389: 'ongoing' = run every day for the long term (the trial framing was dropped — owners read a trial as "stop after")
  const plan = o.plan === 'foundation' ? 'foundation' : o.plan === 'ongoing' ? 'ongoing' : o.plan === 'trial' ? 'trial' : null;
  if (plan) return { choice, budget: plan === 'foundation' ? 0 : cfg.trialDaily, by, at: now.toISOString(), plan };
  const b = Number(o.budget);
  if (choice === 'approve' && (!Number.isFinite(b) || b < cfg.min || b > cfg.max || b % 5 !== 0)) throw new Error(`Số tiền mỗi ngày phải từ ${moneyText(cfg.min, cfg.currency ?? 'USD')} đến ${moneyText(cfg.max, cfg.currency ?? 'USD')}.`);
  return { choice, budget: choice === 'approve' ? b : cfg.budget, by, at: now.toISOString() };
}

/** Where the salon is, for "giá quảng cáo ở …". */
export function marketWord(market: string | null | undefined): { vi: string; en: string } {
  switch (String(market ?? '').toUpperCase()) {
    case 'CA': return { vi: 'Canada', en: 'Canada' };
    case 'AU': return { vi: 'Úc', en: 'Australia' };
    case 'VN': return { vi: 'Việt Nam', en: 'Vietnam' };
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
  const b = budget / (r.budgetScale ?? 1);
  const eff = b < 15 ? 0.8 : b < 20 ? 0.92 : b <= 40 ? 1 : Math.pow(40 / b, 0.35);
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


/**
 * rt388 — IS THE SALON READY FOR ADS? From the salon's own numbers, not the
 * industry's: its Google rating and review count, whether a customer can book
 * online, and how many first-timers came back. Ads poured into a salon that
 * is not ready buy expensive customers who do not return — so the link then
 * says "not yet" and offers the groundwork instead of a budget.
 */
export interface ReadinessInput {
  rating: number | null; reviews: number | null;
  services: number; zeroMinutes: number; staff: number;
  /** share of first-timers (first visit 30–210 days ago) who came again, % — null when too few to say */
  returnPct: number | null; firstTimers: number;
  restaurant: boolean;
  /** rt389: reminders sent and posts published in the last 30 days — shown only when there are some; they never block */
  reminders?: number; posts?: number;
}
export type ReadyStatus = 'ok' | 'fix' | 'unknown';
export interface ReadinessItem { key: 'google' | 'booking' | 'return' | 'reminders' | 'social'; status: ReadyStatus; vi: string; noteVi: string; en: string; noteEn: string }
export interface Readiness { ready: boolean; items: ReadinessItem[]; from: 'auto' | 'team' }

export const READY_RATING = 4.5;
export const READY_REVIEWS = 30;
export const READY_RETURN = 35;

export function readinessOf(x: ReadinessInput, override: AdsProposalConfig['readiness'] = 'auto'): Readiness {
  // rt390: a NEW salon is exactly who needs ads — few reviews and no returning
  // customers yet are not reasons to wait. Only two things stop the ads:
  // customers cannot book online, or a long record of bad reviews (ads would
  // pay to send people to them). Everything else is shown, and done alongside.
  const items: ReadinessItem[] = [];
  let blocked = false;
  // rt393i: an unknown rating is the team's homework, not a line for the owner — a "?" beside
  // "not connected" read as a problem on her page. Nothing is shown until there is a number.
  if (x.rating !== null) {
    const n = x.reviews ?? 0;
    const bad = x.rating < 4 && n >= 10;
    if (bad) blocked = true;
    const few = n < READY_REVIEWS;
    items.push({
      key: 'google', status: bad ? 'fix' : 'ok',
      vi: `Google Maps ${x.rating.toFixed(1)} sao · ${n} review`,
      noteVi: bad ? 'Sao thấp — sửa review trước, rồi mới bỏ tiền đưa khách tới.'
        : few ? 'Tiệm mới, review đẹp. Quảng cáo kéo khách mới, em nhắn xin review sau mỗi lần làm.' : 'Khách tìm trên Maps sẽ tin tiệm.',
      en: `Google Maps ${x.rating.toFixed(1)} stars · ${n} reviews`,
      noteEn: bad ? 'Low rating — fix reviews before paying to send people.' : few ? 'New salon, good reviews. Ads bring new customers; we ask each for a review.' : 'People searching Maps will trust the salon.',
    });
  }
  // the booking page takes bookings with no technician on file: they arrive pending and the salon assigns — not a blocker
  // rt393h: a length of 0 minutes, a hidden price or no technicians shown is the
  // salon's choice and books fine (default length; pending, the salon assigns).
  // Only a menu with nothing on it stops the ads.
  const canBook = x.restaurant || x.services > 0;
  if (!canBook) blocked = true;
  items.push({
    key: 'booking', status: canBook ? 'ok' : 'fix',
    vi: canBook ? 'Khách đặt hẹn online được' : 'Trang đặt hẹn online chưa có dịch vụ',
    noteVi: canBook ? 'Khách đặt được cả ban đêm.' : 'Thêm dịch vụ lên trang đặt lịch là khách đặt được.',
    en: canBook ? 'Online booking works' : 'No services on the booking page yet',
    noteEn: canBook ? 'Customers can book at night too.' : 'Add services to the booking page and customers can book.',
  });
  // returning customers: only once there are enough first-timers to say — a new salon simply has none yet
  if (x.returnPct !== null) {
    const ok = x.returnPct >= READY_RETURN;
    items.push({
      key: 'return', status: ok ? 'ok' : 'fix',
      vi: `${x.returnPct}% khách mới quay lại lần 2`,
      noteVi: ok ? 'Theo sổ hẹn của tiệm (trung bình ngành 45%).' : 'Em bật nhắc lịch và ưu đãi lần 2, làm song song với quảng cáo.',
      en: `${x.returnPct}% of new customers came back`,
      noteEn: ok ? 'From the salon\'s own bookings (industry average 45%).' : 'Reminders and a 2nd-visit offer, alongside the ads.',
    });
  }
  if ((x.reminders ?? 0) > 0) items.push({ key: 'reminders', status: 'ok', vi: 'Tự nhắc lịch khách trước giờ hẹn', noteVi: `${x.reminders} tin nhắc trong 30 ngày qua — khách mới ít quên hẹn.`, en: 'Automatic appointment reminders', noteEn: `${x.reminders} reminders in the last 30 days.` });
  // rt393i: "đăng đều" only when it is (two a week); two posts in a month is not a point to make
  const posts = x.posts ?? 0;
  if (posts >= 4) items.push({ key: 'social', status: 'ok', vi: `Facebook/Instagram ${posts >= 8 ? 'đăng đều' : 'đang đăng bài'} · ${posts} bài trong 30 ngày`, noteVi: 'Khách bấm vào trang thấy tiệm đang hoạt động.', en: `Facebook/Instagram ${posts >= 8 ? 'posting steadily' : 'active'} · ${posts} posts in 30 days`, noteEn: 'People who tap through see an active page.' });
  return { ready: override === 'ready' ? true : override === 'not_ready' ? false : !blocked, items, from: override === 'auto' ? 'auto' : 'team' };
}

/** First-timers in the window and how many came again, from completed visits [customerId, time]. */
export function returnRateOf(visits: { customerId: string; at: Date }[], now: Date): { returnPct: number | null; firstTimers: number } {
  const by = new Map<string, number[]>();
  for (const v of visits) { const t = v.at.getTime(); const a = by.get(v.customerId); if (a) a.push(t); else by.set(v.customerId, [t]); }
  const lo = now.getTime() - 210 * 86_400_000, hi = now.getTime() - 30 * 86_400_000;
  let first = 0, back = 0;
  for (const ts of by.values()) {
    ts.sort((a, b) => a - b);
    if (ts[0] < lo || ts[0] > hi) continue;
    first++;
    if (ts.length > 1) back++;
  }
  return { returnPct: first >= 15 ? Math.round((back / first) * 100) : null, firstTimers: first };
}

/** rt389: the letter read aloud — run every day for the long term, or the groundwork first. */
export function trialSpeech(greetName: string, staffName: string, ready: boolean, t: { days: number; daily: number; stop: number }, lang: 'vi' | 'en', opts: { cur?: AdsCurrency; food?: boolean } = {}): string {
  const cur = opts.cur ?? 'USD';
  const food = opts.food === true;
  const month = t.daily * 30;
  if (lang === 'en') {
    const amt = cur === 'VND' ? `${moneyText(t.daily, cur)} a day, about ${moneyText(month, cur)} a month` : `${t.daily} dollars a day, about ${month} dollars a month`;
    const place = food ? 'your place' : 'your salon';
    return ready
      ? `Hi ${greetName || 'there'}. Everything is set up and ${place} is ready for ads. We suggest running every day, ${amt}. The first two weeks, Google and Facebook learn who ${food ? 'comes by' : 'books'}. From week three the ads find the right people and each new customer costs less. From month two or three, new customers become regulars. Stopping and starting makes the ads learn again from zero, so steady wins. Every Monday we send the real numbers${food ? ': calls, directions and messages from the ads' : ' from your booking book'}, and we adjust every week. To change the amount or pause, just message us.`
      : `Hi ${greetName || 'there'}. It is not the time to spend on ads yet. For two to four weeks we build the groundwork: more reviews, a better Google Maps listing, ${food ? 'menu photos and quick replies to messages' : 'online booking and reminders'}. Then we run the ads every day.`;
  }
  const greet = (greetName || 'anh chị').trim();
  const g = `${greet.charAt(0).toUpperCase()}${greet.slice(1)} ơi. `;
  const sign = staffName ? ` Em là ${staffName}, Lumio Agency.` : '';
  const shop = food ? 'quán' : 'tiệm';
  return ready
    ? `${g}Em đã tối ưu và chuẩn bị xong, ${shop} mình sẵn sàng chạy quảng cáo. Em đề nghị chạy đều mỗi ngày ${moneySpoken(t.daily, cur)}, khoảng ${moneySpoken(month, cur)} một tháng. Hai tuần đầu, Google và Facebook học xem ai hay ${food ? 'ghé quán' : 'đặt hẹn'}. Từ tuần thứ ba, quảng cáo nhắm trúng hơn, mỗi khách mới rẻ hơn. Từ tháng thứ hai, thứ ba, khách mới thành khách quen, ${shop} có khách đều mỗi tuần. Chạy rồi tắt thì quảng cáo phải học lại từ đầu, nên chạy đều mới hiệu quả. Thứ Hai nào em cũng gửi số thật${food ? ': bao nhiêu người gọi, hỏi đường, nhắn tin từ quảng cáo' : ' từ sổ hẹn'}, và mỗi tuần em chỉnh lại cho rẻ hơn. Muốn đổi mức tiền hay tạm ngưng, nhắn em là em chỉnh trong ngày.${sign}`
    : `${g}Em xem số của ${shop} thì chưa nên tốn tiền quảng cáo, vì chạy bây giờ mỗi khách mới sẽ rất đắt. Hai đến bốn tuần đầu em làm phần nền: thêm review, sửa Google Maps, ${food ? 'hình món và menu rõ giá, trả lời tin nhắn nhanh' : 'nút đặt hẹn online, và nhắc lịch để khách quay lại'}. Xong phần nền, em chạy quảng cáo đều mỗi ngày.${sign}`;
}

/**
 * rt389 — WHAT THE TEAM HAS READY FOR THE ADS. Things the system cannot read
 * for itself (tracking, keywords, the area, the offer, the creatives…). The
 * team ticks each one when it is really done; the owner sees only the ticked
 * ones, so the page never claims work that was not done.
 */
export const PREP_KEYS = ['tracking', 'search', 'targeting', 'offer', 'creatives', 'bookingLink', 'account', 'answer'] as const;
export type PrepKey = (typeof PREP_KEYS)[number];
export interface PrepItem { key: PrepKey; vi: string; noteVi: string; en: string; noteEn: string }

export function cleanPrep(v: unknown): Partial<Record<PrepKey, boolean>> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Partial<Record<PrepKey, boolean>> = {};
  for (const k of PREP_KEYS) if (o[k] === true) out[k] = true;
  return out;
}

export function prepItems(cfg: Pick<AdsProposalConfig, 'prep' | 'radius' | 'offerText' | 'payer'>, opts: { restaurant: boolean; metric: boolean; vn?: boolean; cafe?: boolean }): PrepItem[] {
  const unitVi = opts.metric || opts.vn ? 'km' : 'dặm'; const unitEn = opts.metric || opts.vn ? 'km' : 'miles';
  const all: Record<PrepKey, PrepItem> = {
    tracking: { key: 'tracking', vi: 'Đo lường: đếm được cuộc gọi, lượt đặt hẹn, lượt chỉ đường từ quảng cáo', noteVi: 'Biết chính xác mỗi khách mới tốn bao nhiêu.', en: 'Tracking: calls, bookings and directions from the ads are counted', noteEn: 'We know exactly what each new customer costs.' },
    search: opts.restaurant
      ? { key: 'search', vi: 'Từ khoá Google: khách tìm "Vietnamese food near me", "pho near me"…', noteVi: 'Quảng cáo hiện đúng lúc khách đang đói, đang tìm quán.', en: 'Google keywords: "Vietnamese food near me", "pho near me"…', noteEn: 'The ad shows when people are looking for a place to eat.' }
      : { key: 'search', vi: 'Từ khoá Google: khách tìm "nail salon near me", "manicure", "pedicure"…', noteVi: 'Quảng cáo hiện đúng lúc khách đang tìm tiệm.', en: 'Google keywords: "nail salon near me", "manicure", "pedicure"…', noteEn: 'The ad shows when people are looking for a salon.' },
    targeting: cfg.radius
      ? { key: 'targeting', vi: `Khu vực: bán kính ${cfg.radius} ${unitVi} quanh tiệm`, noteVi: 'Không tốn tiền cho người ở xa, khó tới tiệm.', en: `Area: ${cfg.radius} ${unitEn} around the salon`, noteEn: 'No money spent on people too far away.' }
      : { key: 'targeting', vi: 'Khu vực: khách ở gần, lái xe tới tiệm dưới 15 phút', noteVi: 'Không tốn tiền cho người ở xa, khó tới tiệm.', en: 'Area: people within a 15-minute drive', noteEn: 'No money spent on people too far away.' },
    offer: { key: 'offer', vi: cfg.offerText ? `Ưu đãi khách mới: ${cfg.offerText}` : 'Ưu đãi khách mới đã chọn', noteVi: 'Lý do để khách thử tiệm lần đầu.', en: cfg.offerText ? `New-customer offer: ${cfg.offerText}` : 'New-customer offer chosen', noteEn: 'A reason to try the salon the first time.' },
    creatives: { key: 'creatives', vi: 'Hình và video quảng cáo làm từ hình thật của tiệm', noteVi: 'Đã soạn sẵn, theo mẫu đang được xem nhiều.', en: 'Ad photos and videos made from the salon\'s own pictures', noteEn: 'Ready, in the styles people watch most now.' },
    bookingLink: { key: 'bookingLink', vi: opts.restaurant ? 'Bấm quảng cáo là vào thẳng trang đặt bàn / gọi món' : 'Bấm quảng cáo là vào thẳng trang đặt hẹn của tiệm', noteVi: 'Khách không phải đi tìm số điện thoại.', en: opts.restaurant ? 'The ad opens the booking / ordering page directly' : 'The ad opens the salon\'s booking page directly', noteEn: 'No hunting for a phone number.' },
    account: { key: 'account', vi: 'Tài khoản quảng cáo Google và Facebook đã sẵn sàng', noteVi: cfg.payer === 'salon' ? 'Tài khoản đứng tên tiệm.' : 'Chạy trên tài khoản của Lumio, tiệm không phải cài gì.', en: 'Google and Facebook ad accounts are ready', noteEn: cfg.payer === 'salon' ? 'In the salon\'s own name.' : 'Run on Lumio\'s account — nothing to set up.' },
    answer: { key: 'answer', vi: 'Có người nghe máy, trả lời tin nhắn trong giờ mở cửa', noteVi: 'Khách gọi tới là có người nhận lịch.', en: 'Someone answers calls and messages during opening hours', noteEn: 'Every call reaches someone who can book.' },
  };
  // rt548: a Vietnamese shop — Vietnamese searches, motorbike distances, walk-in / message instead of a booking page
  if (opts.vn) {
    const shop = opts.restaurant ? 'quán' : 'tiệm';
    all.tracking = { ...all.tracking, vi: 'Đo lường: đếm được cuộc gọi, lượt chỉ đường, tin nhắn từ quảng cáo', en: 'Tracking: calls, directions and messages from the ads are counted' };
    all.search = opts.cafe
      ? { key: 'search', vi: 'Từ khoá Google: khách tìm "quán cà phê gần đây", "quán trà chiều", "cafe yên tĩnh làm việc"…', noteVi: 'Quảng cáo hiện đúng lúc khách đang tìm chỗ ngồi.', en: 'Google keywords: "café near me", "afternoon tea", "quiet café to work"…', noteEn: 'The ad shows when people look for a place to sit.' }
      : opts.restaurant
        ? { key: 'search', vi: 'Từ khoá Google: khách tìm "quán ăn gần đây", "quán ngon quận …"…', noteVi: 'Quảng cáo hiện đúng lúc khách đang đói, đang tìm quán.', en: 'Google keywords: "restaurant near me", "good food in district …"…', noteEn: 'The ad shows when people look for a place to eat.' }
        : all.search;
    if (!cfg.radius) all.targeting = { key: 'targeting', vi: `Khu vực: khách ở gần, đi xe máy tới ${shop} dưới 10 phút`, noteVi: `Không tốn tiền cho người ở xa, khó tới ${shop}.`, en: 'Area: people within a 10-minute ride', noteEn: 'No money spent on people too far away.' };
    else all.targeting = { ...all.targeting, vi: `Khu vực: bán kính ${cfg.radius} km quanh ${shop}`, noteVi: `Không tốn tiền cho người ở xa, khó tới ${shop}.` };
    all.offer = { ...all.offer, noteVi: `Lý do để khách thử ${shop} lần đầu.` };
    all.creatives = { ...all.creatives, vi: `Hình và video quảng cáo làm từ hình thật của ${shop}` };
    if (opts.restaurant) all.bookingLink = { key: 'bookingLink', vi: 'Bấm quảng cáo là chỉ đường tới quán, gọi hoặc nhắn tin cho quán', noteVi: 'Khách không phải đi tìm địa chỉ, số điện thoại.', en: 'The ad opens directions, a call or a message to the place', noteEn: 'No hunting for the address or the number.' };
    all.account = { ...all.account, noteVi: cfg.payer === 'salon' ? `Tài khoản đứng tên ${shop}.` : `Chạy trên tài khoản của Lumio, ${shop} không phải cài gì.` };
    all.answer = { ...all.answer, noteVi: opts.restaurant ? 'Khách nhắn hỏi menu, giá, chỗ ngồi là có người trả lời ngay.' : all.answer.noteVi };
  }
  return PREP_KEYS.filter((k) => cfg.prep?.[k] === true).map((k) => all[k]);
}
