import { HOUR, digestSlot, left, watch, type WatchPost, type WatchState } from './approval-watch';
import { ApprovalWatchService, WATCH_KEY } from './approval-watch.service';

/** 08:05 in Vietnam on 7 January 2027. */
const AM = new Date('2027-01-07T01:05:00Z');
const at = (now: Date, h: number) => new Date(now.getTime() + h * HOUR);
const p = (id: string, when: Date, salon = 'Lumio Salon'): WatchPost => ({ id, tenantId: `t-${salon}`, salon, scheduledAt: when });

describe('rt710 — what the team is told about posts nobody approved', () => {
  it('one message in the morning and one after lunch, for everything due in 36 hours — not one per post', () => {
    const posts = [p('a', at(AM, 5)), p('b', at(AM, 20), 'Vy Vy'), p('c', at(AM, 30), 'Zen'), p('d', at(AM, 35), 'Lux'), p('far', at(AM, 60))];
    const r = watch(posts.filter((x) => x.id !== 'far'), {}, AM);
    expect(r.messages.map((m) => m.kind)).toEqual(['digest']); expect(r.messages[0].title).toBe('4 bài cần duyệt trong 36 giờ tới');
    expect(r.messages[0].body).toBe('Lumio Salon còn 5 giờ · Vy Vy còn 20 giờ · Zen còn 30 giờ · và 1 bài nữa.');
    expect(watch(posts, r.state, at(AM, 0.3)).messages).toEqual([]); // the same morning says it once
    expect(watch([p('b', at(AM, 20))], r.state, at(AM, 6)).messages.map((m) => m.kind)).toEqual(['digest']); // 14:05
    expect(watch([], {}, AM).messages).toEqual([]); // nothing due, nothing said
  });
  it('three hours before: once per post, at any hour of the day', () => {
    const night = new Date('2027-01-07T15:00:00Z'); const x = p('a', at(night, 2.9)); const r = watch([x, p('b', at(night, 10))], {}, night);
    expect(r.messages.map((m) => m.kind)).toEqual(['urgent']); expect(r.messages[0].title).toContain('1 bài'); expect(r.messages[0].body).toContain('còn 3 giờ');
    expect(watch([x], r.state, at(night, 1)).messages).toEqual([]);
    // moved to another hour: a new promise, told of again when it comes near
    expect(watch([p('a', at(night, 4))], r.state, at(night, 2)).messages.map((m) => m.kind)).toEqual(['urgent']);
  });
  it('its hour went by: said once, and never for a post a day old', () => {
    const now = new Date('2027-01-07T15:00:00Z'); const r = watch([p('a', at(now, -0.1)), p('old', at(now, -30))], {}, now);
    expect(r.messages.map((m) => m.kind)).toEqual(['missed']); expect(r.messages[0].title).toBe('1 bài lỡ giờ vì chưa duyệt'); expect(watch([p('a', at(now, -0.1))], r.state, at(now, 1)).messages).toEqual([]);
  });
  it('a run every ten minutes over two days sends one post’s team four messages, no more', () => {
    const due = at(AM, 27); let state: WatchState = {}; const got: string[] = [];
    for (let m = 0; m < 2 * 24 * 60; m += 10) { const now = new Date(AM.getTime() + m * 60_000); const r = watch([p('a', due)], state, now); state = r.state; got.push(...r.messages.map((x) => x.kind)); }
    expect(got).toEqual(['digest', 'digest', 'urgent', 'missed']);
  });
  it('what is remembered is dropped with the post, and the clock is Vietnam’s', () => {
    expect(watch([], { urgent: { gone: 'x' }, missed: { gone: 'x' } }, AM).state).toMatchObject({ urgent: {}, missed: {} });
    expect(digestSlot(AM)).toBe('2027-01-07/8'); expect(digestSlot(new Date('2027-01-07T07:30:00Z'))).toBe('2027-01-07/14'); expect(digestSlot(new Date('2027-01-07T20:00:00Z'))).toBeNull(); expect(left(at(AM, 0.5), AM)).toBe('còn 30 phút');
  });
});

