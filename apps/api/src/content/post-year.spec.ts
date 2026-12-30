/** rt745 — a post for 2027 waited with "We're opening 2025" in it. */
import { fixYears, yearSlips } from './post-year';

const NY = '2027-01-01T18:00:00Z'; const DEC = '2026-12-31T18:00:00Z'; const JUN = '2027-06-10T18:00:00Z';

describe('rt745 the year a post names', () => {
  it.each<[string, string, string]>([
    ["We're opening 2025 with warm soaks and a slow, relaxing massage.", NY, '2027'], ['Happy New Year 2026 from all of us!', NY, '2027'], ['Chúc mừng năm mới 2025!', NY, '2027'], ['Bonne année 2025 à toutes', NY, '2027'],
    ['Step into 2025 with fresh nails', DEC, '2027'], ['Thank you for a beautiful 2025', DEC, '2026'], ['Cảm ơn khách đã đồng hành cùng tiệm suốt năm 2025', DEC, '2026'],
  ])('%s (%s)', (text, at, want) => {
    const got = yearSlips(text, at); expect(got).toHaveLength(1); expect(got[0].expected).toBe(want); expect(fixYears(text, at)).toContain(want); expect(yearSlips(fixYears(text, at), at)).toEqual([]);
  });
  it.each<[string, string]>([
    ['Happy New Year 2027!', NY], ['Happy New Year 2027!', DEC], ['Thank you for a beautiful 2026', DEC], ['Thank you for 2026', NY], ["WHAT'S YOUR FIRST NAIL LOOK OF 2027?", DEC],
    ['Open since 2025, and still family run', NY], ['Welcome to our shop, established 2024', JUN], ['Best of Austin 2025 winner', JUN], ['Chào mừng đến tiệm, thành lập từ 2025', JUN], ['We opened in 2025. Thank you!', NY],
    ['Welcome! 📍 2025 Balcones Drive', '2027-06-10T00:00:00Z'], ['Book: (512) 2025-123', JUN], ['Welcome gift: $2025', JUN], ['', NY],
  ])('leaves alone: %s (%s)', (text, at) => { expect(yearSlips(text, at)).toEqual([]); expect(fixYears(text, at)).toBe(text); });
  it('judges nothing without a date', () => { expect(yearSlips('Happy New Year 2020', null)).toEqual([]); expect(yearSlips('Happy New Year 2020', 'x')).toEqual([]); });
});
