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
import { famOf, KIT, type Fam } from './content-plan';

export type TopicKey = 'service' | 'knowledge' | 'result' | 'review' | 'offer' | 'space' | 'retain';
export interface WeekdayTopic { wd: number; day: string; key: TopicKey; topic: string; goal: string; on: boolean }
export interface MatrixRow { topic: string; ours: string }
export interface ChannelDuty { key: string; name: string; duty: string; state: 'on' | 'missing' | 'optional' }
export interface CalDay {
  date: string; wd: number; weekNo: number;
  key: TopicKey; topic: string; goal: string;
  kind: 'video' | 'photo' | 'carousel'; channel: string;
  title: string; show: string[]; value: string; measure: string;
  /** rt482: where the material comes from — the team works online and cannot shoot */
  source: 'lumio' | 'existing' | 'optional'; fallback: string | null;
  status: 'done' | 'missed' | 'today' | 'planned';
  posts: { platform: string; href: string | null; img: string | null; text: string }[];
}
export interface Calendar { perWeek: number; channels: ChannelDuty[]; matrix: MatrixRow[]; matrixTrade: string; week: WeekdayTopic[]; days: CalDay[] }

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
/** Trades where a before/after would read as a medical or body claim. */
const NO_BEFORE_AFTER: Fam[] = ['spa', 'massage', 'dental'];

/** The 9 subjects of the playbook, written for each trade. */
const MATRIX: Record<Fam, string[]> = {
  nail: ['Pedicure, Gel-X, Dip, Acrylic', 'Chăm sóc móng, giữ móng bền', 'Bộ móng hoàn thiện', 'Quy trình làm nail', 'Feedback khách', 'Nail technician', 'Weekday Special', 'Book Now', 'Nhắc lịch làm móng'],
  lash: ['Nối mi classic, volume, dặm mi', 'Chăm mi sau khi nối', 'Bộ mi hoàn thiện', 'Quy trình nối mi', 'Feedback khách', 'Lash artist', 'Ưu đãi dặm mi', 'Book Now', 'Nhắc dặm mi sau 2–3 tuần'],
  hair: ['Cắt, nhuộm, uốn, phục hồi', 'Chăm tóc, giữ màu', 'Kiểu tóc, màu tóc hoàn thiện', 'Quy trình làm tóc', 'Feedback khách', 'Stylist', 'Ưu đãi khung giờ vắng', 'Book Now', 'Nhắc lịch cắt, dặm màu'],
  spa: ['Facial, Massage, PMU', 'Chăm sóc da', 'Kết quả liệu trình', 'Quy trình trị liệu', 'Trải nghiệm khách', 'Chuyên viên', 'Treatment Package', 'Book Appointment', 'Nhắc lịch chăm sóc'],
  massage: ['Massage body, chân, đá nóng', 'Thư giãn, giảm mỏi vai gáy', 'Không gian và cảm giác sau buổi', 'Quy trình một buổi massage', 'Trải nghiệm khách', 'Kỹ thuật viên', 'Gói nhiều buổi, thẻ quà tặng', 'Book Appointment', 'Nhắc lịch thư giãn định kỳ'],
  beauty: ['Dịch vụ chính của tiệm', 'Mẹo chăm sóc tại nhà', 'Kết quả hoàn thiện', 'Quy trình làm dịch vụ', 'Feedback khách', 'Đội ngũ', 'Ưu đãi khung giờ vắng', 'Book Now', 'Nhắc lịch quay lại'],
  food: ['Món ăn đặc trưng', 'Kiến thức ẩm thực', 'Thành phẩm món ăn', 'Quy trình chế biến', 'Đánh giá món ăn', 'Đầu bếp, phục vụ', 'Lunch Special', 'Order Now', 'Loyalty, Gift Card'],
  dental: ['Khám, lấy cao răng, tẩy trắng, niềng', 'Chăm sóc răng tại nhà', 'Phòng khám, trải nghiệm (không ảnh trong miệng)', 'Quy trình khám', 'Trải nghiệm bệnh nhân', 'Bác sĩ, trợ thủ', 'Gói khám định kỳ', 'Book Appointment', 'Nhắc khám 6 tháng'],
};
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
  /** weekdays the salon posts on (0 = Sunday), from its own settings */
  postDays: number[]; perWeek: number;
  /** channels the salon has connected */
  has: { facebook: boolean; instagram: boolean; tiktok: boolean; youtube: boolean; gbp: boolean; website: boolean };
  /** posts that went out, by salon day */
  posted: Record<string, { platform: string; href: string | null; img: string | null; text: string }[]>;
  /** photos of the salon ready to use (its bin). Few → the plan leans on designed posts. */
  assets?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const weekNoOf = (d: number) => (d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4);
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

