/**
 * rt459 — "QUY TRÌNH TRIỂN KHAI": the agency's 8 steps for every salon, in
 * order, each with the work it means, where it sits on the roadmap, what the
 * system already shows about it, and the specialist's own mark and note. The
 * client sees the same list the team works from. Pure; the facts come from
 * GrowthService, the marks from the salon's own `rollout_steps` setting.
 */

export const ROLLOUT_KEY = 'rollout_steps';
export type StepStatus = 'done' | 'doing' | 'todo' | 'client';
export interface StepMark { status: StepStatus; note: string; at: string; by: string }
export interface RolloutFacts {
  competitors: number; gbpConnected: boolean; reviews: number; reviewReplies: number;
  ownKeywords: number; keywordsMeasured: number; bookableServices: number; bookingLinkSources: number;
  googleAds: boolean; trackingOk: boolean; calls: number; booked: number;
  /** rt528: not booking on Lumio — steps 6 and 8 are about contacts, not appointments */
  walkin?: { fnb: boolean; gbpConnected: boolean; contacts: number | null };
}
export interface RolloutStep {
  key: string; no: number; name: string; work: string; when: string; see: string | null;
  status: StepStatus; auto: boolean; evidence: string; note: string; markedAt: string | null; markedBy: string | null;
}

const STEPS: { key: string; name: string; work: string; when: string; see: string | null }[] = [
  { key: 'area', name: 'Nghiên cứu khu vực', work: 'Đánh giá 5–10 đối thủ trực tiếp', when: 'Tháng 1', see: 'khu-vuc' },
  { key: 'maps', name: 'Google Maps', work: 'Danh mục, dịch vụ, giờ mở cửa, thông tin', when: 'Tháng 1', see: 'thay-gi' },
  { key: 'review', name: 'Review', work: 'Số lượng, chất lượng, đánh giá gần đây', when: 'Tháng 1, rồi hằng tháng', see: 'danh-gia' },
  { key: 'photos', name: 'Hình ảnh', work: 'Ảnh thật của tiệm, dịch vụ, nhân viên', when: 'Tháng 1, rồi hằng tuần', see: null },
  { key: 'keywords', name: 'Từ khoá', work: 'Nhu cầu theo dịch vụ và vị trí, riêng cho tiệm', when: 'Tháng 1', see: 'khu-vuc' },
  { key: 'booking', name: 'Booking', work: 'Kiểm tra link và trải nghiệm đặt lịch', when: 'Tháng 1', see: 'khach' },
  { key: 'gads', name: 'Google Ads', work: 'Tiếp cận khách đang tìm kiếm dịch vụ', when: 'Tháng 2', see: 'he-thong' },
  { key: 'track', name: 'Theo dõi', work: 'Cuộc gọi, booking, khách thực tế', when: 'Hằng tuần', see: 'khach' },
];

const STATUS = new Set<StepStatus>(['done', 'doing', 'todo', 'client']);

/** What the system can tell by itself; null = only the specialist knows. */
function autoOf(key: string, f: RolloutFacts): { status: StepStatus; evidence: string } | null {
  switch (key) {
    case 'area': return f.competitors >= 5 ? { status: 'done', evidence: `Đã đo ${f.competitors} đối thủ trên lưới 25 điểm quanh tiệm` } : f.competitors ? { status: 'doing', evidence: `Mới có ${f.competitors} đối thủ trong lần đo` } : null;
    case 'maps': return f.gbpConnected ? null : { status: 'client', evidence: 'Chờ tiệm cấp quyền hồ sơ Google cho Lumio' };
    case 'review': return f.gbpConnected ? { status: f.reviewReplies || f.reviews ? 'doing' : 'todo', evidence: `${f.reviews} đánh giá mới · ${f.reviewReplies} lần trả lời trong tháng` } : null;
    case 'keywords': return f.ownKeywords ? { status: 'done', evidence: `${f.ownKeywords} từ khoá riêng của tiệm, đang đo trên Google Maps` } : f.keywordsMeasured ? { status: 'doing', evidence: `Đang dùng ${f.keywordsMeasured} từ khoá Lumio chọn theo ngành; chuyên viên cần chọn riêng cho tiệm` } : null;
    case 'booking': return f.bookableServices ? { status: f.bookingLinkSources ? 'done' : 'doing', evidence: `${f.bookableServices} dịch vụ đặt được online${f.bookingLinkSources ? ` · khách đã đặt từ ${f.bookingLinkSources} nguồn` : ' · chưa có lịch hẹn từ link'}` } : { status: 'todo', evidence: 'Trang đặt lịch chưa có dịch vụ' };
    case 'gads': return f.googleAds ? { status: 'doing', evidence: 'Tài khoản Google Ads đã nối với Lumio' } : null;
    case 'track': return { status: f.trackingOk ? 'done' : 'doing', evidence: `${f.booked} lịch hẹn · ${f.calls} cuộc gọi AI trong tháng${f.trackingOk ? '' : ' · quầy chưa đánh dấu khách đến đủ'}` };
    default: return null;
  }
}

