/**
 * rt258 — the owner's requests of 01/12/2026:
 *  - deleting is the owner's alone (staff DELETE refused, a few work-in-progress edits excepted);
 *  - "Xem tin nhắn" can be given to any staff member, technicians included;
 *  - Super Admin can set ONE salon's staff limit over its plan's;
 *  - a client's whole visit history, this salon only;
 *  - a returning client's forms start from last time's answers, this salon / this client only.
 */
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { UserRole, StaffRole } from '@prisma/client';
import { RolesGuard, staffMayDelete } from '../auth/guards/roles.guard';
import { STAFF_GRANTABLE, ROLE_PRESETS, capabilitiesFor, cleanStaffCaps } from '../auth/capabilities';
import { canOpenInbox } from '../messenger/chat-turns.service';
import { StaffService } from './staff.service';
import { TenantsService } from '../tenants/tenants.service';
import { CustomersService } from '../customers/customers.service';
import { ClientFormsService } from '../client-forms/client-forms.service';

function ctx(user: unknown, method: string, path: string) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, method, route: { path } }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as never;
}
const guard = new RolesGuard({ getAllAndOverride: () => [UserRole.SALON_ADMIN, UserRole.STAFF] } as never);

describe('rt258 only the owner deletes', () => {
  it('a staff login (even a manager) cannot DELETE a booking, a client or a ticket', () => {
    for (const p of ['/api/bookings/:id', '/api/customers/:id', '/api/walkins/:id', '/api/pos/orders/:id', '/api/waitlist/:id']) {
      expect(() => guard.canActivate(ctx({ role: UserRole.STAFF, staffRole: 'MANAGER' }, 'DELETE', p))).toThrow(ForbiddenException);
    }
  });
  it('the owner can; staff can still take a line off an open ticket and cancel their own time-off', () => {
    expect(guard.canActivate(ctx({ role: UserRole.SALON_ADMIN }, 'DELETE', '/api/bookings/:id'))).toBe(true);
    expect(guard.canActivate(ctx({ role: UserRole.STAFF }, 'DELETE', '/api/walkins/:id/services/:lineId'))).toBe(true);
    expect(staffMayDelete('/api/time-off/me/:id')).toBe(true);
    expect(staffMayDelete('/api/time-off/:id')).toBe(false);
  });
  it('reads and writes other than DELETE are untouched', () => {
    expect(guard.canActivate(ctx({ role: UserRole.STAFF }, 'GET', '/api/bookings/:id'))).toBe(true);
    expect(guard.canActivate(ctx({ role: UserRole.STAFF }, 'PATCH', '/api/bookings/:id'))).toBe(true);
  });
  it('the delete permissions can no longer be handed to staff', () => {
    expect(STAFF_GRANTABLE).not.toContain('bookings.delete');
    expect(STAFF_GRANTABLE).not.toContain('customers.delete');
    expect(ROLE_PRESETS.MANAGER).not.toContain('customers.delete');
    expect(cleanStaffCaps(['bookings.delete', 'calendar'])).toEqual(['calendar']);
  });
});

describe('rt258 "Xem tin nhắn" per person', () => {
  it('is grantable, and a technician given it opens the Inbox', () => {
    expect(STAFF_GRANTABLE).toContain('inbox');
    expect(capabilitiesFor(UserRole.STAFF, StaffRole.TECHNICIAN, ['inbox'])).toEqual(['inbox']);
    expect(canOpenInbox('STAFF', 'TECHNICIAN', ['inbox'])).toBe(true);
    expect(canOpenInbox('STAFF', 'TECHNICIAN', [])).toBe(false);
    expect(canOpenInbox('STAFF', 'TECHNICIAN', null)).toBe(false);
  });
});

describe('rt258 a staff limit for one salon', () => {
  function staff(o: { planMax: number | null; custom?: number; active: number }) {
    const prisma = {
      tenant: { findUnique: jest.fn(async () => ({ billingExempt: false, featureOverrides: o.custom === undefined ? {} : { maxStaff: o.custom }, plan: { name: 'Starter', maxStaff: o.planMax } })) },
      staffMember: { count: jest.fn(async () => o.active) },
    };
    return new StaffService(prisma as never, { log: jest.fn() } as never, {} as never) as unknown as { assertStaffRoom: (t: string) => Promise<void> };
  }
  it('the salon\'s own number wins over the plan\'s', async () => {
    await expect(staff({ planMax: 5, custom: 8, active: 6 }).assertStaffRoom('t1')).resolves.toBeUndefined();
    await expect(staff({ planMax: 5, custom: 8, active: 8 }).assertStaffRoom('t1')).rejects.toThrow(/Tiệm cho tối đa 8 nhân viên/);
    await expect(staff({ planMax: 5, custom: 0, active: 40 }).assertStaffRoom('t1')).resolves.toBeUndefined();
    await expect(staff({ planMax: 5, active: 5 }).assertStaffRoom('t1')).rejects.toThrow(/tối đa 5/);
  });

  function tenants(stored: Record<string, unknown>) {
    const writes: unknown[] = [];
    const prisma = {
      tenant: {
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) => (where.id === 't1' ? { id: 't1', featureOverrides: stored } : null)),
        update: jest.fn(async (a: unknown) => { writes.push(a); return {}; }),
      },
    };
    return { s: new TenantsService(prisma as never, { log: jest.fn() } as never), writes };
  }
  const admin = { role: UserRole.SUPER_ADMIN, userId: 'sa' } as never;
  it('Super Admin sets it, clears it, and the POS switch is kept', async () => {
    const a = tenants({ posEnabled: true });
    expect((await a.s.setFeatureOverrides('t1', { maxStaff: 12 }, admin)).featureOverrides).toEqual({ posEnabled: true, maxStaff: 12 });
    const b = tenants({ posEnabled: true, maxStaff: 12 });
    expect((await b.s.setFeatureOverrides('t1', { maxStaff: null }, admin)).featureOverrides).toEqual({ posEnabled: true });
    await expect(tenants({}).s.setFeatureOverrides('t1', { maxStaff: -1 }, admin)).rejects.toThrow(BadRequestException);
    await expect(tenants({}).s.setFeatureOverrides('t1', { maxStaff: 2.5 }, admin)).rejects.toThrow(BadRequestException);
    await expect(tenants({}).s.setFeatureOverrides('other', { maxStaff: 3 }, admin)).rejects.toThrow(NotFoundException);
  });
});

