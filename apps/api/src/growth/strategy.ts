/**
 * rt480 — "ĐÁNH GIÁ & KẾ HOẠCH MARKETING": not a report of what happened, a
 * plan the salon agreed to and a way to see it being carried out.
 *
 * The owner's clients complained: "không biết tháng đó làm được cái gì ngoài
 * số bài viết, lượt view … không có kế hoạch chiến lược, không có khách mới,
 * không thể renew". Each part below answers one of those:
 *   · assess()    — where the salon stands: what is strong, what is in the way
 *   · goals()     — what the 90 days aim for, in numbers (an aim, never a promise)
 *   · sources()   — where new clients will come from, and what each one is waiting for
 *   · stages()    — the 90 days in four stages: what is done, what the salon owes
 *   · outcomes()  — each piece of work with what it brought, on one line
 *   · value()     — the bookings in money, against the month before Lumio started
 *   · wrap()      — at day 75+: each goal, reached or not — the renewal talk
 *
 * Pure. Nothing here invents a result: where a number cannot be counted the
 * text says so and says what would make it countable.
 */
import { contactsOf } from './measure-mode';
import { cleanMarks } from './retention';
import type { PlaybookFacts } from './playbook';

export interface Point { title: string; detail: string }
export interface Goal { key: 'booked' | 'reviews' | 'returning'; label: string; base: number | null; target: number | null; now: number | null; set: boolean; note: string }
export interface Source { key: 'old' | 'maps' | 'ads'; name: string; how: string; state: 'on' | 'off' | 'blocked'; brought: string; need: string | null }
export type TaskState = 'done' | 'doing' | 'todo' | 'client';
export interface Stage { no: number; name: string; days: string; from: string; to: string; state: 'done' | 'now' | 'next'; aim: string; tasks: { t: string; state: TaskState }[]; need: string[]; without: string; measure: string }
export interface Outcome { key: string; work: string; result: string; state: 'good' | 'none' | 'unknown' }
export interface Value { bookings: number; avgTicketCents: number | null; estCents: number | null; baseBooked: number | null; baseLabel: string | null; note: string }
export interface WrapRow { label: string; target: number | null; now: number | null; verdict: 'reached' | 'short' | 'unknown' }

export interface PlanSetting {
  start?: string;
  goals?: { booked?: number; reviews?: number; returning?: number };
  note?: string;
  /** rt483: who answers for this salon — a document from an agency has a name on it */
  lead?: string; contact?: string;
  approvedAt?: string; approvedBy?: string;
  /** rt489: a retention program not running yet — when Lumio turns it on, or what the salon must approve */
  programs?: Partial<Record<string, { state: 'scheduled' | 'waiting'; note: string }>>;
}

const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const ch = (f: PlaybookFacts, ...keys: string[]) => keys.reduce((a, k) => a + n(f.byChannel?.[k]), 0);
const SOCIAL = ['facebook', 'instagram', 'messenger', 'zalo'];
import { growthMoney, isVnd } from './money';
/** rt548: ad spend, in the shop's own currency */
const money = (c: number, market?: string | null) => growthMoney(c, market, 'ads');

/** Clean what a specialist typed. Unknown keys are dropped; numbers are bounded. */
export function cleanPlan(raw: unknown, prev: PlanSetting = {}): PlanSetting {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: PlanSetting = { ...prev };
  if (typeof r.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.start)) out.start = r.start;
  if (r.goals && typeof r.goals === 'object') {
    const g = r.goals as Record<string, unknown>;
    const num = (v: unknown) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x > 0 && x < 100_000 ? x : undefined; };
    out.goals = { booked: num(g.booked), reviews: num(g.reviews), returning: num(g.returning) };
  }
  if (typeof r.note === 'string') out.note = r.note.replace(/\s+/g, ' ').trim().slice(0, 600);
  if (typeof r.lead === 'string') out.lead = r.lead.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (typeof r.contact === 'string') out.contact = r.contact.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (r.programs && typeof r.programs === 'object') out.programs = cleanMarks(r.programs);
  return out;
}

// ------------------------------------------------------------ 0. scorecard

export type Level = 'good' | 'improve' | 'weak' | 'unknown';
export interface Score { key: 'maps' | 'reviews' | 'booking' | 'social' | 'retain'; name: string; level: Level; proof: string }

/**
 * rt483 — the first thing an owner reads: five areas, each with a verdict and
 * the one number behind it. A verdict nobody can back with a number is
 * "unknown", with what would make it known — never a guess.
 */
/**
 * rt556 — "Yếu" only when the rivals on the same grid do better. In a dense
 * city (a café in Quận 10) nobody is top 3 a kilometre away; #1 at the door and
 * as good as the best rival is "cần cải thiện", not "yếu" next to a #1.
 */
type MapTop = { top3: number; of: number; best?: number; atShop?: number | null };
/** rt558: within a couple of points of the best rival (2 of 25) is "as good as the area" — 1/25 next to 2/25 is no gap worth "yếu". */
export function rivalsAsWeak(m: MapTop): boolean { return typeof m.best === 'number' && m.top3 >= m.best - Math.max(2, Math.round(m.of * 0.08)); }
function mapLevel(m: MapTop): Level {
  const r = m.top3 / m.of;
  if (r >= 0.6) return 'good';
  // rt567: top 3 at the shop's own door is never "yếu", whatever the far points say.
  if (r >= 0.2 || rivalsAsWeak(m) || (typeof m.atShop === 'number' && m.atShop <= 3)) return 'improve';
  return 'weak';
}
function mapRival(m: MapTop): string {
  return typeof m.best === 'number' && m.top3 / m.of < 0.6 ? `; tiệm mạnh nhất khu vực: ${m.best}/${m.of}` : '';
}
/** rt558: the same number the page shows above ("#1 ngay tại quán") is said here too, so the two never read as a contradiction. */
function mapAtShop(m: MapTop): string {
  return typeof m.atShop === 'number' ? `Ngay tại tiệm: #${m.atShop} · ` : m.atShop === null ? 'Ngay tại tiệm: ngoài top 20 · ' : '';
}

