import { PICK_HOLD_DAYS, seasonByDate, seasonFor, seasonLine } from './season';

const d = (s: string) => new Date(`${s}T12:00:00`);

describe('season follows the calendar by itself', () => {
  it('US: each holiday ends on its date and the next starts the day after', () => {
    expect(seasonByDate(d('2026-12-16'), 'US')).toBe('christmas');
    expect(seasonByDate(d('2026-12-26'), 'US')).toBe('christmas');
    expect(seasonByDate(d('2026-12-27'), 'US')).toBe('newyear');
    expect(seasonByDate(d('2027-01-07'), 'US')).toBe('winter');
    expect(seasonByDate(d('2027-02-10'), 'US')).toBe('valentine');
    expect(seasonByDate(d('2027-02-15'), 'US')).toBe('winter');
    expect(seasonByDate(d('2027-05-09'), 'US')).toBe('mother'); // 2nd Sunday of May 2027
    expect(seasonByDate(d('2027-05-10'), 'US')).toBe('spring');
    expect(seasonByDate(d('2027-07-04'), 'US')).toBe('summer');
    expect(seasonByDate(d('2027-10-15'), 'US')).toBe('halloween');
    expect(seasonByDate(d('2026-11-26'), 'US')).toBe('thanksgiving'); // 4th Thursday 2026
    expect(seasonByDate(d('2026-11-27'), 'US')).toBe('fall');
  });

  it('Canada: Thanksgiving in October', () => {
    expect(seasonByDate(d('2027-10-11'), 'CA')).toBe('thanksgiving'); // 2nd Monday 2027
    expect(seasonByDate(d('2027-10-12'), 'CA')).toBe('halloween');
    expect(seasonByDate(d('2027-11-20'), 'CA')).toBe('fall');
  });

  it('Australia: seasons flipped, Christmas in summer', () => {
    expect(seasonByDate(d('2026-12-16'), 'AU')).toBe('christmas');
    expect(seasonByDate(d('2027-01-20'), 'AU')).toBe('summer');
    expect(seasonByDate(d('2027-07-10'), 'AU')).toBe('winter');
    expect(seasonByDate(d('2027-10-15'), 'AU')).toBe('spring');
  });

  it('Vietnam: Tết from two weeks before to three days after', () => {
    expect(seasonByDate(d('2027-01-23'), 'VN')).toBe('lunar'); // Tết 6/2/2027
    expect(seasonByDate(d('2027-02-09'), 'VN')).toBe('lunar');
    expect(seasonByDate(d('2027-02-10'), 'VN')).toBe('valentine');
    expect(seasonByDate(d('2027-01-23'), 'US')).toBe('winter');
  });
});

describe('the setting', () => {
  it('on by default; only off stays off', () => {
    expect(seasonFor(undefined, d('2026-12-16'))?.key).toBe('christmas');
    expect(seasonFor('off', d('2026-12-16'))).toBeNull();
    expect(seasonFor('holiday', d('2027-07-04'), { country: 'US' })?.key).toBe('summer');
  });

  it('a season picked by hand holds, then goes back to the calendar by itself', () => {
    const pickedAt = '2026-12-01T00:00:00Z';
    expect(seasonFor('winter', d('2026-12-16'), { pickedAt })?.key).toBe('winter');
    expect(seasonFor('winter', d('2027-03-20'), { pickedAt, country: 'US' })?.key).toBe('spring');
    expect(seasonFor('christmas', d('2027-07-04'))?.key).toBe('summer'); // no date = old pick
    expect(seasonFor('christmas', d('2027-12-10'))?.key).toBe('christmas'); // its own season again
    expect(PICK_HOLD_DAYS).toBe(45);
  });

  it("the salon's own line wins over the built-in one", () => {
    const s = seasonFor('christmas', d('2026-12-16'))!;
    expect(seasonLine(s, 'vi', '  ')).toContain('Giáng sinh');
    expect(seasonLine(s, 'en', 'Holiday Gel Mani $35')).toBe('Holiday Gel Mani $35');
  });
});

describe('which calendar', () => {
  it('an Australian salon filed under market US still gets the southern seasons', async () => {
    const { seasonCountry } = await import('./season');
    expect(seasonCountry('US', 'Australia/Perth')).toBe('AU');
    expect(seasonCountry('ca', 'America/Edmonton')).toBe('CA');
    expect(seasonCountry('', 'Asia/Ho_Chi_Minh')).toBe('VN');
  });
});

describe('rt737 the season line is of the shop’s own trade', () => {
  it('nails stay with nails; food speaks of a table; the salon’s own line still wins', () => {
    for (const k of ['christmas', 'newyear', 'lunar', 'valentine', 'spring', 'summer', 'mother', 'halloween', 'thanksgiving', 'fall', 'winter'] as const) {
      const s = seasonFor(k, d('2026-12-29'))!;
      for (const t of ['SPA', 'MASSAGE', 'HAIR', 'DENTAL', 'RESTAURANT', 'CAFE', 'SERVICE']) for (const l of ['vi', 'en'] as const) expect([k, t, /móng|\bset\b|nail|làm đẹp|pamper|colou?r/i.exec(seasonLine(s, l, null, t))?.[0] ?? null]).toEqual([k, t, null]);
    }
    const ny = seasonFor('newyear', d('2026-12-29'))!; expect(seasonLine(ny, 'vi', null, 'NAIL')).toBe('Năm mới, bộ móng mới: đặt lịch ngay'); expect(seasonLine(ny, 'vi', null, 'RESTAURANT')).toContain('đặt bàn'); expect(seasonLine(ny, 'vi', 'Gội 199k', 'SPA')).toBe('Gội 199k');
  });
});
