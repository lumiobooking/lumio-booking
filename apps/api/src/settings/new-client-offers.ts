/**
 * rt729 — EIGHT REASONS TO COME IN TODAY (card "Khách mới" of the nail program).
 *
 * CEO 28/12: "tiệm rất là vắng … chương trình gì kích thích họ tới ngay" and
 * "đảm bảo có lợi nhuận". So:
 *  - a visit takes ONE offer: an amount off, or a gift, never both;
 *  - each has a smallest bill, worked out from this salon's own price, pay
 *    split and supplies, so the visit still leaves the salon something;
 *  - what is only for today stops by itself when the day is nearly full.
 *
 * One setting per salon, all of it off until the owner agreed. Pure: the rows
 * are read in promotions/new-offer-read.ts, one tenant at a time.
 */
import { BEAUTY, fill, fitOf, isBeauty, keyFor, kitOf, splitKey, type BeautyKey, type Fit, type MatchWords, type Two } from './trade-kit';

export const NEW_OFFERS_KEY = 'new_client_offers';
export type OfferKey = 'gain' | 'trio' | 'soon' | 'duo' | 'off' | 'art' | 'event';
export interface NewOffers {
  /** after a first visit between `from` and `to`: `each` off, for `times` visits within `days` */
  gain: { enabled: boolean; each: number; times: number; days: number; min: number; from: string | null; to: string | null };
  /** three or more, booked together, today: `each` off for every one of them */
  trio: { enabled: boolean; each: number; min: number };
  /** a new client who books online and comes within `hours` */
  soon: { enabled: boolean; cents: number; hours: number; min: number };
  /** hands and feet in one visit */
  duo: { enabled: boolean; cents: number; min: number };
  /** the first-visit gift of settings.constants, with a smallest bill */
  off: { enabled: boolean; min: number };
  /** a gift for a set done today */
  art: { enabled: boolean; gift: string; min: number };
  /** one nail, free, today; a service of its own on the menu */
  tryNail: { enabled: boolean; serviceId: string | null; perDay: number };
  /** a first set the client is not happy with is put right */
  redo: { enabled: boolean; days: number };
  /** rt732: whose words and services all of the above are about */
  trade: BeautyKey;
  /** rt732: the other trades this salon also does, each with its own gifts, pair and try. The amounts above (gain, trio, soon) are for the whole salon */
  more: Partial<Record<BeautyKey, MoreOffers>>;
}
export interface MoreOffers {
  off: { enabled: boolean; gift: string; min: number }; art: { enabled: boolean; gift: string; min: number }; duo: { enabled: boolean; cents: number; min: number };
  tryNail: { enabled: boolean; serviceId: string | null; perDay: number }; redo: { enabled: boolean; days: number };
}
/** What stays with the salon out of the price at the very least, after pay and supplies (as program-facts roomFor). */
export const KEEP_PCT = 8;
/** From this share of the day booked, what is only for today is no longer given. */
export const BUSY_PCT = 70;
/** What only holds on the day it was booked for. */
export const TODAY_ONLY: readonly string[] = ['trio', 'soon', 'art'];
export const GAIN_TIMES = 3; export const GAIN_DAYS = 120;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
type Raw = Record<string, Record<string, unknown> | undefined>;
const raw = (v: unknown): Raw => (v && typeof v === 'object' ? v : {}) as Raw;
const num = (v: unknown, lo: number, hi: number, or: number) => { const x = Math.round(Number(v)); return v !== null && v !== undefined && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or; };
const money = (v: unknown) => num(v, 0, 5_000_000, 0);
const words = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
/** The part of the offers that belongs to one trade. */
function cleanTrade(o: Raw): Omit<MoreOffers, 'off'> {
  const on = (k: string, worth = true) => o[k]?.enabled === true && worth; const gift = words(o.art?.gift);
  const serviceId = typeof o.tryNail?.serviceId === 'string' && o.tryNail.serviceId ? o.tryNail.serviceId : null;
  return {
    duo: { enabled: on('duo', money(o.duo?.cents) > 0), cents: money(o.duo?.cents), min: money(o.duo?.min) }, art: { enabled: on('art', !!gift), gift, min: money(o.art?.min) },
    tryNail: { enabled: on('tryNail', !!serviceId), serviceId, perDay: num(o.tryNail?.perDay, 1, 10, 3) }, redo: { enabled: on('redo'), days: num(o.redo?.days, 1, 14, 3) },
  };
}
export function cleanOffers(stored: unknown): NewOffers {
  const o = raw(stored); const on = (k: string, worth = true) => o[k]?.enabled === true && worth;
  const day = (v: unknown) => (typeof v === 'string' && DAY.test(v) ? v : null); const g = { each: money(o.gain?.each), from: day(o.gain?.from) };
  const trade = isBeauty(o.trade) ? (o.trade as BeautyKey) : 'NAIL'; const more: NewOffers['more'] = {};
  for (const t of BEAUTY) { const x = t === trade ? undefined : raw(o.more)[t]; if (!x) continue; const y = raw(x); const gift = words(y.off?.gift); more[t] = { ...cleanTrade(y), off: { enabled: y.off?.enabled === true && !!gift, gift, min: money(y.off?.min) } }; }
  return {
    ...cleanTrade(o), trade, more,
    gain: { enabled: on('gain', g.each > 0 && !!g.from), each: g.each, times: num(o.gain?.times, 1, 6, GAIN_TIMES), days: num(o.gain?.days, 30, 365, GAIN_DAYS), min: money(o.gain?.min), from: g.from, to: day(o.gain?.to) },
    trio: { enabled: on('trio', money(o.trio?.each) > 0), each: money(o.trio?.each), min: money(o.trio?.min) },
    soon: { enabled: on('soon', money(o.soon?.cents) > 0), cents: money(o.soon?.cents), hours: num(o.soon?.hours, 1, 6, 2), min: money(o.soon?.min) },
    off: { enabled: on('off'), min: money(o.off?.min) },
  };
}
/** What a screen changes: the salon-wide offers, or those of one of its other trades. */
export type OffersPatch = { [K in Exclude<keyof NewOffers, 'trade' | 'more'>]?: Partial<NewOffers[K]> } & { trade?: BeautyKey; more?: Partial<Record<BeautyKey, { [K in keyof MoreOffers]?: Partial<MoreOffers[K]> } | null>> };
export function patchOffers(cur: NewOffers, patch: OffersPatch): NewOffers {
  const { more, trade, ...flat } = patch; const lay = (a: object, b: object) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, { ...(a as Raw)[k], ...(b as Raw)[k] }]));
  const { more: had, trade: was, ...own } = cur; const next: Record<string, unknown> = { ...had };
  for (const [t, x] of Object.entries(more ?? {})) if (x === null) delete next[t]; else next[t] = lay((had as Record<string, object>)[t] ?? {}, x as object);
  return cleanOffers({ ...lay(own, flat), trade: trade ?? was, more: next });
}
const others = (o: NewOffers): [BeautyKey, MoreOffers][] => Object.entries(o.more) as [BeautyKey, MoreOffers][];
/** The free tries this salon has, one per trade at most. */
export const triesOf = (o: NewOffers): { trade: BeautyKey; enabled: boolean; serviceId: string; perDay: number }[] => [[o.trade, o] as [BeautyKey, Pick<MoreOffers, 'tryNail'>], ...others(o)].filter(([, x]) => !!x.tryNail.serviceId).map(([trade, x]) => ({ trade, enabled: x.tryNail.enabled, serviceId: x.tryNail.serviceId!, perDay: x.tryNail.perDay }));
/** Is the card in use here? Then a visit takes one offer. Without it a booking is priced exactly as before. */
export const offersOn = (o: NewOffers): boolean => [o.gain, o.trio, o.soon, o.duo, o.off, o.art, ...others(o).flatMap(([, x]) => [x.off, x.art, x.duo])].some((x) => x.enabled);