/** rt578: fewer new reviews than this in a month is a problem, answered or not. */
export const FEW_REVIEWS = 4;
/** rt578: fewer views than this per post means the posts are not reaching people. */
export const LOW_VIEWS_PER_POST = 50;

export function scorecard(f: PlaybookFacts): Score[] {
  const blind = f.visits === 0 && f.unknownShow > 0;
  const online = ch(f, 'gmap', 'facebook', 'instagram', 'messenger', 'zalo', 'website', 'lumiolink', 'online');
  const maps: Score = !f.gbpConnected
    ? { key: 'maps', name: 'Google Maps', level: 'unknown', proof: 'Chưa nối hồ sơ Google của tiệm' }
    : f.mapTop3 && f.mapTop3.of > 0
      ? { key: 'maps', name: 'Google Maps', level: mapLevel(f.mapTop3), proof: `${mapAtShop(f.mapTop3) ? `${mapAtShop(f.mapTop3)}top 3` : 'Top 3'} ở ${f.mapTop3.top3}/${f.mapTop3.of} điểm quanh tiệm${mapRival(f.mapTop3)}` }
      : { key: 'maps', name: 'Google Maps', level: f.gbp && f.gbp.calls + f.gbp.directions > 0 ? 'improve' : 'unknown', proof: f.gbp ? `${f.gbp.calls} cuộc gọi · ${f.gbp.directions} lượt chỉ đường; chưa đo thứ hạng` : 'Chưa đo thứ hạng quanh tiệm' };
  const reviews: Score = !f.gbpConnected
    ? { key: 'reviews', name: 'Đánh giá Google', level: 'unknown', proof: 'Chưa nối hồ sơ Google của tiệm' }
    : f.reviews === 0 ? { key: 'reviews', name: 'Đánh giá Google', level: 'weak', proof: 'Tháng này chưa có đánh giá mới' }
      // rt578: one new review a month is not "Tốt" even when it is answered (Lux Nail Spa: 1/tháng, from 8–31 earlier in the year)
      : f.reviews < FEW_REVIEWS ? { key: 'reviews', name: 'Đánh giá Google', level: 'improve', proof: `Chỉ ${f.reviews} đánh giá mới trong tháng${f.reviewReplies >= f.reviews ? ', đã trả lời' : ''}` }
      : f.reviewReplies >= f.reviews ? { key: 'reviews', name: 'Đánh giá Google', level: 'good', proof: `${f.reviews} đánh giá mới, đều đã trả lời` }
        : { key: 'reviews', name: 'Đánh giá Google', level: 'improve', proof: `${f.reviews} đánh giá mới, ${f.reviews - f.reviewReplies} chưa trả lời` };
  // rt528: a business that does not book on Lumio is read by who reached it, not by appointments.
  const W = f.mode === 'walkin';
  const place = f.fnb ? 'quán' : 'tiệm';
  const ct = contactsOf(f);
  const contact: Score = ct.total === null
    ? { key: 'booking', name: 'Khách liên hệ', level: 'unknown', proof: `Chưa nối hồ sơ Google và trang Facebook của ${place}` }
    : ct.total === 0 ? { key: 'booking', name: 'Khách liên hệ', level: 'weak', proof: 'Tháng này chưa có lượt gọi, chỉ đường hay tin nhắn' }
      : { key: 'booking', name: 'Khách liên hệ', level: f.gbp && f.gbp.views >= 200 && (f.gbp.calls + f.gbp.directions + f.gbp.website) / f.gbp.views >= 0.05 ? 'good' : 'improve', proof: `${ct.calls} gọi · ${ct.directions} chỉ đường · ${ct.website} vào web · ${ct.messages} tin nhắn` };
  const regulars: Score = f.loyaltyOn && f.loyaltyClients > 0
    ? { key: 'retain', name: 'Khách quen', level: 'improve', proof: `${f.loyaltyClients} khách tích điểm trong tháng` }
    : { key: 'retain', name: 'Khách quen', level: 'unknown', proof: `Chưa đếm được: bật tích điểm hoặc thẻ quà trên Lumio để đếm khách quen` };
  const booking: Score = !n(f.bookableServices) ? { key: 'booking', name: 'Đặt lịch online', level: 'weak', proof: 'Trang đặt lịch chưa có dịch vụ' }
    : f.booked === 0 ? { key: 'booking', name: 'Đặt lịch online', level: 'weak', proof: 'Tháng này chưa có lịch hẹn nào' }
      : { key: 'booking', name: 'Đặt lịch online', level: online / f.booked >= 0.3 ? 'good' : 'improve', proof: `${f.booked} lịch hẹn, ${online} do khách tự đặt` };
  // rt578: many posts that few people see is not "Tốt" — Lumio is judged by reach, not by the count of posts
  const lowReach = n(f.postViews) > 0 && f.posts > 0 && n(f.postViews) / f.posts < LOW_VIEWS_PER_POST;
  const social: Score = { key: 'social', name: 'Mạng xã hội', level: f.posts >= 8 && !lowReach ? 'good' : f.posts > 0 ? 'improve' : 'weak', proof: f.posts ? `${f.posts} bài trong tháng${n(f.postViews) ? ` · ${n(f.postViews).toLocaleString('en-US')} lượt xem` : ''}` : 'Tháng này chưa có bài mới' };
  const seen = f.returning + f.newClients;
  const retain: Score = blind ? { key: 'retain', name: 'Khách quay lại', level: 'unknown', proof: 'Quầy chưa bấm "Đã đến" nên chưa đếm được' }
    : seen > 0 ? { key: 'retain', name: 'Khách quay lại', level: f.returning / seen >= 0.3 ? 'good' : 'improve', proof: `${f.returning}/${seen} khách đến là khách cũ` }
      : { key: 'retain', name: 'Khách quay lại', level: f.sms > 0 ? 'improve' : 'weak', proof: f.sms > 0 ? `${f.sms} tin nhắc và mời khách cũ đã gửi` : 'Chưa nhắn mời khách cũ' };
  return W ? [maps, reviews, contact, social, regulars] : [maps, reviews, booking, social, retain];
}

