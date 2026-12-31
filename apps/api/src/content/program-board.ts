/**
 * rt722 — "CHƯƠNG TRÌNH KÉO KHÁCH CHO TIỆM NAIL" (the one-page program the CEO approved 28/12/2026).
 *
 * One program: people near the shop choose it · they come a first
 * time · they come back · a small gift in the quiet weeks and on the holidays.
 * It takes the place of the old nail set. Every line runs on something the
 * software already does, so the team switches it on from the program's own page.
 *
 * Rules kept here:
 *  - easy to start, nothing for the shop to prepare; what it costs is worked out
 *    from this shop's own price and pay split, and a line that loses money stays off;
 *  - rt732: one board for every beauty trade; what differs is in trade-lines.ts. Food,
 *    clinics and services have theirs in program-house.ts;
 *  - no result promised, no gift for a review;
 *  - a switch never overwrites an offer the shop already runs, and never wakes an
 *    old one that was switched off.
 *
 * Pure: no database, no clock.
 */
import type { Play, PlayNums } from './program-plays';
import { cleanPerks, NEARBY_PERKS_KEY } from '../settings/nearby-perks';
import { inPromoWindow, type PromoWindow } from '../settings/promo-window';
import { visitRulesOf } from '../settings/settings.constants';
import { cleanOffers, GAIN_DAYS, GAIN_TIMES, minSpend, NEW_OFFERS_KEY, safeCut } from '../settings/new-client-offers';
import { daysWords } from './program-facts';
import { cleanHouse, HOUSE_KEY, HOUSE_KEYS } from '../settings/house-offers';
import { lunarNewYear } from './region-events';
import { isBeauty, keyFor, kitOf, KITS, splitKey, type BeautyKey, type Two } from '../settings/trade-kit';
import { inTrade, TRADE_LINES, type SeasonGift } from './trade-lines';

/** 3 = what brings them back, done by the system (rt726) · 5 = the client's own account (rt725) */
export type BoardPart = 1 | 2 | 3 | 4 | 5;
/** ready = always there · switch = one press here · open = done on its own screen · event = made as a dated promotion */
export type BoardHow = 'ready' | 'switch' | 'open' | 'event';
export interface BoardMeta {
  part: BoardPart; how: BoardHow; href: string | null;
  /** the owner's words in English, for a link read in English */
  en: { title: string; sub: string; worst: string; rules: string };
  /** a dated line: its days this time round */
  span: { from: string; to: string } | null;
  /** rt729: the amount this shop's price can carry, and the smallest bill it goes with */
  give?: { cents: number; min: number };
  /** why this shop would lose money on it: the line is not shown and cannot be started */
  thin?: string;
  /** rt732: a line of another trade this salon also does */
  trade?: BeautyKey;
  /** rt732: who it is for, and what stops them today */
  who?: Two;
  /** rt737: a gift card season: what is added on top, in percent */
  card?: number;
  /** rt732: what clients read under the headline, for an offer the staff honour by hand (program-house.ts) */
  house?: boolean;
}
/** What the levels start at; the team lowers them for a shop with a thin margin. `back` is in minor units. */
export interface BoardLevels { quiet: number; two: number; visit: number; tenth: number; back: number; card: number; /** rt723: the weekdays the online discount is for (JS weekday) */ days: number[]; /** days without a visit before the invitation */ away: number; /** days after a visit before "time for a refill" */ refill: number; /** rt728: a new neighbour's welcome, in minor units */ hood: number; /** rt727: days a broken nail is fixed free; what booking ahead earns, in minor units */ fix: number; pre: number; /** rt729: supplies for one set, and what each new-client offer gives at most, in minor units; free tries a day; days to put a set right */ sup: number; gain: number; trio: number; soon: number; duo: number; tries: number; redo: number; /** a person saved these; until then they follow the shop's own numbers */ own: boolean }
export const startLevels = (vn: boolean, trade: unknown = 'NAIL'): BoardLevels => { const t = TRADE_LINES[isBeauty(trade) ? trade : 'NAIL']; const of = (x: [number, number]) => x[vn ? 1 : 0];
  return { quiet: 10, two: 10, visit: 15, tenth: 25, back: vn ? 50_000 : 1000, card: 15, days: [1, 2, 3], away: t.away, refill: t.refill, fix: t.fix, pre: vn ? 20_000 : 500, hood: vn ? 20_000 : 500, sup: of(t.sup), gain: vn ? 50_000 : 1000, trio: of(t.trio ?? [1000, 50_000]), soon: vn ? 50_000 : 1000, duo: of(t.duo), tries: t.try.perDay, redo: t.redo, own: false }; };
export function cleanLevels(raw: unknown, vn: boolean, trade: unknown = 'NAIL'): BoardLevels {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>; const s = startLevels(vn, trade);
  const n = (v: unknown, lo: number, hi: number, or: number) => { const x = Math.round(Number(v)); return v !== null && v !== undefined && v !== '' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or; };
  return { quiet: n(o.quiet, 1, 40, s.quiet), two: n(o.two, 1, 40, s.two), visit: n(o.visit, 1, 40, s.visit), tenth: n(o.tenth, 1, 50, s.tenth), back: n(o.back, 1, vn ? 1_000_000 : 10_000, s.back), card: n(o.card, 1, 50, s.card),
    days: (() => { const d = Array.isArray(o.days) ? [...new Set(o.days.map(Number))].filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : []; return d.length && d.length < 7 ? d.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : s.days; })(),
    away: n(o.away, 30, 120, s.away), refill: n(o.refill, 7, 60, s.refill), fix: n(o.fix, 3, 30, s.fix), pre: n(o.pre, 1, vn ? 200_000 : 5000, s.pre), hood: n(o.hood, 1, vn ? 200_000 : 5000, s.hood),
    sup: n(o.sup, 0, vn ? 500_000 : 5000, s.sup), ...Object.fromEntries((['gain', 'trio', 'soon', 'duo'] as const).map((x) => [x, n(o[x], vn ? 10_000 : 500, vn ? 500_000 : 5000, s[x])])) as Pick<BoardLevels, 'gain' | 'trio' | 'soon' | 'duo'>, tries: n(o.tries, 1, 10, s.tries), redo: n(o.redo, 1, 14, s.redo), own: o.own === true };
}

export const EVENT_KEYS = ['evTet', 'evChrome', 'evHeart', 'evMom', 'evToes', 'evGlow', 'evWomen', 'evVnWomen', 'evXmas'] as const;
/** The same five lines for each other trade a salon does: "offhair". */
export const MORE_BASE = ['off', 'art', 'duo', 'try1', 'redo'] as const;
export const MORE_KEYS: string[] = Object.keys(TRADE_LINES).flatMap((t) => MORE_BASE.map((b) => keyFor(b, t)));
/** Clinics and services remind after this many days without a visit; no offer goes with it. */
export const RECALL_DAYS = 180;
export const BOARD_KEYS = ['ans', 'price', 'quiet', 'rev', 'off', 'photo', 'two', 'invite', 'gc', 'visits', 'same', 'pts', 'birth', 'back', ...EVENT_KEYS, 'hood', 'dbl', 'hqr', 'thanks', 'fix', 'pre', 'wait', 'asked', 'remind', 'refill', 'long', 'look', 'hold', 'app', 'gain', 'trio', 'soon', 'art', 'duo', 'try1', 'redo', 'recall', ...HOUSE_KEYS, ...MORE_KEYS] as readonly string[];
/** Lines a person has to start; the rest are there already, or come with their season. */
const HANDS = new Set<string>(['ans', 'quiet', 'rev', 'off', 'photo', 'two', 'invite', 'gc', 'visits', 'pts', 'birth', 'back', 'hood', 'dbl', 'hqr', 'thanks', 'fix', 'pre', 'wait', 'asked', 'remind', 'refill', 'long', 'app', 'gain', 'trio', 'soon', 'art', 'duo', 'try1', 'redo', 'recall', ...HOUSE_KEYS, ...MORE_KEYS]);
export const needsHand = (key: string): boolean => HANDS.has(key);
/** Said yes to, and nobody has started them yet. */
export const boardWaiting = (picks: string[], run: Record<string, unknown> | null | undefined): string[] => picks.filter((k) => HANDS.has(k) && !run?.[k]);

