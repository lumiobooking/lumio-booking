/**
 * rt478 — THE MONTH'S CONTENT CALENDAR, the way a professional plan reads.
 *
 * Four tables the client and the team both read, from the agency's own
 * playbook (the four pages the owner sent on 17/12):
 *   1. Nhiệm vụ từng kênh       — what each channel the salon has is for
 *   2. Chủ đề theo ngành         — the 9 subjects, in the salon's own trade
 *   3. Lịch chủ đề trong tuần    — one subject and one goal per weekday
 *   4. Lịch cả tháng             — every posting day: date, subject, goal,
 *      video or photo, channel, what it is about (the salon's own services),
 *      what it must show, why it is worth watching, how it is measured — and,
 *      once the day has passed, the post that actually went out.
 * Not every package posts seven days a week: the posting days are the salon's
 * own ("Tự động đăng bài", 3–7 a week), the rotation is the same.
 *
 * Pure. No price is invented: a price is always "giá từ menu của tiệm".
 */
import { famOf, FOOD_FAMS, KIT, NO_BOOKING_FAMS, type Fam } from './content-plan';
import { VOICE, placeWords } from './trade-voice';
import { holidaysOf, monthTheme, noodleDish, type Holiday, type Region } from './month-themes';

export type TopicKey = 'service' | 'knowledge' | 'result' | 'review' | 'offer' | 'space' | 'retain';
export interface WeekdayTopic { wd: number; day: string; key: TopicKey; topic: string; goal: string; on: boolean; /** rt503: this month's angle */ angle?: string | null }
export interface MatrixRow { topic: string; ours: string }
export interface ChannelDuty { key: string; name: string; duty: string; state: 'on' | 'missing' | 'optional' }
export interface CalDay {
  date: string; wd: number; weekNo: number;
  key: TopicKey; slot?: SlotKey; topic: string; goal: string;
  kind: 'video' | 'photo' | 'carousel'; channel: string;
  title: string; show: string[]; value: string; measure: string;
  /** rt482: where the material comes from — the team works online and cannot shoot */
  source: 'lumio' | 'existing' | 'optional'; fallback: string | null;
  status: 'done' | 'missed' | 'today' | 'planned';
  posts: { platform: string; href: string | null; img: string | null; text: string }[];
}
export interface Calendar { perWeek: number; perMonth?: number; /** rt503 */ theme?: { season: string; design: string; offer: string; holidays: Holiday[] }; channels: ChannelDuty[]; matrix: MatrixRow[]; matrixTrade: string; week: WeekdayTopic[]; days: CalDay[] }

const WD = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
/** The agency's fixed weekly rotation (0 = Sunday). */
export const ROTATION: Record<number, [TopicKey, string, string]> = {
  1: ['service', 'Giới thiệu dịch vụ, sản phẩm', 'Tạo nhu cầu'],
  2: ['knowledge', 'Kiến thức, mẹo hữu ích', 'Xây dựng chuyên môn'],
  3: ['result', 'Hình ảnh thực tế, Before & After', 'Tạo niềm tin'],
  4: ['review', 'Review, feedback khách hàng', 'Tăng uy tín'],
  5: ['offer', 'Dịch vụ nổi bật, ưu đãi, đặt lịch', 'Chuyển đổi'],
  6: ['space', 'Không gian, đội ngũ, trải nghiệm', 'Xây dựng thương hiệu'],
  0: ['retain', 'Tương tác, nhắc lịch tuần mới', 'Giữ chân khách hàng'],
};
/**
 * rt501 — THE MONTH PLAN THE AGENCY REPEATS EVERY MONTH: one post every other
 * day, fifteen subjects, each with its marketing goal (the CEO's table,
 * 18/12). Day 1, 3, 5 … 29. Written per trade below; the team no longer plans
 * a month by hand — the plan fills itself (growth.service fillPlanFor).
 */
export type SlotKey = 'brand' | 'hero' | 'tips' | 'result' | 'problem' | 'team' | 'review' | 'new' | 'process' | 'home' | 'faq' | 'space' | 'engage' | 'offer' | 'book';
/** rt507: the subjects that go out as Reels, and what of the salon's footage each one uses. */
export const REEL_SLOTS: SlotKey[] = ['brand', 'hero', 'result', 'team', 'new', 'process', 'space'];
export const MONTH_SLOTS: { slot: SlotKey; day: number; key: TopicKey; topic: string; goal: string }[] = [
  { slot: 'brand', day: 1, key: 'space', topic: 'Giới thiệu thương hiệu', goal: 'Nhận diện' },
  { slot: 'hero', day: 3, key: 'service', topic: 'Dịch vụ nổi bật', goal: 'Tạo nhu cầu' },
  { slot: 'tips', day: 5, key: 'knowledge', topic: 'Kiến thức hữu ích', goal: 'Chuyên môn' },
  { slot: 'result', day: 7, key: 'result', topic: 'Hình ảnh kết quả thực tế', goal: 'Niềm tin' },
  { slot: 'problem', day: 9, key: 'knowledge', topic: 'Vấn đề và giải pháp', goal: 'Thuyết phục' },
  { slot: 'team', day: 11, key: 'space', topic: 'Giới thiệu đội ngũ', goal: 'Uy tín' },
  { slot: 'review', day: 13, key: 'review', topic: 'Review khách hàng', goal: 'Niềm tin' },
  { slot: 'new', day: 15, key: 'service', topic: 'Sản phẩm hoặc dịch vụ mới', goal: 'Tạo nhu cầu' },
  { slot: 'process', day: 17, key: 'knowledge', topic: 'Quy trình thực hiện dịch vụ', goal: 'Chuyên nghiệp' },
  { slot: 'home', day: 19, key: 'knowledge', topic: 'Mẹo chăm sóc tại nhà', goal: 'Giá trị hữu ích' },
  { slot: 'faq', day: 21, key: 'knowledge', topic: 'Câu hỏi thường gặp', goal: 'Giải đáp thắc mắc' },
  { slot: 'space', day: 23, key: 'space', topic: 'Không gian và trải nghiệm', goal: 'Thương hiệu' },
  { slot: 'engage', day: 25, key: 'retain', topic: 'Chủ đề tương tác', goal: 'Tương tác' },
  { slot: 'offer', day: 27, key: 'offer', topic: 'Ưu đãi hoặc dịch vụ nổi bật', goal: 'Chuyển đổi' },
  { slot: 'book', day: 29, key: 'retain', topic: 'Mời đặt lịch hoặc quay lại', goal: 'Doanh thu' },
];
export const slotOfDay = (date: string) => MONTH_SLOTS.find((x) => x.day === Number(date.slice(8, 10))) ?? null;

