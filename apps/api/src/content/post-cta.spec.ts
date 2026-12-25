import { CTA_LINES, ctaFor, ctaKind, goalOf } from './post-cta';
import { wrongLanguage } from './lang-guard';

describe('rt632 the invitation on a post follows the post’s goal', () => {
  const brief = (topic: string, goal: string) => `Chủ đề: ${topic} · Mục tiêu: ${goal}\nCần thể hiện:\n- …`;
  it('reads the goal the route wrote; a day the team wrote has none', () => {
    expect(goalOf(brief('Kiến thức hữu ích', 'Chuyên môn'))).toBe('Chuyên môn'); expect(goalOf('Chụp bộ đỏ')).toBe(''); expect(goalOf(null)).toBe('');
  });
  it('a post that teaches asks to be saved; one that asks, to be answered; one that shows the shop, a visit', () => {
    expect(ctaFor(brief('Kiến thức hữu ích', 'Chuyên môn'), 'en', 'Book your nails')).toBe('Save this for later');
    expect(ctaFor(brief('Mẹo chăm sóc tại nhà', 'Giá trị hữu ích'), 'vi', 'Đặt lịch làm móng')).toBe('Lưu lại để xem sau');
    expect(ctaFor(brief('Câu hỏi thường gặp', 'Giải đáp thắc mắc'), 'en', 'x')).toBe('Questions? Message us');
    expect(ctaFor(brief('Chủ đề tương tác', 'Tương tác'), 'fr', 'x')).toBe('Dites-le en commentaire');
    expect(ctaFor(brief('Giới thiệu thương hiệu', 'Nhận diện'), 'en', 'x')).toBe('Come and see us');
    expect(ctaFor(brief('Dịch vụ nổi bật', 'Tạo nhu cầu'), 'en', 'x')).toBe('Book to try it');
  });
  it('a post whose goal is a booking — trust, conversion, revenue — keeps the trade’s booking line, and so does a day with no goal', () => {
    for (const g of ['Niềm tin', 'Uy tín', 'Thuyết phục', 'Chuyên nghiệp', 'Chuyển đổi', 'Doanh thu']) expect(ctaKind(g)).toBeNull();
    expect(ctaFor(brief('Mời đặt lịch hoặc quay lại', 'Doanh thu'), 'en', 'Book your nails')).toBe('Book your nails');
    expect(ctaFor('Ý của team', 'en', 'Book your nails')).toBe('Book your nails');
  });
  it('every line is in its own language, short enough for a chip, and promises nothing', () => {
    for (const lines of Object.values(CTA_LINES)) for (const lang of ['vi', 'en', 'fr'] as const) {
      const t = lines[lang]; expect(t.length).toBeLessThanOrEqual(28); expect(wrongLanguage(t, lang, '')).toBe(false);
      expect(t).not.toMatch(/%|\$|free|miễn phí|gratuit|giảm|off\b|sale/i);
    }
  });
});

describe('rt635 the booking line names the service', () => {
  const { serviceLine } = require('./post-cta');
  const b = (goal: string) => `Chủ đề: X · Mục tiêu: ${goal}`;
  it('a pedicure post invites to a pedicure, in the post language', () => {
    expect(ctaFor(b('Chuyển đổi'), 'en', 'Book your nails', 'Quy trình pedicure tại tiệm')).toBe('Book your pedicure');
    expect(ctaFor(b('Chuyển đổi'), 'vi', 'Đặt lịch làm móng', 'Chăm sóc móng chân mùa đông')).toBe('Đặt lịch pedicure');
    expect(ctaFor(b('Tạo nhu cầu'), 'fr', 'Réservez vos ongles', 'Lash lift before and after')).toBe('Réservez vos cils');
  });
  it('a post that teaches or asks keeps its own invitation', () => {
    expect(ctaFor(b('Chuyên môn'), 'en', 'Book your nails', 'Pedicure aftercare')).toBe('Save this for later');
  });
  it('a title naming no service keeps the trade line', () => {
    expect(ctaFor(b('Chuyển đổi'), 'en', 'Book your nails', 'Bộ sưu tập mùa lễ')).toBe('Book your nails');
    expect(ctaFor(b('Chuyển đổi'), 'en', 'Reserve a table', undefined)).toBe('Reserve a table');
  });
  it('does not take a word inside another word for a service', () => {
    expect(serviceLine('Minh hoạ không gian', 'vi')).toBeNull(); expect(serviceLine('Chân mày phong thuỷ', 'vi')).toBe('Đặt lịch làm mày');
  });
  it('every line is in its own language and promises nothing', () => {
    for (const t of ['pedicure', 'manicure', 'nail art', 'lashes', 'brows', 'facial', 'massage', 'waxing', 'head spa']) {
      expect(serviceLine(t, 'en')).toMatch(/^Book your /); expect(serviceLine(t, 'vi')).toMatch(/^Đặt lịch /); expect(serviceLine(t, 'fr')).toMatch(/^Réservez /);
    }
  });
});

