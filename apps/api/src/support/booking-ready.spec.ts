import { bookingReady, READY_RANK } from './booking-ready';

describe('rt358 bookingReady', () => {
  it('no service online = nobody can book; that is named first', () => {
    expect(bookingReady({ services: 0, zeroMinutes: 0, staff: 0 }, false)).toMatchObject({ state: 'no_services', fix: expect.stringMatching(/không đặt được/) });
  });
  it('0-minute services before missing staff', () => {
    expect(bookingReady({ services: 5, zeroMinutes: 2, staff: 0 }, false)).toMatchObject({ state: 'zero_minutes', fix: expect.stringMatching(/^2 dịch vụ/) });
  });
  it('no technician on file', () => {
    expect(bookingReady({ services: 5, zeroMinutes: 0, staff: 0 }, false).state).toBe('no_staff');
  });
  it('ready, and a restaurant is not judged by the salon rule', () => {
    expect(bookingReady({ services: 5, zeroMinutes: 0, staff: 3 }, false)).toEqual({ services: 5, zeroMinutes: 0, staff: 3, state: 'ready', fix: '' });
    expect(bookingReady({ services: 0, zeroMinutes: 0, staff: 0 }, true).state).toBe('restaurant');
  });
  it('ranks worst first', () => {
    expect(READY_RANK.no_services).toBeLessThan(READY_RANK.zero_minutes);
    expect(READY_RANK.no_staff).toBeLessThan(READY_RANK.ready);
  });
});

describe('rt358 the agency list carries the chip, read per listed salon only', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { SupportService } = require('./support.service');
  type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const seen: Row[] = [];
  const grouped = (rows: Record<string, number>, kind: string) => async ({ where }: Row) => {
    seen.push({ kind, where });
    return Object.entries(rows).filter(([id]) => (where.tenantId.in as string[]).includes(id)).map(([tenantId, n]) => ({ tenantId, _count: { _all: n } }));
  };
  const prisma: Row = {
    tenant: { findMany: async () => [
      { id: 'a', name: 'A', slug: 'a', status: 'ACTIVE', createdAt: new Date('2025-01-01'), supportTeam: null, market: 'US', businessType: 'SALON' },
      { id: 'b', name: 'B', slug: 'b', status: 'ACTIVE', createdAt: new Date('2025-01-01'), supportTeam: null, market: 'US', businessType: 'SALON' },
      { id: 'r', name: 'R', slug: 'r', status: 'ACTIVE', createdAt: new Date('2025-01-01'), supportTeam: null, market: 'US', businessType: 'RESTAURANT' },
    ] },
    setting: { findMany: async () => [] },
    scheduledPost: { groupBy: async () => [] },
    messengerPage: { findMany: async () => [] },
    service: { groupBy: async (args: Row) => (args.where.durationMinutes ? grouped({ a: 0, b: 1, z: 9 }, 'zero')(args) : grouped({ a: 12, b: 4, z: 9 }, 'svc')(args)) },
    staffMember: { groupBy: grouped({ a: 3, z: 9 }, 'staff') },
    appointment: { groupBy: async () => [], findMany: async () => [] },
    marketingSpend: { groupBy: async () => [], findMany: async () => [] },
  };
  it('a is ready, b has a 0-minute service, the restaurant is not judged; businessType never leaves the server', async () => {
    const rows = await new SupportService(prisma, {}, {}, {}).listTenants() as Row[];
    const by = (id: string) => rows.find((r) => r.id === id);
    expect(by('a').bookingReady).toMatchObject({ state: 'ready', services: 12, staff: 3 });
    expect(by('b').bookingReady).toMatchObject({ state: 'zero_minutes', zeroMinutes: 1 });
    expect(by('r').bookingReady.state).toBe('restaurant');
    expect(rows.every((r) => !('businessType' in r))).toBe(true);
    expect(seen.length).toBe(3);
    for (const q of seen) expect(q.where.tenantId.in).toEqual(['a', 'b', 'r']);
    expect(seen.find((q) => q.kind === 'svc').where).toMatchObject({ isActive: true, walkInOnly: false });
    expect(seen.find((q) => q.kind === 'staff').where).toMatchObject({ isActive: true, takesAppointments: true });
  });
});
