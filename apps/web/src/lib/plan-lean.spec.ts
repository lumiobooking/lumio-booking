import { leanStage } from './plan-lean';
import { stepOf } from './plan-step';

/** rt687 — the plan day in the four steps the team thinks in: Ý tưởng, Máy làm bài, Duyệt, Đăng. */
const post = (o: Record<string, unknown>) => ({ id: 'p', status: 'draft', scheduledAt: '2099-06-11T15:00:00Z', ...o }) as never;
const at = (p: Parameters<typeof stepOf>[0], media = true) => leanStage(p ? stepOf(p) : null, Boolean(p), media);

describe('rt687 leanStage', () => {
  it('no post → the idea step, nothing to approve', () => {
    expect(at(null)).toEqual({ at: 0, label: 'Chưa có bài', tone: 'idle' });
  });
  it('a draft waits for the staff — unless it has no picture, then the machine still has to design it', () => {
    expect(at(post({ stage: 'writing' }))).toMatchObject({ at: 2, label: 'Chờ anh/chị duyệt' });
    expect(at(post({ stage: 'design' }))).toMatchObject({ at: 2 });
    expect(at(post({ stage: 'writing' }), false)).toMatchObject({ at: 1, label: 'Bài chưa có hình' });
  });
  it('approved by the staff → on the calendar; the shop having seen it or not is said, not hidden', () => {
    expect(at(post({ status: 'scheduled', stage: 'ready' }))).toMatchObject({ at: 3, label: 'Đã lên lịch · chờ tiệm xem', tone: 'wait' });
    expect(at(post({ status: 'scheduled', stage: 'ready', approvedAt: '2099-06-01T00:00:00Z' }))).toMatchObject({ at: 3, label: 'Đã lên lịch', tone: 'good' });
  });
  it('posted is the end; a failed post is named as one', () => {
    expect(at(post({ status: 'posted' }))).toMatchObject({ at: 4, label: 'Đã đăng' });
    expect(at(post({ status: 'failed' }))).toMatchObject({ at: 3, label: 'Lỗi đăng', tone: 'bad' });
  });
});
