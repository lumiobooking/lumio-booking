/**
 * rt408 — the owner types what they want; the sentence becomes the plan.
 * Rules read the numbers; a model may only fill gaps; limits always hold.
 */
import { type PlanInput, planProblems } from './ads-plan';
import { applyCommand, mergeCommand, parseCommand } from './ads-command';

const today = '2026-12-14';
const services = ['Gel manicure', 'Pedicure', 'Dip powder', 'Nối mi'];
const base: PlanInput = {
  name: 'Đặt lịch 12/15', dailyCents: 1000, days: 7, startDay: '2026-12-15', address: '123 Main St, Gilbert, AZ 85234', radiusMi: 6, ageMin: 20, ageMax: 60, gender: 'women',
  destination: 'https://lumiobooking.com/book/lumio-salon', message: 'Lumio Salon in Gilbert. Choose your service and time online in under a minute.', headline: 'Book your appointment at Lumio Salon', imageUrl: 'https://cdn.lumiobooking.com/a.jpg',
};

describe('rt408 reading the sentence', () => {
  it('the example from the brief', () => {
    expect(parseCommand('chạy quảng cáo gel manicure Giáng sinh, $20 mỗi ngày trong 10 ngày, khách nữ quanh tiệm 5 dặm', today, services))
      .toEqual({ dailyCents: 2000, days: 10, gender: 'women', radiusMi: 5, focus: 'Gel manicure' });
  });
  it.each([
    ['$20/ngày 7 ngày', { dailyCents: 2000, days: 7 }],
    ['20 đô một ngày, chạy 2 tuần', { dailyCents: 2000, days: 14 }],
    ['run ads $15 a day for 10 days', { dailyCents: 1500, days: 10 }],
    ['tổng $300 trong 10 ngày', { totalCents: 30000, days: 10 }],
    ['$500 total, one week', { totalCents: 50000, days: 7 }],
    ['quảng cáo 25 đô', { dailyCents: 2500 }],
    ['quảng cáo $400', { totalCents: 40000 }],
    ['chạy 1 tháng', { days: 30 }],
    ['bán kính 8 km', { radiusMi: 5 }],
    ['within 10 miles, men and women', { radiusMi: 10, gender: 'all' }],
    ['khách nam 25-45 tuổi', { gender: 'men', ageMin: 25, ageMax: 45 }],
    ['độ tuổi từ 30 đến 55', { ageMin: 30, ageMax: 55 }],
    ['bắt đầu từ mai', { startDay: '2026-12-15' }],
    ['chạy hôm nay', { startDay: '2026-12-14' }],
    ['bắt đầu 2026-12-20', { startDay: '2026-12-20' }],
    ['từ ngày 5/1', { startDay: '2027-01-05' }],
  ])('"%s"', (text, want) => expect(parseCommand(text, today, services)).toEqual(want));

  it('"Việt Nam" is not a gender, and a date range is not an age', () => {
    expect(parseCommand('quảng cáo cho khách Việt Nam quanh tiệm', today).gender).toBeUndefined();
    expect(parseCommand('chạy từ 20-27 tháng này', today).ageMin).toBeUndefined();
  });
  it('"$20 mỗi ngày" is a budget, not "20 days"', () => {
    expect(parseCommand('$20 mỗi ngày', today).days).toBeUndefined();
    expect(parseCommand('20 đô/ngày', today)).toEqual({ dailyCents: 2000 });
  });
  it('notices a price or an offer in the sentence', () => {
    expect(parseCommand('quảng cáo pedicure giảm 20%, $15 mỗi ngày', today, services)).toMatchObject({ dailyCents: 1500, offer: true, focus: 'Pedicure' });
    expect(parseCommand('gel manicure $35, ngân sách $20/ngày', today, services).offer).toBe(true);
    expect(parseCommand('$20/ngày, tổng $200', today).offer).toBeUndefined();
  });
  it('an empty or huge sentence is handled', () => {
    expect(parseCommand('', today)).toEqual({});
    expect(parseCommand('x'.repeat(5000) + ' $20/ngày', today)).toEqual({});
  });
});

describe('rt408 a model may fill gaps, never override', () => {
  it('a number the rules read wins', () => {
    const c = mergeCommand({ dailyCents: 2000 }, { dailyUsd: 500, days: 9, gender: 'men' }, '$20/ngày');
    expect(c).toEqual({ dailyCents: 2000, days: 9, gender: 'men' });
  });
  it('a focus must be words the owner wrote, with no price in it', () => {
    expect(mergeCommand({}, { focus: 'Christmas nail art' }, 'run ads for christmas nail art').focus).toBe('Christmas nail art');
    expect(mergeCommand({}, { focus: 'Botox injections' }, 'run ads for christmas nails').focus).toBeUndefined();
    expect(mergeCommand({}, { focus: 'nails 50% off' }, 'nails 50% off').focus).toBeUndefined();
  });
  it('no model, no change', () => expect(mergeCommand({ days: 3 }, null, 'x')).toEqual({ days: 3 }));
});

describe('rt408 the command laid over the plan, inside a plan’s limits', () => {
  it('takes what was said and says so', () => {
    const r = applyCommand(base, { dailyCents: 2000, days: 10, radiusMi: 5, gender: 'women', focus: 'Gel manicure' }, today);
    expect(r.input).toMatchObject({ dailyCents: 2000, days: 10, radiusMi: 5, gender: 'women', name: 'Gel manicure' });
    expect(r.understood).toHaveLength(5);
    expect(r.adjusted).toEqual([]);
    expect(planProblems(r.input, { dailyCents: 2000, until: '2026-12-24', title: '' })).toEqual([]);
  });
  it('a total is split over the days', () => {
    expect(applyCommand(base, { totalCents: 30000, days: 10 }, today).input.dailyCents).toBe(3000);
    expect(applyCommand(base, { totalCents: 30000 }, today).input.dailyCents).toBe(4285); // over the plan's own 7 days
  });
  it('clamps what a plan cannot hold, and says what it changed', () => {
    const r = applyCommand(base, { dailyCents: 100, days: 90, radiusMi: 80, ageMin: 16, ageMax: 70, startDay: '2026-12-01' }, today);
    expect(r.input).toMatchObject({ dailyCents: 300, days: 30, radiusMi: 25, ageMin: 18, ageMax: 65, startDay: today });
    expect(r.adjusted).toHaveLength(5);
  });
  it('an offer in the command is not written by the AI, and the owner is told', () => {
    expect(applyCommand(base, { offer: true }, today).adjusted[0]).toMatch(/không tự viết giá hay ưu đãi/);
  });
  it('an empty command changes nothing', () => {
    expect(applyCommand(base, {}, today)).toEqual({ input: base, understood: [], adjusted: [] });
  });
});
