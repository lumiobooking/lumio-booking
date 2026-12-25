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

/**
 * rt635 — THE BOOKING LINE NAMES THE SERVICE THE POST IS ABOUT. A pedicure video that ends on "Book your nails" reads as
 * a template pasted on; the day's own title says what the service is. Only services a shop is certain to mean by the
 * word are listed — anything else keeps the trade's line. First match wins, so the narrower names come first. Pure.
 */
const SERVICES: [RegExp, Record<Lang, string>][] = [
  [/\b(chan may|long may|brows?|eyebrows?|sourcils?)\b/, { vi: 'Đặt lịch làm mày', en: 'Book your brows', fr: 'Réservez vos sourcils' }],
  [/\b(noi mi|uon mi|lash(es)?|lash lift|cils)\b/, { vi: 'Đặt lịch làm mi', en: 'Book your lashes', fr: 'Réservez vos cils' }],
  [/\b(pedicures?|mong chan|cham soc chan|pedicure)\b/, { vi: 'Đặt lịch pedicure', en: 'Book your pedicure', fr: 'Réservez votre pédicure' }],
  [/\b(manicures?|manucure)\b/, { vi: 'Đặt lịch manicure', en: 'Book your manicure', fr: 'Réservez votre manucure' }],
  [/\b(nail art|ve mong)\b/, { vi: 'Đặt lịch vẽ móng', en: 'Book your nail art', fr: 'Réservez votre nail art' }],
  [/\b(goi dau|head spa)\b/, { vi: 'Đặt lịch gội đầu', en: 'Book your head spa', fr: 'Réservez votre head spa' }],
  [/\b(facials?|cham soc da|soin visage)\b/, { vi: 'Đặt lịch chăm sóc da', en: 'Book your facial', fr: 'Réservez votre soin visage' }],
  [/\b(massages?)\b/, { vi: 'Đặt lịch massage', en: 'Book your massage', fr: 'Réservez votre massage' }],
  [/\b(wax(ing)?|epilation)\b/, { vi: 'Đặt lịch wax', en: 'Book your wax', fr: 'Réservez votre épilation' }],
];
export function serviceLine(text: string | null | undefined, lang: Lang): string | null {
  const t = plain(String(text ?? ''));
  return t ? SERVICES.find(([re]) => re.test(t))?.[1][lang] ?? null : null;
}

/**
 * The invitation for this day's post, in the post's language; `booking` is the trade's own booking line, `title` the
 * day's own title. A post whose goal is not a booking keeps its own invitation (save, ask, talk…).
 */
export function ctaFor(detail: string | null | undefined, lang: Lang, booking: string, title?: string | null): string {
  const kind = ctaKind(goalOf(detail));
  if (kind && kind !== 'try') return LINES[kind][lang];
  return serviceLine(title, lang) ?? (kind ? LINES[kind][lang] : booking);
}
export const CTA_LINES = LINES;

/**
 * rt641 — THE SHOP'S OWN NUMBER ON THE END CARD: its Google rating and how many reviews stand behind it. Only what
 * Google itself reported for this shop, and only when it is worth showing (4.5 or better, thirty reviews or more) and
 * fresh (read within 45 days). The count is rounded DOWN with a plus, so the line stays true while the reel stays up.
 * Nothing is promised: it is a fact about the past. Pure.
 */
export function proofLine(g: { googleRating?: unknown; googleTotal?: unknown; googleStatsAt?: unknown } | null | undefined, lang: Lang, now: Date = new Date()): string | null {
  const rating = Number(g?.googleRating); const total = Number(g?.googleTotal); const at = new Date(String(g?.googleStatsAt ?? '')).getTime();
  if (!Number.isFinite(rating) || !Number.isFinite(total) || rating < 4.5 || rating > 5 || total < 30) return null;
  if (!Number.isFinite(at) || now.getTime() - at > 45 * 86_400_000) return null;
  const step = total >= 1000 ? 100 : total >= 200 ? 50 : 10; const floor = Math.floor(total / step) * step;
  const r = (Math.floor(rating * 10) / 10).toFixed(1);
  return lang === 'vi' ? `${r.replace('.', ',')} trên Google · hơn ${floor} đánh giá` : lang === 'fr' ? `${r.replace('.', ',')} sur Google · plus de ${floor} avis` : `${r} on Google · ${floor}+ reviews`;
}

/**
 * rt640 — WHAT THE REEL IS ABOUT, AND HOW LONG IT TAKES: "Pedicure · 45 min", from the shop's OWN menu. Only when the
 * day's title names a service the shop really offers; the time is the menu's (a range when several of its services
 * are of that kind), and a service the shop has not timed (0 minutes) gives the name alone. Never a price: prices
 * change and a reel stays up. Pure.
 */
const NOUN: Record<Lang, string>[] = [
  { vi: 'Làm mày', en: 'Brows', fr: 'Sourcils' }, { vi: 'Làm mi', en: 'Lashes', fr: 'Cils' }, { vi: 'Pedicure', en: 'Pedicure', fr: 'Pédicure' },
  { vi: 'Manicure', en: 'Manicure', fr: 'Manucure' }, { vi: 'Vẽ móng', en: 'Nail art', fr: 'Nail art' }, { vi: 'Gội đầu', en: 'Head spa', fr: 'Head spa' },
  { vi: 'Chăm sóc da', en: 'Facial', fr: 'Soin visage' }, { vi: 'Massage', en: 'Massage', fr: 'Massage' }, { vi: 'Wax', en: 'Waxing', fr: 'Épilation' },
];
export function serviceTag(title: string | null | undefined, menu: { name: string; durationMinutes?: number | null }[], lang: Lang): string | null {
  const t = plain(String(title ?? '')); const at = t ? SERVICES.findIndex(([re]) => re.test(t)) : -1;
  if (at < 0) return null;
  const own = menu.filter((m) => SERVICES[at][0].test(plain(String(m.name ?? ''))));
  if (!own.length) return null; // the shop does not sell it: say nothing rather than advertise what is not on the menu
  const mins = own.map((m) => Number(m.durationMinutes)).filter((n) => Number.isFinite(n) && n >= 10 && n <= 240);
  if (!mins.length) return NOUN[at][lang];
  const lo = Math.min(...mins); const hi = Math.max(...mins); const unit = lang === 'vi' ? 'phút' : 'min';
  return `${NOUN[at][lang]} · ${lo === hi ? lo : `${lo}–${hi}`} ${unit}`;
}
