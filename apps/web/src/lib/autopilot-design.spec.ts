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

import { bestStart, slidePlan } from './autopilot-design';

describe('rt364 the professional cut', () => {
  it('picks the best-looking window of a clip', () => {
    // 0.5 s samples; the sharp, moving stretch is at 4–6 s
    const scores = [0.1, 0.1, 0.2, 0.2, 0.3, 0.3, 0.2, 0.2, 0.9, 0.9, 0.95, 0.9, 0.3, 0.2];
    expect(bestStart(scores, 0.5, 2, 7)).toBe(4);
    expect(bestStart(scores, 0.5, 5, 4)).toBe(0); // shorter than the window: from the start
    expect(bestStart([], 0.5, 5, 30)).toBe(0);
    expect(bestStart(new Array(40).fill(1).map((_, i) => (i > 35 ? 5 : 1)), 0.5, 5, 20)).toBeLessThanOrEqual(15); // never past the end
  });
  it('a photo reel holds each photo 2–3 s, five photos at most', () => {
    expect(slidePlan(3)).toEqual([3, 3, 3]);
    expect(slidePlan(5)).toEqual([2.4, 2.4, 2.4, 2.4, 2.4]);
    expect(slidePlan(8)).toHaveLength(5);
    expect(slidePlan(0)).toEqual([]);
  });
});
