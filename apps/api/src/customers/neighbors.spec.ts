import { LoyaltyService } from '../loyalty/loyalty.service';
import { cleanPerks, cleanZips, sameArea } from '../settings/nearby-perks';
import { whoHears } from '../waitlist/freed-slots';
import { joinNeighbors, neighborDeal } from './neighbors';

/* eslint-disable @typescript-eslint/no-explicit-any */
const HOOD = { hood: { enabled: true, zips: ['77002', '77006'], welcome: 100, double: true }, fix: { enabled: true, days: 14, only: true }, wait: { enabled: true } };
/** Two salons with the same client in both. */
function world(perks: Record<string, any> = { A: HOOD, B: {} }) {
  const people: any[] = [
    { id: 'a1', tenantId: 'A', email: 'lan@x.test', phone: null, loyaltyPoints: 0, neighborAt: null }, { id: 'a2', tenantId: 'A', email: 'LAN@x.test', phone: null, loyaltyPoints: 0, neighborAt: null },
    { id: 'a9', tenantId: 'A', email: 'mai@x.test', phone: null, loyaltyPoints: 0, neighborAt: null }, { id: 'b1', tenantId: 'B', email: 'lan@x.test', phone: null, loyaltyPoints: 0, neighborAt: null },
  ];
  const tx: any[] = []; const at = (w: any) => { if (!w.tenantId) throw new Error('no tenant'); return people.filter((p) => p.tenantId === w.tenantId && (!w.id || (w.id.in ? w.id.in.includes(p.id) : p.id === w.id)) && (!w.email || p.email.toLowerCase() === w.email.equals.toLowerCase()) && (!('neighborAt' in w) || p.neighborAt === w.neighborAt)); };
  const db: any = {
    setting: { findUnique: async ({ where }: any) => ({ value: perks[where.tenantId_key.tenantId] }) },
    customer: { findFirst: async ({ where }: any) => at(where)[0] ?? null, findMany: async ({ where }: any) => at(where), updateMany: async ({ where, data }: any) => { at(where).forEach((p) => Object.assign(p, data)); }, update: async ({ where, data }: any) => { Object.assign(people.find((p) => p.id === where.id), data); } },
    appointment: { findFirst: async ({ where }: any) => (where.tenantId === 'A' && !where.status ? { customerId: 'a1', createdAt: new Date(), startTime: new Date() } : null) },
    loyaltyTransaction: { findMany: async ({ where }: any) => tx.filter((t) => t.tenantId === where.tenantId && t.refType === where.refType && where.customerId.in.includes(t.customerId)), create: async ({ data }: any) => { tx.push(data); } },
  };
  const svc = new LoyaltyService(db, { getLoyaltySettings: async () => ({ enabled: true, earnPointsPerDollar: 1 }), getNearbyPerks: async (t: string) => cleanPerks(perks[t]) } as any);
  return { db, people, tx, svc };
}

describe('rt728 who is a neighbour', () => {
  it('reads codes the way people type them', () => {
    expect(cleanZips('77002, 77006-1234; abc 123')).toEqual(['77002', '77006']);
    expect(cleanZips('K1A 0B1, 3000')).toEqual(['K1A0B1', '3000']);
    expect(sameArea('77002', '77002-1234')).toBe(true); expect(sameArea('77002', '77003')).toBe(false);
    expect(sameArea('K1A 0B1', 'k1a 9z9')).toBe(true); expect(sameArea('', '')).toBe(false);
  });
  it('joins every profile of that person at that salon, and nobody anywhere else', async () => {
    const w = world(); expect(await joinNeighbors(w.db, 'A', 'a1', '77006')).toBe(true);
    expect(w.people.filter((p) => p.neighborAt).map((p) => p.id)).toEqual(['a1', 'a2']);
    expect(await joinNeighbors(w.db, 'B', 'b1', '77006')).toBe(false); expect(await joinNeighbors(w.db, 'A', 'b1', '77006')).toBe(false);
    expect(w.people.find((p) => p.id === 'b1').neighborAt).toBeNull();
  });
  it('not with a code from elsewhere, nor by a tick where the salon asks for a code', async () => {
    const w = world(); for (const z of ['90210', 'near', '', null]) expect(await joinNeighbors(w.db, 'A', 'a1', z)).toBe(false);
    const vn = world({ A: { hood: { enabled: true, zips: [] } } }); expect(await joinNeighbors(vn.db, 'A', 'a1', 'near')).toBe(true); expect(await joinNeighbors(vn.db, 'A', 'a9', '700000')).toBe(false);
  });
});

describe('rt728 what a neighbour gets', () => {
  it('twice the points, for them only and at that salon only', async () => {
    const w = world(); await joinNeighbors(w.db, 'A', 'a1', '77002');
    expect(await w.svc.award(w.db, 'A', 'a1', 6000, 'order', 'o1')).toBe(120); expect(await w.svc.award(w.db, 'A', 'a9', 6000, 'order', 'o2')).toBe(60); expect(await w.svc.award(w.db, 'B', 'b1', 6000, 'order', 'o3')).toBe(60);
  });
  it('the welcome once per person, and only after joining', async () => {
    const w = world(); expect(await w.svc.creditWelcome(w.db, 'A', 'a1', 'v1')).toBe(0);
    await joinNeighbors(w.db, 'A', 'a1', '77002');
    expect(await w.svc.creditWelcome(w.db, 'A', null, 'v1')).toBe(100); expect(await w.svc.creditWelcome(w.db, 'A', 'a1', 'v2')).toBe(0); expect(await w.svc.creditWelcome(w.db, 'A', 'a2', 'v3')).toBe(0);
    expect(w.tx).toHaveLength(1); expect(w.tx[0]).toMatchObject({ tenantId: 'A', refType: 'neighbor' });
  });
  it('the first call on a freed time', () => {
    const e = (id: string, day: number, near = false) => ({ id, serviceId: null, preferredDate: null, createdAt: new Date(2027, 0, day), near });
    expect(whoHears({ day: '2027-01-06', startTime: new Date('2027-01-06T22:00:00Z'), serviceId: null }, [e('old', 1), e('older-near', 3, true), e('mid', 2), e('new-near', 4, true)], new Date('2027-01-06T18:00:00Z'))).toEqual(['older-near', 'new-near', 'old']);
  });
  it('says only what is switched on; a fix for neighbours needs the programme', () => {
    expect(neighborDeal(cleanPerks(HOOD), false, true, 5)).toEqual({ member: false, ask: 'zip', welcome: 100, worthCents: 500, double: true, fixDays: 14, first: true });
    expect(neighborDeal(cleanPerks(HOOD), true, false, 5)).toMatchObject({ welcome: 0, double: false }); expect(neighborDeal(cleanPerks({}), false, true, 5)).toBeNull();
    expect(cleanPerks({ fix: { enabled: true, only: true } }).fix.enabled).toBe(false);
  });
});