describe('rt258 a client\'s visit history — this salon only', () => {
  function svc() {
    const seen: string[] = [];
    const prisma = {
      customer: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => { seen.push(where.tenantId); return where.tenantId === 'salon-a' && where.id === 'c1' ? { id: 'c1', importedVisits: 4, lastVisitAt: null } : null; }) },
      appointment: { findMany: jest.fn(async ({ where }: { where: { tenantId: string } }) => { seen.push(where.tenantId); return [
        { id: 'a1', startTime: new Date('2026-11-01T15:00:00Z'), status: 'COMPLETED', addons: [], service: { id: 's1', name: 'Gel manicure' }, assignedStaff: { firstName: 'Linh', lastName: null } },
        { id: 'a2', startTime: new Date('2026-10-01T15:00:00Z'), status: 'NO_SHOW', addons: [], service: { id: 's2', name: 'Pedicure' }, assignedStaff: null },
        { id: 'a3', startTime: new Date('2099-01-01T15:00:00Z'), status: 'CONFIRMED', addons: [], service: { id: 's1', name: 'Gel manicure' }, assignedStaff: null },
      ]; }) },
      walkIn: { findMany: jest.fn(async ({ where }: { where: { tenantId: string } }) => { seen.push(where.tenantId); return [
        { id: 'w1', doneAt: new Date('2026-11-20T15:00:00Z'), createdAt: new Date('2026-11-20T14:00:00Z'), items: [{ serviceId: 's3', name: 'Acrylic full set' }], service: null, assignedStaff: { firstName: 'Mai', lastName: 'T' } },
      ]; }) },
    };
    return { s: new CustomersService(prisma as never, { log: jest.fn() } as never, {} as never), seen };
  }
  it('counts visits, no-shows and upcoming, newest first, with what was done and by whom', async () => {
    const { s, seen } = svc();
    const r = await s.visits({ role: UserRole.SALON_ADMIN, tenantId: 'salon-a', userId: 'u' } as never, 'c1');
    expect(r).toMatchObject({ visits: 2, noShows: 1, upcoming: 1, pastSystem: { visits: 4 } });
    expect(r.rows.map((x) => x.services[0])).toEqual(['Gel manicure', 'Acrylic full set', 'Gel manicure', 'Pedicure']);
    expect(r.rows[1]).toMatchObject({ kind: 'walkin', staff: 'Mai T' });
    expect(new Set(seen)).toEqual(new Set(['salon-a']));
  });
  it('another salon\'s client reads as not found', async () => {
    const { s } = svc();
    await expect(s.visits({ role: UserRole.SALON_ADMIN, tenantId: 'salon-b', userId: 'u' } as never, 'c1')).rejects.toThrow(NotFoundException);
  });
});

describe('rt258 a returning client\'s forms start from last time', () => {
  function forms(rows: { kind: string; answers: unknown; createdAt: Date }[]) {
    const asked: unknown[] = [];
    const prisma = {
      walkIn: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => (where.tenantId === 't1' && where.id === 'w1' ? { customerId: 'c1' } : null)) },
      appointment: { findFirst: jest.fn(async () => null) },
      clientFormEntry: { findMany: jest.fn(async (a: unknown) => { asked.push(a); return rows; }) },
    };
    return { s: new ClientFormsService(prisma as never, { log: jest.fn() } as never), asked };
  }
  it('the latest answers per form, read for this salon and this client only', async () => {
    const { s, asked } = forms([
      { kind: 'intake', answers: { pressure: 'firm' }, createdAt: new Date('2026-11-20') },
      { kind: 'intake', answers: { pressure: 'light' }, createdAt: new Date('2026-10-01') },
    ]);
    const r = await s.previousAnswers('t1', { id: 'l2', customerId: null, walkInId: 'w1', appointmentId: null }, ['intake']);
    expect(r.intake.answers).toEqual({ pressure: 'firm' });
    expect(asked[0]).toMatchObject({ where: { tenantId: 't1', customerId: 'c1', signerRole: 'client' } });
  });
  it('a link with no known client gets nothing (never a guess by phone)', async () => {
    const { s, asked } = forms([{ kind: 'intake', answers: { pressure: 'firm' }, createdAt: new Date() }]);
    expect(await s.previousAnswers('t1', { id: 'l3', customerId: null, walkInId: 'other', appointmentId: null }, ['intake'])).toEqual({});
    expect(asked).toHaveLength(0);
  });
});
