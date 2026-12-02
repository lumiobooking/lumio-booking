/**
 * rt262 — a salon on trial stops at its SMS allowance; a paying or exempt
 * salon is never stopped (it is billed for overage, or Lumio carries it); a
 * trial salon never gets a usage invoice. Each salon's count is its own.
 */
import { trialSmsHold, TRIAL_DEFAULT_SMS } from './trial-sms-cap';
import { InvoicesService } from '../invoices/invoices.service';
import { onTrial } from '../billing/trial-window';

describe('rt262 trial SMS cap', () => {
  it('a trial salon sends up to its allowance, then is held with a clear reason', () => {
    expect(trialSmsHold({ status: 'TRIALING', included: 100, usedParts: 98, parts: 2 })).toBeNull();
    expect(trialSmsHold({ status: 'TRIALING', included: 100, usedParts: 99, parts: 2 })).toMatch(/dùng thử|Trial/);
    expect(trialSmsHold({ status: 'TRIALING', included: 100, usedParts: 100, parts: 1 })).toMatch(/100 phần/);
  });
  it('no plan allowance → the trial default', () => {
    expect(trialSmsHold({ status: 'TRIALING', included: null, usedParts: TRIAL_DEFAULT_SMS - 1, parts: 1 })).toBeNull();
    expect(trialSmsHold({ status: 'TRIALING', included: 0, usedParts: TRIAL_DEFAULT_SMS, parts: 1 })).not.toBeNull();
  });
  it('a paying or exempt salon is never stopped here', () => {
    expect(trialSmsHold({ status: 'ACTIVE', included: 100, usedParts: 5000, parts: 1 })).toBeNull();
    expect(trialSmsHold({ status: 'PAST_DUE', included: 100, usedParts: 5000, parts: 1 })).toBeNull();
    expect(trialSmsHold({ status: 'TRIALING', exempt: true, included: 100, usedParts: 5000, parts: 1 })).toBeNull();
  });
  it('a trial salon never gets a usage invoice', async () => {
    const created: unknown[] = [];
    const prisma = {
      invoice: { findFirst: jest.fn(async () => null), create: jest.fn(async (a: unknown) => { created.push(a); return { id: 'x' }; }) },
      tenant: { findUnique: jest.fn(async () => ({ billingExempt: false, subscriptionStatus: 'TRIALING', createdAt: new Date('2026-12-20T00:00:00Z'), plan: { trialDays: 14 } })) },
    };
    const billing = { smsAndMinutesOverageForMonth: jest.fn(async () => { throw new Error('should not be read'); }) };
    const svc = new InvoicesService(prisma as never, {} as never, {} as never, {} as never, {} as never, billing as never);
    expect(await svc.buildOverageInvoice('t1', new Date('2026-12-01T00:00:00Z'))).toBeNull();
    expect(created).toHaveLength(0);
  });
  it('a salon whose status still reads TRIALING long after its trial days is billed, not capped (Amy\'s case)', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    expect(onTrial({ subscriptionStatus: 'TRIALING', createdAt: '2026-11-25T00:00:00Z', plan: { trialDays: 14 } }, now)).toBe(true);
    expect(onTrial({ subscriptionStatus: 'TRIALING', createdAt: '2026-07-01T00:00:00Z', plan: { trialDays: 14 } }, now)).toBe(false);
    expect(onTrial({ subscriptionStatus: 'TRIALING', createdAt: '2026-11-25T00:00:00Z', billingExempt: true }, now)).toBe(false);
    expect(onTrial({ subscriptionStatus: 'ACTIVE', createdAt: '2026-12-01T00:00:00Z' }, now)).toBe(false);
  });
});
