/**
 * rt729, rt732 — the offers for new clients as the booking page says them. The
 * rules are the server's (api settings/new-client-offers.ts choicesOf): a spec
 * there runs both on the same visits, so the page never shows one the booking
 * would refuse. The words of each trade and how its services are recognised come
 * from the server too (`kit`), so a hair salon never reads about nails. Who is
 * new is only known to the server, from the phone or email.
 */
export interface Two { vi: string; en: string }
interface Match { main: string; today: string; a: string; b: string; not: string; split?: boolean }
export interface TradeWords { trade: string; match: Match | null; main: Two; today: Two; pair: Two; redo: { title: Two; sub: Two }; try: { title: Two; sub: Two } }
interface Try { serviceId: string; left: number }
interface TradeOffers { duo: { cents: number; min: number } | null; art: { gift: string; min: number } | null; tryNail: Try | null; redoDays: number }
export interface NewOffers extends TradeOffers {
  busy: boolean; gift: string;
  gain: { each: number; times: number; days: number; min: number } | null; trio: { each: number; min: number } | null; soon: { cents: number; hours: number; min: number } | null;
  off: { min: number; setOnly: boolean } | null;
  kit: TradeWords;
  /** the other trades this salon also does */
  more: (TradeOffers & { kit: TradeWords; off: { gift: string; min: number } | null })[];
}
/** trio · soon · duo · off · art · event · pct, or duo/off/art of another trade ("offhair") */
export type PickKey = string;
export interface Fit { sets: boolean; today: boolean; pedi: boolean; hands: boolean }
export interface VisitCtx extends Omit<Fit, 'today'> { today?: boolean; sameDay: boolean; lead: number; party: number; ticket: number; pctCents: number; eventGift: string; more?: Record<string, Fit> }
export interface PageChoice { key: PickKey; cents: number; gift: string; /** needs a first visit; the group offer does not */ first: boolean }

