import { GoogleReviewsService, ReplyRefused, replyRefusedMessage, AUTO_REPLY_DELAY_MIN, AUTO_REPLY_DAILY_CAP, AUTO_REPLY_SPARE } from './google-reviews.service';

/**
 * rt402 — "chưa tự động trả lời review của google và còn báo lỗi" (Google reply failed 404).
 *
 * A review Google has removed answered every reply with 404, stayed in the
 * inbox, and — oldest first — sat at the head of the auto-reply queue on every
 * tick while today's review waited behind it.
 */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const old = (min: number) => new Date(Date.now() - min * 60_000);

function harness(rows: Row[], why: 'gone' | 'location' | 'unknown' = 'gone') {
  const posted: string[] = [];
  const deleted: Row[] = [];
  const audits: Row[] = [];
  let order = '';
  let took = 0;
  const prisma: Row = {
    googleReview: {
      findMany: async ({ where, orderBy, take }: Row) => {
        order = orderBy.reviewCreatedAt; took = take;
        const list = rows.filter((r) => r.tenantId === where.tenantId && r.status === 'DRAFTED');
        list.sort((a, b) => (order === 'desc' ? b.reviewCreatedAt - a.reviewCreatedAt : a.reviewCreatedAt - b.reviewCreatedAt));
        return list.slice(0, take);
      },
      findFirst: async ({ where }: Row) => rows.find((r) => r.id === where.id && r.tenantId === where.tenantId) ?? null,
      update: async ({ where, data }: Row) => { Object.assign(rows.find((r) => r.id === where.id)!, data); return {}; },
      deleteMany: async ({ where }: Row) => {
        deleted.push(where);
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i].id === where.id && rows[i].tenantId === where.tenantId) rows.splice(i, 1);
        return { count: 1 };
      },
    },
    auditLog: { count: async () => 0, create: async ({ data }: Row) => { audits.push(data); return {}; } },
    setting: { findUnique: async () => ({ value: { connected: true, refreshToken: 'r', accountId: 'accounts/1', locationId: 'locations/1', approveFirst: false } }), upsert: async () => ({}) },
  };
  const svc: Row = new GoogleReviewsService(prisma as never, {} as never, {} as never, {} as never);
  svc.postReply = async (_s: unknown, gid: string) => {
    if (gid.startsWith('gone')) throw new ReplyRefused(404, '{ "error": { "code": 404, "message": "Requested entity was not found." } }');
    if (gid.startsWith('denied')) throw new ReplyRefused(403, 'forbidden');
    posted.push(gid);
  };
  svc.whyReply404 = async () => why;
  const s = { approveFirst: false, autoMinStars: 4, alertMaxStars: 3, accountId: 'accounts/1', locationId: 'locations/1' };
  const run = (tenant = 't1') => svc.autoPostDue(tenant, s, 'Vy Vy Nails') as Promise<number>;
  return { svc, run, posted, deleted, audits, rows, order: () => order, took: () => took };
}
const row = (id: string, gid: string, ageMin: number, tenantId = 't1'): Row => ({
  id, tenantId, googleReviewId: gid, starRating: 5, comment: 'Best nail salon in the valley.', status: 'DRAFTED',
  draftReply: 'Thank you so much!', repliedAt: null, reviewCreatedAt: old(ageMin),
});

describe('rt402 a review Google removed no longer blocks the rest', () => {
  it('answers the newest review first, and reads a few spare rows', async () => {
    const h = harness([row('a', 'g-old', 300_000), row('b', 'g-new', AUTO_REPLY_DELAY_MIN + 5)]);
    expect(await h.run()).toBe(2);
    expect(h.order()).toBe('desc');
    expect(h.posted).toEqual(['g-new', 'g-old']);
    expect(h.took()).toBe(AUTO_REPLY_DAILY_CAP + AUTO_REPLY_SPARE);
  });

  it('a 404 on a review that is gone removes that row and carries on', async () => {
    const h = harness([row('a', 'gone-1', 90), row('b', 'g2', 120)]);
    expect(await h.run()).toBe(1);
    expect(h.posted).toEqual(['g2']);
    expect(h.deleted).toEqual([{ id: 'a', tenantId: 't1' }]);
    expect(h.audits.some((a) => a.action === 'google_reviews.gone_removed' && a.tenantId === 't1')).toBe(true);
    expect(h.rows.map((r) => r.id)).toEqual(['b']);
  });

  it('keeps the row when Google cannot say the review is gone', async () => {
    const h = harness([row('a', 'gone-1', 90)], 'unknown');
    expect(await h.run()).toBe(0);
    expect(h.deleted).toEqual([]);
  });

  it('stops the pass when the location itself is not found, deleting nothing', async () => {
    const h = harness([row('a', 'gone-1', 60), row('b', 'gone-2', 90), row('c', 'g3', 120)], 'location');
    expect(await h.run()).toBe(0);
    expect(h.deleted).toEqual([]);
    expect(h.posted).toEqual([]);
  });

  it('stops the pass when Google refuses the account', async () => {
    const h = harness([row('a', 'denied-1', 60), row('b', 'g2', 90)]);
    expect(await h.run()).toBe(0);
    expect(h.posted).toEqual([]);
  });

  it('never touches another salon: only this tenant is read, and the delete names it', async () => {
    const h = harness([row('a', 'gone-1', 90, 't1'), row('x', 'gone-1', 90, 't2')]);
    await h.run('t1');
    expect(h.deleted).toEqual([{ id: 'a', tenantId: 't1' }]);
    expect(h.rows.map((r) => r.id)).toEqual(['x']);
  });

  it('pressing Approve on a gone review removes it and says why, in words', async () => {
    const h = harness([row('a', 'gone-1', 90)]);
    const user = { userId: 'u1', tenantId: 't1', role: 'SALON_ADMIN' };
    await expect(h.svc.approve(user, 'a')).rejects.toThrow(/không còn trên Google/);
    expect(h.rows).toEqual([]);
  });

  it('another salon cannot approve (or remove) this salon’s review', async () => {
    const h = harness([row('a', 'gone-1', 90)]);
    await expect(h.svc.approve({ userId: 'u9', tenantId: 't2', role: 'SALON_ADMIN' }, 'a')).rejects.toThrow(/not found/i);
    expect(h.rows.length).toBe(1);
  });

  it('the salon reads a sentence, not Google’s JSON', () => {
    expect(replyRefusedMessage(404, '{ "error": {')).not.toContain('{');
    expect(replyRefusedMessage(403, 'x')).toMatch(/kết nối lại Google/);
    expect(replyRefusedMessage(429, 'x')).toMatch(/Thử lại/);
  });
});
