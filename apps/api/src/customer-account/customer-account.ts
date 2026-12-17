/**
 * rt432 — CUSTOMER ACCOUNT ("Tài khoản của tôi"): pure helpers.
 *
 * A salon's client signs in with the phone or email they booked with and a
 * 6-digit code; no password. One account per salon: the session names one
 * tenant and one customer, and every read is filtered by both, so the same
 * phone at two salons is two separate accounts that never see each other.
 */
import { createHash, createHmac, randomInt, timingSafeEqual } from 'crypto';

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_TRIES = 5;
export const SESSION_TTL_MS = 30 * 86400_000;
/** rt462: the account installed on the phone's home screen stays signed in for a year (renewed on use). */
export const APP_SESSION_TTL_MS = 365 * 86400_000;
/** rt462: the one-time link that carries the sign-in into the home-screen app. */
export const HANDOFF_TTL_MS = 3 * 86400_000;
export const CLIENT_APP_KEY = 'client_app';

export type Contact = { kind: 'email'; value: string } | { kind: 'phone'; value: string } | null;

/** What the client typed: an email, or a phone number (7–15 digits). Anything else is nothing. */
export function parseContact(raw: unknown): Contact {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 120) return null;
  if (s.includes('@')) {
    const e = s.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? { kind: 'email', value: e } : null;
  }
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  if (/[^\d\s()+.-]/.test(s)) return null;
  return { kind: 'phone', value: s };
}

