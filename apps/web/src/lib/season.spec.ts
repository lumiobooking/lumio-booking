import { seasonByDate, seasonFor, seasonLine } from './season';

const d = (s: string) => new Date(`${s}T12:00:00`);

describe('season on client pages', () => {
  it('follows the calendar', () => {
    expect(seasonByDate(d('2026-12-16'))).toBe('christmas');
    expect(seasonByDate(d('2026-12-28'))).toBe('newyear');
    expect(seasonByDate(d('2027-02-10'))).toBe('valentine');
    expect(seasonByDate(d('2027-05-09'))).toBe('mother'); // 2nd Sunday of May 2027
    expect(seasonByDate(d('2027-05-10'))).toBe('spring');
    expect(seasonByDate(d('2026-11-26'))).toBe('thanksgiving'); // 4th Thursday 2026
    expect(seasonByDate(d('2026-11-27'))).toBe('fall');
    expect(seasonByDate(d('2026-07-04'))).toBeNull();
  });

  it('on by default, off keeps the brand; the old "holiday" choice means Christmas then New Year', () => {
    expect(seasonFor('off')).toBeNull();
    expect(seasonFor(undefined, d('2026-12-16'))?.key).toBe('christmas');
    expect(seasonFor('holiday', d('2026-12-16'))?.key).toBe('christmas');
    expect(seasonFor('holiday', d('2026-12-30'))?.key).toBe('newyear');
    expect(seasonFor('auto', d('2026-12-16'))?.deco).toBe('pine');
    expect(seasonFor('christmas', d('2026-07-04'))?.key).toBe('christmas');
  });

  it("the salon's own line wins over the built-in one", () => {
    const s = seasonFor('christmas')!;
    expect(seasonLine(s, 'vi', '  ')).toContain('Giáng sinh');
    expect(seasonLine(s, 'en', 'Holiday Gel Mani $35')).toBe('Holiday Gel Mani $35');
  });
});
