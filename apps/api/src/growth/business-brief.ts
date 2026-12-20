/**
 * rt536 — "HỒ SƠ DOANH NGHIỆP". What a specialist writes in five minutes when
 * taking on a business, so the plan is made for THAT business.
 *
 * A name is not enough: "vườn cây" is both a stall of 200k pots and Vườn Tùng
 * AKITA, importing hundred-year Japanese yews for villas, sold by viewing and
 * crane. Their marketing has nothing in common. The brief says: what is sold,
 * at what level, to whom, how a customer acts, when the year's sales peak, and
 * what they type into Google. The route, the measure, the channels, the ad
 * plan and the keywords read it. For a business outside beauty, food and
 * dental, no brief = no automatic plan (the rt515 gate, extended).
 *
 * Pure: cleaning and what the brief decides.
 */
export const BRIEF_KEY = 'business_brief';

export type PriceLevel = 'budget' | 'mid' | 'premium';
export type Buyer = 'person' | 'business' | 'architect';
export type MainAction = 'call' | 'message' | 'viewing' | 'online' | 'walkin';

export interface BusinessBrief {
  /** what is sold, best first ("Tùng La Hán Nhật Bản cổ thụ", "Thông đen, đèn đá") */
  products: string[];
  price: PriceLevel | null;
  buyers: Buyer[];
  /** what a customer does to buy */
  action: MainAction | null;
  /** the sale is a project (survey, delivery, install) rather than a counter sale */
  project: boolean;
  /** when the year sells (free text, "Trước Tết", "Tháng 2–4 mùa trồng cây") */
  peaks: string[];
  /** what customers type into Google */
  keywords: string[];
  /** why buy here, in the business's own claims */
  usp: string[];
  /** showrooms or branches, one per line */
  places: string[];
  note: string;
  by: string | null;
  at: string | null;
}

export const PRICE_VI: Record<PriceLevel, string> = { budget: 'Bình dân', mid: 'Trung bình', premium: 'Cao cấp' };
export const BUYER_VI: Record<Buyer, string> = { person: 'Cá nhân, gia đình', business: 'Doanh nghiệp, công trình', architect: 'Kiến trúc sư, đơn vị thiết kế' };
export const ACTION_VI: Record<MainAction, string> = {
  call: 'Gọi điện', message: 'Nhắn Zalo, Messenger', viewing: 'Đặt lịch đến xem, tư vấn', online: 'Mua, đặt online', walkin: 'Ghé thẳng cửa hàng',
};

const list = (v: unknown, max: number, len = 120): string[] => {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\n|;/) : [];
  const out: string[] = [];
  for (const x of raw) {
    const t = String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, len);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
};
const pick = <T extends string>(v: unknown, ok: readonly T[]): T | null => (ok.includes(v as T) ? (v as T) : null);

export function cleanBrief(raw: unknown): BusinessBrief {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    products: list(r.products, 8),
    price: pick(r.price, ['budget', 'mid', 'premium'] as const),
    buyers: (Array.isArray(r.buyers) ? r.buyers : []).map((b) => pick(b, ['person', 'business', 'architect'] as const)).filter((b): b is Buyer => !!b).filter((b, i, a) => a.indexOf(b) === i),
    action: pick(r.action, ['call', 'message', 'viewing', 'online', 'walkin'] as const),
    project: r.project === true,
    peaks: list(r.peaks, 6, 80),
    keywords: list(r.keywords, 8, 80).map((k) => k.toLowerCase()),
    usp: list(r.usp, 6, 160),
    places: list(r.places, 6, 160),
    note: String(r.note ?? '').trim().slice(0, 600),
    by: r.by ? String(r.by).slice(0, 80) : null,
    at: typeof r.at === 'string' ? r.at : null,
  };
}

/** Filled enough to write a plan from: what is sold, at what level, how people buy. */
export function briefReady(b: BusinessBrief | null | undefined): boolean {
  return !!b && b.products.length > 0 && !!b.price && !!b.action;
}

/**
 * The trade the route is written for. A garden selling premium trees by
 * project (survey, crane, planting) is GARDEN_PRO — a different route from
 * a plant stall.
 */
export function tradeWithBrief(trade: string, b: BusinessBrief | null | undefined): string {
  if (String(trade).toUpperCase() === 'GARDEN' && b && b.price === 'premium') return 'GARDEN_PRO';
  return trade;
}

/** The businesses whose plan waits for a brief: outside beauty, food and dental. */
export function needsBrief(trade: string): boolean {
  return ['GARDEN', 'GARDEN_PRO', 'SERVICE', 'REAL_ESTATE'].includes(String(trade).toUpperCase());
}

export const BRIEF_MISSING_VI = 'Doanh nghiệp này ngoài nhóm làm đẹp, ăn uống, nha khoa. Hệ thống chưa tự viết Plan cho tới khi chuyên viên điền Hồ sơ doanh nghiệp (sản phẩm, mức giá, khách chính, cách khách mua, mùa bán chạy, từ khoá) ở đầu Kế hoạch & báo cáo — để không tư vấn sai đối tượng.';
