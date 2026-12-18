import { contentCalendar } from './content-calendar';
import { VOICE, placeWords } from './trade-voice';

const has = { facebook: true, instagram: true, tiktok: true, youtube: false, gbp: false, website: false };
const month = (trade: string, m = '2027-02', clips = 2) => contentCalendar({ trade, services: [], monthStart: `${m}-01`, daysInMonth: 28, today: '2026-12-18', postDays: [], perWeek: 3, has, posted: {}, region: 'US', clips }).days;
const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'BEAUTY', 'RESTAURANT', 'DENTAL'];
const NAIL_WORDS = /móng|nail|sơn gel|acrylic|dip powder|pedicure|manicure/i;

describe('rt511 — every trade in its own words, never a nail salon with a word swapped', () => {
  it('no trade but nails talks about nails, in any month', () => {
    for (const t of TRADES.filter((x) => x !== 'NAIL')) {
      for (const m of ['2027-01', '2027-02', '2027-03', '2027-10', '2027-12']) {
        const text = JSON.stringify(month(t, m));
        expect({ t, m, nail: NAIL_WORDS.test(text) }).toEqual({ t, m, nail: false });
      }
    }
  });

  it('a restaurant is a "quán", a clinic a "phòng khám" — never a "tiệm"', () => {
    for (const t of ['RESTAURANT', 'DENTAL']) expect(JSON.stringify(month(t))).not.toMatch(/(^|[^\p{L}])[Tt]iệm(?=[^\p{L}])/u);
    expect(placeWords('food', 'Lumio thiết kế theo màu và logo của tiệm')).toBe('Lumio thiết kế theo màu và logo của quán');
    expect(placeWords('nail', 'của tiệm')).toBe('của tiệm');
  });

  it('the month’s look is named the trade’s way', () => {
    const look = (t: string) => month(t).find((d) => d.slot === 'result')!.title;
    expect(look('NAIL')).toBe('Mẫu Valentine');
    expect(look('LASH')).toBe('Kiểu mi Valentine');
    expect(look('HAIR')).toBe('Kiểu tóc Valentine');
    expect(look('SPA')).toBe('Liệu trình Valentine');
    expect(look('MASSAGE')).toBe('Gói thư giãn Valentine');
    expect(look('RESTAURANT')).toBe('Món Valentine');
  });

  it('Reels say what this trade films — and what it must not', () => {
    const reel = (t: string, slot = 'hero') => month(t).find((d) => d.slot === slot)!.show.join(' ');
    expect(reel('DENTAL')).toMatch(/Không quay bệnh nhân/);
    expect(reel('MASSAGE')).toMatch(/Không quay khách đang massage/);
    expect(reel('SPA')).toMatch(/Không quay khách đang nằm/);
    expect(reel('RESTAURANT')).toMatch(/clip điện thoại quán gửi \(món ra bàn/);
    expect(reel('RESTAURANT')).toMatch(/Quán chỉ quay bình thường bằng điện thoại khi nấu và phục vụ/);
    expect(reel('NAIL')).toMatch(/cận cảnh tay hoặc chân/);
    for (const t of TRADES) expect(reel(t)).not.toMatch(/kịch bản|góc máy|ánh sáng|chân máy/);
  });

  it('every trade has every scene written', () => {
    for (const v of Object.values(VOICE)) for (const k of ['brand', 'hero', 'result', 'team', 'new', 'process', 'space'] as const) expect(v.clips[k].length).toBeGreaterThan(10);
  });
});