const PEDI = /pedi|\bfeet\b|\bfoot\b|\btoes?\b|chân/i;
const SETS = /full ?set|\bsns\b|gel[- ]?x|acrylic|\bdip\b|\bbiab\b|builder|hard gel|extension|bột|móng úp|đắp|nối móng|bộ móng/i;
const HANDS = /mani|\bhands?\b|\bnails?\b|\bgel\b|móng tay|\btay\b|refill|fill\b|sơn gel/i;
const NOT_NAIL = /lash|brow|chân mày|\bmi\b|hair|tóc/i;
type Line = { name: string; cat?: string | null };
export function fitOf(lines: Line[], m: Match | null = null): Fit {
  const all = lines.map((l) => `${l.name} ${l.cat ?? ''}`);
  if (m) {
    const re = (src: string) => new RegExp(src, 'i'); const own = all.filter((t) => !re(m.not).test(t)); const b = own.map((t) => re(m.b).test(t));
    return { sets: own.some((t) => re(m.main).test(t)), today: own.some((t) => re(m.today).test(t)), pedi: own.some((t, i) => re(m.a).test(t) && !(m.split && b[i])), hands: b.some(Boolean) };
  }
  const mine = all.filter((t) => !NOT_NAIL.test(t)); const feet = mine.map((t) => PEDI.test(t)); const set = mine.map((t, i) => !feet[i] && SETS.test(t));
  const hand = mine.map((t, i) => set[i] || (feet[i] ? /mani|\bhands?\b|\btay\b/i.test(t) : HANDS.test(t))); const sets = set.some(Boolean);
  return { pedi: feet.some(Boolean), hands: hand.some(Boolean), sets, today: sets };
}
export function visitOf(lines: Line[], o?: NewOffers | null): Fit & { more: Record<string, Fit> } {
  return { ...fitOf(lines, o?.kit?.match ?? null), more: Object.fromEntries((o?.more ?? []).map((x) => [x.kit.trade, fitOf(lines, x.kit.match)])) };
}
/** What can be chosen for this visit, the best amount first. Fewer than one = nothing to ask. */
export function pageChoices(o: NewOffers | null | undefined, c: VisitCtx): PageChoice[] {
  if (!o || !(o.gain || o.trio || o.soon || o.duo || o.off || o.art || (o.more ?? []).some((x) => x.off || x.art || x.duo))) return [];
  const today = c.sameDay && !o.busy; const out: PageChoice[] = [];
  if (o.trio && c.party >= 3 && today && c.ticket >= o.trio.min) out.push({ key: 'trio', cents: o.trio.each, gift: '', first: false });
  if (o.soon && today && c.lead <= o.soon.hours * 60 && c.ticket >= o.soon.min) out.push({ key: 'soon', cents: o.soon.cents, gift: '', first: true });
  if (o.duo && c.pedi && c.hands && c.ticket >= o.duo.min) out.push({ key: 'duo', cents: o.duo.cents, gift: '', first: true });
  if (o.off && (!o.off.setOnly || (c.sets && c.ticket >= o.off.min))) out.push({ key: 'off', cents: 0, gift: o.gift, first: true });
  if (o.art && today && (c.today ?? c.sets) && c.ticket >= o.art.min) out.push({ key: 'art', cents: 0, gift: o.art.gift, first: true });
  for (const x of o.more ?? []) {
    const f = c.more?.[x.kit.trade]; const t = x.kit.trade.toLowerCase(); if (!f) continue;
    if (x.duo && f.pedi && f.hands && c.ticket >= x.duo.min) out.push({ key: `duo${t}`, cents: x.duo.cents, gift: '', first: true });
    if (x.off && f.sets && c.ticket >= x.off.min) out.push({ key: `off${t}`, cents: 0, gift: x.off.gift, first: true });
    if (x.art && today && f.today && c.ticket >= x.art.min) out.push({ key: `art${t}`, cents: 0, gift: x.art.gift, first: true });
  }
  if (c.eventGift) out.push({ key: 'event', cents: 0, gift: c.eventGift, first: true });
  if (out.length && c.pctCents > 0) out.push({ key: 'pct', cents: c.pctCents, gift: '', first: false });
  return out.sort((a, b) => b.cents - a.cents);
}
/** The bill with that choice: an amount or a gift takes the place of the percent. */
export const totalWith = (x: PageChoice, c: VisitCtx): number => (x.key === 'pct' ? c.ticket - c.pctCents : Math.max(0, c.ticket - x.cents));

