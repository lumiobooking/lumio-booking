import { contentCalendar, type CalendarInput } from './content-calendar';
import { holidaysOf, regionOf, seasonOf } from './month-themes';

const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: false, website: false };
const cal = (month: string, o: Partial<CalendarInput> = {}) => contentCalendar({ trade: 'NAIL', services: ['Gel X', 'Pedicure', 'Dip Powder'], monthStart: `${month}-01`, daysInMonth: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(), today: '2026-12-18', postDays: [], perWeek: 3, has, posted: {}, region: 'US', ...o });
const titles = (m: string, o?: Partial<CalendarInput>) => Object.fromEntries(cal(m, o).days.map((d) => [d.slot, d.title]));

describe('rt503 — every month its own angles, holidays placed by themselves', () => {
  it('the same subject changes its angle month to month (the CEO’s Tháng 1 · 2 · 3)', () => {
    const [jan, feb, mar] = ['2027-01', '2027-02', '2027-03'].map((m) => titles(m));
    expect([jan.brand, feb.brand, mar.brand]).toEqual(['Câu chuyện tiệm', 'Điểm khác biệt của tiệm', 'Cách tiệm giữ chất lượng mỗi ngày']);
    expect([jan.tips, feb.tips, mar.tips]).toEqual(['Phân biệt Gel và Acrylic', 'Lợi ích của Pedicure', 'Cách chọn dáng móng']);
    expect([jan.faq, feb.faq, mar.faq]).toEqual(['Gel giữ được bao lâu?', 'Có cần đặt lịch trước không?', 'Nên làm móng bao lâu một lần?']);
    expect([jan.book, feb.book, mar.book]).toEqual(['Mời đặt lịch', 'Mời đi cùng bạn bè', 'Mời khách cũ quay lại']);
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
    const food = titles('2027-01', { trade: 'RESTAURANT', services: ['Phở bò'] });
    expect(lash.tips).toContain('Classic');
    expect(food.book).toContain('đặt bàn');
    expect(food.result).toBe('Món mùa đông');
  });
});
