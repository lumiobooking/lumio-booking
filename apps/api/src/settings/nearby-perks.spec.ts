import { WaitlistService } from '../waitlist/waitlist.service';
import { whoHears } from '../waitlist/freed-slots';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { loadWaiting, waitingLines } from '../customer-account/waiting';
import { dealsFor } from '../customer-account/deals';
import { bookedAhead, cleanPerks, perksAfter } from './nearby-perks';

/* eslint-disable @typescript-eslint/no-explicit-any */
const d = (s: string) => new Date(s);
const NOW = d('2027-01-06T18:00:00Z');

describe('rt727 what keeps somebody nearby', () => {
  it('everything is off until the salon says yes', () => {
    expect(cleanPerks(null)).toEqual({ hood: { enabled: false, zips: [], welcome: 0, double: false }, fix: { enabled: false, days: 14, only: false, trade: 'NAIL' }, prebook: { enabled: false, points: 0 }, wait: { enabled: false } });
    expect(cleanPerks({ prebook: { enabled: true } }).prebook.enabled).toBe(false);
    expect(cleanPerks({ fix: { enabled: true, days: 900 } }).fix.days).toBe(30);
  });
  it('booked early = during the last visit or soon after it, for another day', () => {
    const prev = { startTime: d('2027-01-04T16:00:00Z'), endTime: d('2027-01-04T17:30:00Z') }; const next = (made: string, at = '2027-01-22T16:00:00Z') => ({ createdAt: d(made), startTime: d(at) });
    expect(bookedAhead(next('2027-01-04T17:25:00Z'), prev)).toBe(true);
    expect(bookedAhead(next('2027-01-06T15:00:00Z'), prev)).toBe(true);
    expect(bookedAhead(next('2027-01-12T15:00:00Z'), prev)).toBe(false); // long after
    expect(bookedAhead(next('2027-01-02T15:00:00Z'), prev)).toBe(false); // before that visit
    expect(bookedAhead(next('2027-01-04T17:25:00Z', '2027-01-05T16:00:00Z'), prev)).toBe(false); // the same trip, really
    expect(bookedAhead(next('2027-01-04T17:25:00Z'), null)).toBe(false);
  });
  it('a promise that is over is not made again', () => {
    const p = cleanPerks({ fix: { enabled: true, days: 14 }, prebook: { enabled: true, points: 100 } });
    expect(perksAfter(p, d('2027-01-05T18:00:00Z'), NOW).bookBy).not.toBeNull();
    expect(perksAfter(p, d('2027-01-01T18:00:00Z'), NOW)).toEqual({ fixUntil: d('2027-01-15T18:00:00Z'), bookBy: null });
    expect(perksAfter(p, d('2026-12-01T18:00:00Z'), NOW)).toEqual({ fixUntil: null, bookBy: null });
    const x = { today: '2027-01-06', made: 1, visits: null, weekday: null, group: null, promo: null, birthday: null };
    expect(dealsFor({ ...x, fix: { days: 14, until: '2027-01-15' }, ahead: { points: 100, worthCents: 500, by: null } }).now.map((n) => n.kind)).toEqual(['ahead', 'fix']); expect(dealsFor(x).now).toEqual([]);
  });
});

describe('rt727 points for booking ahead, one salon at a time', () => {
  const world = () => {
    const tx: any[] = []; const seen: any[] = [];
    const on: Record<string, any> = { A: { prebook: { enabled: true, points: 100 } }, B: {} };
    const db: any = {
      setting: { findUnique: async ({ where }: any) => ({ value: on[where.tenantId_key.tenantId] }) },
      customer: { findFirst: async ({ where }: any) => { seen.push(where); return { loyaltyPoints: 10 }; }, update: async () => undefined },
      appointment: { findFirst: async ({ where }: any) => { seen.push(where); return where.status === 'COMPLETED' ? { startTime: d('2027-01-04T16:00:00Z'), endTime: d('2027-01-04T17:30:00Z') } : { createdAt: d('2027-01-04T17:20:00Z'), startTime: d('2027-01-22T16:00:00Z'), customerId: 'c1' }; } },
      loyaltyTransaction: { findMany: async ({ where }: any) => tx.filter((t) => t.tenantId === where.tenantId && t.refId === where.refId && where.refType.in.includes(t.refType)), create: async ({ data }: any) => { tx.push(data); } },
    };
    let loyal = true; const svc = new LoyaltyService(db, { getLoyaltySettings: async () => ({ enabled: loyal }) } as any);
    return { svc, db, tx, seen, off: () => { loyal = false; } };
  };
  it('once for a visit, in the salon that gives it', async () => {
    const w = world(); expect(await w.svc.creditPrebook(w.db, 'A', 'c1', 'v2')).toBe(100); expect(await w.svc.creditPrebook(w.db, 'A', 'c1', 'v2')).toBe(0);
    expect(w.tx).toHaveLength(1); expect(w.tx[0]).toMatchObject({ tenantId: 'A', refType: 'prebook', refId: 'v2', points: 100 });
    expect(await w.svc.creditPrebook(w.db, 'B', 'c1', 'v3')).toBe(0); expect(w.seen.every((x) => x.tenantId === 'A')).toBe(true);
  });
  it('a visit closed by paying at the till earns them too, once', async () => { const w = world(); expect(await w.svc.creditPrebook(w.db, 'A', null, 'v2')).toBe(100); expect(await w.svc.creditPrebook(w.db, 'A', 'c1', 'v2')).toBe(0); expect(w.tx[0].customerId).toBe('c1'); });
  it('not where points are off', async () => { const w = world(); w.off(); expect(await w.svc.creditPrebook(w.db, 'A', 'c1', 'v2')).toBe(0); });
});

