import { NotFoundException } from '@nestjs/common';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { deskOffer, offerAtTill } from '../promotions/new-offer-read';
import { cleanPerks } from '../settings/nearby-perks';
import { cleanOffers, walkInNote } from '../settings/new-client-offers';
import { WalkinsService } from '../walkins/walkins.service';
import { CustomersService } from './customers.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
const HOOD = { hood: { enabled: true, zips: ['77002'], welcome: 100, double: true }, fix: { enabled: true, days: 14, only: true } };
const NOW = new Date('2027-01-20T18:00:00Z');
const OFFERS = cleanOffers({ trade: 'NAIL', gain: { enabled: true, each: 1000, min: 5500, from: '2027-01-01' }, duo: { enabled: true, cents: 1500, min: 9000 }, off: { enabled: true, min: 5000 }, trio: { enabled: true, each: 1000, min: 4000 } });
/** Two salons that both know "Lan"; each reads its own rows only. */
function world(perks: Record<string, any> = { A: HOOD, B: HOOD }) {
  const people: any[] = [
    { id: 'a1', tenantId: 'A', email: 'lan@x.test', phone: null, loyaltyPoints: 0, neighborAt: null, importedVisits: 0 }, { id: 'a2', tenantId: 'A', email: 'lan@x.test', phone: null, loyaltyPoints: 0, neighborAt: null, importedVisits: 0 },
    { id: 'b1', tenantId: 'B', email: 'lan@x.test', phone: null, loyaltyPoints: 0, neighborAt: null, importedVisits: 0 },
  ];
  const tx: any[] = []; const walks: any[] = []; const audits: any[] = []; const set = new Map<string, any>();
  for (const t of ['A', 'B']) { set.set(`${t}:nearby_perks`, perks[t]); set.set(`${t}:loyalty_settings`, { enabled: true }); set.set(`${t}:new_client_offers`, OFFERS); set.set(`${t}:first_visit_discount`, { enabled: true, gift: 'Free removal of your old set', rules: [] }); }
  const menu = [{ id: 'set', tenantId: 'A', name: 'Gel X Full Set', priceCents: 7000, categoryId: null }, { id: 'pedi', tenantId: 'A', name: 'Spa Pedicure', priceCents: 4000, categoryId: null }, { id: 'setB', tenantId: 'B', name: 'Gel X Full Set', priceCents: 7000, categoryId: null }];
  const need = (w: any) => { if (!w?.tenantId) throw new Error('no tenant'); return w.tenantId; };
  const at = (w: any) => { need(w); return people.filter((p) => p.tenantId === w.tenantId && (!w.id || (w.id.in ? w.id.in.includes(p.id) : p.id === w.id)) && (!w.email || p.email === (w.email.equals ?? w.email)) && (!w.OR || w.OR.some((q: any) => q.id?.in?.includes(p.id))) && (w.neighborAt !== null || p.neighborAt === null)); };
  const db: any = {
    setting: { findUnique: async ({ where: { tenantId_key: k } }: any) => (set.has(`${k.tenantId}:${k.key}`) ? { value: set.get(`${k.tenantId}:${k.key}`) } : null) }, tenant: { findUnique: async () => ({ timezone: 'UTC' }) },
    customer: { findFirst: async ({ where }: any) => at(where)[0] ?? null, findMany: async ({ where }: any) => at(where), updateMany: async ({ where, data }: any) => { at(where).forEach((p) => Object.assign(p, data)); }, update: async ({ where, data }: any) => Object.assign(people.find((p) => p.id === where.id)!, data) },
    service: { findMany: async ({ where }: any) => menu.filter((m) => m.tenantId === need(where) && where.id.in.includes(m.id)) },
    appointment: { findMany: async ({ where }: any) => { need(where); return []; }, findFirst: async () => null, count: async () => 0 }, staffMember: { count: async () => 0 },
    walkIn: { count: async () => 0, findFirst: async ({ where }: any) => walks.find((w) => w.id === where.id && w.tenantId === need(where)) ?? null, findMany: async ({ where }: any) => walks.filter((w) => w.tenantId === need(where) && where.customerId.in.includes(w.customerId) && w.status === where.status && !(where.id?.notIn ?? []).includes(w.id)), updateMany: async ({ where, data }: any) => { walks.filter((w) => w.id === where.id && w.tenantId === need(where)).forEach((w) => Object.assign(w, data)); } },
    loyaltyTransaction: { findMany: async ({ where }: any) => tx.filter((t) => t.tenantId === need(where) && t.refId === where.refId && where.refType.in.includes(t.refType)), create: async ({ data }: any) => { tx.push(data); } },
  };
  const settings: any = { getLoyaltySettings: async () => ({ enabled: true, earnPointsPerDollar: 1, earnPointsPerVisit: 10 }), getNearbyPerks: async (t: string) => cleanPerks(perks[t]), getBookingRules: async () => ({ currency: 'USD' }) };
  const audit: any = { log: async (x: any) => { audits.push(x); } };
  const customers: any = Object.assign(Object.create(CustomersService.prototype), { prisma: db, audit, getById: async () => ({}) });
  const walkins: any = Object.assign(Object.create(WalkinsService.prototype), { prisma: db, settings });
  return { db, people, tx, walks, audits, set, customers, walkins, loyalty: new LoyaltyService(db, settings) };
}
const user = (tenantId: string): any => ({ userId: 'u', role: 'SALON_ADMIN', tenantId });

