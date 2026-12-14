/**
 * rt414 — a shop in Việt Nam had its Google reviews answered in English.
 * The customer's own words decide the language; no words → the shop's market.
 */
import { draftReplyVi, homeLang, languageRule, looksVietnamese, originalText, replyLanguage } from './reply-language';

describe('rt414 the customer’s own words, without Google’s translation', () => {
  it.each([
    ['trải nghiệm tốt (Translated by Google) good experience', 'trải nghiệm tốt'],
    ['(Translated by Google) Good food\n\n(Original)\nĐồ ăn ngon', 'Đồ ăn ngon'],
    ['Great nails, will come back', 'Great nails, will come back'],
    ['(Translated by Google) Very good', 'Very good'],
    ['', ''],
  ])('%j → %j', (raw, want) => expect(originalText(raw)).toBe(want));
  it('null is no words', () => expect(originalText(null)).toBe(''));
});

describe('rt414 which language the reply is written in', () => {
  it('the screenshot’s review is answered in Vietnamese', () => {
    expect(replyLanguage('trải nghiệm tốt (Translated by Google) good experience', 'en')).toBe('vi');
  });
  it('Vietnamese typed without tone marks is still Vietnamese', () => {
    expect(looksVietnamese('dich vu rat tot, nhan vien nhiet tinh')).toBe(true);
    expect(replyLanguage('quan ok lam, se quay lai', 'en')).toBe('vi');
  });
  it('an English review at a Vietnamese shop is answered in English', () => {
    expect(replyLanguage('Lovely place and friendly staff', 'vi')).toBe('en');
  });
  it('a rating with no words follows the shop’s own market', () => {
    expect(replyLanguage('', 'vi')).toBe('vi');
    expect(replyLanguage(null, 'vi')).toBe('vi');
    expect(replyLanguage('👍', 'vi')).toBe('vi');
    expect(replyLanguage('', 'en')).toBe('en');
  });
  it('another language is answered in that language', () => {
    expect(replyLanguage('とても良いサービスでした', 'vi')).toBe('same');
    expect(replyLanguage('Très bon service, merci', 'en')).toBe('same');
  });
  it('the shop’s market: VN, the đồng, or a Vietnamese timezone', () => {
    expect(homeLang({ market: 'VN', timezone: 'UTC' })).toBe('vi');
    expect(homeLang({ market: 'US', timezone: 'Asia/Ho_Chi_Minh' })).toBe('vi');
    expect(homeLang({ market: 'US', timezone: 'America/Phoenix' })).toBe('en');
    expect(homeLang({ market: 'AU', timezone: 'Asia/Ho_Chi_Minh' })).toBe('en');
    expect(homeLang({ currency: 'VND' })).toBe('vi');
    expect(homeLang(null)).toBe('en');
  });
  it('the model is told the language by name', () => {
    expect(languageRule('vi')).toMatch(/Vietnamese/);
    expect(languageRule('vi')).toMatch(/never "Hi there"/);
    expect(languageRule('en')).toMatch(/English/);
    expect(languageRule('same')).toMatch(/SAME language/);
  });
});

describe('rt414 the Vietnamese fallback keeps the same rules as the English one', () => {
  it('praise is thanked in Vietnamese, by first name', () => {
    const r = draftReplyVi(5, 'Phở Sen', 'Quỳnh', 'warm', 0);
    expect(r).toMatch(/^Chào Quỳnh, cảm ơn bạn/);
    expect(r).not.toMatch(/Hi there|thank you/i);
  });
  it('a low rating gets no admission, no offer, and an invitation to talk', () => {
    for (const pick of [0, 1]) {
      const r = draftReplyVi(2, 'Phở Sen', '', 'warm', pick);
      expect(r).toMatch(/^Chào bạn, /);
      expect(r).toMatch(/liên hệ/);
      expect(r).not.toMatch(/hoàn tiền|miễn phí|giảm giá|xin lỗi vì đã/);
    }
  });
});
