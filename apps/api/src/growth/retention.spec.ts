import { cleanMarks, retainScore, retention, retentionLine, type MonthCounts, type ProgramSettings } from './retention';
import { GrowthService } from './growth.service';

const S: ProgramSettings = {
  rebook: { on: true, days: 18 }, winBack: { on: true, days: 45, offer: { enabled: true, kind: 'gift', gift: 'vẽ 2 móng' } },
  reactivation: { on: false, days: 120 }, birthday: { on: true }, askedNotBooked: { on: false, days: 2 },
  upsell: { on: true }, gift: { on: true }, points: { on: true, perDollar: 1, minRedeem: 100, centsPerPoint: 5 },
  app: { on: true }, referral: { on: false, youGet: 100, friendGets: 50 },
};
const none = { sent: 0, back: [] };
const M: MonthCounts = {
  rebook: { sent: 52, back: [{ name: 'Linda', at: '2026-12-05T10:00:00Z', cents: 6000 }, { name: 'Mai', at: '2026-12-06T10:00:00Z', cents: 0 }] },
  winBack: { sent: 38, back: [{ name: 'Linda', at: '2026-12-05T15:00:00Z', cents: 6000 }, { name: 'Thu', at: '2026-12-09T10:00:00Z', cents: 5500 }] },
  reactivation: none, birthday: { sent: 9, back: [] }, askedNotBooked: none,
  upsell: { bookings: [{ name: 'Anna', at: '2026-12-03T10:00:00Z', cents: 1500 }] },
  gift: { sold: [{ name: 'Kelly', at: '2026-12-10T10:00:00Z', cents: 10000 }], given: 1 },
  points: { earnedClients: 64, redeemed: [{ name: 'Jen', at: '2026-12-11T10:00:00Z', points: -100 }] },
  app: { total: 18, month: [{ name: 'Vy', at: '2026-12-12T10:00:00Z' }] },
  referral: { joined: [], rewarded: 0 },
};

