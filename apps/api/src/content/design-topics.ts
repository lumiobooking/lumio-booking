/**
 * rt740 — WHICH TEMPLATE A POST GETS, BY ITS DAY AND ITS SUBJECT.
 *
 * The drawings are in the web library (design-recipes-topic.ts): twenty purposes, three sheets each, in the hand of
 * each of eleven trades. Here is only what the API needs to choose: which purpose a post is for, what the sheets are
 * called, and how each stands up in a post of several pictures — 'a' = the photo would be small in a tile, 't' = the
 * photo fills the tall cover of a three-picture post (both measured from the drawings; a test compares them).
 */
import type { Occasion } from './design-occasion';
import type { SlotKey } from '../growth/content-calendar';
import { shopSeed } from './shop-signature';

export interface TopicRef { key: string; name: string; min: number }
const TRADE_SLUG: Record<string, string> = { NAIL: 'nail', LASH: 'lash', HAIR: 'hair', SPA: 'spa', MASSAGE: 'massage', DENTAL: 'dental', RESTAURANT: 'rest', FAST_FOOD: 'fast', CAFE: 'cafe', REAL_ESTATE: 'home', SERVICE: 'serv' };
/** name and standing of sheets a, b, c; a digit = how many different photos the sheet shows when more than one (rt766) */
const PURPOSES: { key: string; vi: string; sheets: [string, string][] }[] = [
  { key: 'noel', vi: 'Giáng sinh', sheets: [['Giấy gói xé dở', 't'], ['Khung khắc gỗ quả châu', 'a'], ['Thiệp dán tay', '']] },
  { key: 'nammoi', vi: 'Năm mới', sheets: [['Pháo hoa bút lông', 't'], ['Giấy màu bắn tung', ''], ['Áp phích chữ gỗ', '']] },
  { key: 'tet', vi: 'Tết', sheets: [['Phong bao đỏ mở nắp', ''], ['Tranh khắc cành đào', ''], ['Đèn lồng cắt giấy', '']] },
  { key: 'valentine', vi: 'Valentine', sheets: [['Trái tim cắt trên bìa', ''], ['Thư tình xé mép', 't'], ['Hai tấm ảnh kẹp nhau', '2']] },
  { key: 'phunu', vi: 'Ngày của phụ nữ', sheets: [['Bó hoa in lụa', 't'], ['Trang ép hoa khô', ''], ['Bông hoa cắt trên bìa', '']] },
  { key: 'phucsinh', vi: 'Phục sinh', sheets: [['Quả trứng cắt trên bìa', ''], ['Trứng giấy rải bàn', ''], ['Tai thỏ dán lên ảnh', '']] },
  { key: 'halloween', vi: 'Halloween', sheets: [['Quả bí khoét mặt', ''], ['Hàm răng giấy đen', 't'], ['Trăng máu và dơi', '']] },
  { key: 'taon', vi: 'Lễ tạ ơn', sheets: [['Lá thu rơi trên ảnh', ''], ['Khăn bàn và nhãn mứt', ''], ['Quả bí cắt trên bìa', '']] },
  { key: 'trungthu', vi: 'Trung thu', sheets: [['Vầng trăng cắt giấy', ''], ['Đèn lồng to ôm ảnh', ''], ['Phố đèn đêm rằm', 't']] },
  { key: 'blackfriday', vi: 'Black Friday', sheets: [['Giấy đen xé lộ ảnh', 'a'], ['Nhãn dán răng cưa', 't'], ['Chữ khổng lồ đè ảnh', '']] },
  { key: 'gioithieu', vi: 'Giới thiệu tiệm', sheets: [['Biển hiệu vẽ tay', ''], ['Hình nghề cắt trên bìa', ''], ['Bưu thiếp và con dấu', '']] },
  { key: 'dichvu', vi: 'Dịch vụ nổi bật', sheets: [['Ảnh tràn, chữ đè', 't'], ['Góc bàn làm mẫu', '2'], ['Nhãn mặt trời', '']] },
  { key: 'kienthuc', vi: 'Kiến thức và mẹo', sheets: [['Trang sổ ghi vội', ''], ['Giấy nhớ dán chồng', 't'], ['Ảnh có ghi chú tay', 't']] },
  { key: 'ketqua', vi: 'Kết quả thực tế', sheets: [['Phóng to chi tiết', 't2'], ['Phim in, bút sáp đỏ', '3'], ['Tường triển lãm', '']] },
  { key: 'doingu', vi: 'Đội ngũ', sheets: [['Bìa tạp chí của tiệm', 't'], ['Chân dung và tia nắng', ''], ['Bảng ghim trong tiệm', '3']] },
  { key: 'review', vi: 'Khách nói gì', sheets: [['Dấu ngoặc khắc gỗ', ''], ['Thư tay của khách', 't'], ['Bong bóng giấy cắt', '']] },
  { key: 'quytrinh', vi: 'Quy trình làm', sheets: [['Ba bước nối nét bút', '3'], ['Dụng cụ bày trên bàn', 't'], ['Cận cảnh đôi tay', 't2']] },
  { key: 'hoidap', vi: 'Hỏi đáp và tương tác', sheets: [['Dấu hỏi cắt to hết trang', ''], ['Chọn bên nào', '2'], ['Mẩu giấy hỏi dán tường', 't']] },
  { key: 'uudai', vi: 'Ưu đãi', sheets: [['Phiếu cắt tay', 't'], ['Nhãn dán hết cỡ', 't'], ['Bảng bìa cứng treo dây', 't']] },
  { key: 'datlich', vi: 'Mời đặt lịch', sheets: [['Ô lịch khoanh tròn', 't'], ['Thẻ hẹn viết tay', ''], ['Mũi tên kéo tới lời mời', '']] },
];
const V = ['a', 'b', 'c'];

