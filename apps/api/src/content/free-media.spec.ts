/** rt764 — a shop that sends nothing gets real pictures of the plan's own subject, never passed off as its work. */
import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PlanDraftService } from './plan-draft.service';
import { FreeMediaService } from './free-media.service';
import { purgePlan } from './autopilot';
import { FREE_A_DAY, FREE_A_PASS, LOOK_AT, bestFile, claimsOwnWork, clearFreeCache, fallbackSearch, freeDraft, freeSources, freeWant, readLook, readPexels, readPixabay, readSearches, searchAsk, searchFree, shortlist, usable, wordsOnly, type FreeHit } from './free-media';

const now = new Date('2027-01-02T04:00:00Z'); const soon = '2027-01-06T15:00:00Z';
const hit = (ref: string, o: Partial<FreeHit> = {}): FreeHit => ({ ref, kind: 'photo', thumb: 'https://images.pexels.com/a.jpg', link: 'https://images.pexels.com/b.jpg', width: 3000, height: 4000, sec: null, author: 'A', words: 'nails', ...o });

describe('what is looked for and what is taken', () => {
  it('a day about the shop itself never looks for somebody else\'s room or team', () => {
    for (const t of ['NAIL', 'SPA', 'RESTAURANT', 'DENTAL', 'REAL_ESTATE', 'XYZ']) for (const s of ['team', 'space', 'tips', null] as const) expect(fallbackSearch(t, s).length).toBeGreaterThan(1);
    expect(fallbackSearch('NAIL', 'team').join()).not.toMatch(/interior|team|staff/);
    expect(searchAsk({ trade: 'nail salon', country: 'US', topic: 'Đội ngũ', brief: '', slot: 'team', date: '2027-01-06' })).toMatch(/could be taken for theirs/);
    expect(searchAsk({ trade: 'nail salon', country: 'US', topic: 'Gel', brief: '', slot: 'tips', date: '2027-01-06' })).not.toMatch(/could be taken for theirs/);
  });
  it('reads the searches, whatever surrounds them', () => {
    expect(readSearches('ok {"searches":["Gel nails closeup","  ACRYLIC  nails!! ","x"]}')).toEqual(['gel nails closeup', 'acrylic nails']);
    expect(readSearches('sorry')).toEqual([]); expect(readSearches('{"searches":"a"}')).toEqual([]);
  });
  it('a clip: upright, near 1080, never 4K, never from another address', () => {
    const f = (w: number, h: number, link = 'https://videos.pexels.com/x.mp4') => ({ link, width: w, height: h });
    expect(bestFile([f(2160, 3840), f(1920, 1080), f(1080, 1920), f(540, 960)])).toMatchObject({ width: 1080, height: 1920 });
    expect(bestFile([f(1080, 1920, 'https://evil.com/x.mp4'), f(1080, 1920, 'https://pexels.com.evil.com/x.mp4')])).toBeNull();
  });
  it('small, endless or machine-drawn pictures are not even looked at', () => {
    expect(usable(hit('pexels:photo:1'))).toBe(true); expect(usable(hit('pexels:photo:2', { width: 600 }))).toBe(false);
    expect(usable(hit('pixabay:photo:3', { words: 'nails, AI generated, hand' }))).toBe(false); expect(usable(hit('pexels:video:4', { kind: 'video', sec: 90 }))).toBe(false);
  });
  it('reads both libraries', () => {
    expect(readPexels('photo', { photos: [{ id: 7, width: 3000, height: 4000, photographer: 'P', alt: 'nails', src: { medium: 'https://images.pexels.com/m.jpg', large2x: 'https://images.pexels.com/l.jpg' } }] })[0]).toMatchObject({ ref: 'pexels:photo:7', author: 'P' });
    expect(readPexels('video', { videos: [{ id: 8, duration: 12, image: 'https://images.pexels.com/v.jpg', url: 'https://www.pexels.com/video/a-manicure-123/', user: { name: 'V' }, video_files: [{ file_type: 'video/mp4', link: 'https://videos.pexels.com/v.mp4', width: 1080, height: 1920 }] }] })[0]).toMatchObject({ ref: 'pexels:video:8', sec: 12 });
    expect(readPixabay('video', { hits: [{ id: 9, duration: 10, tags: 'nail', user: 'U', videos: { medium: { url: 'https://cdn.pixabay.com/v.mp4', width: 1920, height: 1080, size: 5, thumbnail: 'https://cdn.pixabay.com/v.jpg' } } }] })[0]).toMatchObject({ ref: 'pixabay:video:9', thumb: 'https://cdn.pixabay.com/v.jpg' });
  });
  it('never what this shop wore; what other shops wear only when nothing else is left', () => {
    const l = [[hit('a'), hit('b')], [hit('b'), hit('c'), hit('d')]];
    expect(shortlist(l, new Set(['a']), new Set(['b'])).map((h) => h.ref)).toEqual(['c', 'd', 'b']);
    expect(shortlist([Array.from({ length: 30 }, (_x, i) => hit(`r${i}`))], new Set(), new Set())).toHaveLength(LOOK_AT);
  });
  it('keeps only what was looked at, each once, no more than asked', () => {
    expect(readLook('{"keep":[{"n":2,"see":"móng đỏ","cat":"result","focus":[0.4,0.6]},{"n":2},{"n":99},{"n":1,"cat":"weird"}]}', 3, 3).map((k) => [k.i, k.cat])).toEqual([[1, 'result'], [0, 'other']]);
    expect(readLook('none', 3, 3)).toEqual([]); expect(freeWant(true, 1)).toBe(3); expect(freeWant(false, 9)).toBe(4);
  });
  it('asks each library once a day for the same thing; no key, no call', async () => {
    clearFreeCache(); const f = jest.fn(async () => ({ ok: true, json: async () => ({ photos: [] }) })) as unknown as typeof fetch;
    expect(await searchFree('q', 'photo', {}, f)).toEqual([]); expect(f).not.toHaveBeenCalled(); expect(freeSources({ PIXABAY_API_KEY: 'x', PEXELS_API_KEY: ' ' })).toEqual(['pixabay']);
    await searchFree('q', 'photo', { PEXELS_API_KEY: 'k' }, f, 1); await searchFree('q', 'photo', { PEXELS_API_KEY: 'k' }, f, 2); expect(f).toHaveBeenCalledTimes(1);
    await searchFree('q', 'photo', { PEXELS_API_KEY: 'k' }, f, 2 * 86_400_000); expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('a stock picture is never the shop\'s own work', () => {
  it.each(['Look at our latest work!', 'We just finished this set', 'Fresh from our chair', 'Done today for our client', 'Khách của tiệm vừa làm xong', 'Bộ móng bên em vừa hoàn thành', 'Hình thật chụp tại tiệm', 'Découvrez notre travail', 'Réalisé ce matin'])('refuses: %s', (t) => expect(claimsOwnWork(t)).toBe(true));
  it.each(['Gel lasts about two to three weeks.', 'Ask our team which shape suits you.', 'Gel và bột khác nhau thế nào?', 'Ghé tiệm để được tư vấn.', 'Book your visit today.', 'Our clients often ask about gel.'])('lets through: %s', (t) => expect(claimsOwnWork(t)).toBe(false));
});

describe('which waiting drafts it may touch', () => {
  const p = (o: Record<string, unknown> = {}) => ({ status: 'draft', stage: 'writing', scheduledAt: soon, media: [], ...o });
  it('bare ones and albums of words, as the machine left them', () => {
    expect(wordsOnly(p(), now)).toBe(true); expect(wordsOnly(p({ designState: 'done', media: [{ url: 'x' }], designSpec: { text: { title: 'a' } } }), now)).toBe(true);
    for (const o of [{ status: 'scheduled' }, { stage: 'ready' }, { writerName: 'Diễm' }, { approvedAt: soon }, { reviewRequestedAt: soon }, { scheduledAt: '2027-01-02T05:00:00Z' }, { media: [{ url: 'x' }] }, { designSpec: { text: {}, promo: {} } }, { designSpec: { text: {}, redo: 1 } }]) expect(wordsOnly(p(o), now)).toBe(false);
  });
  it('a free one gives way to the shop\'s file until somebody has it in hand', () => {
    expect(freeDraft(p({ media: [{ url: 'x' }], designSpec: { free: 1 } }), now)).toBe(true);
    for (const o of [{ designSpec: {} }, { designSpec: { free: 1, pickedBy: 'team' } }, { designSpec: { free: 1 }, designerName: 'A' }, { designSpec: { free: 1 }, approvedAt: soon }]) expect(freeDraft(p(o), now)).toBe(false);
  });
  it('its files go when the post has been out a month or is no more, and the row stays', () => {
    const a = (id: string, postId: string | null, age: number) => ({ id, status: 'free', createdAt: new Date(now.getTime() - age * 86_400_000), usedAt: null, purgedAt: null, postId, source: 'free' });
    const post = (id: string, status: string, ago: number) => ({ id, status, postedAt: status === 'posted' ? new Date(now.getTime() - ago * 86_400_000) : null, updatedAt: now });
    expect(purgePlan([a('old', 'p1', 50), a('fresh', 'p2', 50), a('wait', 'p3', 50), a('gone', 'p9', 10), a('new', null, 1)], [post('p1', 'posted', 40), post('p2', 'posted', 5), post('p3', 'draft', 0)], now)).toEqual([{ id: 'old', drop: false }, { id: 'gone', drop: false }]);
  });
});

const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const entry = (o: Record<string, unknown> = {}) => ({ day, topic: 'Gel và bột', detail: 'Chủ đề: Kiến thức và mẹo · Mục tiêu: Niềm tin', format: 'Ảnh', pillar: 'tips', air: ['facebook'], postId: null, ...o });
const user = (o: Record<string, unknown> = {}) => ({ userId: 'u', role: UserRole.SUPER_ADMIN, tenantId: 'A', ...o }) as never;
function make(o: { assets?: Record<string, unknown>[]; found?: Record<string, unknown>[]; entry?: Record<string, unknown>; enabled?: boolean; posts?: Record<string, unknown>[]; channels?: string[] } = {}) {
  const sheets = { [day]: entry(o.entry) }; const updates: Record<string, unknown>[] = []; const saved: Record<string, unknown>[] = []; const log: Record<string, unknown>[] = []; const wheres: Record<string, unknown>[] = [];
  const db = {
    setting: { findFirst: jest.fn(async (a: { where: Record<string, string> }) => { wheres.push(a.where); return a.where.key === `plan_sheet:${day.slice(0, 7)}` || a.where.key.endsWith(`:${day.slice(0, 7)}`) ? { id: 's', value: sheets } : null; }), findUnique: jest.fn(async () => null), update: jest.fn(), create: jest.fn(), upsert: jest.fn(async (a: Record<string, unknown>) => { updates.push(a); }) },
    scheduledPost: { findMany: jest.fn(async () => o.posts ?? []), findFirst: jest.fn(async () => null), updateMany: jest.fn(async (a: Record<string, unknown>) => { updates.push(a); return { count: 1 }; }), deleteMany: jest.fn() },
    autopilotAsset: { findMany: jest.fn(async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); return o.assets ?? []; }), count: jest.fn(async () => 0), updateMany: jest.fn(async () => ({ count: 1 })) },
    tenant: { findUnique: jest.fn(async () => ({ name: 'Shop', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL', status: 'ACTIVE' })) }, service: { findMany: jest.fn(async () => []) }, auditLog: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null), count: jest.fn(async () => 0) },
  };
  const publisher = { save: jest.fn(async (_u: unknown, b: Record<string, unknown>) => { saved.push(b); return { id: String(b.id ?? 'new') }; }), kitForTenant: jest.fn(async () => null), autoChannels: jest.fn(async () => ({ channels: o.channels ?? ['facebook', 'google'], skipped: [] })) };
  const free = { find: jest.fn(async () => o.found ?? []), available: () => true, enabled: jest.fn(async () => o.enabled !== false) };
  const svc = new PlanDraftService(db as never, publisher as never, { log: jest.fn(async (a: Record<string, unknown>) => { log.push(a); }) } as never, undefined, undefined, free as never);
  return { svc, db, free, saved, updates, log, wheres, draft: (into: string | null = null, only = false) => (svc as unknown as { draftFor: (...a: unknown[]) => Promise<{ created: boolean }> }).draftFor('A', day, user(), null, false, null, into, only) };
}
const stock = (id: string, o: Record<string, unknown> = {}) => ({ id, url: `https://files.x/${id}.jpg`, mediaType: 'photo', posterUrl: null, category: 'result', subject: 'móng gel', quality: 8, flags: [], faceOk: false, createdAt: new Date(), createdBy: 'Lumio · pexels · A', ...o });
const own = (id: string, o: Record<string, unknown> = {}) => stock(id, { createdBy: 'bin', ...o });

describe('the draft of a day', () => {
  it('no file in the library → free pictures, marked, kept off Google, and the note says they are not the shop\'s', async () => {
    const m = make({ found: [stock('f1'), stock('f2'), stock('f3')] }); await m.draft();
    expect(m.free.find).toHaveBeenCalledWith('A', expect.objectContaining({ trade: 'NAIL', topic: 'Gel và bột', slot: 'tips', video: false }));
    expect((m.saved[0].media as unknown[]).length).toBe(3); expect(m.saved[0].channels).toEqual(['facebook']); expect(m.saved[0].teamNote).toMatch(/nguồn miễn phí \(Pexels\).*KHÔNG phải ảnh của tiệm/s);
    expect(m.updates.some((u) => ((u.data as Record<string, Record<string, unknown>>)?.designSpec)?.free === 1)).toBe(true);
    expect(m.log.find((l) => l.action === 'content.plan_free_media')).toMatchObject({ tenantId: 'A', resourceId: 'new' });
  });
  it('the shop\'s own file of the right kind always comes first', async () => {
    const m = make({ assets: [own('mine', { category: 'process' }), own('mine2', { category: 'result' })], found: [stock('f1')] }); await m.draft();
    expect(JSON.stringify(m.saved[0].media)).toMatch(/mine/); expect(m.free.find).not.toHaveBeenCalled();
  });
  it('a shop with Google alone keeps it', async () => { const m = make({ found: [stock('f1')], channels: ['google'] }); await m.draft(); expect(m.saved[0].channels).toEqual(['google']); });
  it('made again for a picture and none found → the post is left exactly as it was', async () => {
    const m = make({ entry: { postId: 'p1' } }); expect((await m.draft('p1', true)).created).toBe(false); expect(m.saved).toHaveLength(0); expect(m.updates).toHaveLength(0);
  });
});

describe('the clock, and who may switch it', () => {
  const waiting = (id: string, tenantId: string, o: Record<string, unknown> = {}) => ({ id, tenantId, status: 'draft', stage: 'writing', media: [], designState: null, scheduledAt: new Date(Date.now() + 5 * 86_400_000), createdAt: new Date(), updatedAt: new Date(), message: 'x', designSpec: null, ...o });
  const shop = (m: ReturnType<typeof make>) => { const calls: [string, string][] = []; (m.svc as unknown as { freeOne: unknown }).freeOne = jest.fn(async (t: string, p: { id: string }) => { calls.push([t, p.id]); return true; }); return calls; };
  it('each post is made under its own shop; a shop that is off, and a post in somebody\'s hands, are left alone', async () => {
    const m = make({ posts: [waiting('a1', 'A'), waiting('b1', 'B'), waiting('b2', 'B', { writerName: 'Diễm' }), waiting('c1', 'C')] }); m.free.enabled.mockImplementation((async (t: string) => t !== 'B') as never);
    const calls = shop(m); expect(await m.svc.fillFromFree()).toBe(2); expect(calls).toEqual([['A', 'a1'], ['C', 'c1']]);
  });
  it('a few a pass; nothing once the day\'s ceiling is reached', async () => {
    const m = make({ posts: Array.from({ length: 9 }, (_x, i) => waiting(`p${i}`, `T${i}`)) }); shop(m); expect(await m.svc.fillFromFree()).toBe(FREE_A_PASS);
    m.db.auditLog.findMany.mockResolvedValue(Array.from({ length: FREE_A_DAY }, () => ({ tenantId: 'Z' })) as never); expect(await m.svc.fillFromFree()).toBe(0);
  });
  it('only Lumio\'s team switches it, for the token\'s shop', async () => {
    const m = make(); await expect(m.svc.setFree(user({ role: UserRole.SALON_ADMIN }), { enabled: false })).rejects.toBeInstanceOf(ForbiddenException);
    await m.svc.setFree(user({ role: UserRole.SALON_ADMIN, supportSession: true, tenantId: 'B' }), { enabled: false });
    expect(m.updates[0]).toMatchObject({ where: { tenantId_key: { tenantId: 'B', key: 'plan_free_media' } }, update: { value: { enabled: false } } });
  });
});

describe('fetching', () => {
  const env = { ...process.env }; const real = global.fetch; afterEach(() => { process.env = { ...env }; global.fetch = real; clearFreeCache(); });
  it('no key → nothing is asked of anybody', async () => {
    delete process.env.PEXELS_API_KEY; delete process.env.PIXABAY_API_KEY; const f = jest.fn(); global.fetch = f as never;
    expect(await new FreeMediaService({} as never, {} as never).find('A', { trade: 'NAIL', brief: 'nail salon', market: 'US', topic: 't', detail: '', slot: null, day, video: false, want: 1 })).toEqual([]); expect(f).not.toHaveBeenCalled();
  });
  it('reads this shop\'s rows by its id, and of the others only the library\'s own numbers; with nobody to look at them, uses none', async () => {
    process.env.PEXELS_API_KEY = 'k'; delete process.env.PIXABAY_API_KEY; /* the build server has the real one: this test read it, failed there and held the API back (02/01/2027) */ delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; const asked: { where: Record<string, unknown>; select: unknown }[] = []; const create = jest.fn();
    global.fetch = jest.fn(async (u: string) => (String(u).includes('api.pexels.com') ? { ok: true, json: async () => ({ photos: [{ id: 7, width: 3000, height: 4000, src: { medium: 'https://images.pexels.com/m.jpg', large2x: 'https://images.pexels.com/l.jpg' } }] }) } : { ok: true, headers: new Map([['content-type', 'image/jpeg']]), arrayBuffer: async () => new ArrayBuffer(10) })) as never;
    const db = { setting: { findFirst: async () => null }, autopilotAsset: { findMany: jest.fn(async (a: never) => { asked.push(a); return []; }), create } };
    expect(await new FreeMediaService(db as never, { uploadFile: jest.fn() } as never).find('A', { trade: 'NAIL', brief: 'nail salon', market: 'US', topic: 't', detail: '', slot: null, day, video: false, want: 1 })).toEqual([]);
    expect(asked[0].where.tenantId).toBe('A'); expect(asked[1].where.tenantId).toEqual({ not: 'A' }); expect(asked[1].select).toEqual({ sourceRef: true }); expect(create).not.toHaveBeenCalled();
  });
});
