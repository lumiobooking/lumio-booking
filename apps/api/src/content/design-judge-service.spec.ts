import { AutopilotService } from './autopilot.service';
import { JUDGES_PER_DAY, JUDGE_ACTION } from './design-judge';

/** rt609: the second look — once per drawing, capped per salon, never across salons, never over a person. */
describe('rt609 — the second look on a drawn post', () => {
  const spec = () => ({ kind: 'photo', options: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], rendered: ['https://m/1.jpg', 'https://m/2.jpg', 'https://m/3.jpg'], chosen: 0 });
  function make(answer: string, auditsToday = 0) {
    const posts = [
      { id: 'a1', tenantId: 'tenant-a', status: 'draft', designState: 'done', media: [{ url: 'https://m/1.jpg', kind: 'image' }, { url: 'https://m/s2.jpg', kind: 'image' }], designSpec: spec() },
      { id: 'b1', tenantId: 'tenant-b', status: 'draft', designState: 'done', media: [{ url: 'https://m/1.jpg', kind: 'image' }], designSpec: spec() },
    ] as Record<string, any>[];
    const audits: Record<string, any>[] = [];
    const calls: unknown[] = [];
    const db = {
      scheduledPost: {
        findFirst: async ({ where }: any) => posts.find((p) => p.id === where.id && p.tenantId === where.tenantId) ?? null,
        updateMany: async ({ where, data }: any) => { const p = posts.find((x) => x.id === where.id && x.tenantId === where.tenantId); if (p) Object.assign(p, data); return { count: p ? 1 : 0 }; },
      },
      auditLog: { count: async ({ where }: any) => auditsToday + audits.filter((a) => a.tenantId === where.tenantId && a.action === where.action).length },
      tenant: { findUnique: async () => ({ name: 'Shop', branding: {} }) }, setting: { findUnique: async () => null, findFirst: async () => null },
    };
    const svc = new AutopilotService(db as never, { log: async (a: Record<string, any>) => { audits.push(a); } } as never, {} as never);
    (svc as any).tenantInfo = async () => ({ name: 'Shop', industry: 'NAIL' });
    (svc as any).ask = async (req: unknown) => { calls.push(req); return { ok: true, reply: { content: [{ type: 'text', text: answer }], usage: {} } }; };
    return { svc, posts, audits, calls };
  }
  const good = '{"designs":[{"score":6,"bad":false},{"score":9,"bad":false},{"score":7,"bad":false}],"why":"Móng rõ, chữ dễ đọc."}';
  const env = process.env.ANTHROPIC_API_KEY;
  beforeAll(() => { process.env.ANTHROPIC_API_KEY = 'test'; });
  afterAll(() => { if (env === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = env; });

  it('puts the best look on the post, keeps the album\'s other pictures, and says why', async () => {
    const { svc, posts, audits, calls } = make(good);
    expect(await svc.judgeLooks('tenant-a', 'a1')).toEqual({ judged: true, pick: 1 });
    expect(posts[0].media).toEqual([{ url: 'https://m/2.jpg', kind: 'image' }, { url: 'https://m/s2.jpg', kind: 'image' }]);
    expect(posts[0].designSpec.chosen).toBe(1); expect(posts[0].designSpec.pickedBy).toBe('ai'); expect(posts[0].designSpec.judge.why).toBe('Móng rõ, chữ dễ đọc.');
    expect(calls).toHaveLength(1);
    expect(audits[0]).toMatchObject({ tenantId: 'tenant-a', action: JUDGE_ACTION, resourceId: 'a1' });
  });
  it('asks once per drawing: a second run makes no call', async () => {
    const { svc, calls } = make(good);
    await svc.judgeLooks('tenant-a', 'a1');
    expect(await svc.judgeLooks('tenant-a', 'a1')).toEqual({ judged: false });
    expect(calls).toHaveLength(1);
  });
  it('cannot be pointed at another salon\'s post (tenant isolation)', async () => {
    const { svc, posts, calls } = make(good);
    expect(await svc.judgeLooks('tenant-a', 'b1')).toEqual({ judged: false });
    expect(calls).toHaveLength(0); expect(posts[1].designSpec.judge).toBeUndefined(); expect(posts[1].media[0].url).toBe('https://m/1.jpg');
  });
  it('stops at the day\'s ceiling for the salon, without a call', async () => {
    const { svc, calls } = make(good, JUDGES_PER_DAY);
    expect(await svc.judgeLooks('tenant-a', 'a1')).toEqual({ judged: false });
    expect(calls).toHaveLength(0);
  });
  it('leaves a look a person picked', async () => {
    const { svc, posts, calls } = make(good);
    posts[0].designSpec.pickedBy = 'team';
    expect(await svc.judgeLooks('tenant-a', 'a1')).toEqual({ judged: false });
    expect(calls).toHaveLength(0);
  });
  it('an answer that cannot be read changes nothing, and still counts toward the ceiling', async () => {
    const { svc, posts, audits } = make('I like the second.');
    expect(await svc.judgeLooks('tenant-a', 'a1')).toEqual({ judged: false });
    expect(posts[0].media[0].url).toBe('https://m/1.jpg'); expect(audits).toHaveLength(1); expect(audits[0].metadata).toEqual({ failed: true });
  });
});
