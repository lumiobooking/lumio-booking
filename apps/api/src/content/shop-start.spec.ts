/** rt746 — "Bắt đầu vận hành": one press starts one shop, its own only; nothing starts by itself. */
import { UserRole } from '@prisma/client';
import { START_KEY, cleanStart, startSteps, weekOf, type StartFacts } from './shop-start';
import { ShopStartService } from './shop-start.service';

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const facts = (x: Partial<StartFacts> = {}): StartFacts => ({ active: true, gate: { ok: true }, trade: 'NAIL', packageSet: true, channels: { facebook: true, instagram: false, google: false, tiktok: false }, logo: true, photos: 12, videos: 2, ...x });
const must = (f: StartFacts) => startSteps(f).filter((s) => s.must && !s.ok).map((s) => s.key);

describe('rt746 what a shop needs before it starts', () => {
  it('the trade, the package and a working shop hold it; a channel, a logo and photos do not', () => {
    expect(must(facts())).toEqual([]); expect(must(facts({ packageSet: false }))).toEqual(['package']); expect(must(facts({ gate: { ok: false, reason: 'unclear' }, trade: 'BEAUTY' }))).toEqual(['trade']); expect(must(facts({ active: false }))).toEqual(['active']);
    expect(must(facts({ channels: { facebook: false, instagram: false, google: false, tiktok: false }, logo: false, photos: 0, videos: 0 }))).toEqual([]);
  });
  it('each thing lacking has its way there, and a business without a route goes to its brief', () => {
    const hrefOf = (f: StartFacts, k: string) => startSteps(f).find((s) => s.key === k)!.href;
    expect(hrefOf(facts({ gate: { ok: false, reason: 'unclear' } }), 'trade')).toBe('/salon/settings?tab=company'); expect(hrefOf(facts({ gate: { ok: false, reason: 'uncovered' } }), 'trade')).toBe('/salon/office/growth');
    for (const k of ['channels', 'logo', 'photos']) expect(hrefOf(facts(), k)).toMatch(/^\/salon\//);
  });
  it('a package is 1 to 7 posts a week in whole numbers', () => {
    expect(weekOf({ photos: 3, videos: 1 })).toEqual({ photos: 3, videos: 1 }); for (const x of [null, {}, { photos: 0, videos: 0 }, { photos: 5, videos: 3 }, { photos: -1, videos: 3 }, { photos: 1.5, videos: 1 }, { photos: '3', videos: 1 }]) expect(weekOf(x)).toBeNull();
  });
  it('a saved choice nobody can read is no choice', () => { for (const x of [null, 1, {}, { state: 'maybe' }]) expect(cleanStart(x)).toBeNull(); });
});

describe('rt746 the button', () => {
  const world = (o: { settings?: R[]; gate?: R; packageSet?: boolean; added?: number; fail?: boolean; loose?: boolean; team?: string | null; level?: string } = {}) => {
    const settings: R[] = o.settings ?? []; const reads: R[] = [];
    const shops: R[] = [...(o.loose ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C'])].map((id) => ({ id, name: `Shop ${id}`, status: id === 'C' ? 'PENDING' : 'ACTIVE', timezone: 'UTC', branding: {}, createdAt: new Date(), supportTeam: id === 'B' ? 'T2' : id === 'D' ? null : 'T1' }));
    const bykey = (w: R) => settings.find((s) => s.tenantId === w.tenantId_key.tenantId && s.key === w.tenantId_key.key) ?? null;
    const db = {
      setting: {
        findUnique: async ({ where }: R) => { reads.push(where.tenantId_key); return bykey(where); },
        findFirst: async ({ where }: R) => { reads.push(where); return settings.find((s) => s.tenantId === where.tenantId && s.key.startsWith(where.key.startsWith)) ?? null; },
        findMany: async ({ where }: R) => settings.filter((s) => where.tenantId.in.includes(s.tenantId) && (where.key ? s.key === where.key : s.key === START_KEY || s.key.startsWith('content_plan_sheet:'))),
        create: async ({ data }: R) => { if (settings.some((s) => s.tenantId === data.tenantId && s.key === data.key)) throw Object.assign(new Error('dup'), { code: 'P2002' }); settings.push(data); return data; },
        upsert: async ({ create }: R) => { settings.push(create); return create; },
        deleteMany: async ({ where }: R) => { const i = settings.findIndex((s) => s.tenantId === where.tenantId && s.key === where.key); if (i >= 0) settings.splice(i, 1); return { count: 1 }; },
      },
      tenant: { findUnique: async ({ where }: R) => shops.find((s) => s.id === where.id) ?? null, findFirst: async ({ where }: R) => shops.find((s) => s.id === where.id && (!where.OR || where.OR.some((x: R) => x.supportTeam === s.supportTeam))) ?? null,
        findMany: async ({ where }: R) => shops.filter((s) => s.status === where.status && (!where.OR || where.OR.some((x: R) => x.supportTeam === s.supportTeam))) },
      autopilotAsset: { count: async ({ where }: R) => { reads.push(where); return 0; } },
      user: { findUnique: async () => ({ supportTeam: o.team ?? null, supportLevel: o.level ?? 'full', supportCaps: null }) },
    };
    const growth = { startFacts: jest.fn(async () => ({ gate: o.gate ?? { ok: true }, trade: 'NAIL', packageSet: o.packageSet ?? false, week: null, perMonth: 15 })), setPostsPerMonth: jest.fn(async () => ({})), fillPlanFor: jest.fn(async (_t: string, _m: string, _w: string) => { if (o.fail) throw new Error('no'); return { added: o.added ?? 4, linked: 0 }; }) };
    const drafts = { startShop: jest.fn(async (_t: string) => 4) }; const log = jest.fn(async (_x: R) => undefined);
    const publisher = { connectedNow: jest.fn(async (_t: string) => ({ facebook: false, instagram: false, google: false, tiktok: false })) };
    return { svc: new ShopStartService(db as never, growth as never, drafts as never, publisher as never, { log } as never), growth, drafts, publisher, settings, reads, log };
  };
  const team = (tenantId: string): any => ({ userId: 'u', email: 'mai@lumio', tenantId, role: UserRole.SUPER_ADMIN }); // eslint-disable-line @typescript-eslint/no-explicit-any
  const week = { photos: 3, videos: 1 };

  it('lays out three months, writes the first posts, and is remembered with who pressed it', async () => {
    const w = world(); expect(await w.svc.begin(team('A'), { week })).toEqual({ ok: true, days: 12 });
    expect(w.growth.setPostsPerMonth).toHaveBeenCalledWith('A', 'u', 15, week); expect(w.growth.fillPlanFor).toHaveBeenCalledTimes(3); expect(new Set(w.growth.fillPlanFor.mock.calls.map((c) => c[1])).size).toBe(3);
    expect(w.drafts.startShop).toHaveBeenCalledTimes(1); expect(w.log.mock.calls[0][0]).toMatchObject({ tenantId: 'A', userId: 'u', action: 'content.shop_started' }); expect((await w.svc.view(team('A'))).state).toBe('on');
  });
  it('reads and writes the shop in the token and no other', async () => {
    const w = world(); await w.svc.begin(team('A'), { week });
    for (const q of w.reads) expect(q.tenantId).toBe('A'); for (const s of w.settings) expect(s.tenantId).toBe('A'); for (const c of [...w.growth.fillPlanFor.mock.calls, ...w.drafts.startShop.mock.calls, ...w.publisher.connectedNow.mock.calls]) expect(c[0]).toBe('A');
    expect((await w.svc.view(team('B'))).state).toBe('new');
  });
  it('pressed twice at once, it starts once', async () => { const w = world(); const r = await Promise.all([w.svc.begin(team('A'), { week }), w.svc.begin(team('A'), { week })]); expect(r.filter((x) => x.already)).toHaveLength(1); expect(w.drafts.startShop).toHaveBeenCalledTimes(1); });
  it('what is required and missing is named, and nothing is written', async () => {
    const w = world(); await expect(w.svc.begin(team('A'), {})).rejects.toThrow('Gói bài'); await expect(world({ gate: { ok: false, reason: 'unclear' } }).svc.begin(team('A'), { week })).rejects.toThrow('Ngành nghề'); await expect(w.svc.begin(team('C'), { week })).rejects.toThrow('Trạng thái');
    expect(w.settings).toHaveLength(0); expect(w.drafts.startShop).not.toHaveBeenCalled();
  });
  it('a plan that could not be laid out leaves the button there', async () => { for (const o of [{ fail: true }, { added: 0 }]) { const w = world(o); await expect(w.svc.begin(team('A'), { week })).rejects.toThrow(); expect(w.settings).toHaveLength(0); expect(w.drafts.startShop).not.toHaveBeenCalled(); } });
  it('a shop already planned or on auto posting is not new', async () => {
    expect((await world({ settings: [{ tenantId: 'A', key: 'content_plan_sheet:2026-12', value: {} }] }).svc.view(team('A'))).state).toBe('on'); expect((await world({ settings: [{ tenantId: 'B', key: 'content_plan_sheet:2026-12', value: {} }] }).svc.view(team('A'))).state).toBe('new');
  });
  it('the shop\'s own account cannot see or press it', async () => {
    const w = world(); const owner: any = { userId: 'o', tenantId: 'A', role: UserRole.SALON_ADMIN }; expect(() => w.svc.view(owner)).toThrow(); await expect(w.svc.begin(owner, { week })).rejects.toThrow(); await expect(w.svc.waiting(owner)).rejects.toThrow(); expect(w.settings).toHaveLength(0); // eslint-disable-line @typescript-eslint/no-explicit-any
  });
  it('the agency list: working shops of my team not started, not set aside; and only those can be set aside', async () => {
    const support: any = { userId: 's', email: 's@lumio', role: 'SUPPORT' }; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await world().svc.waiting({ ...team('A'), tenantId: null } as never)).items.map((x) => x.id)).toEqual(['A', 'B']);
    const w = world({ team: 'T1' }); expect((await w.svc.waiting(support)).items.map((x) => x.id)).toEqual(['A']); await expect(w.svc.setOffFor(support, 'B')).rejects.toThrow(); await w.svc.setOffFor(support, 'A'); expect((await w.svc.waiting(support)).items).toEqual([]);
    await expect(w.svc.begin(team('A'), { week })).rejects.toThrow('không làm content'); await w.svc.setOff(team('A'), false); expect((await w.svc.view(team('A'))).state).toBe('new');
  });
  it('rt747 a shop no team has yet is seen by every team, another team\'s never', async () => {
    const w = world({ team: 'T1', loose: true }); const support: any = { userId: 's', email: 's@lumio', role: 'SUPPORT' }; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await w.svc.waiting(support)).items.map((x) => [x.id, x.unassigned])).toEqual([['A', false], ['D', true]]); expect((await world({ team: null, loose: true }).svc.waiting(support)).items.map((x) => x.id)).toEqual(['D']);
  });
  it('rt748 a running shop says its package, and why when no plan can be written', async () => {
    const settings = () => [{ tenantId: 'A', key: START_KEY, value: { state: 'on' } }];
    expect(await world({ settings: settings() }).svc.view(team('A'))).toMatchObject({ state: 'on', perMonth: 15, stuck: null }); expect((await world({ settings: settings(), gate: { ok: false, reason: 'unclear' } }).svc.view(team('A'))).stuck).toMatchObject({ href: '/salon/settings?tab=company' });
  });
});
