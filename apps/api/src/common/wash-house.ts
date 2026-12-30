/**
 * rt737 — "GỘI ĐẦU DƯỠNG SINH" IS NOT A FACIAL SPA.
 *
 * Annie Beauty Room (Q10) is filed as a spa: the industry list has nothing nearer.
 * Its menu is head washes with massage, and body massage. Read as a spa it was
 * given a facial studio's program, plan and shoot list ("Xem da miễn phí", "Da
 * xỉn màu", "Nhắc chăm sóc da"). The same shop abroad is called a head spa.
 *
 * The industry on file stays SPA (booking words, colours, forms are right). Only
 * what is WRITTEN for the shop asks here first: the owner's program, the month
 * plan, the weekly shoot list and the trends.
 *
 * Pure.
 */
export interface MenuLine { name?: string | null; cat?: string | null }

/** A head wash sold as a treatment. "Gội sấy" at a hair salon is not one. */
export const WASH_LINE = /dưỡng sinh|gội(?! sấy).*(massage|mát ?xa|cổ|vai|gáy|mặt|tay chân|thư giãn|thảo dược|chăm sóc da)|head ?spa|scalp (spa|massage|therapy)/iu;
const FACE = /facial|\bskin\b|\bpeel|microderm|hydra|dermaplan|chăm sóc da|da mặt|trị mụn|nám|triệt lông/iu;
const text = (x: MenuLine) => `${x.name ?? ''} ${x.cat ?? ''}`.normalize('NFC');

/** At least three such lines, a quarter of the menu, and more of them than facials. */
export function isWashHouse(menu: MenuLine[]): boolean {
  const all = menu.map(text); const wash = all.filter((t) => WASH_LINE.test(t)).length;
  const face = all.filter((t) => FACE.test(t) && !WASH_LINE.test(t)).length;
  return wash >= 3 && wash * 4 >= all.length && wash > face;
}
/** SPA → WASH when the menu says so; every other trade, and a facial spa, as it was. */
export const spaKind = (trade: string, menu: MenuLine[]): string => (String(trade).toUpperCase() === 'SPA' && isWashHouse(menu) ? 'WASH' : trade);
/** rt738: the same shop, for the model that writes its captions. */
export const WASH_BRIEF = 'Head spa and body massage shop (in Vietnam: "gội đầu dưỡng sinh"). It sells relaxing hair washes with scalp, neck and shoulder massage, and body or foot massage. Good content: water through the hair, herbal foam, hands on the scalp, warm towels, a cup of tea after. Calm and simple. Not a facial or skin clinic: never talk about skin treatment unless its menu has it, and never promise to cure pain.';
