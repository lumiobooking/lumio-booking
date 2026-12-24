jest.mock('./api', () => ({}));
jest.mock('./design-parts', () => ({}));
jest.mock('../components/office/studio-render', () => ({}));
import { waitingToDraw } from './design-run';

describe('rt611 the team\'s own browser draws what is waiting', () => {
  const items = [{ id: 'a', spec: { kind: 'photo' } }, { id: 'r', spec: { kind: 'reel' } }, { id: 'b', spec: { kind: 'photo' } }, { id: 'c', spec: { kind: 'photo' } }, { id: 'd', spec: { kind: 'photo' } }];
  it('photo posts only, three at a time', () => { expect(waitingToDraw(items, {}, 1_000_000)).toEqual(['a', 'b', 'c']); });
  it('skips a post another tab took in the last five minutes, takes it again after', () => {
    expect(waitingToDraw(items, { a: 1_000_000 - 60_000 }, 1_000_000)).toEqual(['b', 'c', 'd']);
    expect(waitingToDraw(items, { a: 1_000_000 - 6 * 60_000 }, 1_000_000)[0]).toBe('a');
  });
  it('nothing waiting, nothing drawn', () => { expect(waitingToDraw([], {}, 1)).toEqual([]); });
});
