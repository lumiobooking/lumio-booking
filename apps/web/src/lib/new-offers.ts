/**
 * rt729 — the offers for new clients as the booking page says them. The rules
 * are the server's (api settings/new-client-offers.ts choicesOf): a spec there
 * runs both on the same visits, so the page never shows one the booking would
 * refuse. Who is new is only known to the server, from the phone or email.
 */
export interface NewOffers {
  busy: boolean; gift: string;
  gain: { each: number; times: number; days: number; min: number } | null; trio: { each: number; min: number } | null; soon: { cents: number; hours: number; min: number } | null;
  duo: { cents: number; min: number } | null; off: { min: number; setOnly: boolean } | null; art: { gift: string; min: number } | null;
  tryNail: { serviceId: string; left: number } | null; redoDays: number;
}
export type PickKey = 'trio' | 'soon' | 'duo' | 'off' | 'art' | 'event' | 'pct';
export interface VisitCtx { sameDay: boolean; lead: number; party: number; ticket: number; pctCents: number; pedi: boolean; hands: boolean; sets: boolean; eventGift: string }
export interface PageChoice { key: PickKey; cents: number; gift: string; /** needs a first visit; the group offer does not */ first: boolean }

const PEDI = /pedi|\bfeet\b|\bfoot\b|\btoes?\b|chân/i;
const SETS = /full ?set|gel[- ]?x|acrylic|\bdip\b|\bbiab\b|builder|hard gel|extension|bột|móng úp|đắp|nối móng|bộ móng/i;
const HANDS = /mani|\bhands?\b|\bnails?\b|\bgel\b|móng tay|\btay\b|refill|fill\b|sơn gel/i;
export function visitOf(lines: { name: string; cat?: string | null }[]): { pedi: boolean; hands: boolean; sets: boolean } {
  const all = lines.map((l) => `${l.name} ${l.cat ?? ''}`); const feet = all.map((t) => PEDI.test(t)); const set = all.map((t, i) => !feet[i] && SETS.test(t));
  const hand = all.map((t, i) => set[i] || (feet[i] ? /mani|\bhands?\b|\btay\b/i.test(t) : HANDS.test(t)));
  return { pedi: feet.some(Boolean), hands: hand.some(Boolean), sets: set.some(Boolean) };
}
/** What can be chosen for this visit, the best amount first. Fewer than one = nothing to ask. */
export function pageChoices(o: NewOffers | null | undefined, c: VisitCtx): PageChoice[] {
  if (!o || !(o.gain || o.trio || o.soon || o.duo || o.off || o.art)) return [];
  const today = c.sameDay && !o.busy; const out: PageChoice[] = [];
  if (o.trio && c.party >= 3 && today && c.ticket >= o.trio.min) out.push({ key: 'trio', cents: o.trio.each, gift: '', first: false });
  if (o.soon && today && c.lead <= o.soon.hours * 60 && c.ticket >= o.soon.min) out.push({ key: 'soon', cents: o.soon.cents, gift: '', first: true });
  if (o.duo && c.pedi && c.hands && c.ticket >= o.duo.min) out.push({ key: 'duo', cents: o.duo.cents, gift: '', first: true });
  if (o.off && (!o.off.setOnly || (c.sets && c.ticket >= o.off.min))) out.push({ key: 'off', cents: 0, gift: o.gift, first: true });
  if (o.art && today && c.sets && c.ticket >= o.art.min) out.push({ key: 'art', cents: 0, gift: o.art.gift, first: true });
  if (c.eventGift) out.push({ key: 'event', cents: 0, gift: c.eventGift, first: true });
  if (out.length && c.pctCents > 0) out.push({ key: 'pct', cents: c.pctCents, gift: '', first: false });
  return out.sort((a, b) => b.cents - a.cents);
}
/** The bill with that choice: an amount or a gift takes the place of the percent. */
export const totalWith = (x: PageChoice, c: VisitCtx): number => (x.key === 'pct' ? c.ticket - c.pctCents : Math.max(0, c.ticket - x.cents));

