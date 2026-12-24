import { PlanDraftService } from './plan-draft.service';
import { UserRole } from '@prisma/client';

/** rt602 — "Thiết kế lại": the same photos, drawn again by today's rules. A tiny table that honours `where` stands in for the database. */
describe('rt602 — a plan post can be designed again', () => {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  function make(over: Record<string, unknown> = {}) {
    const entry = (postId: string, topic: string) => ({ [day]: { day, pillar: 'showcase', topic, detail: 'Chủ đề: Hình ảnh kết quả thực tế · Mục tiêu: Niềm tin', mediaUrl: '', air: ['facebook', 'google'], format: 'photo', postId, updatedAt: null, updatedBy: null } });
    const settings = [
      { id: 's-a', tenantId: 'tenant-a', key: `content_plan_sheet:${month}`, value: entry('post-a', 'Christmas nails') },
      { id: 's-b', tenantId: 'tenant-b', key: `content_plan_sheet:${month}`, value: entry('post-b', 'Bài của B') },
    ];
    const posts = [
      { id: 'post-a', tenantId: 'tenant-a', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'x', channels: ['facebook'], designState: 'done', assetIds: ['a1', 'a2'], media: [{ url: 'https://m/old-cover.jpg', kind: 'image' }, { url: 'https://m/a2-cut.jpg', kind: 'image' }], designSpec: { kind: 'photo', headline: 'Christmas nails', assetIds: ['a1', 'a2'], cover: 'https://m/old-cover.jpg', sized: { wide: ['https://m/old-wide.jpg'] }, ...over } },
      { id: 'post-b', tenantId: 'tenant-b', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'y', channels: ['facebook'], designState: 'done', assetIds: ['b1'], media: [{ url: 'https://m/b-cover.jpg', kind: 'image' }], designSpec: { kind: 'photo', headline: 'B', assetIds: ['b1'] } },
    ] as Record<string, unknown>[];
    const assets = [
      { id: 'a1', tenantId: 'tenant-a', url: 'https://m/a1.jpg', mediaType: 'photo', category: 'result', framing: null, purgedAt: null, status: 'used' },
      { id: 'a2', tenantId: 'tenant-a', url: 'https://m/a2.jpg', mediaType: 'photo', category: 'result', framing: null, purgedAt: null, status: 'used' },
      { id: 'b1', tenantId: 'tenant-b', url: 'https://m/b1.jpg', mediaType: 'photo', category: 'result', framing: null, purgedAt: null, status: 'used' },
    ];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? ((v as { in: unknown[] }).in).includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({
      findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)),
      findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find((r) => r.id === where.id) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const m = rows.filter(hit(where)); m.forEach((r) => Object.assign(r, data)); return { count: m.length }; },
    });
    const db = { setting: table(settings), scheduledPost: table(posts), autopilotAsset: table(assets), tenant: table([{ id: 'tenant-a', name: 'Lux Nail Spa', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }, { id: 'tenant-b', name: 'B', timezone: 'UTC', market: 'VN', businessType: 'NAIL_SALON' }]) };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = new PlanDraftService(db as never, { kitForTenant: async () => null } as never, audit as never);
    const team = (tenantId: string) => ({ userId: 'u', role: UserRole.SUPER_ADMIN, tenantId } as never);
    return { svc, posts, team, audit };
  }

  it('rt617: every "design again" offers looks the post did not have the time before', async () => {
    const { svc, posts, team } = make();
    const looks = () => ((posts[0].designSpec as { options?: { recipe: string }[] }).options ?? []).map((o) => o.recipe);
    await svc.redesign(team('tenant-a'), day); const first = looks();
    await svc.redesign(team('tenant-a'), day); const second = looks();
    await svc.redesign(team('tenant-a'), day); const third = looks();
    expect(first).toHaveLength(3); expect(second).toHaveLength(3);
    expect(second.filter((k) => first.includes(k))).toEqual([]); expect(third.filter((k) => second.includes(k))).toEqual([]);
    expect((posts[0].designSpec as { redo?: number }).redo).toBe(3);
  });

  it('the draft goes back to the designer with a fresh design by today\'s rules, and keeps its old picture meanwhile', async () => {
    const { svc, posts, team, audit } = make();
    await svc.redesign(team('tenant-a'), day);
    const p = posts[0]; const spec = p.designSpec as Record<string, unknown>;
    expect(p.designState).toBe('todo');
    // the old cover stays until the new one is ready; rt615: the album picture goes back to its original, to be cut (and signed) again
    expect(p.media).toEqual([{ url: 'https://m/old-cover.jpg', kind: 'image' }, { url: 'https://m/a2.jpg', kind: 'image' }]);
    expect(spec).toMatchObject({ kind: 'photo', headline: 'Christmas nails', lang: 'en', assetIds: ['a1', 'a2'] });
    expect(spec.compose).toBeTruthy();
    // the old cover's record and its wide version are not carried into the new design
    expect(spec.cover).toBeUndefined(); expect(spec.sized).toBeUndefined();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a', action: 'content.plan_redesign' }));
  });

  it('a post already out, or drawn by hand, is refused, and nothing changes', async () => {
    for (const status of ['posted', 'publishing']) {
      const { svc, posts, team } = make(); posts[0].status = status; const before = JSON.stringify(posts[0]);
      await expect(svc.redesign(team('tenant-a'), day)).rejects.toThrow();
      expect(JSON.stringify(posts[0])).toBe(before);
    }
    const { svc, posts, team } = make(); posts[0].designSpec = {}; posts[0].assetIds = [];
    await expect(svc.redesign(team('tenant-a'), day)).rejects.toThrow(/không do máy dựng/);
  });

  it('only the Lumio team may ask; a salon owner may not', async () => {
    const { svc } = make();
    await expect(svc.redesign({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: 'tenant-a' } as never, day)).rejects.toThrow();
  });

  it('working in salon A never touches salon B\'s post (tenant isolation)', async () => {
    const { svc, posts, team } = make(); const before = JSON.stringify(posts[1]);
    await svc.redesign(team('tenant-a'), day);
    expect(JSON.stringify(posts[1])).toBe(before);
  });
});

