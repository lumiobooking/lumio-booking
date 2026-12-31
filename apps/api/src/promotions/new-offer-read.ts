/**
 * rt729 — the rows behind the new-client offers (settings/new-client-offers.ts):
 * has this person been here before, how many visits of "tặng lại" are left, how
 * full is today. Every read carries the tenant id; nothing is shared between
 * salons. A read that fails gives no offer rather than a wrong one.
 */
import { startOfDayTz } from '../common/salon-time';
import { samePersonOf } from '../common/same-person';
import { salonYmd } from '../settings/promo-window';
import { windowsForDay } from '../settings/business-hours';
import { fitOf, kitOf, type BeautyKey, type Two } from '../settings/trade-kit';
import { BUSY_PCT, cleanOffers, NEW_OFFERS_KEY, offersOn, readTag, takeOffer, triesOf, visitOf, type NewOffers, type Taken } from '../settings/new-client-offers';
import { appliesOn } from '../settings/promo-channel';
import { hasPromoWindow, inPromoWindow } from '../settings/promo-window';
import { giftFor } from './promo-run';
import { loadPromos, salonDay } from './promo-read';

/* eslint-disable @typescript-eslint/no-explicit-any */
const DONE = ['ARRIVED', 'COMPLETED']; const LIVE = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED']; const VOID = ['CANCELLED', 'REJECTED', 'NO_SHOW'];
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** A walk-in has no length on file: what a visit takes on average, only to judge how full the day is. */
const WALKIN_MIN = 45;

export async function loadOffers(prisma: unknown, tenantId: string): Promise<NewOffers> {
  const row = await Promise.resolve((prisma as any).setting?.findUnique?.({ where: { tenantId_key: { tenantId, key: NEW_OFFERS_KEY } }, select: { value: true } })).catch(() => null);
  return cleanOffers(row?.value);
}
/** One free nail is a try, not a visit: whoever tried and went home is still a new client. */
export const notATry = (o: NewOffers): object => { const ids = triesOf(o).map((t) => t.serviceId); return ids.length ? { NOT: { serviceId: ids.length === 1 ? ids[0] : { in: ids }, priceCents: 0 } } : {}; };

export interface Gain { left: number; each: number; min: number; until: string }
export interface Standing { isNew: boolean; visits: number; gain: Gain | null }
export const NOBODY: Standing = { isNew: false, visits: 0, gain: null };
/** `who.ids`: the customer on file; `who.phones` / `who.email`: what was typed on the form. `except`: the visit at hand. */
export async function standingOf(prisma: unknown, tenantId: string, o: NewOffers, who: { ids?: string[]; phones?: string[]; email?: string | null }, now: Date, tz: string | null, except?: string | null, /** tickets being settled now: "Xong" before paying is not a visit before */ exceptWalks: string[] = []): Promise<Standing> {
  const db = prisma as any; const phones = [...new Set((who.phones ?? []).filter(Boolean))]; const email = who.email?.trim().toLowerCase();
  try {
    const or = [...(who.ids?.length ? [{ id: { in: who.ids } }] : []), ...phones.map((phone) => ({ phone })), ...(email ? [{ email }] : [])];
    if (!or.length) return NOBODY; // nobody to check: no first-visit offer
    const people: any[] = await db.customer.findMany({ where: { tenantId, OR: or }, select: { id: true, importedVisits: true }, take: 10 });
    if (!people.length) return { isNew: true, visits: 0, gain: null };
    if (people.some((p) => (p.importedVisits ?? 0) > 0)) return { ...NOBODY, visits: 1 };
    const customerId = { in: people.map((p) => p.id) };
    const [appts, walks, waiting] = await Promise.all([
      db.appointment.findMany({ where: { tenantId, customerId, status: { in: DONE }, ...(except ? { id: { not: except } } : {}), ...notATry(o) }, select: { startTime: true, priceCents: true }, orderBy: { startTime: 'asc' }, take: 12 }),
      db.walkIn.findMany({ where: { tenantId, customerId, status: 'DONE', appointmentId: null, ...(exceptWalks.length ? { id: { notIn: exceptWalks } } : {}) }, select: { createdAt: true }, orderBy: { createdAt: 'asc' }, take: 12 }),
      db.appointment.findMany({ where: { tenantId, customerId, status: { in: LIVE }, newOffer: { not: null }, ...(except ? { id: { not: except } } : {}) }, select: { newOffer: true }, take: 12 }),
    ]);
    const seen = [...appts.map((a: any) => ({ at: new Date(a.startTime), cents: Number(a.priceCents) as number | null })), ...walks.map((w: any) => ({ at: new Date(w.createdAt), cents: null as number | null }))].sort((a, b) => a.at.getTime() - b.at.getTime());
    if (!seen.length) return { isNew: waiting.length === 0, visits: 0, gain: null };
    const g = o.gain; const first = salonYmd(seen[0].at, tz); const until = plus(first, g.days); const held = waiting.filter((w: any) => readTag(w.newOffer)?.key === 'gain').length;
    // promised at the first visit: it holds for them even after the salon stops the programme
    const promised = g.each > 0 && !!g.from && first >= g.from && (!g.to || first <= g.to) && (seen[0].cents === null || seen[0].cents >= g.min);
    const left = g.times - (seen.length - 1) - held;
    return { isNew: false, visits: seen.length, gain: promised && left > 0 && salonYmd(now, tz) <= until ? { left, each: g.each, min: g.min, until } : null };
  } catch { return NOBODY; }
}
/** For the client's account and the letters: one person, all their profiles at this salon. */
export async function standingById(prisma: unknown, tenantId: string, o: NewOffers, customerId: string, now: Date, tz: string | null, except?: string | null, exceptWalks: string[] = []): Promise<Standing> {
  const ids = (await samePersonOf(prisma as never, tenantId, customerId).catch(() => null))?.ids; return standingOf(prisma, tenantId, o, { ids: ids?.length ? ids : [customerId] }, now, tz, except, exceptWalks);
}