/**
 * rt547 — POSTS PER MONTH FOLLOW THE SALON'S PACKAGE. The route is fifteen
 * subjects every other day; a smaller package (4, 8, 10 a month) keeps the
 * subjects that bring customers first, a bigger one (20, 30) repeats the most
 * useful ones. The days are spread evenly over the month (15 → 1, 3 … 29).
 */
export const POSTS_PER_MONTH_KEY = 'content_posts_per_month';
export const POSTS_PER_MONTH_CHOICES = [4, 6, 8, 10, 12, 15, 20, 30] as const;
const SLOT_PRIORITY: SlotKey[] = ['result', 'hero', 'review', 'offer', 'book', 'brand', 'problem', 'team', 'tips', 'new', 'process', 'faq', 'home', 'space', 'engage'];
/**
 * rt550 — A PACKAGE SOLD BY THE WEEK. "3 bài ảnh + 2 video mỗi tuần" is how a
 * salon buys it; the month follows the weeks it has (31 days → 22 posts, 9 of
 * them videos). A package by the month keeps the route's own mix of Reels.
 */
export interface PostPackage { perMonth: number; week: { photos: number; videos: number } | null }
export function cleanPackage(raw: unknown): PostPackage {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const w = (o.week && typeof o.week === 'object' ? o.week : null) as Record<string, unknown> | null;
  const n = (v: unknown, hi: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= 0 && x <= hi ? x : null; };
  const photos = w ? n(w.photos, 7) : null; const videos = w ? n(w.videos, 7) : null;
  const week = photos !== null && videos !== null && photos + videos >= 1 && photos + videos <= 7 ? { photos, videos } : null;
  return { perMonth: cleanPerMonth(o.perMonth ?? 15), week };
}
/** The month a package gives: posts in all, and how many of them are videos (null = the route's own mix). */
export function packageFor(pkg: PostPackage, daysInMonth: number): { perMonth: number; videos: number | null } {
  if (!pkg.week) return { perMonth: pkg.perMonth, videos: null };
  const per = Math.max(1, Math.min(daysInMonth, Math.round(((pkg.week.photos + pkg.week.videos) * daysInMonth) / 7)));
  return { perMonth: per, videos: Math.min(per, Math.round((pkg.week.videos * daysInMonth) / 7)) };
}

/**
 * rt570 — a weekly package placed week by week (Mon–Sun): every full week of
 * the month gets exactly `photos` posts and `videos` videos, spread over the
 * week; a week cut by the month's start or end gets its share of the days.
 */
export function weeklyDays(monthStart: string, daysInMonth: number, week: { photos: number; videos: number }): { day: number; video: boolean }[] {
  const per = Math.min(7, week.photos + week.videos);
  if (per < 1) return [];
  // rt575: the days are picked over the WHOLE Mon–Sun week, then kept if they fall in this month. A week that
  // crosses two months (28/12–3/1) was counted twice, each month rounding up its share — 5 posts on a 3 + 1 package.
  const pos = Array.from({ length: per }, (_, i) => Math.floor(((i + 0.5) * 7) / per)); // weekday 0 = Mon
  const vids = Math.min(per, Math.max(0, week.videos));
  const vid = new Set(Array.from({ length: vids }, (_, k) => Math.min(per - 1, Math.floor(((k + 0.5) * per) / vids))));
  const first = new Date(`${monthStart.slice(0, 8)}01T12:00:00Z`);
  const back = (first.getUTCDay() + 6) % 7;
  const out: { day: number; video: boolean }[] = [];
  for (let start = 1 - back; start <= daysInMonth; start += 7) {
    pos.forEach((p, i) => { const day = start + p; if (day >= 1 && day <= daysInMonth) out.push({ day, video: vid.has(i) }); });
  }
  return out;
}

export function cleanPerMonth(v: unknown): number {
  const n = Math.round(Number(v) || 0);
  return n >= 1 && n <= 31 ? n : 15;
}
export function pickSlots(perMonth: number, daysInMonth: number): { slot: SlotKey; day: number; key: TopicKey; topic: string; goal: string }[] {
  const n = Math.max(1, Math.min(daysInMonth, cleanPerMonth(perMonth)));
  const bySlot = new Map(MONTH_SLOTS.map((s) => [s.slot, s] as const));
  const order = MONTH_SLOTS.map((s) => s.slot);
  let chosen: SlotKey[];
  if (n <= MONTH_SLOTS.length) {
    const keep = new Set(SLOT_PRIORITY.slice(0, n));
    chosen = order.filter((s) => keep.has(s));
  } else {
    // more than fifteen: the route once, then the most useful subjects again, interleaved
    const extra = SLOT_PRIORITY.slice(0, n - MONTH_SLOTS.length);
    chosen = [];
    for (const s of order) { chosen.push(s); if (extra.includes(s)) chosen.push(s); }
  }
  // 15 in a 31-day month → 1, 3, 5 … 29; the last subject ("Mời đặt lịch") never passes the month's end.
  const span = n === MONTH_SLOTS.length ? 30 : daysInMonth - 1;
  return chosen.map((slot, i) => ({ ...bySlot.get(slot)!, day: Math.min(daysInMonth, 1 + Math.floor((i * span) / n)) }));
}

