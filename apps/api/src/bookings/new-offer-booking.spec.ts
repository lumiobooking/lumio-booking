import { BookingsService } from './bookings.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** rt729: what a booking is really priced at, one salon at a time. 18:00 UTC is noon in Chicago. */
const NOW = new Date('2027-01-20T18:00:00Z'); const SOON = '2027-01-20T19:00:00.000Z'; const LATER = '2027-01-22T19:00:00.000Z';
const OFFERS = { gain: { enabled: true, each: 1000, times: 3, days: 120, min: 5500, from: '2027-01-01' }, trio: { enabled: true, each: 1000, min: 5500 }, soon: { enabled: true, cents: 1000, hours: 2, min: 5500 }, duo: { enabled: true, cents: 1500, min: 9500 }, off: { enabled: true, min: 7000 }, art: { enabled: true, gift: 'Free art on 2 nails', min: 5000 }, tryNail: { enabled: true, serviceId: 'try', perDay: 1 }, redo: { enabled: true, days: 3 } };
const svcRow = (id: string, tenantId: string, name: string, priceCents: number) => ({ id, tenantId, name, priceCents, durationMinutes: 60, currency: 'USD', isActive: true, categoryId: null });
const MENU = ['A', 'B'].flatMap((t) => [svcRow('set', t, 'Gel X Full Set', 7500), svcRow('pedi', t, 'Spa Pedicure', 4500), svcRow('polish', t, 'Polish Change', 2000)]).concat([svcRow('try', 'A', 'Try one nail free', 0)]);
function make(over: any = {}) {
  const settings: Record<string, any> = { 'A:new_client_offers': OFFERS, 'A:first_visit_discount': { enabled: true, gift: 'Free removal of your old set', rules: [], oneGift: true }, 'A:booking_rules': { currency: 'USD' }, ...over };
  const people: any[] = []; const appts: any[] = [];
  const like = (v: any, w: any): boolean => (w === undefined ? true : w?.in ? w.in.includes(v) : w?.notIn ? !w.notIn.includes(v) : w && typeof w === 'object' && 'not' in w ? (w.not === null ? v != null : v !== w.not) : w && typeof w === 'object' ? true : v === w);
  const find = (w: any) => { if (!w.tenantId) throw new Error('no tenant'); return appts.filter((x) => x.tenantId === w.tenantId && ['id', 'customerId', 'status', 'serviceId', 'newOffer'].every((k) => like(x[k], w[k])) && (!w.startTime?.gte || (x.startTime >= w.startTime.gte && x.startTime < w.startTime.lt)) && !(w.NOT && x.serviceId === w.NOT.serviceId && x.priceCents === 0) && (!w.customer?.OR || w.customer.OR.some((p: any) => people.find((c) => c.id === x.customerId)?.phone === p.phone))); };
  const who = (w: any) => people.filter((p) => p.tenantId === w.tenantId && (!w.OR || w.OR.some((q: any) => q.phone && q.phone === p.phone)));
  const customer = { findFirst: async ({ where }: any) => who(where)[0] ?? null, findMany: async ({ where }: any) => who(where), findUnique: async () => null, create: async ({ data }: any) => { people.push({ id: `c${people.length}`, importedVisits: 0, ...data }); return people.at(-1); }, update: async ({ where }: any) => people.find((p) => p.id === where.id), upsert: async ({ create }: any) => create };
  const tx: any = { $executeRaw: async () => 1, customer, appointment: { findFirst: async () => null, create: async ({ data }: any) => { const row = { id: `ap${appts.length}`, ...data }; appts.push(row); return row; } }, tenant: { findUnique: async () => ({ businessType: 'SALON' }) } };
  const prisma: any = {
    service: { findFirst: async ({ where }: any) => MENU.find((s) => s.id === where.id && s.tenantId === where.tenantId) ?? null, findMany: async ({ where }: any) => MENU.filter((s) => s.tenantId === where.tenantId && where.id.in.includes(s.id)) }, serviceAddon: { findMany: async () => [] }, serviceCategory: { findMany: async () => [] },
    setting: { findUnique: async ({ where: { tenantId_key: k } }: any) => (settings[`${k.tenantId}:${k.key}`] ? { value: settings[`${k.tenantId}:${k.key}`] } : null), findFirst: async () => null }, customer, staffMember: { count: async () => 2, findFirst: async () => ({ id: 's1' }) }, menuItem: { findMany: async () => [] },
    walkIn: { findMany: async () => [], count: async () => 0 }, appointment: { findFirst: async () => null, findMany: async ({ where }: any) => find(where), count: async ({ where }: any) => (where.createdAt ? 0 : find(where).length), updateMany: async () => ({ count: 1 }) }, tenant: { findUnique: async () => ({ timezone: 'America/Chicago' }) }, $transaction: async (cb: any) => cb(tx),
  };
  const set: any = { getBookingRules: async () => ({ currency: 'USD', businessHours: Array(7).fill({ closed: false, openMinutes: 0, closeMinutes: 1439 }), daysOff: [], assignmentMode: 'none' }), getNotificationSettings: async () => ({ smtp: {}, twilio: {} }) };
  const noop: any = { log: async () => undefined, send: async () => undefined, resolveReferrerId: async () => null, notifyNewBooking: async () => undefined };
  const svc = new BookingsService(prisma, noop, noop, noop, set, noop, noop, noop, noop);
  const book = async (t: string, phone: string, startTime: string, x: any = {}, opts: any = {}) => { await svc.createForTenant(t, { serviceId: 'set', startTime, customerFirstName: 'Anna', customerPhone: phone || undefined, ...x } as never, null, 'hosted', null as never, opts); return appts.at(-1); };
  return { svc, book, appts, people, settings };
}
describe('rt729 what the booking charges', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] as any })); afterEach(() => jest.useRealTimers());
  const P = '+17135550101';
  it('a new client coming within two hours: $10 off, once', async () => {
    const w = make(); const a = await w.book('A', P, SOON); expect([a.priceCents, a.newOffer]).toEqual([6500, 'soon:1000']); expect(a.notes).toContain('bớt $10 (đến trong hai giờ)'); expect(a.notes).toContain('sửa lại miễn phí trong 3 ngày'); expect(a.notes).not.toContain('Quà khách mới');
    a.status = 'CONFIRMED'; const again = await w.book('A', P, SOON); expect([again.priceCents, again.newOffer]).toEqual([7500, undefined]);
  });
  it('her own choice: the gift, at the full price, even on a sale day', async () => {
    const w = make({ 'A:weekday_discounts': { enabled: true, rules: [{ day: 3, categoryId: null, percent: 10 }] } });
    expect((await w.book('A', P, SOON, { offerPick: 'off' }))).toMatchObject({ priceCents: 7500, newOffer: 'off:0' }); expect((await w.book('A', '+17135550102', SOON, { offerPick: 'pct' }))).toMatchObject({ priceCents: 6750 }); expect((await w.book('A', '+17135550103', SOON))).toMatchObject({ priceCents: 6500 });
  });
  it('a small bill gets nothing off; hands and feet get theirs', async () => { const w = make(); expect(await w.book('A', P, SOON, { serviceId: 'polish' })).toMatchObject({ priceCents: 2000 }); const d = await w.book('A', '+17135550102', LATER, { serviceIds: ['set', 'pedi'] }); expect([d.priceCents, d.newOffer]).toEqual([10500, 'duo:1500']); expect(d.addons[0].priceCents).toBe(4500); });
  it('three together today: $10 off each, the friends too; tomorrow not', async () => {
    const w = make(); const g = { groupId: 'g1', partySize: 3 }; const a = await w.book('A', P, SOON, g); const f = await w.book('A', '', SOON, g, { groupGuest: true }); expect([a.priceCents, f.priceCents, f.newOffer]).toEqual([6500, 6500, 'trio:1000']);
    expect((await w.book('A', '', LATER, { ...g, groupId: 'g2' }, { groupGuest: true })).priceCents).toBe(7500); expect((await w.book('A', '+17135550109', LATER, { partySize: 3 })).newOffer).not.toBe('trio:1000');
  });
  it('the next three visits take $10 off by themselves', async () => {
    const w = make(); w.people.push({ id: 'old', tenantId: 'A', phone: P, importedVisits: 0 }); w.appts.push({ id: 'v1', tenantId: 'A', customerId: 'old', status: 'COMPLETED', startTime: new Date('2027-01-05T18:00:00Z'), endTime: new Date('2027-01-05T19:00:00Z'), priceCents: 7500, serviceId: 'set' });
    expect(await w.book('A', P, LATER)).toMatchObject({ priceCents: 6500, newOffer: 'gain:1000' });
  });
  it('the free nail: a new client, once, today, while there is one left', async () => {
    const w = make(); await expect(w.book('A', P, LATER, { serviceId: 'try' })).rejects.toThrow(/today only/); const a = await w.book('A', P, SOON, { serviceId: 'try' }); expect([a.priceCents, a.newOffer]).toEqual([0, 'try:0']);
    await expect(w.book('A', P, SOON, { serviceId: 'try' })).rejects.toThrow(/once per person/); await expect(w.book('A', '+17135550102', SOON, { serviceId: 'try' })).rejects.toThrow(/all taken/);
    a.status = 'COMPLETED'; expect(await w.book('A', P, SOON)).toMatchObject({ priceCents: 6500 }); // she liked it: still a first visit
  });
  it('another salon without the card is priced as before, whatever this one runs', async () => {
    const w = make(); await w.book('A', P, SOON); const b = await w.book('B', P, SOON, { offerPick: 'soon' }); expect([b.tenantId, b.priceCents, b.newOffer, b.notes]).toEqual(['B', 7500, undefined, null]);
    const bare = make({ 'A:new_client_offers': undefined }); const a = await bare.book('A', P, SOON); expect([a.priceCents, a.notes]).toEqual([7500, '🎁 Quà khách mới: Free removal of your old set']);
  });
});
