import { expandRange, groupRanges, rangeLabel, MAX_RANGE_DAYS } from './days-off';

describe('rt302 days off as ranges', () => {
  it('a range becomes each day in between, across a month and a year', () => {
    expect(expandRange('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(expandRange('2026-12-24')).toEqual(['2026-12-24']);
    expect(expandRange('2026-12-24', '2026-12-20')).toEqual([]);
    expect(expandRange('2026-01-01', '2026-12-31')).toEqual([]); // too long
    expect(expandRange('2026-01-01', '2026-04-02')).toHaveLength(MAX_RANGE_DAYS);
  });
  it('back-to-back days show as one range; a lone day stays a day', () => {
    const r = groupRanges(['2027-01-01', '2026-12-31', '2026-12-30', '2026-11-27', '2026-12-30']);
    expect(r.map((x) => [x.from, x.to, x.days.length])).toEqual([['2026-11-27', '2026-11-27', 1], ['2026-12-30', '2027-01-01', 3]]);
    expect(rangeLabel(r[0], true)).toBe('27/11/2026');
    expect(rangeLabel(r[1], true)).toBe('30/12/2026 – 01/01/2027 (3 ngày)');
    expect(rangeLabel({ from: '2026-12-24', to: '2026-12-26', days: ['a', 'b', 'c'] }, true)).toBe('24/12 – 26/12/2026 (3 ngày)');
  });
});