// ------------------------------------------------------------------ what a salon can give

/** The smallest bill on which `give` (an amount off, or a gift's cost) still leaves the salon KEEP_PCT. */
export function minSpend(give: number, pct: number, supplies: number, step: number): number {
  const room = 100 - pct - KEEP_PCT; return room <= 0 ? Infinity : Math.ceil(((give + supplies) * 100) / room / step) * step;
}
/** `want`, or the largest amount under it this price can carry; 0 = none. */
export function safeCut(want: number, price: number, pct: number, supplies: number, step: number, least = step): number {
  for (let x = want; x >= least; x = Math.min(x - step, Math.floor((x - 1) / step) * step)) if (minSpend(x, pct, supplies, step) <= price) return x;
  return 0;
}

// ------------------------------------------------------------------ one booking

/** What this visit is made of, for the salon's main trade and each of the others it does. */
export function visitOf(lines: { name: string; cat?: string | null }[], o?: Pick<NewOffers, 'trade' | 'more'>): Fit & { more: Partial<Record<BeautyKey, Fit>> } {
  return { ...fitOf(lines, o?.trade), more: Object.fromEntries(Object.keys(o?.more ?? {}).map((t) => [t, fitOf(lines, t)])) };
}
export interface OfferCtx {
  /** never been here, and has no other first-visit offer waiting */
  isNew: boolean;
  /** visits still owed `gain.each` */
  gainLeft: number;
  sameDay: boolean;
  /** minutes from booking to the chair; null = the desk made the booking */
  lead: number | null;
  /** people booked together */
  party: number;
  /** the bill at the salon's own prices, before any promotion */
  ticket: number;
  /** trade-kit Fit: the service the gifts go with, the one for the same-day gift, the two halves of the pair */
  pedi: boolean; hands: boolean; sets: boolean; today?: boolean; more?: Partial<Record<BeautyKey, Fit>>; busy: boolean;
  /** what the salon's percent promotions take off this bill */
  pctCents: number;
  offGift: string; eventGift: string;
}
/** `key`: an OfferKey, or one with another trade behind it ("offhair"). */
export interface Choice { key: string; cents: number; gift: string }
export function choicesOf(o: NewOffers, c: OfferCtx): Choice[] {
  const out: Choice[] = []; const cut = (key: string, cents: number, min: number) => { if (c.ticket >= min && cents > 0) out.push({ key, cents: Math.min(cents, c.ticket), gift: '' }); };
  const today = c.sameDay && !c.busy;
  if (o.trio.enabled && c.party >= 3 && today) cut('trio', o.trio.each, o.trio.min);
  if (c.isNew) {
    if (o.soon.enabled && today && c.lead !== null && c.lead <= o.soon.hours * 60) cut('soon', o.soon.cents, o.soon.min);
    if (o.duo.enabled && c.pedi && c.hands) cut('duo', o.duo.cents, o.duo.min);
    // a gift the salon had before this card is given the way it always was
    if (c.offGift && (!o.off.enabled || (c.sets && c.ticket >= o.off.min))) out.push({ key: 'off', cents: 0, gift: c.offGift });
    if (o.art.enabled && today && (c.today ?? c.sets) && c.ticket >= o.art.min) out.push({ key: 'art', cents: 0, gift: o.art.gift });
    for (const [t, x] of others(o)) {
      const f = c.more?.[t]; if (!f) continue;
      if (x.duo.enabled && f.pedi && f.hands) cut(keyFor('duo', t), x.duo.cents, x.duo.min);
      if (x.off.enabled && f.sets && c.ticket >= x.off.min) out.push({ key: keyFor('off', t), cents: 0, gift: x.off.gift });
      if (x.art.enabled && today && f.today && c.ticket >= x.art.min) out.push({ key: keyFor('art', t), cents: 0, gift: x.art.gift });
    }
    if (c.eventGift) out.push({ key: 'event', cents: 0, gift: c.eventGift });
  } else if (c.gainLeft > 0) cut('gain', o.gain.each, o.gain.min);
  return out;
}
/** What this visit gets. `take` null + dropPct false = the price stays as the percent promotions made it. `others`: gifts the client may still ask for instead. */
export interface Taken { take: Choice | null; dropPct: boolean; others: string[] }
export function takeOffer(o: NewOffers, c: OfferCtx, want?: string | null): Taken {
  const xs = choicesOf(o, c); const asked = want ? xs.find((x) => x.key === want) : undefined;
  if (asked) return { take: asked, dropPct: true, others: [] };
  if (want === 'pct' && c.pctCents > 0) return { take: null, dropPct: false, others: [] };
  const gifts = xs.filter((x) => x.gift); const best = xs.filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents)[0];
  if (best && best.cents > c.pctCents) return { take: best, dropPct: true, others: gifts.map((g) => g.gift) };
  if (c.pctCents > 0) return { take: null, dropPct: false, others: gifts.map((g) => g.gift) };
  return { take: gifts[0] ?? null, dropPct: false, others: gifts.slice(1).map((g) => g.gift) };
}
/** The amount comes off the main service first, then the others, so no line goes below nothing. */
export function spread(primary: number, extras: number[], cents: number): { primary: number; extras: number[] } {
  let left = Math.max(0, cents); const cut = (p: number) => { const x = Math.min(p, left); left -= x; return p - x; };
  const p = cut(primary); return { primary: p, extras: extras.map(cut) };
}
/** Kept on the appointment: which offer, and what it took off ("soon:1000"). No client, no other salon. */
export const offerTag = (x: Choice): string => `${x.key}:${x.cents}`;
export function readTag(v: unknown): { key: string; cents: number } | null { const m = /^([a-z]+):(\d+)$/.exec(String(v ?? '')); return m ? { key: m[1], cents: Number(m[2]) } : null; }

