import { PlanDraftService } from './plan-draft.service';
import { UserRole } from '@prisma/client';
import { REELS_BY_TRADE, woreEdit } from './reel-formats';
import { draftAsk } from './plan-draft';

/** rt701 — "Thiết kế lại toàn bộ" on a reel gives ANOTHER edit every time it is pressed (the CEO pressed it many times and saw the same video). */
describe('rt701 — a reel designed again is never cut the way it just was', () => {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10); const month = day.slice(0, 7);
  function make(clips: number) {
    const ids = Array.from({ length: clips }, (_, i) => `c${i + 1}`);
    const settings = [{ id: 's-a', tenantId: 'tenant-a', key: `content_plan_sheet:${month}`, value: { [day]: { day, pillar: 'showcase', topic: 'Happy New Year', detail: '', mediaUrl: '', air: ['facebook'], format: 'video', postId: 'post-a', updatedAt: null, updatedBy: null } } }];
    const posts = [
      { id: 'post-a', tenantId: 'tenant-a', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'x', channels: ['facebook'], designState: 'done', assetIds: ids, media: [{ url: 'https://m/reel.mp4', kind: 'video' }], designSpec: { kind: 'reel', headline: 'Fresh set', assetIds: ids, reel: 'reveal', cut: 'reveal' } },
      { id: 'post-b', tenantId: 'tenant-b', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'y', channels: ['facebook'], designState: 'done', assetIds: ['b1'], media: [], designSpec: { kind: 'reel', headline: 'B', assetIds: ['b1'], reel: 'reveal' } },
    ] as Record<string, unknown>[];
    const assets = [...ids.map((id) => ({ id, tenantId: 'tenant-a', url: `https://m/${id}.mp4`, mediaType: 'video', category: 'process', framing: null, purgedAt: null, status: 'used' })), { id: 'b1', tenantId: 'tenant-b', url: 'https://m/b1.mp4', mediaType: 'video', category: 'process', framing: null, purgedAt: null, status: 'used' }];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? ((v as { in: unknown[] }).in).includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({
      findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null, findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)),
      findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find((r) => r.id === where.id) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const m = rows.filter(hit(where)); m.forEach((r) => Object.assign(r, data)); return { count: m.length }; },
    });
    const db = { setting: table(settings), scheduledPost: table(posts), autopilotAsset: table(assets), service: table([]), tenant: table([{ id: 'tenant-a', name: 'Lumio Salon', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }, { id: 'tenant-b', name: 'B', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }]) };
    const svc = new PlanDraftService(db as never, { kitForTenant: async () => null } as never, { log: jest.fn(async () => undefined) } as never);
    const team = (tenantId: string) => ({ userId: 'u', role: UserRole.SUPER_ADMIN, tenantId } as never);
    // the page that draws it reports the edit it really cut; here the drawer simply cuts what was asked (a board asked with too few would fall back)
    const drawn = () => { const s = posts[0].designSpec as Record<string, unknown>; posts[0].designSpec = { ...s, cut: s.reel }; posts[0].designState = 'done'; return s; };
    return { svc, posts, team, drawn };
  }

  it('one clip: ten presses in a row, never the same edit twice running, and every edit of the trade comes up — the board too (rt703)', async () => {
    const { svc, posts, team, drawn } = make(1); const seen: string[] = ['reveal'];
    for (let i = 0; i < 10; i += 1) { await svc.redesign(team('tenant-a'), day); const s = drawn(); expect(s.reel).not.toBe(seen[seen.length - 1]); if (s.reel === 'board') expect(Number.isInteger(s.boardTurn)).toBe(true); else expect('boardTurn' in s).toBe(false); expect(s.redo).toBe(i + 1); seen.push(String(s.reel)); }
    expect([...new Set(seen)].sort()).toEqual([...REELS_BY_TRADE.NAIL].sort());
    expect((posts[1].designSpec as { reel: string }).reel).toBe('reveal'); // the other salon's reel is not touched
  });

  it('three clips: the board takes its turn too, with the shop\u2019s next turn through its scenes, and still nothing twice running', async () => {
    const { svc, team, drawn } = make(3); let last = 'reveal'; const turns: number[] = []; const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) { await svc.redesign(team('tenant-a'), day); const s = drawn(); expect(s.reel).not.toBe(last); last = String(s.reel); seen.add(last); if (last === 'board') turns.push(Number(s.boardTurn)); else expect('boardTurn' in s).toBe(false); }
    expect(seen.has('board')).toBe(true); expect(turns.every((t) => Number.isInteger(t) && t >= 0)).toBe(true); expect([...seen].sort()).toEqual([...REELS_BY_TRADE.NAIL].sort());
  });

  it('rt704: every second press is the board, and each board turns to other scenes than the board before', async () => {
    for (const clips of [1, 3]) {
      const { svc, team, drawn } = make(clips); const seen: string[] = []; const turns: number[] = [];
      for (let i = 0; i < 8; i += 1) { await svc.redesign(team('tenant-a'), day); const s = drawn(); seen.push(String(s.reel)); if (s.reel === 'board') turns.push(Number(s.boardTurn)); expect(s.redo).toBe(i + 1); }
      for (let i = 0; i + 1 < seen.length; i += 1) expect([seen[i], seen[i + 1]].filter((f) => f === 'board').length).toBe(1);
      expect(turns.length).toBe(4); expect(new Set(turns.map((t) => t % 5)).size).toBe(4); // 20 scenes, four a board: five rounds — four boards, four different rounds
    }
  });

  it('rt702: a plan reel carries no web link inside the video (one file goes to every channel, TikTok included); a picture post keeps its link', async () => {
    const { svc, team, drawn, posts } = make(3); await svc.redesign(team('tenant-a'), day); const s = drawn();
    expect(s.kind).toBe('reel'); expect(s.link).toBe(''); expect(String(s.salon)).toBe('Lumio Salon');
    const { was: _was, ...made } = posts[0].designSpec as Record<string, unknown>; void _was; // (the old file's address is kept beside the design, not drawn)
    expect(JSON.stringify(made)).not.toMatch(/https?:|lumiobooking/);
  });

  it('what a reel wore is what was really drawn, when the page said so', () => {
    expect(woreEdit({ kind: 'reel', reel: 'board', cut: 'reveal' })).toBe('reveal'); expect(woreEdit({ kind: 'reel', reel: 'beats' })).toBe('beats'); expect(woreEdit({ kind: 'reel', reel: 'beats', cut: 'plain' })).toBe('beats');
    expect(woreEdit({ kind: 'photo', reel: 'beats' })).toBeNull(); expect(woreEdit(null)).toBeNull(); expect(woreEdit({ kind: 'reel', reel: 'nope' })).toBeNull();
  });

  it('the caption writer is told the posting year, and that no other year may be named', () => {
    const ask = draftAsk({ shop: 'Lumio Salon', city: 'Austin', trade: 'nail salon', lang: 'en', topic: 'Happy New Year', brief: '', month: 'January 2027', hasMedia: '' });
    expect(ask).toContain('January 2027'); expect(ask).toMatch(/never any other year/);
    const dated = draftAsk({ shop: 'Lumio Salon', city: 'Austin', trade: 'nail salon', lang: 'en', topic: 'Weekday Special', brief: '', month: 'January 2027', date: 'Thursday, January 7, 2027', hasMedia: 'It will show: red and green Christmas nails.' });
    expect(dated).toContain('It goes out on Thursday, January 7, 2027'); expect(dated).toMatch(/already over by that day/); // rt709
  });
});