describe('rt603 — "Thiết kế lại" on the one post open on the calendar', () => {
  // the same world as above, reached by post id
  const mk = () => {
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const posts = [
      { id: 'post-a', tenantId: 'tenant-a', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'Christmas nails\nBook now', designState: 'done', assetIds: ['a1'], media: [{ url: 'https://m/old.jpg', kind: 'image' }], designSpec: { kind: 'photo', headline: 'Christmas nails', assetIds: ['a1'] } },
      { id: 'post-a2', tenantId: 'tenant-a', status: 'draft', scheduledAt: new Date(`${day}T18:00:00Z`), message: 'Other', designState: 'done', assetIds: ['a1'], media: [{ url: 'https://m/old2.jpg', kind: 'image' }], designSpec: { kind: 'photo', headline: 'Other', assetIds: ['a1'] } },
      { id: 'post-b', tenantId: 'tenant-b', status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'B', designState: 'done', assetIds: ['b1'], media: [], designSpec: { kind: 'photo', headline: 'B', assetIds: ['b1'] } },
    ] as Record<string, unknown>[];
    const assets = [{ id: 'a1', tenantId: 'tenant-a', mediaType: 'photo', category: 'result', framing: null, purgedAt: null }, { id: 'b1', tenantId: 'tenant-b', mediaType: 'photo', category: 'result', framing: null, purgedAt: null }];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? ((v as { in: unknown[] }).in).includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({
      findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)),
      findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find((r) => r.id === where.id) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const m = rows.filter(hit(where)); m.forEach((r) => Object.assign(r, data)); return { count: m.length }; },
    });
    const db = { setting: table([]), scheduledPost: table(posts), autopilotAsset: table(assets), tenant: table([{ id: 'tenant-a', name: 'Lux', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }, { id: 'tenant-b', name: 'B', timezone: 'UTC', market: 'VN', businessType: 'NAIL_SALON' }]) };
    const svc = new PlanDraftService(db as never, { kitForTenant: async () => null } as never, { log: async () => undefined } as never);
    return { svc, posts, team: (t: string) => ({ userId: 'u', role: UserRole.SUPER_ADMIN, tenantId: t } as never) };
  };

  it('only that post is sent back to the designer — the salon\'s other posts are left as they are', async () => {
    const { svc, posts, team } = mk(); const other = JSON.stringify(posts[1]);
    await svc.redesignPost(team('tenant-a'), 'post-a');
    expect(posts[0].designState).toBe('todo');
    expect((posts[0].designSpec as Record<string, unknown>).lang).toBe('en');
    expect(JSON.stringify(posts[1])).toBe(other);
  });
  it('a post of another salon cannot be reached by its id (tenant isolation)', async () => {
    const { svc, posts, team } = mk(); const before = JSON.stringify(posts[2]);
    await expect(svc.redesignPost(team('tenant-a'), 'post-b')).rejects.toThrow();
    expect(JSON.stringify(posts[2])).toBe(before);
  });
  it('a salon owner cannot use it', async () => {
    const { svc, posts, team } = mk();
    await expect(svc.redesignPost({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: 'tenant-a' } as never, 'post-a')).rejects.toThrow();
  });
  it('rt604: a post already on the calendar can be designed again — it stays scheduled and keeps its old picture meanwhile', async () => {
    const { svc, posts, team } = mk(); posts[0].status = 'scheduled';
    await svc.redesignPost(team('tenant-a'), 'post-a');
    expect(posts[0]).toMatchObject({ status: 'scheduled', designState: 'todo', media: [{ url: 'https://m/old.jpg', kind: 'image' }] });
  });
});