export function choiceWords(x: PageChoice, o: NewOffers, money: (c: number) => string, vi: boolean): { title: string; sub: string } {
  const L = (v: string, e: string) => (vi ? v : e); const amount = L(`Bớt ${money(x.cents)}`, `${money(x.cents)} off`);
  if (x.key === 'trio') return { title: L(`Bớt ${money(x.cents)} mỗi người`, `${money(x.cents)} off for each of you`), sub: L('Đi ba người trong hôm nay', 'Three or more, today') };
  if (x.key === 'soon') return { title: amount, sub: L(`Đến trong ${o.soon?.hours ?? 2} giờ tới`, `You are coming within ${o.soon?.hours ?? 2} hours`) };
  if (x.key === 'duo') return { title: amount, sub: L('Làm cả tay và chân', 'Hands and feet together') };
  if (x.key === 'pct') return { title: L(`Giữ mức giảm ${money(x.cents)}`, `Keep ${money(x.cents)} off`), sub: L('Khuyến mãi đang có của tiệm', 'The salon’s promotion that day') };
  return { title: x.gift, sub: x.key === 'art' ? L('Khi làm bộ mới hôm nay', 'With a new set today') : x.key === 'off' ? L('Khi làm bộ mới', 'With your new set') : L('Quà khuyến mãi của tiệm', 'The salon’s gift right now') };
}
/** The card above the menu: what a new client can count on, in the order the salon runs them. */
export function offerCard(o: NewOffers, money: (c: number) => string, vi: boolean): { title: string; sub: string }[] {
  const L = (v: string, e: string) => (vi ? v : e); const out: { title: string; sub: string }[] = []; const bill = (min: number) => (min > 0 ? L(`Hóa đơn từ ${money(min)}`, `On a bill of ${money(min)} or more`) : '');
  const add = (title: string, ...subs: string[]) => out.push({ title, sub: subs.filter(Boolean).join('. ') });
  if (o.soon && !o.busy) add(L(`Đến trong ${o.soon.hours} giờ, bớt ${money(o.soon.cents)}`, `Come in within ${o.soon.hours} hours: ${money(o.soon.cents)} off`), bill(o.soon.min));
  if (o.trio && !o.busy) add(L(`Đi ba người hôm nay, bớt ${money(o.trio.each * 3)}`, `Come as three today: ${money(o.trio.each * 3)} off`), L(`${money(o.trio.each)} mỗi người, hóa đơn từ ${money(o.trio.min)} mỗi người`, `${money(o.trio.each)} each, on ${money(o.trio.min)} or more per person`));
  if (o.gain) add(L(`Lần đầu đến, nhận ${money(o.gain.each * o.gain.times)} cho ${o.gain.times} lần tới`, `Get ${money(o.gain.each * o.gain.times)} for your next ${o.gain.times} visits`), L(`Mỗi lần bớt ${money(o.gain.each)}, dùng trong ${o.gain.days} ngày`, `${money(o.gain.each)} off each visit, within ${o.gain.days} days`), bill(o.gain.min));
  if (o.off) add(o.gift, o.off.setOnly ? L('Khi làm bộ mới', 'With a new set') : '', o.off.setOnly ? bill(o.off.min) : '');
  if (o.art && !o.busy) add(o.art.gift, L('Khi làm bộ mới hôm nay', 'With a new set today'), bill(o.art.min));
  if (o.duo) add(L(`Làm cả tay và chân, bớt ${money(o.duo.cents)}`, `Hands and feet together: ${money(o.duo.cents)} off`), bill(o.duo.min));
  if (o.redoDays > 0) add(L('Chưa ưng, tiệm sửa lại miễn phí', 'Not happy? We fix it free'), L(`Trong ${o.redoDays} ngày sau lần đầu`, `Within ${o.redoDays} days of your first visit`));
  return out;
}
/** What the server gave, once booked ("soon:1000"). */
export function givenWords(tag: unknown, money: (c: number) => string, vi: boolean): string | null {
  const m = /^([a-z]+):(\d+)$/.exec(String(tag ?? '')); if (!m) return null; const c = Number(m[2]);
  return c > 0 ? (vi ? `Đã bớt ${money(c)}` : `${money(c)} off applied`) : null;
}