describe('rt754 the desk sees and sets "khách khu vực"', () => {
  it('on every profile of that person, at this salon only, and it is written down', async () => {
    const w = world(); expect(await w.customers.neighbor(user('A'), 'a1')).toEqual({ neighbor: { member: false, double: true, fixDays: 14 } });
    expect((await w.customers.setNeighbor(user('A'), 'a1', true)).neighbor.member).toBe(true); expect(w.people.map((p) => !!p.neighborAt)).toEqual([true, true, false]); expect(w.audits.at(-1)).toMatchObject({ tenantId: 'A', userId: 'u', action: 'customer.neighbor_added', resourceId: 'a1' });
    await w.customers.setNeighbor(user('A'), 'a2', false); expect(w.people.some((p) => p.neighborAt)).toBe(false);
  });
  it('never another salon\'s client; nothing to show where the salon does not run it', async () => {
    const w = world({ A: HOOD, B: {} }); expect(await w.customers.neighbor(user('A'), 'b1')).toEqual({ neighbor: null }); await expect(w.customers.setNeighbor(user('A'), 'b1', true)).rejects.toThrow(); expect(w.people[2].neighborAt).toBeNull();
    expect(await w.customers.neighbor(user('B'), 'b1')).toEqual({ neighbor: null }); await expect(w.customers.setNeighbor(user('B'), 'b1', true)).rejects.toThrow(/chưa bật/); await expect(w.customers.setNeighbor(user('A'), 'a1', 'yes')).rejects.toThrow(); expect(NotFoundException).toBeDefined();
  });
});

describe('rt754 double points however the salon counts them', () => {
  it('points per visit are doubled too, once', async () => {
    const w = world(); expect(await w.loyalty.creditVisit(w.db, 'A', 'a1', 'v1')).toBe(10); w.people[0].neighborAt = NOW; expect(await w.loyalty.creditVisit(w.db, 'A', 'a1', 'v2')).toBe(20); expect(await w.loyalty.creditVisit(w.db, 'A', 'a1', 'v2')).toBe(0);
  });
  it('a walk-in paid on another till earns once, and gives way to a sale rung up here', async () => {
    const w = world(); w.people[0].neighborAt = NOW; expect(await w.loyalty.creditElsewhere(w.db, 'A', 'a1', 't1', 6000)).toBe(20 + 120); expect(await w.loyalty.creditElsewhere(w.db, 'A', 'a1', 't1', 6000)).toBe(0); expect(await w.loyalty.creditElsewhere(w.db, 'A', null, 't2', 6000)).toBe(0);
    await w.loyalty.reverseForRef(w.db, 'A', 'walk_in', 't1'); expect(w.people[0].loyaltyPoints).toBe(20); expect(w.tx.every((t) => t.tenantId === 'A')).toBe(true);
  });
});

