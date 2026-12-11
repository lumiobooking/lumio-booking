/**
 * rt399 — ONE RULE FOR EVERY SALON.
 *
 * The owner's decision (11/12/2026): no salon is let past its plan on its
 * own. A free salon and a salon whose plan states no SMS number used to send
 * without limit; now both stop like everyone else and Super Admin opens them,
 * one salon at a time, with the agreement written down (rt398).
 */
import { blockedKinds, gateDecision, gateReasonText, type GateState } from './usage-gate';
import { UsageGateService } from './usage-gate.service';

function st(o: Partial<GateState> & { inc?: number; used?: number } = {}): GateState {
  return {
    exempt: false, trial: false, open: false, unpaid: { count: 0, cents: 0 }, balanceCents: 0, pendingCents: 0,
    lines: {
      sms: { included: o.inc ?? 100, used: o.used ?? 0, centsPer: 4, billable: true, needsAllowance: true },
      minutes: { included: 0, used: 0, centsPer: 25, billable: true },
      chat: { included: 0, used: 0, centsPer: 2, billable: true },
    },
    ...o,
  };
}

describe('rt399 the decision', () => {
  it('a free salon inside its plan sends as before', () => {
    expect(gateDecision(st({ exempt: true, used: 50 }), 'sms', 1)).toMatchObject({ allow: true, overage: false });
  });
  it('a free salon past its plan is stopped, and credit cannot open it — only Super Admin', () => {
    expect(gateDecision(st({ exempt: true, used: 100 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_price', costCents: 0 });
    expect(gateDecision(st({ exempt: true, used: 100, balanceCents: 9999 }), 'sms', 1).allow).toBe(false);
    expect(gateDecision(st({ exempt: true, used: 100, open: true }), 'sms', 1)).toMatchObject({ allow: true, costCents: 0 });
  });
  it('a plan with no SMS number: nothing goes out until Super Admin opens the salon', () => {
    expect(gateDecision(st({ inc: 0 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_plan' });
    expect(gateDecision(st({ inc: 0, balanceCents: 9999 }), 'sms', 1).allow).toBe(false);
    expect(gateDecision(st({ inc: 0, open: true }), 'sms', 1).allow).toBe(true);
    expect(gateReasonText('sms', 'no_plan')).toMatch(/Liên hệ Lumio/);
    expect(blockedKinds(st({ inc: 0 })).map((b) => `${b.kind}:${b.reason}`)).toEqual(['sms:no_plan']);
  });
  it('a trial salon on such a plan keeps its trial allowance (stopped by the trial cap, not here)', () => {
    expect(gateDecision(st({ inc: 0, trial: true }), 'sms', 1).allow).toBe(true);
  });
  it('AI Hotline and the chatbot with no allowance are not stopped by this rule', () => {
    expect(gateDecision(st(), 'minutes', 1).allow).toBe(true);
    expect(gateDecision(st(), 'chat', 1).allow).toBe(true);
  });
  it('a paying salon with a price is unchanged', () => {
    expect(gateDecision(st({ used: 100 }), 'sms', 1)).toMatchObject({ allow: false, reason: 'no_credit' });
    expect(gateDecision(st({ used: 100, balanceCents: 100 }), 'sms', 1)).toMatchObject({ allow: true, costCents: 4 });
  });
});

/** Salon "free" is billing-exempt and past its plan; salon "blank" is on a plan with no SMS number. */
function svc() {
  const settings = new Map<string, unknown>();
  const billing = {
    smsAndMinutesOverageForMonth: jest.fn(async (id: string) => ({
      currency: 'USD',
      sms: id === 'blank'
        ? { included: 0, used: 40, messages: 40, over: 0, centsPer: 4, overageCents: 0, source: 'platform' }
        : { included: 100, used: 100, messages: 100, over: 0, centsPer: 4, overageCents: 0, source: 'platform' },
      minutes: { included: 0, used: 0, over: 0, centsPer: 25, overageCents: 0, source: 'platform' }, hotlineMonthlyCents: 0,
    })),
    chatOverageForMonth: jest.fn(async () => null), hotlineBillingFrom: jest.fn(async () => null), paymentMethod: jest.fn(async () => null),
  };
  const prisma = {
    tenant: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ({ billingExempt: where.id === 'free', subscriptionStatus: 'ACTIVE', createdAt: new Date('2026-01-01'), plan: { trialDays: 14, currency: 'USD' } })),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id })),
    },
    setting: {
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => { const v = settings.get(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`); return v ? { value: v } : null; }),
      upsert: jest.fn(async ({ where, create }: { where: { tenantId_key: { tenantId: string; key: string } }; create: { value: unknown } }) => { settings.set(`${where.tenantId_key.tenantId}|${where.tenantId_key.key}`, create.value); return {}; }),
      deleteMany: jest.fn(async ({ where }: { where: { tenantId: string; key: string } }) => { settings.delete(`${where.tenantId}|${where.key}`); return {}; }),
    },
    invoice: { findMany: jest.fn(async () => []) },
  };
  const audit = { log: jest.fn(async () => undefined) };
  return { s: new UsageGateService(prisma as never, billing as never, audit as never), audit };
}

describe('rt399 the gate service', () => {
  it('stops the free salon and the blank-plan salon, and writes both down', async () => {
    const { s, audit } = svc();
    expect((await s.check('free', 'sms', 1)).allow).toBe(false);
    const b = await s.check('blank', 'sms', 1);
    expect(b.allow).toBe(false);
    expect(b.reason).toMatch(/chưa gồm SMS/);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'free', action: 'usage.overage_blocked' }));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'blank', action: 'usage.overage_blocked', metadata: expect.objectContaining({ reason: 'no_plan' }) }));
  });
  it('Super Admin opens one of them: only that one runs', async () => {
    const { s } = svc();
    await s.setMode('admin', 'blank', { mode: 'open', note: 'Anh Huy duyệt 11/12, gói riêng' });
    expect((await s.check('blank', 'sms', 1)).allow).toBe(true);
    expect((await s.check('free', 'sms', 1)).allow).toBe(false);
  });
  it('the admin view flags a plan with no SMS number, so it is fixed before opening', async () => {
    const { s } = svc();
    expect((await s.view('blank')).lines.sms.included).toBe(0);
    expect((await s.view('blank')).blocked.map((x) => x.reason)).toEqual(['no_plan']);
  });
});
