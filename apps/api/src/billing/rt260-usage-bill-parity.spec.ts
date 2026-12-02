/**
 * rt260 — the bill the salon gets equals the number it was shown.
 * The Usage screen (usageSummary) and the month-end invoice
 * (smsAndMinutesOverageForMonth → buildOverageInvoice) are computed by two
 * functions; here both read the same month and must agree to the cent, for
 * SMS parts, AI Hotline minutes, the Premium bundle and an Australian salon.
 * Plus: an exempt salon is never billed, and a failed read bills nothing.
 */
import { UserRole } from '@prisma/client';
import { BillingService } from './billing.service';
import { InvoicesService } from '../invoices/invoices.service';

type Case = { market?: string; planName?: string; planSms: number; smsSent: number; segments: number; minutes?: number; line?: { enabled: boolean; monthlyCents: number; includedMinutes?: number } };

const DEC = '2026-12-01T00:00:00.000Z';
const RATES = { sms_overage_cents: '4', sms_overage_cents_au: '10', hotline_overage_cents_per_min: '25', chat_overage_cents_per_reply: '2', usage_rates_from: '2026-12' };

function billing(c: Case) {
  const voiceRow = {
    periodStart: DEC, aiCalls: 3, aiMinutes: c.minutes ?? 0, smsSent: c.smsSent, smsSegments: c.segments, smsByKind: [],
    monthlyCents: c.line?.monthlyCents ?? 0, includedMinutes: c.line?.includedMinutes ?? 0, includedSms: 0,
    overageCentsPerMin: 0, overageCentsPerSms: 0, overageMinutes: 0, overageSms: 0, overageCents: 0, hardCap: false,
  };
  const prisma = {
    tenant: { findUnique: jest.fn(async () => ({ market: c.market ?? 'US', billingExempt: false, plan: { name: c.planName ?? 'Starter', currency: 'USD', priceMonthlyCents: 2900, maxSmsPerMonth: c.planSms } })) },
    platformConfig: { findMany: jest.fn(async ({ where }: { where: { key: { in: string[] } } }) => Object.entries(RATES).filter(([k]) => where.key.in.includes(k)).map(([key, value]) => ({ key, value }))) },
    voiceLine: { findUnique: jest.fn(async () => (c.line ? { enabled: c.line.enabled, monthlyCents: c.line.monthlyCents } : null)) },
    setting: { findFirst: jest.fn(async () => null) },
    notification: { count: jest.fn(async () => 0) },
  };
  const platform = { get: jest.fn(async (k: string) => (RATES as Record<string, string>)[k]) };
  const voice = { usage: jest.fn(async () => voiceRow), usageForMonth: jest.fn(async () => voiceRow) };
  const s = new BillingService(prisma as never, { log: jest.fn() } as never, {} as never, { get: () => undefined } as never, {} as never, {} as never, platform as never, voice as never);
  const anyS = s as unknown as Record<string, unknown>;
  anyS.paymentMethod = jest.fn(async () => null);
  anyS.chatRepliesThisMonth = jest.fn(async () => 0);
  return s;
}

const salon = { role: UserRole.SALON_ADMIN, tenantId: 't1', userId: 'u' } as never;

async function both(c: Case) {
  const s = billing(c);
  const screen = await s.usageSummary(salon);
  const bill = await s.smsAndMinutesOverageForMonth('t1', new Date(DEC));
  return { screen: screen!, bill };
}

