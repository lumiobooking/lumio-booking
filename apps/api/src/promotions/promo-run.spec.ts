import { FOOD_TRADES, briefFor, cardBonus, cleanAsk, currentRun, dayGap, fallbackCopy, giftFor, giftIdea, goesWith, headlineOf, lateSlot, money, offerLine, offerShort, phaseOf, postDays, readStore, runningOn, statesOffer, subOf, withOffer, type PromoRun } from './promo-run';
import { INDUSTRIES } from '../common/industry';
import { stripFlags } from '../content/no-flags';
import { wrongLanguage, wrongLanguageLines } from '../content/lang-guard';

const run = (o: Partial<PromoRun> = {}): PromoRun => ({ id: 'r1', kind: 'gift', status: 'running', gift: 'Free nail art on 2 nails', percent: 0, amountCents: 0, currency: 'USD', categoryId: 'gel', categoryName: 'Gel Manicure', startDate: '2026-12-27', endDate: '2027-01-10', posts: [], createdAt: '', createdBy: null, sentAt: null, agreedAt: null, agreedBy: null, stoppedAt: null, changeNote: null, ...o });
const LANGS = ['en', 'vi', 'fr'] as const;

describe('rt711 — a promotion', () => {
  it('is off by itself the day after its last day, with nothing to run', () => {
    expect(phaseOf(run(), '2027-01-10')).toBe('running');
    expect(phaseOf(run(), '2027-01-11')).toBe('ended');
    expect(currentRun({ code: null, runs: [run()] }, '2027-01-11')).toBeNull();
    expect(giftFor({ code: null, runs: [run()] }, '2027-01-11', ['gel'])).toBeNull();
  });
  it('gives nothing before the owner agrees, nor after it is stopped', () => {
    for (const status of ['draft', 'waiting', 'stopped'] as const) {
      expect(runningOn({ code: null, runs: [run({ status })] }, '2027-01-02')).toBeNull();
      expect(cardBonus({ code: null, runs: [run({ status, kind: 'card', percent: 10 })] }, '2027-01-02')).toBe(0);
    }
    expect(cardBonus({ code: null, runs: [run({ kind: 'card', percent: 10 })] }, '2027-01-02')).toBe(10);
  });
  it('gives the gift only with the service it goes with, whichever of the booked services that is', () => {
    const s = { code: null, runs: [run()] };
    expect(giftFor(s, '2027-01-02', ['pedi', 'gel'])?.gift).toBe('Free nail art on 2 nails');
    expect(giftFor(s, '2027-01-02', ['pedi'])).toBeNull();
    expect(giftFor({ code: null, runs: [run({ categoryId: null })] }, '2027-01-02', [null])).not.toBeNull();
  });
  it('reads whatever is stored without falling over', () => {
    expect(readStore(null)).toEqual({ code: null, runs: [] });
    expect(readStore({ runs: [{ id: 'x' }, 'a', null, { ...run(), kind: 'free money' }, run()] }).runs).toHaveLength(1);
  });
});

describe('the words', () => {
  it('state the offer and its last day exactly, in one language', () => {
    expect(offerLine(run(), 'en', '2026-12-27')).toBe('Free nail art on 2 nails with Gel Manicure.\nNow through January 10.');
    expect(offerLine(run({ startDate: '2027-01-04' }), 'en', '2027-01-02')).toContain('From January 4 through January 10.');
    expect(offerShort(run({ gift: 'vẽ 2 móng miễn phí', categoryName: 'Sơn gel' }), 'vi')).toBe('Tặng vẽ 2 móng miễn phí khi làm Sơn gel');
    expect(offerShort(run({ gift: 'Tặng vẽ 2 móng', categoryName: null }), 'vi')).toBe('Tặng vẽ 2 móng');
    expect(offerShort(run({ kind: 'percent', percent: 10, categoryName: 'Pedicure' }), 'en')).toBe('10% off Pedicure');
    expect(LANGS.map((l) => offerShort(run({ kind: 'percent', percent: 10, categoryName: null, food: true }), l))).toEqual(['10% off your bill', 'Giảm 10% hoá đơn', '10 % de rabais sur l\'addition']);
    expect(headlineOf(run({ kind: 'percent', percent: 10, categoryName: null }), 'fr', 0, 3)).toBe('10 % de rabais'); // whole words, never cut
    expect(fallbackCopy('vi', 0, 3, true)).not.toMatch(/tiệm|Đặt lịch/);
    expect(offerShort(run({ kind: 'card', percent: 10, amountCents: 10000 }), 'en')).toBe('Buy a $100 gift card, spend $110');
    expect(offerShort(run({ kind: 'card', percent: 10, amountCents: 50000000, currency: 'VND' }), 'vi')).toBe('Mua thẻ quà 500.000đ, dùng được 550.000đ');
    expect(money(123456700, 'VND')).toBe('1.234.567đ');
  });
  it('are in the shop\'s language for every trade, short enough for the picture, with no flag', () => {
    for (const ind of INDUSTRIES) for (const lang of LANGS) for (const kind of ['gift', 'percent', 'card'] as const) for (const n of [0, 1, 2]) {
      const r = run({ kind, gift: giftIdea(ind.key, lang), percent: 10, amountCents: 10000, categoryName: null, food: FOOD_TRADES.includes(ind.key) });
      const head = headlineOf(r, lang, n, 3);
      expect(head.length).toBeLessThanOrEqual(34);
      const text = withOffer(fallbackCopy(lang, n, 3, r.food), offerLine(r, lang, '2026-12-28'));
      expect([ind.key, lang, wrongLanguageLines(text, lang, 'Lumio Salon')]).toEqual([ind.key, lang, []]);
      expect([head, wrongLanguage(head, lang, 'Lumio Salon')]).toEqual([head, false]);
      expect(stripFlags(`${head}${text}${subOf(r, lang)}`)).toBe(`${head}${text}${subOf(r, lang)}`);
      expect(text).not.toMatch(/guarantee|cam kết|đảm bảo|best|tốt nhất|review|đánh giá/i);
    }
  });
  it('never leave the offer to the AI: a number, a price, a date or a review in its words drops them', () => {
    for (const bad of ['Get 20% off today', 'Only $5!', 'Chỉ 50.000đ', 'Until 10/01', 'half price nails', 'leave a review', 'giảm 20 phần trăm']) expect(statesOffer(bad)).toBe(true);
    for (const ok of ['Pick your art. We paint while you relax.', 'Choose two nails and a colour.', 'Bạn chọn mẫu, tiệm vẽ.']) expect(statesOffer(ok)).toBe(false);
    for (const lang of LANGS) for (const n of [0, 1, 2]) expect(statesOffer(fallbackCopy(lang, n, 3))).toBe(false);
    expect(briefFor(run(), 'en', 2, 3).detail).toContain('Do NOT repeat the offer');
  });
  it('put the offer right under the hook, once', () => {
    const a = withOffer('Hook.\n\nMiddle.\n\nBook.', 'OFFER.\nUntil.'); expect(a).toBe('Hook.\n\nOFFER.\nUntil.\n\nMiddle.\n\nBook.'); expect(withOffer(a, 'OFFER.\nUntil.')).toBe(a);
  });
  it('pick the service the gift goes with from the shop\'s own menu', () => {
    const cats = [{ id: '1', name: 'Pedicure' }, { id: '2', name: 'Gel Manicure' }];
    expect(goesWith('NAIL', cats)?.id).toBe('2'); expect(goesWith('CAFE', cats)).toBeNull();
  });
});