const VI_NAME: Record<string, string> = { gain: 'tặng lại sau lần đầu', trio: 'đi ba người trong hôm nay', soon: 'đến trong hai giờ', off: 'quà khách mới', art: 'làm bộ mới hôm nay', event: 'quà sự kiện' };
const lower1 = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const nameVi = (key: string, main: BeautyKey) => { const k = splitKey(key); return k.base === 'duo' ? lower1(kitOf(k.trade ?? main).pair.vi) : VI_NAME[k.base] ?? 'ưu đãi'; };
export const NOTE_MARK = '🎁 Ưu đãi';
/** For the desk, on the booking. One piece, so it can be taken off again. */
export function offerNote(t: Taken, money: (c: number) => string, trade: BeautyKey = 'NAIL'): string | null {
  const x = t.take; const or = t.others.length ? `, hoặc đổi sang: ${t.others.join(' / ')}` : '';
  if (x) return `${NOTE_MARK}: ${x.cents > 0 ? `bớt ${money(x.cents)} (${nameVi(x.key, trade)}), đã trừ vào giá` : x.gift}${or}. Mỗi lần đến một ưu đãi`;
  return t.others.length ? `${NOTE_MARK}: khách chọn một, giữ mức giảm đã tính${or}` : null;
}
/** rt754: the same on a walk-in's ticket, where the money comes off at the till and not from the price. */
export function walkInNote(t: Taken, money: (c: number) => string, trade: BeautyKey = 'NAIL'): string | null {
  return offerNote(t, money, trade)?.replace(', đã trừ vào giá', t.take?.key === 'trio' ? ' mỗi người, quầy trừ ở mục Giảm giá khi tính tiền' : ', quầy bấm áp dụng khi tính tiền') ?? null;
}
/** The offer in a few words, for the till. */
export const offerSaid = (t: Taken, trade: BeautyKey = 'NAIL'): string => (t.take ? (t.take.cents > 0 ? nameVi(t.take.key, trade) : t.take.gift) : '');
/** A visit moved by the client to another day loses what was only for today: the note and the amount. */
export function withoutToday(notes: string | null, tag: unknown): { cents: number; notes: string | null } | null {
  const t = readTag(tag); if (!t || !TODAY_ONLY.includes(splitKey(t.key).base)) return null;
  return { cents: t.cents, notes: String(notes ?? '').split(' · ').filter((x) => !x.startsWith(NOTE_MARK)).join(' · ') || null };
}