/** Trades where a before/after would read as a medical or body claim. */
const NO_BEFORE_AFTER: Fam[] = ['spa', 'massage', 'wash', 'dental'];

/** The 9 subjects of the playbook, written for each trade. */
const MATRIX: Record<Fam, string[]> = {
  nail: ['Pedicure, Gel-X, Dip, Acrylic', 'Chăm sóc móng, giữ móng bền', 'Bộ móng hoàn thiện', 'Quy trình làm nail', 'Feedback khách', 'Nail technician', 'Weekday Special', 'Book Now', 'Nhắc lịch làm móng'],
  lash: ['Nối mi classic, volume, dặm mi', 'Chăm mi sau khi nối', 'Bộ mi hoàn thiện', 'Quy trình nối mi', 'Feedback khách', 'Lash artist', 'Ưu đãi dặm mi', 'Book Now', 'Nhắc dặm mi sau 2–3 tuần'],
  hair: ['Cắt, nhuộm, uốn, phục hồi', 'Chăm tóc, giữ màu', 'Kiểu tóc, màu tóc hoàn thiện', 'Quy trình làm tóc', 'Feedback khách', 'Stylist', 'Ưu đãi khung giờ vắng', 'Book Now', 'Nhắc lịch cắt, dặm màu'],
  spa: ['Facial, Massage, PMU', 'Chăm sóc da', 'Kết quả liệu trình', 'Quy trình trị liệu', 'Trải nghiệm khách', 'Chuyên viên', 'Treatment Package', 'Book Appointment', 'Nhắc lịch chăm sóc'],
  massage: ['Massage body, chân, đá nóng', 'Thư giãn, giảm mỏi vai gáy', 'Không gian và cảm giác sau buổi', 'Quy trình một buổi massage', 'Trải nghiệm khách', 'Kỹ thuật viên', 'Gói nhiều buổi, thẻ quà tặng', 'Book Appointment', 'Nhắc lịch thư giãn định kỳ'],
  wash: ['Gội dưỡng sinh, massage cổ vai gáy, body', 'Thư giãn, chăm tóc và da đầu', 'Không gian và cảm giác sau buổi', 'Quy trình một buổi gội', 'Trải nghiệm khách', 'Kỹ thuật viên', 'Gói nhiều buổi, thẻ quà tặng', 'Book Appointment', 'Nhắc lịch gội sau 1–2 tuần'],
  beauty: ['Dịch vụ chính của tiệm', 'Mẹo chăm sóc tại nhà', 'Kết quả hoàn thiện', 'Quy trình làm dịch vụ', 'Feedback khách', 'Đội ngũ', 'Ưu đãi khung giờ vắng', 'Book Now', 'Nhắc lịch quay lại'],
  food: ['Món ăn đặc trưng', 'Kiến thức ẩm thực', 'Thành phẩm món ăn', 'Quy trình chế biến', 'Đánh giá món ăn', 'Đầu bếp, phục vụ', 'Lunch Special', 'Order Now', 'Loyalty, Gift Card'],
  cafe: ['Đồ uống signature', 'Kiến thức cà phê, trà', 'Ly đồ uống thật', 'Pha chế', 'Khách nói gì', 'Barista', 'Ưu đãi buổi sáng', 'Order Ahead', 'Thẻ tích điểm'],
  bakery: ['Bánh đặc trưng', 'Kiến thức về bánh', 'Bánh vừa ra lò', 'Làm bánh', 'Khách nói gì', 'Thợ làm bánh', 'Ưu đãi cuối ngày', 'Đặt bánh trước', 'Thẻ tích điểm'],
  garden: ['Cây tùng, bonsai, cây cảnh của vườn', 'Kiến thức chăm cây, chọn cây', 'Cây đẹp đang có ở vườn', 'Tỉa dáng, thay chậu, đóng gói', 'Khách nói về cây đã mua', 'Chủ vườn, người chăm cây', 'Quà tặng theo dịp', 'Gọi hoặc nhắn tin', 'Nhắc chăm cây theo mùa'],
  garden_pro: ['Cây cổ thụ, cây thế cho công trình', 'Kiến thức chọn dáng, vị trí, chăm cây lớn', 'Công trình đã thi công', 'Hành trình cây từ Nhật về, cẩu lắp, trồng', 'Chủ nhà, kiến trúc sư nói gì', 'Chủ vườn, nghệ nhân, đội thi công', 'Lịch xem cây tại vườn', 'Đặt lịch xem cây', 'Chăm sóc định kỳ sau trồng'],
  shop: ['Sản phẩm, dịch vụ chính', 'Kiến thức, cách chọn', 'Sản phẩm thật đang có', 'Cách làm, cách chuẩn bị', 'Feedback khách', 'Đội ngũ', 'Ưu đãi theo dịp', 'Gọi hoặc nhắn tin', 'Nhắc khách quay lại'],
  dental: ['Khám, lấy cao răng, tẩy trắng, niềng', 'Chăm sóc răng tại nhà', 'Phòng khám, trải nghiệm (không ảnh trong miệng)', 'Quy trình khám', 'Trải nghiệm bệnh nhân', 'Bác sĩ, trợ thủ', 'Gói khám định kỳ', 'Book Appointment', 'Nhắc khám 6 tháng'],
};
/** rt555: the English offer / call-to-action words, said the Vietnamese way for a shop in Vietnam. */
export const VN_WORDS: Record<string, string> = {
  'Weekday Special': 'Ưu đãi ngày thường', 'Lunch Special': 'Ưu đãi buổi trưa', 'Treatment Package': 'Gói liệu trình',
  'Book Now': 'Đặt lịch', 'Book Appointment': 'Đặt lịch hẹn', 'Order Now': 'Đặt món', 'Order Ahead': 'Chỉ đường tới quán',
  'Loyalty, Gift Card': 'Tích điểm, thẻ quà', 'Nail technician': 'Thợ nail', 'Lash artist': 'Thợ nối mi', 'Stylist': 'Thợ tóc',
};
export const vnWord = (w: string, vn: boolean) => (vn ? VN_WORDS[w] ?? w : w);
const MATRIX_ROWS = ['Dịch vụ', 'Kiến thức', 'Kết quả thực tế', 'Quy trình', 'Review', 'Đội ngũ', 'Ưu đãi', 'Chuyển đổi', 'Giữ chân'];

