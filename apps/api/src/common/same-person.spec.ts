import { samePersonOf, splitSpend } from './same-person';
import { giftCardMessage } from '../customer-account/customer-account';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const rows = [
  { id: 'a1', tenantId: 'A', email: 'lan@x.com', phone: '+15128868189', loyaltyPoints: 30 },
  { id: 'a2', tenantId: 'A', email: null, phone: '(512) 886-8189', loyaltyPoints: 20 },
  { id: 'a3', tenantId: 'A', email: 'LAN@x.com', phone: null, loyaltyPoints: 5 },
  { id: 'b1', tenantId: 'B', email: 'lan@x.com', phone: '+15128868189', loyaltyPoints: 999 },
];
const db = {
  customer: {
    findFirst: async ({ where }: Row) => rows.find((r) => r.id === where.id && r.tenantId === where.tenantId) ?? null,
    findMany: async ({ where }: Row) => rows.filter((r) => r.tenantId === where.tenantId).filter((r) =>
      where.id?.in ? where.id.in.includes(r.id) : where.email ? (r.email ?? '').toLowerCase() === where.email.equals.toLowerCase() : where.phone ? (r.phone ?? '').replace(/\D/g, '').endsWith(where.phone.endsWith) : false),
  },
};

describe('rt465 — one person at one salon', () => {
  it('gathers every profile with the same phone or email, never another salon', async () => {
    const p = await samePersonOf(db as never, 'A', 'a2');
    expect(p!.ids.sort()).toEqual(['a1', 'a2']); // a2 has no email: phone finds a1 only
    const q = await samePersonOf(db as never, 'A', 'a1');
    expect(q!.ids.sort()).toEqual(['a1', 'a2', 'a3']);
    expect(q!.points).toBe(55); // never salon B's 999
    expect(await samePersonOf(db as never, 'A', 'b1')).toBeNull();
  });
  it('spends the chosen profile first, then the others, or nothing when short', () => {
    expect(splitSpend('a2', [{ id: 'a1', loyaltyPoints: 30 }, { id: 'a2', loyaltyPoints: 20 }], 40)).toEqual([{ id: 'a2', take: 20 }, { id: 'a1', take: 20 }]);
    expect(splitSpend('a1', [{ id: 'a1', loyaltyPoints: 30 }, { id: 'a2', loyaltyPoints: 20 }], 60)).toEqual([]);
  });
  it('the gift card message names the salon, the amount, the code and the wallet', () => {
    const en = giftCardMessage('en', 'Vy Vy Nails', 5000, 'USD', 'GC-7Q2K', 'Lan Nguyen', 'https://x/c/vy');
    expect(en.sms).toBe('Vy Vy Nails: Hi Lan, you have a $50.00 gift card (code GC-7Q2K). See it & book: https://x/c/vy');
    expect(giftCardMessage('vi', 'Tiệm', 5000, 'USD', 'G1', null, 'u').sms).toContain('bạn vừa nhận thẻ quà $50.00');
  });
});

describe('rt465 — the till spends and earns on the whole person', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { LoyaltyService } = require('../loyalty/loyalty.service');
  const mk = () => {
    const people = rows.map((r) => ({ ...r }));
    const txns: Row[] = [];
    const d = {
      customer: {
        findFirst: async ({ where }: Row) => people.find((r) => r.id === where.id && r.tenantId === where.tenantId) ?? null,
        findMany: async (a: Row) => (db.customer.findMany as (x: Row) => Promise<Row[]>)(a).then((xs) => xs.map((x) => people.find((p) => p.id === x.id)!)),
        update: async ({ where, data }: Row) => { Object.assign(people.find((p) => p.id === where.id)!, data); },
      },
      loyaltyTransaction: { create: async ({ data }: Row) => { txns.push(data); }, findMany: async ({ where }: Row) => txns.filter((t) => t.refId === where.refId && where.refType.in.includes(t.refType)) },
    };
    const settings = { getLoyaltySettings: async () => ({ enabled: true, earnPointsPerDollar: 1, redeemCentsPerPoint: 5, minRedeemPoints: 10, earnPointsPerVisit: 10 }) };
    return { svc: new LoyaltyService(d as never, settings as never), d, people, txns };
  };
  it('redeems 50 points across two profiles of salon A, leaving salon B untouched', async () => {
    const { svc, d, people } = mk();
    await expect(svc.previewRedeem('A', 'a2', 50)).resolves.toEqual({ discountCents: 250 });
    await svc.redeem(d, 'A', 'a2', 50, 'order', 'o1');
    expect(people.find((p) => p.id === 'a2')!.loyaltyPoints).toBe(0);
    expect(people.find((p) => p.id === 'a1')!.loyaltyPoints).toBe(0);
    expect(people.find((p) => p.id === 'b1')!.loyaltyPoints).toBe(999);
    await expect(svc.redeem(d, 'A', 'a2', 10, 'order', 'o2')).rejects.toThrow();
  });
  it('points for a visit come once per appointment', async () => {
    const { svc, d, people } = mk();
    expect(await svc.creditVisit(d, 'A', 'a1', 'ap1')).toBe(10);
    expect(await svc.creditVisit(d, 'A', 'a1', 'ap1')).toBe(0);
    expect(people.find((p) => p.id === 'a1')!.loyaltyPoints).toBe(40);
  });
});