export function choiceWords(x: PageChoice, o: NewOffers, money: (c: number) => string, vi: boolean): { title: string; sub: string } {
  const L = (v: string, e: string) => (vi ? v : e); const say = (w: Two) => (vi ? w.vi : w.en); const amount = L(`Bớt ${money(x.cents)}`, `${money(x.cents)} off`);
  const m = /^(duo|off|art)(.*)$/.exec(x.key); const kit = (m && m[2] ? o.more.find((y) => y.kit.trade.toLowerCase() === m[2])?.kit : null) ?? o.kit;
  if (x.key === 'trio') return { title: L(`Bớt ${money(x.cents)} mỗi người`, `${money(x.cents)} off for each of you`), sub: L('Đi ba người trong hôm nay', 'Three or more, today') };
  if (x.key === 'soon') return { title: amount, sub: L(`Đến trong ${o.soon?.hours ?? 2} giờ tới`, `You are coming within ${o.soon?.hours ?? 2} hours`) };
  if (m?.[1] === 'duo') return { title: amount, sub: say(kit.pair) };
  if (x.key === 'pct') return { title: L(`Giữ mức giảm ${money(x.cents)}`, `Keep ${money(x.cents)} off`), sub: L('Khuyến mãi đang có của tiệm', 'The salon’s promotion that day') };
  return { title: x.gift, sub: m?.[1] === 'art' ? say(kit.today) : m?.[1] === 'off' ? say(kit.main) : L('Quà khuyến mãi của tiệm', 'The salon’s gift right now') };
}
/** The card above the menu: what a new client can count on, in the order the salon runs them. */
export function offerCard(o: NewOffers, money: (c: number) => string, vi: boolean): { title: string; sub: string }[] {
  const L = (v: string, e: string) => (vi ? v : e); const say = (w: Two, n?: number) => (vi ? w.vi : w.en).replace('{n}', String(n ?? '')); const out: { title: string; sub: string }[] = []; const bill = (min: number) => (min > 0 ? L(`Hóa đơn từ ${money(min)}`, `On a bill of ${money(min)} or more`) : '');
  const add = (title: string, ...subs: string[]) => out.push({ title, sub: subs.filter(Boolean).join('. ') });
  if (o.soon && !o.busy) add(L(`Đến trong ${o.soon.hours} giờ, bớt ${money(o.soon.cents)}`, `Come in within ${o.soon.hours} hours: ${money(o.soon.cents)} off`), bill(o.soon.min));
  if (o.trio && !o.busy) add(L(`Đi ba người hôm nay, bớt ${money(o.trio.each * 3)}`, `Come as three today: ${money(o.trio.each * 3)} off`), L(`${money(o.trio.each)} mỗi người, hóa đơn từ ${money(o.trio.min)} mỗi người`, `${money(o.trio.each)} each, on ${money(o.trio.min)} or more per person`));
  if (o.gain) add(L(`Lần đầu đến, nhận ${money(o.gain.each * o.gain.times)} cho ${o.gain.times} lần tới`, `Get ${money(o.gain.each * o.gain.times)} for your next ${o.gain.times} visits`), L(`Mỗi lần bớt ${money(o.gain.each)}, dùng trong ${o.gain.days} ngày`, `${money(o.gain.each)} off each visit, within ${o.gain.days} days`), bill(o.gain.min));
  if (o.off) add(o.gift, o.off.setOnly ? say(o.kit.main) : '', o.off.setOnly ? bill(o.off.min) : '');
  const own = (x: TradeOffers & { kit: TradeWords }) => {
    if (x.art && !o.busy) add(x.art.gift, say(x.kit.today), bill(x.art.min));
    if (x.duo) add(L(`${x.kit.pair.vi}, bớt ${money(x.duo.cents)}`, `${x.kit.pair.en}: ${money(x.duo.cents)} off`), bill(x.duo.min));
    if (x.redoDays > 0) add(say(x.kit.redo.title), say(x.kit.redo.sub, x.redoDays));
  };
  own(o);
  for (const x of o.more ?? []) { if (x.off) add(x.off.gift, say(x.kit.main), bill(x.off.min)); own(x); }
  return out.filter((x, i) => out.findIndex((y) => y.title === x.title) === i);
}
/** The free tries that still have a place today, each with its words. */
export function openTries(o: NewOffers | null | undefined, vi: boolean): { serviceId: string; title: string; sub: string }[] {
  if (!o) return []; const all = [{ tryNail: o.tryNail, kit: o.kit }, ...(o.more ?? [])];
  return all.filter((x) => !!x.tryNail && x.tryNail.left > 0).map((x) => ({ serviceId: x.tryNail!.serviceId, title: vi ? `${x.kit.try.title.vi} hôm nay` : `${x.kit.try.title.en} today`, sub: (vi ? x.kit.try.sub.vi : x.kit.try.sub.en).replace('{n}', String(x.tryNail!.left)) }));
}
/** Their services are not lines of the menu: they have their own button. */
export const tryIds = (o: NewOffers | null | undefined): string[] => (o ? [o.tryNail, ...(o.more ?? []).map((x) => x.tryNail)].filter((x): x is Try => !!x).map((x) => x.serviceId) : []);
/** What the server gave, once booked ("soon:1000"). */
export function givenWords(tag: unknown, money: (c: number) => string, vi: boolean): string | null {
  const m = /^([a-z]+):(\d+)$/.exec(String(tag ?? '')); if (!m) return null; const c = Number(m[2]);
  return c > 0 ? (vi ? `Đã bớt ${money(c)}` : `${money(c)} off applied`) : null;
}
