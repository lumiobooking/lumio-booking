import { inLanguage, wrongLanguage, wrongLanguageLines } from './lang-guard';
import { fallbackHeadline } from './autopilot';

describe('rt614 one language per post, and the right one', () => {
  it('Vietnamese in a post for an English-speaking market is caught', () => {
    expect(wrongLanguage('Bộ móng mới tuần này, đặt lịch ngay nhé!', 'en')).toBe(true);
    expect(wrongLanguage('Móng mới tuần này', 'en')).toBe(true);
    expect(wrongLanguage('Nhắn tiệm để đặt lịch', 'fr')).toBe(true);
  });
  it('English in a post for Vietnam is caught', () => {
    expect(wrongLanguage('Book your set today and get the look you love.', 'vi')).toBe(true);
    expect(wrongLanguage('Fresh set this week', 'vi')).toBe(true);
  });
  it('a MIXED post is caught by its stray line, and that line is named', () => {
    const vi = 'Bộ móng đón Tết đã mở lịch.\nBook now for the holidays!\nNhắn tiệm để giữ chỗ nhé.';
    expect(wrongLanguageLines(vi, 'vi')).toEqual(['Book now for the holidays!']);
    const en = 'Holiday sets are open for booking.\nĐặt lịch ngay hôm nay nhé!\nSee you soon.';
    expect(wrongLanguageLines(en, 'en')).toEqual(['Đặt lịch ngay hôm nay nhé!']);
  });
  it('the right language passes', () => {
    expect(wrongLanguage('Soft nude sets for the holidays. Book your set today!', 'en')).toBe(false);
    expect(wrongLanguage('Bộ móng đón Tết: nhẹ nhàng mà vẫn nổi bật. Nhắn tiệm để đặt lịch nhé!', 'vi')).toBe(false);
    expect(wrongLanguage('Réservez en ligne dès aujourd\'hui! Nouveauté de la semaine.', 'fr')).toBe(false);
  });
  it('a Vietnamese dish or shop name in an English post is NOT a mistake', () => {
    expect(wrongLanguage('Phở Bò Tái Nạm, simmered for twelve hours. Order for pickup!', 'en')).toBe(false);
    expect(wrongLanguage('Bánh Mì Thịt Nướng', 'en')).toBe(false);
    expect(wrongLanguage('Come see us at Tiệm Trà Vườn Nắng this weekend.', 'en', 'Tiệm Trà Vườn Nắng')).toBe(false);
  });
  it('English loan words in a Vietnamese post are NOT a mistake', () => {
    expect(wrongLanguage('Combo nail gel + spa chân, lên màu chuẩn salon.', 'vi')).toBe(false);
    expect(wrongLanguage('Nail gel combo', 'vi')).toBe(false);
    expect(wrongLanguage('Matcha latte, đánh tay từng ly', 'vi')).toBe(false);
  });
  it('hashtags, links, handles and phone numbers are not read as prose', () => {
    expect(wrongLanguage('Bộ móng mới đã có tại tiệm nhé!\n#nails #newset #bookyournails\nlumiobooking.com/book-your-set-today\n@the_salon +1 (408) 555-0199', 'vi')).toBe(false);
    expect(wrongLanguage('New winter shades just landed.\n#tiemnail #móngđẹp', 'en')).toBe(false);
  });
  it('the words on a design fall back to the stand-in, which is in the post\'s language', () => {
    const en = fallbackHeadline('result', 'en', 'NAIL'); const vi = fallbackHeadline('result', 'vi', 'NAIL');
    expect(inLanguage('Móng mới tuần này', 'en', en)).toBe(en); expect(inLanguage('Fresh set this week', 'vi', vi)).toBe(vi);
    expect(inLanguage('Chrome French, done fast', 'en', en)).toBe('Chrome French, done fast'); expect(inLanguage(null, 'vi', vi)).toBe(vi);
  });
  it('every stand-in headline is itself in its own language (the stand-ins cannot be the leak)', () => {
    for (const cat of ['result', 'process', 'interior', 'team', 'product', 'promo', 'food', 'other']) for (const ind of ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'SERVICE', undefined]) {
      for (const lang of ['vi', 'en', 'fr'] as const) expect([cat, ind, lang, wrongLanguage(fallbackHeadline(cat, lang, ind), lang)]).toEqual([cat, ind, lang, false]);
    }
  });
});

import { designSpecFor } from './autopilot';
import { styleFor } from './design-style';

describe('rt614 the words the system itself puts on a design', () => {
  const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE'];
  it.each(TRADES)('%s: the invitation line is in its own language, in all three', (t) => {
    const cta = styleFor(t).cta;
    for (const lang of ['vi', 'en', 'fr'] as const) expect([lang, cta[lang], wrongLanguage(cta[lang], lang)]).toEqual([lang, cta[lang], false]);
  });
  const base = { accent: '#112233', salon: 'Lumio Salon', link: 'x', style: styleFor('NAIL') };
  it('a Vietnamese headline never reaches the design of an English-market post, and the other way round', () => {
    const en = designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { ...base, headline: 'Móng mới tuần này', lang: 'en' });
    expect(wrongLanguage(en.headline, 'en')).toBe(false); expect(wrongLanguage(en.sub, 'en')).toBe(false); expect(en.lang).toBe('en');
    const vi = designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { ...base, headline: 'Fresh set this week', lang: 'vi' });
    expect(wrongLanguage(vi.headline, 'vi')).toBe(false); expect(wrongLanguage(vi.sub, 'vi')).toBe(false);
  });
  it('a headline in the right language is kept exactly', () => {
    expect(designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { ...base, headline: 'Chrome French, done fast', lang: 'en' }).headline).toBe('Chrome French, done fast');
    expect(designSpecFor({ kind: 'photo', assetIds: ['a'] }, 0, { ...base, headline: 'Bộ móng đón Tết', lang: 'vi' }).headline).toBe('Bộ móng đón Tết');
  });
});

import { nameNote } from './lang-guard';
import { draftAsk } from './plan-draft';
describe('rt620 a Vietnamese shop name in an English-speaking market', () => {
  it('the writer is told the name is a name, not a cue', () => {
    const ask = draftAsk({ shop: 'Tiệm Nail Mộc Lan', city: 'Houston', trade: 'nail salon', lang: 'en', topic: 'Bộ móng mới', brief: '', month: 'December', hasMedia: '' });
    expect(ask).toContain(nameNote('en')); expect(ask).toContain('Write the caption in English');
  });
  it('the name itself never makes an English post "wrong", but a Vietnamese sentence beside it does', () => {
    expect(wrongLanguage('Fresh sets all week at Tiệm Nail Mộc Lan. Book online today.', 'en', 'Tiệm Nail Mộc Lan')).toBe(false);
    expect(wrongLanguage('Tiệm Nail Mộc Lan mời bạn ghé đặt lịch tuần này nhé.', 'en', 'Tiệm Nail Mộc Lan')).toBe(true);
  });
});
