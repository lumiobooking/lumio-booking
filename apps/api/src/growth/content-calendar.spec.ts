import { contentCalendar, type CalendarInput } from './content-calendar';

const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: true, website: false };
const base: CalendarInput = { trade: 'NAIL', services: ['Gel-X Full Set', 'Spa Pedicure'], monthStart: '2026-12-01', daysInMonth: 31, today: '2026-12-17', postDays: [2, 4, 6], perWeek: 3, has, posted: {} };

describe('rt478 content calendar', () => {
  it('posts only on the salon’s own days, with the agency’s weekday subject and goal', () => {
    const c = contentCalendar(base);
    expect(c.days.every((d) => [2, 4, 6].includes(d.wd))).toBe(true);
    expect(c.days.length).toBe(14); // Tue/Thu/Sat in Dec 2026: 5 + 5 + 4
    const tue = c.days.find((d) => d.wd === 2)!;
    expect([tue.topic, tue.goal]).toEqual(['Kiến thức, mẹo hữu ích', 'Xây dựng chuyên môn']);
    expect(c.week.find((w) => w.wd === 1)!.on).toBe(false);
    expect(c.week.map((w) => w.day)).toEqual(['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật']);
  });
  it('every day says what to make, what to show, why it matters and how it is measured', () => {
    for (const d of contentCalendar({ ...base, postDays: [0, 1, 2, 3, 4, 5, 6], perWeek: 7 }).days) {
      expect(d.title && d.value && d.measure && d.channel).toBeTruthy();
      expect(d.show.length).toBeGreaterThan(1);
    }
  });
  it('marks a past day with its real post, a past day without one as missed', () => {
    const c = contentCalendar({ ...base, posted: { '2026-12-01': [{ platform: 'instagram', href: 'https://ig/p/1', img: null, text: 'Gel-X' }] } });
    expect(c.days.find((d) => d.date === '2026-12-01')!.status).toBe('done');
    expect(c.days.find((d) => d.date === '2026-12-03')!.status).toBe('missed');
    expect(c.days.find((d) => d.date === '2026-12-17')!.status).toBe('today');
    expect(c.days.find((d) => d.date === '2026-12-31')!.status).toBe('planned');
  });
  it('writes the subjects in the trade’s words, and never a before/after for massage', () => {
    expect(contentCalendar(base).matrix.find((m) => m.topic === 'Ưu đãi')!.ours).toBe('Weekday Special');
    expect(contentCalendar({ ...base, trade: 'RESTAURANT' }).matrix.find((m) => m.topic === 'Chuyển đổi')!.ours).toBe('Order Now');
    const m = contentCalendar({ ...base, trade: 'MASSAGE', postDays: [3], perWeek: 3 });
    expect(m.days[0].topic).toBe('Hình ảnh thực tế');
    expect(JSON.stringify(m.days)).not.toMatch(/Trước – sau cùng góc/);
  });
  it('says which needed channels the salon is missing', () => {
    const ch = contentCalendar(base).channels;
    expect(ch.find((c) => c.key === 'website')!.state).toBe('missing');
    expect(ch.find((c) => c.key === 'youtube')!.state).toBe('optional');
    expect(ch.find((c) => c.key === 'facebook')!.state).toBe('on');
    expect(contentCalendar({ ...base, trade: 'RESTAURANT' }).channels.find((c) => c.key === 'tiktok')!.state).toBe('missing');
  });
  it('rt482: nothing asks anyone to film; an item that hopes for a new photo says what runs without it', () => {
    for (const assets of [0, 40]) {
      const c = contentCalendar({ ...base, postDays: [0, 1, 2, 3, 4, 5, 6], perWeek: 7, assets });
      expect(JSON.stringify(c.days)).not.toMatch(/nhìn vào máy|Các bước:|Quay thật|quay từng/);
      for (const d of c.days) {
        expect(['lumio', 'existing', 'optional']).toContain(d.source);
        if (d.source === 'optional') expect(d.fallback).toBeTruthy(); else expect(d.fallback).toBeNull();
      }
      if (assets === 0) {
        expect(c.days.some((d) => d.source === 'existing')).toBe(false); // an empty bin: designed posts, plus the optional ones
        expect(c.days.filter((d) => d.source === 'lumio').length).toBeGreaterThan(c.days.length / 2);
      } else expect(c.days.some((d) => d.source === 'optional')).toBe(false);
    }
  });

  it('never invents a price', () => {
    expect(JSON.stringify(contentCalendar({ ...base, postDays: [0, 1, 2, 3, 4, 5, 6] }))).not.toMatch(/\$\d/);
  });
});
