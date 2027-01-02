/** rt770 — how long a reel runs, and where its further files come from. */
import { PlanDraftService } from './plan-draft.service';
import { reelFiles, reelLength } from './reel-length';

describe('the length of a reel', () => {
  it('an offer, an invitation, a holiday: short; work: longer; something told: longest', () => {
    for (const slot of ['offer', 'book'] as const) expect(reelLength({ slot })).toBe('short'); for (const slot of ['result', 'hero', 'new', 'review', 'engage'] as const) expect(reelLength({ slot })).toBe('show'); for (const slot of ['process', 'faq', 'tips', 'home', 'problem', 'brand', 'team', 'space'] as const) expect(reelLength({ slot })).toBe('tell');
    expect(reelLength({ slot: 'process', occasion: 'tet' })).toBe('short'); expect(reelLength({ slot: 'process', promo: true })).toBe('short'); expect(reelLength({ slot: 'problem', story: { kind: 'ba', lines: ['a', 'b'] } })).toBe('show');
    expect(reelLength({ story: { kind: 'steps', lines: ['a', 'b'] } })).toBe('tell'); expect(reelLength({ category: 'team' })).toBe('tell'); expect(reelLength({ category: 'result' })).toBe('show'); expect(reelLength({})).toBe('show');
  });
  it('a thin library is not emptied for it', () => { expect(reelFiles('tell', { clips: 4, photos: 6 })).toEqual({ clips: 3, photos: 3 }); expect(reelFiles('tell', { clips: 9, photos: 20 })).toEqual({ clips: 4, photos: 5 }); expect(reelFiles('short', { clips: 90, photos: 200 })).toEqual({ clips: 3, photos: 3 }); });
});

describe('a reel cut from one file takes more of its own shop\'s', () => {
  type R = Record<string, unknown>; const day = '2027-01-17';
  const file = (id: string, tenantId: string, x: R = {}): R => ({ id, tenantId, url: `https://cdn/${id}.mp4`, posterUrl: null, mediaType: 'video', category: 'process', subject: id, quality: 80, flags: [], faceOk: true, createdAt: new Date('2026-12-30T00:00:00Z'), framing: null, status: 'ready', purgedAt: null, ...x });
  const world = (teamNote = 'Bài nháp tự tạo từ Plan tháng: "x".', posts: R[] = []) => {
    const files = [file('a1', 'A'), file('a2', 'A'), file('a3', 'A'), file('a4', 'A'), file('b1', 'B'), file('b2', 'B'), file('ar', 'A', { category: 'result' }), file('ap', 'A', { mediaType: 'photo', url: 'https://cdn/ap.jpg' })]; const asked: unknown[] = [];
    const own = (rows: R[], where: R) => { asked.push(where.tenantId); return rows.filter((r) => r.tenantId === where.tenantId); };
    const db = { scheduledPost: { findFirst: async ({ where }: { where: R }) => (own([{ id: 'p', tenantId: 'A', teamNote }], where)[0] ?? null), findMany: async ({ where }: { where: R }) => own(posts, where) }, autopilotAsset: { findMany: async ({ where }: { where: R }) => own(files, where) } };
    const s = Object.assign(Object.create(PlanDraftService.prototype) as PlanDraftService, { prisma: db }); Object.defineProperty(s, 'db', { value: db }); Object.assign(s, { info: async () => ({ industry: 'NAIL', market: 'US', lang: 'en', name: 'A', tz: 'UTC' }) });
    const e = { day, pillar: 'education', topic: 'How a gel set is made', detail: 'Mục tiêu: Cho thấy quy trình. Cần thể hiện: quy trình làm', mediaUrl: '', air: [], format: 'video', postId: 'p', updatedAt: null, updatedBy: null };
    const go = (x: R = {}, entry: R = {}, have: R[] = [files[0]]) => (s as unknown as { moreFor: (...a: unknown[]) => Promise<R[]> }).moreFor('A', { id: 'p', tenantId: 'A', designSpec: { kind: 'reel', ...x } }, { ...e, ...entry }, day, have); return { go, asked, files };
  };
  it('two more of the same folder and kind; never another shop\'s, never one waiting in another post', async () => {
    const w = world(undefined, [{ tenantId: 'A', status: 'draft', scheduledAt: new Date(Date.now() + 86_400_000), media: [{ url: 'https://cdn/a2.mp4' }], assetIds: [] }]); const got = (await w.go()).map((r) => r.id).sort(); expect(got).toEqual(['a3', 'a4']); expect(new Set(w.asked)).toEqual(new Set(['A']));
  });
  it('not for files the staff chose, a free library\'s, an agreed offer, another day\'s post, or a reel that has three', async () => {
    expect(await world('Bài làm theo yêu cầu của nhân viên').go()).toEqual([]); expect(await world().go({ free: 1 })).toEqual([]); expect(await world().go({}, { postId: 'other' })).toEqual([]); const w = world(); expect(await w.go({}, {}, w.files.slice(0, 3))).toEqual([]);
  });
});
