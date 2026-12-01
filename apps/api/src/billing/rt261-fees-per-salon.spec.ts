/**
 * rt261 — a salon's AI Hotline can be free until a stated month (the six
 * salons that used it free through December), and Super Admin sees every
 * salon's fees line by line. Screen and invoice still agree; each report row
 * is computed from its own salon's data only.
 */
import { UserRole } from '@prisma/client';
import { BillingService } from './billing.service';

const RATES = { sms_overage_cents: '4', hotline_overage_cents_per_min: '25', chat_overage_cents_per_reply: '2', usage_rates_from: '2026-12' };

function svc(o: { freeFrom?: string | null; minutes: number; periodStart: string; tenants?: { id: string; name: string; parts: number }[] }) {
  const reads: string[] = [];
  const tenants = o.tenants ?? [{ id: 't1', name: 'Saigon Spa', parts: 10 }];
  const byId = (id: string) => tenants.find((t) => t.id === id)!;
  const row = (id: string) => ({
    periodStart: o.periodStart, aiCalls: 5, aiMinutes: o.minutes, smsSent: byId(id).parts, smsSegments: byId(id).parts, smsByKind: [],
    monthlyCents: 4900, includedMinutes: 150, includedSms: 0, overageCentsPerMin: 0, overageCentsPerSms: 0, overageMinutes: 0, overageSms: 0, overageCents: 0, hardCap: false,
  });
  const prisma = {
    tenant: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => { reads.push(where.id); return { market: 'US', billingExempt: false, plan: { name: 'Pro', currency: 'USD', priceMonthlyCents: 6900, maxSmsPerMonth: 500 } }; }),
      findMany: jest.fn(async () => tenants.map((t) => ({ id: t.id, name: t.name, slug: t.id, market: 'US', billingExempt: false, subscriptionStatus: 'ACTIVE', plan: { name: 'Pro', priceMonthlyCents: 6900, priceCents: null, currency: 'USD' } }))),
    },
    platformConfig: { findMany: jest.fn(async ({ where }: { where: { key: { in: string[] } } }) => Object.entries(RATES).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value }))) },
    voiceLine: { findUnique: jest.fn(async () => ({ enabled: true, monthlyCents: 4900 })) },
    setting: {
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => (where.tenantId_key.key === 'hotline_billing_from' && o.freeFrom ? { value: { from: o.freeFrom } } : null)),
    },
    notification: { count: jest.fn(async () => 0) },
    invoice: { findFirst: jest.fn(async () => null) },
    subscription: { findFirst: jest.fn(async () => null) },
  };
  const platform = { get: jest.fn(async (k: string) => (RATES as Record<string, string>)[k]) };
  const voice = { usage: jest.fn(async () => row('t1')), usageForMonth: jest.fn(async (id: string) => { reads.push(id); return row(id); }) };
  const card = { current: jest.fn(async () => null) };
  const s = new BillingService(prisma as never, { log: jest.fn() } as never, card as never, { get: () => undefined } as never, {} as never, {} as never, platform as never, voice as never);
  const anyS = s as unknown as Record<string, unknown>;
  anyS.paymentMethod = jest.fn(async () => null);
  anyS.chatRepliesThisMonth = jest.fn(async () => 0);
  return { s, reads };
}
const salon = { role: UserRole.SALON_ADMIN, tenantId: 't1', userId: 'u' } as never;

describe('rt261 AI Hotline free until a month', () => {
  it('December (free until 2027-01): no add-on, no minutes charged — screen and invoice agree', async () => {
    const { s } = svc({ freeFrom: '2027-01', minutes: 200, periodStart: '2026-12-01T00:00:00.000Z' });
    const bill = await s.smsAndMinutesOverageForMonth('t1', new Date('2026-12-01T00:00:00Z'));
    expect(bill.hotlineMonthlyCents).toBe(0);
    expect(bill.minutes.overageCents).toBe(0);
    const screen = (await s.usageSummary(salon))!;
    expect(screen.hotline.monthlyCents).toBe(0);
    expect(screen.hotline.overageCents).toBe(0);
    expect(screen.hotline.freeUntil).toBe('2027-01');
    expect(screen.hotline.wouldBeCents).toBe(50 * 25);
  });
  it('January: $49 + 50 minutes over × $0.25 — screen and invoice agree', async () => {
    const { s } = svc({ freeFrom: '2027-01', minutes: 200, periodStart: '2027-01-01T00:00:00.000Z' });
    const bill = await s.smsAndMinutesOverageForMonth('t1', new Date('2027-01-01T00:00:00Z'));
    expect(bill.hotlineMonthlyCents).toBe(4900);
    expect(bill.minutes.overageCents).toBe(1250);
    const screen = (await s.usageSummary(salon))!;
    expect(screen.hotline.monthlyCents).toBe(4900);
    expect(screen.hotline.overageCents).toBe(1250);
    expect(screen.hotline.freeUntil).toBeNull();
  });
});

describe('rt261 fees per salon (Super Admin)', () => {
  it('one row per salon, each from its own data, totals add up', async () => {
    const { s, reads } = svc({ minutes: 0, periodStart: '2027-01-01T00:00:00.000Z', tenants: [{ id: 'a', name: 'A', parts: 600 }, { id: 'b', name: 'B', parts: 100 }] });
    const r = await s.usageFeesReport('2027-01');
    const a = r.rows.find((x) => x.tenantId === 'a')!;
    const b = r.rows.find((x) => x.tenantId === 'b')!;
    expect(a.sms).toMatchObject({ parts: 600, included: 500, over: 100, cents: 400 });
    expect(b.sms).toMatchObject({ parts: 100, over: 0, cents: 0 });
    expect(a.usageCents).toBe(400 + 4900);
    expect(r.totals.usageCents).toBe((a.usageCents as number) + (b.usageCents as number));
    expect(reads.filter((x) => x !== 'a' && x !== 'b')).toHaveLength(0);
  });
});
