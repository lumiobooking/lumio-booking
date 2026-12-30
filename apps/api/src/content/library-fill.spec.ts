/** rt739 — files arrive after the plan: the empty days are made by themselves, once, for the right shop, without touching a person's work. */
import { FILL_A_PASS, hourIn, mayFill, stillArriving, wordsTouched } from './library-fill';
import { PlanDraftService } from './plan-draft.service';

const NOW = new Date(); const min = (n: number) => new Date(NOW.getTime() + n * 60_000);
const dayOf = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString().slice(0, 10);

describe('rt739 — when the machine may go back to a post', () => {
  const bare = { status: 'draft', stage: 'writing', media: [], designState: null, writerName: null, designerName: null, scheduledAt: min(3000) };
  it('words only, nobody on it, far enough ahead', () => { expect(mayFill(bare, NOW)).toBe(true); });
  it.each([
    ['has a picture', { media: [{ url: 'x' }] }], ['is being drawn', { designState: 'todo' }], ['a person skipped the design', { designState: 'skipped' }], ['a designer has it', { designerName: 'Lan' }],
    ['a writer has it', { writerName: 'Lan' }], ['was sent on', { stage: 'review' }], ['is on the calendar', { status: 'scheduled' }], ['goes out soon', { scheduledAt: min(30) }],
  ])('not when it %s', (_n, o) => { expect(mayFill({ ...bare, ...o }, NOW)).toBe(false); });
  it('waits while the shop is still sending or the files are being read, but not for ever', () => {
    expect(stillArriving([{ createdAt: min(-1), readAt: min(0) }], NOW)).toBe(true); expect(stillArriving([{ createdAt: min(-12), readAt: null }], NOW)).toBe(true);
    expect(stillArriving([{ createdAt: min(-12), readAt: min(-11) }], NOW)).toBe(false); expect(stillArriving([{ createdAt: min(-45), readAt: null }], NOW)).toBe(false);
  });
  it('knows words a person changed, and the hour on the shop\'s clock', () => {
    expect(wordsTouched({ createdAt: min(-600), updatedAt: min(-599) })).toBe(false); expect(wordsTouched({ createdAt: min(-600), updatedAt: min(-60) })).toBe(true);
    expect(hourIn('2027-01-05T03:30:00Z', 'Asia/Ho_Chi_Minh')).toBe('10:30');
  });
});

