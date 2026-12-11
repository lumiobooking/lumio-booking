/**
 * rt397 — over the plan with NO price in force, nothing goes out.
 *
 * Before: a salon past its plan's SMS in a month with no overage price (none
 * set yet, or before the month prices apply from) kept sending without limit
 * and without charge — Lumio paid Twilio for every part. Now it stops and
 * waits for Super Admin (who opens the salon) or a bigger plan. A price of 0
 * that Super Admin agreed with one salon is a decision and still goes out.
 * A failed read holds a salon on the numbers already known.
 */
import { blockedKinds, gateDecision, gateReasonText, type GateState } from './usage-gate';
import { UsageGateService } from './usage-gate.service';

function st(o: Partial<GateState> & { used?: number; unpriced?: boolean; centsPer?: number } = {}): GateState {
  const priced = (o.centsPer ?? 0) > 0;
  return {
    exempt: false, trial: false, open: false, unpaid: { count: 0, cents: 0 }, balanceCents: 0, pendingCents: 0,
    lines: {
      sms: { included: 100, used: o.used ?? 0, centsPer: o.centsPer ?? 0, billable: priced, unpriced: o.unpriced ?? !priced },
      minutes: { included: 150, used: 0, centsPer: 0, billable: false, unpriced: true },
      chat: { included: 0, used: 0, centsPer: 0, billable: false },
    },
    ...o,
  };
}

