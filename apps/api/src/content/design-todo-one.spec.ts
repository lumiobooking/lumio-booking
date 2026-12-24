import { AutopilotService } from './autopilot.service';
import { UserRole } from '@prisma/client';

/** rt605: "Thiết kế lại" draws ONE post in the presser's browser — the queue can be asked for that post alone, inside its own salon. */
describe('rt605 — the design queue, asked for one post', () => {
  function make() {
    const soon = new Date(Date.now() + 3 * 86_400_000);
    const posts = [
      { id: 'a1', tenantId: 'tenant-a', designState: 'todo', status: 'scheduled', scheduledAt: soon, channels: ['facebook'], media: [{ url: 'https://m/x.jpg', kind: 'image' }], designSpec: { kind: 'photo', assetIds: ['as-a'] } },
      { id: 'a2', tenantId: 'tenant-a', designState: 'todo', status: 'draft', scheduledAt: soon, channels: ['facebook'], media: [], designSpec: { kind: 'photo', assetIds: ['as-a'] } },
      { id: 'b1', tenantId: 'tenant-b', designState: 'todo', status: 'draft', scheduledAt: soon, channels: ['facebook'], media: [], designSpec: { kind: 'photo', assetIds: ['as-b'] } },
    ] as Record<string, unknown>[];
    const assets = [{ id: 'as-a', tenantId: 'tenant-a', mediaType: 'photo', url: 'https://m/x.jpg', framing: null, transcript: null }, { id: 'as-b', tenantId: 'tenant-b', mediaType: 'photo', url: 'https://m/b.jpg', framing: null, transcript: null }];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? ((v as { in: unknown[] }).in).includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({ findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)), findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null });
    const svc = new AutopilotService({ scheduledPost: table(posts), autopilotAsset: table(assets), setting: table([]) } as never, { log: async () => undefined } as never, {} as never);
    return { svc, owner: (t: string) => ({ userId: 'u', role: UserRole.SALON_ADMIN, tenantId: t } as never) };
  }
  it('without an id it lists the salon\'s waiting posts; with one, that post only', async () => {
    const { svc, owner } = make();
    expect((await svc.designTodo(owner('tenant-a'))).items.map((i) => i.id).sort()).toEqual(['a1', 'a2']);
    expect((await svc.designTodo(owner('tenant-a'), 'a1')).items.map((i) => i.id)).toEqual(['a1']);
  });
  it('another salon\'s post cannot be fetched by its id (tenant isolation)', async () => {
    const { svc, owner } = make();
    expect((await svc.designTodo(owner('tenant-a'), 'b1')).items).toEqual([]);
  });
});