describe('rt489 — giữ khách và tăng hoá đơn', () => {
  it('lists only the programs the trade uses, in its words', () => {
    const nail = retention({ trade: 'NAIL', currency: 'USD', s: S, m: M })!;
    expect(nail.programs.map((p) => p.key)).toContain('upsell');
    expect(nail.programs[0].name).toBe('Nhắc làm lại bộ móng');
    const food = retention({ trade: 'RESTAURANT', currency: 'USD', s: S, m: M })!;
    expect(food.programs.map((p) => p.key)).not.toContain('rebook');
    expect(food.programs.map((p) => p.key)).not.toContain('upsell');
    const dental = retention({ trade: 'DENTAL', currency: 'USD', s: S, m: M })!;
    expect(dental.programs[0].name).toBe('Nhắc tái khám');
    expect(dental.programs.map((p) => p.key)).not.toContain('gift');
    expect(retention({ trade: 'REAL_ESTATE', currency: 'USD', s: S, m: M })).toBeNull();
  });

  it('one client brought back by two messages counts once, money only from priced bookings', () => {
    const r = retention({ trade: 'NAIL', currency: 'USD', s: S, m: M })!;
    const rebook = r.programs.find((p) => p.key === 'rebook')!;
    const win = r.programs.find((p) => p.key === 'winBack')!;
    expect(rebook.result).toBe('2 khách đặt lại');
    expect(win.result).toBe('1 khách quay lại');
    expect(r.totals.returned).toBe(3);
    expect(rebook.cents).toBe(6000);
    // 60 + 55 + 15 + 100 − 5 (points given back)
    expect(r.totals.totalCents).toBe(6000 + 5500 + 1500 + 10000 - 500);
    expect(win.gets).toBe('Quà: vẽ 2 móng');
  });

  it('a program that is off waits in the plan with the team\'s note, never as zeros', () => {
    const r = retention({ trade: 'NAIL', currency: 'USD', s: S, m: M, marks: cleanMarks({ askedNotBooked: { state: 'scheduled', note: 'Lumio bật ngày 22/12' }, referral: { state: 'bogus' } }) })!;
    expect(r.programs.find((p) => p.key === 'askedNotBooked')).toMatchObject({ state: 'scheduled', note: 'Lumio bật ngày 22/12' });
    expect(r.programs.find((p) => p.key === 'referral')).toMatchObject({ state: 'off', did: null });
    expect(r.programs.find((p) => p.key === 'birthday')).toMatchObject({ state: 'on', result: 'Chưa có khách đặt lại qua tin', cents: null });
  });

  it('rt491: design photos only for nail, lash and hair, with the expected surcharge', () => {
    const m = { ...M, design: { bookings: [{ name: 'Linda', at: '2026-12-05T10:00:00Z', minCents: 1500, maxCents: 2500 }], photos: 2 } };
    const s = { ...S, design: { on: true, showPrices: true } };
    const nail = retention({ trade: 'NAIL', currency: 'USD', s, m })!;
    expect(nail.programs.find((p) => p.key === 'design')).toMatchObject({ state: 'on', did: 'Nhận 2 ảnh mẫu', result: '1 lịch có ảnh mẫu · phụ thu dự kiến $15–$25', cents: null });
    expect(retention({ trade: 'MASSAGE', currency: 'USD', s, m })!.programs.map((p) => p.key)).not.toContain('design');
    expect(retention({ trade: 'SPA', currency: 'USD', s, m })!.programs.map((p) => p.key)).not.toContain('design');
  });

  it('the app and gift cards are always available: never "chưa bật", a note when unused', () => {
    const r = retention({ trade: 'NAIL', currency: 'USD', s: { ...S, app: { on: true, any: false }, gift: { on: true, any: false } }, m: { ...M, app: { total: 0, month: [] }, gift: { sold: [], given: 0 } } })!;
    expect(r.programs.find((p) => p.key === 'app')).toMatchObject({ state: 'on', did: null, note: 'Chưa khách nào lưu icon: in mã QR đặt ở quầy' });
    expect(r.programs.find((p) => p.key === 'gift')).toMatchObject({ state: 'on', did: null, note: 'Tiệm chưa bán thẻ nào' });
  });

  it('the scorecard and the summary line read from the programs', () => {
    const r = retention({ trade: 'NAIL', currency: 'USD', s: S, m: M })!;
    expect(retainScore(r)).toMatchObject({ name: 'Giữ khách', level: 'good' });
    expect(retentionLine(r)).toBe(' 3 khách cũ quay lại nhờ chương trình chăm sóc, bán thêm được $15, thẻ quà bán được $100.');
    const off = retention({ trade: 'NAIL', currency: 'USD', s: { ...S, rebook: { on: false, days: 18 }, winBack: { on: false, days: 45 }, birthday: { on: false } }, m: M })!;
    expect(retainScore(off).level).toBe('weak');
  });

  it('every query reads one salon only', async () => {
    const wheres: Array<Record<string, unknown>> = [];
    const t = (rows: unknown[] = []) => ({
      findMany: async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); return rows; },
      findUnique: async (a: { where: { tenantId_key: { tenantId: string } } }) => { wheres.push({ tenantId: a.where.tenantId_key.tenantId }); return null; },
      count: async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); return 0; },
    });
    const prisma = { setting: t(), notification: t([{ relatedType: 'campaign:winBack', relatedId: 'c1', createdAt: new Date('2026-12-02') }]), appointment: t(), giftCard: t(), loyaltyTransaction: t(), customer: t(), payment: t(), appointmentDesign: t() };
    const svc = new GrowthService(prisma as never);
    const r = await svc.retentionFor('t1', 'UTC', '2026-12', 'NAIL', {}, new Date('2026-12-17T12:00:00Z'));
    expect(r?.programs.find((p) => p.key === 'winBack')?.did).toBe('Gửi 1 tin');
    expect(wheres.length).toBeGreaterThan(5);
    for (const w of wheres) expect(w.tenantId).toBe('t1');
  });
});

describe('rt528 a nail salon that does not book on Lumio', () => {
  it('drops the programs that live on a booking', () => {
    const keys = retention({ trade: 'NAIL', currency: 'USD', s: S, m: M, walkin: true })!.programs.map((p) => p.key);
    expect(keys).not.toEqual(expect.arrayContaining(['rebook']));
    for (const k of ['rebook', 'upsell', 'design', 'askedNotBooked']) expect(keys).not.toContain(k);
    expect(keys).toEqual(expect.arrayContaining(['gift', 'points', 'birthday']));
  });
});