describe('rt260 the invoice equals the Usage screen', () => {
  const cases: [string, Case][] = [
    ['Starter, 615 texts = 1,043 parts', { planSms: 100, smsSent: 615, segments: 1043 }],
    ['Pro, within the allowance', { planName: 'Pro', planSms: 500, smsSent: 420, segments: 450 }],
    ['Australia, priced at the AU rate', { market: 'AU', planSms: 100, smsSent: 200, segments: 260 }],
    ['Pro + Hotline add-on, 180 of 150 minutes', { planName: 'Pro', planSms: 500, smsSent: 10, segments: 10, minutes: 180, line: { enabled: true, monthlyCents: 4900, includedMinutes: 150 } }],
    ['Premium, 320 of the 300 bundled minutes', { planName: 'Premium', planSms: 1500, smsSent: 10, segments: 10, minutes: 320, line: { enabled: true, monthlyCents: 0 } }],
  ];
  it.each(cases)('%s', async (_n, c) => {
    const { screen, bill } = await both(c);
    expect(bill.sms.used).toBe(screen.sms.used);
    expect(bill.sms.over).toBe(screen.sms.overage);
    expect(bill.sms.overageCents).toBe(screen.sms.overageCents);
    expect(bill.minutes.over).toBe(screen.hotline.overageMinutes);
    expect(bill.minutes.overageCents).toBe(screen.hotline.overageCents);
    expect(bill.hotlineMonthlyCents).toBe(screen.hotline.monthlyCents);
    expect(screen.totals.overageCents).toBe(bill.sms.overageCents + bill.minutes.overageCents);
  });
  it('the numbers themselves are right', async () => {
    expect((await both(cases[0][1])).bill.sms.overageCents).toBe(943 * 4);
    expect((await both(cases[2][1])).bill.sms.overageCents).toBe(160 * 10);
    const h = (await both(cases[3][1])).bill;
    expect(h.minutes.overageCents).toBe(30 * 25);
    expect(h.hotlineMonthlyCents).toBe(4900);
    expect((await both(cases[4][1])).bill.minutes.overageCents).toBe(20 * 25);
  });
});

describe('rt260 the month-end invoice', () => {
  function invoices(o: { exempt?: boolean; fail?: boolean }) {
    const created: unknown[] = [];
    const prisma = {
      invoice: { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []), create: jest.fn(async (a: unknown) => { created.push(a); return { id: 'inv1' }; }), count: jest.fn(async () => 0) },
      tenant: { findUnique: jest.fn(async () => ({ billingExempt: !!o.exempt, plan: { currency: 'USD', maxSmsPerMonth: 100 } })) },
    };
    const billingSvc = {
      smsAndMinutesOverageForMonth: jest.fn(async () => {
        if (o.fail) throw new Error('db down');
        return { currency: 'USD', sms: { included: 100, used: 1043, messages: 615, over: 943, centsPer: 4, overageCents: 3772, source: 'platform' }, minutes: { included: 0, used: 0, over: 0, centsPer: 25, overageCents: 0, source: 'platform' }, hotlineMonthlyCents: 0 };
      }),
      chatOverageForMonth: jest.fn(async () => null),
    };
    const voice = { usageForMonth: jest.fn(async () => ({ smsSent: 615, includedSms: 0, overageCentsPerSms: 0, overageMinutes: 0, overageCentsPerMin: 0, aiMinutes: 0, includedMinutes: 0 })) };
    const svc = new InvoicesService(prisma as never, voice as never, {} as never, {} as never, {} as never, billingSvc as never) as unknown as { buildOverageInvoice: (t: string, m: Date) => Promise<{ id: string } | null>; nextNumber: () => Promise<string> };
    svc.nextNumber = async () => 'LUM-0001';
    return { svc, created };
  }
  it('bills exactly the screen\'s sum, with a line the owner can check', async () => {
    const { svc, created } = invoices({});
    expect(await svc.buildOverageInvoice('t1', new Date(DEC))).toEqual({ id: 'inv1' });
    const data = (created[0] as { data: { totalCents: number; lineItems: { label: string; amountCents: number }[] } }).data;
    expect(data.totalCents).toBe(3772);
    expect(data.lineItems[0].label).toBe('SMS over plan — 943 × $0.04 (1043 parts in 615 texts / 100 included)');
  });
  it('an exempt salon is never billed', async () => {
    const { svc, created } = invoices({ exempt: true });
    expect(await svc.buildOverageInvoice('t1', new Date(DEC))).toBeNull();
    expect(created).toHaveLength(0);
  });
  it('a failed read bills nothing (retried the next day) instead of a different number', async () => {
    const { svc, created } = invoices({ fail: true });
    await expect(svc.buildOverageInvoice('t1', new Date(DEC))).rejects.toThrow('db down');
    expect(created).toHaveLength(0);
  });
});