// ------------------------------------------------------------------ the year

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** The second Sunday of May: the US, Canada, Australia and Vietnam keep the same day. */
export function mothersDay(year: number): string { const first = new Date(Date.UTC(year, 4, 1)).getUTCDay(); return ymd(year, 5, 1 + ((7 - first) % 7) + 7); }
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
type Span = (year: number) => { from: string; to: string };
const fixed = (m: number, a: number, b: number): Span => (y) => ({ from: ymd(y, m, a), to: ymd(y, m, b) });
const TET: Span = (y) => { const t = lunarNewYear(y); const d = t === null ? ymd(y, 1, 31) : new Date(t).toISOString().slice(0, 10); return { from: plus(d, -21), to: plus(d, -1) }; };
const MOM: Span = (y) => { const d = mothersDay(y); return { from: plus(d, -13), to: plus(d, -1) }; };
/** This year's days while they last, then next year's. */
export function nextSpan(span: Span, today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4)) || 2027; const now = span(y);
  return now.to >= today ? now : span(y + 1);
}

// ------------------------------------------------------------------ the lines

interface Kit {
  trade: BeautyKey;
  /** rt732: the other trades this salon does, each at its own price */
  more: { trade: BeautyKey; P: number; min: number }[];
  vn: boolean; usd: boolean; P: number; pay: number; /** minutes of the main service */ min: number; tidy: (n: number) => number; levels: BoardLevels; today: string;
  /** Australia: sandals come out in December */
  south: boolean;
  m: (minor: number) => string; ab: (minor: number) => string; trial: (minutes: number) => string;
  left: (take: number, cost: number) => string; lossOf: (take: number, cost: number, what: string, fix?: string) => string | null;
}

