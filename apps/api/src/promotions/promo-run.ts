/**
 * rt711 — "CHẠY KHUYẾN MÃI": one promotion of one salon, from the staff's click to the day it switches itself off.
 *
 *   draft    the machine makes the posts; nothing a customer can see has changed
 *   waiting  sent to the owner; still nothing has changed
 *   running  the owner said yes: posts scheduled, the booking page shows it, the price or the gift applies
 *   stopped  somebody pressed "Dừng"
 *
 * "Ended" is not a state anybody writes: it is the last day being behind us (phaseOf), so a promotion switches off
 * by itself with no job running. One at a time per salon, so no discount is ever stacked on another by this door.
 *
 * What the customer is promised is printed by offerLine — never by the AI. The AI writes around it.
 *
 * Pure: no database, no clock (promo-run.spec.ts).
 */
import { inPromoWindow } from '../settings/promo-window';

export const PROMO_RUNS_KEY = 'promo_runs';
export type PromoKind = 'gift' | 'percent' | 'card';
export type PromoStatus = 'draft' | 'waiting' | 'running' | 'stopped';
export type PromoPhase = PromoStatus | 'ended';
export type PromoLang = 'vi' | 'en' | 'fr';

export interface PromoSlot { day: string; time: string; postId: string | null }
export interface PromoRun {
  id: string; kind: PromoKind; status: PromoStatus;
  /** kind 'gift': what the customer gets, in the customers' language. */
  gift: string;
  /** kind 'percent': the % off. kind 'card': the extra on a gift card. */
  percent: number;
  /** kind 'card': the example amount printed ("$100"), in cents. */
  amountCents: number; currency: string;
  /** Which services it goes with; null = every service. */
  categoryId: string | null; categoryName: string | null;
  /** a restaurant, an eatery, a café: people pay a bill there, they do not "have a service done" */
  food?: boolean;
  startDate: string; endDate: string;
  posts: PromoSlot[];
  createdAt: string; createdBy: string | null;
  sentAt: string | null; agreedAt: string | null; agreedBy: string | null; stoppedAt: string | null;
  /** What the owner asked to change, when they did not say yes. */
  changeNote: string | null;
}
export interface PromoStore { code: string | null; runs: PromoRun[] }

export const MAX_DAYS = 60;
export const KEEP_RUNS = 12;
export const POSTS_PER_DAY_LIMIT = 15;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const isYmd = (s: unknown): s is string => typeof s === 'string' && YMD.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const orNull = (v: unknown, n: number) => str(v, n) || null;
export function addDays(ymd: string, n: number): string { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function dayGap(a: string, b: string): number { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000); }

/** Whatever is stored, made safe. A row that is not a promotion is dropped. */
export function readStore(raw: unknown): PromoStore {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const runs = (Array.isArray(o.runs) ? o.runs : []).map((x) => {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    if (!str(r.id, 60) || !isYmd(r.startDate) || !isYmd(r.endDate)) return null;
    if (r.kind !== 'gift' && r.kind !== 'percent' && r.kind !== 'card') return null;
    if (r.status !== 'draft' && r.status !== 'waiting' && r.status !== 'running' && r.status !== 'stopped') return null;
    return {
      id: str(r.id, 60), kind: r.kind, status: r.status, gift: str(r.gift, 80), percent: Math.max(0, Math.min(50, Math.round(Number(r.percent) || 0))),
      amountCents: Math.max(0, Math.round(Number(r.amountCents) || 0)), currency: str(r.currency, 3) || 'USD',
      categoryId: orNull(r.categoryId, 60), categoryName: orNull(r.categoryName, 80), food: r.food === true, startDate: r.startDate, endDate: r.endDate,
      posts: (Array.isArray(r.posts) ? r.posts : []).filter((p): p is PromoSlot => !!p && isYmd((p as PromoSlot).day)).slice(0, 3).map((p) => ({ day: p.day, time: /^\d{2}:\d{2}$/.test(p.time) ? p.time : '10:00', postId: orNull(p.postId, 60) })),
      createdAt: str(r.createdAt, 40), createdBy: orNull(r.createdBy, 160), sentAt: orNull(r.sentAt, 40), agreedAt: orNull(r.agreedAt, 40), agreedBy: orNull(r.agreedBy, 160), stoppedAt: orNull(r.stoppedAt, 40), changeNote: orNull(r.changeNote, 500),
    } as PromoRun;
  }).filter((r): r is PromoRun => !!r);
  return { code: orNull(o.code, 40), runs: runs.slice(0, KEEP_RUNS) };
}