type R = Record<string, unknown>;
/** two shops in one database; every read is answered by its own `where` */
const world = (o: { assets?: R[]; posts?: R[]; days?: number; filledToday?: number } = {}) => {
  const n = o.days ?? 3; const wheres: R[] = []; const saved: R[] = []; const logged: R[] = []; const updates: R[] = [];
  const asset = (id: string, tenantId: string, x: R = {}): R => ({ id, tenantId, url: `https://cdn/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: `set ${id}`, quality: 8, flags: [], faceOk: true, createdAt: min(-60), readAt: min(-59), updatedAt: min(-59), framing: null, status: 'ready', ...x });
  const assets = o.assets ?? Array.from({ length: 12 }, (_, i) => asset(`a${i}`, 'A'));
  const posts = o.posts ?? Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, tenantId: 'A', status: 'draft', stage: 'writing', media: [], assetIds: [], designState: null, writerName: null, designerName: null, scheduledAt: new Date(`${dayOf(i + 2)}T17:00:00Z`), createdAt: min(-600), updatedAt: min(-600), message: 'machine words', teamNote: '' }));
  const sheet: R = {}; for (let i = 0; i < n; i += 1) { const d = dayOf(i + 2); sheet[d] = { day: d, topic: 'Real results', detail: 'Chủ đề: Hình ảnh kết quả thực tế · Mục tiêu: Niềm tin', format: 'Ảnh', pillar: 'showcase', air: [], postId: `p${i + 1}` }; }
  const see = (w: R) => { wheres.push(w); return w; };
  const prisma = {
    tenant: { findUnique: async ({ where }: { where: R }) => { see({ tenantId: where.id }); return { name: 'Shop', status: 'ACTIVE', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL' }; } },
    setting: { findFirst: async ({ where }: { where: { tenantId: string; key: string } }) => { see(where); if (!/content_plan_sheet/.test(where.key)) return null; const m = where.key.slice(-7); return { value: Object.fromEntries(Object.entries(sheet).filter(([d]) => d.startsWith(m))) }; }, findUnique: async ({ where }: { where: { tenantId_key?: { tenantId: string } } }) => { see({ tenantId: where.tenantId_key?.tenantId }); return null; }, findMany: async () => [], upsert: async () => null, create: async () => null, update: async () => null },
    service: { findMany: async ({ where }: { where: R }) => { see(where); return []; } },
    auditLog: { count: async ({ where }: { where: R }) => { see(where); return o.filledToday ?? 0; }, findMany: async () => [] },
    autopilotAsset: { findMany: async ({ where, distinct }: { where: R; distinct?: unknown }) => {
      if (distinct) return [...new Set(assets.filter((a) => a.status === 'ready').map((a) => a.tenantId))].map((tenantId) => ({ tenantId }));
      see(where); const ids = (where.id as { in?: string[] })?.in; const from = (where.createdAt as { gte?: Date })?.gte;
      return assets.filter((a) => a.tenantId === where.tenantId && (!where.status || a.status === where.status) && (!ids || ids.includes(String(a.id))) && (!from || (a.createdAt as Date) >= from));
    } },
    scheduledPost: {
      findMany: async ({ where }: { where: R }) => { see(where); const ids = (where.id as { in?: string[]; not?: string }); return posts.filter((p) => p.tenantId === where.tenantId && (!ids?.in || ids.in.includes(String(p.id))) && p.id !== ids?.not); },
      findFirst: async ({ where }: { where: R }) => { see(where); return posts.find((p) => p.id === where.id && p.tenantId === where.tenantId) ?? null; },
      updateMany: async (a: { where: R; data: R }) => { see(a.where); updates.push(a); const p = posts.find((x) => x.id === a.where.id); if (p) Object.assign(p, a.data); return { count: 1 }; }, deleteMany: async () => ({ count: 1 }),
    },
  };
  const publisher = { kitForTenant: async () => null, save: async (_w: unknown, b: R) => { saved.push(b); const p = posts.find((x) => x.id === b.id); if (p) Object.assign(p, { media: b.media, message: b.message }); return { id: b.id ?? 'new' }; } };
  const svc = new PlanDraftService(prisma as never, publisher as never, { log: async (x: R) => { logged.push(x); } } as never);
  return { svc, wheres, saved, logged, updates, posts, asset };
};

describe('rt739 — files arrive, the empty days are made', () => {
  it('each waiting post gets pictures and goes to the designer: same post, same hour, no file twice', async () => {
    const w = world(); const r = await w.svc.fillFromLibrary(null);
    expect(r).toEqual({ made: 3, later: [] }); expect(w.saved.map((s) => s.id)).toEqual(['p1', 'p2', 'p3']);
    for (const s of w.saved) { expect((s.media as unknown[]).length).toBeGreaterThan(0); expect(String(s.scheduledAt)).toMatch(/T1[12]:00$/); expect(String(s.teamNote)).toContain('Kho vừa có file mới'); expect(s.status).toBe('draft'); }
    const urls = w.saved.flatMap((s) => (s.media as { url: string }[]).map((m) => m.url)); expect(new Set(urls).size).toBe(urls.length);
    expect(w.updates.filter((u) => (u.data as R).designState === 'todo')).toHaveLength(3); expect(w.logged.filter((l) => l.action === 'content.plan_draft_filled' && l.tenantId === 'A')).toHaveLength(3);
  });
  it('a second look finds nothing left to do', async () => { const w = world(); await w.svc.fillFromLibrary(null); const n = w.saved.length; expect((await w.svc.fillFromLibrary(null)).made).toBe(0); expect(w.saved).toHaveLength(n); });
  it('words a person changed stay', async () => { const w = world({ days: 1 }); Object.assign(w.posts[0], { message: 'Lan wrote this', updatedAt: min(-10) }); await w.svc.fillFromLibrary(null); expect(String(w.saved[0].message)).toContain('Lan wrote this'); });
  it('while the shop is still sending it waits, and comes back', async () => {
    const w = world(); const late = w.asset('late', 'A', { createdAt: new Date(), readAt: null, status: 'new' });
    const v = world({ assets: [w.asset('a0', 'A'), late] }); expect(await v.svc.fillFromLibrary(null)).toEqual({ made: 0, later: ['A'] }); expect(v.saved).toHaveLength(0);
  });
  it('a pass and a day are bounded; what is left is kept for the next pass', async () => {
    const many = { days: 7, assets: Array.from({ length: 60 }, (_, i) => world().asset(`a${i}`, 'A')) };
    expect(await world(many).svc.fillFromLibrary(null)).toEqual({ made: FILL_A_PASS, later: ['A'] }); expect((await world({ ...many, filledToday: 14 }).svc.fillFromLibrary(null)).made).toBe(0);
  });
  it('one shop\'s files never fill another shop\'s post, and every read names the shop', async () => {
    const w = world({ assets: [world().asset('b1', 'B')] }); const r = await w.svc.fillFromLibrary(null);
    expect(r.made).toBe(0); expect(w.saved).toHaveLength(0);
    const x = world({ assets: [world().asset('b1', 'B'), ...Array.from({ length: 12 }, (_, i) => world().asset(`a${i}`, 'A'))] }); await x.svc.fillFromLibrary(null);
    expect(x.saved.flatMap((s) => (s.media as { url: string }[]).map((m) => m.url)).join()).not.toContain('b1'); expect(x.wheres.every((q) => q.tenantId === 'A' || q.tenantId === 'B')).toBe(true);
  });
  it('nothing in the library: nothing is asked of anybody', async () => { const w = world({ assets: [] }); expect(await w.svc.fillFromLibrary(null)).toEqual({ made: 0, later: [] }); expect(w.wheres).toHaveLength(0); });
});
