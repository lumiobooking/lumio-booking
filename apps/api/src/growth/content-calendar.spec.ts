import { contentCalendar, type CalendarInput } from './content-calendar';

const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: true, website: false };
const base: CalendarInput = { trade: 'NAIL', services: ['Gel-X Full Set', 'Spa Pedicure'], monthStart: '2026-12-01', daysInMonth: 31, today: '2026-12-17', postDays: [2, 4, 6], perWeek: 3, has, posted: {} };

describe('rt478 content calendar', () => {
  it('rt501: the month plan — fifteen subjects, every other day (1, 3 … 29), each with its goal', () => {
    const c = contentCalendar({ ...base, monthStart: '2027-03-01', today: '2027-02-20' }); // March (US): no big holiday, nothing moves
    expect(c.days.map((d) => Number(d.date.slice(8)))).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29]);
    expect(c.days.map((d) => d.topic)).toEqual(['Giới thiệu thương hiệu', 'Dịch vụ nổi bật', 'Kiến thức hữu ích', 'Hình ảnh kết quả thực tế', 'Vấn đề và giải pháp', 'Giới thiệu đội ngũ', 'Review khách hàng', 'Sản phẩm hoặc dịch vụ mới', 'Quy trình thực hiện dịch vụ', 'Mẹo chăm sóc tại nhà', 'Câu hỏi thường gặp', 'Không gian và trải nghiệm', 'Chủ đề tương tác', 'Ưu đãi hoặc dịch vụ nổi bật', 'Mời đặt lịch hoặc quay lại']);
    expect(c.days.map((d) => d.goal)).toEqual(['Nhận diện', 'Tạo nhu cầu', 'Chuyên môn', 'Niềm tin', 'Thuyết phục', 'Uy tín', 'Niềm tin', 'Tạo nhu cầu', 'Chuyên nghiệp', 'Giá trị hữu ích', 'Giải đáp thắc mắc', 'Thương hiệu', 'Tương tác', 'Chuyển đổi', 'Doanh thu']);
    expect(c.week).toHaveLength(15);
    expect(c.perMonth).toBe(15);
    const feb = contentCalendar({ ...base, monthStart: '2027-02-01', daysInMonth: 28 }).days;
    expect(feb).toHaveLength(15);
    expect(feb[feb.length - 1].date).toBe('2027-02-28'); // the last subject keeps February's last day
  });
  it('rt501: written in the trade’s own words', () => {
    const nail = contentCalendar(base).days;
    const food = contentCalendar({ ...base, trade: 'RESTAURANT' }).days;
    const dental = contentCalendar({ ...base, trade: 'DENTAL' }).days;
    expect(nail.find((d) => d.slot === 'process')!.show.join(' ')).toContain('dũa form');
    expect(JSON.stringify(food)).toMatch(/bếp/);
    expect(food.find((d) => d.slot === 'book')!.title).toMatch(/Mời/);
    expect(dental.find((d) => d.slot === 'faq')!.show.join(' ') + dental.find((d) => d.slot === 'faq')!.title).toMatch(/[Bb]ảo hiểm|khám/);
    expect(dental.find((d) => d.slot === 'result')!.topic).toContain('không trước–sau');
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
    expect(c.days.find((d) => d.date === '2026-12-29')!.status).toBe('planned');
  });
  it('writes the subjects in the trade’s words, and never a before/after for massage', () => {
    expect(contentCalendar(base).matrix.find((m) => m.topic === 'Ưu đãi')!.ours).toBe('Weekday Special');
    expect(contentCalendar({ ...base, trade: 'RESTAURANT' }).matrix.find((m) => m.topic === 'Chuyển đổi')!.ours).toBe('Order Now');
    const m = contentCalendar({ ...base, trade: 'MASSAGE' });
    expect(m.days.find((d) => d.slot === 'result')!.topic).toBe('Hình ảnh thực tế (không trước–sau)');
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

describe('rt570 weekly package — exact posts and videos per Mon–Sun week', () => {
  const weekOf = (d: string) => { const t = new Date(d + 'T00:00:00Z'); const back = (t.getUTCDay() + 6) % 7; return new Date(t.getTime() - back * 864e5).toISOString().slice(0, 10); };
  it('3 posts + 2 videos a week: every full week has exactly 5, of them 2 videos', () => {
    const c = contentCalendar({ ...base, monthStart: '2027-02-01', daysInMonth: 28, today: '2027-01-20', week: { photos: 3, videos: 2 } });
    const by: Record<string, { n: number; v: number }> = {};
    for (const d of c.days) { const k = weekOf(d.date); by[k] = by[k] || { n: 0, v: 0 }; by[k].n++; if (d.format === 'video' || /video|reel/i.test(String(d.format))) by[k].v++; }
    expect(Object.keys(by)).toHaveLength(4);
    for (const w of Object.values(by)) expect(w.n).toBe(5);
    expect(c.days).toHaveLength(20);
  });
  it('a partial first week gets a share by its days, not a full week', () => {
    const c = contentCalendar({ ...base, monthStart: '2027-01-01', daysInMonth: 31, today: '2026-12-20', week: { photos: 3, videos: 2 } });
    const first = c.days.filter((d) => d.date <= '2027-01-03');
    expect(first.length).toBeLessThan(5);
    expect(c.days.filter((d) => d.date >= '2027-01-04' && d.date <= '2027-01-10')).toHaveLength(5);
  });
});

describe('rt571 a phở shop gets a phở plan, in a kitchen’s words', () => {
  const pho = () => contentCalendar({ ...base, trade: 'RESTAURANT', name: 'Pho Anh Vu East Vancouver', region: 'CA', services: ['Phở bò tái', 'Bún bò Huế'], monthStart: '2027-01-01', daysInMonth: 31, today: '2026-12-22', week: { photos: 3, videos: 2 } });
  it('its own subjects: broth, how to order, takeout, Tết coming', () => {
    const t = JSON.stringify(pho().days);
    expect(t).toMatch(/nước dùng/);
    expect(t).toMatch(/tái, nạm, gầu/);
    expect(t).toMatch(/Lunar New Year/);
    expect(t).toMatch(/order mang về/);
  });
  it('no salon words, no stand-in dish name, no past holiday on the offer', () => {
    const t = JSON.stringify(pho().days);
    expect(t).not.toMatch(/thợ|mã QR|trang đặt lịch|lịch của (tiệm|quán)|mất bao lâu|Món đặc trưng|Mời đặt bàn|New Year Special/);
    expect(pho().days.map((d) => d.topic)).toContain('Món nổi bật');
  });
  it('another restaurant keeps the restaurant subjects, without salon words', () => {
    const t = JSON.stringify(contentCalendar({ ...base, trade: 'RESTAURANT', name: 'Golden Steak House', services: ['Ribeye'] }).days);
    expect(t).not.toMatch(/nước dùng ninh|tái, nạm/);
    expect(t).not.toMatch(/thợ|mã QR|trang đặt lịch/);
  });
});

describe('rt575 a week that crosses two months keeps the package', () => {
  it('28/12–3/1 on 3 posts + 1 video: 4 posts in all, December and January together', async () => {
    const { weeklyDays } = await import('./content-calendar');
    const dec = weeklyDays('2026-12-01', 31, { photos: 3, videos: 1 }).filter((d) => d.day >= 28);
    const jan = weeklyDays('2027-01-01', 31, { photos: 3, videos: 1 }).filter((d) => d.day <= 3);
    expect(dec.length + jan.length).toBe(4);
    expect([...dec, ...jan].filter((d) => d.video)).toHaveLength(1);
  });
  it('every full week has exactly the package, on the same weekdays', async () => {
    const { weeklyDays } = await import('./content-calendar');
    const feb = weeklyDays('2027-02-01', 28, { photos: 3, videos: 2 });
    expect(feb).toHaveLength(20);
    expect(feb.filter((d) => d.video)).toHaveLength(8);
  });
});