// ------------------------------------------------------------ 1. assessment

export function assess(f: PlaybookFacts, worst: { symptom: string; check: string } | null): { strengths: Point[]; problems: (Point & { fix: string })[] } {
  const S: Point[] = [];
  const P: (Point & { fix: string })[] = [];
  const blind = f.visits === 0 && f.unknownShow > 0;
  const online = ch(f, 'gmap', 'facebook', 'instagram', 'messenger', 'zalo', 'website', 'lumiolink', 'online');

  const W = f.mode === 'walkin';
  const place = f.fnb ? 'quán' : 'tiệm';
  if (!W && !n(f.bookableServices)) P.push({ title: 'Trang đặt lịch chưa có dịch vụ', detail: 'Khách bấm vào link đặt lịch nhưng không có gì để đặt.', fix: 'Đưa menu và giá lên trang đặt lịch, gắn link lên mọi kênh' });
  if (worst) P.push({ title: worst.symptom, detail: `Cần kiểm tra: ${worst.check}.`, fix: `Sửa chỗ khách đang rơi: ${worst.symptom.toLowerCase()}` });
  if (!f.gbpConnected) P.push({ title: 'Chưa nối hồ sơ Google của tiệm', detail: 'Lumio chưa sửa được Google Maps và chưa đếm được cuộc gọi, lượt chỉ đường.', fix: 'Nối Google Business Profile, sửa danh mục, giờ mở cửa, dịch vụ, ảnh' });
  else if (f.mapTop3 && f.mapTop3.of > 0) {
    const r = f.mapTop3.top3 / f.mapTop3.of;
    if (r >= 0.6) S.push({ title: 'Google Maps đang mạnh', detail: `Tiệm nằm trong 3 kết quả đầu ở ${f.mapTop3.top3}/${f.mapTop3.of} điểm quanh tiệm khi khách tìm "${f.mapTop3.keyword}".` });
    else if (r < 0.2 && !rivalsAsWeak(f.mapTop3)) P.push({ title: 'Khách quanh tiệm ít thấy tiệm trên Google Maps', detail: `Chỉ ${f.mapTop3.top3}/${f.mapTop3.of} điểm quanh tiệm thấy tiệm trong 3 kết quả đầu.`, fix: 'Đẩy Google Maps: ảnh thật mỗi tuần, đánh giá mới, bài Google theo dịch vụ' });
  }
  if (f.gbpConnected && f.reviews > 0 && f.reviews < FEW_REVIEWS) P.push({ title: `Tháng này chỉ có ${f.reviews} đánh giá Google mới`, detail: 'Google ưu tiên tiệm có đánh giá đều mỗi tuần; đối thủ có đánh giá mới sẽ vượt lên.', fix: 'Xin đánh giá sau mỗi lượt làm, bằng tin nhắn có sẵn link' });
  if (f.reviews >= FEW_REVIEWS && f.reviewReplies >= f.reviews) S.push({ title: 'Đánh giá Google được chăm đều', detail: `${f.reviews} đánh giá mới trong tháng, đều đã được trả lời.` });
  else if (f.reviews > f.reviewReplies) P.push({ title: `${f.reviews - f.reviewReplies} đánh giá Google chưa được trả lời`, detail: 'Khách đọc đánh giá trước khi chọn tiệm; đánh giá không ai trả lời làm mất lòng tin.', fix: 'Trả lời mọi đánh giá trong ngày, xin đánh giá sau mỗi lượt làm' });
  else if (f.gbpConnected && f.reviews === 0) P.push({ title: 'Tháng này chưa có đánh giá Google mới', detail: 'Google ưu tiên tiệm có đánh giá gần đây.', fix: 'Xin đánh giá sau mỗi lượt làm, bằng tin nhắn có sẵn link' });
  if (!W && blind) P.push({ title: 'Chưa đếm được khách đến tiệm', detail: `${f.unknownShow} lịch hẹn quầy chưa bấm "Đã đến", nên chưa biết khách mới và khách quay lại.`, fix: 'Thiết lập đo khách đến: hướng dẫn quầy bấm "Đã đến", một chạm mỗi khách' });
  if (n(f.customers) >= 100 && f.sms === 0) P.push({ title: 'Khách cũ chưa được mời quay lại', detail: `Sổ khách có ${f.customers.toLocaleString('en-US')} người nhưng tháng này chưa có tin nhắn nào mời họ quay lại.`, fix: 'Nhắn mời khách cũ quay lại: nguồn khách nhanh và rẻ nhất' });
  // rt578: the count is every text sent (confirmations, reminders) — it says the clients were reminded, not that old clients were invited back
  else if (f.sms > 0) S.push({ title: 'Khách được nhắn xác nhận và nhắc lịch hẹn', detail: `${f.sms} tin nhắn đã gửi trong tháng.` });
  if (f.messengerThreads >= 3 && f.messengerReplies === 0) P.push({ title: 'Khách nhắn tin nhưng chưa ai trả lời tự động', detail: `${f.messengerThreads} khách đã nhắn trong tháng.`, fix: W ? (f.fnb ? 'Bật AI trả lời tin nhắn: gửi menu, giờ mở cửa, link đặt bàn hoặc đặt món' : 'Bật AI trả lời tin nhắn: gửi bảng giá, giờ mở cửa, cách liên hệ') : 'Bật AI trả lời tin nhắn, gửi link đặt lịch trong 5 phút' });
  if (f.posts === 0) P.push({ title: 'Trang mạng xã hội không có bài mới', detail: 'Khách vào xem trang trước khi đặt; trang im lặng làm khách ngại.', fix: 'Đăng bài theo lịch chủ đề của tháng' });
  else if (f.posts >= 8 && n(f.postViews) > 0 && n(f.postViews) / f.posts < LOW_VIEWS_PER_POST) P.push({ title: 'Bài đăng nhiều nhưng ít người xem', detail: `${f.posts} bài, ${n(f.postViews).toLocaleString('en-US')} lượt xem — khoảng ${Math.round(n(f.postViews) / f.posts)} lượt mỗi bài.`, fix: 'Ít bài hơn nhưng đúng thứ khách tìm: video ngắn, mẫu thật, giá rõ; đẩy nhẹ bài tốt nhất' });
  else if (f.posts >= 8) S.push({ title: 'Trang mạng xã hội có bài đều', detail: `${f.posts} bài trong tháng.` });
  if (!f.websites) P.push({ title: 'Chưa có website nối với Lumio', detail: 'Google và các trợ lý AI thiếu thông tin về dịch vụ và giá của tiệm.', fix: 'Nối website, viết bài theo dịch vụ và khu vực' });
  if (W) {
    const ct = contactsOf(f);
    if (ct.total !== null && ct.total > 0) S.push({ title: `Khách đang tìm đến ${place}`, detail: `${ct.calls} cuộc gọi, ${ct.directions} lượt chỉ đường, ${ct.website} lượt vào web, ${ct.messages} tin nhắn trong tháng.` });
    else if (f.gbpConnected && ct.total === 0) P.push({ title: 'Tháng này chưa có ai gọi hay chỉ đường từ Google', detail: `Khách thấy ${place} nhưng chưa bấm gọi, chỉ đường hay vào web.`, fix: f.fnb ? 'Đưa menu, giá và ảnh món lên Google, gắn nút gọi và đặt món' : 'Đưa bảng giá và ảnh lên Google, gắn nút gọi' });
  }
  if (!W && f.booked > 0 && online > 0) S.push({ title: 'Khách đã tự đặt lịch online', detail: `${online}/${f.booked} lịch hẹn trong tháng do khách tự đặt, không cần gọi điện.` });
  if (f.loyaltyOn && f.loyaltyClients > 0) S.push({ title: 'Tích điểm đang chạy', detail: `${f.loyaltyClients} khách có điểm trong tháng.` });

  return { strengths: S.slice(0, 3), problems: P.slice(0, 3) };
}

