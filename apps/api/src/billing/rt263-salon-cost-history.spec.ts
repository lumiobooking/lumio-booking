/**
 * rt263 — the salon sees its own costs month by month, money and all, computed
 * exactly as its invoices are; another salon's numbers are never read.
 */
import { UserRole } from '@prisma/client';
import { BillingService } from './billing.service';

const RATES = { sms_overage_cents: '4', hotline_overage_cents_per_min: '25', usage_rates_from: '2026-12' };

function make(status = 'ACTIVE') {
  const reads: string[] = [];
  const row = () => ({ periodStart: '', aiCalls: 0, aiMinutes: 0, smsSent: 615, smsSegments: 1043, smsByKind: [], monthlyCents: 0, includedMinutes: 0, includedSms: 0, overageCentsPerMin: 0, overageCentsPerSms: 0, overageMinutes: 0, overageSms: 0, overageCents: 0, hardCap: false });
  const prisma = {
    tenant: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => { reads.push(where.id); return { market: 'US', billingExempt: false, subscriptionStatus: status, createdAt: new Date(Date.now() - 3 * 86_400_000), plan: { name: 'Starter', currency: 'USD', priceMonthlyCents: 2900, priceCents: null, maxSmsPerMonth: 100, trialDays: 14 } }; }) },
    platformConfig: { findMany: jest.fn(async ({ where }: { where: { key: { in: string[] } } }) => Object.entries(RATES).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value }))) },
    voiceLine: { findUnique: jest.fn(async () => null) },
    setting: { findFirst: jest.fn(async () => null), findUnique: jest.fn(async () => null) },
    notification: { count: jest.fn(async ({ where }: { where: { tenantId: string } }) => { reads.push(where.tenantId); return 41; }) },
    invoice: { findMany: jest.fn(async ({ where }: { where: { tenantId: string } }) => { reads.push(where.tenantId); return []; }) },
  };
  const platform = { get: jest.fn(async (k: string) => (RATES as Record<string, string>)[k]) };
  const voice = { usageForMonth: jest.fn(async (id: string) => { reads.push(id); return row(); }) };
  const s = new BillingService(prisma as never, { log: jest.fn() } as never, {} as never, { get: () => undefined } as never, {} as never, {} as never, platform as never, voice as never);
  (s as unknown as Record<string, unknown>).chatRepliesThisMonth = jest.fn(async () => 0);
  return { s, reads };
}

describe('rt263 cost history for the salon', () => {
  it('each month carries the plan fee, the SMS sum and the total — as the invoice bills it', async () => {
    const { s, reads } = make();
    const h = await s.usageHistory({ role: UserRole.SALON_ADMIN, tenantId: 'salon-a', userId: 'u' } as never, 2);
    const months = h!.months as { month: string; fees: { planCents: number; sms: { parts: number; over: number; cents: number }; usageCents: number; totalCents: number; note: string | null } }[];
    const priced = months.filter((m) => m.month >= '2026-12');
    const before = months.filter((m) => m.month < '2026-12');
    for (const m of priced) {
      expect(m.fees.sms).toMatchObject({ parts: 1043, over: 943, cents: 3772 });
      expect(m.fees.totalCents).toBe(2900 + 3772);
    }
    for (const m of before) {
      expect(m.fees.sms.cents).toBe(0);
      expect(m.fees.note).toBe('not_yet');
      expect(m.fees.totalCents).toBe(2900);
    }
    expect(new Set(reads)).toEqual(new Set(['salon-a']));
  });
  it('a salon on trial is shown as capped, never billed', async () => {
    const { s } = make('TRIALING');
    const h = await s.usageHistory({ role: UserRole.SALON_ADMIN, tenantId: 'salon-a', userId: 'u' } as never, 1);
    for (const m of h!.months as { fees: { usageCents: number; note: string } }[]) {
      expect(m.fees.usageCents).toBe(0);
      expect(m.fees.note).toBe('trial');
    }
  });
});
