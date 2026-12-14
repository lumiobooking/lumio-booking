/**
 * rt414 — WHAT LANGUAGE A REVIEW REPLY IS WRITTEN IN.
 *
 * A shop in Việt Nam had its Google reviews answered in English. Two causes:
 *
 *  1. Google hands a review over with its own translation glued on —
 *     "trải nghiệm tốt (Translated by Google) good experience" — so the model,
 *     told to "reply in the same language as the review", saw two languages
 *     and chose English.
 *  2. A review with a star rating and no words has no language at all, and the
 *     reply fell back to "Hi there, thank you…".
 *
 * So: the customer's own words are separated from Google's translation, the
 * language is read from those words, and a review with no words is answered
 * in the language of the shop's own market. The language is then NAMED to the
 * model rather than left for it to infer.
 */
export type ReplyLang = 'vi' | 'en' | 'same';

/** The customer's own words, without Google's translation in either of the two shapes Google uses. */
export function originalText(comment: unknown): string {
  const c = String(comment ?? '').trim();
  if (!c) return '';
  // "(Translated by Google) english…\n\n(Original)\noriginal…"
  const o = /\(Original\)\s*([\s\S]+)$/i.exec(c);
  if (/^\s*\(Translated by Google\)/i.test(c) && o) return o[1].trim();
  // "original… (Translated by Google) english…"
  const i = c.search(/\(Translated by Google\)/i);
  if (i > 0) return c.slice(0, i).trim();
  if (i === 0) return c.replace(/^\s*\(Translated by Google\)\s*/i, '').trim();
  return c;
}

// Letters only Vietnamese uses (é, à, ô, ê… are French and Portuguese too, so they prove nothing).
const VI_MARKS = /[ăđơưĂĐƠƯảãạắằẳẵặấầẩẫậẻẽẹếềểễệỉĩịỏọốồổỗộớờởỡợủũụứừửữựỳỷỹỵ]/;
const VI_WORDS = /(?<![\p{L}])(cam on|cảm ơn|rat|rất|tot|tốt|dep|đẹp|ngon|nhan vien|nhân viên|dich vu|dịch vụ|tuyet voi|tuyệt vời|quan|quán|tiem|tiệm|khong|không|se quay lai|sẽ quay lại|ok lam|nhiet tinh|nhiệt tình|hai long|hài lòng|chu dao|chu đáo)(?![\p{L}])/iu;

/** Vietnamese words, with or without their tone marks ("rat tot", "dich vu ok"). */
export function looksVietnamese(text: string): boolean {
  return VI_MARKS.test(text) || VI_WORDS.test(text);
}

/** Is this shop's own market Vietnamese? Market first; the đồng or a Vietnamese timezone also says so. */
export function homeLang(t: { market?: string | null; currency?: string | null; timezone?: string | null } | null | undefined): 'vi' | 'en' {
  const m = String(t?.market ?? '').toUpperCase();
  if (m === 'VN') return 'vi';
  if (m && m !== 'US' && m !== '') return 'en';
  if (String(t?.currency ?? '').toUpperCase() === 'VND') return 'vi';
  return /^Asia\/(Ho_Chi_Minh|Saigon|Hanoi)$/i.test(String(t?.timezone ?? '')) ? 'vi' : 'en';
}

/**
 * The language of the reply. The customer's own words decide; a review with
 * no words (or only a couple of letters) is answered in the shop's language.
 * 'same' = the review is in some other language: answer in that language.
 */
export function replyLanguage(comment: unknown, home: 'vi' | 'en'): ReplyLang {
  const own = originalText(comment);
  if (own.replace(/[^\p{L}]/gu, '').length < 3) return home;
  if (looksVietnamese(own)) return 'vi';
  // Latin letters only, no Vietnamese signal: English unless it is clearly something else.
  return /^[\x00-\x7F\s’‘“”–—…]+$/.test(own) ? 'en' : 'same';
}

/** The sentence that names the language to the model. */
export function languageRule(lang: ReplyLang): string {
  if (lang === 'vi') return 'LANGUAGE: write the WHOLE reply in natural Vietnamese (with full tone marks). Greet with "Chào <first name>," or "Chào bạn," — never "Hi there". Call the customer "bạn" or "anh/chị"; call the shop "tiệm" or "quán" or by its name.';
  if (lang === 'en') return 'LANGUAGE: write the whole reply in English.';
  return 'LANGUAGE: write the whole reply in the SAME language the customer wrote in.';
}

/** A Vietnamese reply when no model is available. Same rules as the English templates: no offer, no admission, no name of staff. */
export function draftReplyVi(stars: number, salon: string, first: string, tone: string | null | undefined, pick: number): string {
  const hi = first ? `Chào ${first}, ` : 'Chào bạn, ';
  const s = salon || 'tiệm';
  if (stars <= 3) {
    const sorry = [
      `${hi}cảm ơn bạn đã chia sẻ. ${s} rất tiếc vì lần ghé này chưa được như bạn mong đợi. Bạn vui lòng liên hệ trực tiếp với ${s} để chủ tiệm được trao đổi với bạn.`,
      `${hi}${s} rất tiếc khi biết trải nghiệm của bạn chưa trọn vẹn. ${s} mong được trao đổi trực tiếp với bạn, bạn vui lòng liên hệ với ${s} nhé.`,
    ];
    return sorry[Math.abs(pick) % sorry.length];
  }
  const pool = tone === 'short'
    ? [`Cảm ơn bạn đã đánh giá ${stars} sao! Hẹn gặp lại bạn.`, `${s} cảm ơn bạn rất nhiều!`]
    : tone === 'professional'
      ? [`${hi}cảm ơn bạn đã dành thời gian đánh giá ${stars} sao. ${s} rất vui khi bạn hài lòng và mong được đón bạn lần sau.`, `${hi}${s} trân trọng cảm ơn đánh giá của bạn và hẹn gặp lại bạn.`]
      : [`${hi}cảm ơn bạn rất nhiều vì đánh giá ${stars} sao! ${s} rất vui khi bạn hài lòng và mong sớm được đón bạn quay lại.`, `${hi}đánh giá của bạn làm cả nhà ${s} vui lắm. Cảm ơn bạn và hẹn gặp lại bạn nhé!`];
  return pool[Math.abs(pick) % pool.length];
}
