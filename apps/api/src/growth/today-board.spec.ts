import { buildToday, cleanDone, countToday, emptyFacts, sortToday } from './today-board';
import { TodayBoardService } from './today-board.service';

const NOW = new Date('2026-12-19T15:00:00Z');
const TZ = 'America/Chicago';

describe('rt530 — Hôm nay (pure)', () => {
  it('turns the salon’s facts into one list, most urgent first', () => {
    const f = emptyFacts();
    f.steps = [{ key: 'maps', name: 'Google Maps', work: 'Danh mục, dịch vụ', when: 'Tháng 1', status: 'todo' }];
    f.unapproved = [{ id: 'p3', preview: 'Gói quà', sentAt: '2026-12-16T10:00:00Z', scheduledAt: '2026-12-21T15:00:00Z' }];
    f.held = [{ id: 'p1', preview: 'Gói massage đá nóng tặng mẹ', heldAt: '2026-12-19T13:00:00Z', scheduledAt: '2026-12-21T15:00:00Z' }];
    f.lowReviews = [{ id: 'r1', stars: 2, name: 'Amy', text: 'Wait too long', at: '2026-12-18T10:00:00Z' }];
    f.stock = 3; f.planned14 = 6;
    const items = buildToday(f, NOW, TZ);
    expect(items.map((i) => i.kind)).toEqual(['request', 'review', 'stock', 'approval', 'step']);
    expect(items[0].title).toContain('Khách yêu cầu sửa bài');
    expect(items[0].href).toContain('post=p1');
    expect(items[0].canDone).toBe(false); // disappears when the post is fixed, not by a tick
    expect(items[2].title).toBe('Kho còn 3 ảnh, clip chưa dùng');
    expect(countToday(items)).toEqual({ now: 2, today: 2, week: 1 });
  });

  it('a plan idea the client asked to change is a request, with their words', () => {
    const f = emptyFacts();
    f.ideaChanges = [{ day: '2026-12-24', topic: 'Quà Giáng sinh', note: 'Đổi sang combo đôi', by: 'Chị Vy', at: '2026-12-19T12:00:00Z' }];
    f.held = [{ id: 'p9', preview: 'Bài A', heldAt: '2026-12-19T11:00:00Z', scheduledAt: '2026-12-22T15:00:00Z', ask: 'Đổi giá $89', by: 'Chị Vy' }];
    const items = buildToday(f, NOW, TZ);
    expect(items.map((i) => i.kind)).toEqual(['request', 'request']);
    expect(items.find((i) => i.key.startsWith('idea:'))!.title).toContain('24/12');
    expect(items.find((i) => i.key.startsWith('held:'))!.detail).toContain('Chị Vy: “Đổi giá $89”');
  });

  it('wording is the same for every trade (no nail words)', () => {
    const f = emptyFacts();
    f.unfinished = [{ id: 'p', preview: 'Phở đặc biệt', stage: 'design', scheduledAt: '2026-12-20T15:00:00Z' }];
    f.threads = [{ id: 't', name: 'Lan', text: 'Đặt bàn 12 người?', at: '2026-12-19T14:00:00Z', followUp: false, note: null }];
    const txt = JSON.stringify(buildToday(f, NOW, TZ));
    expect(/\b(nail|thợ|móng|technician)\b/i.test(txt)).toBe(false);
  });

  it('a ticked item stays hidden only until the thing changes', () => {
    const f = emptyFacts();
    f.threads = [{ id: 't', name: null, text: 'hi', at: '2026-12-19T14:00:00Z', followUp: false, note: null }];
    const [item] = buildToday(f, NOW, TZ);
    expect(buildToday(f, NOW, TZ, { [item.key]: NOW.toISOString() })).toEqual([]);
    f.threads[0].at = '2026-12-19T14:30:00Z'; // the customer wrote again
    expect(buildToday(f, NOW, TZ, { [item.key]: NOW.toISOString() })).toHaveLength(1);
  });

  it('enough stock says nothing; tasks beyond a week wait', () => {
    const f = emptyFacts();
    f.stock = 12; f.planned14 = 6;
    f.tasks = [{ id: 'a', title: 'Gửi báo cáo', due: '2027-01-30', owner: '' }, { id: 'b', title: 'Gọi tiệm', due: '2026-12-18', owner: 'Linh' }];
    const items = buildToday(f, NOW, TZ);
    expect(items.map((i) => i.key)).toEqual(['task:b']);
    expect(items[0].detail).toContain('Trễ hạn 18/12');
  });

  it('forgets ticks after 30 days and sorts by level', () => {
    expect(cleanDone({ a: '2026-10-01T00:00:00Z', b: '2026-12-18T00:00:00Z', c: 5 }, NOW)).toEqual({ b: '2026-12-18T00:00:00Z' });
    expect(sortToday([{ level: 'week', kind: 'step', at: null }, { level: 'now', kind: 'failed', at: null }] as never[]).map((x: { level: string }) => x.level)).toEqual(['now', 'week']);
  });
});

