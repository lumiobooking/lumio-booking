/**
 * rt726 — WHAT IS WAITING FOR THIS CLIENT: the next visit reward, the points
 * and the gift card balance, for the emails that bring people back. The same
 * numbers as their account page and the desk: the salon's own settings, one
 * person's profiles together (common/same-person), inside one tenant.
 *
 * A line appears only for what the salon has switched on and the client really
 * has; nothing to say → no block at all.
 */
import { formatMoneyShort } from '../common/money';
import { samePersonOf } from '../common/same-person';
import { DEFAULT_LOYALTY_SETTINGS } from '../settings/settings.constants';
import { cleanPerks, NEARBY_PERKS_KEY, perksAfter } from '../settings/nearby-perks';
import { salonYmd } from '../settings/promo-window';
import { cleanOffers, NEW_OFFERS_KEY } from '../settings/new-client-offers';
import { kitOf, type Two } from '../settings/trade-kit';
import { lineOf, redoFor, redoSaid, standingById } from '../promotions/new-offer-read';
import { cardIsTheirs, pointsView } from './customer-account';
import { dealsFor } from './deals';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Waiting {
  next: { percent: number; left: number; online: boolean } | null;
  points: { points: number; worthCents: number; toNext: number } | null;
  cardCents: number; currency: string;
  /** rt727: one nail fixed free until; points for booking the next visit by */
  fixUntil?: Date | null; ahead?: { points: number; worthCents: number; by: Date } | null; tz?: string | null;
  /** rt729: what is left of "tặng lại"; a first set put right free until (salon days) */
  gain?: { left: number; each: number; min: number; until: string } | null; redoUntil?: string | null;
  /** rt732: the words of a trade other than nails */
  fixWords?: Two; redoWords?: Two;
}

export async function loadWaiting(prisma: unknown, tenantId: string, customerId: string, now = new Date()): Promise<Waiting | null> {
  const db = prisma as any;
  try {
    const [rows, tenant, me, made, person, cards, last] = await Promise.all([
      db.setting.findMany({ where: { tenantId, key: { in: ['first_visit_discount', 'loyalty_settings', 'booking_rules', NEARBY_PERKS_KEY, NEW_OFFERS_KEY] } }, select: { key: true, value: true } }),
      db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
      db.customer.findFirst({ where: { id: customerId, tenantId }, select: { importedVisits: true, neighborAt: true } }),
      db.appointment.count({ where: { tenantId, customerId, status: { in: ['ARRIVED', 'COMPLETED'] } } }),
      samePersonOf(db, tenantId, customerId),
      db.giftCard.findMany({ where: { tenantId, status: 'ACTIVE', balanceCents: { gt: 0 }, recipientContact: { not: null } }, select: { balanceCents: true, expiresAt: true, recipientContact: true }, take: 2000 }),
      Promise.resolve(db.appointment.findFirst?.({ where: { tenantId, customerId, status: 'COMPLETED' }, orderBy: { endTime: 'desc' }, select: { endTime: true, service: { select: { name: true, category: { select: { name: true } } } } } })).catch(() => null),
    ]);
    if (!me) return null;
    const by = new Map<string, any>(rows.map((r: any) => [String(r.key), r.value]));
    const fv = by.get('first_visit_discount');
    // a programme with a last day may be over before they come back: nothing is promised from it
    const next = fv?.endDate || fv?.appliesTo === 'walkin' ? null : dealsFor({ today: salonYmd(now, tenant?.timezone ?? null), made: Math.max(0, Number(me.importedVisits) || 0) + (Number(made) || 0), visits: fv, weekday: null, group: null, promo: null, birthday: null }).visits?.next ?? null;
    const loyalty = { ...DEFAULT_LOYALTY_SETTINGS, ...(by.get('loyalty_settings') ?? {}) }; const p = pointsView(person?.points ?? 0, loyalty);
    const mine = (cards as any[]).filter((g) => (!g.expiresAt || new Date(g.expiresAt) > now) && (person?.contacts ?? []).some((c) => cardIsTheirs(g.recipientContact, c, c)));
    const perks = cleanPerks(by.get(NEARBY_PERKS_KEY)); const still = perksAfter(perks, last?.endTime ? new Date(last.endTime) : null, now);
    const offers = cleanOffers(by.get(NEW_OFFERS_KEY)); const who = by.has(NEW_OFFERS_KEY) ? await standingById(db, tenantId, offers, customerId, now, tenant?.timezone ?? null) : null;
    const redo = redoSaid(redoFor(offers, who, last?.endTime ? new Date(last.endTime) : null, now, tenant?.timezone ?? null, lineOf(last)));
    return {
      gain: who?.gain ?? null, redoUntil: redo?.until ?? null, ...(redo?.until && redo.words ? { redoWords: redo.words } : {}), ...(perks.fix.trade !== 'NAIL' && perks.fix.enabled ? { fixWords: kitOf(perks.fix.trade).fix!.title } : {}),
      fixUntil: perks.fix.only && !me.neighborAt ? null : still.fixUntil, tz: tenant?.timezone ?? null,
      ahead: still.bookBy && loyalty.enabled ? { points: perks.prebook.points, worthCents: perks.prebook.points * loyalty.redeemCentsPerPoint, by: still.bookBy } : null,
      next: next ? { percent: next.percent, left: next.left, online: fv?.appliesTo === 'online' } : null,
      points: p.enabled && p.points > 0 ? { points: p.points, worthCents: p.worthCents, toNext: p.toNext } : null,
      cardCents: mine.reduce((a, g) => a + Number(g.balanceCents || 0), 0), currency: String(by.get('booking_rules')?.currency ?? 'USD'),
    };
  } catch { return null; }
}