/** The 8 steps: the specialist's mark wins over what the system guesses; the system's evidence always shows. */
export function buildRollout(f: RolloutFacts, marks: Record<string, StepMark | undefined>): RolloutStep[] {
  return STEPS.map((s0, i) => {
    const s = f.walkin ? walkinStep(s0, f.walkin.fnb) : s0;
    const a = f.walkin && (s.key === 'booking' || s.key === 'track') ? walkinAuto(s.key, f) : autoOf(s.key, f);
    const m = marks[s.key];
    return {
      ...s, no: i + 1,
      status: m?.status ?? a?.status ?? 'todo', auto: !m && !!a,
      evidence: a?.evidence ?? '', note: m?.note ?? '', markedAt: m?.at ?? null, markedBy: m?.by ?? null,
    };
  });
}

/** rt528: the same 8 steps in the words of a business that does not book on Lumio. */
function walkinStep(s: (typeof STEPS)[number], fnb: boolean): (typeof STEPS)[number] {
  const place = fnb ? 'quán' : 'tiệm';
  if (s.key === 'booking') return { ...s, name: fnb ? 'Nút gọi, đặt bàn, đặt món' : 'Nút gọi và liên hệ', work: fnb ? 'Gọi, chỉ đường, đặt bàn hoặc đặt món (link của chính quán) trên Google, Facebook, Instagram' : 'Gọi, chỉ đường, nhắn tin trên Google, Facebook, Instagram', see: 'thay-gi' };
  if (s.key === 'track') return { ...s, work: 'Cuộc gọi, chỉ đường, tin nhắn, khách tích điểm', see: null };
  if (s.key === 'photos') return { ...s, work: fnb ? 'Ảnh thật của món, không gian quán' : `Ảnh thật của ${place}, dịch vụ` };
  if (s.key === 'maps') return { ...s, work: fnb ? 'Danh mục, menu và giá, giờ mở cửa, thông tin' : s.work };
  if (s.key === 'keywords') return { ...s, work: fnb ? 'Món và khu vực khách hay tìm, riêng cho quán' : s.work };
  return s;
}

function walkinAuto(key: string, f: RolloutFacts): { status: StepStatus; evidence: string } | null {
  const w = f.walkin!;
  if (key === 'booking') return w.gbpConnected ? null : { status: 'client', evidence: 'Chờ cấp quyền hồ sơ Google cho Lumio' };
  if (key === 'track') return w.contacts === null ? { status: 'todo', evidence: 'Chưa đọc được số của Google và trang Facebook' } : { status: 'doing', evidence: `${w.contacts} lượt gọi, chỉ đường, vào web, nhắn tin trong tháng` };
  return null;
}

export function cleanMark(key: string, body: { status?: unknown; note?: unknown }, by: string, now = new Date()): StepMark | null {
  if (!STEPS.some((s) => s.key === key)) return null;
  const status = String(body?.status ?? '') as StepStatus;
  if (!STATUS.has(status)) return null;
  return { status, note: String(body?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), at: now.toISOString(), by: by.slice(0, 80) };
}
