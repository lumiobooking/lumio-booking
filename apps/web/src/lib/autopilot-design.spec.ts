import { segmentPlan } from './autopilot-design';

describe('rt361 reel cut lengths', () => {
  it('one clip plays up to 15 s; several up to 5 s each; a broken length takes the cap', () => {
    expect(segmentPlan([22])).toEqual([15]);
    expect(segmentPlan([8])).toEqual([8]);
    expect(segmentPlan([3, 12, NaN])).toEqual([3, 5, 5]);
    expect(segmentPlan([0.4, 7])).toEqual([1, 5]);
    expect(segmentPlan([])).toEqual([]);
  });
});
