import { growthMoney } from './money';
/**
 * rt476 — "LUMIO ĐÃ LÀM GÌ THÁNG NÀY", COUNTED FROM WHAT THE SYSTEM DID.
 *
 * "tổng quan về giao diện và bố cục nhìn rất sơ sài ... chưa giải quyết được
 * vấn đề từ tôi và từ phía khách hàng" — the month summary read "1 việc trong
 * tháng" for a salon where Lumio posted, replied to reviews, answered calls and
 * messages every day: only hand-written log lines were counted. Here every
 * piece of work the system did for the salon is counted from the salon's own
 * rows, grouped the way an owner thinks about it, with a line saying why it
 * matters and a few real examples (a post link, a reply) so the work can be seen.
 *
 * Pure: the service passes the counts, this decides the groups and words.
 */

export interface WorkSample { text: string; sub?: string; href?: string | null; img?: string | null; at?: string | null }

export interface MonthWorkInput {
  posts: { total: number; byLumio: number; views: number | null; byPlatform: Record<string, number>; samples: WorkSample[] };
  articles: { total: number; samples: WorkSample[] };
  reviewReplies: { total: number; samples: WorkSample[] };
  newReviews: number;
  aiCalls: { total: number; booked: number };
  aiMessages: { replies: number; threads: number };
  reminders: { sms: number; emails: number };
  ads: { spendCents: number; bookings: number } | null;
  /** rt548: 'VN' → đồng */
  market?: string | null;
  team: { total: number; samples: WorkSample[] };
}

export interface WorkGroup {
  key: 'content' | 'google' | 'website' | 'care' | 'ads' | 'team';
  title: string;
  /** why this work matters to the owner, one line */
  why: string;
  /** the headline number and what it counts */
  n: number;
  unit: string;
  lines: { label: string; n: number | string }[];
  samples: WorkSample[];
}

const PLATFORM_VI: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', google: 'Google', youtube: 'YouTube' };

export function workGroups(x: MonthWorkInput): WorkGroup[] {
  const out: WorkGroup[] = [];
  if (x.posts.total > 0) {
    out.push({
      key: 'content', title: 'Nội dung & mạng xã hội', unit: 'bài đã đăng',
      why: 'Khách xem trang của tiệm trước khi đặt. Trang có bài mới, ảnh thật thì khách tin và đặt lịch.',
      n: x.posts.total,
      lines: [
        ...Object.entries(x.posts.byPlatform).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([p, n]) => ({ label: PLATFORM_VI[p] ?? p, n })),
        ...(x.posts.byLumio > 0 && x.posts.byLumio < x.posts.total ? [{ label: 'Lumio đăng', n: x.posts.byLumio }] : []),
        ...(x.posts.views ? [{ label: 'Lượt xem', n: x.posts.views.toLocaleString('en-US') }] : []),
      ],
      samples: x.posts.samples.slice(0, 4),
    });
  }
  const google = x.reviewReplies.total;
  if (google > 0 || x.newReviews > 0) {
    out.push({
      key: 'google', title: 'Google Maps & đánh giá', unit: 'đánh giá đã trả lời',
      why: 'Khách so sao và đọc trả lời trước khi chọn tiệm. Trả lời đủ, đúng lúc giữ điểm Google của tiệm.',
      n: google,
      lines: [{ label: 'Đánh giá mới', n: x.newReviews }, { label: 'Đã trả lời', n: google }],
      samples: x.reviewReplies.samples.slice(0, 2),
    });
  }
  if (x.articles.total > 0) {
    out.push({
      key: 'website', title: 'Website của tiệm', unit: 'bài viết đã đăng',
      why: 'Bài viết đúng dịch vụ và khu vực giúp Google và các trợ lý AI hiểu tiệm, đưa tiệm vào kết quả tìm kiếm.',
      n: x.articles.total, lines: [], samples: x.articles.samples.slice(0, 3),
    });
  }
  const care = x.aiCalls.total + x.aiMessages.replies + x.reminders.sms + x.reminders.emails;
  if (care > 0) {
    out.push({
      key: 'care', title: 'Chăm sóc khách tự động', unit: 'lần liên lạc với khách',
      why: 'Không để khách gọi, nhắn mà không ai trả lời, không để khách quên lịch. Mỗi lần bỏ lỡ là mất một lịch hẹn.',
      n: care,
      lines: [
        ...(x.aiCalls.total ? [{ label: 'Cuộc gọi AI nghe', n: x.aiCalls.total }, { label: 'Thành lịch hẹn', n: x.aiCalls.booked }] : []),
        ...(x.aiMessages.replies ? [{ label: 'Tin nhắn AI trả lời', n: x.aiMessages.replies }] : []),
        ...(x.reminders.sms ? [{ label: 'SMS nhắc lịch, cảm ơn', n: x.reminders.sms }] : []),
        ...(x.reminders.emails ? [{ label: 'Email gửi khách', n: x.reminders.emails }] : []),
      ],
      samples: [],
    });
  }
  if (x.ads && x.ads.spendCents > 0) {
    out.push({
      key: 'ads', title: 'Quảng cáo', unit: 'lịch hẹn từ quảng cáo',
      why: 'Đưa tiệm đến khách chưa biết tiệm. Báo cáo đo bằng lịch hẹn, không đo bằng lượt thích.',
      n: x.ads.bookings,
      lines: [{ label: 'Tiền quảng cáo', n: growthMoney(x.ads.spendCents, x.market, 'ads') }],
      samples: [],
    });
  }
  if (x.team.total > 0) {
    out.push({
      key: 'team', title: 'Chuyên viên Lumio', unit: 'việc chuyên viên làm',
      why: 'Những việc cần người làm: sửa hồ sơ Google, lên kế hoạch, kiểm tra số liệu, làm việc với tiệm.',
      n: x.team.total, lines: [], samples: x.team.samples.slice(0, 6),
    });
  }
  return out;
}

