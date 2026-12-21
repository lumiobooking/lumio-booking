import { contentCalendar } from './content-calendar';
import { contentPlan, famOf } from './content-plan';
import { drinkTrade, refineTrade } from './visibility';
import { tradeGroup } from './playbook';
import { shapeForTrade } from './trade-shape';

const MEAL = /nước dùng|từ bếp ra bàn|đầu bếp|người đứng bếp|đặt bàn|chan nước|lúc gắp|tiệc đông người|thực khách/i;

describe('rt537 — a café is not a restaurant', () => {
  it('the name decides when the industry says restaurant or other', () => {
    expect(refineTrade('RESTAURANT', 'COFFEE BREAK')).toBe('CAFE');
    expect(refineTrade('RESTAURANT', 'Star Glow Boba & Coffee')).toBe('BUBBLE_TEA');
    expect(refineTrade('SERVICE', 'Happy Cafe')).toBe('CAFE');
    expect(refineTrade('RESTAURANT', 'Saigon Palace Cafe - Vietnamese Restaurant')).toBe('RESTAURANT');
    expect(refineTrade('RESTAURANT', 'RICE FOOD & BoBa')).toBe('RESTAURANT');
    expect(refineTrade('FAST_FOOD', 'Bánh Mì Express')).toBe('FAST_FOOD');
    expect(drinkTrade('SUNNY Bakery')).toBe('BAKERY');
    expect(drinkTrade('Tiệm Trà Vườn Nắng')).toBe('BUBBLE_TEA');
    expect(refineTrade('NAIL', 'Coffee Nails')).toBe('NAIL');
    expect(famOf('CAFE')).toBe('cafe');
    expect(famOf('BAKERY')).toBe('bakery');
    expect(tradeGroup('CAFE')).toBe('fnb');
  });

  for (const [trade, word] of [['CAFE', /barista|đồ uống|ly/], ['BAKERY', /bánh|ra lò/]] as const) {
    it(`${trade}: the month speaks of ${trade === 'CAFE' ? 'drinks' : 'bread'}, never of a restaurant kitchen`, () => {
      for (const region of ['US', 'AU', 'VN'] as const) {
        const cal = contentCalendar({
          trade, services: [], monthStart: '2026-12-01', daysInMonth: 31, today: '2026-12-01', region,
          perWeek: 4, posted: {}, has: { facebook: true, instagram: true, tiktok: true, youtube: false, gbp: true, website: false, sms: true }, assets: 10, clips: 3,
        } as never);
        const text = JSON.stringify(cal.days.map((d) => [d.title, d.show, d.value, d.measure, d.fallback]));
        expect([region, MEAL.test(text) ? text.match(MEAL)![0] : null]).toEqual([region, null]);
        expect(text).toMatch(word);
      }
      const plan = contentPlan({ trade, services: [], city: 'Houston', phase: 'nen-tang', leak: null, monthStart: '2026-12-01', daysInMonth: 31 } as never);
      const shaped = shapeForTrade({ fam: famOf(trade), walk: true }, { plan } as never) as { plan: unknown };
      expect(MEAL.test(JSON.stringify(shaped.plan))).toBe(false);
    });
  }
});

import { drinkWords as dw549 } from './trade-voice';
describe('rt549 — a café is walked into, not booked', () => {
  it('rewrites the booking sentences of the shared plan for a café', () => {
    const t = dw549('cafe', 'Quảng cáo nhỏ cho 1 dịch vụ · đo xem tiền bỏ ra mang về bao nhiêu lịch hẹn · Còn chỗ tuần này · Khách muốn đến phải đặt được ngay');
    expect(t).toContain('1 món signature');
    expect(t).toContain('khách ghé quán');
    expect(t).not.toMatch(/dịch vụ|lịch hẹn|đặt được ngay/);
  });
  it('leaves a salon untouched', () => {
    expect(dw549('nail' as never, 'Quảng cáo nhỏ cho 1 dịch vụ')).toBe('Quảng cáo nhỏ cho 1 dịch vụ');
  });
});