export function buildBoard(k: Kit): Play[] {
  const { vn, P, pay, levels: v, m } = k; const L = (en: string, vi: string) => (vn ? vi : en);
  const cost = P * pay; const off = (pct: number) => P * (1 - pct / 100);
  const lower = 'Vui lòng hạ mức ưu đãi hoặc ẩn dòng này.';
  /** "takes $63, pays the technician $42, keeps $21" in the owner's English */
  const keeps = (take: number) => `the salon takes ${m(take)}, pays the technician ${m(cost)} and keeps ${m(Math.max(0, take - cost))}, before supplies`;
  const when = daysWords(v.days); const mid = daysWords(v.days, false).vi;
  const out: Play[] = []; const T = TRADE_LINES[k.trade]; const dn = (x: string, d: number) => x.replace(/\{d\}/g, String(d)).replace('{n}', d === 3 ? 'ba' : String(d));
  const add = (key: string, part: BoardPart, how: BoardHow, href: string | null, p: { title: string; sub: string; head: string; worst: string; rules: string; en: BoardMeta['en']; why?: string; say?: string; loss?: string | null; span?: BoardMeta['span']; give?: BoardMeta['give']; thin?: string | null; who?: Two; trade?: BeautyKey; card?: number }) =>
    out.push({ key, type: part === 3 || part === 5 ? 2 : 1, kind: 'item', big: '', cta: '', why: p.why ?? p.sub, say: p.say ?? '', tasks: [], loss: p.loss ?? null, title: p.title, head: p.head, sub: p.sub, worst: p.worst, rules: p.rules, board: { part, how, href, en: p.en, span: p.span ?? null, ...(p.give ? { give: p.give } : {}), ...(p.thin ? { thin: p.thin } : {}), ...(p.who ? { who: p.who } : {}), ...(p.trade ? { trade: p.trade } : {}), ...(p.card ? { card: p.card } : {}) } });

  // 1 — "khách khu vực" (rt728): who lives or works around the shop joins once, and comes first from then on
  const zip = k.usd ? 'mã ZIP' : 'mã bưu chính';
  add('hood', 1, 'switch', '/salon/content', { title: `Đăng ký thành viên khu vực, tặng ${m(v.hood)}`, sub: vn ? 'Khách chọn một ô khi đặt lịch, hệ thống tự nhớ' : `Khách nhập ${zip} một lần, hệ thống tự nhớ`, head: L(`Live or work nearby? Join as a neighbor, get ${m(v.hood)}`, `Bạn ở gần tiệm? Đăng ký thành viên khu vực, nhận ${m(v.hood)}`),
    worst: `${m(v.hood)} bằng điểm, mỗi khách một lần, sau khi khách làm xong lần đầu kể từ lúc đăng ký.`, rules: `Dành cho khách sống hoặc làm việc quanh tiệm. ${vn ? 'Khách tự khai' : `Khách tự nhập ${zip}, hệ thống so với các mã quanh tiệm`}. Tiệm có thể thêm hoặc bỏ trong hồ sơ khách. Cần bật tích điểm trước.`, say: 'Người ở quanh tiệm là khách dễ thành khách quen nhất. Mình cho họ một hạng riêng để họ thấy được ưu tiên.',
    en: { title: `Neighbors join free and get ${m(v.hood)}`, sub: vn ? 'One tick when they book' : 'They enter their postal code once', worst: `${m(v.hood)} in points, once per client, after the first visit since joining.`, rules: 'For people who live or work around the salon. They say so themselves; you can add or remove anyone in the client profile. Points have to be on first.' } });
  add('dbl', 1, 'switch', '/salon/content', { title: 'Thành viên khu vực được điểm gấp đôi', sub: vn ? 'Tự nhân hai mỗi lần tính tiền' : 'Mỗi $1 được 2 điểm, 100 điểm là $5', head: L('Neighbors earn double points', 'Thành viên khu vực được điểm gấp đôi'),
    worst: vn ? 'Thêm một phần điểm bằng mức tiệm đang tích.' : 'Với mức 100 điểm là $5, tương đương bớt thêm 5% cho lần sau.', rules: 'Áp dụng cho khách đã đăng ký thành viên khu vực, mọi ngày trong tuần.', say: 'Làm ở tiệm mình họ được gấp đôi, sang tiệm khác thì bắt đầu lại từ đầu.',
    en: { title: 'Neighbors earn double points', sub: vn ? 'Doubled on every bill' : '2 points for every $1', worst: vn ? 'As many points again as you give today.' : 'With 100 points worth $5, about 5% more off a later visit.', rules: 'For clients who joined as neighbors, every day of the week.' } });
  if (T.fixLine) { const f = T.fixLine; add('fix', 1, 'switch', '/salon/content', { title: f.title, sub: dn(f.sub, v.fix).replace('ba ngày', '3 ngày'), head: L(dn(f.head.en, v.fix), dn(f.head.vi, v.fix)),
    worst: `Khoảng 10 phút công thợ, tương đương ${k.trial(10)}, ${f.worst}.`, rules: f.rules, say: f.say,
    en: { title: f.en.title, sub: dn(f.en.sub, v.fix), worst: `About 10 minutes of the technician’s time, ${k.trial(10)}, ${f.en.worst}.`, rules: f.en.rules } }); }
  add('wait', 1, 'switch', '/salon/waitlist', { title: 'Có giờ trống, thành viên khu vực được báo trước', sub: 'Khi có khách hủy lịch', head: L('Neighbors hear first when a time opens up', 'Có giờ trống, thành viên khu vực được báo trước'),
    worst: 'Không giảm giá. Tin nhắn tính vào gói của tiệm.', rules: 'Khách ghi tên vào danh sách chờ trên trang đặt lịch. Mỗi giờ hủy báo tối đa ba khách, thành viên khu vực trước, rồi đến khách chờ lâu nhất.', say: 'Tiệm đỡ trống ghế vì khách ở gần ghé kịp, còn khách thấy mình được ưu tiên.',
    en: { title: 'Neighbors hear first about a freed time', sub: 'When someone cancels', worst: 'No discount. Texts count toward your plan.', rules: 'Clients add their name to the waiting list on the booking page. Up to three hear about each freed time: neighbors first, then whoever has waited longest.' } });
  add('hqr', 1, 'open', '/salon/client-app', { title: 'Mã QR thành viên khu vực đặt trước tiệm', sub: 'Người đi ngang quét là đặt lịch và đăng ký', head: L('Neighbors, scan to join', 'Khách khu vực quét để đăng ký'),
    worst: 'Tiền in một tờ giấy.', rules: 'Hệ thống có sẵn mẫu để in. Tiệm có thể gửi thêm cho văn phòng, chung cư, cửa hàng bên cạnh.', say: 'In một tờ, dán ở cửa kính. Lịch đặt từ mã này được ghi nguồn riêng.',
    en: { title: 'A neighbor QR code for your window', sub: 'Passers-by scan to book and join', worst: 'Printing one sheet.', rules: 'A ready sheet to print. Share it with offices, apartments and shops next door too.' } });
  add('pre', 3, 'switch', '/salon/content', { title: `Đặt sẵn lần tới, được ${m(v.pre)}`, sub: 'Đặt trước khi về, hoặc trong hai ngày sau', head: L(`Book your next visit now, get ${m(v.pre)}`, `Đặt sẵn lần tới, được ${m(v.pre)}`),
    worst: `${m(v.pre)} bằng điểm, chỉ khi khách đã đến và làm xong lần đặt sẵn đó.`, rules: 'Hệ thống tự cộng điểm khi hoàn tất lần hẹn. Tiệm cần bật tích điểm trước.', say: 'Khách đã có lịch với mình rồi thì không còn lý do tìm tiệm khác.',
    en: { title: `Book the next visit early, get ${m(v.pre)}`, sub: 'Before leaving, or within two days', worst: `${m(v.pre)} in points, only once they have come for that visit.`, rules: 'Points are added when the visit is completed. Points have to be switched on first.' } });
  add('ans', 3, 'switch', '/salon/voice', { title: 'Gọi, nhắn lúc nào cũng có trả lời', sub: 'Hỏi giá, đặt lịch được cả buổi tối và ngày nghỉ', head: L('Call or text anytime. We answer', 'Gọi hoặc nhắn lúc nào cũng có trả lời'),
    worst: 'Không giảm giá. Tính theo gói dịch vụ tiệm đang dùng.', rules: 'Cần bật tổng đài tự động và kết nối Facebook hoặc Instagram của tiệm.', say: 'Khách gọi mà không ai nghe thì họ gọi tiệm khác. Mình trả lời thay lúc tiệm bận hoặc đã đóng cửa.',
    en: { title: 'Every call and message gets an answer', sub: 'Prices and bookings, evenings and days off included', worst: 'No discount. It is part of the plan you are on.', rules: 'Needs the phone assistant switched on and your Facebook or Instagram connected.' } });
  add('price', 5, 'ready', '/salon/services', { title: 'Giá rõ ngay trên trang đặt lịch', sub: 'Khách biết giá trước khi đến', head: L('See the price before you come', 'Biết giá trước khi đến'),
    worst: 'Không tốn chi phí.', rules: 'Tiệm giữ giá trong menu đúng với giá tại quầy.', say: 'Khách mới ngại nhất là không biết sẽ trả bao nhiêu. Giá hiện sẵn thì họ yên tâm đặt.',
    en: { title: 'Clear prices on the booking page', sub: 'Clients know the price before they come', worst: 'No cost.', rules: 'Keep the prices in your menu the same as at the desk.' } });
  add('quiet', 4, 'switch', '/salon/services', { title: `${when.vi}, đặt online giảm ${v.quiet}%`, sub: 'Ngày tiệm thoáng, khách ít phải chờ', head: L(`${when.en}, ${v.quiet}% off online`, `${when.vi}, đặt online giảm ${v.quiet}%`),
    worst: `Mỗi khách tiệm ${k.left(off(v.quiet), cost)}.`, loss: k.lossOf(off(v.quiet), cost, 'Ưu đãi ngày vắng đang lỗ', lower), rules: `Chỉ áp dụng khi đặt lịch online, cho ngày hẹn vào ${mid}.`, say: `${when.vi} thợ thường ngồi chờ. Giảm nhẹ đúng những ngày đó, các ngày khác vẫn giữ nguyên giá.`,
    en: { title: `${when.en}, ${v.quiet}% off online bookings`, sub: 'Quieter days, less waiting', worst: `Per client, ${keeps(off(v.quiet))}.`, rules: `Online bookings only, for appointments on ${when.en}.` } });
  add('rev', 3, 'switch', '/salon/reviews-replies', { title: 'Đánh giá mới, câu nào cũng được trả lời', sub: 'Hỏi cảm nhận khách sau mỗi lần làm', head: L('Tell us how it went', 'Kể cho tiệm nghe cảm nhận của bạn'),
    worst: 'Không tốn chi phí.', rules: 'Khách tự nguyện viết. Câu trả lời cho nhận xét chưa tốt chờ chủ tiệm duyệt.', say: 'Trước khi đến, khách hay đọc nhận xét mới nhất. Tiệm nào trả lời tử tế thì họ tin hơn.',
    en: { title: 'Fresh reviews, and every one answered', sub: 'We ask how it went after each visit', worst: 'No cost.', rules: 'Clients write only if they want to. Replies to poor reviews wait for your approval.' } });
  // 2 — a reason to come in today (rt729). One offer a visit; `sup` = supplies for a visit, so what is left is after pay AND supplies
  const each = vn ? 10_000 : 500; const thinWhy = 'Với giá và phần chia cho thợ của tiệm, ưu đãi này không còn lợi nhuận';
  const full = { vi: 'Tự tắt khi lịch trong ngày đã đông', en: 'It stops by itself when the day is nearly full' };
  /** The sums of one service: `P` its price, `S` its supplies, `mins` how long it takes. */
  const sums = (P0: number, S: number, mins0: number, with0: Two) => {
    const cost0 = P0 * pay; const time = (mins: number) => cost0 * Math.min(1, mins / mins0); const c = k.tidy(cost0);
    return {
      /** What this price can carry of the level the team set; a gift: its smallest bill, 0 = the price cannot carry it. */
      can: (want: number) => (P0 > 0 ? safeCut(want, P0, pay * 100, S, each, each) : want), bill: (give: number) => { const x = minSpend(give, pay * 100, S, each); return Number.isFinite(x) && (P0 <= 0 || x <= P0) ? x : 0; }, time,
      money: (give: number) => { const rest = P0 - give - c - S; return { vi: `Khách trả ${m(P0 - give)}, trả thợ ${m(c)}, vật tư ${m(S)}, tiệm còn ${m(Math.max(0, rest))}`, en: `The client pays ${m(P0 - give)}, the technician gets ${m(c)}, supplies are ${m(S)}, and the salon keeps ${m(Math.max(0, rest))}` }; },
      kept: (mins: number) => { const t = k.tidy(time(mins)); return { vi: `${mins} phút công thợ, ${m(t)}. Sau khi trả thợ và vật tư, tiệm còn ${m(Math.max(0, P0 - c - S - t))}`, en: `${mins} minutes of the technician’s time, ${m(t)}. After pay and supplies the salon keeps ${m(Math.max(0, P0 - c - S - t))}` }; },
      from: (min: number): Two => (min > 0 ? { vi: `Áp dụng cho hóa đơn từ ${m(min)}`, en: `For a bill of ${m(min)} or more` } : with0), cost: c, over: (mins: number) => P0 - cost0 - S - time(mins) > 0,
    };
  };
  const M = sums(P, v.sup, k.min, T.firstWith); const say = (x: string, f: Two, lang: 'vi' | 'en', d = 0) => dn(x.replace('{from}', f[lang]).replace('{full}', full[lang]), d);
  const cut = (key: 'gain' | 'trio' | 'soon', want: number, X: ReturnType<typeof sums>, S: number, p: (c: number, min: number) => Parameters<typeof add>[4]) => { const c = X.can(want); const use = c || want; const min = minSpend(use, pay * 100, S, each); add(key, 2, 'switch', '/salon/content', { ...p(use, Number.isFinite(min) ? min : 0), give: { cents: c, min: c ? min : 0 }, thin: c ? null : thinWhy }); };
  cut('gain', v.gain, M, v.sup, (c, min) => ({ title: `${T.first.vi} ${m(P)}, tặng lại ${m(c * GAIN_TIMES)}`, sub: `Trừ vào ba lần tới, mỗi lần ${m(c)}`, head: L(`First visit: get ${m(c * GAIN_TIMES)} for your next 3 visits`, `Lần đầu đến, nhận ${m(c * GAIN_TIMES)} cho ba lần tới`),
    worst: `Lần đầu thu đủ giá. Mỗi lần sau: ${M.money(c).vi.toLowerCase().replace(/^khách/, 'khách')}.`, rules: `Dành cho khách mới. ${M.from(min).vi}, dùng trong ${T.gainDays} ngày kể từ lần đầu. Hệ thống tự trừ, khách không cần giữ thẻ.`, say: T.gain.say, who: T.gain.who,
    en: { title: `${T.first.en} ${m(P)}, ${m(c * GAIN_TIMES)} back`, sub: `${m(c)} off each of the next three visits`, worst: `The first visit is at full price. On each visit after: ${M.money(c).en.replace(/^The/, 'the')}.`, rules: `For new clients. ${M.from(min).en}, within ${T.gainDays} days of the first visit. Taken off automatically, no card to keep.` } }));
  if (T.group) {
    const g = T.group; const own = g.share === 1; const Pg = own ? P : Math.round((P * g.share) / each) * each; const Sg = own ? v.sup : Math.round((v.sup * 0.1) / (each / 5)) * (each / 5); const X = own ? M : sums(Pg, Sg, k.min, T.firstWith); const eg = own ? { vi: 'Mỗi người', en: 'Per person' } : { vi: `Ví dụ mỗi người cắt ${m(Pg)}`, en: `For example a cut at ${m(Pg)} each` };
    cut('trio', v.trio, X, Sg, (c, min) => ({ title: `${g.title}, bớt ${m(c * 3)}`, sub: g.sub, head: L(`${g.head.en}, save ${m(c * 3)}`, `${g.head.vi}, bớt ${m(c * 3)}`),
      worst: `${eg.vi}: ${X.money(c).vi.replace(/^K/, 'k')}.`, rules: `Đặt chung một lịch, mỗi người bớt ${m(c)}. ${X.from(min).vi} mỗi người. Khách quen dẫn bạn đến cũng được. ${full.vi}.`, say: g.say, who: g.who,
      en: { title: `${g.en.title}, ${m(c * 3)} off`, sub: g.en.sub, worst: `${eg.en}: ${X.money(c).en.replace(/^T/, 't')}.`, rules: `Booked together, ${m(c)} off each. ${X.from(min).en} per person. A regular bringing friends counts too. ${full.en}.` } }));
  }
  cut('soon', v.soon, M, v.sup, (c, min) => ({ title: `Đến trong hai giờ, bớt ${m(c)}`, sub: 'Chỉ khi hôm nay còn ghế trống', head: L(`Come in within 2 hours, get ${m(c)} off`, `Đến trong hai giờ, bớt ${m(c)}`),
    worst: `${M.money(c).vi}.`, rules: `Dành cho khách mới đặt online và đến trong hai giờ cùng ngày. ${M.from(min).vi}. ${full.vi}.`, say: T.soon.say, who: T.soon.who,
    en: { title: `Come within two hours, ${m(c)} off`, sub: 'Only while there is an open chair today', worst: `${M.money(c).en}.`, rules: `For new clients who book online and come within two hours the same day. ${M.from(min).en}. ${full.en}.` } }));
  /** What belongs to one trade: two gifts, the pair, a try, putting it right. `other`: a trade beside the main one, with a key and a price of its own. */
  const ofTrade = (t: BeautyKey, P0: number, mins0: number, S: number, x: { duo: number; tries: number; redo: number }, other: boolean) => {
    const D = TRADE_LINES[t]; const K = KITS[t]; const X = sums(P0, S, mins0, D.firstWith); const key = (b: string) => (other ? keyFor(b, t) : b); const tag = other ? { trade: t } : {}; const cost0 = P0 * pay;
    const href = '/salon/content';
    for (const b of ['off', 'art'] as const) { const g = D[b]; const min = X.bill(X.time(g.mins)); const kept = X.kept(g.mins); const f = X.from(min);
      add(key(b), 2, 'switch', b === 'off' && !other ? '/salon/services' : href, { title: g.title, sub: g.sub, head: L(K[b].en, K[b].vi), worst: `${kept.vi}.`, rules: say(g.rules, f, 'vi'), say: g.say, who: g.who, ...tag, en: { title: g.en.title, sub: g.en.sub, worst: `${kept.en}.`, rules: say(g.en.rules, f, 'en') }, give: { cents: 0, min }, thin: P0 > 0 && !min ? thinWhy : null }); }
    { const d = D.pair; const side = Math.round((P0 * d.share) / each) * each; /* an example, and said to be one: the second price on file is a basic manicure, not a pedicure */ const both = P0 + side; const S2 = S + Math.round((S * 0.7) / (each / 5)) * (each / 5); const c = P0 > 0 ? safeCut(x.duo, both, pay * 100, S2, each, each) : x.duo; const use = c || x.duo; const min = minSpend(use, pay * 100, S2, each); const pays = k.tidy(both * pay); const rest = Math.max(0, both - use - pays - S2); const f = X.from(Number.isFinite(min) ? min : 0); const eg = (s: string) => s.replace('{a}', m(P0)).replace('{b}', m(side));
      add(key('duo'), 2, 'switch', href, { title: `${d.title}, bớt ${m(use)}`, sub: 'Làm trong cùng một lần đến', head: L(`${K.pair.en}, ${m(use)} off`, `${K.pair.vi}, bớt ${m(use)}`),
        worst: `${eg(d.example.vi)}: khách trả ${m(both - use)}, trả thợ ${m(pays)}, vật tư ${m(S2)}, tiệm còn ${m(rest)}.`, rules: `Dành cho khách mới. ${f.vi}, ${d.rule.vi}.`, say: d.say, who: d.who, ...tag,
        en: { title: `${d.en}, ${m(use)} off`, sub: 'In the same visit', worst: `${eg(d.example.en)}: the client pays ${m(both - use)}, technicians get ${m(pays)}, supplies are ${m(S2)}, and the salon keeps ${m(rest)}.`, rules: `For new clients. ${f.en}, ${d.rule.en}.` }, give: { cents: c, min: c ? min : 0 }, thin: c ? null : thinWhy }); }
    { const d = D.try; const n = x.tries; const c = X.cost; const one = k.tidy(X.time(K.try.about)); const rest = P0 - c - S - one * (n - 1); const say3 = n === 3 ? 'ba' : n === 2 ? 'hai' : String(n);
      add(key('try1'), 2, 'switch', '/salon/calendar', { title: d.title, sub: `${d.sub}, ${say3} khách mỗi ngày`, head: L(`${K.try.title.en} today`, `${K.try.title.vi} hôm nay`),
        worst: `Khách thử rồi về: khoảng ${m(one)} công thợ. ${rest > 0 ? `Ngày có đủ ${say3} khách thử, ${d.worst.vi} thì tiệm còn ${m(rest)}` : d.rest.vi}.`, rules: `Dành cho khách mới, mỗi người một lần, đặt online và đến trong ngày. Nhiều nhất ${say3} khách mỗi ngày. ${full.vi}.`, say: d.say, who: d.who, ...tag,
        en: { title: d.en.title, sub: `${d.en.sub} ${n} a day`, worst: `If they try and leave: about ${m(one)} of the technician’s time. ${rest > 0 ? `With ${n} tries in a day and ${d.worst.en}, the salon keeps ${m(rest)}` : d.rest.en}.`, rules: `For new clients, once each, booked online for the same day. At most ${n} a day. ${full.en}.` } }); }
    { const d = D.redoLine; const kept = X.kept(d.mins);
      add(key('redo'), 2, 'switch', href, { title: d.title, sub: dn(d.sub, x.redo), head: L(dn(d.head.en, x.redo), dn(d.head.vi, x.redo)), worst: `Chỉ khi khách cần: ${kept.vi}.`.replace('khách cần:', D === TRADE_LINES.NAIL ? 'khách cần sửa:' : 'khách cần:'), rules: dn(d.rules, x.redo), say: d.say, who: d.who, ...tag,
        en: { title: d.en.title, sub: dn(d.en.sub, x.redo), worst: `Only when a client asks: ${kept.en}.`, rules: dn(d.en.rules, x.redo) }, give: { cents: 0, min: X.bill(X.time(d.mins)) }, thin: P0 <= 0 || X.over(d.mins) || cost0 === 0 ? null : thinWhy }); }
  };
  ofTrade(k.trade, P, k.min, v.sup, v, false);
  for (const x of k.more) { const s0 = startLevels(vn, x.trade); ofTrade(x.trade, x.P, x.min, s0.sup, s0, true); }
  if (T.photo) add('photo', 5, 'switch', '/salon/settings', { title: T.photo.title, sub: T.photo.sub, head: L(T.photo.head.en, T.photo.head.vi),
    worst: 'Không giảm giá.', rules: T.photo.rules, say: T.photo.say,
    en: { title: T.photo.en.title, sub: T.photo.en.sub, worst: 'No discount.', rules: T.photo.en.rules } });
  add('invite', 3, 'switch', '/salon/marketing', { title: `Rủ bạn, mỗi người được ${m(v.back)}`, sub: 'Có thưởng sau khi bạn đến lần đầu', head: L(`Invite a friend. You both get ${m(v.back)}`, `Rủ bạn, mỗi người được ${m(v.back)}`),
    worst: `Chỉ phát sinh khi có khách mới đến. Mỗi khoản dùng cho lần sau, khi đó tiệm ${k.left(P - v.back, cost)}.`, loss: k.lossOf(P - v.back, cost, 'Thưởng rủ bạn đang lỗ', lower), rules: 'Cộng bằng điểm cho lần sau. Bạn được mời chưa từng đến tiệm và đặt qua link của người mời.', say: 'Chỉ khi có khách mới thật sự đến, tiệm mới thưởng. Không có khách mới thì không tốn gì.',
    en: { title: `Invite a friend, ${m(v.back)} each`, sub: 'Added after the friend’s first visit', worst: `Only when a new client comes. On the next visit, ${keeps(P - v.back)}.`, rules: 'Added as points for the next visit. The friend is new and books through the inviter’s link.' } });
  const C = vn ? 500_000 : 10_000; const worth = (pct: number) => (vn ? Math.round((C * (1 + pct / 100)) / 1000) * 1000 : C + Math.round((C * pct) / 100 / 100) * 100);
  const gcLoss = (pct: number, what: string) => k.lossOf(Math.round((P * C) / worth(pct)), cost, what, lower);
  add('gc', 4, 'switch', '/salon/gift-cards', { title: `Gift card: trả ${m(C)}, dùng ${m(worth(v.card))}`, sub: 'Người được tặng trở thành khách mới', head: L(`Pay ${m(C)}. Spend ${m(worth(v.card))}`, `Trả ${m(C)}, dùng ${m(worth(v.card))}`),
    worst: `Tiệm thu ${m(C)} trước và phục vụ ${m(worth(v.card))}.`, loss: gcLoss(v.card, 'Gift card đang lỗ'), rules: 'Bán online cần kết nối thanh toán. Tiền bán thẻ là khoản khách trả trước, tiệm nên để riêng cho đến khi khách dùng.', say: 'Người mua là khách quen, người nhận thường là khách mới. Một thẻ mang đến hai lượt khách.',
    en: { title: `Gift card: pay ${m(C)}, spend ${m(worth(v.card))}`, sub: 'The person who gets it is a new client', worst: `You take ${m(C)} now and serve ${m(worth(v.card))}.`, rules: 'Selling online needs payments connected. Card money is prepaid: keep it aside until it is used.' } });

  add('two', 4, 'switch', '/salon/services', { title: `Đi hai người, cả hai giảm ${v.two}%`, sub: 'Đặt chung một lịch hẹn', head: L(`Come together, both save ${v.two}%`, `Đi hai người, cả hai giảm ${v.two}%`),
    worst: `Mỗi người tiệm ${k.left(off(v.two), cost)}.`, loss: k.lossOf(off(v.two), cost, 'Ưu đãi đi nhóm đang lỗ', lower), rules: 'Từ hai người trở lên, đặt chung một lịch hẹn.', say: 'Một khách rủ thêm một người là có hai ghế được lấp, mà người đi cùng thường là khách mới.',
    en: { title: `Two people, both save ${v.two}%`, sub: 'Booked together', worst: `Per person, ${keeps(off(v.two))}.`, rules: 'Two or more people, in one booking.' } });

  // 3 — coming back
  add('visits', 3, 'switch', '/salon/services', { title: 'Thưởng ở lần 2, lần 5, lần 10', sub: `Lần lượt giảm ${v.visit}%, ${v.visit}% và ${v.tenth}%`, head: L(`Visits 2 and 5: ${v.visit}% off. Visit 10: ${v.tenth}% off`, `Lần 2 và lần 5 giảm ${v.visit}%, lần 10 giảm ${v.tenth}%`),
    worst: `Ở lần 10, tiệm ${k.left(off(v.tenth), cost)}.`, loss: k.lossOf(off(Math.max(v.visit, v.tenth)), cost, 'Thưởng ở lần 10 đang lỗ', lower), rules: 'Hệ thống tự đếm theo số điện thoại hoặc email trên lịch hẹn. Khách không cần giữ thẻ.', say: 'Lần thứ hai là lúc khách dễ bỏ mình nhất, nên mình thưởng ngay lần đó. Hệ thống tự đếm, khách không cần thẻ giấy.',
    en: { title: 'A reward on visits 2, 5 and 10', sub: `${v.visit}%, ${v.visit}% and ${v.tenth}% off`, worst: `On visit 10, ${keeps(off(v.tenth))}.`, rules: 'Counted by the phone or email on the booking. No card to keep.' } });
  add('same', 5, 'ready', '/salon/calendar', { title: 'Đúng thợ quen, đặt lại một chạm', sub: 'Đúng dịch vụ như lần trước', head: L('Your technician, your service, one tap', 'Đúng thợ quen, đặt lại một chạm'),
    worst: 'Không tốn chi phí.', rules: 'Thợ có làm trong ngày khách chọn.', say: 'Khách ở lại vì quen thợ. Mình để họ đặt lại đúng người đó chỉ với một chạm.',
    en: { title: 'Same technician, rebooked in one tap', sub: 'The same service as last time', worst: 'No cost.', rules: 'When the technician works on the day chosen.' } });
  add('pts', 3, 'switch', '/salon/settings', { title: vn ? 'Tích điểm bằng 5% mỗi lần làm' : 'Mỗi $1 được một điểm, 100 điểm là $5', sub: 'Khách xem điểm trên điện thoại', head: L('$1 is 1 point. 100 points are $5', 'Tích điểm 5% cho lần sau'),
    worst: 'Khoảng 5% cho khách quay lại, tính vào lần sau.', rules: vn ? 'Điểm dùng cho lần sau tại tiệm.' : 'Dùng từ 100 điểm, cho lần sau tại tiệm.', say: 'Khách thấy điểm của mình tăng thì tiếc nếu đổi tiệm.',
    en: { title: vn ? 'Points worth 5% on every visit' : '$1 is one point, 100 points are $5', sub: 'Clients see their points on their phone', worst: 'About 5% for returning clients, used next time.', rules: vn ? 'Points are used on a later visit here.' : 'Used from 100 points, on a later visit here.' } });
  add('birth', 3, 'switch', '/salon/marketing', { title: T.birth.title, sub: 'Quà dùng trong 30 ngày', head: L(T.birth.head.en, T.birth.head.vi),
    worst: `Khoảng ${T.birth.mins} phút công thợ, tương đương ${k.trial(T.birth.mins)}.`, rules: 'Hệ thống gửi email khi khách có ghi ngày sinh. Áp dụng khi khách đặt dịch vụ.', say: 'Ai cũng vui khi được nhớ ngày sinh nhật. Món quà nhỏ nhưng khách nhớ lâu.',
    en: { title: T.birth.en, sub: 'Good for 30 days', worst: `About ${T.birth.mins} minutes of the technician’s time, ${k.trial(T.birth.mins)}.`, rules: 'Sent by email when we have the birthday. With any service.' } });
  add('back', 3, 'switch', '/salon/marketing', { title: `Vắng ${v.away} ngày, ${m(v.back)} mời về`, sub: 'Dùng trong 21 ngày', head: L(`We miss you. ${m(v.back)} off`, `Tiệm nhớ bạn, tặng ${m(v.back)}`),
    worst: `Chỉ phát sinh khi khách quay lại. Khi đó tiệm ${k.left(P - v.back, cost)}.`, loss: k.lossOf(P - v.back, cost, 'Ưu đãi mời về đang lỗ', lower), rules: `Gửi một email cho khách đã ${v.away} ngày chưa quay lại và chưa có lịch hẹn.`, say: `Khách vắng ${v.away} ngày thường đang thử tiệm khác. Một lời mời đúng lúc dễ kéo họ về hơn tìm khách mới.`,
    en: { title: `Away ${v.away} days: ${m(v.back)} to come back`, sub: 'Good for 21 days', worst: `Only when they return. Then ${keeps(P - v.back)}.`, rules: `One email to clients who have not been in for ${v.away} days and have nothing booked.` } });

  // 3 — and what goes out by itself between visits (rt725, rt726). How the owner reads this card: ORDER.
  add('thanks', 3, 'switch', '/salon/marketing', { title: 'Sau mỗi lần làm, gửi thư cảm ơn', sub: 'Báo số điểm và ưu đãi cho lần tới', head: L('Thank you for coming in', 'Cảm ơn bạn đã ghé tiệm'),
    worst: 'Không giảm giá.', rules: 'Gửi email vào ngày hôm sau, cho khách có để lại email và chưa có lịch hẹn tiếp theo. Nhiều nhất một thư trong 14 ngày.', say: 'Khách mới hay quên là lần hai được giảm. Thư này nhắc đúng lúc họ còn nhớ tiệm.',
    en: { title: 'A thank-you after each visit', sub: 'With their points and what waits next time', worst: 'No discount.', rules: 'By email the next day, to clients who left an email and have nothing booked. At most one in 14 days.' } });
  add('remind', 3, 'switch', '/salon/notifications', { title: 'Nhắc trước giờ hẹn', sub: 'Trước một ngày và trước ba giờ', head: L('A reminder before your visit', 'Nhắc trước giờ hẹn'),
    worst: 'Không giảm giá. Tin nhắn tính vào gói của tiệm.', rules: 'Gửi cho lịch hẹn đã xác nhận, qua email hoặc tin nhắn theo cài đặt của tiệm.', say: 'Khách quên hẹn thì ghế trống. Hệ thống nhắc thay cho quầy.',
    en: { title: 'A reminder before each visit', sub: 'One day before, and three hours before', worst: 'No discount. Texts count toward your plan.', rules: 'For confirmed bookings, by email or text as you have it set.' } });
  add('asked', 3, 'switch', '/salon/marketing', { title: 'Hỏi mà chưa đặt, nhắc lại một lần', sub: 'Sau hai ngày, kèm link đặt lịch', head: L('Still thinking about it?', 'Bạn còn phân vân không?'),
    worst: 'Không giảm giá.', rules: 'Gửi email cho khách đã hỏi qua tin nhắn hoặc điện thoại và có để lại email. Mỗi lần hỏi chỉ nhắc một lần.', say: 'Nhiều khách hỏi giá rồi quên. Nhắc nhẹ sau hai ngày là đủ để họ quay lại đặt.',
    en: { title: 'Asked but did not book: one follow-up', sub: 'After two days, with a booking link', worst: 'No discount.', rules: 'By email, to people who asked by message or phone and left an email. Once for each time they ask.' } });
  add('refill', 3, 'switch', '/salon/settings', { title: T.due.title, sub: `Sau ${v.refill} ngày, đặt lại bằng một chạm`, head: L(T.due.head.en, T.due.head.vi),
    worst: 'Không giảm giá.', rules: 'Gửi một email mỗi kỳ cho khách chưa có lịch hẹn mới. Lần đầu bật, khách đã quá kỳ trong ba tháng gần đây cũng được nhắc một lần.', say: T.due.say,
    en: { title: T.due.en, sub: `After ${v.refill} days, rebooked in one tap`, worst: 'No discount.', rules: 'One email each cycle, to clients with nothing booked. The first time, clients already overdue in the last three months get one too.' } });
  add('long', 3, 'switch', '/salon/marketing', { title: `Vắng 120 ngày, mời thêm một lần`, sub: `Kèm ${m(v.back)}, dùng trong 21 ngày`, head: L(`Come back and see us. ${m(v.back)} off`, `Mời bạn quay lại, tặng ${m(v.back)}`),
    worst: `Chỉ phát sinh khi khách quay lại. Khi đó tiệm ${k.left(P - v.back, cost)}.`, loss: k.lossOf(P - v.back, cost, 'Ưu đãi mời khách vắng 120 ngày đang lỗ', lower), rules: 'Gửi một email cho khách đã 120 ngày chưa quay lại và chưa có lịch hẹn.', say: 'Đây là lời mời cuối. Sau đó hệ thống không gửi thêm để khách không thấy phiền.',
    en: { title: 'Away 120 days: one more invitation', sub: `With ${m(v.back)}, good for 21 days`, worst: `Only when they return. Then ${keeps(P - v.back)}.`, rules: 'One email to clients who have not been in for 120 days and have nothing booked.' } });

  // 5 — the client's own account: what they open between visits (rt725)
  add('look', 5, 'ready', '/salon/client-app', { title: 'Theo dõi số lần đến và ưu đãi sắp tới', sub: 'Khách biết còn mấy lần nữa được thưởng', head: L('See your next reward', 'Xem ưu đãi sắp tới của bạn'),
    worst: 'Không tốn chi phí.', rules: 'Khách đăng nhập bằng số điện thoại hoặc email đã đặt lịch, không cần mật khẩu.', say: 'Khách thấy chỉ còn một lần nữa là được thưởng thì có lý do quay lại tiệm mình.',
    en: { title: 'Visits so far, and the next reward', sub: 'Clients see how close they are', worst: 'No cost.', rules: 'They sign in with the phone or email they booked with. No password.' } });
  add('hold', 5, 'ready', '/salon/client-app', { title: 'Giữ điểm, gift card và mã giảm giá', sub: 'Số dư luôn đúng với quầy', head: L('Your points and gift cards in one place', 'Điểm và thẻ quà ở cùng một nơi'),
    worst: 'Không tốn chi phí.', rules: 'Phần nào tiệm chưa bật thì khách không thấy.', say: 'Khách còn điểm, còn tiền trong thẻ thì sẽ quay lại dùng.',
    en: { title: 'Points, gift cards and codes in one place', sub: 'Always the same balance as at the desk', worst: 'No cost.', rules: 'What you have not switched on is not shown.' } });
  add('app', 5, 'open', '/salon/client-app', { title: 'Lưu tiệm vào điện thoại bằng mã QR', sub: 'In mã đặt tại quầy, khách quét một lần', head: L('Save our salon on your phone', 'Lưu tiệm vào điện thoại'),
    worst: 'Chỉ tốn một tờ giấy in.', rules: 'Không cần tải ứng dụng. Khách bấm biểu tượng của tiệm là vào tài khoản và đặt lịch.', say: 'Biểu tượng của tiệm nằm sẵn trên điện thoại khách. Lần sau họ bấm vào là đặt, không cần tìm trên Google.',
    en: { title: 'Your salon on their phone, by QR code', sub: 'Print it for the desk; they scan once', worst: 'One printed page.', rules: 'No app store. They tap your icon to open their account and book.' } });

  // 4 — a gift with the season
  const ten = (what: string) => ({ vi: `Khoảng 10 phút công thợ, tương đương ${k.trial(10)} mỗi khách${what}.`, en: `About 10 minutes of the technician’s time, ${k.trial(10)} per client.` });
  const when0: Record<string, Span> = { evChrome: fixed(1, 4, 14), evHeart: fixed(2, 1, 13), evWomen: fixed(3, 1, 7), evMom: MOM, evTet: TET, evToes: k.south && !vn ? fixed(12, 1, 15) : fixed(6, 1, 15), evVnWomen: fixed(10, 7, 19), evGlow: fixed(10, 18, 31), evXmas: fixed(12, 1, 14) };
  const EV: (SeasonGift & { card?: number })[] = [...TRADE_LINES[k.trade].events[vn ? 'vn' : 'us'], { key: 'evMom', vi: ['', 'Ngày của Mẹ, mua tặng mẹ'], en: ['', 'Mother’s Day'], gift: ['', ''], card: 20 }, ...(vn && lunarNewYear(Number(nextSpan(TET, k.today).to.slice(0, 4))) !== null ? [/* rt737: Vietnam's biggest gift season, when a shop is full anyway: the everyday card at the everyday level, no deeper cut */ { key: 'evTet', vi: ['', 'Quà Tết cho gia đình, đối tác'] as [string, string], en: ['', 'Lunar New Year gifts'] as [string, string], gift: ['', ''] as [string, string], card: v.card }] : [])];
  for (const e of EV.map((x) => ({ ...x, at: nextSpan(when0[x.key], k.today) })).sort((a, b) => a.at.from.localeCompare(b.at.from))) {
    const card = e.card ? { vi: `Gift card: ${m(C)} dùng ${m(worth(e.card))}`, en: `Gift card: pay ${m(C)}, spend ${m(worth(e.card))}` } : null;
    const c = ten('');
    add(e.key, 4, 'event', '/salon/content', { title: card?.vi ?? e.vi[0], sub: e.vi[1], head: card ? L(`Pay ${m(C)}. Spend ${m(worth(e.card!))}`, `Trả ${m(C)}, dùng ${m(worth(e.card!))}`) : L(e.gift[0], e.gift[1]), span: e.at, ...(e.card ? { card: e.card } : {}),
      worst: card ? `Tiệm thu ${m(C)} trước và phục vụ ${m(worth(e.card!))}.` : c.vi, loss: card ? gcLoss(e.card!, 'Gift card dịp lễ đang lỗ') : null,
      rules: card ? 'Tiền bán thẻ là khoản khách trả trước, tiệm nên để riêng.' : e.rule?.vi ?? 'Tặng kèm khi khách làm dịch vụ, trong những ngày của sự kiện.',
      say: 'Hệ thống làm sẵn bài đăng. Anh/chị xem và đồng ý rồi mới chạy, hết ngày thì tự tắt.',
      en: { title: card?.en ?? e.en[0], sub: e.en[1], worst: card ? `You take ${m(C)} now and serve ${m(worth(e.card!))}.` : c.en, rules: card ? 'Card money is prepaid: keep it aside until it is used.' : e.rule?.en ?? 'With a service, on the days of the event.' } });
  }
  if (k.trade !== 'NAIL') for (const p of out) {
    // the shared lines were written for nails: said in this trade's words, on the owner's side only
    const t = (x: string) => inTrade(x, p.board!.trade ?? k.trade); for (const f of ['title', 'sub', 'worst', 'rules', 'say', 'why'] as const) p[f] = t(p[f]); if (p.loss) p.loss = t(p.loss);
    p.head = t(p.head); p.board!.en = Object.fromEntries(Object.entries(p.board!.en).map(([f, x]) => [f, t(x)])) as BoardMeta['en']; if (p.board!.thin) p.board!.thin = t(p.board!.thin);
  } else for (const p of out) if (p.board!.trade) { const t = (x: string) => inTrade(x, p.board!.trade!); for (const f of ['title', 'sub', 'worst', 'rules', 'say', 'why'] as const) p[f] = t(p[f]); p.board!.en = Object.fromEntries(Object.entries(p.board!.en).map(([f, x]) => [f, t(x)])) as BoardMeta['en']; }
  const at = (p: Play) => { const i = ORDER.indexOf(p.key); return i < 0 ? 99 + MORE_KEYS.indexOf(p.key) : i; };
  return ([1, 2, 3, 4, 5] as BoardPart[]).flatMap((n) => { const xs = out.filter((p) => p.board!.part === n); return n < 4 ? xs.sort((a, b) => at(a) - at(b)) : xs; });
}
/**
 * Cards 1 to 3 as the owner reads them. 1: join as a neighbour, then what being one
 * gives. 2: the eight reasons to come in today, as the CEO approved them (28/12).
 * 3: what they collect, what they hear after a visit, when they stay away.
 */
