/**
 * rt264 — usage beyond the plan runs only on paid credit.
 * Inside the plan everything goes out; past it, SMS / AI Hotline minutes /
 * chatbot replies stop until the salon pays (top-up by card / PayPal, or a
 * wire Super Admin confirms) and while a usage invoice is unpaid. Credit pays
 * the month-end usage lines first. One salon's credit never opens another.
 */
import { UserRole } from '@prisma/client';
import { blockedKinds, creditBalance, gateDecision, remainingCents, type GateState } from './usage-gate';
import { registerUsageGate, usageAllowed } from './usage-gate-hook';
import { UsageGateService } from './usage-gate.service';
import { InvoicesService } from '../invoices/invoices.service';
import { onBillingEvent } from './billing-events';

function st(o: Partial<GateState> & { smsUsed?: number; smsInc?: number } = {}): GateState {
  return {
    exempt: false, trial: false, open: false, unpaid: { count: 0, cents: 0 }, balanceCents: 0, pendingCents: 0,
    lines: {
      sms: { included: o.smsInc ?? 100, used: o.smsUsed ?? 0, centsPer: 4, billable: true },
      minutes: { included: 150, used: 0, centsPer: 25, billable: true },
      chat: { included: 0, used: 0, centsPer: 2, billable: true },
    },
    ...o,
  };
}

