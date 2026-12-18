import { addDays, dayWork, postOf } from './content-work';
import { forClient } from './growth.service';

const P = (o: Record<string, unknown> = {}) => ({ status: 'draft', stage: 'writing', approvedAt: null, reviewRequestedAt: null, postedAt: null, writerName: null, designerName: null, ...o });

describe('rt499 — a day\'s state comes from the posts only', () => {
  const today = '2026-12-18';
  it('no post yet: due two days before, late once that passes', () => {
    const w = dayWork({ date: '2026-12-19', today, posted: false, rows: [] });
    expect(w).toMatchObject({ work: 'todo', due: '2026-12-17', late: true, client: 'Sắp làm' });
    expect(dayWork({ date: '2026-12-26', today, posted: false, rows: [] }).late).toBe(false);
  });

  it('follows the post: writing → design → sent → approved → posted, with the person on it', () => {
    expect(dayWork({ date: '2026-12-26', today, posted: false, rows: [P({ writerName: 'Vy' })] })).toMatchObject({ workLabel: 'Đang viết', owner: 'Vy', client: 'Đang chuẩn bị' });
    expect(dayWork({ date: '2026-12-26', today, posted: false, rows: [P({ stage: 'design', designerName: 'Kim', writerName: 'Vy' })] })).toMatchObject({ workLabel: 'Đang thiết kế', owner: 'Kim' });
    expect(dayWork({ date: '2026-12-26', today, posted: false, rows: [P({ status: 'scheduled', stage: 'ready' })] })).toMatchObject({ work: 'review', client: 'Chờ anh/chị duyệt' });
    expect(dayWork({ date: '2026-12-26', today, posted: false, rows: [P({ status: 'scheduled', approvedAt: new Date() })] })).toMatchObject({ work: 'scheduled', late: false });
    expect(dayWork({ date: '2026-12-10', today, posted: true, rows: [] }).client).toBe('Đã đăng');
  });

  it('a missed day says plainly it was not posted, or where its post moved', () => {
    expect(dayWork({ date: '2026-12-03', today, posted: false, rows: [] }).client).toBe('Chưa đăng');
    expect(dayWork({ date: '2026-12-03', today, posted: false, rows: [], movedTo: '2026-12-21' })).toMatchObject({ client: 'Dời sang 21/12', late: false });
  });

  it('cancelled posts do not count; the furthest wins', () => {
    expect(postOf([P({ status: 'cancelled', approvedAt: new Date() })]).state).toBeNull();
    expect(postOf([P(), P({ status: 'scheduled', approvedAt: new Date() })]).state).toBe('approved');
    expect(addDays('2026-12-01', -2)).toBe('2026-11-29');
  });
});

describe('the client link never sees the team side', () => {
  it('keeps the status, drops owner, deadline and lateness', () => {
    const v = { strategy: { plan: { calendar: { days: [{ date: '2026-12-19', work: { owner: 'Vy', due: '2026-12-17', late: true, work: 'doing', workLabel: 'Đang viết', client: 'Đang chuẩn bị', clientTone: 'warn', movedTo: null } }] } } } };
    const w = (forClient(v) as typeof v).strategy.plan.calendar.days[0].work as Record<string, unknown>;
    expect(w).toEqual({ client: 'Đang chuẩn bị', clientTone: 'warn', movedTo: null, work: 'doing' });
  });
});