const ORDER = ['hood', 'dbl', 'fix', 'wait', 'hqr', 'gain', 'trio', 'soon', 'off', 'art', 'duo', 'try1', 'redo', 'pts', 'visits', 'invite', 'thanks', 'rev', 'pre', 'ans', 'asked', 'refill', 'back', 'long', 'birth', 'remind'];
/** A dated line as the promotion window takes it. The category it goes with is looked for in the shop's own menu. */
export function eventAsk(p: Play, today: string, trade: unknown = 'NAIL'): { body: { kind: 'gift' | 'card'; gift: string; percent: number; startDate: string; endDate: string }; goes: RegExp } | null {
  const s = p.board?.span; if (!s || s.to < today) return null;
  const card = p.board?.card ?? (p.key === 'evMom' ? 20 : undefined); const T = TRADE_LINES[isBeauty(trade) ? trade : 'NAIL']; const goes = [...T.events.us, ...T.events.vn].find((e) => e.key === p.key)?.goes;
  return { body: { kind: card ? 'card' : 'gift', gift: card ? '' : p.head, percent: card ?? 0, startDate: s.from < today ? today : s.from, endDate: s.to }, goes: goes ? new RegExp(goes, 'i') : isBeauty(trade) ? /full ?set|gel|acrylic|dip|bột|móng úp/i : /(?!)/ };
}
/** How long before its first day an event is made: time for the owner to look, not so early the posts are stale. */
export const EVENT_AHEAD = 14;

