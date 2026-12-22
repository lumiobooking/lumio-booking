/**
 * rt580 — "nhiều khách yêu cầu nhập bắt buộc số phone có khách thì yêu cầu không bắt buộc": each salon chooses.
 * (Setup borrowed from walk-in-only.spec.)
 *
 * "Nails removal, nail cut, polish change — we don't book an appointment for
 * that. First come, first served." A service flagged walkInOnly is off the
 * booking page and refused by every channel that creates appointments; the
 * walk-in board still takes it. One salon's flag never reaches another's menu.
 */
import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { BookingsService, walkInOnlyMessage } from './bookings.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const SERVICES: Row[] = [
  { id: 'gel', tenantId: 't1', name: 'Gel Manicure', durationMinutes: 45, priceCents: 3500, currency: 'USD', isActive: true, walkInOnly: false, categoryId: 'mani', addons: [] },
  { id: 'polish', tenantId: 't1', name: 'Polish Change', durationMinutes: 15, priceCents: 1500, currency: 'USD', isActive: true, walkInOnly: true, categoryId: 'mani', addons: [] },
  { id: 'other', tenantId: 't2', name: 'Polish Change', durationMinutes: 15, priceCents: 1200, currency: 'USD', isActive: true, walkInOnly: false, categoryId: null, addons: [] },
];
const ADDONS: Row[] = [
  { id: 'design', tenantId: 't1', serviceId: null, categoryId: 'mani', name: 'Design', durationMinutes: 20, priceCents: 1000, currency: 'USD', isActive: true, askAtBooking: true },
];
const matches = (r: Row, where: Row): boolean => Object.entries(where).every(([k, v]) => {
  if (k === 'OR') return (v as Row[]).some((w) => matches(r, w));
  if (v && typeof v === 'object' && 'in' in v) return (v.in as unknown[]).includes(r[k]);
  return (r[k] ?? null) === v;
});

function make(rules: Row = {}) {
  const created: Row[] = [];
  const tx = {
    $executeRaw: jest.fn(async () => 1),
    customer: { upsert: jest.fn(async () => ({ id: 'c1' })), create: jest.fn(async () => ({ id: 'c1' })), findFirst: jest.fn(async () => null), findUnique: jest.fn(async () => null), update: jest.fn(async () => ({ id: 'c1' })) },
    appointment: { findFirst: jest.fn(async () => null), create: jest.fn(async ({ data }: Row) => { created.push(data); return { id: 'ap1', ...data }; }) },
    tenant: { findUnique: jest.fn(async () => ({ businessType: 'SALON' })) },
  };
  const prisma = {
    service: {
      findFirst: jest.fn(async ({ where }: Row) => SERVICES.find((s) => matches(s, where)) ?? null),
      findMany: jest.fn(async ({ where }: Row) => SERVICES.filter((s) => matches(s, where))),
    },
    serviceAddon: { findMany: jest.fn(async ({ where }: Row) => ADDONS.filter((a) => matches(a, where))) },
    staffMember: { findFirst: jest.fn(async () => ({ id: 's1' })) },
    appointment: { findFirst: jest.fn(async () => null), count: jest.fn(async () => 0), updateMany: jest.fn(async () => ({ count: 1 })) },
    menuItem: { findMany: jest.fn(async () => []) },
    tenant: { findUnique: jest.fn(async () => ({ timezone: 'America/Los_Angeles' })) },
    $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  const settings = {
    getBookingRules: jest.fn(async () => ({ businessHours: Array(7).fill({ closed: false, openMinutes: 0, closeMinutes: 1439 }), daysOff: [], assignmentMode: 'none', ...rules })),
    getNotificationSettings: jest.fn(async () => ({ emailCustomerOnBooking: false, emailAdminOnBooking: false, smsCustomerOnBooking: false, smsAdminOnBooking: false, smtp: {}, twilio: {} })),
  };
  const noop = { log: jest.fn(async () => undefined), send: jest.fn(async () => undefined), resolveReferrerId: jest.fn(async () => null), notifyNewBooking: jest.fn(async () => undefined), softDelete: jest.fn(async () => undefined), settleOnComplete: jest.fn(async () => undefined), rankEligibleStaff: jest.fn(async () => ({ orderedStaffIds: [], ranked: [] })) };
  const svc = new BookingsService(prisma as never, noop as never, noop as never, noop as never, settings as never, noop as never, noop as never, noop as never, noop as never);
  return { svc, prisma, created };
}
const owner = (t: string) => ({ userId: 'u', email: 'o@x.test', role: UserRole.SALON_ADMIN, tenantId: t }) as AuthenticatedUser;
void owner;
const base = { serviceId: 'gel', startTime: '2099-06-20T19:00:00.000Z', customerFirstName: 'Anna' };

describe('rt580 phone required or not, per salon', () => {
  it('online: a phone is required by default', async () => {
    const { svc } = make();
    await expect(svc.createForTenant('t1', { ...base, customerEmail: 'a@x.test' } as never, null, 'web')).rejects.toThrow(/phone number is required/);
  });
  it('online: a salon that turned it off takes an email instead, but not nothing', async () => {
    const { svc } = make({ requirePhoneOnline: false });
    await expect(svc.createForTenant('t1', { ...base } as never, null, 'web')).rejects.toThrow(/phone number or an email/);
    await expect(svc.createForTenant('t1', { ...base, customerEmail: 'a@x.test' } as never, null, 'web')).resolves.toBeTruthy();
  });
  it('desk: a name is enough by default; a salon that requires a phone gets one', async () => {
    const { svc } = make();
    await expect(svc.createForTenant('t1', { ...base } as never, 'u1', 'desk')).resolves.toBeTruthy();
    const strict = make({ requirePhoneDesk: true });
    await expect(strict.svc.createForTenant('t1', { ...base } as never, 'u1', 'desk')).rejects.toThrow(/phone number for new bookings/);
    await expect(strict.svc.createForTenant('t1', { ...base, customerPhone: '+12105550101' } as never, 'u1', 'desk')).resolves.toBeTruthy();
  });
});
