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