/** A fresh 6-digit code (leading zeros kept). */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Codes are kept only as a salted hash: a database read never shows a usable code. */
export function hashCode(secret: string, tenantId: string, customerId: string, code: string): string {
  return createHash('sha256').update(`${secret}|login-code|${tenantId}|${customerId}|${code}`).digest('hex');
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** "•••• 4521" / "n•••@gmail.com": enough for the client to know where the code went. */
export function maskContact(c: Contact): string {
  if (!c) return '';
  if (c.kind === 'phone') return `•••• ${c.value.replace(/\D/g, '').slice(-4)}`;
  const [u, d] = c.value.split('@');
  return `${u.slice(0, 1)}•••@${d}`;
}

type Session = { t: string; c: string; exp: number; k?: 'a' };

/** A signed session for one customer of one salon. Its own label, so no other Lumio token can pass as one. */
export function signSession(secret: string, tenantId: string, customerId: string, now = Date.now(), app = false): string {
  const payload = Buffer.from(JSON.stringify({ t: tenantId, c: customerId, exp: now + (app ? APP_SESSION_TTL_MS : SESSION_TTL_MS), ...(app ? { k: 'a' as const } : {}) } satisfies Session)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`cust-acct:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySession(secret: string, token: unknown, now = Date.now()): { tenantId: string; customerId: string; exp: number; app: boolean } | null {
  const [payload, sig] = String(token ?? '').split('.');
  if (!payload || !sig) return null;
  const want = createHmac('sha256', secret).update(`cust-acct:${payload}`).digest('base64url');
  if (!sameHash(want, sig)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Session;
    if (!d.t || !d.c || !d.exp || now > d.exp) return null;
    return { tenantId: d.t, customerId: d.c, exp: d.exp, app: d.k === 'a' };
  } catch {
    return null;
  }
}

/** The text that carries the code. Short (one SMS part) and in the salon's language. */
export function codeMessage(lang: 'vi' | 'en', salon: string, code: string): { sms: string; subject: string; text: string } {
  if (lang === 'vi') {
    return {
      sms: `${salon}: ma dang nhap cua ban la ${code}. Het han sau 10 phut.`,
      subject: `Mã đăng nhập ${salon}: ${code}`,
      text: `Mã đăng nhập tài khoản của bạn tại ${salon} là ${code}.\nMã hết hạn sau 10 phút. Nếu bạn không yêu cầu mã này, hãy bỏ qua email.`,
    };
  }
  return {
    sms: `${salon}: your sign-in code is ${code}. It expires in 10 minutes.`,
    subject: `Your ${salon} sign-in code: ${code}`,
    text: `Your sign-in code for your account at ${salon} is ${code}.\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
  };
}

/** Points: what they are worth now, and how far the next reward is. */
export function pointsView(points: number, s: { enabled: boolean; redeemCentsPerPoint: number; minRedeemPoints: number; earnPointsPerDollar: number }) {
  const p = Math.max(0, Math.floor(points || 0));
  const min = Math.max(1, s.minRedeemPoints || 1);
  return {
    enabled: !!s.enabled,
    points: p,
    worthCents: p >= min ? p * s.redeemCentsPerPoint : 0,
    minRedeem: min,
    toNext: p >= min ? 0 : min - p,
    nextRewardCents: min * s.redeemCentsPerPoint,
    earnPerDollar: s.earnPointsPerDollar,
  };
}

export interface OfferLike { enabled?: boolean; code?: string; kind?: string; value?: number; gift?: string; expiryDays?: number }

/**
 * The codes a client holds: every campaign offer that was actually sent to
 * them and has not run out. Newest first, one line per code.
 */
export function heldOffers(
  sent: { key: string; at: Date }[],
  offers: Record<string, OfferLike | undefined>,
  label: (o: OfferLike) => string,
  now = new Date(),
): { code: string; label: string; until: string | null; campaign: string }[] {
  const out = new Map<string, { code: string; label: string; until: string | null; campaign: string; at: number }>();
  for (const s of sent) {
    const o = offers[s.key];
    if (!o?.enabled || !o.code) continue;
    const code = o.code.trim().toUpperCase();
    const days = Math.max(0, Math.floor(o.expiryDays ?? 0));
    const until = days ? new Date(s.at.getTime() + days * 86400_000) : null;
    if (until && until < now) continue;
    const prev = out.get(code);
    if (prev && prev.at >= s.at.getTime()) continue;
    out.set(code, { code, label: label(o), until: until ? until.toISOString().slice(0, 10) : null, campaign: s.key, at: s.at.getTime() });
  }
  return [...out.values()].sort((a, b) => b.at - a.at).map(({ at: _at, ...r }) => r);
}

/** A gift card belongs to the client when it was made out to their phone or email. */
export function cardIsTheirs(recipientContact: string | null | undefined, phone: string | null | undefined, email: string | null | undefined): boolean {
  const rc = String(recipientContact ?? '').trim().toLowerCase();
  if (!rc) return false;
  if (email && rc === email.trim().toLowerCase()) return true;
  const a = rc.replace(/\D/g, ''); const b = String(phone ?? '').replace(/\D/g, '');
  if (a.length < 7 || b.length < 7) return false;
  const n = Math.min(9, a.length, b.length);
  return a.slice(-n) === b.slice(-n);
}

/**
 * Bán thêm: for each service, the one other service clients most often book
 * with it at this salon. Counted both ways (pedicure → manicure and back) over
 * real bookings; a pair must have happened at least `minN` times and in at
 * least `minShare` of that service's bookings, so one odd booking never
 * becomes a suggestion.
 */
export function bookedTogether(
  rows: { serviceId: string; extras: string[] }[],
  minN = 2,
  minShare = 0.1,
): Record<string, { with: string; n: number; share: number; alts?: string[] }> {
  const total = new Map<string, number>();
  const pair = new Map<string, Map<string, number>>();
  const bump = (a: string, b: string) => {
    if (a === b) return;
    const m = pair.get(a) ?? new Map<string, number>();
    m.set(b, (m.get(b) ?? 0) + 1);
    pair.set(a, m);
  };
  for (const r of rows) {
    const ids = [...new Set([r.serviceId, ...r.extras].filter(Boolean))];
    for (const id of ids) total.set(id, (total.get(id) ?? 0) + 1);
    for (const a of ids) for (const b of ids) bump(a, b);
  }
  const out: Record<string, { with: string; n: number; share: number; alts?: string[] }> = {};
  for (const [a, m] of pair) {
    // rt458: the best partner first, then up to 3 more — the page skips one the
    // client already picked or that is not bookable online.
    const ok = [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
      .filter(([, n]) => n >= minN && n / (total.get(a) ?? 1) >= minShare);
    if (!ok.length) continue;
    const [best, n] = ok[0];
    const alts = ok.slice(1, 4).map(([id]) => id);
    out[a] = { with: best, n, share: Math.round((n / (total.get(a) ?? 1)) * 100) / 100, ...(alts.length ? { alts } : {}) };
  }
  return out;
}

/**
 * rt458: one visit = every booking of the same client on the same day. Salons
 * often enter a pedicure and a manicure as two bookings; counted apart, they
 * never looked "booked together".
 */
export function visitsOf(rows: { id: string; customerId: string | null; startTime: Date | string; serviceId: string; extras: string[] }[]): { serviceId: string; extras: string[] }[] {
  const by = new Map<string, string[]>();
  for (const r of rows) {
    const k = r.customerId ? `${r.customerId}|${new Date(r.startTime).toISOString().slice(0, 10)}` : r.id;
    by.set(k, [...(by.get(k) ?? []), r.serviceId, ...r.extras]);
  }
  return [...by.values()].map((ids) => ({ serviceId: ids[0], extras: ids.slice(1) }));
}

/**
 * rt468 — UPSELL, DONE RIGHT. An upsell is about the service the client just
 * picked, never another service: either the better version of it (classic
 * manicure → gel manicure, 60 → 90 minute massage, classic → hybrid lashes) or
 * an extra that goes ON it (nail art on a gel set, paraffin on a pedicure, hot
 * stones on a massage, a mask on a facial, toner on a colour). A manicure
 * never suggests a pedicure, a brow wax never a lip wax — that is a different
 * service, the client decides that on their own. Matched on the salon's own
 * service names (English and Vietnamese, accents ignored). Pure.
 */
export type UpsellService = { id: string; name: string; category?: string | null; durationMinutes?: number | null; priceCents?: number | null };
const foldName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const has = (s: string, words: string) => new RegExp(`\\b(${words})\\b`).test(s);

/** An extra that goes on a service, not a service of its own. */
const EXTRA_WORDS = 'add ?-?on|addon|add on|extra|extras|upgrade|design|nail art|art|french|chrome|cat ?eye|ombre|gem|gems|charm|charms|rhinestone|rhinestones|ve mong|paraffin|callus|scrub|mask|mat na|hot stone|hot stones|da nong|aroma|aromatherapy|cupping|giac|scalp|toner|gloss|olaplex|bond|treatment|hap dau|tint|tinting|lamination|lash bath|cleanse|led|eye treatment';
export function isExtra(x: UpsellService): boolean {
  return has(foldName(`${x.name} ${x.category ?? ''}`), EXTRA_WORDS);
}

/** Which service family a name belongs to — the upsell stays inside it. */
export function serviceFamily(name: string): string | null {
  const n = foldName(name);
  const hand = has(n, 'manicure|mani|tay|hand|hands|polish|shellac|son gel');
  const foot = has(n, 'pedicure|pedi|chan|foot|feet|toe|toes');
  if (has(n, 'massage|reflexology|xoa bop|mat xa|swedish|deep tissue|thai')) return has(n, 'foot|chan|reflexology') ? 'foot-massage' : 'massage';
  if (has(n, 'facial|da mat|cham soc da|hydrafacial')) return 'facial';
  if (has(n, 'lash|lashes|mi')) return has(n, 'fill|refill|dam') ? 'lash-fill' : 'lash-set';
  if (has(n, 'brow|brows|eyebrow|eyebrows|chan may')) return 'brow';
  if (has(n, 'wax|waxing')) return 'wax';
  if (has(n, 'color|colour|balayage|highlight|highlights|nhuom|toner|ombre hair')) return 'hair-color';
  if (has(n, 'haircut|cut|trim|cat toc|blowout|blow ?dry')) return 'haircut';
  if (has(n, 'acrylic|dip|sns|powder|builder|full set|fullset|extension|extensions|solar|uv|bio gel|gel x|gelx|bot|up mong|nail set')) return has(n, 'fill|infill|refill|dam') ? 'nail-fill' : 'nail-set';
  if (has(n, 'fill|infill|refill') && has(n, 'gel|nail|nails')) return 'nail-fill';
  if (hand && foot) return 'mani-pedi';
  if (foot) return 'pedicure';
  if (hand || has(n, 'gel|nail|nails')) return 'manicure';
  return null;
}

/** The extras that belong on each family. */
const EXTRAS_FOR: Record<string, string> = {
  manicure: 'design|nail art|art|french|chrome|cat ?eye|ombre|gem|gems|charm|charms|rhinestone|rhinestones|ve mong|paraffin',
  'nail-set': 'design|nail art|art|french|chrome|cat ?eye|ombre|gem|gems|charm|charms|rhinestone|rhinestones|ve mong',
  'nail-fill': 'design|nail art|art|french|chrome|cat ?eye|ombre|gem|gems|charm|charms|rhinestone|rhinestones|ve mong',
  pedicure: 'paraffin|callus|scrub|foot mask|mat na chan|hot stone|hot stones|da nong|design|nail art|french',
  'mani-pedi': 'paraffin|callus|scrub|foot mask|design|nail art|french|chrome',
  'lash-set': 'lash bath|cleanse',
  'lash-fill': 'lash bath|cleanse',
  brow: 'tint|tinting|lamination',
  haircut: 'treatment|mask|hap dau|scalp|gloss',
  'hair-color': 'toner|gloss|olaplex|bond|treatment',
  massage: 'hot stone|hot stones|da nong|aroma|aromatherapy|cupping|giac|scalp',
  'foot-massage': 'hot stone|hot stones|da nong|aroma|scrub|paraffin',
  facial: 'mask|mat na|eye treatment|led|peel|extraction|nan mun',
};

/**
 * For each service: the better version of it (upgrade) and the extras that go
 * on it, best first. `count` (how often each service was booked or sold) puts
 * the extras clients really take first.
 */
export function tradeUpsell(services: UpsellService[], count: Map<string, number> = new Map()): {
  upgrades: Record<string, string>;
  extras: Record<string, string[]>;
} {
  const upgrades: Record<string, string> = {};
  const extras: Record<string, string[]> = {};
  const rows = services.map((x) => ({ x, fam: serviceFamily(x.name), extra: isExtra(x), n: foldName(`${x.name} ${x.category ?? ''}`) }));
  for (const a of rows) {
    if (a.extra || !a.fam) continue;
    const price = Number(a.x.priceCents ?? 0);
    // Upgrade: the same kind of service, a step up in price (not more than 2.5×).
    if (price > 0) {
      // (a "+ tinting" combo of the same service counts as its better version, not an extra)
      const up = rows
        .filter((b) => b.x.id !== a.x.id && b.fam === a.fam && (!b.extra || has(b.n, a.fam === 'brow' ? 'brow|brows|eyebrow|eyebrows' : '$^')) && Number(b.x.priceCents ?? 0) > price && Number(b.x.priceCents ?? 0) <= price * 2.5)
        .sort((p, q) => Number(p.x.priceCents) - Number(q.x.priceCents))[0];
      if (up) upgrades[a.x.id] = up.x.id;
    }
    // Extras that go on it.
    const words = EXTRAS_FOR[a.fam];
    if (words) {
      const order = words.split('|');
      const rank = (n: string) => { const i = order.findIndex((w) => has(n, w)); return i < 0 ? 99 : i; };
      const list = rows.filter((b) => b.x.id !== a.x.id && b.x.id !== upgrades[a.x.id] && b.extra && has(b.n, words))
        .sort((p, q) => (count.get(q.x.id) ?? 0) - (count.get(p.x.id) ?? 0) || rank(p.n) - rank(q.n) || Number(p.x.priceCents ?? 0) - Number(q.x.priceCents ?? 0))
        .slice(0, 3).map((b) => b.x.id);
      if (list.length) extras[a.x.id] = list;
    }
  }
  return { upgrades, extras };
}

/** rt436 — the salon's own say over "bán thêm". */
export const UPSELL_KEY = 'upsell_rules';
export interface UpsellRules {
  enabled: boolean;
  /** pairs the owner set by hand: after `from`, suggest `to` (wins over what the bookings show) */
  manual: { from: string; to: string }[];
  /** services whose automatic suggestion the owner turned off */
  hidden: string[];
}
export const DEFAULT_UPSELL: UpsellRules = { enabled: true, manual: [], hidden: [] };

export function cleanUpsell(raw: unknown): UpsellRules {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{8,40}$/i.test(v) ? v : null);
  const seen = new Set<string>();
  const manual = (Array.isArray(o.manual) ? o.manual : []).map((m) => {
    const r = (m ?? {}) as Record<string, unknown>;
    return { from: id(r.from), to: id(r.to) };
  }).filter((m): m is { from: string; to: string } => !!m.from && !!m.to && m.from !== m.to && !seen.has(m.from) && !!seen.add(m.from)).slice(0, 100);
  const hidden = [...new Set((Array.isArray(o.hidden) ? o.hidden : []).map(id).filter((x): x is string => !!x))].slice(0, 300);
  return { enabled: o.enabled !== false, manual, hidden };
}

/** What the booking page gets: hand-set pairs first, then the bookings' pairs not turned off. */
export function applyUpsell(auto: Record<string, { with: string; n: number; share: number; alts?: string[] }>, rules: UpsellRules): Record<string, { with: string; n: number; share: number; alts?: string[]; manual?: boolean }> {
  if (!rules.enabled) return {};
  const out: Record<string, { with: string; n: number; share: number; alts?: string[]; manual?: boolean }> = {};
  for (const [from, p] of Object.entries(auto)) if (!rules.hidden.includes(from)) out[from] = p;
  for (const m of rules.manual) out[m.from] = { with: m.to, n: 0, share: 0, manual: true };
  return out;
}

/** rt462: a session used past half its life is swapped for a fresh one, so a client who comes every few months stays signed in. */
export function needsRenew(s: { exp: number; app: boolean }, now = Date.now()): boolean {
  return s.exp - now < (s.app ? APP_SESSION_TTL_MS : SESSION_TTL_MS) / 2;
}

type Handoff = { t: string; c: string; n: string; exp: number };
/** rt462: the one-time link that signs the home-screen app in. Its own label: it is not a session. */
export function signHandoff(secret: string, tenantId: string, customerId: string, nonce: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ t: tenantId, c: customerId, n: nonce, exp: now + HANDOFF_TTL_MS } satisfies Handoff)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`cust-app:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyHandoff(secret: string, token: unknown, now = Date.now()): { tenantId: string; customerId: string; nonce: string } | null {
  const [payload, sig] = String(token ?? '').split('.');
  if (!payload || !sig) return null;
  const want = createHmac('sha256', secret).update(`cust-app:${payload}`).digest('base64url');
  if (!sameHash(want, sig)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Handoff;
    if (!d.t || !d.c || !d.n || !d.exp || now > d.exp) return null;
    return { tenantId: d.t, customerId: d.c, nonce: d.n };
  } catch {
    return null;
  }
}

export type ClientAppState = { used: Record<string, number>; installs: Record<string, string> };
/** Mark a link used (once only) and the client as having the app. Old marks are dropped. */
export function useHandoff(prev: unknown, nonce: string, customerId: string, now = Date.now()): ClientAppState | null {
  const p = (prev ?? {}) as Partial<ClientAppState>;
  const used: Record<string, number> = {};
  for (const [k, v] of Object.entries(p.used ?? {})) if (typeof v === 'number' && now - v < HANDOFF_TTL_MS) used[k] = v;
  if (used[nonce]) return null;
  used[nonce] = now;
  const installs = { ...(p.installs ?? {}) };
  if (!installs[customerId]) installs[customerId] = new Date(now).toISOString();
  return { used, installs };
}

/** rt465: the message that tells someone they have a gift card, with the link to their wallet. */
export function giftCardMessage(lang: 'vi' | 'en', salon: string, cents: number, currency: string, code: string, name: string | null, walletUrl: string) {
  const amt = (() => { try { return new Intl.NumberFormat(lang === 'vi' && currency === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency, maximumFractionDigits: currency === 'VND' ? 0 : 2 }).format(cents / 100); } catch { return `${(cents / 100).toFixed(2)} ${currency}`; } })();
  const hi = name ? (lang === 'vi' ? `Chào ${name.split(/\s+/)[0]}, ` : `Hi ${name.split(/\s+/)[0]}, `) : '';
  const sms = lang === 'vi'
    ? `${salon}: ${hi}bạn vừa nhận thẻ quà ${amt} (mã ${code}). Xem và đặt lịch: ${walletUrl}`
    : `${salon}: ${hi}you have a ${amt} gift card (code ${code}). See it & book: ${walletUrl}`;
  const subject = lang === 'vi' ? `Bạn vừa nhận thẻ quà ${amt} ở ${salon}` : `Your ${amt} gift card at ${salon}`;
  const text = lang === 'vi'
    ? `${hi}bạn vừa nhận thẻ quà ${amt} ở ${salon}.\nMã thẻ: ${code}\nXem thẻ, điểm và đặt lịch (đăng nhập bằng số điện thoại hoặc email này): ${walletUrl}`
    : `${hi}you have a ${amt} gift card at ${salon}.\nCard code: ${code}\nSee it, your points and book (sign in with this phone or email): ${walletUrl}`;
  return { sms, subject, text };
}