describe('rt264 the decision', () => {
  it('inside the plan always goes out, even with no credit and an unpaid bill', () => {
    expect(gateDecision(st({ smsUsed: 98, unpaid: { count: 1, cents: 500 } }), 'sms', 2)).toMatchObject({ allow: true, overage: false });
  });
  it('past the plan with no credit: stopped', () => {
    expect(gateDecision(st({ smsUsed: 100 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_credit', costCents: 4 });
    expect(gateDecision(st({ smsUsed: 99 }), 'sms', 3)).toMatchObject({ allow: false, costCents: 8 }); // 2 of 3 parts are over
  });
  it('past the plan with paid credit: goes out while the credit lasts', () => {
    expect(gateDecision(st({ smsUsed: 500, balanceCents: 1000, pendingCents: 996 }), 'sms', 1)).toMatchObject({ allow: true, costCents: 4 });
    expect(gateDecision(st({ smsUsed: 500, balanceCents: 1000, pendingCents: 997 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_credit' });
  });
  it('an unpaid usage invoice stops overage even when credit is left', () => {
    expect(gateDecision(st({ smsUsed: 500, balanceCents: 5000, unpaid: { count: 1, cents: 1200 } }), 'sms', 1)).toMatchObject({ allow: false, reason: 'unpaid' });
  });
  it('opened by Super Admin, or not charged (Hotline free month) → goes out', () => {
    // rt399: a free salon is no longer let through on its own — see rt399-one-rule.spec.ts
    expect(gateDecision(st({ smsUsed: 900, exempt: true }), 'sms').allow).toBe(false);
    expect(gateDecision(st({ smsUsed: 900, exempt: true, open: true }), 'sms').allow).toBe(true);
    expect(gateDecision(st({ smsUsed: 900, open: true }), 'sms').allow).toBe(true);
    const free = st(); free.lines.minutes = { included: 150, used: 400, centsPer: 25, billable: false };
    expect(gateDecision(free, 'minutes').allow).toBe(true);
  });
  it('no allowance set = no limit (the invoice never bills it either)', () => {
    expect(gateDecision(st({ smsInc: 0, smsUsed: 10_000 }), 'sms').allow).toBe(true);
    expect(gateDecision(st(), 'chat').allow).toBe(true);
  });
  it('trial and a chat hard cap stop at the allowance', () => {
    expect(gateDecision(st({ smsUsed: 100, trial: true, balanceCents: 9999 }), 'sms')).toMatchObject({ allow: false, reason: 'trial' });
    const cap = st(); cap.lines.chat = { included: 1000, used: 1000, centsPer: 2, billable: false, hardCap: true };
    expect(gateDecision(cap, 'chat')).toMatchObject({ allow: false, reason: 'cap' });
  });
  it('what is paused, per kind', () => {
    const s = st({ smsUsed: 100 }); s.lines.minutes.used = 10;
    expect(blockedKinds(s)).toEqual([{ kind: 'sms', reason: 'no_credit' }]);
    expect(remainingCents({ balanceCents: 100, pendingCents: 300 })).toBe(0);
  });
});

describe('rt264 credit ledger', () => {
  it('paid top-ups minus what usage invoices took; a void invoice gives it back; unpaid top-ups count nothing', () => {
    const rows = [
      { type: 'TOPUP', status: 'PAID', totalCents: 2500, lineItems: [] },
      { type: 'TOPUP', status: 'OPEN', totalCents: 5000, lineItems: [] },
      { type: 'OVERAGE', status: 'PAID', totalCents: 0, lineItems: [{ label: 'x', amountCents: 1200 }, { label: 'credit', amountCents: -1200, credit: true }] },
      { type: 'OVERAGE', status: 'VOID', totalCents: 0, lineItems: [{ label: 'credit', amountCents: -800, credit: true }] },
    ];
    expect(creditBalance(rows)).toBe(1300);
  });
});

describe('rt264 the hook', () => {
  afterEach(() => registerUsageGate(null));
  it('goes out when no gate is registered, or when the gate fails (a confirmation is never lost to a hiccup)', async () => {
    expect(await usageAllowed('t1', 'sms')).toEqual({ allow: true });
    registerUsageGate(async () => { throw new Error('db down'); });
    expect(await usageAllowed('t1', 'sms')).toEqual({ allow: true });
    registerUsageGate(async () => ({ allow: false, reason: 'x' }));
    expect(await usageAllowed('t1', 'sms')).toEqual({ allow: false, reason: 'x' });
  });
});

/** A gate service over two salons: A paid $10 of credit, B paid nothing; both are 100 parts in. */
function gateSvc(over: Record<string, { parts: number; topup?: number; unpaid?: boolean }>) {
  const MONTH = new Date();
  const billing = {
    smsAndMinutesOverageForMonth: jest.fn(async (id: string, ms: Date) => {
      const thisMonth = new Date(Date.UTC(MONTH.getUTCFullYear(), MONTH.getUTCMonth(), 1)).getTime();
      const o = ms.getTime() === thisMonth ? over[id] : { parts: 0 };
      return { currency: 'USD', sms: { included: 100, used: o.parts, messages: o.parts, over: Math.max(0, o.parts - 100), centsPer: 4, overageCents: Math.max(0, o.parts - 100) * 4, source: 'platform' }, minutes: { included: 0, used: 0, over: 0, centsPer: 25, overageCents: 0, source: 'platform' }, hotlineMonthlyCents: 0 };
    }),
    chatOverageForMonth: jest.fn(async () => ({ used: 0, included: 0, over: 0, centsPer: 0, overageCents: 0, currency: 'USD', tierId: null, active: false, hardCap: false })),
    hotlineBillingFrom: jest.fn(async () => null),
    paymentMethod: jest.fn(async () => null),
  };
  const reads: string[] = [];
  const prisma = {
    tenant: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => { reads.push(where.id); return { billingExempt: false, subscriptionStatus: 'ACTIVE', createdAt: new Date('2026-01-01'), plan: { trialDays: 14, currency: 'USD' } }; }), findFirst: jest.fn(async () => ({ id: 'x' })) },
    setting: { findUnique: jest.fn(async () => null), upsert: jest.fn(async () => ({})), deleteMany: jest.fn(async () => ({})) },
    invoice: {
      findMany: jest.fn(async ({ where }: { where: { tenantId: string } }) => {
        reads.push(where.tenantId);
        const o = over[where.tenantId];
        const rows: { type: string; status: string; totalCents: number; lineItems: unknown; periodStart: Date }[] = [];
        if (o.topup) rows.push({ type: 'TOPUP', status: 'PAID', totalCents: o.topup, lineItems: [], periodStart: MONTH });
        if (o.unpaid) rows.push({ type: 'OVERAGE', status: 'OPEN', totalCents: 900, lineItems: [], periodStart: new Date('2026-01-01') });
        return rows;
      }),
    },
  };
  const audit = { log: jest.fn(async () => undefined) };
  return { s: new UsageGateService(prisma as never, billing as never, audit as never), reads, audit };
}

describe('rt264 the gate service', () => {
  it('salon A runs on its own credit; salon B (no credit) is stopped — and only each salon\'s rows are read', async () => {
    const { s, reads } = gateSvc({ a: { parts: 100, topup: 1000 }, b: { parts: 100 } });
    expect((await s.check('a', 'sms', 1)).allow).toBe(true);
    const b = await s.check('b', 'sms', 1);
    expect(b.allow).toBe(false);
    expect(b.reason).toMatch(/Nạp tiền|prepaid/);
    expect(new Set(reads)).toEqual(new Set(['a', 'b']));
  });
  it('a burst cannot outrun the credit: counted locally between reads', async () => {
    const { s } = gateSvc({ a: { parts: 100, topup: 1000 } }); // $10 = 250 parts at 4¢
    let sent = 0;
    for (let i = 0; i < 400; i++) if ((await s.check('a', 'sms', 1)).allow) sent++;
    expect(sent).toBe(250);
  });
  it('an unpaid usage invoice pauses overage; paying it opens at once', async () => {
    const over = { a: { parts: 200, topup: 5000, unpaid: true } };
    const { s, audit } = gateSvc(over);
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'a', action: 'usage.overage_blocked' }));
    over.a.unpaid = false;
    s.invalidate('a');
    expect((await s.check('a', 'sms', 1)).allow).toBe(true);
  });
  it('the salon view never shows another salon', async () => {
    const { s } = gateSvc({ a: { parts: 150, topup: 1000 }, b: { parts: 300 } });
    const v = await s.mine({ role: UserRole.SALON_ADMIN, tenantId: 'a', userId: 'u' } as never);
    expect(v.balanceCents).toBe(1000);
    expect(v.pendingCents).toBe(200);
    expect(v.blocked).toEqual([]);
  });
});

describe('rt264 invoices', () => {
  function inv(o: { credit?: number; chargeOk?: boolean }) {
    const created: { data: Record<string, unknown> }[] = [];
    const updated: unknown[] = [];
    const prisma = {
      invoice: {
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(async ({ where }: { where: { tenantId: string; type?: unknown; status?: string } }) => {
          if (where.status === 'OPEN') return [];
          return o.credit ? [{ type: 'TOPUP', status: 'PAID', totalCents: o.credit, lineItems: [] }] : [];
        }),
        create: jest.fn(async (a: { data: Record<string, unknown> }) => { created.push(a); return { id: 'inv1', number: 'INV-1', token: 'tok' }; }),
        findUnique: jest.fn(async () => ({ id: 'inv1', tenantId: 't1', number: 'INV-1', status: 'OPEN', totalCents: 2500, currency: 'USD', type: 'TOPUP' })),
        update: jest.fn(async (a: unknown) => { updated.push(a); return {}; }),
        updateMany: jest.fn(async () => ({ count: 0 })),
        count: jest.fn(async () => 0),
      },
      tenant: { findUnique: jest.fn(async () => ({ billingExempt: false, plan: { currency: 'USD', maxSmsPerMonth: 100 } })), findFirst: jest.fn(async () => ({ id: 't1' })) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    const billing = {
      smsAndMinutesOverageForMonth: jest.fn(async () => ({ currency: 'USD', sms: { included: 100, used: 600, messages: 600, over: 500, centsPer: 4, overageCents: 2000, source: 'platform' }, minutes: { included: 0, used: 0, over: 0, centsPer: 25, overageCents: 0, source: 'platform' }, hotlineMonthlyCents: 4900 })),
      chatOverageForMonth: jest.fn(async () => null),
      chargeOnFile: jest.fn(async (tenantId: string) => (o.chargeOk ? { provider: 'paypal', ref: `cap-${tenantId}` } : { provider: null, reason: 'no_method' })),
    };
    const voice = { usageForMonth: jest.fn(async () => ({ smsSent: 600, includedSms: 0, overageCentsPerSms: 0, overageMinutes: 0, overageCentsPerMin: 0, aiMinutes: 0, includedMinutes: 0 })) };
    const svc = new InvoicesService(prisma as never, voice as never, {} as never, {} as never, {} as never, billing as never);
    const anyS = svc as unknown as { nextNumber: () => Promise<string>; sendInvoiceEmail: () => Promise<boolean> };
    anyS.nextNumber = async () => 'INV-1';
    anyS.sendInvoiceEmail = async () => true;
    return { svc, created, updated, billing, prisma };
  }
  it('month end: credit pays the usage lines, not the Hotline add-on', async () => {
    const { svc, created } = inv({ credit: 1500 });
    await svc.buildOverageInvoice('t1', new Date('2026-12-01T00:00:00Z'));
    const d = created[0].data as { totalCents: number; subtotalCents: number; lineItems: { amountCents: number; credit?: boolean }[]; status?: string };
    expect(d.subtotalCents).toBe(6900);
    expect(d.lineItems.find((l) => l.credit)!.amountCents).toBe(-1500);
    expect(d.totalCents).toBe(5400);
    expect(d.status).toBeUndefined();
  });
  it('credit covering the usage lines caps at them; the add-on is still due', async () => {
    const { svc, created } = inv({ credit: 9000 });
    await svc.buildOverageInvoice('t1', new Date('2026-12-01T00:00:00Z'));
    const d = created[0].data as { totalCents: number; lineItems: { amountCents: number; credit?: boolean }[] };
    expect(d.lineItems.find((l) => l.credit)!.amountCents).toBe(-2000);
    expect(d.totalCents).toBe(4900);
  });
  it('top-up charged to the salon\'s own card / PayPal → paid, and the gate is told', async () => {
    const { svc, billing, created } = inv({ chargeOk: true });
    const paid: string[] = [];
    const off = onBillingEvent('usage_paid', (t) => paid.push(t));
    const r = await svc.topUp('t1', 2500, 'u1');
    off();
    expect(r.status).toBe('paid');
    expect(billing.chargeOnFile).toHaveBeenCalledWith('t1', expect.objectContaining({ amountCents: 2500 }));
    expect(created[0].data).toMatchObject({ tenantId: 't1', type: 'TOPUP', totalCents: 2500 });
    expect(paid).toEqual(['t1']);
  });
  it('no payment method → the top-up waits OPEN with its pay page; amounts outside the range are refused', async () => {
    const { svc } = inv({ chargeOk: false });
    const r = await svc.topUp('t1', 5000, 'u1');
    expect(r.status).toBe('open');
    expect(r.payUrl).toMatch(/\/invoice\/tok$/);
    await expect(svc.topUp('t1', 50, 'u1')).rejects.toThrow();
  });
  it('Super Admin confirms a wire: credit recorded as paid, audited, gate opened', async () => {
    const { svc, created, prisma } = inv({});
    const paid: string[] = [];
    const off = onBillingEvent('usage_paid', (t) => paid.push(t));
    await svc.adminCredit('admin', { tenantId: 't1', amountCents: 10000, method: 'wire', ref: 'W-1' });
    off();
    expect(created[0].data).toMatchObject({ type: 'TOPUP', status: 'PAID', provider: 'manual:wire', totalCents: 10000 });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: 't1', action: 'usage.credit_received' }) }));
    expect(paid).toEqual(['t1']);
  });
});
