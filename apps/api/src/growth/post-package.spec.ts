import { cleanPackage, contentCalendar, packageFor } from './content-calendar';

const has = { facebook: true, instagram: true, tiktok: true, youtube: false, gbp: false, website: false };
const cal = (perMonth: number, videosPerMonth: number | null, days = 31) => contentCalendar({
  trade: 'CAFE', services: [], monthStart: '2027-01-01', daysInMonth: days, today: '2026-12-21', postDays: [], perWeek: 3, has, posted: {}, region: 'VN', clips: 2,
  perMonth, videosPerMonth,
}).days;

describe('rt550 — a package sold by the week (3 posts + 2 videos)', () => {
  it('cleans a weekly package and keeps a monthly one as it was', () => {
    expect(cleanPackage({ perMonth: 12, week: { photos: 3, videos: 2 } })).toEqual({ perMonth: 12, week: { photos: 3, videos: 2 } });
    expect(cleanPackage({ perMonth: 12 })).toEqual({ perMonth: 12, week: null });
    expect(cleanPackage({ week: { photos: 9, videos: 2 } }).week).toBeNull();
    expect(cleanPackage({ week: { photos: 0, videos: 0 } }).week).toBeNull();
  });

  it('a 31-day month gets 22 posts, 9 of them videos; February 20 and 8', () => {
    expect(packageFor({ perMonth: 15, week: { photos: 3, videos: 2 } }, 31)).toEqual({ perMonth: 22, videos: 9 });
    expect(packageFor({ perMonth: 15, week: { photos: 3, videos: 2 } }, 28)).toEqual({ perMonth: 20, videos: 8 });
    expect(packageFor({ perMonth: 12, week: null }, 31)).toEqual({ perMonth: 12, videos: null });
  });

  it('the calendar has exactly that many videos, spread across the month', () => {
    const days = cal(22, 9);
    expect(days).toHaveLength(22);
    const vids = days.filter((d) => (d as unknown as { item: { kind: string } }).item?.kind === 'video' || (d as unknown as { kind?: string }).kind === 'video');
    expect(vids).toHaveLength(9);
    const weeks = new Set(vids.map((d) => Math.min(4, Math.ceil(Number(d.date.slice(8, 10)) / 7))));
    expect(weeks.size).toBeGreaterThanOrEqual(4);
  });

  it('a monthly package keeps the route mix (no forced count)', () => {
    expect(cal(15, null).length).toBe(15);
  });
});

import { holidaysOf, monthTheme } from './month-themes';
describe('rt555 — a shop in Vietnam reads Vietnamese offers', () => {
  it('Noel / New Year / Tết offers are said in Vietnamese', () => {
    expect(monthTheme('cafe', '2026-12', 'VN', 'x').offer).toBe('Ưu đãi Noel');
    expect(monthTheme('cafe', '2027-01', 'VN', 'x').offer).toBe('Ưu đãi Năm mới');
    expect(holidaysOf('2027-01', 'US')[0].short).toBe('New Year');
    expect(monthTheme('nail', '2026-12', 'US', 'x').offer).toBe('Christmas Special');
  });
  it('the calendar of a Vietnamese café has no English call to action', () => {
    const days = contentCalendar({ trade: 'CAFE', services: [], monthStart: '2027-03-01', daysInMonth: 31, today: '2026-12-21', postDays: [], perWeek: 3, has, posted: {}, region: 'VN', clips: 2, perMonth: 15 }).days;
    expect(JSON.stringify(days)).not.toMatch(/Order Ahead|Book Now|Special/);
  });
});