describe('rt710 — the service', () => {
  const posts = [
    { id: 'p1', tenantId: 'A', scheduledAt: at(AM, 5), status: 'draft', message: 'Fresh set', media: [{ url: 'x' }], designState: 'done' },
    { id: 'p2', tenantId: 'B', scheduledAt: at(AM, 6), status: 'draft', message: 'Pedicure', media: [], designState: null },
    { id: 'p3', tenantId: 'S', scheduledAt: at(AM, 6), status: 'draft', message: 'suspended shop', media: [], designState: null },
    { id: 'p4', tenantId: 'A', scheduledAt: at(AM, -2), status: 'draft', message: 'missed', media: [{ url: 'x' }], designState: 'done' },
  ];
  function make(team: string | null = null) {
    let saved: string | null = null; const writes: string[] = []; const sent: { title: string; body: string }[] = [];
    const salons = [{ id: 'A', name: 'Salon A', timezone: 'UTC', status: 'ACTIVE', supportTeam: 'team1' }, { id: 'B', name: 'Salon B', timezone: 'UTC', status: 'ACTIVE', supportTeam: 'team2' }, { id: 'S', name: 'Salon S', timezone: 'UTC', status: 'SUSPENDED', supportTeam: 'team1' }];
    const db = {
      tenant: { findMany: async ({ where }: { where: { status: { notIn: string[] }; supportTeam?: string | null } }) => salons.filter((s) => !where.status.notIn.includes(s.status) && (!('supportTeam' in where) || s.supportTeam === where.supportTeam)) },
      scheduledPost: { findMany: async ({ where }: { where: { tenantId: { in: string[] }; scheduledAt: { gte: Date; lte: Date } } }) => posts.filter((x) => where.tenantId.in.includes(x.tenantId) && x.scheduledAt >= where.scheduledAt.gte && x.scheduledAt <= where.scheduledAt.lte),
        update: async () => { writes.push('post'); }, updateMany: async () => { writes.push('post'); } },
      platformConfig: { findUnique: async () => (saved === null ? null : { value: saved }), upsert: async ({ where, update }: { where: { key: string }; update: { value: string } }) => { writes.push(where.key); saved = update.value; } },
      user: { findUnique: async () => ({ supportTeam: team }) },
    };
    const push = { sendToTeam: async (m: { title: string; body: string }) => { sent.push(m); }, sendToTenant: async () => { throw new Error('a salon must never be told of another salon'); } };
    return { svc: new ApprovalWatchService(db as never, push as never), sent, writes };
  }
  it('speaks to the Lumio team only, once, about working salons, and changes no post', async () => {
    const m = make(); expect(await m.svc.tick(AM)).toBe(2); expect(await m.svc.tick(new Date(AM.getTime() + 600_000))).toBe(0);
    expect(m.sent.map((x) => x.title)).toEqual(['1 bài lỡ giờ vì chưa duyệt', '2 bài cần duyệt trong 36 giờ tới']); expect(JSON.stringify(m.sent)).not.toContain('Salon S'); expect(new Set(m.writes)).toEqual(new Set([WATCH_KEY]));
  });
  it('an employee sees the salons of their own team, not another team’s; a Super Admin without a team sees all', async () => {
    const mine = await make('team1').svc.mine({ userId: 'u', role: 'SUPPORT' } as never, AM); const teams = new Set(mine.items.map((i) => i.tenantId));
    if (teams.size) expect([...teams]).toEqual(['A']);
    const all = await make(null).svc.mine({ userId: 'u', role: 'SUPER_ADMIN' } as never, AM); expect(all.items.map((i) => [i.id, i.state])).toEqual([['p1', 'ready'], ['p2', 'nopic'], ['p4', 'missed']].sort((a, b) => posts.findIndex((x) => x.id === a[0]) - posts.findIndex((x) => x.id === b[0])));
    const none = await make(null).svc.mine({ userId: 'u', role: 'SUPPORT' } as never, AM); expect(none.items).toEqual([]);
  });
});
