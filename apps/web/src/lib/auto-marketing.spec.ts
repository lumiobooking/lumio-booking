import { daysLeft } from './auto-marketing';

describe('rt411 days of an agreed ad plan still ahead', () => {
  const p = (status: string, startDay: string, days: number) => ({ status, input: { startDay, days } });
  it('counts today and the days after it', () => {
    expect(daysLeft(p('approved', '2026-12-14', 7), '2026-12-14')).toBe(7);
    expect(daysLeft(p('approved', '2026-12-10', 7), '2026-12-14')).toBe(3);
    expect(daysLeft(p('approved', '2026-12-08', 7), '2026-12-14')).toBe(1);
  });
  it('a plan that starts later still has all its days', () => expect(daysLeft(p('approved', '2026-12-20', 14), '2026-12-14')).toBe(14));
  it('nothing left for an ended plan, a draft, or broken dates', () => {
    expect(daysLeft(p('approved', '2026-12-01', 7), '2026-12-14')).toBe(0);
    expect(daysLeft(p('draft', '2026-12-14', 7), '2026-12-14')).toBe(0);
    expect(daysLeft(p('approved', 'soon', 7), '2026-12-14')).toBe(0);
    expect(daysLeft({ status: 'approved', input: null }, '2026-12-14')).toBe(0);
  });
});
