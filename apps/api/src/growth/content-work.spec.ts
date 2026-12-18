import { addDays, cleanWorkMark, cleanWorkMarks, dayWork, postStateOf } from './content-work';

describe('rt497 — the content calendar as the team\'s work', () => {
  const today = '2026-12-18';
  it('is due two days before the posting day, and late once that day has passed unready', () => {
    const w = dayWork({ date: '2026-12-19', today, posted: false, post: null });
    expect(w.due).toBe('2026-12-17');
    expect(w.work).toBe('todo');
    expect(w.late).toBe(true);
    expect(w.client).toBe('Sắp làm');
    expect(dayWork({ date: '2026-12-26', today, posted: false, post: null }).late).toBe(false);
  });

  it('the real post decides first: posted → done, approved → scheduled, sent → waiting for the client', () => {
    expect(dayWork({ date: '2026-12-10', today, posted: true, post: null }).client).toBe('Đã đăng');
    expect(dayWork({ date: '2026-12-22', today, posted: false, post: 'approved', mark: { status: 'todo' } }).work).toBe('scheduled');
    const r = dayWork({ date: '2026-12-22', today, posted: false, post: 'waiting' });
    expect([r.work, r.client]).toEqual(['review', 'Chờ anh/chị duyệt']);
    expect(dayWork({ date: '2026-12-22', today, posted: false, post: 'draft' }).work).toBe('doing');
  });

  it('a missed day says where it moved; without a new day it says plainly it was not posted', () => {
    expect(dayWork({ date: '2026-12-03', today, posted: false, post: null, mark: { movedTo: '2026-12-08' } })).toMatchObject({ client: 'Dời sang 8/12', late: false });
    expect(dayWork({ date: '2026-12-03', today, posted: false, post: null }).client).toBe('Chưa đăng');
  });

  it('the team own mark covers the steps before the post exists (done by hand counts: posted somewhere we do not read)', () => {
    expect(dayWork({ date: '2026-12-26', today, posted: false, post: null, mark: { status: 'done' } }).work).toBe('done');
    expect(dayWork({ date: '2026-12-26', today, posted: false, post: null, mark: { status: 'doing', owner: 'Vy' } })).toMatchObject({ work: 'doing', owner: 'Vy', client: 'Đang chuẩn bị' });
    expect(dayWork({ date: '2026-12-26', today, posted: false, post: 'draft', writer: 'Mây' }).owner).toBe('Mây');
  });

  it('cleans what the screen sends', () => {
    expect(cleanWorkMark({ owner: '  Vy ', status: 'doing', movedTo: 'bad', x: 1 })).toEqual({ owner: 'Vy', status: 'doing' });
    expect(cleanWorkMark({ status: 'nope' }, { status: 'doing' })).toEqual({});
    expect(cleanWorkMarks({ '2026-12-01': { owner: 'A' }, junk: { owner: 'B' } })).toEqual({ '2026-12-01': { owner: 'A' } });
    expect(addDays('2026-12-01', -2)).toBe('2026-11-29');
  });

  it('the furthest post of the day wins', () => {
    expect(postStateOf([{ status: 'draft', approvedAt: null, reviewRequestedAt: null, postedAt: null }, { status: 'scheduled', approvedAt: new Date(), reviewRequestedAt: null, postedAt: null }])).toBe('approved');
    expect(postStateOf([{ status: 'cancelled', approvedAt: new Date(), reviewRequestedAt: null, postedAt: null }])).toBeNull();
  });
});

import { forClient } from './growth.service';
describe('rt497 — the client link never sees the team side', () => {
  it('keeps the status, drops owner, note, deadline and lateness', () => {
    const v = { strategy: { plan: { calendar: { days: [{ date: '2026-12-19', work: { owner: 'Vy', note: 'nội bộ', due: '2026-12-17', late: true, work: 'doing', workLabel: 'Đang làm', client: 'Đang chuẩn bị', clientTone: 'warn', movedTo: null } }] } } } };
    const out = forClient(v) as typeof v;
    const w = out.strategy.plan.calendar.days[0].work as Record<string, unknown>;
    expect(w).toEqual({ client: 'Đang chuẩn bị', clientTone: 'warn', movedTo: null, work: 'doing' });
  });
});