export function contentCalendar(x: CalendarInput): Calendar {
  const fam = famOf(x.trade);
  const k = KIT[fam];
  const food = fam === 'food';
  const svc = [...x.services.filter(Boolean), ...k.svc].filter((v, i, a) => a.indexOf(v) === i);
  const ba = !NO_BEFORE_AFTER.includes(fam);
  const offerName = MATRIX[fam][6];
  const cta = MATRIX[fam][7];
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
  let n = 0;
  for (let d = 1; d <= x.daysInMonth; d++) {
    const date = `${x.monthStart.slice(0, 8)}${pad(d)}`;
    const wd = weekday(date);
    if (!x.postDays.includes(wd)) continue;
    const [key, topic, goal] = ROTATION[wd];
    const s0 = svc[n % svc.length];
    n++;
    const it = item(key, s0);
    const posts = x.posted[date] ?? [];
    const status: CalDay['status'] = posts.length ? 'done' : date < x.today ? 'missed' : date === x.today ? 'today' : 'planned';
    days.push({ date, wd, weekNo: weekNoOf(d), key, topic: key === 'result' && !ba ? 'Hình ảnh thực tế' : topic, goal, ...it, status, posts });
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
        ? { kind: 'video', channel: reels, title: food ? 'Một vòng quanh quán' : `${MATRIX[fam][5]} và không gian tiệm`, show: [`Video dựng từ ảnh không gian và ảnh ${food ? 'món' : 'thợ'} có trong kho`, `Tên ${food ? 'món đặc trưng' : 'thợ và dịch vụ sở trường'}, lấy từ trang đặt lịch của tiệm`, `Cuối: nút ${cta}`], value: 'Khách biết ai làm cho mình và cảm thấy quen trước khi đến.', measure: 'Lượt xem hết, lượt theo dõi mới', source: 'existing', fallback: null }
        : { kind: 'photo', channel: feed, title: food ? 'Món đặc trưng của quán' : `Đội ngũ của tiệm: ${MATRIX[fam][5].toLowerCase()}`, show: ['Một ảnh không gian hoặc ảnh cả đội, thợ gửi qua mã QR ở quầy', `Tên ${food ? 'món' : 'thợ và dịch vụ sở trường'}, lấy từ trang đặt lịch của tiệm`], value: 'Khách biết ai làm cho mình và cảm thấy quen trước khi đến.', measure: 'Lượt xem, lượt theo dõi mới', source: 'optional', fallback: `Chưa có ảnh: Lumio thiết kế bài giới thiệu ${food ? 'món' : 'từng thợ'} bằng tên và ${food ? 'giá từ menu' : 'dịch vụ sở trường'}.` };
      case 'retain': return { kind: 'photo', channel: `${feed} · Story`, title: `Tuần mới: ${MATRIX[fam][8].toLowerCase()}`, show: ['Chỗ trống tuần tới, lấy từ lịch của tiệm', `Nhắc: ${k.again}`, made], value: 'Khách cũ nhớ quay lại, khách mới tương tác với tiệm.', measure: 'Bình luận, khách cũ đặt lại', source: 'lumio', fallback: null };
    }
  }

  const week: WeekdayTopic[] = [1, 2, 3, 4, 5, 6, 0].map((wd) => {
    const [key, topic, goal] = ROTATION[wd];
    return { wd, day: WD[wd], key, topic: key === 'result' && !ba ? 'Hình ảnh thực tế' : topic, goal, on: x.postDays.includes(wd) };
  });
  return {
    perWeek: x.perWeek, channels,
    matrix: MATRIX_ROWS.map((topic, i) => ({ topic, ours: MATRIX[fam][i] })), matrixTrade: k.name,
    week, days,
  };
}
