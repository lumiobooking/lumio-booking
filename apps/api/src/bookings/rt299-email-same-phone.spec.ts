import { BookingsService } from './bookings.service';

/**
 * rt299 — a booking with a NEW email from a client whose phone is on file
 * made a second profile (upsert by email), and the forms signed on the first
 * profile no longer counted. The phone's profile now takes the booking.
 */
describe('rt299 a new email does not make a second client', () => {
  function make(existing: Record<string, unknown>[]) {
    const rows = existing.map((r) => ({ ...r }));
    const tx: any = {
      customer: {
        findUnique: jest.fn(async (a: any) => rows.find((r) => r.tenantId === a.where.tenantId_email?.tenantId && r.email === a.where.tenantId_email?.email) ?? rows.find((r) => r.id === a.where.id) ?? null),
        findFirst: jest.fn(async (a: any) => rows.find((r) => r.tenantId === a.where.tenantId && (a.where.OR ?? []).some((o: any) => o.phone === r.phone)) ?? null),
        update: jest.fn(async (a: any) => { const r = rows.find((x) => x.id === a.where.id)!; Object.assign(r, a.data); return r; }),
        upsert: jest.fn(async (a: any) => { const r = { id: 'new', tenantId: a.create.tenantId, ...a.create }; rows.push(r); return r; }),
        create: jest.fn(async (a: any) => { const r = { id: 'new', ...a.data }; rows.push(r); return r; }),
      },
    };
    const prisma: any = { tenant: { findUnique: jest.fn(async () => ({ timezone: 'America/Edmonton' })) }, setting: { findFirst: jest.fn(async () => null) } };
    const svc = new BookingsService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never, { resolveReferrerId: jest.fn(async () => null) } as never, {} as never, {} as never);
    return { svc, tx, rows };
  }
  const dto = { customerFirstName: 'Todd', customerLastName: 'T', customerPhone: '+14038353008', customerEmail: 'tpollon@shaw.ca' } as never;

  it('the phone\'s profile gets the email and keeps its name; no new client', async () => {
    const { svc, tx, rows } = make([{ id: 'c1', tenantId: 't1', firstName: 'Todd', lastName: 'Pollon', phone: '+14038353008', email: null }]);
    const c = await (svc as any).upsertCustomer(tx, 't1', dto, false, true);
    expect(c.id).toBe('c1');
    expect(tx.customer.upsert).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: 'tpollon@shaw.ca', firstName: 'Todd', lastName: 'Pollon' });
  });

  it('a profile that already has another email keeps it, and still takes the booking', async () => {
    const { svc, tx, rows } = make([{ id: 'c1', tenantId: 't1', firstName: 'Todd', lastName: 'Pollon', phone: '+14038353008', email: 'todd@work.com' }]);
    const c = await (svc as any).upsertCustomer(tx, 't1', dto, false, true);
    expect(c.id).toBe('c1');
    expect(rows[0].email).toBe('todd@work.com');
  });

  it('another salon\'s client with that phone is never used', async () => {
    const { svc, tx, rows } = make([{ id: 'cx', tenantId: 't2', firstName: 'Todd', lastName: 'Pollon', phone: '+14038353008', email: null }]);
    const c = await (svc as any).upsertCustomer(tx, 't1', dto, false, true);
    expect(c.id).toBe('new');
    expect(rows.find((r) => r.id === 'cx')!.email).toBeNull();
  });
});
