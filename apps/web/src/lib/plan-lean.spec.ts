import { leanBar, leanStage } from './plan-lean';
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

describe('rt718 leanBar — the day always says when it goes out and how to schedule it', () => {
  const bar = (p: Parameters<typeof stepOf>[0], o: Partial<Parameters<typeof leanBar>[0]> = {}, media = true) => leanBar({ stage: at(p, media), hasPost: Boolean(p), past: false, date: '29/12', time: p ? '10:00' : '', can: true, ...o });
  it('a day with only an idea offers both ways to the calendar; by hand needs words and a network', () => {
    const b = bar(null); expect(b.line.vi).toBe('Ngày 29/12 chưa có lịch đăng'); expect([b.main?.act, b.second?.act]).toEqual(['machine', 'hand']); expect(b.second?.off).toBeUndefined();
    expect(bar(null, { can: false }).second?.off).toBe(true);
  });
  it('a draft is reviewed and scheduled, a scheduled post says its hour, a posted one is only looked at', () => {
    expect(bar(post({ stage: 'writing' }))).toMatchObject({ line: { vi: 'Dự kiến 29/12 · 10:00 · chưa duyệt' }, main: { act: 'machine', filled: true } });
    expect(bar(post({ stage: 'writing' }), {}, false).line.vi).toMatch(/chưa có hình/);
    expect(bar(post({ status: 'scheduled', stage: 'ready' }))).toMatchObject({ line: { vi: 'Tự đăng 29/12 · 10:00' }, main: { filled: false } });
    expect(bar(post({ status: 'posted' })).main?.act).toBe('post'); expect(bar(post({ status: 'failed' })).main?.text.vi).toBe('Xem lỗi và đăng lại');
  });
  it('a past day with no post cannot be scheduled and says what to do', () => { const b = bar(null, { past: true }); expect(b.main).toBeNull(); expect(b.line.vi).toMatch(/dời sang ngày khác/); });
});