/** The one number at the top: every piece of work counted above. */
export function workTotal(groups: WorkGroup[]): number {
  let n = 0;
  for (const g of groups) {
    if (g.key === 'ads') continue; // bookings, not work
    n += g.n;
  }
  return n;
}

export interface TrendMonth { month: string; booked: number; calls: number | null; directions: number | null; reviews: number; posts: number }

/** rt528: the headline for a business that does not book on Lumio — who reached it, never appointments. */
export function headlineWalkin(x: { calls: number; directions: number; website: number; messages: number; reviews: number; total: number | null; live: boolean; fnb: boolean }): string {
  const span = x.live ? 'Tháng này đến hôm nay' : 'Cả tháng';
  if (x.total === null) return `${span}: chưa đọc được số của Google và trang Facebook. Lumio cần quyền hồ sơ Google để đếm khách gọi và chỉ đường đến ${x.fnb ? 'quán' : 'tiệm'}.`;
  const parts = [`${x.calls} khách bấm gọi`, `${x.directions} khách tìm đường đến ${x.fnb ? 'quán' : 'tiệm'}`];
  if (x.website) parts.push(`${x.website} lượt vào web`);
  if (x.messages) parts.push(`${x.messages} khách nhắn tin`);
  return `${span}: ${parts.join(', ')}${x.reviews ? `, ${x.reviews} đánh giá Google mới` : ''}.`;
}

/** A short headline for the owner, from this month against the last. Never a promise. */
export function headline(cur: TrendMonth | undefined, prev: TrendMonth | undefined, live: boolean): string {
  if (!cur) return '';
  const span = live ? 'Tháng này đến hôm nay' : 'Cả tháng';
  const parts: string[] = [`${cur.booked} lịch hẹn mới`];
  if (cur.calls !== null) parts.push(`${cur.calls} khách bấm gọi từ Google`);
  if (cur.directions !== null) parts.push(`${cur.directions} khách tìm đường đến tiệm`);
  let s = `${span}: ${parts.join(', ')}.`;
  if (prev && prev.booked > 0) {
    const pct = Math.round(((cur.booked - prev.booked) / prev.booked) * 100);
    if (pct >= 5) s += ` Lịch hẹn tăng ${pct}% so với cùng kỳ tháng trước.`;
    else if (pct <= -5) s += ` Lịch hẹn giảm ${Math.abs(pct)}% so với cùng kỳ tháng trước — phần "Kết quả" ghi chỗ cần sửa.`;
    else s += ' Lịch hẹn gần bằng cùng kỳ tháng trước.';
  }
  return s;
}