/** Three priorities, from the problems; filled with the standing ones when fewer. */
export function priorities(problems: (Point & { fix: string })[]): Point[] {
  // rt527b: "Sửa chỗ khách đang rơi: ít lượt hiển thị — Vì: ít lượt hiển thị" said the same thing twice; then the reason is what to check.
  const out: Point[] = problems.map((p) => ({ title: p.fix, detail: p.fix.toLowerCase().includes(p.title.toLowerCase()) ? p.detail : `Vì: ${p.title.charAt(0).toLowerCase()}${p.title.slice(1)}.` }));
  const standing: Point[] = [
    { title: 'Giữ nhịp nội dung theo lịch chủ đề của tháng', detail: 'Mỗi bài có chủ đề, mục tiêu và lời mời đặt lịch.' },
    { title: 'Xin đánh giá Google sau mỗi lượt làm', detail: 'Đánh giá mới giữ tiệm trên Google Maps.' },
    { title: 'Mời khách cũ quay lại đúng hạn', detail: 'Nguồn lịch hẹn rẻ nhất của tiệm.' },
  ];
  for (const s of standing) { if (out.length >= 3) break; if (!out.some((o) => o.title === s.title)) out.push(s); }
  return out.slice(0, 3);
}

// ------------------------------------------------------------------ 2. goals

export function goals(x: { base: { booked: number | null; reviews: number | null }; now: { booked: number; reviews: number; returning: number | null }; set: PlanSetting['goals']; walkin?: { contacts: number | null; regulars: number | null } }): Goal[] {
  const g = x.set ?? {};
  // rt528: without Lumio bookings the goals are who reached the business and its regulars — the team sets the targets.
  if (x.walkin) return [
    { key: 'booked', label: 'Khách liên hệ mỗi tháng', base: null, target: g.booked ?? null, now: x.walkin.contacts, set: !!g.booked, note: 'gọi, chỉ đường, vào web, nhắn tin' },
    { key: 'reviews', label: 'Đánh giá Google mới mỗi tháng', base: x.base.reviews, target: g.reviews ?? (x.base.reviews === null ? null : Math.max((x.base.reviews ?? 0) + 3, Math.ceil(x.base.reviews))), now: x.now.reviews, set: !!g.reviews, note: 'giữ chỗ đứng trên Google Maps' },
    { key: 'returning', label: 'Khách quen tích điểm mỗi tháng', base: null, target: g.returning ?? null, now: x.walkin.regulars, set: !!g.returning, note: x.walkin.regulars === null ? 'đếm được khi bật tích điểm hoặc thẻ quà trên Lumio' : 'khách có điểm tích luỹ trong tháng' },
  ];
  const suggest = (base: number | null, step: number, min: number) => (base === null ? null : Math.max(min, Math.ceil(base * step)));
  return [
    { key: 'booked', label: 'Lịch hẹn mỗi tháng', base: x.base.booked, target: g.booked ?? suggest(x.base.booked, 1.2, (x.base.booked ?? 0) + 5), now: x.now.booked, set: !!g.booked, note: 'đặt online, gọi, nhắn và tại quầy' },
    { key: 'reviews', label: 'Đánh giá Google mới mỗi tháng', base: x.base.reviews, target: g.reviews ?? suggest(x.base.reviews, 1, (x.base.reviews ?? 0) + 3), now: x.now.reviews, set: !!g.reviews, note: 'giữ tiệm trên Google Maps' },
    { key: 'returning', label: 'Khách cũ quay lại mỗi tháng', base: null, target: g.returning ?? null, now: x.now.returning, set: !!g.returning, note: x.now.returning === null ? 'chốt khi quầy đã đánh dấu khách đến' : 'khách đã từng đến, tháng này đến lại' },
  ];
}