describe('the days', () => {
  it('start today, then half way, then two days before the end', () => {
    expect(postDays({ startDate: '2026-12-27', endDate: '2027-01-10', today: '2026-12-27', nowMin: 600 })).toEqual([{ day: '2026-12-27', time: '11:30' }, { day: '2027-01-02', time: '10:00' }, { day: '2027-01-08', time: '10:00' }]);
  });
  it('go round a day that already has a post, and never land twice on one day or outside the promotion', () => {
    const busy = new Set(['2027-01-02', '2027-01-08']);
    const d = postDays({ startDate: '2026-12-27', endDate: '2027-01-10', today: '2026-12-27', nowMin: 600, busy }).map((x) => x.day);
    expect(d.slice(1).some((x) => busy.has(x))).toBe(false);
    for (let len = 0; len <= 60; len += 1) for (const nowMin of [0, 700, 1300]) {
      const end = new Date(Date.UTC(2026, 11, 27 + len)).toISOString().slice(0, 10);
      const days = postDays({ startDate: '2026-12-27', endDate: end, today: '2026-12-27', nowMin }).map((x) => x.day);
      expect(new Set(days).size).toBe(days.length); expect([...days].sort()).toEqual(days);
      expect(days.every((x) => x >= '2026-12-27' && x <= end)).toBe(true);
    }
  });
  it('wait for morning when it is late, and move a post whose hour passed before the owner said yes', () => {
    expect(postDays({ startDate: '2026-12-27', endDate: '2027-01-10', today: '2026-12-27', nowMin: 22 * 60 })[0]).toEqual({ day: '2026-12-28', time: '10:00' });
    expect(lateSlot({ today: '2026-12-28', nowMin: 14 * 60, endDate: '2027-01-10' })).toEqual({ day: '2026-12-28', time: '14:15' });
    expect(lateSlot({ today: '2026-12-28', nowMin: 23 * 60, endDate: '2027-01-10' })).toEqual({ day: '2026-12-29', time: '10:00' });
    expect(lateSlot({ today: '2027-01-10', nowMin: 23 * 60, endDate: '2027-01-10' })).toBeNull();
  });
});

describe('the form', () => {
  const T = '2026-12-27';
  it('fills in two weeks and refuses what cannot run', () => {
    const a = cleanAsk({ kind: 'gift', gift: 'Free dessert.' }, T); if (typeof a === 'string') throw new Error(a);
    expect(a).toMatchObject({ gift: 'Free dessert', startDate: T, endDate: '2027-01-10' }); expect(dayGap(a.startDate, a.endDate)).toBe(14);
    for (const bad of [{}, { kind: 'gift' }, { kind: 'percent', percent: 80 }, { kind: 'percent', percent: 0 }, { kind: 'percent', percent: 10, startDate: '2026-12-01' }, { kind: 'percent', percent: 10, endDate: '2026-12-20' }, { kind: 'percent', percent: 10, endDate: '2027-12-20' }]) expect(typeof cleanAsk(bad, T)).toBe('string');
  });
  it('never trades a gift for a Google review', () => {
    expect(cleanAsk({ kind: 'gift', gift: 'Free drink for a 5 star review' }, T)).toMatch(/Google cấm/);
    expect(cleanAsk({ kind: 'gift', gift: 'Tặng nước khi đánh giá Google' }, T)).toMatch(/Google cấm/);
  });
});