export function phaseOf(r: PromoRun, today: string): PromoPhase { return r.status !== 'stopped' && r.endDate < today ? 'ended' : r.status; }
/** The one promotion this salon is busy with: being made, waiting, or running. */
export function currentRun(s: PromoStore, today: string): PromoRun | null {
  return s.runs.find((r) => { const p = phaseOf(r, today); return p === 'draft' || p === 'waiting' || p === 'running'; }) ?? null;
}
/** The promotion a visit on `day` falls in — only one the owner agreed to. */
export function runningOn(s: PromoStore, day: string): PromoRun | null {
  return s.runs.find((r) => r.status === 'running' && inPromoWindow(r, day)) ?? null;
}
/** The gift this visit comes with, or null. `categoryIds`: every service booked. */
export function giftFor(s: PromoStore, day: string, categoryIds: readonly (string | null | undefined)[]): PromoRun | null {
  const r = runningOn(s, day);
  return r && r.kind === 'gift' && r.gift && (!r.categoryId || categoryIds.includes(r.categoryId)) ? r : null;
}
/** The extra % on a gift card bought on `day`. */
export function cardBonus(s: PromoStore, day: string): number { const r = runningOn(s, day); return r?.kind === 'card' ? r.percent : 0; }

/** What the chat bot may say about it — only while it runs, or in the days before it starts. A % promotion is not here: it is one of the salon's date rules. */
export function promotionLines(s: PromoStore, today: string): string[] {
  const r = s.runs.find((x) => x.status === 'running' && x.endDate >= today && x.kind !== 'percent'); if (!r) return [];
  const when = `${r.startDate > today ? `starts ${dayWords(r.startDate, 'en')}, ` : ''}until ${dayWords(r.endDate, 'en')}${r.startDate <= today ? ', running today' : ''}`;
  if (r.kind === 'card') return [`- Gift cards: ${r.percent}% extra value on top of what is paid (${when})`];
  return [`- Gift: "${r.gift}" free with ${r.categoryName ? `any ${r.categoryName} service` : 'any service'}, for visits in these days (${when}). It is added by itself when the visit is booked; it is not a price cut.`];
}

// ------------------------------------------------------------------ what is offered

/** A small extra in each trade — cheap for the shop, seen by the customer. Never a reward for a review. */
const GIFTS: Record<string, Record<PromoLang, string>> = {
  NAIL: { vi: 'vẽ 2 móng miễn phí', en: 'Free nail art on 2 nails', fr: 'Nail art offert sur 2 ongles' },
  LASH: { vi: 'chỉnh dáng chân mày miễn phí', en: 'Free brow shaping', fr: 'Mise en forme des sourcils offerte' },
  HAIR: { vi: 'hấp dầu dưỡng tóc miễn phí', en: 'Free deep-conditioning treatment', fr: 'Soin profond offert' },
  SPA: { vi: 'thêm 10 phút miễn phí', en: '10 extra minutes free', fr: '10 minutes de plus offertes' },
  MASSAGE: { vi: 'thêm 10 phút miễn phí', en: '10 extra minutes free', fr: '10 minutes de plus offertes' },
  DENTAL: { vi: 'buổi tư vấn miễn phí', en: 'Free consultation', fr: 'Consultation offerte' },
  RESTAURANT: { vi: 'một món tráng miệng', en: 'Free dessert', fr: 'Dessert offert' },
  FAST_FOOD: { vi: 'một phần nước', en: 'Free drink', fr: 'Boisson offerte' },
  CAFE: { vi: 'một phần topping', en: 'Free topping', fr: 'Garniture offerte' },
  REAL_ESTATE: { vi: 'buổi tư vấn miễn phí', en: 'Free consultation', fr: 'Consultation offerte' },
  SERVICE: { vi: 'buổi tư vấn miễn phí', en: 'Free consultation', fr: 'Consultation offerte' },
};
export function giftIdea(trade: string, lang: PromoLang): string { return (GIFTS[trade] ?? GIFTS.SERVICE)[lang]; }

/** The menu category the trade's gift goes with ("vẽ móng" goes with gel). null = any service. */
const GOES_WITH: Record<string, RegExp> = { NAIL: /gel|full set|acrylic|bột|dip/i, LASH: /lash|mi\b/i, HAIR: /colou?r|nhuộm|cut|cắt/i, SPA: /facial|massage|spa/i, MASSAGE: /massage/i };
export function goesWith<T extends { id: string; name: string }>(trade: string, cats: readonly T[]): T | null {
  const re = GOES_WITH[trade]; return re ? cats.find((c) => re.test(c.name)) ?? null : null;
}

