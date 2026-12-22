import { contentCalendar, type CalendarInput } from './content-calendar';
import { holidaysOf, regionOf, seasonOf } from './month-themes';

const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: false, website: false };
const cal = (month: string, o: Partial<CalendarInput> = {}) => contentCalendar({ trade: 'NAIL', services: ['Gel X', 'Pedicure', 'Dip Powder'], monthStart: `${month}-01`, daysInMonth: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(), today: '2026-12-18', postDays: [], perWeek: 3, has, posted: {}, region: 'US', ...o });
const titles = (m: string, o?: Partial<CalendarInput>) => Object.fromEntries(cal(m, o).days.map((d) => [d.slot, d.title]));

describe('rt503 — every month its own angles, holidays placed by themselves', () => {
  it('the same subject changes its angle month to month (the CEO’s Tháng 1 · 2 · 3)', () => {
    const [jan, feb, mar] = ['2027-01', '2027-02', '2027-03'].map((m) => titles(m));
    expect([jan.brand, feb.brand, mar.brand]).toEqual(['Happy New Year: lời chúc từ tiệm', 'Điểm khác biệt của tiệm', 'Cách tiệm giữ chất lượng mỗi ngày']);
    expect([jan.tips, feb.tips, mar.tips]).toEqual(['Phân biệt Gel và Acrylic', 'Lợi ích của Pedicure', 'Cách chọn dáng móng']);
    expect([jan.faq, feb.faq, mar.faq]).toEqual(['Có gift card mùa lễ? Đặt lịch dùng ngay', 'Có cần đặt lịch trước không?', 'Nên làm móng bao lâu một lần?']);
    expect([jan.book, feb.book, mar.book]).toEqual(['Mở đặt lịch Valentine: mẫu Valentine', 'Mời đi cùng bạn bè', 'Mời khách cũ quay lại']);
    expect(new Set([jan.hero, feb.hero, mar.hero]).size).toBe(3); // the salon's services take turns
  });

  it('names the season’s design and the holiday’s offer', () => {
    expect(titles('2027-01')).toMatchObject({ result: 'Mẫu mùa đông', offer: 'Weekday Special' }); // rt571: New Year (1/1) is past by the offer post
    expect(titles('2027-02')).toMatchObject({ result: 'Mẫu Valentine', offer: 'Valentine Special' });
    expect(titles('2027-03')).toMatchObject({ result: 'Mẫu mùa xuân', offer: 'Spring Special' });
    expect(titles('2027-10')).toMatchObject({ result: 'Mẫu Halloween', offer: 'Halloween Special' });
  });

  it('moves the offer post to just before the holiday', () => {
    const feb = cal('2027-02').days;
    expect(feb.find((d) => d.slot === 'offer')!.date).toBe('2027-02-13'); // Valentine 14/2
    expect(feb.find((d) => d.slot === 'offer')!.show[1]).toContain('Valentine');
    expect(cal('2026-12').days.find((d) => d.slot === 'offer')!.date).toBe('2026-12-23'); // Christmas 25/12
    expect(cal('2027-03').days.find((d) => d.slot === 'offer')!.date).toBe('2027-03-27'); // no big holiday: stays
  });

  it('knows each market’s holidays and hemisphere', () => {
    expect(holidaysOf('2027-05', 'US').map((h) => h.date)).toContain('2027-05-09'); // Mother's Day, 2nd Sunday
    expect(holidaysOf('2027-11', 'US').map((h) => h.short)).toEqual(['Thanksgiving', 'Black Friday']);
    expect(holidaysOf('2027-11', 'US')[0].date).toBe('2027-11-25');
    expect(holidaysOf('2027-10', 'CA').map((h) => h.short)).toContain('Thanksgiving');
    expect(holidaysOf('2027-02', 'VN')[0]).toMatchObject({ date: '2027-02-06', short: 'Tết', big: true });
    expect(holidaysOf('2027-10', 'VN').map((h) => h.short)).toContain('20/10');
    expect(seasonOf('2026-12', 'AU').vi).toBe('mùa hè');
    expect(seasonOf('2026-12', 'US').vi).toBe('mùa đông');
    expect(regionOf('US', 'Australia/Perth')).toBe('AU');
    expect(regionOf('VN', 'Asia/Ho_Chi_Minh')).toBe('VN');
  });

  it('Vietnam’s February is Tết, not Valentine', () => {
    expect(titles('2027-02', { region: 'VN' })).toMatchObject({ result: 'Mẫu Tết Nguyên Đán', offer: 'Ưu đãi Tết' });
  });

  it('every trade gets its own angles', () => {
    const lash = titles('2027-01', { trade: 'LASH' });
    const food = titles('2027-01', { trade: 'RESTAURANT', services: ['Cơm tấm'] });
    expect(lash.tips).toContain('Classic');
    expect(food.book).toMatch(/[Đđ]ặt bàn/);
    expect(food.result).toBe('Món mùa đông');
  });
});

describe('rt574 a month a client reads as planned by a person', () => {
  it('a repeated subject gets another angle; only the featured service and the offer pair a photo with a video', () => {
    const days = cal('2027-01', { week: { photos: 3, videos: 2 } }).days;
    const twice = days.map((d) => d.title).filter((t, i, a) => a.indexOf(t) !== i);
    expect(twice.length).toBeLessThanOrEqual(2);
  });
  it('New Year’s Day greets; January’s offer comes in week 2; the month ends opening Valentine', () => {
    const days = cal('2027-01', { week: { photos: 3, videos: 2 } }).days;
    expect(days[0].title).toMatch(/Happy New Year/);
    const offers = days.filter((d) => d.slot === 'offer').map((d) => Number(d.date.slice(8)));
    expect(offers.every((d) => d >= 7 && d <= 14)).toBe(true);
    expect(days[days.length - 1].title).toMatch(/Valentine/);
    expect(JSON.stringify(days)).toMatch(/gift card mùa lễ/);
  });
  it('a phở shop is told by its menu in Vietnamese ("Phở bò"), not only by "pho"', () => {
    const food = titles('2027-01', { trade: 'RESTAURANT', services: ['Phở bò tái'] });
    expect(JSON.stringify(food)).toMatch(/nước dùng/);
  });
  it('Vietnam opens Tết bookings, and a spa opens Mother’s Day in April', () => {
    expect(JSON.stringify(cal('2027-01', { region: 'VN' }).days)).toMatch(/Tết/);
    expect(JSON.stringify(cal('2027-04', { trade: 'SPA', services: ['Facial'] }).days)).toMatch(/Ngày của Mẹ/);
  });
});
