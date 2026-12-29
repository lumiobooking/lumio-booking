/**
 * rt515 — THE PLAN WRITES ITSELF ONLY FOR A TRADE IT KNOWS.
 *
 * "nhiều ngành nghề hạng mục chưa tư vấn đúng trọng tâm ngành nghề … nếu thiếu
 * nội dung để bạn học chính xác thì bạn phải yêu cầu đội ngũ họ đưa thông tin
 * vào để bạn đọc sau đó mới gởi khách" (CEO, 19/12).
 *
 * The month route is written from a hand-made table per trade (trade-voice,
 * content-plan KIT, month-themes). A business whose trade is unclear fell back
 * to "beauty" and a savings / insurance office got "chọn mẫu cho mùa tới". Now:
 * a trade the tables cover is written as before; anything else is not written
 * at all, and the team is told exactly what to fill in first.
 */
import type { SeoTrade } from '../public/seo-trade';

const COVERED = new Set<string>(['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'WASH', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'GARDEN', 'GARDEN_PRO']);

export type PlanGate =
  | { ok: true }
  | { ok: false; reason: 'unclear' | 'uncovered'; vi: string; en: string };

export function planCoverage(trade: SeoTrade | string): PlanGate {
  const t = String(trade ?? '').toUpperCase();
  if (COVERED.has(t)) return { ok: true };
  if (t === 'BEAUTY') {
    return {
      ok: false, reason: 'unclear',
      vi: 'Hệ thống chưa chắc tiệm làm dịch vụ gì (nail, mi, tóc, spa hay massage), nên chưa tự viết Plan và chưa gửi ý tưởng cho khách. Team vào Cài đặt › Ngành nghề, chọn đúng ngành; Plan sẽ tự điền sau đó.',
      en: 'The system is not sure which beauty trade this is, so it has not written the plan or sent ideas to the client. Pick the trade in Settings › Industry; the plan fills itself after that.',
    };
  }
  return {
    ok: false, reason: 'uncovered',
    vi: 'Ngành này chưa có bộ lộ trình riêng trong hệ thống, nên hệ thống KHÔNG tự viết Plan và không gửi ý tưởng cho khách (tránh tư vấn sai ngành). Team tự lên Plan trong lịch, dựa trên sản phẩm, khách hàng và điểm mạnh thật của doanh nghiệp. Cần thêm ngành vào hệ thống thì báo Lumio kèm thông tin ngành.',
    en: 'This trade has no route of its own yet, so the plan is NOT written automatically and no ideas go to the client. The team writes the plan by hand from the business\'s real products, customers and strengths.',
  };
}

/** One line of a menu → a beauty trade, by its category and name together. Lash first: "full set" and "fill" are also nail words. */
const LINE: [string, RegExp][] = [
  ['LASH', /lash|\bbrow|eyebrow|nối mi|dặm mi|chân mày/i],
  ['NAIL', /nail|manicure|\bmani\b|pedi|foot care|gel[- ]?x|\bgel\b|acrylic|\bdip\b|shellac|polish|móng|sơn gel/i],
  ['MASSAGE', /massage|mát ?xa|bấm huyệt|shiatsu|reflexology/i],
  ['HAIR', /hair|\bcut\b|colou?r|blow ?(dry|out)|perm\b|balayage|highlight|root|barber|tóc|uốn|nhuộm/i],
  ['SPA', /facial|\bspa\b|headspa|skin|peel|scrub|chăm sóc da|gội đầu/i],
];
/** rt730: the trade at least half of a salon's own menu belongs to; null when no trade has half of it. */
export function tradeFromMenu(menu: { name: string; cat?: string | null }[]): SeoTrade | null {
  if (menu.length < 5) return null;
  const n = new Map<string, number>();
  for (const x of menu) { const hit = LINE.find(([, re]) => re.test(`${x.cat ?? ''} ${x.name}`)); if (hit) n.set(hit[0], (n.get(hit[0]) ?? 0) + 1); }
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] * 2 >= menu.length ? (top[0] as SeoTrade) : null;
}
