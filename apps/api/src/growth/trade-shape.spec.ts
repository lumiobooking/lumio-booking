import { isGardenName, seoTrade } from '../public/seo-trade';
import { famOf, contentPlan } from './content-plan';
import { contentCalendar } from './content-calendar';
import { contentMix } from './content-mix';
import { defaultKeywords, refineTrade } from './visibility';
import { tradeGroup, adPlan } from './playbook';
import { planCoverage } from './trade-coverage';
import { resolveMode } from './measure-mode';
import { shapeForTrade } from './trade-shape';

const BOOKING = /đặt lịch|lịch hẹn|\bthợ\b|tiệm làm đẹp|móng|nail|Book Now/i;

describe('rt535 — a bonsai garden is read as a garden', () => {
  it('the name decides: Vườn Tùng Nhật Bản AKITA is GARDEN, not a salon', () => {
    expect(isGardenName('Vườn Tùng Nhật Bản AKITA')).toBe(true);
    expect(isGardenName('Kim Nails & Spa')).toBe(false);
    expect(seoTrade({ businessType: 'SERVICE', storedIndustry: { key: 'SERVICE' }, tenantName: 'Vườn Tùng Nhật Bản AKITA' })).toBe('GARDEN');
    expect(refineTrade('SERVICE', 'Green Bonsai Garden')).toBe('GARDEN');
    expect(refineTrade('SERVICE', 'Lumio Insurance')).toBe('SERVICE');
    expect(famOf('GARDEN')).toBe('garden');
    expect(tradeGroup('GARDEN')).toBe('retail');
    expect(planCoverage('GARDEN')).toEqual({ ok: true });
  });

  it('is measured by calls, messages and visits — never by bookings', () => {
    expect(resolveMode({ choice: 'auto', fnb: false, booked60: 5, garden: true })).toMatchObject({ mode: 'walkin' });
    expect(resolveMode({ choice: 'booking', fnb: false, booked60: 0, garden: true }).mode).toBe('booking'); // the team can still decide
  });

  it('the month route, content mix and keywords speak of trees', () => {
    const cal = contentCalendar({
      trade: 'GARDEN', services: ['Tùng La Hán', 'Tùng Cối'], monthStart: '2026-12-01', daysInMonth: 31, today: '2026-12-10', region: 'VN',
      perWeek: 4, posted: {}, has: { facebook: true, instagram: false, tiktok: false, youtube: false, gbp: true, website: true, sms: true }, assets: 3, clips: 0,
    } as never);
    const text = JSON.stringify(cal.days.map((d) => [d.title, d.show, d.value, d.measure, d.fallback]));
    expect(BOOKING.test(text)).toBe(false);
    expect(text).toMatch(/vườn|cây/);
    const mix = contentMix('GARDEN', true);
    expect(mix.trade).toBe('nhà vườn cây cảnh');
    expect(BOOKING.test(JSON.stringify(mix))).toBe(false);
    expect(defaultKeywords('GARDEN', 'Vườn Tùng Nhật Bản AKITA')[0]).toBe('vườn cây cảnh gần đây');
    const plan = contentPlan({ trade: 'GARDEN', services: [], city: 'Đà Lạt', phase: 'nen-tang', leak: null, monthStart: '2026-12-01', daysInMonth: 31 } as never);
    expect(JSON.stringify(plan)).toMatch(/nhà vườn/);
  });

  it('ads lead to a call or a message, budgets in đồng in Vietnam', () => {
    const p = adPlan('retail', { mode: 'walkin', market: 'VN', spend: null, byChannel: {}, gbp: null } as never);
    expect(p.tiers[0].budget).toBe('3 triệu');
    expect(p.note).toMatch(/Zalo/);
    expect(JSON.stringify(p.formats)).not.toMatch(/giờ trống/);
  });

  it('the last pass drops booking-only rows and rewrites the words, never keys or links', () => {
    const v = shapeForTrade({ fam: 'garden', walk: true }, {
      checks: [{ key: 'services', title: 'Dịch vụ trên trang đặt lịch' }, { key: 'tz', title: 'Múi giờ của tiệm' }],
      systems: [{ key: 'booking', name: 'Đặt lịch online 24/7' }, { key: 'maps', name: 'Google Maps (tìm tiệm gần đây)' }],
      strategy: { lead: 'Khách đặt lịch được ngay qua link đặt lịch', href: 'https://lumiobooking.com/book/x' },
      mode: 'walkin',
    });
    expect(v.checks).toEqual([{ key: 'tz', title: 'Múi giờ của vườn' }]);
    expect(v.systems).toEqual([{ key: 'maps', name: 'Google Maps (tìm vườn gần đây)' }]);
    expect((v.strategy as { lead: string }).lead).toBe('Khách gọi, nhắn tin được ngay qua link gọi, nhắn tin');
    expect((v.strategy as { href: string }).href).toBe('https://lumiobooking.com/book/x');
  });

  it('a nail salon is untouched', () => {
    const view = { checks: [{ key: 'services', title: 'Dịch vụ trên trang đặt lịch' }], note: 'thợ làm móng' };
    expect(shapeForTrade({ fam: 'nail', walk: false }, view)).toEqual(view);
  });
});

describe('rt535 — the web gets the same words', () => {
  it('pairs compile and say the same thing as the server', () => {
    const v = shapeForTrade({ fam: 'garden', walk: true }, {}) as { tradeWords: [string, string, string][] };
    let t = 'Chủ tiệm: khách đặt lịch, thợ gửi ảnh, tiệm có 3 lịch hẹn';
    for (const [p, f, r] of v.tradeWords) t = t.replace(new RegExp(p, f), r);
    expect(t).toBe('Chủ vườn: khách liên hệ, người chăm cây gửi ảnh, vườn có 3 lượt liên hệ');
  });
});

import { shapeForTrade as sft554, walkinFoodWords } from './trade-shape';
describe('rt554 — a walk-in café speaks of visits, not bookings', () => {
  it('rewrites booking words for a café measured by contacts, in Vietnam', () => {
    const v = sft554({ fam: 'cafe', walk: true, vn: true }, { plan: { title: 'Bài Google: order trước, mang đi 24/7', why: 'Khách cũ mang về lịch hẹn', value: 'Quán hiện khi khách tìm "trà sữa near me"', show: 'Nút "Order Ahead" trỏ về trang đặt của quán' }, key: 'booking' });
    const s = JSON.stringify((v as { plan: unknown }).plan);
    expect(s).not.toMatch(/lịch hẹn|order trước|Order Ahead|near me|trang đặt/);
    expect(s).toContain('gần đây');
    expect((v as { key: string }).key).toBe('booking');
  });
  it('a salon with bookings is untouched', () => {
    const v = sft554({ fam: 'beauty' as never, walk: false, vn: false }, { a: 'Mời đặt lịch, xem lịch hẹn' });
    expect((v as { a: string }).a).toBe('Mời đặt lịch, xem lịch hẹn');
  });
  it('a US café keeps "near me"', () => {
    expect(walkinFoodWords('coffee near me', false)).toBe('coffee near me');
  });
});

describe('rt554 — the business name is never re-worded', () => {
  it('keeps "Tiệm Trà Vườn Nắng" while other "tiệm" become "quán"', () => {
    const v = sft554({ fam: 'cafe', walk: true, vn: true, keep: ['Tiệm Trà Vườn Nắng'] }, { title: 'Tiệm Trà Vườn Nắng: tiệm mình sẵn sàng' });
    expect((v as { title: string }).title).toBe('Tiệm Trà Vườn Nắng: quán mình sẵn sàng');
  });
});
