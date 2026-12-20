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

const COVERED = new Set<string>(['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'GARDEN', 'GARDEN_PRO']);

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