describe('rt727 a cancelled time goes to the waiting list', () => {
  const w = (id: string, o: any = {}) => ({ id, serviceId: null, preferredDate: null, createdAt: d('2027-01-02T00:00:00Z'), ...o });
  it('that day first, then the longest wait, three at most, never too late to come', () => {
    const f = { day: '2027-01-06', startTime: d('2027-01-06T22:00:00Z'), serviceId: 's1' };
    const list = [w('any'), w('other-day', { preferredDate: '2027-01-09' }), w('other-service', { serviceId: 's2' }), w('today', { preferredDate: '2027-01-06', createdAt: d('2027-01-05T00:00:00Z') }), w('late', { createdAt: d('2027-01-04T00:00:00Z') }), w('later', { createdAt: d('2027-01-05T00:00:00Z') })];
    expect(whoHears(f, list, NOW)).toEqual(['today', 'any', 'late']);
    expect(whoHears({ ...f, startTime: d('2027-01-06T18:30:00Z') }, list, NOW)).toEqual([]);
  });
  it('only in the salon that switched it on, each person once, and never a second time for the same cancellation', async () => {
    const store = new Map<string, any>([['A:nearby_perks', { wait: { enabled: true } }], ['B:nearby_perks', { wait: { enabled: false } }]]); const sent: any[] = []; const asked: any[] = [];
    const entries: any[] = [{ ...w('a1'), tenantId: 'A', customerName: 'Lan', email: 'lan@x.test', phone: null, status: 'WAITING' }, { ...w('b1'), tenantId: 'B', customerName: 'Mai', email: 'mai@x.test', phone: null, status: 'WAITING' }];
    const db: any = {
      setting: { findMany: async () => ['A', 'B'].map((t) => ({ tenantId: t, value: store.get(`${t}:nearby_perks`) })), findUnique: async ({ where }: any) => { const v = store.get(`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`); return v ? { value: v } : null; }, upsert: async ({ where, create }: any) => { store.set(`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`, create.value); } },
      appointment: { findMany: async ({ where }: any) => { asked.push(where); const at = d('2027-01-06T17:58:00Z'); return at > where.cancelledAt.gt && at <= where.cancelledAt.lte ? [{ startTime: d('2027-01-06T22:00:00Z'), serviceId: null }, { startTime: d('2027-01-07T22:00:00Z'), serviceId: null }] : []; } },
      tenant: { findFirst: async () => ({ timezone: 'America/Chicago' }), findUnique: async () => ({ name: 'Salon A', slug: 'a', timezone: 'America/Chicago' }) },
      waitlistEntry: { findMany: async ({ where }: any) => entries.filter((e) => e.tenantId === where.tenantId && e.status === where.status), findFirst: async ({ where }: any) => entries.find((e) => e.id === where.id && e.tenantId === where.tenantId) ?? null, updateMany: async ({ where, data }: any) => { const e = entries.find((x) => x.id === where.id && x.tenantId === where.tenantId); if (e) Object.assign(e, data); } },
    };
    const svc = new WaitlistService(db, { log: async () => undefined } as any, { send: async (m: any) => { sent.push(m); } } as any, { getNearbyPerks: async (t: string) => cleanPerks(store.get(`${t}:nearby_perks`)), getNotificationSettings: async () => ({ smtp: {}, brevo: {}, gmail: {} }), getCompanyExtra: async () => ({ country: 'US' }) } as any);
    expect(await svc.offerFreedTimes(NOW)).toBe(1); expect(sent.map((m) => [m.tenantId, m.recipient])).toEqual([['A', 'lan@x.test']]); expect(sent[0].body).toContain('Wednesday, January 6');
    expect(await svc.offerFreedTimes(d('2027-01-06T18:05:00Z'))).toBe(0); expect(asked.every((x) => x.tenantId === 'A')).toBe(true); expect(entries[1].status).toBe('WAITING');
  });
});

describe('rt727 the letter after a visit', () => {
  it('says the free fix and the points for booking ahead, only while they hold', async () => {
    const db: any = {
      setting: { findMany: async () => [{ key: 'nearby_perks', value: { fix: { enabled: true, days: 14 }, prebook: { enabled: true, points: 100 } } }, { key: 'loyalty_settings', value: { enabled: true } }, { key: 'booking_rules', value: { currency: 'USD' } }] },
      tenant: { findUnique: async () => ({ timezone: 'America/Chicago' }) }, customer: { findFirst: async () => ({ id: 'c1', email: null, phone: null, importedVisits: 0 }), findMany: async () => [{ id: 'c1', loyaltyPoints: 0 }] },
      appointment: { count: async () => 1, findFirst: async ({ where }: any) => (where.tenantId === 'A' ? { endTime: d('2027-01-05T18:00:00Z') } : null) }, giftCard: { findMany: async () => [] },
    };
    expect(waitingLines(await loadWaiting(db, 'A', 'c1', NOW), 'en-US', true)).toEqual(['Book your next visit by January 7 and get 100 points ($5)', 'One broken nail fixed free until January 19']);
    expect(waitingLines(await loadWaiting(db, 'A', 'c1', d('2027-02-20T00:00:00Z')), 'en-US', true)).toEqual([]);
  });
});