// ---------------------------------------------------------------- 3. sources

export function sources(f: PlaybookFacts): Source[] {
  if (f.mode === 'walkin') return walkinSources(f);
  const blind = f.visits === 0 && f.unknownShow > 0;
  const spend = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
  const adBook = ch(f, 'facebook', 'instagram') * (f.metaAds || (f.spend?.metaCents ?? 0) > 0 ? 1 : 0) + n(f.googleAdBookings);
  const adsOn = f.googleAds || f.metaAds || spend > 0;
  return [
    {
      key: 'old', name: 'Khách cũ quay lại', how: 'Tin nhắn mời khách lâu chưa đến, nhắc khách đến hạn làm lại',
      state: f.sms > 0 ? 'on' : 'off',
      brought: f.sms > 0 ? `${f.sms} tin nhắn đã gửi · ${blind ? 'chưa đếm được khách quay lại (quầy chưa bấm "Đã đến")' : `${f.returning} khách cũ quay lại`}` : 'Chưa gửi tin nào trong tháng',
      // rt482: nothing here needs skill from the owner — a yes, or a file in any shape.
      need: f.sms > 0 ? null : n(f.customers) < 20 ? 'Có danh sách khách cũ thì gửi file hoặc ảnh chụp bất kỳ, Lumio nhập giúp' : 'Tiệm bấm "Đồng ý kế hoạch" là Lumio bắt đầu nhắn',
    },
    {
      key: 'maps', name: 'Google Maps', how: 'Khách quanh tiệm tìm và chọn ngay trên bản đồ',
      state: f.gbpConnected ? 'on' : 'blocked',
      brought: f.gbp ? `${ch(f, 'gmap')} lịch hẹn · ${f.gbp.calls} cuộc gọi · ${f.gbp.directions} lượt chỉ đường` : f.gbpConnected ? `${ch(f, 'gmap')} lịch hẹn từ Google` : 'Chưa đo được',
      need: f.gbpConnected ? null : 'Tiệm bấm chấp nhận lời mời quản lý Google (Lumio gửi sẵn, mất 1 phút)',
    },
    {
      key: 'ads', name: 'Quảng cáo', how: 'Đưa một dịch vụ bán chạy đến người quanh tiệm chưa biết tiệm',
      state: adsOn ? 'on' : 'off',
      brought: adsOn ? `${adBook} lịch hẹn${spend ? ` · đã chi ${money(spend, f.market)}${adBook ? ` · ${money(spend / adBook, f.market)} mỗi lịch hẹn` : ''}` : ''}` : 'Chưa chạy quảng cáo',
      need: adsOn ? null : `Tiệm chốt ngân sách quảng cáo (mức thử từ ${isVnd(f.market) ? '3 triệu đồng' : '$150'} mỗi tháng cho 1 dịch vụ). Lumio lo phần còn lại`,
    },
  ];
}

/** rt528: the three sources, counted the way a walk-in business can count them. */
function walkinSources(f: PlaybookFacts): Source[] {
  const place = f.fnb ? 'quán' : 'tiệm';
  const spend = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
  const adsOn = f.googleAds || f.metaAds || spend > 0;
  return [
    {
      key: 'old', name: 'Khách quen quay lại', how: f.fnb ? 'Tích điểm, quà sinh nhật, tin mời khách lâu không ghé' : 'Tích điểm, thẻ quà, tin mời khách lâu không ghé',
      state: f.sms > 0 || (f.loyaltyOn && f.loyaltyClients > 0) ? 'on' : 'off',
      brought: [f.sms > 0 ? `${f.sms} tin nhắn đã gửi` : '', f.loyaltyOn ? `${f.loyaltyClients} khách tích điểm` : ''].filter(Boolean).join(' · ') || 'Chưa chạy',
      need: f.loyaltyOn ? null : `Bật tích điểm trên Lumio (chủ ${place} duyệt ưu đãi) để đếm và giữ khách quen`,
    },
    {
      key: 'maps', name: 'Google Maps', how: `Khách quanh ${place} tìm và chọn ngay trên bản đồ`,
      state: f.gbpConnected ? 'on' : 'blocked',
      brought: f.gbp ? `${f.gbp.calls} cuộc gọi · ${f.gbp.directions} lượt chỉ đường · ${f.gbp.website} lượt vào web` : 'Chưa đo được',
      need: f.gbpConnected ? null : `Bấm chấp nhận lời mời quản lý Google (Lumio gửi sẵn, mất 1 phút)`,
    },
    {
      key: 'ads', name: 'Quảng cáo', how: f.fnb ? 'Đưa món bán chạy đến người quanh quán chưa biết quán' : `Đưa một dịch vụ bán chạy đến người quanh ${place}`,
      state: adsOn ? 'on' : 'off',
      brought: adsOn ? (spend ? `Đã chi ${money(spend, f.market)} · đo bằng lượt gọi, chỉ đường và tin nhắn trong tháng chạy` : 'Đang chạy') : 'Chưa chạy quảng cáo',
      need: adsOn ? null : `Chốt ngân sách quảng cáo (mức thử từ ${isVnd(f.market) ? '3 triệu đồng' : '$150'} mỗi tháng). Lumio lo phần còn lại`,
    },
  ];
}

// ----------------------------------------------------------------- 4. stages

const addDays = (d: string, k: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
export const dayOfPlan = (start: string, today: string) => Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400_000) + 1;

