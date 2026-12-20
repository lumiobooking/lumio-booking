import { postScore } from './post-scorecard';

const d = (date: string, status: 'done' | 'missed' | 'today' | 'planned', posts: string[] = [], work?: { work: string; movedTo: string | null }) =>
  ({ date, status, posts: posts.map((platform) => ({ platform })), work });

describe('rt533 — posts against the promise', () => {
  it('counts what was due by today, what went out, what slipped, and where', () => {
    const s = postScore([
      d('2026-12-01', 'done', ['facebook', 'instagram']),
      d('2026-12-03', 'done', ['facebook']),
      d('2026-12-05', 'missed'),
      d('2026-12-07', 'planned', [], { work: 'scheduled', movedTo: null }),
      d('2026-12-09', 'planned'),
      d('2026-12-11', 'planned', [], { work: 'todo', movedTo: '2026-12-12' }),
    ], '2026-12-06');
    expect(s).toMatchObject({ planned: 5, dueByToday: 3, posted: 2, late: 1, scheduled: 1, onTime: 67, verdict: 'behind' });
    expect(s.channels).toEqual([{ platform: 'facebook', count: 2 }, { platform: 'instagram', count: 1 }]);
  });
  it('says nothing is late before the first post is due, and on track when all due went out', () => {
    expect(postScore([d('2026-12-09', 'planned')], '2026-12-06')).toMatchObject({ onTime: null, verdict: 'early', late: 0 });
    expect(postScore([d('2026-12-01', 'done'), d('2026-12-06', 'today')], '2026-12-06')).toMatchObject({ verdict: 'on', late: 0 });
  });
});
