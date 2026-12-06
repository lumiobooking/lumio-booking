/**
 * rt321 — THE REPLY IS IN THE CUSTOMER'S LANGUAGE, CHECKED BY CODE.
 *
 * Golden run 06/12/2026 (Lumio Agency): "How much is your software?" was
 * answered "Dạ, phần mềm đặt lịch của bên em bắt đầu từ $29/tháng…" — the
 * plans tool returned Vietnamese feature names and the model followed them.
 * The prompt already says "reply in the customer's language"; this is the
 * check after it. Measured by the SHARE of words: an English reply that names
 * "Gói Growth Map" or "Tiệm Phở Ánh" is still English. Pure.
 */
const VI_CHAR = /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i;
const EN_COMMON = /^(the|a|an|is|are|you|your|we|our|i|it|to|for|and|or|of|in|on|at|with|this|that|can|will|would|do|does|have|has|what|which|how|when|please|thanks|book|time|price|from|per|month|plan|plans|starts|includes|if|need|like|let|me|know|shop|salon)$/i;

export function replyLanguageOff(reply: string, want: 'vi' | 'en' | null | undefined): boolean {
  if (want !== 'vi' && want !== 'en') return false;
  const words = String(reply ?? '').replace(/https?:\/\/\S+/g, ' ').split(/[^\p{L}']+/u).filter((w) => w.length > 1);
  if (words.length < 6) return false;
  const vi = words.filter((w) => VI_CHAR.test(w)).length / words.length;
  if (want === 'en') return vi > 0.3;
  const en = words.filter((w) => EN_COMMON.test(w)).length / words.length;
  return vi < 0.05 && en > 0.3;
}

export function languageCorrection(want: 'vi' | 'en'): string {
  return want === 'en'
    ? 'SYSTEM CORRECTION — that reply was blocked before it was sent: the customer writes in ENGLISH and the reply was not in English. Write the same reply again entirely in English (names of packages or services may stay as they are). Send only the new reply.'
    : 'SYSTEM CORRECTION — that reply was blocked before it was sent: the customer writes in VIETNAMESE and the reply was not in Vietnamese. Write the same reply again entirely in Vietnamese, addressing the customer as anh/chị. Send only the new reply.';
}