export function stages(x: { start: string; today: string; f: PlaybookFacts; step: (no: number) => TaskState; trackingOk: boolean; hasBase: boolean }): Stage[] {
  const { f, step } = x;
  const day = dayOfPlan(x.start, x.today);
  const gate = (ok: boolean, s: TaskState): TaskState => (ok ? s : 'client');
  const adsOn = f.googleAds || f.metaAds || (f.spend ? f.spend.metaCents + f.spend.googleCents > 0 : false);
  // rt482: the team works online and the owner is not asked for anything that takes skill —
  // each stage asks the salon for a tap or two, and says what Lumio does when even that does not happen.
  const raw: Omit<Stage, 'no' | 'from' | 'to' | 'state' | 'days'>[] = f.mode === 'walkin' ? walkinStages(f, step, gate, day, adsOn, x.hasBase) : [
    {
      name: 'Nền và đo lường', aim: 'Khách muốn đến thì đặt được ngay, và mọi lịch hẹn đều đếm được.',
      tasks: [
        { t: 'Trang đặt lịch có đủ dịch vụ và giá (Lumio nhập từ menu, trang cũ của tiệm)', state: n(f.bookableServices) > 0 ? 'done' : 'todo' },
        { t: 'Link đặt lịch gắn trên Google, Facebook, Instagram', state: step(6) },
        { t: 'Google Maps: danh mục, giờ mở cửa, dịch vụ, thông tin', state: gate(f.gbpConnected, step(2)) },
        { t: 'Đo khách đến: quầy bấm "Đã đến" (1 chạm mỗi khách)', state: x.trackingOk ? 'done' : 'client' },
        { t: 'Chốt số liệu trước khi bắt đầu để so sánh', state: x.hasBase ? 'done' : 'doing' },
      ],
      need: ['Bấm chấp nhận lời mời quản lý Google (Lumio gửi sẵn, 1 phút)', 'Bấm "Đồng ý kế hoạch"'], without: 'Lumio vẫn sửa trang đặt lịch và đo bằng lịch hẹn; riêng phần Google Maps phải chờ.', measure: 'Đủ điều kiện đo: có hay chưa',
    },
    {
      name: 'Khách nhanh', aim: 'Lấy những lịch hẹn gần nhất: khách cũ và người đang tìm trên Google.',
      tasks: [
        { t: 'Nhắn mời khách cũ quay lại (khách đã có trong Lumio)', state: f.sms > 0 ? 'doing' : 'todo' },
        { t: 'Xin đánh giá Google sau mỗi lượt làm', state: gate(f.gbpConnected, step(3)) },
        { t: 'Trả lời mọi đánh giá trong ngày', state: gate(f.gbpConnected, f.reviews > 0 && f.reviewReplies >= f.reviews ? 'done' : f.reviewReplies > 0 ? 'doing' : 'todo') },
        { t: 'Ảnh của tiệm lên Google Maps: ảnh có sẵn và ảnh thợ gửi qua mã QR', state: gate(f.gbpConnected, step(4)) },
      ],
      need: ['Dán mã QR gửi ảnh ở quầy (Lumio gửi file để in)'], without: 'Lumio dùng ảnh có sẵn trên trang của tiệm và bài thiết kế từ đánh giá, bảng giá.', measure: 'Khách cũ đặt lại, đánh giá Google mới',
    },
    {
      name: 'Khách mới', aim: 'Đưa tiệm đến người quanh tiệm chưa biết tiệm.',
      tasks: [
        { t: 'Quảng cáo nhỏ cho 1 dịch vụ bán chạy', state: adsOn ? 'doing' : 'client' },
        { t: 'Từ khoá riêng cho tiệm và khu vực', state: step(5) },
        { t: 'Nội dung theo lịch chủ đề của tháng', state: f.posts > 0 ? 'doing' : 'todo' },
        { t: 'Bài viết website theo dịch vụ', state: f.websites ? 'doing' : 'todo' },
      ],
      need: ['Chốt ngân sách quảng cáo'], without: 'Không có ngân sách thì khách mới đến chậm hơn, chỉ từ Google Maps và khách cũ.', measure: 'Lịch hẹn từ quảng cáo, giá mỗi lịch hẹn',
    },
    {
      name: 'Tối ưu và tổng kết', aim: 'Dồn sức vào thứ đang ra khách, bỏ thứ không ra, rồi cùng tiệm xem lại.',
      tasks: [
        { t: 'Dồn ngân sách và nội dung vào kênh ra lịch hẹn nhiều nhất', state: day > 60 ? 'doing' : 'todo' },
        { t: 'Dừng việc không mang lại lịch hẹn', state: day > 60 ? 'doing' : 'todo' },
        { t: 'Tổng kết 90 ngày cùng tiệm, lập kế hoạch 90 ngày tiếp theo', state: day > 90 ? 'done' : 'todo' },
      ],
      need: ['15 phút cùng xem tổng kết'], without: 'Lumio gửi tổng kết qua chính link này để anh/chị xem lúc rảnh.', measure: 'Từng mục tiêu 90 ngày: đạt hay chưa',
    },
  ];
  const spans: [number, number][] = [[1, 14], [15, 30], [31, 60], [61, 90]];
  return raw.map((s, i) => {
    const [a, b] = spans[i];
    return { no: i + 1, ...s, days: `Ngày ${a}–${b}`, from: addDays(x.start, a - 1), to: addDays(x.start, b - 1), state: day > b ? 'done' : day >= a ? 'now' : 'next' };
  });
}