/**
 * "Không ưng, sửa lại miễn phí": said to a new client before the first visit, and for the days it holds after it.
 * `lines`: what that first visit was — a salon with several trades puts right what was done, not another service.
 */
export function redoFor(o: NewOffers, who: Standing | null, lastEnd: Date | null, now: Date, tz: string | null, lines: { name: string; cat?: string | null }[] = []): { days: number; until: string | null; trade: BeautyKey } | null {
  const all = [{ trade: o.trade, redo: o.redo }, ...(Object.keys(o.more) as BeautyKey[]).map((trade) => ({ trade, redo: o.more[trade]!.redo }))].filter((x) => x.redo.enabled);
  if (!all.length || !who) return null; if (who.isNew) return { days: all[0].redo.days, until: null, trade: all[0].trade };
  if (who.visits !== 1 || !lastEnd) return null;
  const did = (t: BeautyKey) => { const f = fitOf(lines, t); return f.sets || f.today || f.pedi || f.hands; };
  const x = Object.keys(o.more).length ? all.find((y) => did(y.trade)) : all[0]; if (!x || !kitOf(x.trade).redo.still) return null;
  const until = plus(salonYmd(lastEnd, tz), x.redo.days); return until >= salonYmd(now, tz) ? { days: x.redo.days, until, trade: x.trade } : null;
}

/** The one service of a visit, as `redoFor` reads it. */
export const lineOf = (visit: any): { name: string; cat: string | null }[] => (visit?.service?.name ? [{ name: String(visit.service.name), cat: visit.service.category?.name ?? null }] : []);
/** For the client's account: the words of a trade other than nails go with it. */
export const redoSaid = (r: ReturnType<typeof redoFor>): { days: number; until: string | null; words?: Two } | null => (r ? { days: r.days, until: r.until, ...(r.trade !== 'NAIL' ? { words: r.until ? kitOf(r.trade).redo.still! : kitOf(r.trade).redo.title } : {}) } : null);

