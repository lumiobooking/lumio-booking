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
}
/** What stays with the salon out of the price at the very least, after pay and supplies (as program-facts roomFor). */
export const KEEP_PCT = 8;
/** From this share of the day booked, what is only for today is no longer given. */
export const BUSY_PCT = 70;
/** What only holds on the day it was booked for. */
export const TODAY_ONLY: readonly string[] = ['trio', 'soon', 'art'];
export const GAIN_TIMES = 3; export const GAIN_DAYS = 120;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function cleanOffers(raw: unknown): NewOffers {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const n = (v: unknown, lo: number, hi: number, or: number) => { const x = Math.round(Number(v)); return v !== null && v !== undefined && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or; };
  const money = (v: unknown) => n(v, 0, 5_000_000, 0); const day = (v: unknown) => (typeof v === 'string' && DAY.test(v) ? v : null); const on = (k: string, worth = true) => o[k]?.enabled === true && worth;
  const g = { each: money(o.gain?.each), from: day(o.gain?.from) }; const gift = String(o.art?.gift ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const serviceId = typeof o.tryNail?.serviceId === 'string' && o.tryNail.serviceId ? o.tryNail.serviceId : null;
  return {
    gain: { enabled: on('gain', g.each > 0 && !!g.from), each: g.each, times: n(o.gain?.times, 1, 6, GAIN_TIMES), days: n(o.gain?.days, 30, 365, GAIN_DAYS), min: money(o.gain?.min), from: g.from, to: day(o.gain?.to) },
    trio: { enabled: on('trio', money(o.trio?.each) > 0), each: money(o.trio?.each), min: money(o.trio?.min) },
    soon: { enabled: on('soon', money(o.soon?.cents) > 0), cents: money(o.soon?.cents), hours: n(o.soon?.hours, 1, 6, 2), min: money(o.soon?.min) },
    duo: { enabled: on('duo', money(o.duo?.cents) > 0), cents: money(o.duo?.cents), min: money(o.duo?.min) },
    off: { enabled: on('off'), min: money(o.off?.min) },
    art: { enabled: on('art', !!gift), gift, min: money(o.art?.min) },
    tryNail: { enabled: on('tryNail', !!serviceId), serviceId, perDay: n(o.tryNail?.perDay, 1, 10, 3) },
    redo: { enabled: on('redo'), days: n(o.redo?.days, 1, 14, 3) },
  };
}
/** Is the card in use here? Then a visit takes one offer. Without it a booking is priced exactly as before. */
export const offersOn = (o: NewOffers): boolean => [o.gain, o.trio, o.soon, o.duo, o.off, o.art].some((x) => x.enabled);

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

export const PEDI_WORDS = /pedi|\bfeet\b|\bfoot\b|\btoes?\b|chân/i;
export const SET_WORDS = /full ?set|gel[- ]?x|acrylic|\bdip\b|\bbiab\b|builder|hard gel|extension|bột|móng úp|đắp|nối móng|bộ móng/i;
export const HAND_WORDS = /mani|\bhands?\b|\bnails?\b|\bgel\b|móng tay|\btay\b|refill|fill\b|sơn gel/i;
/** What the visit is made of, from the names and categories on the salon's own menu. */
export function visitOf(lines: { name: string; cat?: string | null }[]): { pedi: boolean; hands: boolean; sets: boolean } {
  const all = lines.map((l) => `${l.name} ${l.cat ?? ''}`); const feet = all.map((t) => PEDI_WORDS.test(t)); const set = all.map((t, i) => !feet[i] && SET_WORDS.test(t));
  // "Mani & Pedi combo" is both on one line
  const hand = all.map((t, i) => set[i] || (feet[i] ? /mani|\bhands?\b|\btay\b/i.test(t) : HAND_WORDS.test(t)));
  return { pedi: feet.some(Boolean), hands: hand.some(Boolean), sets: set.some(Boolean) };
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
  pedi: boolean; hands: boolean; sets: boolean; busy: boolean;
  /** what the salon's percent promotions take off this bill */
  pctCents: number;
  offGift: string; eventGift: string;
}
export interface Choice { key: OfferKey; cents: number; gift: string }
export function choicesOf(o: NewOffers, c: OfferCtx): Choice[] {
  const out: Choice[] = []; const cut = (key: OfferKey, cents: number, min: number) => { if (c.ticket >= min && cents > 0) out.push({ key, cents: Math.min(cents, c.ticket), gift: '' }); };
  const today = c.sameDay && !c.busy;
  if (o.trio.enabled && c.party >= 3 && today) cut('trio', o.trio.each, o.trio.min);
  if (c.isNew) {
    if (o.soon.enabled && today && c.lead !== null && c.lead <= o.soon.hours * 60) cut('soon', o.soon.cents, o.soon.min);
    if (o.duo.enabled && c.pedi && c.hands) cut('duo', o.duo.cents, o.duo.min);
    // a gift the salon had before this card is given the way it always was
    if (c.offGift && (!o.off.enabled || (c.sets && c.ticket >= o.off.min))) out.push({ key: 'off', cents: 0, gift: c.offGift });
    if (o.art.enabled && today && c.sets && c.ticket >= o.art.min) out.push({ key: 'art', cents: 0, gift: o.art.gift });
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

const VI_NAME: Record<OfferKey, string> = { gain: 'tặng lại sau lần đầu', trio: 'đi ba người trong hôm nay', soon: 'đến trong hai giờ', duo: 'làm cả tay và chân', off: 'quà khách mới', art: 'làm bộ mới hôm nay', event: 'quà khuyến mãi' };
export const NOTE_MARK = '🎁 Ưu đãi';
/** For the desk, on the booking. One piece, so it can be taken off again. */
export function offerNote(t: Taken, money: (c: number) => string): string | null {
  const x = t.take; const or = t.others.length ? `, hoặc đổi sang: ${t.others.join(' / ')}` : '';
  if (x) return `${NOTE_MARK}: ${x.cents > 0 ? `bớt ${money(x.cents)} (${VI_NAME[x.key]}), đã trừ vào giá` : x.gift}${or}. Mỗi lần đến một ưu đãi`;
  return t.others.length ? `${NOTE_MARK}: khách chọn một, giữ mức giảm đã tính${or}` : null;
}
/** A visit moved by the client to another day loses what was only for today: the note and the amount. */
export function withoutToday(notes: string | null, tag: unknown): { cents: number; notes: string | null } | null {
  const t = readTag(tag); if (!t || !TODAY_ONLY.includes(t.key)) return null;
  return { cents: t.cents, notes: String(notes ?? '').split(' · ').filter((x) => !x.startsWith(NOTE_MARK)).join(' · ') || null };
}

// ------------------------------------------------------------------ in the clients' words

/** What the booking page may know. Amounts and rules only. */
export interface PublicOffers {
  busy: boolean; gift: string;
  gain: { each: number; times: number; days: number; min: number } | null; trio: { each: number; min: number } | null; soon: { cents: number; hours: number; min: number } | null;
  duo: { cents: number; min: number } | null; off: { min: number; setOnly: boolean } | null; art: { gift: string; min: number } | null;
  tryNail: { serviceId: string; left: number } | null; redoDays: number;
}
export function publicOffers(o: NewOffers, x: { busy: boolean; tryUsed: number; gift: string }): PublicOffers | null {
  if (!offersOn(o) && !o.tryNail.enabled && !o.redo.enabled) return null;
  return {
    busy: x.busy, gift: x.gift, gain: o.gain.enabled ? { each: o.gain.each, times: o.gain.times, days: o.gain.days, min: o.gain.min } : null, trio: o.trio.enabled ? { each: o.trio.each, min: o.trio.min } : null,
    soon: o.soon.enabled ? { cents: o.soon.cents, hours: o.soon.hours, min: o.soon.min } : null, duo: o.duo.enabled ? { cents: o.duo.cents, min: o.duo.min } : null, off: x.gift ? { min: o.off.min, setOnly: o.off.enabled } : null,
    art: o.art.enabled ? { gift: o.art.gift, min: o.art.min } : null, tryNail: o.tryNail.enabled && o.tryNail.serviceId ? { serviceId: o.tryNail.serviceId, left: x.busy ? 0 : Math.max(0, o.tryNail.perDay - x.tryUsed) } : null, redoDays: o.redo.enabled ? o.redo.days : 0,
  };
}
/** The same, for the assistant that answers messages and calls: it may say nothing the booking would not do. */
export function offerLines(o: NewOffers, money: (c: number) => string): string[] {
  const from = (min: number) => (min > 0 ? `, on a bill of ${money(min)} or more` : ''); const out: string[] = [];
  if (o.soon.enabled) out.push(`- New clients who book online and come within ${o.soon.hours} hours the same day: ${money(o.soon.cents)} off${from(o.soon.min)}, while chairs are open today`);
  if (o.trio.enabled) out.push(`- Three or more people booked together for today: ${money(o.trio.each)} off for each person${from(o.trio.min)}, while chairs are open today`);
  if (o.duo.enabled) out.push(`- New clients who have hands and feet done in the same visit: ${money(o.duo.cents)} off${from(o.duo.min)}`);
  if (o.art.enabled) out.push(`- New clients who have a new set done today: "${o.art.gift}" as a gift${from(o.art.min)}`);
  if (o.gain.enabled) out.push(`- After a first visit${from(o.gain.min)}: ${money(o.gain.each)} off each of the next ${o.gain.times} visits, within ${o.gain.days} days. It is taken off automatically`);
  if (o.tryNail.enabled) out.push('- New clients can try one nail free today (about 10 minutes), a few places a day, booked on the booking page. No need to go on with a full set');
  if (o.redo.enabled) out.push(`- A new client who is not happy with the first set: we put it right free within ${o.redo.days} days`);
  if (offersOn(o)) out.push('- One offer per visit: an amount off or a gift, never both. The booking works it out and shows the final price. Never add offers together');
  return out;
}
