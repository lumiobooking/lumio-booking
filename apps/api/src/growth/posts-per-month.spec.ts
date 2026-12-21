import { pickSlots, cleanPerMonth, MONTH_SLOTS } from './content-calendar';

describe('rt547 — posts a month follow the package', () => {
  it('fifteen is the route as it was: 1, 3 … 29', () => {
    expect(pickSlots(15, 31).map((s) => s.day)).toEqual(MONTH_SLOTS.map((s) => s.day));
  });
  it('a small package keeps the customer-bringing subjects, spread over the month', () => {
    const four = pickSlots(4, 31);
    expect(four.map((s) => s.day)).toEqual([1, 8, 16, 23]);
    expect(four.map((s) => s.slot).sort()).toEqual(['hero', 'offer', 'result', 'review']);
    const eight = pickSlots(8, 30);
    expect(new Set(eight.map((s) => s.day)).size).toBe(8);
  });
  it('a big package repeats the useful subjects, one per day at most', () => {
    const thirty = pickSlots(30, 31);
    expect(thirty).toHaveLength(30);
    expect(new Set(thirty.map((s) => s.day)).size).toBe(30);
    const feb = pickSlots(30, 28);
    expect(feb.length).toBe(28);
    expect(Math.max(...feb.map((s) => s.day))).toBeLessThanOrEqual(28);
  });
  it('rubbish means fifteen', () => {
    expect(cleanPerMonth('x')).toBe(15);
    expect(cleanPerMonth(8)).toBe(8);
  });
});