describe('rt640 the service and its time, from the shop\'s own menu', () => {
  const { serviceTag: tag } = require('./post-cta');
  const menu = [{ name: 'Classic Pedicure', durationMinutes: 40 }, { name: 'Deluxe Spa Pedicure', durationMinutes: 60 }, { name: 'Gel Manicure', durationMinutes: 45 }, { name: 'Eyebrow wax', durationMinutes: 0 }];
  it('names the service and the range of its times', () => {
    expect(tag('Quy trình pedicure tại tiệm', menu, 'en')).toBe('Pedicure · 40–60 min');
    expect(tag('Gel manicure mùa lễ', menu, 'vi')).toBe('Manicure · 45 phút');
  });
  it('a service the shop has not timed gives its name alone; one not on the menu gives nothing', () => {
    expect(tag('Brows before and after', menu, 'en')).toBe('Brows');
    expect(tag('Relaxing massage', menu, 'en')).toBeNull(); expect(tag('Bộ sưu tập mùa lễ', menu, 'en')).toBeNull(); expect(tag('Pedicure', [], 'en')).toBeNull();
  });
  it('never carries a price', () => { expect(tag('pedicure', [{ name: 'Pedicure $35', durationMinutes: 45 }], 'en')).toBe('Pedicure · 45 min'); });
});

describe('rt641 the shop\'s own Google number', () => {
  const { proofLine: proof } = require('./post-cta');
  const now = new Date('2026-12-25T00:00:00Z'); const fresh = '2026-12-20T00:00:00Z';
  it('shows the rating rounded down and the count rounded down with a plus', () => {
    expect(proof({ googleRating: 4.87, googleTotal: 411, googleStatsAt: fresh }, 'en', now)).toBe('4.8 on Google · 400+ reviews');
    expect(proof({ googleRating: 4.6, googleTotal: 57, googleStatsAt: fresh }, 'vi', now)).toBe('4,6 trên Google · hơn 50 đánh giá');
    expect(proof({ googleRating: 5, googleTotal: 1234, googleStatsAt: fresh }, 'fr', now)).toBe('5,0 sur Google · plus de 1200 avis');
  });
  it('says nothing for a middling rating, few reviews, a stale reading or no reading', () => {
    expect(proof({ googleRating: 4.4, googleTotal: 500, googleStatsAt: fresh }, 'en', now)).toBeNull();
    expect(proof({ googleRating: 4.9, googleTotal: 12, googleStatsAt: fresh }, 'en', now)).toBeNull();
    expect(proof({ googleRating: 4.9, googleTotal: 500, googleStatsAt: '2026-10-01T00:00:00Z' }, 'en', now)).toBeNull();
    expect(proof({ googleRating: 4.9, googleTotal: 500 }, 'en', now)).toBeNull(); expect(proof(null, 'en', now)).toBeNull();
    expect(proof({ googleRating: null, googleTotal: null, googleStatsAt: fresh }, 'en', now)).toBeNull();
  });
});
