import { stepOf } from './plan-step';

const P = (o: Record<string, unknown>) => ({ id: 'p', status: 'scheduled', scheduledAt: '2027-01-09T17:30:00Z', stage: 'ready', approvedAt: null, ...o });

describe('rt529 one line of steps for a day', () => {
  it('a post still being made has no time — only a finished one does', () => {
    expect(stepOf(null).key).toBe('idea');
    expect(stepOf(P({ status: 'draft', stage: 'writing' }))).toMatchObject({ key: 'writing', timed: false });
    expect(stepOf(P({ status: 'draft', stage: 'design' }))).toMatchObject({ key: 'design', timed: false });
    expect(stepOf(P({ status: 'draft', stage: 'ready' }))).toMatchObject({ key: 'blocked', timed: false });
    expect(stepOf(P({}))).toMatchObject({ key: 'review', timed: true });
    expect(stepOf(P({ approvedAt: '2027-01-08T00:00:00Z' }))).toMatchObject({ key: 'scheduled', timed: true });
    expect(stepOf(P({ status: 'posted' }))).toMatchObject({ key: 'posted' });
  });
  it('a client’s change request sends it back to work', () => {
    expect(stepOf(P({ held: { at: 'x', by: null, note: 'đổi ảnh' } }))).toMatchObject({ key: 'held', timed: false });
  });
});