describe('rt754 a new client who walked in', () => {
  const ask = (w: ReturnType<typeof world>, x: object, t = 'A') => deskOffer(w.db, t, { customerId: 'a1', serviceIds: ['set'], net: 7000, ...x }, NOW);
  it('gets the gift, or the amount, that a booking would get', async () => {
    const w = world(); expect((await ask(w, {}))!.taken.take).toMatchObject({ key: 'off', gift: 'Free removal of your old set' }); expect(await ask(w, { serviceIds: ['set', 'pedi'], net: 11_000 })).toMatchObject({ extra: 1500, taken: { take: { key: 'duo' }, others: ['Free removal of your old set'] } });
  });
  it('one offer a visit: the percent already in the price counts toward it', async () => {
    const w = world(); expect((await ask(w, { serviceIds: ['set', 'pedi'], net: 10_000 }))!.extra).toBe(500); const more = (await ask(w, { serviceIds: ['set', 'pedi'], net: 9000 }))!; expect(more.extra).toBe(0); expect(more.taken.take).toBeNull();
    expect((await ask(w, { serviceIds: ['set', 'set'], net: 14_000 * 0.9 }))!.extra).toBe(0); // two of the same: the list price is counted twice
  });
  it('nothing for a client not on file, one who has been here, or another salon\'s; a ticket marked done before paying is not a past visit', async () => {
    const w = world(); expect(await ask(w, { customerId: null })).toBeNull(); expect(await ask(w, {}, 'B')).toBeNull(); expect(await ask(w, { serviceIds: ['setB'] })).toBeNull();
    w.walks.push({ id: 't1', tenantId: 'A', customerId: 'a1', status: 'DONE', createdAt: NOW }); expect(await ask(w, {})).toBeNull(); expect(await ask(w, { walkIns: ['t1'] })).not.toBeNull(); expect(await offerAtTill(w.db, 'A', 'a1', null, NOW, ['t1'])).toBeNull(); expect((await offerAtTill(w.db, 'A', 'a1', null, NOW))?.left).toBe(3);
    const off = world(); off.set.delete('A:new_client_offers'); off.set.delete('A:first_visit_discount'); expect(await ask(off, {})).toBeNull();
  });
  it('is written on the ticket once, for the technician, and never on a booked visit', async () => {
    const w = world(); const items = [{ serviceId: 'set', priceCents: 7000 }]; w.walks.push({ id: 't1', tenantId: 'A', customerId: 'a1', appointmentId: null, status: 'WAITING', note: 'Cửa sổ', items, partySize: 1, groupId: null }, { id: 't2', tenantId: 'A', customerId: 'a1', appointmentId: 'ap', status: 'WAITING', note: null, items, partySize: 1, groupId: null });
    await w.walkins.noteNewClient('A', 't1'); await w.walkins.noteNewClient('A', 't1'); expect(w.walks[0].note).toBe('Cửa sổ · 🎁 Ưu đãi: Free removal of your old set. Mỗi lần đến một ưu đãi'); await w.walkins.noteNewClient('A', 't2'); expect(w.walks[1].note).toBeNull(); await w.walkins.noteNewClient('B', 't1'); expect(w.walks[0].note.match(/Ưu đãi:/g)).toHaveLength(1);
    expect(walkInNote({ take: { key: 'duo', cents: 1500, gift: '' }, dropPct: true, others: [] }, (c) => `$${c / 100}`)).toMatch(/bớt \$15 .*quầy bấm áp dụng khi tính tiền/); expect(walkInNote({ take: { key: 'trio', cents: 1000, gift: '' }, dropPct: true, others: [] }, (c) => `$${c / 100}`)).toMatch(/mỗi người, quầy trừ ở mục Giảm giá/);
  });
});