/** What each channel is for (the playbook's table 6). */
const DUTIES: [string, string, string][] = [
  ['facebook', 'Facebook', 'Dịch vụ, review, ưu đãi, hình ảnh thực tế'],
  ['instagram', 'Instagram', 'Hình ảnh đẹp, Reels, Before & After, Stories'],
  ['tiktok', 'TikTok', 'Video ngắn, kiến thức, hậu trường, trải nghiệm'],
  ['youtube', 'YouTube Shorts', 'Video dịch vụ, kiến thức, quy trình'],
  ['gbp', 'Google Maps', 'Dịch vụ, hình ảnh thật, ưu đãi, thông tin địa phương'],
  ['website', 'Website', 'Bài viết SEO, kiến thức, thông tin dịch vụ'],
  ['sms', 'SMS & Email', 'Nhắc lịch, chăm sóc khách cũ, chương trình ưu đãi'],
];
/** Channels a trade should have; the rest are optional. */
const NEEDED: Record<'beauty' | 'food', string[]> = {
  beauty: ['facebook', 'instagram', 'gbp', 'website', 'sms'],
  food: ['facebook', 'instagram', 'tiktok', 'gbp', 'website', 'sms'],
};

export interface CalendarInput {
  trade: string;
  services: string[];
  monthStart: string; daysInMonth: number; today: string;
  /** rt547: posts this month by the salon's package (default 15). */
  perMonth?: number;
  /** weekdays the salon posts on (0 = Sunday), from its own settings */
  postDays: number[]; perWeek: number;
  /** channels the salon has connected */
  has: { facebook: boolean; instagram: boolean; tiktok: boolean; youtube: boolean; gbp: boolean; website: boolean };
  /** posts that went out, by salon day */
  posted: Record<string, { platform: string; href: string | null; img: string | null; text: string }[]>;
  /** photos of the salon ready to use (its bin). Few → the plan leans on designed posts. */
  assets?: number;
  /** rt507: ready clips (videos) in the salon's bin */
  clips?: number;
  /** rt550: how many of the month's posts are videos (a weekly package); absent = the route's own mix */
  videosPerMonth?: number | null;
  /** rt570: a weekly package — exactly this many photo posts and videos in every full week (Mon–Sun) */
  week?: { photos: number; videos: number } | null;
  /** rt571: the shop's own name — a phở or bún shop gets its own subjects */
  name?: string | null;
  /** rt503: the salon's market for holidays and seasons (Australia has summer at Christmas). */
  region?: Region;
}

const pad = (n: number) => String(n).padStart(2, '0');
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const weekNoOf = (d: number) => (d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4);
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

