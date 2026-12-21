/**
 * rt498 — CHỌN CHỦ ĐỀ THEO VẤN ĐỀ CỦA TIỆM.
 *
 * The agency's rule (owner's playbook, 18/12): content is not "post something
 * every other day" — it answers the salon's problem. Eight problems, each with
 * the content that answers it. This reads the salon's own month to say which
 * ones it has, with the number behind each, so the content staff know what
 * this salon needs before they open the calendar. Where the data cannot tell
 * (no Google profile, the counter never closes visits), the row says so and
 * the team may mark it from what the owner told them.
 *
 * Pure. Team only — never on the client's link.
 */
import type { PlaybookFacts, Leak } from './playbook';

export const CONTENT_FOCUS_KEY = 'growth_content_focus';
export type FocusKey = 'few_new' | 'not_back' | 'weekday_slow' | 'unknown' | 'no_trust' | 'price_q' | 'low_revenue' | 'views_no_booking';
export type TopicKey = 'service' | 'knowledge' | 'result' | 'review' | 'offer' | 'space' | 'retain';

export interface FocusRule { key: FocusKey; problem: string; content: string; topics: TopicKey[] }
export const FOCUS_RULES: FocusRule[] = [
  { key: 'few_new', problem: 'Tiệm ít khách mới', content: 'Giới thiệu dịch vụ, review, điểm khác biệt', topics: ['service', 'review', 'space'] },
  { key: 'not_back', problem: 'Khách cũ không quay lại', content: 'Nhắc lịch, loyalty, ưu đãi khách cũ', topics: ['retain', 'offer'] },
  { key: 'weekday_slow', problem: 'Đầu tuần vắng khách', content: 'Weekday Special, lịch trống', topics: ['offer'] },
  { key: 'unknown', problem: 'Khách chưa biết đến tiệm', content: 'Không gian, vị trí, thương hiệu', topics: ['space', 'service'] },
  { key: 'no_trust', problem: 'Khách chưa tin tưởng', content: 'Review, Before & After, quy trình', topics: ['review', 'result'] },
  { key: 'price_q', problem: 'Khách hỏi nhiều (hỏi giá) mà ít đặt', content: 'Giải thích giá trị dịch vụ, FAQ', topics: ['knowledge', 'service'] },
  { key: 'low_revenue', problem: 'Doanh thu thấp', content: 'Combo, dịch vụ cao cấp, bán thêm', topics: ['offer', 'service'] },
  { key: 'views_no_booking', problem: 'Nhiều lượt xem nhưng ít booking', content: 'CTA, ưu đãi, hướng dẫn đặt lịch', topics: ['offer'] },
];

export type FocusState = 'yes' | 'no' | 'unknown';
export interface FocusRow extends FocusRule { state: FocusState; sign: string; marked: boolean }
export interface FocusView { rows: FocusRow[]; active: FocusKey[]; topics: TopicKey[] }