/** the day a post is for → its sheets. Father's Day has none of its own yet: it keeps the trade's looks and the seal. */
const BY_DAY: Partial<Record<Occasion, string>> = {
  christmas: 'noel', newyear: 'nammoi', tet: 'tet', valentine: 'valentine', women: 'phunu', vnwomen: 'phunu', mothers: 'phunu', teachers: 'phunu',
  easter: 'phucsinh', halloween: 'halloween', thanksgiving: 'taon', midautumn: 'trungthu', blackfriday: 'blackfriday',
};
const BY_SLOT: Record<SlotKey, string> = {
  brand: 'gioithieu', space: 'gioithieu', hero: 'dichvu', new: 'dichvu', tips: 'kienthuc', home: 'kienthuc', result: 'ketqua', team: 'doingu', review: 'review',
  process: 'quytrinh', faq: 'hoidap', problem: 'hoidap', engage: 'hoidap', offer: 'uudai', book: 'datlich',
};
/** What a post is for: its day first, else its subject; null when the plan says neither. Pure. */
export function purposeOf(occasion: Occasion | null | undefined, slot: SlotKey | null | undefined): string | null {
  if (occasion) return BY_DAY[occasion] ?? null;
  return slot ? BY_SLOT[slot] ?? null : null;
}

/** Every topic sheet of a trade (an unknown trade wears the general service set), sixty in all. Pure. */
export function topicRefs(tradeKey: string | null | undefined): TopicRef[] {
  const slug = TRADE_SLUG[String(tradeKey ?? '').toUpperCase()] ?? 'serv';
  return PURPOSES.flatMap((p) => p.sheets.map(([name, flags], i) => ({ key: `${p.key}-${slug}-${V[i]}`, name, min: Number(/\d/.exec(flags)?.[0] ?? 1) })));
}
export const TOPIC_TRADES = Object.keys(TRADE_SLUG);
const marked = (f: string) => PURPOSES.flatMap((p) => p.sheets.flatMap(([, flags], i) => (flags.includes(f) ? Object.values(TRADE_SLUG).map((s) => `${p.key}-${s}-${V[i]}`) : [])));
export const TOPIC_AIRY = marked('a'); export const TOPIC_TALL = marked('t');