/** rt528: the 90 days for a business that does not book on Lumio — menu, buttons, Google, regulars. */
function walkinStages(f: PlaybookFacts, step: (no: number) => TaskState, gate: (ok: boolean, s: TaskState) => TaskState, day: number, adsOn: boolean, hasBase: boolean): Omit<Stage, 'no' | 'from' | 'to' | 'state' | 'days'>[] {
  const place = f.fnb ? 'quán' : 'tiệm';
  const menu = f.fnb ? 'Menu, giá và ảnh món' : 'Bảng giá và ảnh dịch vụ';
  return [
    {
      name: 'Nền và đo lường', aim: `Khách tìm thấy ${place} là gọi, chỉ đường được ngay, và mọi lượt liên hệ đều đếm được.`,
      tasks: [
        { t: `${menu} đầy đủ trên Google và website`, state: gate(f.gbpConnected, step(2)) },
        { t: f.fnb ? 'Nút Gọi, Chỉ đường, Đặt bàn hoặc Đặt món (link của chính quán) trên Google, Facebook, Instagram' : 'Nút Gọi, Chỉ đường, liên hệ trên Google, Facebook, Instagram', state: step(6) },
        { t: 'Google Maps: danh mục, giờ mở cửa, giờ lễ, thông tin', state: gate(f.gbpConnected, step(2)) },
        { t: 'Chốt số liệu trước khi bắt đầu để so sánh (lượt thấy, gọi, chỉ đường)', state: hasBase ? 'done' : 'doing' },
      ],
      need: ['Bấm chấp nhận lời mời quản lý Google (Lumio gửi sẵn, 1 phút)', 'Bấm "Đồng ý kế hoạch"'], without: 'Lumio vẫn làm nội dung và trang mạng xã hội; riêng phần Google Maps phải chờ.', measure: 'Lượt gọi, chỉ đường, vào web trên Google',
    },
    {
      name: 'Khách nhanh', aim: `Người đang tìm quanh ${place} chọn ${place}, khách quen có lý do quay lại.`,
      tasks: [
        { t: 'Xin đánh giá Google: mã QR ở bàn hoặc quầy', state: gate(f.gbpConnected, step(3)) },
        { t: 'Trả lời mọi đánh giá trong ngày', state: gate(f.gbpConnected, f.reviews > 0 && f.reviewReplies >= f.reviews ? 'done' : f.reviewReplies > 0 ? 'doing' : 'todo') },
        { t: `Ảnh ${f.fnb ? 'món và không gian quán' : 'của tiệm'} lên Google Maps mỗi tuần`, state: gate(f.gbpConnected, step(4)) },
        { t: 'Tích điểm hoặc thẻ quà để đếm và giữ khách quen', state: f.loyaltyOn ? 'doing' : 'client' },
      ],
      need: ['Dán mã QR đánh giá ở quầy (Lumio gửi file để in)', 'Duyệt ưu đãi tích điểm'], without: `Lumio dùng ảnh có sẵn của ${place}; khách quen chưa đếm được.`, measure: 'Đánh giá Google mới, khách tích điểm',
    },
    {
      name: 'Khách mới', aim: `Đưa ${place} đến người quanh khu vực chưa biết ${place}.`,
      tasks: [
        { t: f.fnb ? 'Quảng cáo nhỏ cho món bán chạy' : 'Quảng cáo nhỏ cho 1 dịch vụ bán chạy', state: adsOn ? 'doing' : 'client' },
        { t: `Từ khoá riêng cho ${place} và khu vực`, state: step(5) },
        { t: 'Nội dung theo lịch chủ đề của tháng', state: f.posts > 0 ? 'doing' : 'todo' },
        { t: f.fnb ? 'Bài viết website theo món và dịp' : 'Bài viết website theo dịch vụ', state: f.websites ? 'doing' : 'todo' },
      ],
      need: ['Chốt ngân sách quảng cáo'], without: 'Không có ngân sách thì khách mới đến chậm hơn, chủ yếu từ Google Maps.', measure: 'Lượt gọi, chỉ đường, tin nhắn trong tháng chạy quảng cáo',
    },
    {
      name: 'Tối ưu và tổng kết', aim: 'Dồn sức vào kênh mang nhiều lượt liên hệ nhất, bỏ thứ không ra, rồi cùng xem lại.',
      tasks: [
        { t: 'Dồn ngân sách và nội dung vào kênh mang nhiều lượt gọi, chỉ đường nhất', state: day > 60 ? 'doing' : 'todo' },
        { t: 'Dừng việc không mang lại lượt liên hệ', state: day > 60 ? 'doing' : 'todo' },
        { t: `Tổng kết 90 ngày cùng ${place}, lập kế hoạch 90 ngày tiếp theo`, state: day > 90 ? 'done' : 'todo' },
      ],
      need: ['15 phút cùng xem tổng kết'], without: 'Lumio gửi tổng kết qua chính link này để anh/chị xem lúc rảnh.', measure: 'Từng mục tiêu 90 ngày: đạt hay chưa',
    },
  ];
}

// --------------------------------------------------------------- 5. outcomes