// ------------------------------------------------------------------ in the clients' words

/** What the booking page may know. Amounts, rules and words only; the words come from trade-kit, so the page keeps none of its own. */
export interface TradeWords { trade: BeautyKey; match: MatchWords | null; main: Two; today: Two; pair: Two; redo: { title: Two; sub: Two }; try: { title: Two; sub: Two } }
export interface PublicMore { kit: TradeWords; off: { gift: string; min: number } | null; art: { gift: string; min: number } | null; duo: { cents: number; min: number } | null; tryNail: { serviceId: string; left: number } | null; redoDays: number }
export interface PublicOffers {
  busy: boolean; gift: string;
  gain: { each: number; times: number; days: number; min: number } | null; trio: { each: number; min: number } | null; soon: { cents: number; hours: number; min: number } | null;
  duo: { cents: number; min: number } | null; off: { min: number; setOnly: boolean } | null; art: { gift: string; min: number } | null;
  tryNail: { serviceId: string; left: number } | null; redoDays: number;
  kit: TradeWords; more: PublicMore[];
}
const kitWords = (t: BeautyKey): TradeWords => { const k = kitOf(t); return { trade: t, match: k.match, main: k.main, today: k.today, pair: k.pair, redo: { title: k.redo.title, sub: k.redo.sub }, try: { title: k.try.title, sub: k.try.sub } }; };
/** `tryUsed`: free tries given or booked today, by service. */
export function publicOffers(o: NewOffers, x: { busy: boolean; tryUsed: number | Record<string, number>; gift: string }): PublicOffers | null {
  const live = ([, m]: [BeautyKey, MoreOffers]) => [m.off, m.art, m.duo, m.tryNail, m.redo].some((y) => y.enabled);
  if (!offersOn(o) && !o.tryNail.enabled && !o.redo.enabled && !others(o).some(live)) return null;
  const tried = (t: MoreOffers['tryNail']) => (t.enabled && t.serviceId ? { serviceId: t.serviceId, left: x.busy ? 0 : Math.max(0, t.perDay - (typeof x.tryUsed === 'number' ? x.tryUsed : x.tryUsed[t.serviceId] ?? 0)) } : null);
  const both = (m: Omit<MoreOffers, 'off'>) => ({ duo: m.duo.enabled ? { cents: m.duo.cents, min: m.duo.min } : null, art: m.art.enabled ? { gift: m.art.gift, min: m.art.min } : null, tryNail: tried(m.tryNail), redoDays: m.redo.enabled ? m.redo.days : 0 });
  return {
    busy: x.busy, gift: x.gift, gain: o.gain.enabled ? { each: o.gain.each, times: o.gain.times, days: o.gain.days, min: o.gain.min } : null, trio: o.trio.enabled ? { each: o.trio.each, min: o.trio.min } : null,
    soon: o.soon.enabled ? { cents: o.soon.cents, hours: o.soon.hours, min: o.soon.min } : null, off: x.gift ? { min: o.off.min, setOnly: o.off.enabled } : null,
    ...both(o), kit: kitWords(o.trade), more: others(o).filter(live).map(([t, m]) => ({ kit: kitWords(t), off: m.off.enabled ? { gift: m.off.gift, min: m.off.min } : null, ...both(m) })),
  };
}
/** The same, for the assistant that answers messages and calls: it may say nothing the booking would not do. */
export function offerLines(o: NewOffers, money: (c: number) => string): string[] {
  const from = (min: number) => (min > 0 ? `, on a bill of ${money(min)} or more` : ''); const out: string[] = [];
  if (o.soon.enabled) out.push(`- New clients who book online and come within ${o.soon.hours} hours the same day: ${money(o.soon.cents)} off${from(o.soon.min)}, while chairs are open today`);
  if (o.trio.enabled) out.push(`- Three or more people booked together for today: ${money(o.trio.each)} off for each person${from(o.trio.min)}, while chairs are open today`);
  const per = (t: BeautyKey, m: Omit<MoreOffers, 'off'>, off: MoreOffers['off'] | null) => {
    const k = kitOf(t); const w = (x: Two) => lower1(x.en);
    if (off?.enabled) out.push(`- New clients: "${off.gift}" as a gift ${w(k.main)}${from(off.min)}`);
    if (m.duo.enabled) out.push(`- New clients, ${w(k.pair)} in the same visit: ${money(m.duo.cents)} off${from(m.duo.min)}`);
    if (m.art.enabled) out.push(`- New clients, ${w(k.today)}: "${m.art.gift}" as a gift${from(m.art.min)}`);
    if (m.tryNail.enabled) out.push(`- New clients: "${k.try.title.en}", free today (about ${k.try.about} minutes), a few places a day, booked on the booking page. No need to go on with a paid service`);
    if (m.redo.enabled) out.push(`- ${fill(k.redo.chat, m.redo.days)}`);
  };
  per(o.trade, o, null); for (const [t, m] of others(o)) per(t, m, m.off);
  if (o.gain.enabled) out.push(`- After a first visit${from(o.gain.min)}: ${money(o.gain.each)} off each of the next ${o.gain.times} visits, within ${o.gain.days} days. It is taken off automatically`);
  if (offersOn(o)) out.push('- One offer per visit: an amount off or a gift, never both. The booking works it out and shows the final price. Never add offers together');
  return out;
}
/** What the desk reads on a new client's booking about putting the first visit right, for the trades it is really about. */
export function redoNotes(o: NewOffers, fit: Fit & { more: Partial<Record<BeautyKey, Fit>> }): string[] {
  const any = (f: Fit | undefined) => !!f && (f.sets || f.today || f.pedi || f.hands);
  const one = (t: BeautyKey, r: { enabled: boolean; days: number }) => (r.enabled ? [fill(kitOf(t).redo.desk, r.days)] : []);
  const side = others(o).filter(([t]) => any(fit.more[t]));
  return [...(any(fit) || !side.length ? one(o.trade, o.redo) : []), ...side.flatMap(([t, m]) => one(t, m.redo))];
}