/** 10000 + USD → "$100"; 50000000 + VND → "500.000đ". Whole units only. */
export function money(cents: number, currency: string): string {
  const n = Math.round(cents / 100);
  if (currency === 'VND') return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
  const s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return currency === 'EUR' ? `€${s}` : currency === 'GBP' ? `£${s}` : `$${s}`;
}

const EN_M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FR_M = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export function dayWords(ymd: string, lang: PromoLang, short = false): string {
  const m = Number(ymd.slice(5, 7)) - 1; const d = Number(ymd.slice(8, 10));
  return lang === 'vi' ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : lang === 'fr' ? `${d} ${FR_M[m]}` : `${short ? EN_M[m].slice(0, 3) : EN_M[m]} ${d}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Offer = Pick<PromoRun, 'kind' | 'gift' | 'percent' | 'amountCents' | 'currency' | 'categoryName' | 'startDate' | 'endDate' | 'food'>;
export const FOOD_TRADES = ['RESTAURANT', 'FAST_FOOD', 'CAFE'];

/** The offer in a few words, without its dates: "Free nail art on 2 nails with Gel Manicure". */
export function offerShort(r: Offer, lang: PromoLang): string {
  const c = r.categoryName;
  if (r.kind === 'card') {
    const a = money(r.amountCents, r.currency); const b = money(r.amountCents + Math.round((r.amountCents * r.percent) / 100 / 100) * 100, r.currency);
    return lang === 'vi' ? `Mua thẻ quà ${a}, dùng được ${b}` : lang === 'fr' ? `Carte-cadeau de ${a}, valeur de ${b}` : `Buy a ${a} gift card, spend ${b}`;
  }
  if (r.kind === 'percent') return lang === 'vi' ? `Giảm ${r.percent}% ${c ?? (r.food ? 'hoá đơn' : 'tất cả dịch vụ')}` : lang === 'fr' ? `${r.percent} % de rabais sur ${c ?? (r.food ? 'l\'addition' : 'tous les services')}` : `${r.percent}% off ${c ?? (r.food ? 'your bill' : 'every service')}`;
  if (lang === 'vi') return `${/^tặng\b/i.test(r.gift) ? cap(r.gift) : `Tặng ${r.gift}`}${c ? ` khi làm ${c}` : ''}`;
  return `${cap(r.gift)}${c ? (lang === 'fr' ? ` avec ${c}` : ` with ${c}`) : ''}`;
}

/** The same offer for the shop's owner, who reads Vietnamese wherever the shop is. A gift the staff typed is quoted as the customer will read it. */
export function offerVi(r: Offer, trade: string, lang: PromoLang): string {
  if (r.kind !== 'gift' || lang === 'vi') return offerShort(r, 'vi');
  const known = r.gift.toLowerCase() === giftIdea(trade, lang).toLowerCase();
  return `${known ? `Tặng ${giftIdea(trade, 'vi')}` : `Tặng khách: ${r.gift}`}${r.categoryName ? ` khi làm ${r.categoryName}` : ''}`;
}

/** The two lines printed in every post of the promotion: exactly what, exactly until when. */
export function offerLine(r: Offer, lang: PromoLang, postDay: string): string {
  const until = r.startDate > postDay
    ? (lang === 'vi' ? `Áp dụng từ ${dayWords(r.startDate, lang)} đến hết ${dayWords(r.endDate, lang)}.` : lang === 'fr' ? `Du ${dayWords(r.startDate, lang)} au ${dayWords(r.endDate, lang)}.` : `From ${dayWords(r.startDate, lang)} through ${dayWords(r.endDate, lang)}.`)
    : (lang === 'vi' ? `Áp dụng đến hết ngày ${dayWords(r.endDate, lang)}.` : lang === 'fr' ? `Jusqu'au ${dayWords(r.endDate, lang)} inclus.` : `Now through ${dayWords(r.endDate, lang)}.`);
  return `${offerShort(r, lang)}.\n${until}`;
}

