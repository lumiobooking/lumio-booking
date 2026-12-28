import { startPicks } from './program-board-picks';

describe('rt731 nothing is chosen for the owner', () => {
  const plays = ['gain', 'soon', 'hood'].map((key) => ({ key }));
  it('a new page has no tick', () => { expect(startPicks(plays, undefined)).toEqual([]); expect(startPicks(plays, null)).toEqual([]); });
  it('after a yes: exactly that, and a program added later stays unticked', () => { expect(startPicks(plays, ['soon', 'gone'])).toEqual(['soon']); });
});
