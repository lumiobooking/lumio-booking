import 'reflect-metadata';
import { ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { averageTicket, cleanDecision, cleanProposal, DEFAULT_PROPOSAL, marketWord } from './ads-proposal';
import { AdsProposalService } from './ads-proposal.service';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';

describe('ads proposal — the rules', () => {
  it('cleans a config: budgets in $5 steps inside min–max, rates bounded, unknown keys dropped', () => {
    const c = cleanProposal({ enabled: true, budget: 33, min: 12, max: 58, rates: { cpcGoogle: 999 }, evil: 'x' });
    expect(c).toMatchObject({ enabled: true, budget: 35, min: 10, max: 60 });
    expect(c.rates.cpcGoogle).toBe(50);
    expect((c as unknown as Record<string, unknown>).evil).toBeUndefined();
    expect(cleanProposal({ min: 40, max: 20 }).max).toBeGreaterThan(cleanProposal({ min: 40, max: 20 }).min);
    expect(cleanProposal({}).enabled).toBe(false);
  });

  it('takes the salon\'s own average ticket only with enough finished bookings', () => {
    expect(averageTicket([5500, 6000, 4500])).toBeNull();
    expect(averageTicket(new Array(12).fill(5200))).toBe(50);
    expect(averageTicket([...new Array(12).fill(6000), 1_000_000])).toBe(60); // an outlier is left out
  });

  it('an answer needs a name, a choice and a budget inside the slider', () => {
    const cfg = cleanProposal({ enabled: true, min: 10, max: 60 });
    const now = new Date('2026-12-09T05:00:00Z');
    expect(cleanDecision(cfg, { name: 'Hạnh', choice: 'approve', budget: 30 }, now)).toEqual({ choice: 'approve', budget: 30, by: 'Hạnh', at: now.toISOString() });
    expect(() => cleanDecision(cfg, { choice: 'approve', budget: 30 }, now)).toThrow(/tên/);
    expect(() => cleanDecision(cfg, { name: 'H', choice: 'approve', budget: 70 }, now)).toThrow(/\$10 đến \$60/);
    expect(() => cleanDecision(cfg, { name: 'H', choice: 'approve', budget: 33 }, now)).toThrow();
    expect(cleanDecision(cfg, { name: 'H', choice: 'callback' }, now).choice).toBe('callback');
    expect(() => cleanDecision(cfg, { name: 'H', choice: 'spend-more' }, now)).toThrow();
  });

  it('names the market for the price note', () => {
    expect(marketWord('CA').vi).toBe('Canada');
    expect(marketWord('AU').vi).toBe('Úc');
    expect(marketWord(null).vi).toBe('Mỹ');
  });
});

describe('ads proposal — who can do what, per salon', () => {
  type Q = { model: string; op: string; args: Record<string, unknown> };
  function svc(store: Record<string, unknown>, q: Q[] = []) {
    const model = (name: string) => new Proxy({}, {
      get: (_t, op: string) => async (args: Record<string, unknown>) => {
        q.push({ model: name, op, args });
        if (name === 'setting' && op === 'findFirst') { const w = args.where as { tenantId: string }; return store[w.tenantId] ? { value: store[w.tenantId] } : null; }
        if (name === 'setting' && op === 'upsert') { const c = args.create as { tenantId: string; value: unknown }; store[c.tenantId] = c.value; return {}; }
        if (name === 'tenant') return { name: 'Lumio Salon', market: 'US' };
        if (name === 'appointment') return [];
        return null;
      },
    });
    const prisma = { setting: model('setting'), tenant: model('tenant'), appointment: model('appointment'), auditLog: model('auditLog') };
    return new AdsProposalService(prisma as never);
  }
  const owner = (t: string) => ({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: t } as unknown as AuthenticatedUser);
  const team = (t: string) => ({ userId: 'lumio', role: UserRole.SALON_ADMIN, tenantId: t, supportSession: true } as unknown as AuthenticatedUser);

  it('nothing shows on a link until the team switches it on for that salon', async () => {
    const s = svc({});
    expect(await s.viewForLink('A')).toEqual({ proposal: null });
    await expect(s.decideFromLink('A', { name: 'H', choice: 'callback' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('only Lumio writes the plan; the owner cannot, and cannot forge an answer', async () => {
    const store: Record<string, unknown> = {};
    const s = svc(store);
    await expect(s.saveForUser(owner('A'), { enabled: true })).rejects.toBeInstanceOf(ForbiddenException);
    await s.saveForUser(team('A'), { enabled: true, budget: 30, decision: { choice: 'approve', budget: 60, by: 'fake', at: 'x' } });
    expect((store.A as { decision: unknown }).decision).toBeNull();
    expect((await s.viewForLink('A')).proposal).toMatchObject({ budget: 30, salonName: 'Lumio Salon', ticket: 55, ticketFrom: 'default' });
  });

  it('an answer lands on the salon of the link, never another', async () => {
    const store: Record<string, unknown> = {};
    const q: Q[] = [];
    const s = svc(store, q);
    await s.saveForUser(team('A'), { enabled: true });
    await s.saveForUser(team('B'), { enabled: true });
    await s.decideFromLink('A', { name: 'Hạnh', choice: 'approve', budget: 40 });
    expect((store.A as { decision: { budget: number } }).decision.budget).toBe(40);
    expect((store.B as { decision: unknown }).decision).toBeNull();
    for (const x of q.filter((x) => x.model === 'setting' || x.model === 'appointment')) {
      const w = (x.args.where ?? x.args.create) as Record<string, unknown>;
      const t = (w.tenantId ?? (w.tenantId_key as { tenantId?: string } | undefined)?.tenantId) as string;
      expect(['A', 'B']).toContain(t);
    }
    await expect(s.decideFromLink('A', { name: 'Hạnh', choice: 'approve', budget: 999 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('the default config is off', () => { expect(DEFAULT_PROPOSAL.enabled).toBe(false); });
});

import { cleanEconomics as econ, ECONOMICS as ECON } from './ads-proposal';

describe('rt379 the real cost of a visit', () => {
  it('nail and restaurant start from their own typical costs', () => {
    expect(ECON.SALON.laborPct).toBe(50);
    expect(ECON.RESTAURANT.suppliesPct).toBeGreaterThan(ECON.SALON.suppliesPct);
  });
  it('a salon\'s own numbers override only what was set, and stay sane', () => {
    const e = econ({ laborPct: 60, offer: 'x' }, ECON.SALON);
    expect(e.laborPct).toBe(60); expect(e.offer).toBe(5); expect(e.suppliesPct).toBe(8);
    const silly = econ({ laborPct: 90, suppliesPct: 80, cardPct: 30 }, ECON.SALON);
    expect(silly.laborPct + silly.suppliesPct + silly.cardPct).toBeLessThanOrEqual(95);
  });
  it('the team stores only the fields it set', () => {
    const c = cleanProposal({ economics: { laborPct: 55, offer: '' } });
    expect(c.economics).toEqual({ laborPct: 55 });
    expect(cleanProposal({ economics: {} }).economics).toBeNull();
  });
});

import { firstMonthCustomers, speechText, DEFAULT_RATES as RATES } from './ads-proposal';

describe('rt381 the letter read aloud', () => {
  it('counts customers the same way the page does ($30 → about 18)', () => {
    expect(firstMonthCustomers(30, RATES)).toBeGreaterThanOrEqual(16);
    expect(firstMonthCustomers(30, RATES)).toBeLessThanOrEqual(20);
  });
  it('speaks to the owner by the greeting and never promises a number', () => {
    const t = speechText({ greetName: 'chị Hạnh', rates: RATES, staffName: 'Trang' }, 30, 'vi');
    expect(t.startsWith('Chị Hạnh ơi')).toBe(true);
    expect(t).toContain('dự tính');
    expect(t).toContain('nhắn chị');
    expect(speechText({ greetName: '', rates: RATES, staffName: '' }, 30, 'vi')).toContain('Anh chị ơi');
  });
});
