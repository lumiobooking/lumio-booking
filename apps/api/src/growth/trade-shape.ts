/**
 * rt535 — THE LAST PASS OVER THE REPORT, IN THE BUSINESS'S OWN TRADE.
 *
 * "Vườn Tùng Nhật Bản AKITA" is a bonsai garden. Its report spoke of "đặt
 * lịch", "lịch hẹn", "thợ", "tiệm làm đẹp" — a beauty salon's words for a
 * business that sells trees and is reached by a call, a Zalo message or a
 * visit. Two things happen here, after everything else is built:
 *
 *  - a business not measured by bookings (rt528 walk-in) loses the rows that
 *    only mean something with a booking page: "Dịch vụ trên trang đặt lịch",
 *    "Nguồn của lịch hẹn", the booking and deposit systems;
 *  - a garden or a shop (fam garden / shop) has every sentence said its way
 *    (trade-voice.placeWords): no booking words, its own place and people.
 *
 * Keys, links, ids and numbers are never touched — only text a person reads.
 */
import { NO_BOOKING_FAMS, type Fam } from './content-plan';
/** rt537: cafés and bakeries get their words too (the food route was written for a restaurant). */
const WORD_FAMS: Fam[] = [...NO_BOOKING_FAMS, 'cafe', 'bakery'];
import { BODY_FAMS, placeWords, tradeWordPairs } from './trade-voice';

const BOOKING_ONLY_CHECKS = new Set(['services', 'source']);
const BOOKING_ONLY_SYSTEMS = new Set(['booking', 'deposit']);
/** fields that are machine values, never prose */
const SKIP_KEYS = new Set(['key', 'id', 'href', 'url', 'img', 'image', 'logo', 'src', 'link', 'slug', 'state', 'status', 'tone', 'mode', 'choice', 'kind', 'slot', 'date', 'day', 'month', 'start', 'at', 'tz', 'color', 'platform', 'see', 'work', 'icon']);

function words(fam: Fam, v: unknown, depth = 0, say: (t: string) => string = (t) => placeWords(fam, t)): unknown {
  if (depth > 12) return v;
  if (typeof v === 'string') return /\s/.test(v) && !/^https?:\/\//.test(v) ? say(v) : v;
  if (Array.isArray(v)) return v.map((x) => words(fam, x, depth + 1, say));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SKIP_KEYS.has(k) && typeof x === 'string' ? x : words(fam, x, depth + 1, say);
    return out;
  }
  return v;
}

/**
 * rt554 — A CAFÉ THAT IS WALKED INTO (Tiệm Trà Vườn Nắng). Its report still said
 * "lịch hẹn", "đặt lịch", "dịch vụ", "Order Ahead", "trang đặt", "khung giờ còn
 * trống": words for a salon with a booking page. A food business measured by
 * contacts gets them said its way; one in Vietnam is searched "… gần đây".
 */
