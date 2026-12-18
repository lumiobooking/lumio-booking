import { contentCalendar } from './content-calendar';
import { routeNote } from './route-note';

const has = { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: false, website: false };
const cal = (month: string, region: 'US' | 'VN' | 'AU' | 'CA') => contentCalendar({ trade: 'NAIL', services: ['Gel X'], monthStart: `${month}-01`, daysInMonth: new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(), today: '2026-12-18', postDays: [], perWeek: 3, has, posted: {}, region });

describe('rt505 — the Vietnamese route note under the plan', () => {
  it('says the market, the post language, the holiday and where the offer went', () => {
    const n = routeNote(cal('2027-02', 'US'), 'US', 'en');
    expect(n.lead).toMatch(/^Tiệm ở Mỹ: bài đăng viết bằng tiếng Anh/);
    expect(n.lead).toContain('Valentine (14/2)');
    expect(n.lead).toContain('Bài ưu đãi dời lên 13/2 để kịp trước Valentine');
    expect(n.offerFor).toBe('Valentine');
    expect(n.rows).toHaveLength(15);
    expect(n.rows.find((r) => r.day === '2027-02-13')!.angle).toBe('Valentine Special');
  });

  it('Vietnam posts in Vietnamese, Québec in French, a quiet month says so', () => {
    expect(routeNote(cal('2027-02', 'VN'), 'VN', 'vi').lead).toMatch(/Tiệm ở Việt Nam: bài đăng viết bằng tiếng Việt/);
    expect(routeNote(cal('2027-03', 'CA'), 'CA', 'fr').langVi).toBe('tiếng Pháp (Québec)');
    const mar = routeNote(cal('2027-03', 'US'), 'US', 'en');
    expect(mar.offerFor).toBeNull();
    expect(mar.lead).toContain('Bài ưu đãi đăng ngày 27/3');
  });
});

describe('rt506 — three months side by side', () => {
  it('fifteen fixed subjects, a different post in every cell, moved days marked', () => {
    const { MONTH_SLOTS } = jest.requireActual('./content-calendar');
    const { threeMonths } = jest.requireActual('./route-note');
    const t = threeMonths(['2027-01', '2027-02', '2027-03'].map((m) => ({ month: m, plan: cal(m, 'US') })), MONTH_SLOTS);
    expect(t.months.map((m: { label: string }) => m.label)).toEqual(['Tháng 1/2027', 'Tháng 2/2027', 'Tháng 3/2027']);
    expect(t.rows).toHaveLength(15);
    const offer = t.rows.find((r: { slot: string }) => r.slot === 'offer')!;
    expect(offer.cells.map((c: { title: string }) => c.title)).toEqual(['New Year Special', 'Valentine Special', 'Spring Special']);
    expect(offer.cells[1].moved).toBe('13/2');
    const all = t.rows.flatMap((r: { cells: { title: string }[] }) => r.cells.map((c) => c.title));
    expect(new Set(all).size).toBeGreaterThanOrEqual(40);
  });
});

describe('rt507 — Reels every month, from ordinary phone clips', () => {
  const { contentCalendar: cc } = jest.requireActual('./content-calendar');
  const base = { trade: 'NAIL', services: ['Gel X'], monthStart: '2027-03-01', daysInMonth: 31, today: '2026-12-18', postDays: [], perWeek: 3, has, posted: {}, region: 'US' };
  it('seven Reels, four carousels, four photos — with or without clips in the bin', () => {
    for (const clips of [0, 5]) {
      const kinds = cc({ ...base, clips }).days.map((d: { kind: string }) => d.kind);
      expect(kinds.filter((k: string) => k === 'video')).toHaveLength(7);
      expect(kinds.filter((k: string) => k === 'carousel')).toHaveLength(4);
      expect(kinds.filter((k: string) => k === 'photo')).toHaveLength(4);
    }
  });
  it('the salon is never asked to learn filming; Lumio edits', () => {
    const withClips = cc({ ...base, clips: 3 }).days.find((d: { slot: string }) => d.slot === 'process');
    expect(withClips.show.join(' ')).toMatch(/Reel 15–30 giây dựng từ clip điện thoại tiệm gửi/);
    expect(withClips.show.join(' ')).toMatch(/quay bình thường.*Đội Lumio tự chọn đoạn, cắt/);
    expect(withClips.fallback).toMatch(/dựng Reel từ ảnh/);
    const noClips = cc({ ...base, clips: 0 }).days.find((d: { slot: string }) => d.slot === 'process');
    expect(noClips.show.join(' ')).toMatch(/Reel 15–30 giây dựng từ ảnh có sẵn trong kho/);
  });
});