export function outcomes(f: PlaybookFacts, extra: { articles: number }): Outcome[] {
  if (f.mode === 'walkin') return walkinOutcomes(f, extra);
  const out: Outcome[] = [];
  const blind = f.visits === 0 && f.unknownShow > 0;
  const soc = ch(f, ...SOCIAL);
  if (f.posts > 0) out.push({ key: 'content', work: `${f.posts} bài đăng trên trang của tiệm`, result: soc ? `${soc} lịch hẹn đến từ Facebook, Instagram, tin nhắn` : 'Chưa có lịch hẹn nào ghi nguồn từ mạng xã hội', state: soc ? 'good' : 'none' });
  if (f.gbpConnected) out.push({ key: 'maps', work: `Chăm Google Maps${f.reviewReplies ? `, trả lời ${f.reviewReplies} đánh giá` : ''}`, result: f.gbp ? `${ch(f, 'gmap')} lịch hẹn · ${f.gbp.calls} cuộc gọi · ${f.gbp.directions} lượt chỉ đường` : `${ch(f, 'gmap')} lịch hẹn từ Google`, state: ch(f, 'gmap') || (f.gbp && f.gbp.calls + f.gbp.directions > 0) ? 'good' : 'none' });
  if (f.sms > 0) out.push({ key: 'old', work: `${f.sms} tin nhắn nhắc lịch và mời khách cũ`, result: blind ? 'Chưa đếm được khách quay lại: quầy chưa bấm "Đã đến"' : `${f.returning} khách cũ quay lại`, state: blind ? 'unknown' : f.returning ? 'good' : 'none' });
  if (f.calls > 0) out.push({ key: 'calls', work: `Tổng đài AI nghe ${f.calls} cuộc gọi`, result: `${f.callsBooked} cuộc thành lịch hẹn`, state: f.callsBooked ? 'good' : 'none' });
  if (f.messengerReplies > 0) out.push({ key: 'chat', work: `AI trả lời ${f.messengerReplies} tin nhắn của ${f.messengerThreads} khách`, result: ch(f, 'messenger', 'zalo') ? `${ch(f, 'messenger', 'zalo')} lịch hẹn từ tin nhắn` : 'Chưa có lịch hẹn nào ghi nguồn từ tin nhắn', state: ch(f, 'messenger', 'zalo') ? 'good' : 'none' });
  if (extra.articles > 0) out.push({ key: 'web', work: `${extra.articles} bài viết trên website`, result: ch(f, 'website') ? `${ch(f, 'website')} lịch hẹn từ website` : 'Chưa có lịch hẹn nào ghi nguồn từ website', state: ch(f, 'website') ? 'good' : 'none' });
  const spend = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
  if (spend > 0) {
    const b = ch(f, 'facebook', 'instagram') + n(f.googleAdBookings);
    out.push({ key: 'ads', work: `Quảng cáo, đã chi ${money(spend, f.market)}`, result: b ? `${b} lịch hẹn · ${money(spend / b, f.market)} mỗi lịch hẹn` : 'Chưa có lịch hẹn nào từ quảng cáo', state: b ? 'good' : 'none' });
  }
  return out;
}

/** rt528: each piece of work next to what it brought, in contacts — never in appointments that were never taken. */
function walkinOutcomes(f: PlaybookFacts, extra: { articles: number }): Outcome[] {
  const out: Outcome[] = [];
  const g = f.gbp;
  if (f.posts > 0) out.push({ key: 'content', work: `${f.posts} bài đăng trên trang`, result: f.messengerThreads ? `${f.messengerThreads} khách nhắn tin trong tháng` : 'Chưa có tin nhắn nào trong tháng', state: f.messengerThreads ? 'good' : 'none' });
  if (f.gbpConnected) out.push({ key: 'maps', work: `Chăm Google Maps${f.reviewReplies ? `, trả lời ${f.reviewReplies} đánh giá` : ''}`, result: g ? `${g.calls} cuộc gọi · ${g.directions} lượt chỉ đường · ${g.website} lượt vào web` : 'Chưa đọc được số của Google', state: g ? (g.calls + g.directions + g.website > 0 ? 'good' : 'none') : 'unknown' });
  if (f.sms > 0) out.push({ key: 'old', work: `${f.sms} tin nhắn mời khách quay lại`, result: f.loyaltyOn ? `${f.loyaltyClients} khách tích điểm trong tháng` : 'Chưa đếm được khách quay lại: chưa bật tích điểm', state: f.loyaltyOn && f.loyaltyClients ? 'good' : 'unknown' });
  if (f.calls > 0) out.push({ key: 'calls', work: `Tổng đài AI nghe ${f.calls} cuộc gọi`, result: 'Khách được trả lời ngay, kể cả lúc bận', state: 'good' });
  if (f.messengerReplies > 0) out.push({ key: 'chat', work: `AI trả lời ${f.messengerReplies} tin nhắn của ${f.messengerThreads} khách`, result: 'Khách nhận menu, giờ mở cửa, địa chỉ trong vài giây', state: 'good' });
  if (extra.articles > 0) out.push({ key: 'web', work: `${extra.articles} bài viết trên website`, result: g ? `${g.website} lượt vào web từ Google` : 'Chưa đọc được lượt vào web', state: g && g.website ? 'good' : 'unknown' });
  const spend = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
  if (spend > 0) out.push({ key: 'ads', work: `Quảng cáo, đã chi ${money(spend, f.market)}`, result: g ? `Trong tháng chạy: ${g.calls} gọi · ${g.directions} chỉ đường` : 'Chưa đọc được số của Google', state: 'unknown' });
  return out;
}

// ------------------------------------------------------------------ 6. value

export function value(x: { booked: number; salesCents: number | null; tickets: number; baseBooked: number | null; baseLabel: string | null; walkin?: boolean }): Value {
  // rt528: no Lumio bookings → no money is worked out from guesses.
  if (x.walkin) return { bookings: x.booked, avgTicketCents: null, estCents: null, baseBooked: null, baseLabel: null, note: 'Chưa quy ra tiền: Lumio không thấy hoá đơn của tiệm (chưa tính tiền trên Lumio). Anh/chị báo số đơn hoặc doanh thu mỗi tuần thì Lumio so được trước và sau.' };
  const avg = x.salesCents !== null && x.tickets > 0 ? Math.round(x.salesCents / x.tickets) : null;
  return {
    bookings: x.booked, avgTicketCents: avg, estCents: avg !== null ? avg * x.booked : null,
    baseBooked: x.baseBooked, baseLabel: x.baseLabel,
    note: avg !== null
      ? 'Ước tính = số lịch hẹn × hoá đơn trung bình của tiệm trong tháng. Khách bỏ hẹn làm con số thật thấp hơn.'
      : 'Chưa quy ra tiền được: tiệm chưa tính tiền trên Lumio. Chủ tiệm báo hoá đơn trung bình là tính được ngay.',
  };
}

// ------------------------------------------------------------------- 7. wrap

export function wrap(gs: Goal[]): WrapRow[] {
  return gs.map((g) => ({ label: g.label, target: g.target, now: g.now, verdict: g.target === null || g.now === null ? 'unknown' : g.now >= g.target ? 'reached' : 'short' }));
}