const WALKIN_FOOD: [RegExp, string][] = [
  [/Khách ghé quán hoặc order trước mang đi được ngay/g, 'Khách thấy ngay giá, giờ mở cửa và đường tới quán'],
  [/Người đã muốn đến mà không biết giá, không thấy nút đặt thì bỏ đi\. Tuần này mọi bài đều dẫn thẳng về trang đặt\.?/g, 'Người đã muốn đến mà không biết giá, không thấy đường tới quán thì bỏ đi. Tuần này mọi bài đều có giá từ menu và nút chỉ đường.'],
  [/Bài Google: order trước, mang đi 24\/7/g, 'Bài Google: menu có giá, giờ mở cửa, chỉ đường'],
  [/màn hình order trước, mang đi trên điện thoại/g, 'bản đồ chỉ đường tới quán trên điện thoại'],
  [/Lượt bấm vào link ghé quán hoặc order trước mang đi/g, 'Lượt bấm chỉ đường, gọi, nhắn tin'],
  [/link order mang đi hoặc đặt món/g, 'nút chỉ đường tới quán'],
  [/Có order trước, giao hàng không\??/g, 'Quán mở mấy giờ, để xe ở đâu?'],
  [/Nút "?Order Ahead"? trỏ về trang đặt của quán/g, 'Nút chỉ đường và nút gọi của quán'],
  [/nút Order Ahead/g, 'nút chỉ đường'],
  [/Lượt bấm Order Ahead/g, 'Lượt bấm chỉ đường'],
  [/Order Ahead/g, 'Chỉ đường'],
  [/order trước,? mang đi/g, 'ghé quán'],
  [/trang đặt của (quán|tiệm)/g, 'Google Maps của quán'],
  [/Khung giờ còn trống thật trong tuần, lấy từ lịch của (quán|tiệm)/g, 'Khung giờ quán còn vắng trong tuần'],
  [/Khung giờ còn trống/g, 'Giờ quán còn vắng'],
  [/khung giờ còn trống/g, 'giờ quán còn vắng'],
  [/Mời đặt lịch/g, 'Mời ghé quán'],
  [/đặt lịch hoặc/g, 'ghé quán hoặc'],
  [/Đặt lịch/g, 'Ghé quán'],
  [/đặt lịch/g, 'ghé quán'],
  [/Lịch hẹn/g, 'Khách ghé quán'],
  [/lịch hẹn/g, 'khách ghé quán'],
  [/Dịch vụ/g, 'Món'],
  [/dịch vụ/g, 'món'],
];
export function walkinFoodWords(text: string, vn: boolean): string {
  let t = text;
  for (const [re, to] of WALKIN_FOOD) t = t.replace(re, to);
  if (vn) t = t.replace(/\bnear me\b/g, 'gần đây');
  return t;
}
const FOOD_WORD_FAMS: Fam[] = ['cafe', 'bakery', 'food'];

export function shapeForTrade<T extends Record<string, unknown>>(shape: { fam: Fam; walk: boolean; vn?: boolean; keep?: string[] }, view: T): T {
  let v: Record<string, unknown> = view;
  // rt554: the business's own name is never re-worded ("Tiệm Trà Vườn Nắng" stayed "Quán Trà …")
  const keep = (shape.keep ?? []).map((k) => k.trim()).filter((k) => k.length > 2).sort((a, b) => b.length - a.length);
  const guard = (f: (t: string) => string) => (t: string) => {
    if (!keep.length) return f(t);
    let x = t;
    keep.forEach((k, i) => { x = x.split(k).join(`\u0000${i}\u0000`); });
    x = f(x);
    keep.forEach((k, i) => { x = x.split(`\u0000${i}\u0000`).join(k); });
    return x;
  };
  if (shape.walk) {
    v = { ...v };
    if (Array.isArray(v.checks)) v.checks = (v.checks as { key?: string }[]).filter((c) => !BOOKING_ONLY_CHECKS.has(String(c?.key)));
    if (Array.isArray(v.systems)) v.systems = (v.systems as { key?: string }[]).filter((c) => !BOOKING_ONLY_SYSTEMS.has(String(c?.key)));
  }
  // the prose passes first; the web label pairs are added after them, so their patterns stay as written
  if (WORD_FAMS.includes(shape.fam) || BODY_FAMS.includes(shape.fam)) v = words(shape.fam, v, 0, guard((t) => placeWords(shape.fam, t))) as Record<string, unknown>;
  if (shape.walk && FOOD_WORD_FAMS.includes(shape.fam)) v = words(shape.fam, v, 0, guard((t) => walkinFoodWords(t, !!shape.vn))) as Record<string, unknown>;
  else if (shape.vn) v = words(shape.fam, v, 0, guard((t) => t.replace(/\bnear me\b/g, 'gần đây').replace(/Nút "Book"/g, 'Nút "Đặt lịch"'))) as Record<string, unknown>;
  let pairs: [string, string, string][] = WORD_FAMS.includes(shape.fam) ? tradeWordPairs(shape.fam) : [];
  // rt556: the web labels of a walk-in food business lose their booking words too
  if (shape.walk && FOOD_WORD_FAMS.includes(shape.fam)) pairs = [...pairs, ['có tìm thấy, có đặt', 'g', 'có tìm thấy, có ghé'], ...WALKIN_FOOD.map(([re, to]) => [re.source, re.flags, to] as [string, string, string])];
  if (pairs.length) v = { ...v, tradeWords: pairs };
  // the name is kept on the page as well
  if (keep.length && pairs.length) v = { ...v, tradeKeep: keep };
  return v as T;
}
