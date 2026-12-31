/** rt750 — bookings nobody can call: found, a party once, this salon's only. */
import { contactOf, unreachable } from './no-contact';

jest.mock('../notifications/notifications.service', () => ({ NotificationsService: class {} }));
import { BookingsService } from './bookings.service';

const at = (h: number) => new Date(Date.UTC(2027, 0, 2, h)); const c = (firstName: string, phone: string | null = null, email: string | null = null) => ({ firstName, lastName: null, phone, email });
describe('rt750 who can be reached', () => {
  const lead = { id: '1', groupId: 'g', startTime: at(1), customer: c('Cody') }; const guest = { id: '2', groupId: 'g', startTime: at(1), customer: c('Guest 2') };
  it('a guest is reached through whoever booked', () => { expect(contactOf(guest, [{ ...lead, customer: c('Cody', '403 555 0142') }, guest])).toBe('party'); expect(contactOf(lead, [lead, guest])).toBe('none'); expect(contactOf({ ...lead, customer: c('A', null, 'a@b.co') }, [])).toBe('self'); });
  it('a party is one line, under its own name and not "Guest 2"', () => { expect(unreachable([guest, lead, { id: '3', startTime: at(2), customer: c('Ann', '4035550142') }, { id: '4', startTime: at(0), customer: c('Bo') }]).map((r) => r.name)).toEqual(['Bo', 'Cody']); });
});
describe('rt750 one salon cannot ask about another\'s booking', () => {
  const db = { appointment: { findFirst: jest.fn(async (q: any) => (q.where.tenantId === 'A' && q.where.id === '1' ? { id: '1', groupId: null, startTime: at(1), createdAt: at(0), customer: c('Cody') } : null)), findMany: jest.fn(async (_q: any) => []) }, auditLog: { findFirst: jest.fn(async (_q: any) => ({ user: { firstName: 'Lami', lastName: null, tenantId: 'A' } })) } };
  const s = new BookingsService(db as any, ...(Array(8).fill({}) as [any, any, any, any, any, any, any, any])); const as = (tenantId: string) => ({ userId: 'u', role: 'SALON_ADMIN', tenantId }) as any;
  it('its own: who made it and when', async () => { expect(await s.made(as('A'), '1')).toEqual({ at: at(0).toISOString(), by: 'Lami', contact: 'none', remind: true }); expect(db.auditLog.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: 'A', action: 'booking.created', resourceId: '1' }); });
  it('another salon\'s: not found; the list asks for its own only', async () => { await expect(s.made(as('B'), '1')).rejects.toThrow(/not found/i); await s.noContact(as('B')); expect(db.appointment.findMany.mock.calls.pop()![0].where.tenantId).toBe('B'); });
  it('rt752: a salon that turned the reminder off is not told; another salon still is', async () => {
    const rules = { getBookingRules: jest.fn(async (t: string) => ({ askPhoneDesk: t !== 'A' })) }; const none = {} as any; const s2 = new BookingsService(db as any, none, none, none, rules as any, none, none, none, none);
    db.appointment.findMany.mockClear(); expect(await s2.noContact(as('A'))).toEqual([]); expect(db.appointment.findMany).not.toHaveBeenCalled(); expect((await s2.made(as('A'), '1')).remind).toBe(false); await s2.noContact(as('B')); expect(db.appointment.findMany).toHaveBeenCalledTimes(1);
  });
});