export function contentCalendar(x: CalendarInput): Calendar {
  const fam = famOf(x.trade);
  const k = KIT[fam];
  const food = FOOD_FAMS.includes(fam);
  // rt535: a garden or a shop is reached by a call, a message, a visit — never "đặt lịch".
  const noBook = NO_BOOKING_FAMS.includes(fam);
  const svc = [...x.services.filter(Boolean), ...k.svc].filter((v, i, a) => a.indexOf(v) === i);
  const ba = !NO_BEFORE_AFTER.includes(fam);
  const vnShop = x.region === 'VN';
  const offerName = vnWord(MATRIX[fam][6], vnShop);
  const cta = vnWord(MATRIX[fam][7], vnShop);
  const social = [x.has.facebook && 'Facebook', x.has.instagram && 'Instagram'].filter(Boolean) as string[];
  const feed = social.length ? social.join(' · ') : 'Facebook · Instagram';
  const reels = [x.has.instagram || !x.has.facebook ? 'Reels' : 'Facebook Reels', x.has.tiktok && 'TikTok', x.has.youtube && 'YouTube Shorts'].filter(Boolean).join(' · ');

  const group = food ? 'food' : 'beauty';
  const channels: ChannelDuty[] = DUTIES.map(([key, name, duty]) => {
    const on = key === 'sms' ? true : !!x.has[key as keyof CalendarInput['has']];
    return { key, name, duty, state: on ? 'on' : NEEDED[group].includes(key) ? 'missing' : 'optional' };
  });

  // rt482: nobody from Lumio stands in the salon with a camera, and the owner is not asked to film.
  // Every item is one of: made by Lumio alone; built from photos the salon already has; or better
  // with one new photo — and then it says what Lumio posts when that photo does not come.
  const rich = (x.assets ?? 0) >= 8;
  const made = 'Lumio thiết kế theo màu và logo của tiệm, không cần ảnh mới';
  const have = 'Ảnh có sẵn trong kho và trên trang của tiệm';
  const days: CalDay[] = [];
  // rt501: the fifteen subjects of the month, every other day, written for this trade.
  // rt503: each subject gets this month's angle; the month's big holiday pulls the offer post just before it.
  const month = x.monthStart.slice(0, 7);
  // rt571: a phở / bún shop is told by its name or its menu
  const dish = fam === 'food' ? noodleDish([x.name ?? '', ...x.services]) : null;
  const theme = monthTheme(fam, month, x.region ?? 'US', dish && !vnShop ? 'Lunch Special' : offerName, dish);
  // A 28-day February keeps the last subject ("Mời đặt lịch") on its last day.
  // rt547: how many posts follow the salon's package (default fifteen — the route as it was).
  const per = cleanPerMonth(x.perMonth ?? 15);
  // rt570: a weekly package decides the exact days (and which are videos) week by week.
  const weekly = x.week && x.week.photos + x.week.videos >= 1 ? weeklyDays(x.monthStart, x.daysInMonth, x.week) : null;
  const slots = weekly
    ? pickSlots(weekly.length, x.daysInMonth).map((sl, i) => ({ ...sl, day: weekly[i].day }))
    : per === 15
      ? MONTH_SLOTS.map((sl) => ({ ...sl, day: sl.slot === 'book' ? Math.min(sl.day, x.daysInMonth) : sl.day })).filter((sl) => sl.day <= x.daysInMonth)
      : pickSlots(per, x.daysInMonth);
  if (theme.anchor) {
    const hd = Number(theme.anchor.date.slice(8, 10));
    const target = [...slots].reverse().find((sl) => sl.day < hd && sl.day >= hd - 6);
    const offer = slots.find((sl) => sl.slot === 'offer');
    if (target && offer && target !== offer) {
      const keep = { slot: target.slot, key: target.key, topic: target.topic, goal: target.goal };
      Object.assign(target, { slot: offer.slot, key: offer.key, topic: offer.topic, goal: offer.goal });
      Object.assign(offer, keep);
    }
  }
  // rt574: January in the US and Canada is the quiet month after the holidays — the offer goes out in week 2, not at the end.
  const region = x.region ?? 'US';
  if (month.endsWith('-01') && (region === 'US' || region === 'CA') && !noBook) {
    // every offer day of the month (a package can have two: a photo and a video) moves to week 2, side by side
    const offers = slots.filter((sl) => sl.slot === 'offer' && sl.day > 14);
    const targets = slots.filter((sl) => sl.day >= 7 && sl.day <= 14 && sl.slot !== 'hero' && sl.slot !== 'offer').slice(0, offers.length);
    offers.slice(0, targets.length).forEach((offer, j) => {
      const target = targets[j];
      const keep = { slot: target.slot, key: target.key, topic: target.topic, goal: target.goal };
      Object.assign(target, { slot: offer.slot, key: offer.key, topic: offer.topic, goal: offer.goal });
      Object.assign(offer, keep);
    });
  }
  // rt574: next month's big day for the trade (Valentine for nails, Mother's Day for a spa, Tết in Vietnam) opens its bookings at this month's end.
  const nextMonth = (() => { const [y, m] = month.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; })();
  const nextBig = noBook || fam === 'dental' ? null : holidaysOf(nextMonth, region).find((h) => h.big && h.design !== false && Number(h.date.slice(8, 10)) <= 20) ?? null;
  const lastBook = [...slots].reverse().find((sl) => sl.slot === 'book') ?? null;
  // rt574: the day of a big holiday itself greets the shop's followers.
  const onDay = (day: number) => theme.holidays.find((h) => h.big && Number(h.date.slice(8, 10)) === day) ?? null;
  const seen = new Map<string, number>();
  // rt571: the month's angles name the shop's real dishes; the trade's stand-ins ("Món đặc trưng") only when there are none
  const real = x.services.filter(Boolean);
  const svcList = (real.length ? real : svc).slice(0, 6);
  // rt550: a weekly package says how many are videos — spread evenly, on a video subject when one is next to it
  let reelSet: Set<number> | null = weekly ? new Set(weekly.flatMap((w, i) => (w.video ? [i] : []))) : null;
  if (!weekly && x.videosPerMonth !== undefined && x.videosPerMonth !== null) {
    const vids = Math.max(0, Math.min(slots.length, Math.round(x.videosPerMonth)));
    const set = new Set<number>();
    for (let k = 0; k < vids; k++) {
      const i = Math.min(slots.length - 1, Math.floor(((k + 0.5) * slots.length) / vids));
      const near = [i, i + 1, i - 1].filter((j) => j >= 0 && j < slots.length && !set.has(j));
      const pick = near.find((j) => REEL_SLOTS.includes(slots[j].slot)) ?? near[0] ?? slots.findIndex((_, j) => !set.has(j));
      set.add(pick);
    }
    reelSet = set;
  }
  slots.forEach((sl, n) => {
    const date = `${x.monthStart.slice(0, 8)}${pad(sl.day)}`;
    // rt571: a holiday already past ("New Year Special" on the 27th) never names the month's offer
    const stale = sl.slot === 'offer' && theme.anchor && Number(theme.anchor.date.slice(8, 10)) < sl.day;
    const k = seen.get(sl.slot) ?? 0; seen.set(sl.slot, k + 1);
    const hol = onDay(sl.day);
    const place = VOICE[fam].place;
    const angle = hol && sl.slot !== 'offer' && sl.slot !== 'hero'
      ? (vnShop ? `Chúc mừng ${hol.name} từ ${place} ${x.name ?? ''}`.trim() : `Happy ${hol.short}: lời chúc từ ${place}`)
      : nextBig && lastBook && sl.slot === 'book' && (sl === lastBook || sl.day >= lastBook.day - 3)
        ? (sl === lastBook && slots.filter((x2) => x2.slot === 'book').length > 1
          ? (food ? `${nextBig.short} sắp tới: bàn đẹp còn ít, đặt sớm` : `${nextBig.short} sắp tới: giờ đẹp còn ít, đặt sớm`)
          : food ? `Đặt bàn ${nextBig.name} ngay từ bây giờ` : `Mở đặt lịch ${nextBig.name}: ${VOICE[fam].look.toLowerCase()} ${nextBig.short}`)
        : month.endsWith('-01') && region !== 'VN' && sl.slot === 'faq' && k === 0 && !noBook && fam !== 'dental'
          ? (food ? 'Có gift card mùa lễ? Ghé quán dùng ngay' : 'Có gift card mùa lễ? Đặt lịch dùng ngay')
          : stale ? (dish && !vnShop ? 'Lunch Special' : offerName) : theme.angle(sl.slot, svcList, n, sl.slot === 'offer' ? 0 : k);
    const s0 = sl.slot === 'hero' && angle ? angle : svcList[n % svcList.length];
    const it = reelize(sl.slot, slotItem(sl.slot, sl.key, s0), reelSet ? reelSet.has(n) : undefined);
    const near = theme.holidays.find((h) => h.date >= date && Number(h.date.slice(8, 10)) - sl.day <= 6);
    const title = angle ? cap1(angle) : it.title;
    const show = [
      ...(angle && angle !== it.title ? [`Góc của tháng: ${angle}`] : []),
      ...(near ? [`Gắn với ${near.name} (${Number(near.date.slice(8, 10))}/${Number(near.date.slice(5, 7))})`] : []),
      ...it.show,
    ];
    const posts = x.posted[date] ?? [];
    const status: CalDay['status'] = posts.length ? 'done' : date < x.today ? 'missed' : date === x.today ? 'today' : 'planned';
    // rt511: shared sentences said the trade's way ("quán", "phòng khám" — never "tiệm" for a restaurant or a clinic).
    const W = (t: string) => placeWords(fam, t);
    days.push({ date, wd: weekday(date), weekNo: weekNoOf(sl.day), key: sl.key, slot: sl.slot, topic: sl.slot === 'result' && !ba ? 'Hình ảnh thực tế (không trước–sau)' : W(sl.topic), goal: sl.goal, ...it, title: W(title), show: show.map(W), value: W(it.value), measure: W(it.measure), fallback: it.fallback ? W(it.fallback) : null, status, posts });
  });

  /**
   * rt507 — Reels every month. Short vertical video is where a local business
   * reaches people who do not follow it yet (Buffer: Reels reach 1.36× a
   * carousel, 2.25× a single photo; carousels are kept for what people SAVE).
   * Seven of the fifteen subjects are Reels, four carousels, four photos.
   * The salon only films the way anybody films with a phone — no shot list,
   * no lighting, no "how to film" for the owner. Lumio picks the moments,
   * cuts, colours, writes the words on screen and the subtitles, adds the
   * music. With no clip in the bin yet, the Reel is built from the photos.
   */
  function reelize(slot: SlotKey, it: It, force?: boolean): It {
    // rt550: a package says this day is a photo post — a video idea becomes an album of the same photos
    if (force === false) return it.kind === 'video' ? { ...it, kind: 'carousel', channel: feed, show: it.show.map((l) => l.replace(/^Video dựng từ/, 'Album ảnh từ')) } : it;
    if (force === undefined && !REEL_SLOTS.includes(slot)) return it;
    const clips = (x.clips ?? 0) > 0;
    const drop = /^(Video dựng từ|Dựng từ|Một ảnh|Ảnh cả đội|Lumio thiết kế|Ảnh có sẵn|Một ảnh thợ)/;
    const keep = it.show.filter((l) => !drop.test(l));
    const v = VOICE[fam];
    const scene = v.clips[slot as keyof typeof v.clips] ?? Object.values(v.clips)[0];
    const lead = clips
      ? `Reel 15–30 giây dựng từ clip điện thoại ${v.place} gửi (${scene})`
      : `Reel 15–30 giây dựng từ ảnh có sẵn trong kho (${scene}): chuyển cảnh, chữ, nhạc`;
    return {
      ...it,
      kind: 'video', channel: reels,
      show: [
        lead,
        `${v.place.charAt(0).toUpperCase()}${v.place.slice(1)} chỉ quay bình thường bằng điện thoại ${v.working}, không cần kỹ thuật. Đội Lumio tự chọn đoạn, cắt, chỉnh màu, thêm chữ, phụ đề và nhạc`,
        ...(v.privacy ? [`Lưu ý: ${v.privacy}`] : []),
        '3 giây đầu: cảnh đẹp nhất hoặc một câu hỏi để người xem dừng lại',
        ...keep,
      ],
      measure: `Lượt xem, thời gian xem, lượt chia sẻ · ${it.measure}`,
      source: clips ? 'existing' : 'lumio',
      fallback: clips ? 'Chưa có clip mới cho chủ đề này: dựng Reel từ ảnh có sẵn trong kho' : null,
    };
  }

  /** The eight subjects the weekly rotation did not have, per trade (KIT + MATRIX). */
  function slotItem(slot: SlotKey, key: TopicKey, s: string): It {
    const staff = vnWord(MATRIX[fam][5], vnShop);
    const care = MATRIX[fam][1];
    switch (slot) {
      case 'brand': return { kind: rich ? 'video' : 'carousel', channel: rich ? reels : feed, title: food ? `Chào bạn, đây là ${k.name} của chúng tôi` : `Chào bạn, đây là ${k.name} của chúng tôi: chúng tôi làm gì, khác ở đâu`, show: [rich ? `Video dựng từ ${have.toLowerCase()}: mặt tiền, không gian, ${k.seat}` : made, `Một câu nói điều tiệm làm tốt nhất (lấy từ ${food ? 'món bán chạy' : 'dịch vụ được đặt nhiều nhất'})`, 'Địa chỉ, giờ mở cửa', `Cuối: nút ${cta}`], value: 'Người mới biết tiệm là ai, ở đâu, khác gì.', measure: 'Lượt theo dõi mới, lượt xem trang', source: rich ? 'existing' : 'lumio', fallback: null };
      case 'problem': return { kind: 'carousel', channel: feed, title: food ? `Đói mà không biết ăn gì? ${s} cho bữa nhanh và ngon` : `Vấn đề hay gặp và cách ${k.name} giải quyết: ${k.ask.split(',')[0]}`, show: [made, 'Ảnh 1: vấn đề khách hay gặp, nói bằng lời của khách', `Ảnh 2–3: tiệm giải quyết thế nào bằng ${s}`, `Ảnh cuối: ${cta}`], value: 'Khách thấy chính mình trong vấn đề và thấy lối ra.', measure: 'Lượt lưu, tin nhắn hỏi', source: 'lumio', fallback: null };
      case 'new': return { kind: rich ? 'video' : 'photo', channel: rich ? reels : feed, title: `Mới ở tiệm: ${k.trend}`, show: ['Món / dịch vụ / mẫu mới tiệm đang có — hỏi tiệm hoặc xem menu mới nhất; chưa có gì mới thì làm mẫu theo mùa', rich ? `Dựng từ ${have.toLowerCase()}` : made, 'Giá từ menu của tiệm', `Cuối: nút ${cta}`], value: 'Khách cũ có lý do quay lại, khách mới thấy tiệm bắt kịp xu hướng.', measure: 'Lượt xem, tin nhắn hỏi', source: rich ? 'existing' : 'lumio', fallback: null };
      case 'process': return { kind: rich ? 'video' : 'carousel', channel: rich ? reels : feed, title: `Quy trình ${s}: ${k.steps}`, show: [rich ? `Video dựng từ ${have.toLowerCase()}, theo thứ tự các bước` : `${made}; mỗi ảnh một bước`, `Trình tự: ${k.steps}`, `Một cảnh sạch sẽ: ${k.clean}`, `Cuối: nút ${cta}`], value: 'Khách thấy làm cẩn thận, sạch sẽ, đáng tiền.', measure: 'Thời gian xem, lượt chia sẻ', source: rich ? 'existing' : 'lumio', fallback: null };
      case 'home': return { kind: 'carousel', channel: feed, title: food ? `Mẹo: ${k.again}` : `${care}: ${k.again}`, show: [made, '3–5 mẹo ngắn, làm được ở nhà', 'Ảnh cuối: khi nào nên quay lại tiệm'], value: 'Giá trị thật cho người xem, giữ tiệm trong đầu khách.', measure: 'Lượt lưu, lượt chia sẻ', source: 'lumio', fallback: null };
      case 'faq': return { kind: 'carousel', channel: feed, title: `Câu hỏi thường gặp: ${k.ask}`, show: [made, 'Mỗi ảnh một câu hỏi thật khách hay hỏi qua tin nhắn, trả lời ngắn', 'Giá ghi "từ … theo menu", không hứa kết quả', `Ảnh cuối: ${cta}`], value: 'Khách bớt lo trước khi đặt, tiệm bớt trả lời lặp lại.', measure: 'Lượt lưu, tin nhắn giảm câu hỏi lặp', source: 'lumio', fallback: null };
      case 'space': return { kind: rich ? 'video' : 'photo', channel: rich ? reels : feed, title: food ? 'Một buổi ở quán: chỗ ngồi, không khí, món ra bàn' : `Một buổi ở ${k.name}: từ lúc bước vào tới ${k.seat}`, show: [rich ? `Video dựng từ ảnh không gian trong kho` : 'Một ảnh không gian thợ gửi qua mã QR ở quầy', `Chi tiết dễ chịu: ${k.clean}`, `Cuối: nút ${cta}`], value: 'Khách hình dung trải nghiệm trước khi tới.', measure: 'Lượt xem, lượt bấm chỉ đường', source: rich ? 'existing' : 'optional', fallback: rich ? null : `Không có ảnh: ${made.toLowerCase()}` };
      case 'engage': return { kind: 'photo', channel: `${feed} · Story`, title: food ? 'Bạn chọn món nào? Bình chọn cho bữa cuối tuần' : `Bạn chọn mẫu nào? Bình chọn ${s} cho tuần này`, show: [rich ? '2–4 lựa chọn bằng ảnh có sẵn trong kho' : `2–4 lựa chọn, ${made.toLowerCase()}`, 'Câu hỏi ngắn để khách trả lời bằng bình luận hoặc bình chọn Story'], value: 'Tăng tương tác để Facebook/Instagram đưa bài tới nhiều người hơn.', measure: 'Bình luận, lượt bình chọn', source: rich ? 'existing' : 'lumio', fallback: null };
      case 'book': return { kind: 'photo', channel: `${feed} · Story`, title: noBook ? `${MATRIX[fam][8]}: ${fam === 'garden_pro' ? 'đặt lịch xem cây, thưởng trà tại vườn' : fam === 'garden' ? 'ghé vườn xem cây hoặc gọi đặt cây' : 'gọi, nhắn tin hoặc ghé cửa hàng'}` : `${MATRIX[fam][8]}: đặt ${food ? 'bàn' : 'lịch'} cho tháng tới`, show: ['Chỗ trống tuần tới, lấy từ lịch của tiệm', `Nhắc: ${k.again}`, `Nút ${cta} rõ ràng`, made], value: 'Khách cũ quay lại, khách mới đặt ngay.', measure: 'Lịch đặt qua link, khách cũ đặt lại', source: 'lumio', fallback: null };
      case 'team': return { kind: rich ? 'video' : 'photo', channel: rich ? reels : feed, title: food ? 'Người đứng bếp và đội phục vụ' : `Gặp ${staff.toLowerCase()} của tiệm`, show: [rich ? 'Dựng từ ảnh đội ngũ trong kho' : 'Ảnh cả đội, thợ gửi qua mã QR ở quầy', `Tên ${food ? 'người đứng bếp, món sở trường' : 'thợ và dịch vụ sở trường'}, lấy từ trang đặt lịch`, 'Số năm kinh nghiệm nếu tiệm cho biết'], value: 'Khách biết ai làm cho mình và tin tay nghề.', measure: 'Lượt xem, khách đặt đích danh thợ', source: rich ? 'existing' : 'optional', fallback: rich ? null : `Chưa có ảnh đội: ${made.toLowerCase()}, chỉ ghi tên và sở trường` };
      default: return item(key, s);
    }
  }

  type It = Pick<CalDay, 'kind' | 'channel' | 'title' | 'show' | 'value' | 'measure' | 'source' | 'fallback'>;
  function item(key: TopicKey, s: string): It {
    switch (key) {
      case 'service': return rich
        ? { kind: 'video', channel: reels, title: `${s}: làm gì, bao lâu, giá từ menu`, show: [`Video dựng từ ${have.toLowerCase()}`, 'Chữ trên màn hình: tên dịch vụ, thời gian, giá từ menu của tiệm', `Cảnh cuối: nút ${cta}`], value: `Người xem biết ${s} là gì và muốn thử.`, measure: `Lượt bấm ${cta}, tin nhắn hỏi về ${s}`, source: 'existing', fallback: null }
        : { kind: 'carousel', channel: feed, title: `${s}: làm gì, bao lâu, giá từ menu`, show: [made, 'Mỗi ảnh một ý: dịch vụ gồm gì, mất bao lâu, giá từ menu của tiệm', `Ảnh cuối: nút ${cta}`], value: `Người xem biết ${s} là gì và muốn thử.`, measure: `Lượt bấm ${cta}, tin nhắn hỏi về ${s}`, source: 'lumio', fallback: null };
      case 'knowledge': return { kind: 'carousel', channel: feed, title: `Hỏi đáp: ${k.ask}`, show: [made, 'Mỗi ảnh một câu hỏi, trả lời ngắn và thẳng; chuyên viên kiểm tra nội dung', `Ảnh cuối: ${cta}`], value: 'Khách thấy tiệm hiểu nghề, bớt lo trước khi đặt.', measure: 'Lượt lưu, lượt chia sẻ', source: 'lumio', fallback: null };
      case 'result': return rich
        ? { kind: 'photo', channel: feed, title: `Kết quả thật: ${s}`, show: [`${have}: chọn ảnh ${ba ? 'rõ nhất của dịch vụ' : 'không gian và sản phẩm rõ nhất'}`, `Ghi tên dịch vụ: ${s}`, ba ? 'Có ảnh trước và sau thì ghép cùng khung' : 'Không dùng ảnh trước – sau'], value: 'Bằng chứng tiệm làm được đúng thứ khách muốn.', measure: 'Bình luận hỏi giá, lượt bấm đặt', source: 'existing', fallback: null }
        : { kind: 'photo', channel: feed, title: `Kết quả thật: ${s}`, show: ['Một ảnh thợ gửi qua mã QR ở quầy sau khi làm xong', `Ghi tên dịch vụ: ${s}`, ba ? 'Chụp gần, đủ sáng là đủ' : 'Không dùng ảnh trước – sau'], value: 'Bằng chứng tiệm làm được đúng thứ khách muốn.', measure: 'Bình luận hỏi giá, lượt bấm đặt', source: 'optional', fallback: 'Chưa có ảnh mới: Lumio đăng bài đánh giá 5 sao của khách về dịch vụ này.' };
      case 'review': return { kind: 'photo', channel: feed, title: `Khách nói gì về ${s}`, show: ['Trích nguyên văn một đánh giá Google 5 sao, tên viết tắt', made, 'Số sao và tổng số đánh giá của tiệm trên Google'], value: 'Uy tín từ người thật, giống người đang xem.', measure: 'Lượt đọc, đánh giá Google mới', source: 'lumio', fallback: null };
      case 'offer': return { kind: rich ? 'video' : 'photo', channel: rich ? reels : feed, title: `${s} · ${offerName} · ${cta}`, show: ['Khung giờ còn trống thật trong tuần, lấy từ lịch của tiệm', 'Ưu đãi chỉ ghi khi tiệm đang có (Lumio không tự đặt ưu đãi)', rich ? `Nền: ${have.toLowerCase()}` : made, `Nút ${cta}`], value: 'Khách có lý do đặt ngay hôm nay.', measure: 'Lịch hẹn trong 48 giờ sau khi đăng', source: rich ? 'existing' : 'lumio', fallback: null };
      case 'space': return rich
        ? { kind: 'video', channel: reels, title: food ? 'Một vòng quanh quán' : `${vnWord(MATRIX[fam][5], vnShop)} và không gian tiệm`, show: [`Video dựng từ ảnh không gian và ảnh ${food ? 'món' : 'thợ'} có trong kho`, `Tên ${food ? 'món đặc trưng' : 'thợ và dịch vụ sở trường'}, lấy từ trang đặt lịch của tiệm`, `Cuối: nút ${cta}`], value: 'Khách biết ai làm cho mình và cảm thấy quen trước khi đến.', measure: 'Lượt xem hết, lượt theo dõi mới', source: 'existing', fallback: null }
        : { kind: 'photo', channel: feed, title: food ? 'Món đặc trưng của quán' : `Đội ngũ của tiệm: ${vnWord(MATRIX[fam][5], vnShop).toLowerCase()}`, show: ['Một ảnh không gian hoặc ảnh cả đội, thợ gửi qua mã QR ở quầy', `Tên ${food ? 'món' : 'thợ và dịch vụ sở trường'}, lấy từ trang đặt lịch của tiệm`], value: 'Khách biết ai làm cho mình và cảm thấy quen trước khi đến.', measure: 'Lượt xem, lượt theo dõi mới', source: 'optional', fallback: `Chưa có ảnh: Lumio thiết kế bài giới thiệu ${food ? 'món' : 'từng thợ'} bằng tên và ${food ? 'giá từ menu' : 'dịch vụ sở trường'}.` };
      case 'retain': return { kind: 'photo', channel: `${feed} · Story`, title: `Tuần mới: ${MATRIX[fam][8].toLowerCase()}`, show: ['Chỗ trống tuần tới, lấy từ lịch của tiệm', `Nhắc: ${k.again}`, made], value: 'Khách cũ nhớ quay lại, khách mới tương tác với tiệm.', measure: 'Bình luận, khách cũ đặt lại', source: 'lumio', fallback: null };
    }
  }

  // rt501: the table the client reads is the month's fifteen subjects (it was the weekly rotation).
  const week: WeekdayTopic[] = days.map((d) => ({ wd: Number(d.date.slice(8, 10)), day: `Ngày ${Number(d.date.slice(8, 10))}`, key: d.key, topic: d.topic, goal: d.goal, on: true, angle: d.title }));
  void WD;
  return {
    perWeek: x.perWeek, perMonth: days.length, channels,
    theme: { season: theme.season.vi, design: theme.design, offer: theme.offer, holidays: theme.holidays },
    matrix: MATRIX_ROWS.map((topic, i) => ({ topic, ours: MATRIX[fam][i] })), matrixTrade: k.name,
    week, days,
  };
}
