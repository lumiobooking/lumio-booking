/**
 * rt614 — ONE LANGUAGE PER POST, AND THE RIGHT ONE.
 *
 * The owner's rule (24/12/2026): from the caption to the words on the design,
 * the language must never be wrong and never be mixed — no Vietnamese in a
 * post for an English-speaking market, no English in a post for Vietnam.
 * The language of a shop is decided once (captionLanguage: Vietnam → vi,
 * Québec → fr, elsewhere → en, the shop's own choice first). This file is the
 * check that what was WRITTEN is in it — the model that writes can drift, and
 * a person can paste the wrong draft.
 *
 * It is deliberately conservative, because a false alarm blocks a real post:
 *   • a Vietnamese dish or shop name in an English post is fine ("Phở Bò
 *     Tái", "Tiệm Nail Mộc Lan") — only Vietnamese FUNCTION words count;
 *   • English loan words in a Vietnamese post are fine ("nail", "gel",
 *     "combo") — only a line with no Vietnamese marks at all AND English
 *     function words counts.
 * Looked at line by line, so one stray sentence in the other language is caught.
 * Pure.
 */
export type PostLang = 'vi' | 'en' | 'fr';

// Letters only Vietnamese uses (é, à, ô, ê… are French too, so they prove nothing).
const VI_MARKS = /[ăđơưĂĐƠƯảãạắằẳẵặấầẩẫậẻẽẹếềểễệỉĩịỏọốồổỗộớờởỡợủũụứừửữựỳỷỹỵẢÃẠẮẰẲẴẶẤẦẨẪẬẺẼẸẾỀỂỄỆỈĨỊỎỌỐỒỔỖỘỚỜỞỠỢỦŨỤỨỪỬỮỰỲỶỸỴ]/;
// Everyday Vietnamese words that are not names of dishes or shops — each carries a mark, so none can be an English word.
const VI_WORDS = ['và', 'của', 'là', 'không', 'được', 'những', 'các', 'với', 'để', 'này', 'một', 'có', 'nhé', 'ạ', 'bạn', 'chị', 'mới', 'rất', 'đẹp', 'nhắn', 'đặt', 'lịch', 'hôm', 'tuần', 'tại', 'đã', 'sẽ', 'cùng', 'ưu', 'đãi', 'khách', 'giữ', 'chỗ', 'đến', 'ghé', 'mời', 'cho bạn', 'nào'];
const EN_WORDS = ['the', 'and', 'your', 'you', 'with', 'for', 'our', 'is', 'are', 'this', 'to', 'of', 'book', 'today', 'new', 'now', 'in', 'at', 'we', 'it', 'get', 'from', 'by', 'on', 'that', 'have'];

const wordsOf = (line: string) => line.toLocaleLowerCase('vi').split(/[^\p{L}\p{M}']+/u).filter(Boolean);
const hits = (words: string[], list: string[]) => new Set(list.filter((w) => (w.includes(' ') ? words.join(' ').includes(w) : words.includes(w)))).size;

/** The part of a post that is prose: no hashtags, links, handles, phone numbers or the shop's own name. Pure. */
export function proseLines(text: unknown, shopName?: string | null): string[] {
  const name = String(shopName ?? '').trim();
  return String(text ?? '').split(/\n+/)
    .map((l) => (name ? l.split(name).join(' ') : l).replace(/https?:\/\/\S+|www\.\S+|\S+\.(com|vn|ca|au|net)\S*/gi, ' ').replace(/[#@][\p{L}\p{N}_.]+/gu, ' ').replace(/[+\d][\d\s().-]{6,}/g, ' ').trim())
    .filter((l) => wordsOf(l).length > 0);
}

/** Is ONE line in the other language? */
function lineWrong(line: string, lang: PostLang): boolean {
  const w = wordsOf(line);
  if (lang === 'vi') {
    // no Vietnamese letter at all, and it reads as an English sentence
    if (VI_MARKS.test(line) || w.length < 2) return false;
    return hits(w, EN_WORDS) >= (w.length >= 5 ? 2 : 1);
  }
  // an English or French post: everyday Vietnamese words — two in a sentence, one in a short line
  return hits(w, VI_WORDS) >= (w.length >= 5 ? 2 : 1);
}

/**
 * The lines of a post that are in the wrong language for `lang` (empty when
 * it is all right). `shopName` is left out of the reading. Pure.
 */
export function wrongLanguageLines(text: unknown, lang: PostLang, shopName?: string | null): string[] {
  return proseLines(text, shopName).filter((l) => lineWrong(l, lang));
}
export function wrongLanguage(text: unknown, lang: PostLang, shopName?: string | null): boolean { return wrongLanguageLines(text, lang, shopName).length > 0; }

/**
 * rt711: a few words a person typed for customers to read ("vẽ 2 móng miễn phí"), too short for the sentence rule above:
 * mostly Vietnamese letters in an English or French shop, or an English "Free …" in a Vietnamese one. One dish name
 * among English words ("Free phở upgrade") is fine. Pure.
 */
export function phraseWrong(text: string, lang: PostLang): boolean {
  const w = wordsOf(text); if (!w.length) return false;
  if (lang === 'vi') return /\b(free|off|extra|gift)\b/i.test(text) && !VI_MARKS.test(text);
  const marked = w.filter((x) => VI_MARKS.test(x)).length;
  return /^(tặng|miễn|giảm|thêm)(\s|$)/i.test(text.trim()) || (marked >= 2 && marked * 2 >= w.length);
}

export const LANG_NAME: Record<PostLang, { vi: string; en: string }> = { vi: { vi: 'tiếng Việt', en: 'Vietnamese' }, en: { vi: 'tiếng Anh', en: 'English' }, fr: { vi: 'tiếng Pháp', en: 'French' } };

/**
 * rt620: said to the writer with every caption — a shop's name is a name, not
 * a cue. "Tiệm Nail Mộc Lan" in Texas is written about in English. Pure.
 */
export function nameNote(lang: PostLang): string {
  return `The business's NAME may be in another language than ${LANG_NAME[lang].en}: copy the name exactly as given and let it change nothing else — every other word of the headline and the caption is in ${LANG_NAME[lang].en}, because that is the language of the customers where the business is.`;
}

/** The words drawn on a design: kept when they are in the post's language, else the stand-in (which is written in it). Pure. */
export function inLanguage(headline: string | null | undefined, lang: PostLang, fallback: string, shopName?: string | null): string {
  const h = String(headline ?? '').trim();
  return h && !wrongLanguage(h, lang, shopName) ? h : fallback;
}