describe('rt397 the decision', () => {
  it('inside the plan goes out whether or not a price exists', () => {
    expect(gateDecision(st({ used: 99 }), 'sms', 1)).toMatchObject({ allow: true, overage: false });
  });
  it('past the plan with no price in force: stopped, and it says who can open it', () => {
    const d = gateDecision(st({ used: 100 }), 'sms', 1);
    expect(d).toMatchObject({ allow: false, overage: true, costCents: 0, reason: 'no_price' });
    expect(gateReasonText('sms', 'no_price')).toMatch(/Liên hệ Lumio/);
    expect(gateReasonText('sms', 'no_price')).toMatch(/nâng gói/);
    expect(blockedKinds(st({ used: 100 })).map((b) => `${b.kind}:${b.reason}`)).toEqual(['sms:no_price']);
  });
  it('a text that would cross the line is stopped whole — no part of it leaks over', () => {
    expect(gateDecision(st({ used: 99 }), 'sms', 3)).toMatchObject({ allow: false, reason: 'no_price' });
  });
  it('credit does not open it: there is no price to spend the credit at', () => {
    expect(gateDecision(st({ used: 100, balanceCents: 5000 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_price' });
  });
  it('Super Admin opening the salon lets it run', () => {
    expect(gateDecision(st({ used: 100, open: true }), 'sms', 1)).toMatchObject({ allow: true, overage: true, costCents: 0 });
  });
  it('a price of 0 agreed with this salon is a decision, not a gap: still goes out', () => {
    expect(gateDecision(st({ used: 500, unpriced: false }), 'sms', 1)).toMatchObject({ allow: true, overage: true, costCents: 0 });
  });
  it('with a price in force nothing changes: credit, or stopped for lack of it', () => {
    expect(gateDecision(st({ used: 100, centsPer: 4 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_credit' });
    expect(gateDecision(st({ used: 100, centsPer: 4, balanceCents: 100 }), 'sms', 1)).toMatchObject({ allow: true, costCents: 4 });
    expect(gateDecision(st({ used: 100, centsPer: 4, open: true }), 'sms', 1)).toMatchObject({ allow: true, costCents: 4 });
  });
  it('a kind whose plan line carries no allowance rule stays unlimited (chat, minutes)', () => {
    const unlimited = st({ used: 9999 }); unlimited.lines.sms.included = 0;
    expect(gateDecision(unlimited, 'sms', 1).allow).toBe(true); // no needsAllowance on this line
  });
  it('AI Hotline minutes follow the same rule', () => {
    const s = st(); s.lines.minutes.used = 150;
    expect(gateDecision(s, 'minutes', 1)).toMatchObject({ allow: false, reason: 'no_price' });
    s.lines.minutes.unpriced = false; // a free Hotline month Super Admin gave
    expect(gateDecision(s, 'minutes', 1).allow).toBe(true);
  });
});

/** Two salons, both 100 parts into a 100-part plan; prices not in force. */
function svc(opts: { source?: string; fail?: { on: boolean } } = {}) {
  const billing = {
    smsAndMinutesOverageForMonth: jest.fn(async () => {
      if (opts.fail?.on) throw new Error('db down');
      return {
        currency: 'USD',
        sms: { included: 100, used: 100, messages: 100, over: 0, centsPer: 0, overageCents: 0, source: opts.source ?? 'unset' },
        minutes: { included: 0, used: 0, over: 0, centsPer: 0, overageCents: 0, source: 'unset' }, hotlineMonthlyCents: 0,
      };
    }),
    chatOverageForMonth: jest.fn(async () => null),
    hotlineBillingFrom: jest.fn(async () => null),
    paymentMethod: jest.fn(async () => null),
  };
  const settings = new Map<string, unknown>();
  const prisma = {
    tenant: {
      findUnique: jest.fn(async () => ({ billingExempt: false, subscriptionStatus: 'ACTIVE', createdAt: new Date('2026-01-01'), plan: { trialDays: 14, currency: 'USD' } })),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id })),
    },
    setting: {
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => {
        const v = settings.get(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`);
        return v ? { value: v } : null;
      }),
      upsert: jest.fn(async ({ where, create }: { where: { tenantId_key: { tenantId: string; key: string } }; create: { value: unknown } }) => { settings.set(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`, create.value); return {}; }),
      deleteMany: jest.fn(async ({ where }: { where: { tenantId: string; key: string } }) => { settings.delete(`${where.tenantId}|${where.key}`); return {}; }),
    },
    invoice: { findMany: jest.fn(async () => []) },
  };
  const audit = { log: jest.fn(async () => undefined) };
  return { s: new UsageGateService(prisma as never, billing as never, audit as never), audit, settings };
}

describe('rt397 the gate service', () => {
  it('stops a salon at its plan when no price is in force, and writes it down', async () => {
    const { s, audit } = svc();
    const r = await s.check('a', 'sms', 1);
    expect(r.allow).toBe(false);
    expect(r.reason).toMatch(/Liên hệ Lumio/);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'a', action: 'usage.overage_blocked', metadata: expect.objectContaining({ kind: 'sms', reason: 'no_price' }) }));
  });

  it('Super Admin opens salon A: A runs, salon B stays stopped', async () => {
    const { s, audit } = svc();
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
    expect((await s.check('b', 'sms', 1)).allow).toBe(false);
    await s.setMode('admin-1', 'a', { mode: 'open', note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'a', userId: 'admin-1', action: 'usage.gate_mode' }));
    expect((await s.check('a', 'sms', 1)).allow).toBe(true);
    expect((await s.check('b', 'sms', 1)).allow).toBe(false);
    await s.setMode('admin-1', 'a', { mode: 'prepaid' });
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
  });

  it('Super Admin sees which salons have no price, before opening them', async () => {
    const { s } = svc();
    const v = await s.view('a');
    expect(v.lines.sms.unpriced).toBe(true);
    expect(v.blocked.map((b) => b.reason)).toEqual(['no_price']);
  });

  it('a price of 0 agreed with the salon is not stopped', async () => {
    const { s } = svc({ source: 'free' });
    expect((await s.check('a', 'sms', 1)).allow).toBe(true);
  });

  it('when the numbers cannot be read, a salon already stopped stays stopped', async () => {
    const fail = { on: false };
    const { s, audit } = svc({ fail });
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
    fail.on = true;
    s.invalidate('zzz'); // another salon's cache is not A's
    // force a re-read for A by ageing its cache
    (s as unknown as { cache: Map<string, { at: number }> }).cache.get('a')!.at = 0;
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'a', action: 'usage.gate_read_error' }));
  });

  it('a salon never read yet still throws to the hook, which lets the text go (a booking confirmation is not lost to a hiccup)', async () => {
    const fail = { on: true };
    const { s } = svc({ fail });
    await expect(s.check('new', 'sms', 1)).rejects.toThrow('db down');
  });
});
