import { dealsFor, type DealsInput } from './deals';
import { CustomerAccountService } from './customer-account.service';
import { signSession } from './customer-account';
import { signingSecret } from '../common/secret.util';

/* eslint-disable @typescript-eslint/no-explicit-any */
const TODAY = '2027-01-06';
const base: DealsInput = { today: TODAY, made: 3, visits: null, weekday: null, group: null, promo: null, birthday: null };
const rules = [{ visit: 2, percent: 15 }, { visit: 5, percent: 15 }, { visit: 10, percent: 25 }];

describe('rt725 what a client sees in "Ưu đãi"', () => {
  it('the way to the next reward', () => {
    expect(dealsFor({ ...base, visits: { enabled: true, rules } }).visits).toMatchObject({ made: 3, next: { visit: 5, percent: 15, left: 1 } });
    expect(dealsFor({ ...base, made: 4, visits: { enabled: true, rules } }).visits!.next!.left).toBe(0);
    expect(dealsFor({ ...base, made: 12, visits: { enabled: true, rules } }).visits!.next).toBeNull();
  });
  it('nothing that is off, over, or not theirs', () => {
    expect(dealsFor({ ...base, visits: { enabled: false, rules }, group: { enabled: true, endDate: '2026-12-31', tiers: [{ minSize: 2, percent: 10 }] } })).toEqual({ visits: null, now: [] });
    const gift = { enabled: true, gift: 'Free removal', percent: 10, rules: [] };
    expect(dealsFor({ ...base, visits: gift }).now).toEqual([]);
    expect(dealsFor({ ...base, made: 0, visits: gift })).toEqual({ visits: null, now: [{ kind: 'first', gift: 'Free removal' }] });
  });
  it('what runs today, one line each', () => {
    const d = dealsFor({ ...base, promo: { kind: 'gift', gift: 'Free chrome finish', percent: 0, categoryName: 'Gel', endDate: '2027-01-14' }, weekday: { enabled: true, appliesTo: 'online', rules: [{ day: 3, categoryId: null, percent: 10 }, { day: 1, categoryId: null, percent: 10 }, { day: 2, categoryId: 'c', percent: 30 }] }, group: { enabled: true, tiers: [{ minSize: 3, percent: 15 }, { minSize: 2, percent: 10 }] }, birthday: 'free nail art on 2 nails' });
    expect(d.now).toEqual([{ kind: 'event', gift: 'Free chrome finish', what: 'Gel', until: '2027-01-14' }, { kind: 'weekday', percent: 10, days: [1, 3], online: true }, { kind: 'group', tiers: [{ minSize: 2, percent: 10 }, { minSize: 3, percent: 15 }] }, { kind: 'birthday', gift: 'free nail art on 2 nails' }]);
  });
});

describe('rt725 one salon, one client', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  const asked: any[] = [];
  const prisma: any = {
    setting: { findMany: async ({ where }: any) => { asked.push(where); return where.tenantId === 'A' ? [{ key: 'first_visit_discount', value: { enabled: true, rules } }] : [{ key: 'first_visit_discount', value: { enabled: true, rules: [{ visit: 2, percent: 90 }] } }]; }, findUnique: async () => null },
    customer: { findFirst: async ({ where }: any) => { asked.push(where); return where.tenantId === 'A' && where.id === 'c1' ? { importedVisits: 2 } : null; } },
    appointment: { count: async ({ where }: any) => { asked.push(where); return 2; } },
  };
  const svc: any = new CustomerAccountService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  it('counts the visits before Lumio, and reads that salon and that client only', async () => {
    const d = await svc.dealsOf('A', 'America/Chicago', 'c1', new Date(`${TODAY}T18:00:00Z`));
    expect(d.visits).toMatchObject({ made: 4, next: { visit: 5, percent: 15, left: 0 } });
    expect(asked.every((w) => w.tenantId === 'A')).toBe(true); expect(asked.filter((w) => 'customerId' in w || 'id' in w).every((w) => (w.customerId ?? w.id) === 'c1')).toBe(true);
  });
  it('a session of salon A opens nothing at salon B', async () => {
    const s: any = new CustomerAccountService({ ...prisma, tenant: { findFirst: async () => ({ id: 'B', name: 'B', slug: 'b', timezone: 'UTC', status: 'ACTIVE', billingExempt: true, accessUntil: null }) } } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await expect(s.me('b', signSession(signingSecret(), 'A', 'c1'))).rejects.toThrow(/hết/);
  });
});
