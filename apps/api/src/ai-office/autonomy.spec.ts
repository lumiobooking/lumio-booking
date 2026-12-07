import { assignmentNeedsApproval, postMayPublish, reviewAutoMinStars } from './autonomy';
import { briefDue, briefPush } from './brief-push';
import { parseAssign } from './assignment';

describe('rt335 autonomy — what each level actually changes', () => {
  it('office closed (null): posts go out on schedule exactly as before', () => {
    expect(postMayPublish(null, null)).toBe(true);
  });
  it('Mây "Luôn hỏi": an unapproved post waits; an approved one goes', () => {
    expect(postMayPublish('ask', null)).toBe(false);
    expect(postMayPublish('ask', new Date())).toBe(true);
  });
  it('Mây looser: goes out on schedule', () => {
    expect(postMayPublish('small', null)).toBe(true);
    expect(postMayPublish('auto', null)).toBe(true);
  });
  it('Vy and Google replies: closed = the salon\'s own switch; ask = none; small = 5★ only; auto = its setting (never under 4)', () => {
    expect(reviewAutoMinStars(null, 4, false)).toBe(4);
    expect(reviewAutoMinStars(null, 4, true)).toBeNull();
    expect(reviewAutoMinStars('ask', 4, false)).toBeNull();
    expect(reviewAutoMinStars('small', 4, false)).toBe(5);
    expect(reviewAutoMinStars('auto', 3, true)).toBe(4);
  });
  it('Thư: a drafted job waits for approval unless the owner loosened it', () => {
    expect(assignmentNeedsApproval(null)).toBe(true);
    expect(assignmentNeedsApproval('ask')).toBe(true);
    expect(assignmentNeedsApproval('small')).toBe(false);
  });
});

describe('rt335 the 8 a.m. brief push', () => {
  const tz = 'Asia/Ho_Chi_Minh';
  it('due once, between 8 and 11 on the salon\'s own clock', () => {
    expect(briefDue(new Date('2026-12-08T00:30:00Z'), tz, null)).toBeNull(); // 7:30
    expect(briefDue(new Date('2026-12-08T01:05:00Z'), tz, null)).toBe('2026-12-08'); // 8:05
    expect(briefDue(new Date('2026-12-08T01:20:00Z'), tz, '2026-12-08')).toBeNull(); // already sent
    expect(briefDue(new Date('2026-12-08T04:10:00Z'), tz, null)).toBeNull(); // 11:10 — too late
  });
  it('says only what the brief holds', () => {
    const m = briefPush({ salon: 'Lux Nail', industry: 'salon', today: { appointments: 12 }, yesterdayNumbers: { revenueCents: 215000, currency: 'USD', newCustomers: 0 }, waiting: { total: 0 }, lowStockCount: 0 });
    expect(m.title).toContain('Lux Nail');
    expect(m.body).toContain('12 lịch hẹn');
    expect(m.body).not.toContain('chờ duyệt');
    expect(m.body).not.toContain('khách mới');
  });
});

describe('rt335 Thư reading a job', () => {
  it('a post draft belongs to Mây', () => {
    const d = parseAssign('xx {"kind":"post","title":"Noel","draft":"Noel này tiệm có mẫu mới, đặt lịch nhé anh chị.","reply":"Dạ"} yy', 'thu');
    expect(d).toEqual(expect.objectContaining({ kind: 'post', agent: 'may', segment: null }));
  });
  it('a message belongs to Vy, with a group, and is kept short', () => {
    const d = parseAssign(JSON.stringify({ kind: 'message', title: 'Mời khách cũ', draft: 'x'.repeat(500), segment: 'lost' }), 'thu');
    expect(d?.agent).toBe('vy');
    expect(d?.segment).toBe('lost');
    expect(d!.draft.length).toBeLessThanOrEqual(320);
  });
  it('rubbish or an empty draft is refused', () => {
    expect(parseAssign('no json here', 'thu')).toBeNull();
    expect(parseAssign('{"kind":"post","title":"x","draft":""}', 'thu')).toBeNull();
    expect(parseAssign('{"kind":"send_sms_now","title":"x","draft":"hello there friend"}', 'thu')).toBeNull();
  });
});
