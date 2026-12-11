/**
 * rt398 — opening a salon's overage is a promise to bill it, so it is made
 * only with the salon's agreement on record and it ends with the month unless
 * Super Admin says otherwise; and once the month's usage bills are out, the
 * team is told the result once.
 */
import { UserRole } from '@prisma/client';
import { UsageGateService, USAGE_GATE_KEY } from './usage-gate.service';
import { InvoicesService, closeLine, closeSummary } from '../invoices/invoices.service';

function gate() {
  const settings = new Map<string, unknown>();
  const billing = {
    smsAndMinutesOverageForMonth: jest.fn(async () => ({
      currency: 'USD',
      sms: { included: 100, used: 100, messages: 100, over: 0, centsPer: 4, overageCents: 0, source: 'platform' },
      minutes: { included: 0, used: 0, over: 0, centsPer: 25, overageCents: 0, source: 'platform' }, hotlineMonthlyCents: 0,
    })),
    chatOverageForMonth: jest.fn(async () => null), hotlineBillingFrom: jest.fn(async () => null), paymentMethod: jest.fn(async () => null),
  };
  const prisma = {
    tenant: {
      findUnique: jest.fn(async () => ({ billingExempt: false, subscriptionStatus: 'ACTIVE', createdAt: new Date('2026-01-01'), plan: { trialDays: 14, currency: 'USD' } })),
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
  return { s: new UsageGateService(prisma as never, billing as never, audit as never), settings, audit };
}
const THIS = new Date().toISOString().slice(0, 7);

describe('rt398 opening a salon\'s overage', () => {
  it('is refused without the salon\'s agreement written down', async () => {
    const { s, settings } = gate();
    await expect(s.setMode('admin', 'a', { mode: 'open' })).rejects.toThrow(/đồng ý/);
    await expect(s.setMode('admin', 'a', { mode: 'open', note: 'ok' })).rejects.toThrow(/đồng ý/);
    expect(settings.size).toBe(0);
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
  });

  it('with the agreement it opens through this month, and the record says who, when and what', async () => {
    const { s, settings, audit } = gate();
    const out = await s.setMode('admin-7', 'a', { mode: 'open', note: '  Chị Hạnh đồng ý   qua Zalo 11/12 ' });
    expect(out).toEqual({ mode: 'open', until: THIS, note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    expect(settings.get(`a|${USAGE_GATE_KEY}`)).toMatchObject({ mode: 'open', until: THIS, by: 'admin-7', note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'a', userId: 'admin-7', action: 'usage.gate_mode', metadata: expect.objectContaining({ until: THIS, note: 'Chị Hạnh đồng ý qua Zalo 11/12' }) }));
    expect((await s.check('a', 'sms', 1)).allow).toBe(true);
  });

  it('"none" keeps it open until switched off; a past month is not accepted as an end', async () => {
    const { s } = gate();
    expect(await s.setMode('admin', 'a', { mode: 'open', note: 'Hợp đồng ký 01/12, điều 4', until: 'none' })).toMatchObject({ until: null });
    expect(await s.setMode('admin', 'a', { mode: 'open', note: 'Hợp đồng ký 01/12, điều 4', until: '2020-01' })).toMatchObject({ until: THIS });
    expect(await s.setMode('admin', 'a', { mode: 'open', note: 'Hợp đồng ký 01/12, điều 4', until: '2099-12' })).toMatchObject({ until: '2099-12' });
  });

  it('an opening that ended last month no longer opens anything', async () => {
    const { s, settings } = gate();
    settings.set(`a|${USAGE_GATE_KEY}`, { mode: 'open', until: '2020-01', note: 'cũ' });
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
  });

  it('opening salon A records nothing for salon B and leaves it stopped', async () => {
    const { s, settings } = gate();
    await s.setMode('admin', 'a', { mode: 'open', note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    expect([...settings.keys()]).toEqual([`a|${USAGE_GATE_KEY}`]);
    expect((await s.check('b', 'sms', 1)).allow).toBe(false);
  });

  it('Super Admin reads the note; the salon sees only until when it is open', async () => {
    const { s } = gate();
    await s.setMode('admin', 'a', { mode: 'open', note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    expect((await s.view('a')).opened).toMatchObject({ until: THIS, note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    const mine = await s.mine({ role: UserRole.SALON_ADMIN, tenantId: 'a', userId: 'u' } as never);
    expect(mine.opened).toEqual({ until: THIS });
  });

  it('switching it off clears the record', async () => {
    const { s, settings } = gate();
    await s.setMode('admin', 'a', { mode: 'open', note: 'Chị Hạnh đồng ý qua Zalo 11/12' });
    await s.setMode('admin', 'a', { mode: 'prepaid' });
    expect(settings.size).toBe(0);
    expect((await s.check('a', 'sms', 1)).allow).toBe(false);
  });
});

describe('rt398 the month close', () => {
  const rows = [
    { tenantId: 'a', status: 'PAID', totalCents: 1200, currency: 'USD', sentAt: new Date() },
    { tenantId: 'b', status: 'OPEN', totalCents: 800, currency: 'USD', sentAt: new Date() },
    { tenantId: 'c', status: 'OPEN', totalCents: 500, currency: 'AUD', sentAt: null },
    { tenantId: 'd', status: 'VOID', totalCents: 9999, currency: 'USD', sentAt: null },
  ];
  it('adds up what was billed, what is collected, and who could not be emailed', () => {
    const s = closeSummary('2026-11', rows);
    expect(s).toMatchObject({ count: 3, paid: 1, open: 2, notEmailed: ['c'] });
    expect(s.totals).toEqual({ USD: { billedCents: 2000, openCents: 800 }, AUD: { billedCents: 500, openCents: 500 } });
    expect(closeLine(s)).toBe('3 hoá đơn, tổng 20.00 USD + 5.00 AUD. Đã thu 1, chưa thu 2 (8.00 USD + 5.00 AUD). 1 tiệm chưa có email chủ nên chưa gửi được.');
  });

  function inv(list: typeof rows) {
    const cfg = new Map<string, string>();
    const prisma = {
      invoice: { findMany: jest.fn(async () => list) },
      platformConfig: { upsert: jest.fn(async ({ where, create }: { where: { key: string }; create: { value: string } }) => { cfg.set(where.key, create.value); return {}; }) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    const platform = { get: jest.fn(async (k: string) => cfg.get(k)) };
    const push = { sendToTeam: jest.fn(async () => undefined) };
    const s = new InvoicesService(prisma as never, {} as never, {} as never, {} as never, platform as never, undefined, undefined, push as never);
    return { s, push, prisma };
  }
  it('tells the team once per month, with totals and no salon\'s name', async () => {
    const { s, push, prisma } = inv(rows);
    const month = new Date(Date.UTC(2026, 10, 1));
    expect(await s.notifyClose(month)).toMatchObject({ count: 3 });
    expect(push.sendToTeam).toHaveBeenCalledTimes(1);
    expect(push.sendToTeam.mock.calls[0][0]).toMatchObject({ title: 'Đã chốt phí phát sinh tháng 11/2026', url: '/super-admin/usage-fees' });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'billing.usage_close', tenantId: null }) }));
    expect(await s.notifyClose(month)).toBeNull();
    expect(push.sendToTeam).toHaveBeenCalledTimes(1);
  });
  it('says nothing when the month had no usage bills', async () => {
    const { s, push } = inv([]);
    expect(await s.notifyClose(new Date(Date.UTC(2026, 10, 1)))).toBeNull();
    expect(push.sendToTeam).not.toHaveBeenCalled();
  });
});