describe('rt710 — posts nobody approved', () => {
  const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString(); const row = (id: string, h: number) => ({ id, preview: `Post ${id}`, stage: 'writing', scheduledAt: at(h) });
  it('due within a day is for now, each on its own; what went by is one row for the salon; both open the post ready to approve', () => {
    const items = buildToday({ ...emptyFacts(), due: [row('d1', 5), row('d2', 20)], missed: [row('m1', -50), row('m2', -30), row('m3', -2)], unfinished: [row('u', 50)], stuck: [row('v', 10)] }, NOW, 'UTC');
    const t = items.map((x) => [x.level, x.title]); expect(t.filter(([l]) => l === 'now').length).toBe(4);
    expect(items.find((x) => x.key === 'due:d1')).toMatchObject({ title: 'Bài chưa duyệt, đăng trong 5 giờ nữa', href: '/salon/content?tab=queue&post=d1&approve=1' });
    const m = items.filter((x) => x.key.startsWith('missed:')); expect(m.length).toBe(1); expect(m[0]).toMatchObject({ title: '3 bài lỡ giờ vì chưa duyệt', href: '/salon/content?tab=queue&post=m3&approve=1' });
    expect(items.some((x) => x.title === '1 video chờ dựng quá 3 giờ')).toBe(true); expect(items.find((x) => x.key === 'unfinished:u')!.level).toBe('today');
  });
});

describe('rt530 — every read is one salon’s own', () => {
  function fakePrisma() {
    const seen: unknown[] = [];
    const model = () => ({
      findMany: async (a: { where: { tenantId?: unknown } }) => { seen.push(a.where.tenantId); return []; },
      count: async (a: { where: { tenantId?: unknown } }) => { seen.push(a.where.tenantId); return 0; },
      findUnique: async (a: { where: { tenantId_key?: { tenantId: string }; id?: string } }) => {
        if (a.where.tenantId_key) seen.push(a.where.tenantId_key.tenantId);
        return a.where.id ? { timezone: 'UTC', name: 'X' } : null;
      },
      upsert: async (a: { where: { tenantId_key: { tenantId: string } } }) => { seen.push(a.where.tenantId_key.tenantId); return {}; },
    });
    return { seen, prisma: { contentMessage: model(), scheduledPost: model(), googleReview: model(), messengerThread: model(), autopilotAsset: model(), setting: model(), tenant: model() } };
  }

  it('reads and writes only the salon in scope', async () => {
    const { seen, prisma } = fakePrisma();
    const growth = { build: async () => ({ rollout: [] }), markStep: async () => ({ ok: true }) };
    const svc = new TodayBoardService(prisma as never, growth as never);
    const user = { userId: 'u1', role: 'SALON_ADMIN', tenantId: 'salon-A', supportSession: true } as never;
    await svc.forSalon(user, NOW);
    await svc.markDone(user, { key: 'review:r1' }, NOW);
    expect(seen.length).toBeGreaterThan(10);
    expect(seen.every((t) => t === 'salon-A')).toBe(true);
  });
});