/**
 * The sheets offered to this post, best turn first: the ones of its purpose that stand up in a post of this many
 * pictures. Each shop starts at its own one of the three and moves on with every turn, and what it wore lately (or was
 * offered the time before) is left out — so two salons of one trade do not open Christmas on the same sheet, nor one salon twice on the same. Pure.
 */
export function topicLooks(tradeKey: string | null | undefined, purpose: string | null, o: { suits: (key: string) => boolean; photos: number; turn?: number; shop?: { id: string; looks?: readonly string[] } | null }): TopicRef[] {
  if (!purpose) return [];
  const ok = topicRefs(tradeKey).filter((r) => r.key.startsWith(`${purpose}-`) && o.photos >= r.min && o.suits(r.key));
  if (!ok.length) return [];
  const at = ((o.shop?.id ? shopSeed(o.shop.id, `topic|${purpose}`) : 0) + Math.max(0, Math.floor(o.turn ?? 0))) % ok.length;
  return [...ok.slice(at), ...ok.slice(0, at)].filter((r) => !(o.shop?.looks ?? []).includes(r.key));
}

/** rt743: a post the plan gives no day and no subject. It is still made by hand: in the sheets that suit any picture of the shop. */
export const ANY = 'any';
/** Sheets that say nothing of their own — no calendar, coupon, question mark, quote or season — so any post can wear them. */
const PLAIN = ['dichvu-a', 'dichvu-b', 'dichvu-c', 'ketqua-a', 'ketqua-b', 'ketqua-c', 'gioithieu-a', 'gioithieu-b', 'gioithieu-c', 'kienthuc-c', 'quytrinh-a', 'quytrinh-c', 'doingu-a', 'doingu-c'];
const HAND = new Set(Object.values(TRADE_SLUG).flatMap((t) => PURPOSES.flatMap((p) => V.map((v) => `${p.key}-${t}-${v}`))));
/** Is this look one of the hand-made sheets? Pure. */
export const isHand = (key: unknown): boolean => typeof key === 'string' && HAND.has(key);

/**
 * rt743 — THREE HAND-MADE SHEETS FOR ONE POST: two made for its day or subject, then plain ones in the shop's own order,
 * none it wore lately, and never two of the three from one drawing. Pure.
 */
export function handLooks(tradeKey: string | null | undefined, purpose: string | null, o: Parameters<typeof topicLooks>[2]): TopicRef[] {
  const made = topicLooks(tradeKey, purpose === ANY ? null : purpose, o).slice(0, 2);
  const slug = TRADE_SLUG[String(tradeKey ?? '').toUpperCase()] ?? 'serv'; const all = new Map(topicRefs(tradeKey).map((r) => [r.key, r]));
  const plain = PLAIN.filter((k) => !k.startsWith(`${purpose}-`)).map((k) => all.get(k.replace('-', `-${slug}-`))).filter((r): r is TopicRef => !!r && o.photos >= r.min && o.suits(r.key));
  if (!plain.length) return made;
  const seed = o.shop?.id ? shopSeed(o.shop.id, 'plain') : 0; const at = (seed + Math.max(0, Math.floor(o.turn ?? 0)) * 3) % plain.length;
  // the walk is taken five apart, so the three are of different drawings; what was worn comes back only when nothing else is left
  const step = [5, 3, 1].find((n) => plain.length % n !== 0 || n === 1) as number; const walk = plain.map((_, i) => plain[(at + i * step) % plain.length]);
  const worn = new Set(o.shop?.looks ?? []); const left = [...walk.filter((r) => !worn.has(r.key)), ...walk.filter((r) => worn.has(r.key))];
  return [...made, ...left].slice(0, 3);
}