/** The big words on the picture. The first post says the offer itself when it fits; the others lead with something else. */
export function headlineOf(r: Offer, lang: PromoLang, n: number, of: number): string {
  if (n > 0 && n === of - 1) return lang === 'vi' ? 'Những ngày cuối' : lang === 'fr' ? 'Derniers jours' : 'Last days';
  if (n > 0) return lang === 'vi' ? 'Ưu đãi dành cho bạn' : lang === 'fr' ? 'Un petit plus pour vous' : 'A little extra for you';
  const bare = offerShort({ ...r, categoryName: r.kind === 'percent' ? r.categoryName : null }, lang);
  if (bare.length <= 34) return bare;
  if (r.kind === 'percent') return lang === 'vi' ? `Giảm ${r.percent}%` : lang === 'fr' ? `${r.percent} % de rabais` : `${r.percent}% off`;
  if (r.kind === 'card') return lang === 'vi' ? 'Thẻ quà, thêm giá trị' : lang === 'fr' ? 'Cartes-cadeaux bonifiées' : 'Gift cards, a little extra';
  return lang === 'vi' ? 'Quà tặng cho bạn' : lang === 'fr' ? 'Un cadeau pour vous' : 'A gift with your visit';
}
/** The small line under it: the last day. */
export function subOf(r: Pick<PromoRun, 'endDate'>, lang: PromoLang): string {
  return lang === 'vi' ? `Đến hết ${dayWords(r.endDate, lang)}` : lang === 'fr' ? `Jusqu'au ${dayWords(r.endDate, lang)}` : `Until ${dayWords(r.endDate, lang, true)}`;
}

/** What the AI is told. It writes the feeling; the offer is printed by the system. */
export function briefFor(r: Offer, lang: PromoLang, n: number, of: number): { topic: string; detail: string } {
  const role = n === 0 ? 'the first post: tell people it has started' : n === of - 1 ? 'the last post: a friendly reminder that only a few days are left' : 'the middle post: help the reader picture it and choose';
  return {
    topic: `${offerShort(r, lang)} (a small promotion, post ${n + 1} of ${of})`,
    detail: [
      `This is ${role}.`,
      `The exact offer ("${offerShort(r, lang)}") and its last day are printed by the system on their own lines right under your hook. Do NOT repeat the offer, any number, percent, price or date, and do NOT add a condition or a limit of your own.`,
      'Write about what the customer gets to enjoy or choose at this shop. Friendly and concrete, never pushy; no "hurry", no countdown.',
      'Never promise a result, never say "best", never ask for or mention a review.',
    ].join('\n'),
  };
}

const FALLBACK: Record<PromoLang, [string, string][]> = {
  en: [['Something extra with your next visit.', 'Pick a time that suits you and we will take care of the rest.'], ['Planning a little time for yourself?', 'Tell us what you have in mind and we will help you choose.'], ['Only a few days left.', 'If you have been meaning to come by, this is a good week.']],
  vi: [['Ghé tiệm lần này có thêm một chút quà.', 'Bạn chọn giờ thuận tiện, phần còn lại để tiệm lo.'], ['Bạn đang định dành chút thời gian cho mình?', 'Cứ nói ý bạn thích, tiệm sẽ tư vấn để bạn chọn.'], ['Chỉ còn vài ngày nữa thôi.', 'Nếu bạn đang định ghé thì tuần này rất hợp.']],
  fr: [['Un petit plus lors de votre prochaine visite.', 'Choisissez l\'heure qui vous convient, nous nous occupons du reste.'], ['Envie de prendre un moment pour vous?', 'Dites-nous ce que vous aimez, nous vous aiderons à choisir.'], ['Plus que quelques jours.', 'Si vous pensiez passer nous voir, c\'est la bonne semaine.']],
};
const BOOK: Record<PromoLang, string> = { en: 'Book your visit online.', vi: 'Đặt lịch online nhé!', fr: 'Réservez en ligne.' };
const BOOK_FOOD: Record<PromoLang, string> = { en: 'Reserve a table or stop by.', vi: 'Hẹn gặp bạn ở quán nhé!', fr: 'Réservez une table ou passez nous voir.' };
export function fallbackCopy(lang: PromoLang, n: number, of: number, food = false): string {
  const [a, b] = FALLBACK[lang][n === 0 ? 0 : n === of - 1 ? 2 : 1];
  const t = `${a}\n\n${b}\n\n${(food ? BOOK_FOOD : BOOK)[lang]}`;
  return food && lang === 'vi' ? t.replace(/tiệm/g, 'quán') : t;
}

/** Did the AI state an offer of its own — a percent, a price, a date? Then its words are not used. */
export function statesOffer(text: string): boolean {
  return /\d\s?%|[$€£]\s?\d|\d[\d.,]*\s?(đ|₫|vnd|usd|dollars?|đồng|phần trăm|percent)(?![\p{L}])|\b\d{1,2}\/\d{1,2}\b|half[- ]price|buy one|mua 1|review|đánh giá/iu.test(text);
}