/** `reward` = say the next visit reward too. Left out beside another offer: a visit takes one discount. */
export function waitingLines(w: Waiting | null, locale: string, reward: boolean): string[] {
  if (!w) return [];
  const vi = locale.startsWith('vi'); const L = (a: string, b: string) => (vi ? a : b); const m = (c: number) => formatMoneyShort(c, w.currency, locale); const out: string[] = [];
  const ymd = (d: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'long', day: 'numeric' }).format(new Date(`${d}T12:00:00Z`));
  if (reward && w.gain) { const g = w.gain; const bill = g.min > 0 ? L(`, cho hóa đơn từ ${m(g.min)}`, ` on a bill of ${m(g.min)} or more`) : ''; out.push(L(`Bớt ${m(g.each)} ${g.left === 1 ? 'cho lần tới' : `mỗi lần, ${g.left} lần tới`}${bill}, đến hết ${ymd(g.until)}`, `${m(g.each)} off ${g.left === 1 ? 'your next visit' : `each of your next ${g.left} visits`}${bill}, until ${ymd(g.until)}`)); }
  if (w.redoUntil) { const r = w.redoWords ?? kitOf('NAIL').redo.still!; out.push(L(`${r.vi} đến hết ${ymd(w.redoUntil)}`, `${r.en} until ${ymd(w.redoUntil)}`)); }
  // one discount a visit: with an amount off already waiting for the next one, the percent is said only when it comes later
  if (reward && w.next && !(w.gain && w.next.left === 0)) {
    const on = w.next.online ? L(' khi đặt lịch online', ' when you book online') : '';
    out.push(w.next.left === 0 ? L(`Lần tới bạn được giảm ${w.next.percent}%${on}`, `Your next visit: ${w.next.percent}% off${on}`) : L(`Còn ${w.next.left} lần nữa, rồi giảm ${w.next.percent}%${on}`, `${w.next.left} more visit${w.next.left === 1 ? '' : 's'}, then ${w.next.percent}% off${on}`));
  }
  const day = (d: Date) => new Intl.DateTimeFormat(locale, { timeZone: w.tz || 'UTC', month: 'long', day: 'numeric' }).format(d);
  if (reward && w.ahead) { const worth = w.ahead.worthCents > 0 ? ` (${m(w.ahead.worthCents)})` : ''; out.push(L(`Đặt lịch lần tới trước hết ngày ${day(w.ahead.by)}, được thêm ${w.ahead.points} điểm${worth}`, `Book your next visit by ${day(w.ahead.by)} and get ${w.ahead.points} points${worth}`)); }
  if (w.fixUntil) { const f = w.fixWords; out.push(L(`${f?.vi ?? 'Gãy một móng, tiệm sửa miễn phí'} đến ${day(w.fixUntil)}`, `${f?.en ?? 'One broken nail fixed free'} until ${day(w.fixUntil)}`)); }
  if (w.points) out.push(w.points.worthCents > 0 ? L(`${w.points.points} điểm, dùng được ${m(w.points.worthCents)}`, `${w.points.points} points, worth ${m(w.points.worthCents)}`) : L(`${w.points.points} điểm, thêm ${w.points.toNext} điểm nữa là dùng được`, `${w.points.points} points so far, ${w.points.toNext} more before you can use them`));
  if (w.cardCents > 0) out.push(L(`Gift card còn ${m(w.cardCents)}`, `${m(w.cardCents)} left on your gift card`));
  return out;
}
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
export const waitingTitle = (locale: string) => (locale.startsWith('vi') ? 'Đang chờ bạn ở tiệm' : 'Waiting for you');
export function waitingHtml(lines: string[], locale: string): string {
  if (!lines.length) return '';
  return `<table style="width:100%;border-collapse:collapse;margin:4px 0 20px;"><tr><td style="background:#f6f7f9;border-radius:12px;padding:14px 18px;text-align:left;">
    <div style="font-size:13px;color:#6b7280;margin:0 0 4px;">${esc(waitingTitle(locale))}</div>
    ${lines.map((l) => `<div style="font-size:15px;font-weight:600;color:#111827;line-height:1.7;">${esc(l)}</div>`).join('')}
  </td></tr></table>`;
}
export const waitingText = (lines: string[], locale: string): string => (lines.length ? `\n\n${waitingTitle(locale)}:\n${lines.map((l) => `- ${l}`).join('\n')}` : '');
