/**
 * rt632 — THE INVITATION ON A POST SAYS WHAT THIS POST IS FOR.
 *
 * Every picture and video carried the trade's one line ("Book your nails →")
 * whatever the post was about — a tip, a question, a look at the room, a
 * pedicure. The route gives every day a GOAL ("Chủ đề: … · Mục tiêu: …");
 * the invitation now follows it: a post that teaches asks to be saved, a post
 * that asks a question asks for an answer, a post that shows the shop invites
 * a visit — and the posts whose goal is a booking keep the trade's booking
 * line. No offer, price or promise is ever written here. Pure.
 */
type Lang = 'vi' | 'en' | 'fr';

const LINES: Record<string, Record<Lang, string>> = {
  visit: { vi: 'Ghé tiệm nhé', en: 'Come and see us', fr: 'Passez nous voir' },
  try: { vi: 'Đặt lịch để thử', en: 'Book to try it', fr: 'Réservez pour essayer' },
  save: { vi: 'Lưu lại để xem sau', en: 'Save this for later', fr: 'À garder pour plus tard' },
  ask: { vi: 'Cần hỏi thêm? Nhắn tiệm', en: 'Questions? Message us', fr: 'Une question ? Écrivez-nous' },
  talk: { vi: 'Bình luận cho tiệm biết', en: 'Tell us in the comments', fr: 'Dites-le en commentaire' },
};

/** The route's goal for a day, read from the brief it wrote ("Chủ đề: … · Mục tiêu: …"). '' for a day the team wrote itself. */
export function goalOf(detail: string | null | undefined): string {
  return (/^Chủ đề: .+? · Mục tiêu: ([^\n]+)/.exec(String(detail ?? '')) ?? [])[1]?.trim() ?? '';
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Which kind of invitation a goal calls for; null = the trade's own booking line. */
export function ctaKind(goal: string): keyof typeof LINES | null {
  const g = plain(goal);
  if (!g) return null;
  if (/nhan dien|thuong hieu/.test(g)) return 'visit';
  if (/tao nhu cau/.test(g)) return 'try';
  if (/chuyen mon|gia tri huu ich/.test(g)) return 'save';
  if (/giai dap/.test(g)) return 'ask';
  if (/tuong tac/.test(g)) return 'talk';
  return null; // trust, persuasion, conversion, revenue: the booking line
}

/** The invitation for this day's post, in the post's language; `booking` is the trade's own booking line. */
export function ctaFor(detail: string | null | undefined, lang: Lang, booking: string): string {
  const kind = ctaKind(goalOf(detail));
  return kind ? LINES[kind][lang] : booking;
}
export const CTA_LINES = LINES;