export interface FocusFacts {
  f: PlaybookFacts;
  leaks: Leak[];
  /** appointments this month by salon weekday, 0 = Sunday */
  byWeekday: number[];
  /** what the team marked from talking to the owner */
  marked: FocusKey[];
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
import { growthMoney } from './money';
const money = (c: number, market?: string | null) => growthMoney(c, market);

export function cleanFocusMarks(raw: unknown): FocusKey[] {
  const keys = FOCUS_RULES.map((r) => r.key) as string[];
  const arr = Array.isArray((raw as { marked?: unknown })?.marked) ? (raw as { marked: unknown[] }).marked : [];
  return arr.map(String).filter((k, i, a) => keys.includes(k) && a.indexOf(k) === i) as FocusKey[];
}

export function contentFocus(x: FocusFacts): FocusView {
  const { f } = x;
  const leak = (k: string) => x.leaks.find((l) => l.key === k);
  const blind = f.visits === 0 && f.unknownShow > 0;
  const social = (f.byChannel.facebook ?? 0) + (f.byChannel.instagram ?? 0) + (f.byChannel.messenger ?? 0);
  const wd = x.byWeekday.length === 7 ? x.byWeekday : [0, 0, 0, 0, 0, 0, 0];
  const early = (wd[1] + wd[2] + wd[3]) / 3;            // Mon–Wed, per day
  const late = (wd[4] + wd[5] + wd[6]) / 3;             // Thu–Sat, per day
  const totalWd = wd.reduce((a, b) => a + b, 0);

  const judge: Record<FocusKey, () => [FocusState, string]> = {
    few_new: () => f.booked < 5 ? ['unknown', 'Chưa đủ lịch hẹn trong tháng để kết luận']
      : f.newClients < Math.max(5, f.booked * 0.25) ? ['yes', `${f.newClients} khách mới / ${f.booked} lịch hẹn tháng này (${pct(f.newClients, f.booked)}%)`]
      : ['no', `${f.newClients} khách mới / ${f.booked} lịch hẹn (${pct(f.newClients, f.booked)}%)`],
    not_back: () => blind || f.visits < 10 ? ['unknown', blind ? 'Quầy chưa bấm “Đã đến” nên chưa đếm được khách quay lại' : 'Chưa đủ khách đến để kết luận']
      : f.returning / f.visits < 0.3 ? ['yes', `Chỉ ${pct(f.returning, f.visits)}% khách đến là khách cũ (${f.returning}/${f.visits})`]
      : ['no', `${pct(f.returning, f.visits)}% khách đến là khách cũ`],
    weekday_slow: () => totalWd < 15 ? ['unknown', 'Chưa đủ lịch hẹn để so các ngày trong tuần']
      : late > 0 && early / late < 0.6 ? ['yes', `T2–T4 trung bình ${early.toFixed(1)} lịch/ngày, T5–T7 ${late.toFixed(1)} lịch/ngày`]
      : ['no', `T2–T4 ${early.toFixed(1)} lịch/ngày, T5–T7 ${late.toFixed(1)} lịch/ngày`],
    unknown: () => {
      if (!f.gbpConnected || !f.gbp) return ['unknown', 'Chưa nối hồ sơ Google nên chưa đo được lượt thấy tiệm'];
      const l = leak('views');
      return l?.state === 'warn' ? ['yes', l.sign] : ['no', `${f.gbp.views.toLocaleString('en-US')} lượt thấy tiệm trên Google`];
    },
    no_trust: () => {
      const l = leak('clicks');
      if (l?.state === 'warn') return ['yes', l.sign];
      if (!f.gbp) return ['unknown', 'Chưa nối hồ sơ Google nên chưa biết khách thấy rồi có bấm không'];
      return ['no', l?.sign || 'Khách thấy tiệm thì có bấm gọi, chỉ đường'];
    },
    price_q: () => {
      const l = leak('chat');
      if (!f.messengerThreads) return ['unknown', 'Chưa có tin nhắn để đọc'];
      return l?.state === 'warn' ? ['yes', l.sign] : ['no', l?.sign || `${f.messengerThreads} khách nhắn`];
    },
    low_revenue: () => f.salesCents === null || f.salesPrevCents === null || f.salesPrevCents <= 0 ? ['unknown', 'Tiệm chưa tính tiền trên Lumio nên chưa có doanh thu để so']
      : f.salesCents < f.salesPrevCents * 0.9 ? ['yes', `Doanh thu ${money(f.salesCents, f.market)}, tháng trước ${money(f.salesPrevCents, f.market)}`]
      : ['no', `Doanh thu ${money(f.salesCents, f.market)}, tháng trước ${money(f.salesPrevCents, f.market)}`],
    views_no_booking: () => {
      const web = leak('web');
      if (web?.state === 'warn') return ['yes', web.sign];
      if (f.postViews === null) return ['unknown', 'Chưa đọc được lượt xem bài đăng'];
      return f.postViews >= 1000 && social / f.postViews < 0.002
        ? ['yes', `${f.postViews.toLocaleString('en-US')} lượt xem bài, ${social} lịch hẹn từ Facebook / Instagram`]
        : ['no', `${f.postViews.toLocaleString('en-US')} lượt xem bài, ${social} lịch hẹn từ Facebook / Instagram`];
    },
  };

  const rows: FocusRow[] = FOCUS_RULES.map((r) => {
    const [state, sign] = judge[r.key]();
    return { ...r, state, sign, marked: x.marked.includes(r.key) };
  });
  const active = rows.filter((r) => r.state === 'yes' || r.marked).map((r) => r.key);
  const topics = [...new Set(rows.filter((r) => active.includes(r.key)).flatMap((r) => r.topics))];
  return { rows, active, topics };
}