/** Today's chairs: booked minutes against the hours the technicians are there. Unknown hours or no technicians = not judged, not busy. */
export async function busyToday(prisma: unknown, tenantId: string, now: Date, tz: string | null): Promise<boolean> {
  const db = prisma as any;
  try {
    const zone = tz || 'UTC'; const today = salonYmd(now, tz); const from = startOfDayTz(today, zone); const to = startOfDayTz(plus(today, 1), zone);
    const [rules, staff, appts, walks] = await Promise.all([
      db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'booking_rules' } }, select: { value: true } }),
      db.staffMember.count({ where: { tenantId, isActive: true, takesAppointments: true } }),
      db.appointment.findMany({ where: { tenantId, startTime: { gte: from, lt: to }, status: { notIn: VOID } }, select: { startTime: true, endTime: true }, take: 500 }),
      db.walkIn.count({ where: { tenantId, createdAt: { gte: from, lt: to }, appointmentId: null, status: { not: 'CANCELLED' } } }),
    ]);
    const open = windowsForDay(rules?.value?.businessHours?.[new Date(`${today}T12:00:00Z`).getUTCDay()]).reduce((a: number, w: any) => a + Math.max(0, w.close - w.open), 0);
    if (!staff || !open) return false;
    const used = appts.reduce((a: number, x: any) => a + Math.max(0, (new Date(x.endTime).getTime() - new Date(x.startTime).getTime()) / 60_000), 0) + walks * WALKIN_MIN;
    return used * 100 >= staff * open * BUSY_PCT;
  } catch { return false; }
}
/** Free tries of one trade given or booked for today. */
export async function triesToday(prisma: unknown, tenantId: string, o: NewOffers, now: Date, tz: string | null, serviceId = o.tryNail.serviceId): Promise<number> {
  if (!serviceId) return 0; const zone = tz || 'UTC'; const today = salonYmd(now, tz);
  return (prisma as any).appointment.count({ where: { tenantId, serviceId, startTime: { gte: startOfDayTz(today, zone), lt: startOfDayTz(plus(today, 1), zone) }, status: { notIn: ['CANCELLED', 'REJECTED'] } } });
}
/** Has this person had, or booked, their free nail here? */
export async function triedBefore(prisma: unknown, tenantId: string, o: NewOffers, who: { phones: string[]; email?: string | null }, serviceId = o.tryNail.serviceId): Promise<boolean> {
  const or = [...new Set(who.phones.filter(Boolean))].map((phone) => ({ phone }) as object).concat(who.email ? [{ email: who.email.trim().toLowerCase() }] : []);
  if (!or.length || !serviceId) return false;
  return (await (prisma as any).appointment.count({ where: { tenantId, serviceId, status: { notIn: ['CANCELLED', 'REJECTED'] }, customer: { OR: or } } })) > 0;
}
/** At the till: what is still owed to a client whose visit was not booked with an offer (a walk-in, mostly). */
export async function offerAtTill(prisma: unknown, tenantId: string, customerId: string, appointmentId: string | null, now: Date, exceptWalks: string[] = []): Promise<Gain | null> {
  const db = prisma as any;
  const [o, t, own, booked] = await Promise.all([loadOffers(db, tenantId), db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }), db.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } }), appointmentId ? db.appointment.findFirst({ where: { id: appointmentId, tenantId }, select: { newOffer: true } }) : null]);
  if (!own || !o.gain.each || booked?.newOffer) return null;
  return (await standingById(db, tenantId, o, customerId, now, t?.timezone ?? null, appointmentId, exceptWalks)).gain;
}

/**
 * rt754 — a NEW client who walked in: what they get today, by the same rules as a booking made at the desk. Asked when the
 * ticket is opened (a note for the technician) and again at the till with what was really done. `extra` = what is still to
 * come off the bill at `net`, because one offer replaces the percent already in the prices. Null = nothing to give: not on
 * file, been here before, booked with an offer, or the salon does not run it.
 */
export interface DeskOffer { taken: Taken; extra: number; trade: BeautyKey }
export async function deskOffer(prisma: unknown, tenantId: string, x: { customerId: string | null | undefined; serviceIds: string[]; net: number; party?: number; walkIns?: string[] }, now: Date): Promise<DeskOffer | null> {
  const db = prisma as any; const asked = x.serviceIds.filter(Boolean).slice(0, 60); const ids = [...new Set(asked)].slice(0, 30); if (!x.customerId || !ids.length) return null;
  try {
    const [o, t, own, fvRow, services] = await Promise.all([
      loadOffers(db, tenantId), db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }), db.customer.findFirst({ where: { id: x.customerId, tenantId }, select: { id: true } }),
      db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'first_visit_discount' } }, select: { value: true } }), db.service.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, priceCents: true, categoryId: true, category: { select: { name: true } } } }),
    ]);
    if (!own || !services.length) return null; const tz = t?.timezone ?? null; const fv = fvRow?.value;
    const offGift = fv?.enabled && String(fv.gift ?? '').trim() && appliesOn(fv, 'walkin') && (!hasPromoWindow(fv) || inPromoWindow(fv, salonYmd(now, tz))) ? String(fv.gift).trim() : '';
    if (!offersOn(o) && !offGift) return null;
    const who = await standingById(db, tenantId, o, x.customerId, now, tz, null, x.walkIns ?? []); if (!who.isNew) return null;
    const promos = await loadPromos(db, tenantId).catch(() => null); const live = promos?.runs.some((r: any) => r.status === 'running' && r.kind === 'gift');
    const eventGift = live ? giftFor(promos!, await salonDay(db, tenantId, now), services.map((s: any) => s.categoryId))?.gift ?? '' : '';
    const list = services.reduce((a: number, s: any) => a + (Number(s.priceCents) || 0) * Math.max(1, asked.filter((id) => id === s.id).length), 0); const net = Math.max(0, x.net); const ticket = Math.max(list, net); const pctCents = ticket - net;
    const taken = takeOffer(o, { isNew: true, gainLeft: 0, sameDay: true, lead: null, party: x.party ?? 1, ticket, ...visitOf(services.map((s: any) => ({ name: s.name, cat: s.category?.name ?? null })), o), busy: await busyToday(db, tenantId, now, tz), pctCents, offGift, eventGift });
    if (!taken.take && !taken.others.length) return null;
    return { taken, extra: taken.take && taken.dropPct ? Math.min(net, Math.max(0, taken.take.cents - pctCents)) : 0, trade: o.trade };
  } catch { return null; }
}