// ------------------------------------------------------------------ is it on, and switching it

/** on = as agreed · other = the shop runs its own version · off · null = cannot be read here */
export type BoardState = 'on' | 'other' | 'off' | null;
/* eslint-disable @typescript-eslint/no-explicit-any */
type V = any;
const REMOVAL_FALLBACK = 'Free removal of your old set';
/** What a birthday brings, in the clients' language. */
export const birthGift = (trade: unknown, vn: boolean): string => { const g = trade === 'RESTAURANT' || trade === 'FAST_FOOD' ? { vi: 'một món tráng miệng', en: 'a free dessert' } : trade === 'CAFE' ? { vi: 'một phần topping', en: 'a free topping' } : kitOf(trade).birthday; return vn ? g.vi : g.en; };
export const giftWords = (p: Play | undefined): string => (p?.head ?? REMOVAL_FALLBACK).slice(0, 120);
const live = (x: (PromoWindow & { enabled?: boolean }) | null | undefined, today: string) => x?.enabled === true && inPromoWindow(x, today);
/** Three together today have their own line (trio); before rt729 a third person raised the percent. */
export const tiersOf = (v: BoardLevels) => [{ minSize: 2, percent: v.two }];
const oldTiers = (v: BoardLevels) => [...tiersOf(v), { minSize: 3, percent: Math.min(45, v.two + 5) }];
export const visitTiers = (v: BoardLevels) => [{ visit: 2, percent: v.visit }, { visit: 5, percent: v.visit }, { visit: 10, percent: v.tenth }];
/** $10 in the shop's own points. */
export const pointsFor = (minor: number, centsPerPoint: number): number => (centsPerPoint > 0 ? Math.ceil(minor / centsPerPoint) : 0);

