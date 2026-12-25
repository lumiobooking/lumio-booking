/**
 * rt648 — OLD AND NEW IN THE LIBRARY. What must hold on the plan's path:
 *  • a file that went out in a post is not picked again (it used to be, the day after it was posted);
 *  • after REUSE_AFTER_DAYS it may be used once more, but only when nothing unused fits, and never two in one week;
 *  • between two files that fit a day equally, the one the shop has just sent goes first;
 *  • all of it reads the token's tenant only.
 */
import { pickBin, isFresh, sameSubject, subjectKey, FRESH_DAYS, REUSE_AFTER_DAYS, type BinItem } from './plan-draft';
import { foldersFor } from './plan-folders';
import { PlanDraftService } from './plan-draft.service';

const NOW = new Date('2027-01-10T12:00:00Z');
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const item = (id: string, o: Partial<BinItem> = {}): BinItem => ({ id, url: `https://cdn/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: 'french tips', quality: 70, flags: [], faceOk: true, createdAt: ago(40), ...o });
const defs = foldersFor('NAIL');
const day = { day: '2027-01-15', pillar: 'showcase', topic: 'Bộ màu mới', detail: 'Chủ đề: Hình ảnh kết quả thực tế · Mục tiêu: Niềm tin', format: 'Ảnh' };

describe('rt648 — the picker tells old from new', () => {
  it('"new" is the last two weeks', () => {
    expect(isFresh({ createdAt: ago(FRESH_DAYS - 1) }, NOW)).toBe(true);
    expect(isFresh({ createdAt: ago(FRESH_DAYS + 1) }, NOW)).toBe(false);
  });
  it('of two files that fit equally, the newly sent one goes first — even when the older one scores higher', () => {
    const old = item('old', { quality: 95 }); const fresh = item('new', { quality: 60, createdAt: ago(2) });
    expect(pickBin([old, fresh], day, new Set(), defs, { now: NOW })[0].id).toBe('new');
  });
  it('but a new file from the wrong folder does not jump ahead of the day\'s own folder', () => {
    const own = item('own'); const other = item('space', { category: 'interior', createdAt: ago(1) });
    expect(pickBin([other, own], { ...day, detail: 'Chủ đề: Dịch vụ nổi bật · Mục tiêu: Tạo nhu cầu' }, new Set(), defs, { now: NOW })[0].id).toBe('own');
  });
  it('a file already shown comes after every file never shown, a stand-in folder\'s included', () => {
    const shown = item('shown', { quality: 99 }); const standIn = item('proc', { category: 'process', quality: 40 });
    const e = { ...day, detail: 'Chủ đề: Dịch vụ nổi bật · Mục tiêu: Tạo nhu cầu' }; // Thành phẩm, stand-in Quá trình
    expect(pickBin([shown, standIn], e, new Set(), defs, { now: NOW, again: new Set([shown.url]) })[0].id).toBe('proc');
    expect(pickBin([shown], e, new Set(), defs, { now: NOW, again: new Set([shown.url]) })[0].id).toBe('shown');
  });
});

describe('rt649 — not the same set twice running', () => {
  it('two descriptions of one set read as the same; two different sets do not', () => {
    expect(sameSubject(subjectKey('Pink chrome almond nails with gold flakes'), subjectKey('pink chrome almond nails, gold flakes, close up'))).toBe(true);
    expect(sameSubject(subjectKey('Pink chrome almond nails with gold flakes'), subjectKey('White french tips on short square nails'))).toBe(false);
    expect(sameSubject(subjectKey('nails'), subjectKey('nails'))).toBe(false); // one filler word says nothing
  });
  it('a set the recent posts already showed goes after one they did not, when both fit the day', () => {
    const shownSet = item('again', { subject: 'pink chrome almond nails gold flakes', quality: 95 });
    const other = item('other', { subject: 'white french tips short square', quality: 60 });
    expect(pickBin([shownSet, other], day, new Set(), defs, { now: NOW, recent: ['Pink chrome almond nails with gold flakes'] })[0].id).toBe('other');
    expect(pickBin([shownSet, other], day, new Set(), defs, { now: NOW })[0].id).toBe('again');
  });
  it('but it is still used when it is all there is', () => {
    const only = item('again', { subject: 'pink chrome almond nails gold flakes' });
    expect(pickBin([only], day, new Set(), defs, { now: NOW, recent: ['pink chrome almond nails gold flakes'] })[0].id).toBe('again');
  });
});

const user = (tenantId: string) => ({ userId: 'u', email: 'team@lumio', tenantId, role: 'SALON_ADMIN', supportSession: true }) as never;
const sheetKey = /content_plan_sheet/;
const make = (o: { posts: Record<string, unknown>[]; assets: BinItem[]; sheet?: Record<string, unknown> }) => {
  const wheres: Record<string, unknown>[] = [];
  const saved: Record<string, unknown>[] = [];
  const prisma = {
    setting: {
      findFirst: jest.fn(async (a: { where: { tenantId: string; key: string } }) => { wheres.push(a.where); return sheetKey.test(a.where.key) && o.sheet && a.where.key.endsWith(':2027-01') ? { value: o.sheet } : null; }),
      update: jest.fn(async () => null), create: jest.fn(async () => null), upsert: jest.fn(async () => null), findMany: jest.fn(async () => []),
    },
    scheduledPost: {
      findMany: jest.fn(async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); return o.posts; }),
      findFirst: jest.fn(async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); return null; }),
      updateMany: jest.fn(async () => ({ count: 1 })), deleteMany: jest.fn(async () => ({ count: 1 })),
    },
    autopilotAsset: {
      findMany: jest.fn(async (a: { where: Record<string, unknown> }) => { wheres.push(a.where); const ids = (a.where.id as { in?: string[] } | undefined)?.in; return ids ? o.assets.filter((x) => ids.includes(x.id)) : o.assets; }),
      count: jest.fn(async () => o.assets.length),
    },
    tenant: { findUnique: jest.fn(async () => ({ name: 'Shop', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL' })) },
    service: { findMany: jest.fn(async () => []) },
  };
  const publisher = { save: jest.fn(async (_w: unknown, body: Record<string, unknown>) => { saved.push(body); return { id: 'post-new' }; }), kitForTenant: jest.fn(async () => null) };
  return { svc: new PlanDraftService(prisma as never, publisher as never), wheres, saved, prisma };
};
const posted = (o: { daysAgo: number; assetIds?: string[]; media?: string[]; teamNote?: string; scheduledAt?: string }) => ({
  status: 'posted', postedAt: new Date(Date.now() - o.daysAgo * 86_400_000), scheduledAt: new Date(o.scheduledAt ?? Date.now() - o.daysAgo * 86_400_000),
  assetIds: o.assetIds ?? [], media: (o.media ?? []).map((url) => ({ url })), teamNote: o.teamNote ?? '',
});
const liveItem = (id: string, o: Partial<BinItem> = {}) => item(id, { createdAt: new Date(Date.now() - 40 * 86_400_000), ...o });
const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const sheetFor = (d: string) => ({ [d]: { day: d, topic: 'Real results', detail: 'Chủ đề: Hình ảnh kết quả thực tế · Mục tiêu: Niềm tin', format: 'Ảnh', pillar: 'showcase', air: [] } });
const month = future.slice(0, 7);

describe('rt648 — a post made from the plan remembers what it showed', () => {
  const shownOf = (svc: PlanDraftService, t: string) => (svc as unknown as { shown(t: string): Promise<{ taken: Set<string>; again: Set<string>; reusedDays: string[] }> }).shown(t);

  it('a file posted last week is taken; one posted long ago may be used again; both by asset id and by address', async () => {
    const a = liveItem('a'); const b = liveItem('b');
    const { svc } = make({ assets: [a, b], posts: [posted({ daysAgo: 7, assetIds: ['a'] }), posted({ daysAgo: REUSE_AFTER_DAYS + 5, media: [b.url] })] });
    const s = await shownOf(svc, 't1');
    expect([...s.taken]).toEqual([a.url]);
    expect([...s.again]).toEqual([b.url]);
  });
  it('a file in both an old and a recent post stays taken', async () => {
    const a = liveItem('a');
    const { svc } = make({ assets: [a], posts: [posted({ daysAgo: 3, assetIds: ['a'] }), posted({ daysAgo: 200, assetIds: ['a'] })] });
    const s = await shownOf(svc, 't1');
    expect(s.taken.has(a.url)).toBe(true); expect(s.again.size).toBe(0);
  });
  it('reads the token\'s tenant only', async () => {
    const { svc, wheres } = make({ assets: [liveItem('a')], posts: [posted({ daysAgo: 7, assetIds: ['a'] })] });
    await shownOf(svc, 'tenant-A');
    expect(wheres.length).toBeGreaterThan(1);
    expect(wheres.every((w) => w.tenantId === 'tenant-A')).toBe(true);
  });
});

describe('rt648 — drafting when the library has run dry', () => {
  const run = async (o: Parameters<typeof make>[0]) => {
    const m = make(o);
    (m.prisma.setting.findFirst as jest.Mock).mockImplementation(async (a: { where: { key: string } }) => (sheetKey.test(a.where.key) && a.where.key.endsWith(`:${month}`) ? { value: sheetFor(future) } : null));
    await (m.svc as unknown as { draftFor(t: string, d: string, u: unknown): Promise<unknown> }).draftFor('t1', future, user('t1'));
    return m.saved[0] as { media: { url: string }[]; teamNote: string };
  };
  it('a file shown last week is NOT used again: the draft goes out without a picture and the team is told', async () => {
    const a = liveItem('a');
    const d = await run({ assets: [a], posts: [posted({ daysAgo: 7, assetIds: ['a'] })] });
    expect(d.media).toEqual([]);
    expect(d.teamNote).toContain('Kho chưa có ảnh/clip hợp');
  });
  it('a file shown long ago is used again, and the note says so plainly', async () => {
    const a = liveItem('a');
    const d = await run({ assets: [a], posts: [posted({ daysAgo: REUSE_AFTER_DAYS + 10, assetIds: ['a'] })] });
    expect(d.media.map((m) => m.url)).toEqual([a.url]);
    expect(d.teamNote).toContain('DÙNG LẠI');
  });
  it('but not when another reused post already sits in the same week', async () => {
    const a = liveItem('a');
    const near = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const d = await run({ assets: [a], posts: [posted({ daysAgo: REUSE_AFTER_DAYS + 10, assetIds: ['a'] }), { status: 'scheduled', scheduledAt: new Date(near), postedAt: null, assetIds: [], media: [], teamNote: 'x DÙNG LẠI: bài này dựng từ ảnh/clip đã đăng y' }] });
    expect(d.media).toEqual([]);
    expect(d.teamNote).not.toContain('DÙNG LẠI');
  });
  it('an unused file always wins over a reusable one', async () => {
    const a = liveItem('a', { quality: 99 }); const b = liveItem('b', { quality: 10 });
    const d = await run({ assets: [a, b], posts: [posted({ daysAgo: REUSE_AFTER_DAYS + 10, assetIds: ['a'] })] });
    expect(d.media.map((m) => m.url)).toEqual([b.url]);
    expect(d.teamNote).not.toContain('DÙNG LẠI');
  });
});
