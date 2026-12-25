import { topicResults } from './topic-results';

describe('rt672 — bookings by the plan\'s subject', () => {
  const posts = [
    { id: 'p1', measured: true, bookings: 3 },   // day 7, real results
    { id: 'p2', measured: true, bookings: 0 },   // day 27, offer
    { id: 'p3', measured: false, bookings: 0 },  // day 7 of an earlier month, sent before links were marked
    { id: 'p4', measured: true, bookings: 2 },   // day 7 again
  ];
  const plan = [{ day: '2026-12-07', postId: 'p1' }, { day: '2026-12-27', postId: 'p2' }, { day: '2026-11-07', postId: 'p3' }, { day: '2027-01-07', postId: 'p4' }];

  it('folds posts into the fifteen subjects by the day of the month', () => {
    const r = topicResults(plan, posts);
    expect(r.rows).toHaveLength(15);
    const result = r.rows.find((x) => x.day === 7)!;
    expect(result).toMatchObject({ topic: 'Hình ảnh kết quả thực tế', posted: 3, measured: 2, bookings: 5 });
    expect(r.rows.find((x) => x.day === 27)).toMatchObject({ posted: 1, measured: 1, bookings: 0 });
    expect(r).toMatchObject({ posted: 4, measured: 3, bookings: 5, best: 'result' });
  });
  it('a post sent before links were marked is not read as zero', () => {
    const r = topicResults([{ day: '2026-11-07', postId: 'p3' }], posts);
    expect(r.rows.find((x) => x.day === 7)).toMatchObject({ posted: 1, measured: 0, bookings: 0 });
    expect(r.best).toBeNull();
  });
  it('a plan day whose post is not among this shop\'s posts counts for nothing; a post is counted once', () => {
    const r = topicResults([{ day: '2026-12-07', postId: 'someone-elses' }, { day: '2026-12-07', postId: 'p1' }, { day: '2026-12-09', postId: 'p1' }, { day: '2026-12-08', postId: 'p2' }], posts);
    expect(r.posted).toBe(1); expect(r.bookings).toBe(3);
  });
});