/** The offer goes right under the hook, on its own lines; text that already carries it is left alone. */
export function withOffer(text: string, offer: string): string {
  const t = text.trim(); if (t.includes(offer)) return t;
  const [hook, ...rest] = t.split(/\n\s*\n/);
  return [hook.trim(), offer, ...rest.map((x) => x.trim())].filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------------ when

/**
 * The days the posts go out: the first on the day it starts (today: about an hour and a half from now, in shop hours,
 * else tomorrow morning), one half way, one two days before the end. The later two look for a day with no other post
 * on it, so the plan's own posts are not crowded. A short promotion gets fewer posts, never two on one day.
 */
export function postDays(o: { startDate: string; endDate: string; today: string; /** minutes since midnight in the salon */ nowMin: number; busy?: ReadonlySet<string> }): { day: string; time: string }[] {
  const busy = o.busy ?? new Set<string>();
  let first = o.startDate > o.today ? o.startDate : o.today; let time = '10:00';
  if (first === o.today) {
    const at = Math.max(9 * 60, Math.ceil((o.nowMin + 90) / 15) * 15);
    if (at > 20 * 60 && first < o.endDate) first = addDays(first, 1); else { const m = Math.min(at, 23 * 60 + 45); time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  }
  const out = [{ day: first, time }]; const len = dayGap(first, o.endDate);
  const free = (want: string, lo: string, hi: string): string | null => {
    for (let k = 0; k <= 4; k += 1) for (const d of k ? [addDays(want, -k), addDays(want, k)] : [want]) if (d >= lo && d <= hi && !busy.has(d)) return d;
    return want >= lo && want <= hi ? want : null;
  };
  const last = len >= 3 ? free(addDays(o.endDate, -2), addDays(first, len >= 7 ? 4 : 1), o.endDate) : null;
  if (last && len >= 7) { const mid = free(addDays(first, Math.round(len / 2) - 1), addDays(first, 2), addDays(last, -2)); if (mid) out.push({ day: mid, time: '10:00' }); }
  if (last) out.push({ day: last, time: '10:00' });
  return out;
}

/** Where a post goes when the owner says yes after its hour: soon if it is daytime, else tomorrow at ten. null = past the promotion. */
export function lateSlot(o: { today: string; nowMin: number; endDate: string }): { day: string; time: string } | null {
  if (o.nowMin >= 9 * 60 - 15 && o.nowMin <= 20 * 60) { const m = o.nowMin + 15; return o.today <= o.endDate ? { day: o.today, time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` } : null; }
  const day = o.nowMin < 9 * 60 ? o.today : addDays(o.today, 1);
  return day <= o.endDate ? { day, time: '10:00' } : null;
}

// ------------------------------------------------------------------ what the staff may ask for

export interface PromoAsk { kind: PromoKind; gift: string; percent: number; categoryId: string | null; startDate: string; endDate: string }
/** The form, checked. A problem is a sentence for the person who filled it in. */
export function cleanAsk(raw: unknown, today: string): PromoAsk | string {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kind = o.kind === 'gift' || o.kind === 'percent' || o.kind === 'card' ? o.kind : null;
  if (!kind) return 'Chọn Tặng quà, Giảm giá hoặc Thẻ quà.';
  const startDate = isYmd(o.startDate) ? o.startDate : today; const endDate = isYmd(o.endDate) ? o.endDate : addDays(startDate < today ? today : startDate, 14);
  if (startDate < today) return 'Ngày bắt đầu đã qua. Chọn hôm nay hoặc một ngày sắp tới.';
  if (endDate < startDate) return 'Ngày kết thúc phải sau ngày bắt đầu.';
  if (dayGap(startDate, endDate) > MAX_DAYS) return `Một khuyến mãi chạy tối đa ${MAX_DAYS} ngày.`;
  const gift = str(o.gift, 80).replace(/[.!]+$/, ''); const percent = Math.round(Number(o.percent) || 0);
  if (kind === 'gift' && gift.length < 3) return 'Ghi khách được tặng gì.';
  if (kind === 'gift' && /review|đánh giá|5 sao|five[- ]star|⭐/i.test(gift)) return 'Không tặng quà để đổi đánh giá: Google cấm và có thể xoá đánh giá của tiệm.';
  if (kind !== 'gift' && (percent < 1 || percent > 50)) return kind === 'card' ? 'Thẻ quà: phần tặng thêm từ 1% đến 50%.' : 'Mức giảm từ 1% đến 50%.';
  return { kind, gift: kind === 'gift' ? gift : '', percent: kind === 'gift' ? 0 : percent, categoryId: kind === 'card' ? null : orNull(o.categoryId, 60), startDate, endDate };
}
