/**
 * rt595 — one approval for the week: every finished draft goes on the
 * calendar; nothing half-made does; one salon never touches another's.
 */
import { UserRole } from '@prisma/client';
import { weekOf, weekStateOf } from './plan-draft';
import { PlanDraftService } from './plan-draft.service';
import { PLAN_SHEET_KEY } from './plan-sheet';

describe('rt595 the week', () => {
  it('runs Monday to Sunday, across a month or a year', () => {
    expect(weekOf('2026-12-24')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    expect(weekOf('2026-12-28')[0]).toBe('2026-12-28');
    expect(weekOf('2027-01-01')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(weekOf('nope')).toEqual([]);
  });
  it('only a finished draft is ready', () => {
    const ok = { status: 'draft', message: 'Bộ đỏ rượu cho Noel', media: [{ url: 'https://m/a.jpg', kind: 'image' }], designState: 'done' };
    expect(weekStateOf('2026-12-25', '2026-12-24', ok).state).toBe('ready');
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...ok, designState: 'todo' }).state).toBe('designing');
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...ok, media: [] }).state).toBe('incomplete');
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...ok, message: '  ' }).state).toBe('incomplete');
    expect(weekStateOf('2026-12-25', '2026-12-24', null).state).toBe('no_draft');
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...ok, status: 'cancelled' }).state).toBe('no_draft');
  });
  it('what is already on the calendar, already out, or already past is left alone', () => {
    const p = { status: 'draft', message: 'x', media: [{ url: 'u' }], designState: 'done' };
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...p, status: 'scheduled' }).state).toBe('scheduled');
    expect(weekStateOf('2026-12-25', '2026-12-24', { ...p, status: 'posted' }).state).toBe('posted');
    expect(weekStateOf('2026-12-22', '2026-12-24', p).state).toBe('past');
    expect(weekStateOf('2026-12-24', '2026-12-24', p).state).toBe('ready'); // today still goes
  });
});

// ---- the service, on a small fake of two salons

const entry = (day: string, postId: string | null, topic = 'Chủ đề') => ({ day, pillar: 'inspiration', topic, detail: '', mediaUrl: '', air: ['facebook'], format: 'poster', postId, updatedAt: null, updatedBy: null });
const post = (id: string, tenantId: string, o: Record<string, unknown> = {}) => ({ id, tenantId, status: 'draft', message: 'Nội dung', media: [{ url: `https://m/${id}.jpg`, kind: 'image' }], designState: 'done', channels: ['facebook'], ...o });

function make() {
  const sheets: Record<string, Record<string, unknown>> = {
    A: { '2026-12-28': entry('2026-12-28', 'a1'), '2026-12-29': entry('2026-12-29', 'a2'), '2026-12-30': entry('2026-12-30', 'a3'), '2026-12-31': entry('2026-12-31', null), '2027-01-02': entry('2027-01-02', 'a5') },
    B: { '2026-12-28': entry('2026-12-28', 'b1') },
  };
  const posts = [post('a1', 'A'), post('a2', 'A', { designState: 'todo' }), post('a3', 'A'), post('a5', 'A'), post('b1', 'B')];
  const audit = { log: jest.fn(async () => undefined) };
  const prisma = {
    tenant: { findUnique: jest.fn(async () => ({ timezone: 'UTC' })) },
    setting: { findFirst: jest.fn(async ({ where }: { where: { tenantId: string; key: string } }) => {
      const month = where.key.replace(`${PLAN_SHEET_KEY}:`, '');
      const all = sheets[where.tenantId] ?? {};
      return { value: Object.fromEntries(Object.entries(all).filter(([d]) => d.startsWith(month))) };
    }) },
    scheduledPost: { findMany: jest.fn(async ({ where }: { where: { tenantId: string; id: { in: string[] } } }) => posts.filter((p) => p.tenantId === where.tenantId && where.id.in.includes(p.id))) },
  };
  const svc = new PlanDraftService(prisma as never, {} as never, audit as never);
  const finish = jest.spyOn(svc, 'finish').mockImplementation(async (u, day) => {
    if (day === '2026-12-30') throw new Error('Bài có 1 thông tin không thuộc về tiệm này');
    const p = posts.find((x) => x.tenantId === u.tenantId && (sheets[u.tenantId as string][day as string] as { postId: string }).postId === x.id);
    if (p) p.status = 'scheduled';
    return { ok: true, view: null } as never;
  });
  const team = (tenantId: string) => ({ tenantId, userId: 'u1', email: 'team@lumio', role: UserRole.SALON_ADMIN, supportSession: true }) as never;
  return { svc, finish, audit, posts, team };
}

describe('rt595 approving the week', () => {
  beforeAll(() => { jest.useFakeTimers().setSystemTime(new Date('2026-12-27T10:00:00Z')); });
  afterAll(() => { jest.useRealTimers(); });

  it('shows the week across the year end, each day with why it can or cannot go', async () => {
    const { svc, team } = make();
    const w = await svc.week(team('A'), '2026-12-30');
    expect(w.from).toBe('2026-12-28'); expect(w.to).toBe('2027-01-03');
    expect(w.items.map((i) => [i.day, i.state])).toEqual([
      ['2026-12-28', 'ready'], ['2026-12-29', 'designing'], ['2026-12-30', 'ready'], ['2026-12-31', 'no_draft'], ['2027-01-02', 'ready'],
    ]);
    expect(w.ready).toBe(3);
    expect(w.items[0].thumb).toBe('https://m/a1.jpg');
  });

  it('sends every finished draft, leaves the unfinished, reports the one that cannot go, and logs it', async () => {
    const { svc, finish, audit, team } = make();
    const r = await svc.approveWeek(team('A'), '2026-12-30', {});
    expect(r.sent).toEqual(['2026-12-28', '2027-01-02']);
    expect(r.failed).toEqual([{ day: '2026-12-30', why: 'Bài có 1 thông tin không thuộc về tiệm này' }]);
    expect(finish).toHaveBeenCalledTimes(3);
    expect(finish.mock.calls.every(([, , b]) => (b as { action: string }).action === 'send')).toBe(true);
    expect(r.view.items.find((i) => i.day === '2026-12-28')?.state).toBe('scheduled');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'A', action: 'plan.week_approved', metadata: expect.objectContaining({ sent: ['2026-12-28', '2027-01-02'] }) }));
  });

  it('a day the team unticked is not sent', async () => {
    const { svc, finish, team } = make();
    const r = await svc.approveWeek(team('A'), '2026-12-30', { skip: ['2026-12-28', '2026-12-30'] });
    expect(r.sent).toEqual(['2027-01-02']);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('one salon\'s approval never reads or sends another salon\'s posts', async () => {
    const { svc, finish, posts, team } = make();
    const w = await svc.week(team('B'), '2026-12-30');
    expect(w.items.map((i) => i.day)).toEqual(['2026-12-28']);
    await svc.approveWeek(team('B'), '2026-12-30', {});
    expect(finish.mock.calls.map(([u]) => (u as { tenantId: string }).tenantId)).toEqual(['B']);
    expect(posts.filter((p) => p.tenantId === 'A').every((p) => p.status === 'draft')).toBe(true);
  });

  it('only the Lumio team can approve a week', async () => {
    const { svc } = make();
    const owner = { tenantId: 'A', userId: 'o1', role: UserRole.SALON_ADMIN, supportSession: false } as never;
    await expect(svc.approveWeek(owner, '2026-12-30', {})).rejects.toThrow('Chỉ team Lumio');
    await expect(svc.week(owner, '2026-12-30')).rejects.toThrow('Chỉ team Lumio');
  });
});