export function boardStates(plays: Play[], values: Map<string, V>, v: BoardLevels, today: string, trade: unknown = 'NAIL'): Record<string, BoardState> {
  const fv = values.get('first_visit_discount'); const fvOn = live(fv, today); const tiers = fvOn ? visitRulesOf(fv) : [];
  const wd = values.get('weekday_discounts'); const gr = values.get('group_discount'); const ly = values.get('loyalty_settings'); const rf = values.get('referral_settings'); const gs = values.get('gift_card_sale'); const cs = values.get('campaign_settings');
  const same = <T,>(a: T[], b: T[], key: (x: T) => string) => a.length === b.length && a.map(key).sort().join() === b.map(key).sort().join();
  const text = (x: unknown) => String(x ?? '').trim().toLowerCase();
  const back = tiers.filter((r) => r.visit > 1);
  const cents = Number(ly?.redeemCentsPerPoint ?? 5);
  const camp = (c: V, ok: (o: V) => boolean): BoardState => (c?.enabled !== true ? 'off' : c.offer?.enabled === true && ok(c.offer) ? 'on' : 'other');
  const reviews = values.get('googleReviews'); const np = cleanPerks(values.get(NEARBY_PERKS_KEY)); const no0 = cleanOffers(values.get(NEW_OFFERS_KEY)); const no = !isBeauty(trade) || no0.trade === trade ? no0 : { ...cleanOffers(null), more: no0.more, gain: no0.gain, trio: no0.trio, soon: no0.soon }; const give = (key: string) => plays.find((p) => p.key === key)?.board?.give;
  /** on = with the amount and the smallest bill agreed; anything else is switched on again to put it right */
  const cutOn = (key: string, x: { enabled: boolean; min: number }, cents: number): BoardState => (x.enabled && cents === give(key)?.cents && x.min === give(key)?.min ? 'on' : 'off');
  /** the other trades of this salon, and what the staff honour by hand */
  const house = cleanHouse(values.get(HOUSE_KEY)); const side: Record<string, BoardState> = {};
  for (const p of plays) {
    const b = p.board; if (b?.house) { const h = house[p.key]; side[p.key] = h && h.title === p.head && h.sub === p.big ? 'on' : 'off'; }
    if (!b?.trade) continue;
    const x = no.more[b.trade]; const { base } = splitKey(p.key); const s0 = startLevels(false, b.trade); if (!x) { side[p.key] = 'off'; continue; }
    side[p.key] = base === 'off' ? (x.off.gift === p.head ? cutOn(p.key, x.off, 0) : 'off') : base === 'art' ? cutOn(p.key, x.art, 0) : base === 'duo' ? cutOn(p.key, x.duo, x.duo.cents) : base === 'try1' ? (x.tryNail.enabled && x.tryNail.perDay === s0.tries ? 'on' : 'off') : x.redo.enabled && x.redo.days === s0.redo ? 'on' : 'off';
  }
  return {
    ...side, price: 'on', same: 'on', ans: values.has(CHANNELS) ? (values.get(CHANNELS)?.chat || values.get(CHANNELS)?.voice ? 'on' : 'off') : null,
    gain: cutOn('gain', no.gain, no.gain.each), trio: cutOn('trio', no.trio, no.trio.each), soon: cutOn('soon', no.soon, no.soon.cents), duo: cutOn('duo', no.duo, no.duo.cents), art: cutOn('art', no.art, 0),
    try1: no.tryNail.enabled && no.tryNail.perDay === v.tries ? 'on' : 'off', redo: no.redo.enabled && no.redo.days === v.redo ? 'on' : 'off',
    fix: np.fix.enabled && np.fix.only && np.fix.days === v.fix && np.fix.trade === (isBeauty(trade) ? trade : 'NAIL') ? 'on' : 'off',
    hood: np.hood.enabled && np.hood.welcome === pointsFor(v.hood, cents) ? 'on' : 'off', dbl: ly?.enabled === true && np.hood.double ? 'on' : 'off', hqr: null, wait: np.wait.enabled ? 'on' : 'off',
    pre: ly?.enabled === true && np.prebook.enabled && np.prebook.points === pointsFor(v.pre, cents) ? 'on' : 'off',
    rev: values.get('feedback_settings')?.enabled === true && reviews?.enabled === true ? 'on' : 'off',
    photo: values.get('design_photos') === undefined ? 'on' : values.get('design_photos')?.enabled === true ? 'on' : 'off',
    off: !fvOn || !text(fv?.gift) ? 'off' : text(fv.gift) === text(giftWords(plays.find((p) => p.key === 'off'))) ? 'on' : 'other',
    visits: !back.length ? 'off' : same(back, visitTiers(v), (r) => `${r.visit}:${r.percent}`) ? 'on' : 'other',
    quiet: !live(wd, today) || !wd.rules?.length ? 'off' : wd.appliesTo === 'online' && same(wd.rules as V[], v.days.map((day) => ({ day, categoryId: null, percent: v.quiet })), (r) => `${r.day}:${r.categoryId ?? ''}:${r.percent}`) ? 'on' : 'other',
    two: !live(gr, today) || !gr.tiers?.length ? 'off' : [tiersOf(v), oldTiers(v)].some((x) => same(gr.tiers as V[], x, (r) => `${r.minSize}:${r.percent}`)) ? 'on' : 'other',
    pts: ly?.enabled !== true ? 'off' : Number(ly.earnPointsPerDollar ?? 1) === 1 && cents === 5 && Number(ly.minRedeemPoints ?? 100) <= 100 ? 'on' : 'other',
    invite: rf?.enabled !== true || ly?.enabled !== true ? 'off' : Number(rf.referrerPoints ?? 100) === pointsFor(v.back, cents) && Number(rf.refereePoints ?? 50) === pointsFor(v.back, cents) ? 'on' : 'other',
    gc: gs?.enabled !== true ? 'off' : Number(gs.bonusPercent) === v.card ? 'on' : 'other',
    birth: camp(cs?.birthday, (o) => o.kind === 'gift' && (trade === 'NAIL' ? /art|vẽ/i.test(String(o.gift ?? '')) : [birthGift(trade, true), birthGift(trade, false)].includes(String(o.gift ?? ''))) || (!!o.gift && o.gift === plays.find((p) => p.key === 'birth')?.head)),
    thanks: cs?.thanks?.enabled === true ? 'on' : 'off',
    remind: values.get('reminder_settings')?.enabled === true ? 'on' : 'off', asked: cs?.askedNotBooked?.enabled === true ? 'on' : 'off',
    refill: values.get('rebooking_settings')?.enabled !== true ? 'off' : Number(values.get('rebooking_settings').daysAfter) === v.refill ? 'on' : 'other',
    long: camp(cs?.reactivation, (o) => o.kind === 'amount' && Number(o.value) === v.back), look: 'on', hold: 'on', app: Object.keys(values.get('client_app')?.installs ?? {}).length ? 'on' : 'off',
    recall: cs?.reactivation?.enabled === true && cs.reactivation.offer?.enabled !== true && Number(cs.reactivation.daysSince) === RECALL_DAYS ? 'on' : 'off',
    back: camp(cs?.winBack, (o) => o.kind === 'amount' && Number(o.value) === v.back && Number(cs.winBack.daysSince ?? 45) === v.away),
  };
}
/** rt753: not a setting — what answers messages and calls at this shop, read from its own connections. */
export const CHANNELS = 'lumio_channels';
/** The settings the states above are read from. */
export const BOARD_SETTINGS = ['first_visit_discount', 'weekday_discounts', 'group_discount', 'loyalty_settings', 'referral_settings', 'gift_card_sale', 'campaign_settings', 'feedback_settings', 'googleReviews', 'design_photos', NEARBY_PERKS_KEY, NEW_OFFERS_KEY, HOUSE_KEY, 'reminder_settings', 'rebooking_settings', 'client_app'];

/**
 * What the visit programme becomes. The first-visit gift and the visit rewards
 * live in ONE setting, so each keeps the other; a programme that was switched
 * off (or is past its last day) starts clean, so nothing old comes back with it.
 */
export function visitPatch(cur: V, today: string, change: { gift?: string; tiers?: { visit: number; percent: number }[] }, vn: boolean) {
  const on = live(cur, today);
  const tiers = (on ? visitRulesOf(cur) : []) as { visit: number; percent: number }[];
  const rules = change.tiers ? [...tiers.filter((r) => r.visit === 1), ...change.tiers] : tiers;
  const gift = change.gift !== undefined ? change.gift : on ? String(cur?.gift ?? '') : '';
  return {
    enabled: rules.length > 0 || !!gift, rules, gift, oneGift: gift ? true : cur?.oneGift === true,
    ...(on ? {} : { startDate: null, endDate: null, appliesTo: 'all' }),
    ...(change.tiers?.length ? { message: vn ? 'Quay lại là có ưu đãi' : 'Come back and save' } : {}),
  };
}
