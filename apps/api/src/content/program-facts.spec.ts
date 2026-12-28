import { buildPlays, cleanPlays } from './program-plays';
import { boardStates, startLevels } from './program-board';
import { awayFrom, buildRoad, daysWords, readFacts, roomFor, seedLevels, type FactRows } from './program-facts';
import { ProgramPlaysService } from './program-plays.service';
import { UserRole } from '@prisma/client';

/* eslint-disable @typescript-eslint/no-explicit-any */
const T = '2026-12-28'; const ago = (n: number) => new Date(Date.parse(`${T}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const row = (day: string, o: object = {}) => ({ day, visits: 0, newClients: 0, returning: 0, showed: 0, autoNoShow: 0, unclosed: 0, reviews: 0, ...o });
/** `week`: how many a day, by JS weekday */
const shop = (week: number[], o: Partial<FactRows> = {}, field: 'visits' | 'autoNoShow' = 'visits'): FactRows => ({
  today: T, days: Array.from({ length: 56 }, (_, i) => { const d = ago(55 - i); const n = week[new Date(`${d}T12:00:00Z`).getUTCDay()]; return row(d, field === 'visits' ? { visits: n, showed: n, newClients: Math.round(n / 4), returning: Math.round(n / 2) } : { autoNoShow: n }); }),
  visits: [], open: [false, true, true, true, true, true, true], menu: [{ name: 'Gel X Full Set', cat: null }, { name: 'Spa Pedicure', cat: null }], bookable: true, booked60: 200, reviews: { total: 200, avg: 4.8 }, google: true, chat: true, voice: false, pay: true, birthdays: 0, pct: null, ...o,
});
const visit = (id: string, day: string, o: object = {}) => ({ customerId: id, day, completed: true, email: true, since: day, imported: false, ...o });
const road = (r: FactRows) => { const f = readFacts(r); const c = cleanPlays({ nums: { main: { name: 'x', cents: 7000, min: 60 } } }, 'NAIL', 'USD'); const p = buildPlays('NAIL', 'USD', { ...c.nums, lv: seedLevels(startLevels(false), f, 7000, 60, false, new Map()) }, {}, { board: true, today: T }); return { f, plays: p, r: buildRoad(p, f, boardStates(p, new Map(), startLevels(false), T), T) }; };
const step = (x: ReturnType<typeof road>, k: string) => x.r.steps.find((s) => s.key === k)?.lines.map((l) => l.key) ?? [];

describe('rt723 reading one shop', () => {
  it('the quiet days are the shop\'s own, never a day it is closed', () => {
    const x = road(shop([0, 9, 3, 4, 9, 12, 14]));
    expect([x.f.quiet, x.f.closed]).toEqual([[2, 3], [0]]);
    expect(x.plays.find((p) => p.key === 'quiet')!.title).toBe('Thứ Ba và thứ Tư, đặt online giảm 10%');
    expect(x.plays.find((p) => p.key === 'quiet')!.head).toBe('Tuesday and Wednesday, 10% off online');
    expect(x.r.why.quiet.vi).toBe('Thứ Ba trung bình 3 khách, thứ Bảy là 14');
    expect(readFacts(shop([5, 0, 3, 9, 9, 9, 9], { open: [true, false, true, true, true, true, true] })).quiet).toEqual([2, 0]);
  });
  it('open on paper and empty for weeks is said to the team, not sold as a quiet day', () => {
    const f = readFacts(shop([0, 0, 5, 9, 9, 9, 9])); expect([f.silent, f.quiet]).toEqual([[1], [2]]);
  });
  it('even days, or too little to judge: no invented quiet day', () => {
    expect(readFacts(shop([0, 8, 8, 8, 8, 8, 8])).quiet).toEqual([]);
    const f = readFacts(shop([0, 0, 0, 0, 0, 0, 1])); expect([f.quiet, f.perDay.every((n) => n === null)]).toEqual([null, true]);
    // closed on Monday, nothing to read: the start is still an open day
    expect(seedLevels(startLevels(false), readFacts(shop([0, 0, 0, 0, 0, 0, 0], { open: [false, false, true, true, true, true, true] })), 7000, 60, false, new Map()).days).toEqual([2, 3, 4]);
  });
  it('who came back: only new clients, only when there are enough of them', () => {
    const many = (n: number, o: object = {}) => Array.from({ length: n }, (_, i) => [visit(`c${i}`, ago(80), o), ...(i % 4 === 0 ? [visit(`c${i}`, ago(60), o)] : [])]).flat();
    expect(readFacts(shop([0, 9, 9, 9, 9, 9, 9], { visits: many(40) })).returned).toEqual({ pct: 25, of: 40 });
    expect(readFacts(shop([0, 9, 9, 9, 9, 9, 9], { visits: many(12) })).returned).toBeNull();
    expect(readFacts(shop([0, 9, 9, 9, 9, 9, 9], { visits: many(40, { imported: true }) })).returned).toBeNull();
  });
  it('rt733 nothing on the menu hides no offer, claims no price, and still waits for the services', () => {
    const none = road(shop([0, 0, 0, 0, 0, 0, 0], { menu: [], bookable: false, booked60: 0 })).r; expect(Object.keys(none.hide)).toEqual(['price']); expect([none.blocked.off, none.blocked.try1]).toEqual(['services', 'services']);
    expect(Object.keys(road(shop([0, 9, 9, 9, 9, 9, 9], { menu: [{ name: 'Gel Manicure', cat: null }] })).r.hide)).toEqual(expect.arrayContaining(['off', 'try1', 'evToes'])); expect(road(shop([0, 9, 9, 9, 9, 9, 9], { menu: [{ name: 'SNS Colour', cat: null }] })).r.hide.off).toBeUndefined();
  });
  it('the invitation follows the shop\'s own rhythm', () => {
    expect([null, 14, 21, 28, 50, 90].map((x) => awayFrom(x))).toEqual([45, 30, 30, 40, 75, 90]);
    const v = Array.from({ length: 35 }, (_, i) => [visit(`c${i}`, ago(60)), visit(`c${i}`, ago(32))]).flat();
    const x = road(shop([0, 9, 9, 9, 9, 9, 9], { visits: v })); expect([x.f.gap, x.plays.find((p) => p.key === 'back')!.title]).toEqual([28, 'Vắng 40 ngày, $10 mời về']);
  });
  it('levels never go past what the pay split leaves', () => {
    expect([60, 65, 70, 80].map(roomFor)).toEqual([30, 25, 20, 10]);
    const lv = (pct: number) => seedLevels(startLevels(false), readFacts(shop([0, 5, 5, 5, 9, 9, 9])), 7000, pct, false, new Map());
    expect([lv(70).tenth, lv(70).two, lv(80).tenth, lv(80).visit, lv(80).back]).toEqual([20, 10, 10, 10, 500]);
    const c = cleanPlays({ nums: { main: { name: 'x', cents: 7000, min: 60 }, pct: 80 } }, 'NAIL', 'USD');
    expect(buildPlays('NAIL', 'USD', { ...c.nums, lv: lv(80) }, {}, { board: true, today: T }).filter((p) => p.loss && p.key !== 'evMom')).toEqual([]);
  });
  it('an offer the shop already runs is taken as its own', () => {
    const run = new Map<string, unknown>([['weekday_discounts', { enabled: true, appliesTo: 'online', rules: [{ day: 4, categoryId: null, percent: 20 }] }], ['group_discount', { enabled: true, tiers: [{ minSize: 2, percent: 5 }, { minSize: 3, percent: 10 }] }]]);
    expect(seedLevels(startLevels(false), readFacts(shop([0, 3, 9, 9, 9, 9, 9])), 7000, 60, false, run)).toMatchObject({ quiet: 20, days: [4], two: 5 });
  });
  it('days in words, both languages', () => {
    expect([[1, 2, 3], [2, 3], [0], [1, 3, 0]].map((d) => daysWords(d))).toEqual([{ vi: 'Thứ Hai đến thứ Tư', en: 'Monday to Wednesday' }, { vi: 'Thứ Ba và thứ Tư', en: 'Tuesday and Wednesday' }, { vi: 'Chủ nhật', en: 'Sunday' }, { vi: 'Thứ Hai, thứ Tư và Chủ nhật', en: 'Monday, Wednesday and Sunday' }]);
  });
});

describe('rt723 the plan of one shop', () => {
  it('two shops, two plans: the weak spot comes first', () => {
    const v = Array.from({ length: 40 }, (_, i) => [visit(`c${i}`, ago(80)), ...(i % 5 === 0 ? [visit(`c${i}`, ago(60))] : [])]).flat();
    const leaky = road(shop([0, 9, 9, 9, 9, 9, 9], { visits: v })); const unseen = road(shop([0, 9, 9, 9, 9, 9, 9], { reviews: { total: 12, avg: 4.1 } }));
    expect(step(leaky, 'first')[0]).toBe('visits'); expect(step(unseen, 'first')[0]).toBe('rev');
    expect(leaky.r.why.visits.vi).toContain('20% khách mới quay lại');
  });
  it('nobody marks who came: anything counted by visits waits, and the desk is told', () => {
    const x = road(shop([0, 5, 5, 6, 6, 9, 9], {}, 'autoNoShow'));
    expect([x.f.blind, x.f.word, x.f.returned, x.f.new30]).toEqual([true, 'booking', null, null]);
    expect(['off', 'visits', 'back'].map((k) => x.r.blocked[k])).toEqual(['mark', 'mark', 'mark']);
    expect(step(x, 'first')).not.toEqual(expect.arrayContaining(['visits'])); expect(x.r.needs[0].vi).toMatch(/Đã đến/);
  });
  it('no service on the booking page: the first week is for getting ready, and says so', () => {
    const x = road(shop([0, 0, 0, 0, 0, 0, 0], { bookable: false, booked60: 0, google: false, chat: false, pay: false, reviews: null, menu: [] }));
    expect(x.r.steps[0]).toMatchObject({ key: 'first', lines: [], note: { vi: 'Hoàn tất phần cần chuẩn bị' } });
    expect(x.r.needs.map((n) => n.key)).toEqual(['services', 'google', 'chat', 'pay']); expect(x.r.thin).toBe(true); expect(x.r.facts).toEqual([]);
  });
  it('a shop that has just started can switch things on, but is told what makes them count', () => {
    const x = road(shop([0, 0, 0, 0, 0, 0, 0], { booked60: 0 })); expect(x.r.blocked).toMatchObject({ visits: 'take', back: 'take' }); expect(x.r.blocked.off).toBeUndefined();
  });
  it('a gift with nothing on the menu to go with is not offered', () => {
    const x = road(shop([0, 9, 9, 9, 9, 9, 9], { menu: [{ name: 'Gel manicure', cat: null }] })); expect(Object.keys(x.r.hide).sort()).toEqual(['art', 'duo', 'evToes', 'fix', 'off', 'redo', 'try1']);
    expect(x.r.steps.flatMap((s) => s.lines.map((l) => l.key))).not.toEqual(expect.arrayContaining(['evToes']));
  });
  it('rt729 a shop with hardly anyone in it starts with what brings people today; a price that leaves nothing hides the line', () => {
    const x = road(shop([0, 0, 1, 0, 0, 1, 1], { booked60: 4 })); expect(step(x, 'first')).toEqual(['gain', 'soon']); expect(step(x, 'second')).toEqual(expect.arrayContaining(['try1']));
    expect(step(road(shop([0, 9, 3, 4, 9, 12, 14])), 'first')).not.toEqual(expect.arrayContaining(['gain']));
    const f = readFacts(shop([0, 9, 9, 9, 9, 9, 9])); const c = cleanPlays({ nums: { main: { name: 'x', cents: 3000, min: 60 }, pct: 80 } }, 'NAIL', 'USD'); const p = buildPlays('NAIL', 'USD', c.nums, {}, { board: true, today: T });
    expect(buildRoad(p, f, boardStates(p, new Map(), startLevels(false), T), T).hide.soon).toMatch(/không còn lợi nhuận/);
  });
  it('every line of the plan is in it once', () => {
    for (const x of [road(shop([0, 9, 3, 4, 9, 12, 14])), road(shop([0, 0, 0, 0, 0, 0, 0], { bookable: false, google: false })), road(shop([0, 5, 5, 6, 6, 9, 9], {}, 'autoNoShow'))]) {
      const all = x.r.steps.flatMap((s) => s.lines.map((l) => l.key)); expect(new Set(all).size).toBe(all.length);
      expect(all.sort()).toEqual(x.plays.filter((p) => p.board!.how !== 'ready' && !x.r.hide[p.key]).map((p) => p.key).sort());
    }
  });
  it('polite, and one language at a time', () => {
    const x = road(shop([0, 9, 3, 4, 9, 12, 14])); const en = JSON.stringify([x.r.facts.map((f) => [f.label.en, f.value.en]), Object.values(x.r.why).map((w) => w.en), x.r.needs.map((n) => n.en)]);
    expect(en).not.toMatch(/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i); expect(JSON.stringify(x.r)).not.toMatch(/khỏi|giùm|tệ nhất/);
  });
});

describe('rt723 service: one tenant\'s rows', () => {
  const store = new Map<string, any>(); const asked: any[] = [];
  const own = (w: any) => { asked.push(w?.tenantId); return w?.tenantId; };
  const prisma: any = {
    tenant: { findUnique: async ({ where }: any) => ({ name: where.id, timezone: 'America/Chicago', market: 'US', businessType: 'SALON', commissionPct: null }) },
    setting: { findUnique: async ({ where }: any) => { const k = `${where.tenantId_key.tenantId}:${where.tenantId_key.key}`; return store.has(k) ? { value: store.get(k) } : null; }, findMany: async ({ where }: any) => [...store].filter(([key]) => where.key.in.some((x: string) => key === `${where.tenantId}:${x}`)).map(([key, value]) => ({ key: key.split(':')[1], value })), upsert: async ({ where, create }: any) => { store.set(`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`, create.value); }, updateMany: async () => undefined },
    service: { findMany: async ({ where }: any) => { own(where); return [{ id: 's1', name: 'Acrylic full set', priceCents: 6000, durationMinutes: 75 }, { id: 's2', name: 'Gel X full set', priceCents: 8000, durationMinutes: 75 }, { id: 's3', name: 'Pedicure', priceCents: 4000, durationMinutes: 45 }]; }, findFirst: async () => null },
    appointment: { groupBy: async ({ where }: any) => { own(where); return where.tenantId === 'a' ? [{ serviceId: 's2', _count: { _all: 90 } }, { serviceId: 's1', _count: { _all: 4 } }] : []; }, findMany: async ({ where }: any) => { own(where); return []; }, count: async ({ where }: any) => { own(where); return 100; } },
    walkIn: { findMany: async ({ where }: any) => { own(where); return []; } }, staffMember: { count: async ({ where }: any) => { own(where); return 3; }, findMany: async ({ where }: any) => { own(where); return where.tenantId === 'a' ? [{ commissionPercent: 50 }, { commissionPercent: 55 }, { commissionPercent: 55 }] : []; } },
    googleReview: { aggregate: async ({ where }: any) => { own(where); return { _count: { _all: 40 }, _avg: { starRating: 4.7 } }; } }, messengerConnection: { findUnique: async ({ where }: any) => { own(where); return { enabled: true }; } }, voiceLine: { count: async ({ where }: any) => { own(where); return 0; } }, customer: { count: async ({ where }: any) => { own(where); return 0; } },
    menuItem: { findMany: async () => [], findFirst: async () => null }, autopilotAsset: { findFirst: async () => null }, auditLog: { create: async () => undefined }, $executeRaw: async () => 1, $transaction: async (fn: any) => fn(prisma),
  };
  const growth: any = { countRange: async (tenantId: string) => { own({ tenantId }); return new Map(shop(tenantId === 'a' ? [0, 9, 3, 4, 9, 12, 14] : [0, 3, 9, 9, 9, 9, 9]).days.map((d) => [d.day, d])); } };
  const svc = new ProgramPlaysService(prisma, undefined, undefined, undefined, undefined, undefined, undefined, growth);
  const team = (tenantId: string): any => ({ userId: 'u', email: 'l@l', role: UserRole.SALON_ADMIN, tenantId, supportSession: { level: 'full' } });
  beforeEach(() => { store.clear(); asked.length = 0; jest.useFakeTimers({ now: new Date(`${T}T18:00:00Z`), doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] as any }); for (const t of ['a', 'b']) store.set(`${t}:industry`, { key: 'NAIL' }); });
  afterEach(() => jest.useRealTimers());

  it('best seller, pay split and quiet days are each shop\'s own; no other tenant is read', async () => {
    const a: any = await svc.getForUser(team('a')); expect(new Set(asked)).toEqual(new Set(['a']));
    expect([a.nums.main.name, a.nums.pct, a.nums.lv.days, a.read.pct]).toEqual(['Gel X full set', 55, [2, 3], { value: 55, from: 'staff' }]);
    const b: any = await svc.getForUser(team('b')); expect([b.nums.main.name, b.nums.pct, b.nums.lv.days]).toEqual(['Acrylic full set', 60, [1]]);
  });
  it('what the owner said yes to stays, even when the quiet days move later', async () => {
    const a: any = await svc.getForUser(team('a')); await svc.save(team('a'), { nums: a.nums }); await svc.send(team('a'), true);
    await svc.answerFromLink('a', { choice: 'yes', name: 'Chị Hoa', picks: a.plays.map((p: any) => p.key) });
    const was = growth.countRange; growth.countRange = async () => new Map(shop([0, 2, 9, 9, 9, 9, 9]).days.map((d) => [d.day, d]));
    const p: any = await svc.getForUser(team('a')); growth.countRange = was;
    expect([p.nums.lv.days, p.changed]).toEqual([[2, 3], []]);
  });
  it('the link carries the plan and no address of ours', async () => {
    const a: any = await svc.getForUser(team('a')); await svc.save(team('a'), { nums: a.nums }); await svc.send(team('a'), true);
    const v: any = await svc.viewForLink('a'); expect(v.road.steps.length).toBeGreaterThan(1); expect(JSON.stringify(v)).not.toMatch(/\/salon\//); expect(v.estimate).toBeNull();
  });
});
