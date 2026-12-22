/**
 * rt562 — "CHƯƠNG TRÌNH KÉO KHÁCH" ON THE CLIENT PLAN LINK.
 *
 * The offers Lumio proposes to one business (new client, rebook, refill
 * reminder, quiet-day hour, refer a friend, prepaid pack, membership, stamp
 * card, gift card, win-back, birthday…), written for its OWN trade and money:
 * a massage spa never reads "nail designs", a Vietnamese café reads đồng.
 *
 * Kept per tenant in settings (key `client_programs`). OFF by default: the
 * team edits the rows first, then switches it on for the owner to see.
 * Pure — no database here.
 */
import { resolveIndustry } from '../common/industry';

export const CLIENT_PROGRAMS_KEY = 'client_programs';

export interface ProgramRow { id: string; name: string; offer: string; why: string; on: boolean }
export interface ClientProgramsConfig {
  enabled: boolean;
  title: string;
  intro: string;
  rows: ProgramRow[];
  /** the trade the default rows were written for (to offer "reset to the trade's set") */
  trade: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

type Money = (usd: number, vndThousand: number) => string;
const moneyFor = (vnd: boolean): Money => (usd, k) => (vnd ? `${(k * 1000).toLocaleString('vi-VN')}đ` : `$${usd}`);

type Tpl = [name: string, offer: string, why: string];

/** rt564: gift cards sold online all year — every trade (the seasonal bonus is its own row). */
const GIFT_SHOP = (m: Money): Tpl => [
  'Bán thẻ quà online',
  `Khách mua thẻ ${m(25, 200)}–${m(200, 2000)} ngay trên trang đặt lịch, app khách, Facebook; trả tiền online, thẻ gửi tới người nhận bằng tin nhắn hoặc email`,
  'Bán được cả khi tiệm đóng cửa; người được tặng thường là khách mới',
];

function beautyCore(m: Money, trade: 'NAIL' | 'LASH' | 'HAIR'): Tpl[] {
  const first = trade === 'NAIL' ? 'nâng lên gel miễn phí' : trade === 'LASH' ? 'tặng dưỡng mi hoặc tẩy trang mi' : 'tặng gội dưỡng hoặc hấp dầu';
  const cycle = trade === 'NAIL' ? ['Nhắc làm lại móng', 'Ngày 18–21'] : trade === 'LASH' ? ['Nhắc dặm mi', 'Ngày 14–21'] : ['Nhắc cắt / nhuộm lại', 'Tuần 5–6'];
  const style = trade === 'NAIL' ? ['Mẫu móng theo tháng', 'Mỗi tháng 5–6 mẫu theo mùa, có giá rõ, đăng kèm nút đặt lịch', 'Khách chọn tiệm theo mẫu thấy trên Instagram, TikTok; mẫu kéo khách mới hơn giảm giá']
    : trade === 'LASH' ? ['Kiểu mi theo tháng', 'Mỗi tháng 3–4 kiểu mi (tự nhiên, volume, wispy), có giá rõ, đăng kèm nút đặt lịch', 'Khách chọn tiệm theo kiểu mi thấy trên mạng']
    : ['Kiểu tóc theo mùa', 'Mỗi tháng 3–4 kiểu tóc và màu nhuộm theo mùa, có giá rõ, đăng kèm nút đặt lịch', 'Khách chọn tiệm theo kiểu tóc thấy trên mạng'];
  const pack = trade === 'NAIL' ? 'Mua 5 lần pedicure, tặng lần thứ 6' : trade === 'LASH' ? 'Mua 4 lần dặm mi, tặng lần thứ 5' : 'Mua 5 lần gội sấy, tặng lần thứ 6';
  const member = trade === 'NAIL' ? `${m(45, 450)}–${m(55, 550)}/tháng: 1 lần gel tay, giảm 10% dịch vụ thêm, ưu tiên giờ đẹp`
    : trade === 'LASH' ? `${m(60, 600)}/tháng: 2 lần dặm mi, ưu tiên giờ đẹp` : `${m(50, 500)}/tháng: 2 lần gội sấy tạo kiểu, giảm 10% nhuộm`;
  const quiet = trade === 'NAIL' ? 'tặng paraffin hoặc vẽ 2 móng' : trade === 'LASH' ? 'tặng dưỡng mi' : 'tặng hấp dầu';
  return [
    ['Khách mới đến thử', `Đặt online lần đầu: ${first}, kèm phiếu ${m(10, 50)} cho lần 2 trong 21 ngày`, 'Khách lần đầu có lý do thử, và có lý do quay lại lần 2'],
    style as Tpl,
    ['Đặt lịch lần sau ở quầy', 'Khi tính tiền hỏi đặt luôn lịch lần sau; giữ đúng thợ, đúng giờ quen', 'Cách giữ khách mạnh nhất, không tốn tiền ưu đãi'],
    [cycle[0], `${cycle[1]} nhắn nhắc kèm link đặt lịch; không giảm giá`, 'Khách quay lại trước khi đi tiệm khác'],
    ['Giờ vàng ngày vắng', `Thứ Ba, thứ Tư 10–14h: ${quiet}, tối đa 10 suất/tuần`, 'Ngày vắng có khách mà không phải giảm giá'],
    ['Bạn rủ bạn', `Bạn mới được ${m(10, 50)} lần đầu; người giới thiệu được ${m(10, 50)} khi bạn đến làm`, 'Tiệm chỉ tốn khi có khách thật đến'],
    ['Gói trả trước', pack, 'Thu tiền trước, khách gắn với tiệm lâu hơn'],
    ['Thẻ thành viên tháng', member, 'Tiệm có tiền đều mỗi tháng; khách đã trả nên quay lại đều'],
    ['Thẻ đóng dấu', 'Mỗi lần làm được 1 dấu; đủ 10 dấu tặng 1 lần làm', 'Khách thấy "còn 2 lần nữa là free", dễ hiểu hơn điểm'],
    GIFT_SHOP(m),
    ['Thẻ quà mùa lễ', `${m(50, 500)} dùng ${m(55, 550)}; ${m(100, 1000)} dùng ${m(115, 1150)}; phần tặng thêm dùng từ tháng 1`, 'Thu tiền trước và kéo khách về đúng tháng 1–2 vắng'],
    ['Mời lại khách lâu chưa ghé', 'Khách 60 ngày chưa ghé: tặng một dịch vụ nâng cấp, dùng trong 14 ngày', 'Mời lại khách quen, nhẹ chi phí hơn tìm khách mới'],
    ['Sinh nhật', `Tặng ${m(10, 50)} hoặc một dịch vụ nhỏ trong tháng sinh nhật`, 'Khách thấy được nhớ đến, tự động mỗi năm'],
  ];
}

function spaRows(m: Money): Tpl[] {
  return [
    ['Khách mới đến thử', `Đặt online lần đầu: nâng 60 lên 75 phút miễn phí, kèm phiếu ${m(10, 50)} cho lần 2 trong 30 ngày`, 'Khách lần đầu có lý do thử, và có lý do quay lại lần 2'],
    ['Đặt lịch lần sau ở quầy', 'Khi thanh toán hỏi đặt luôn buổi sau; giữ đúng kỹ thuật viên khách thích', 'Cách giữ khách mạnh nhất, không tốn tiền ưu đãi'],
    ['Nhắc buổi tiếp theo', 'Tuần 3–4 nhắn nhắc kèm link đặt lịch; không giảm giá', 'Khách đau mỏi quay lại đều thay vì đi chỗ khác'],
    ['Giờ vàng ngày vắng', 'Thứ Hai đến thứ Tư 11–15h: tặng đá nóng hoặc thêm 10 phút, tối đa 10 suất/tuần', 'Giờ vắng có khách mà không phải giảm giá'],
    ['Đi cặp đôi, đi cùng bạn', 'Đặt 2 người cùng giờ: mỗi người được tặng tinh dầu hoặc đá nóng', 'Một lịch hẹn thành hai khách'],
    ['Bạn rủ bạn', `Bạn mới được ${m(10, 50)} lần đầu; người giới thiệu được ${m(10, 50)} khi bạn đến`, 'Tiệm chỉ tốn khi có khách thật đến'],
    ['Gói trả trước', 'Mua 5 buổi 60 phút, tặng buổi thứ 6', 'Thu tiền trước, khách gắn với tiệm lâu hơn'],
    ['Thẻ thành viên tháng', `${m(65, 650)}/tháng: 1 buổi 60 phút, giảm 10% buổi thêm`, 'Tiệm có tiền đều mỗi tháng; khách quay lại đều'],
    GIFT_SHOP(m),
    ['Thẻ quà mùa lễ', `${m(100, 1000)} dùng ${m(115, 1150)}; phần tặng thêm dùng từ tháng 1`, 'Quà tặng phổ biến nhất của ngành, kéo người mới đến'],
    ['Mời lại khách lâu chưa ghé', 'Khách 60 ngày chưa ghé: tặng thêm 15 phút, dùng trong 14 ngày', 'Mời lại khách quen, nhẹ chi phí hơn tìm khách mới'],
    ['Sinh nhật', `Tặng ${m(10, 50)} hoặc thêm 15 phút trong tháng sinh nhật`, 'Khách thấy được nhớ đến, tự động mỗi năm'],
  ];
}

/**
 * rt568 — a spa / massage / gội đầu dưỡng sinh in Vietnam (Sài Gòn style): a
 * visit every 7–10 days, combo gội + massage, thẻ liệu trình, office workers'
 * lunch slot, Zalo reminders, check-in on TikTok / Facebook (never a gift for
 * a Google review), vouchers for Tết, 8/3, 20/10.
 */
function spaRowsVn(): Tpl[] {
  return [
    ['Khách mới lần đầu', 'Lần đầu đến: tặng thêm 15 phút massage cổ vai gáy hoặc ủ tóc thảo dược; giảm 50.000đ cho lần 2 trong 14 ngày', 'Khách thử không ngại giá, và có lý do quay lại lần 2'],
    ['Combo gội + massage', 'Gội đầu dưỡng sinh + massage body 90 phút, giá combo rẻ hơn mua lẻ khoảng 50.000đ', 'Mỗi lượt khách chi nhiều hơn, khách thấy đáng tiền'],
    ['Thẻ liệu trình', 'Mua thẻ 10 lần gội tặng 2 lần; dùng chung được cho người nhà', 'Thu tiền trước, khách quen gội đều mỗi tuần'],
    ['Hẹn luôn lần sau', 'Lúc thanh toán hỏi khách hẹn luôn lần sau (thường 7–10 ngày), giữ đúng kỹ thuật viên quen', 'Cách giữ khách mạnh nhất, không tốn tiền ưu đãi'],
    ['Nhắc gội lại', 'Ngày thứ 7–10 nhắn Zalo hoặc SMS nhắc kèm link đặt lịch; không giảm giá', 'Khách quay lại đều thay vì thử tiệm khác'],
    ['Khung giờ vàng', 'Thứ Hai đến thứ Năm, 10h–15h: tặng ủ tóc hoặc thêm 10 phút, tối đa 10 suất/tuần', 'Lấp giờ vắng ban ngày mà không phải giảm giá'],
    ['Gội trưa dân văn phòng', 'Gói gội nhanh 45 phút khung 11h30–13h30, đặt trước qua link', 'Dân văn phòng quanh tiệm chỉ rảnh giờ nghỉ trưa'],
    ['Đi 2 người', 'Đặt 2 người cùng giờ (bạn bè, mẹ con, cặp đôi): mỗi người tặng ủ tóc', 'Một lịch hẹn thành hai khách'],
    ['Bạn rủ bạn', 'Bạn mới giảm 50.000đ lần đầu; người giới thiệu được tặng 1 lần ủ tóc khi bạn đến', 'Tiệm chỉ tốn khi có khách thật đến'],
    ['Check-in mạng xã hội', 'Đăng story hoặc TikTok check-in tại tiệm: tặng trà gừng hoặc thêm 10 phút', 'Bạn bè của khách thấy tiệm, không tốn tiền quảng cáo'],
    ['Voucher quà tặng online', 'Khách mua voucher 300.000đ–1.000.000đ trên trang đặt lịch, gửi qua Zalo hoặc tin nhắn cho người nhận', 'Bán được cả khi tiệm đóng cửa; người được tặng thường là khách mới'],
    ['Voucher dịp lễ', 'Tết, 8/3, 20/10: voucher 500.000đ dùng được 550.000đ', 'Đúng mùa khách tìm quà tặng cho mẹ, vợ, người yêu'],
    ['Mời lại khách lâu chưa ghé', 'Khách 45 ngày chưa quay lại: tặng thêm 15 phút massage, dùng trong 14 ngày', 'Mời lại khách quen, nhẹ chi phí hơn tìm khách mới'],
    ['Sinh nhật', 'Tặng 1 lần ủ tóc hoặc giảm 50.000đ trong tháng sinh nhật', 'Khách thấy được nhớ đến, tự động mỗi năm'],
  ];
}

function dentalRows(m: Money): Tpl[] {
  return [
    ['Khám lần đầu', 'Khách mới: khám và tư vấn miễn phí, báo giá rõ trước khi làm', 'Bớt ngại lần đầu, khách biết trước chi phí'],
    ['Hẹn lịch tái khám ngay', 'Khi về hỏi đặt luôn lịch cạo vôi 6 tháng sau', 'Khách quay lại đúng hẹn'],
    ['Nhắc tái khám', 'Tháng thứ 5–6 nhắn nhắc kèm link đặt lịch', 'Khách không quên lịch, phòng khám có lịch đều'],
    ['Gia đình', 'Đặt cho 2 người trở lên cùng ngày: xếp giờ liền nhau', 'Một lần đến thành nhiều khách'],
    ['Bạn rủ bạn', `Bạn mới được ${m(25, 200)} cho lần đầu; người giới thiệu được ${m(25, 200)} khi bạn đến khám`, 'Chỉ tốn khi có khách thật đến'],
    GIFT_SHOP(m),
    ['Gói chăm sóc năm', `${m(29, 250)}/tháng: 2 lần cạo vôi, 1 lần chụp phim, giảm 10% điều trị`, 'Khách không có bảo hiểm có lý do gắn bó'],
  ];
}

function foodRows(m: Money, cafe: boolean): Tpl[] {
  const item = cafe ? 'ly' : 'phần';
  return [
    ['Khách mới ghé thử', cafe ? 'Check-in lần đầu: tặng size lớn hoặc thêm topping' : 'Lần đầu ghé: tặng món khai vị hoặc nước khi gọi món chính', 'Khách mới có lý do ghé thử'],
    [cafe ? 'Món mới mỗi tháng' : 'Món theo mùa', cafe ? 'Mỗi tháng 1–2 món mới theo mùa, có giá rõ, đăng kèm ảnh thật' : 'Mỗi tháng 1–2 món theo mùa, có giá rõ, đăng kèm ảnh thật', 'Khách chọn quán theo món thấy trên mạng; món mới cho khách cũ lý do quay lại'],
    ['Thẻ đóng dấu', `Mỗi ${item} được 1 dấu; đủ 9 dấu tặng ${item} thứ 10`, 'Dễ hiểu nhất với khách quen, không cần tải app'],
    ['Giờ vàng', cafe ? 'Thứ Hai đến thứ Năm 14–17h: mua 2 ly tặng 1 bánh nhỏ' : 'Thứ Hai đến thứ Năm 14–17h: combo món + nước giá cố định', 'Giờ vắng có khách mà không phải giảm giá cả ngày'],
    ['Đi nhóm', cafe ? 'Nhóm 4 người: tặng 1 phần bánh' : 'Nhóm 6 người trở lên đặt trước: tặng món tráng miệng', 'Một bàn thành nhiều khách, tăng hoá đơn'],
    ['Bạn rủ bạn', `Bạn mới được ${m(5, 20)}; người giới thiệu được ${m(5, 20)} khi bạn ghé`, 'Chỉ tốn khi có khách thật đến'],
    GIFT_SHOP(m),
    ['Thẻ quà mùa lễ', `${m(50, 200)} dùng ${m(55, 230)}; phần tặng thêm dùng từ tháng sau`, 'Thu tiền trước, người được tặng có thể thành khách mới'],
    ['Mời lại khách lâu chưa ghé', `Khách 45 ngày chưa ghé: tặng 1 ${cafe ? 'topping' : 'món phụ'}, dùng trong 14 ngày`, 'Mời lại khách quen, nhẹ chi phí hơn tìm khách mới'],
    ['Sinh nhật', cafe ? 'Tặng 1 ly bất kỳ trong tuần sinh nhật' : 'Tặng món tráng miệng trong tuần sinh nhật', 'Khách thấy được nhớ đến, thường đi kèm bạn bè'],
  ];
}

function otherRows(m: Money): Tpl[] {
  return [
    ['Khách mới', 'Khách liên hệ lần đầu: tư vấn miễn phí và báo giá rõ trong ngày', 'Khách mới có lý do liên hệ thay vì chỉ xem'],
    ['Trả lời nhanh', 'Tin nhắn và cuộc gọi được trả lời trong 15 phút giờ làm việc', 'Khách hỏi nhiều nơi; nơi trả lời trước thường được chọn'],
    ['Bạn rủ bạn', `Người giới thiệu được ${m(20, 200)} khi khách mới mua hoặc dùng dịch vụ`, 'Chỉ tốn khi có khách thật'],
    ['Chăm sóc sau bán', 'Nhắn hỏi thăm sau 7 ngày và sau 30 ngày', 'Khách cũ mua lại và giới thiệu thêm'],
    ['Ưu đãi theo mùa', 'Mỗi dịp lễ một ưu đãi có hạn dùng rõ', 'Cho khách lý do quyết định ngay'],
    GIFT_SHOP(m),
  ];
}

/**
 * rt566 — US / Canada / Australia owners speak Vietnamese with the trade's
 * English words: "book", "checkout", "gift card", "membership", "punch card",
 * "add-on", "10am–2pm". Vietnam keeps plain Vietnamese.
 */
const US_NAMES: Record<string, string> = {
  'Khách mới đến thử': 'New client', 'Mẫu móng theo tháng': 'Nail design of the month', 'Kiểu mi theo tháng': 'Lash style of the month',
  'Kiểu tóc theo mùa': 'Hair style of the season', 'Đặt lịch lần sau ở quầy': 'Rebook tại quầy', 'Nhắc làm lại móng': 'Nhắc fill-in',
  'Nhắc dặm mi': 'Nhắc lash fill', 'Giờ vàng ngày vắng': 'Happy hour ngày vắng', 'Bạn rủ bạn': 'Referral (bạn rủ bạn)',
  'Gói trả trước': 'Package trả trước', 'Thẻ thành viên tháng': 'Membership', 'Thẻ đóng dấu': 'Punch card',
  'Bán thẻ quà online': 'Gift card online', 'Thẻ quà mùa lễ': 'Holiday gift card', 'Mời lại khách lâu chưa ghé': 'Win-back khách lâu chưa ghé',
  'Sinh nhật': 'Birthday', 'Nhắc buổi tiếp theo': 'Nhắc rebook', 'Đi cặp đôi, đi cùng bạn': 'Couple / đi cùng bạn',
  'Khám lần đầu': 'New patient', 'Hẹn lịch tái khám ngay': 'Rebook tái khám', 'Nhắc tái khám': 'Recall reminder', 'Gia đình': 'Family booking',
  'Gói chăm sóc năm': 'Membership plan', 'Khách mới ghé thử': 'New customer', 'Món mới mỗi tháng': 'Drink of the month',
  'Món theo mùa': 'Seasonal special', 'Giờ vàng': 'Happy hour', 'Đi nhóm': 'Group deal', 'Khách mới': 'New customer',
  'Trả lời nhanh': 'Fast reply', 'Chăm sóc sau bán': 'Follow-up sau bán', 'Ưu đãi theo mùa': 'Seasonal promotion',
};
const US_WORDS: [RegExp, string][] = [
  [/Đặt online lần đầu/g, 'Book online lần đầu'], [/nâng lên gel miễn phí/g, 'free upgrade lên gel'], [/kèm phiếu/g, 'kèm coupon'],
  [/nút đặt lịch/g, 'nút Book Now'], [/link đặt lịch/g, 'link book'], [/trang đặt lịch/g, 'trang booking'],
  [/Khi tính tiền hỏi đặt luôn lịch lần sau/g, 'Lúc checkout hỏi book luôn appointment lần sau'],
  [/Khi thanh toán hỏi đặt luôn buổi sau/g, 'Lúc checkout hỏi book luôn buổi sau'], [/Khi về hỏi đặt luôn lịch/g, 'Lúc checkout hỏi book luôn lịch'],
  [/nhắn nhắc/g, 'text nhắc'], [/Nhắn hỏi thăm/g, 'Text hỏi thăm'], [/tiền ưu đãi/g, 'tiền promotion'],
  [/mẫu theo mùa/g, 'design theo mùa'], [/theo mẫu/g, 'theo design'], [/mẫu kéo khách mới/g, 'design kéo khách mới'],
  [/tặng paraffin hoặc vẽ 2 móng/g, 'free paraffin hoặc 2 nail art'], [/1 lần gel tay/g, '1 lần gel mani'],
  [/giảm 10% dịch vụ thêm/g, 'giảm 10% add-on'], [/một dịch vụ nâng cấp/g, 'một upgrade'], [/một dịch vụ nhỏ/g, 'một add-on nhỏ'],
  [/phần tặng thêm/g, 'phần bonus'], [/Khách mua thẻ/g, 'Khách mua gift card'], [/thẻ gửi tới người nhận bằng tin nhắn/g, 'gift card gửi tới người nhận bằng text'],
  [/trả tiền online/g, 'trả online'], [/dễ hiểu hơn điểm/g, 'dễ hiểu hơn points'], [/khách quen/g, 'khách regular'],
  [/đá nóng/g, 'hot stone'], [/tinh dầu/g, 'aromatherapy'], [/cạo vôi/g, 'cleaning'], [/chụp phim/g, 'X-ray'],
  [/tặng 1 lần làm/g, 'tặng 1 lần free'], [/Check-in lần đầu: tặng size lớn/g, 'Lần đầu ghé: free size up'],
  [/10–14h/g, '10am–2pm'], [/11–15h/g, '11am–3pm'], [/14–17h/g, '2–5pm'],
];
function usWording(t: Tpl[]): Tpl[] {
  const w = (x: string) => US_WORDS.reduce((a, [re, to]) => a.replace(re, to), x);
  return t.map(([n, o, y]) => [US_NAMES[n] ?? n, w(o), w(y)]);
}

/** The default rows for one tenant's trade and market. */
export function defaultsFor(industry: string, vnd: boolean): ProgramRow[] {
  const m = moneyFor(vnd);
  const k = String(industry || '').toUpperCase();
  const t: Tpl[] = k === 'NAIL' || k === 'LASH' || k === 'HAIR' ? beautyCore(m, k)
    : k === 'SPA' || k === 'MASSAGE' ? (vnd ? spaRowsVn() : spaRows(m))
    : k === 'DENTAL' ? dentalRows(m)
    : k === 'CAFE' || k === 'BUBBLE_TEA' || k === 'BAKERY' ? foodRows(m, true)
    : k === 'RESTAURANT' || k === 'FAST_FOOD' ? foodRows(m, false)
    : otherRows(m);
  return (vnd ? t : usWording(t)).map(([name, offer, why], i) => ({ id: `p${i + 1}`, name, offer, why, on: true }));
}

export function tradeOf(storedIndustry: unknown, businessType: string | null | undefined): string {
  return resolveIndustry(storedIndustry, businessType);
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Keep a saved config sane; fill the trade's defaults when nothing was saved yet. */
export function programsFor(stored: unknown, trade: string, vnd: boolean): ClientProgramsConfig {
  const o = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const rowsIn = Array.isArray(o.rows) ? o.rows : null;
  const rows: ProgramRow[] = rowsIn
    ? rowsIn.slice(0, 30).map((r, i) => {
      const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
      return { id: str(x.id, 20) || `r${i + 1}`, name: str(x.name, 80), offer: str(x.offer, 300), why: str(x.why, 200), on: x.on !== false };
    }).filter((r) => r.name)
    : defaultsFor(trade, vnd);
  return {
    enabled: o.enabled === true,
    title: str(o.title, 80) || (vnd ? 'Chương trình kéo khách' : 'Promotion kéo khách'),
    intro: str(o.intro, 400) || (vnd
      ? 'Lumio cài đặt và theo dõi từng chương trình; anh/chị chỉ cần đồng ý mức ưu đãi. Các mức dưới đây là ví dụ, đổi theo giá của tiệm.'
      : 'Lumio setup và theo dõi từng chương trình; anh/chị chỉ cần đồng ý mức promotion. Các mức dưới đây là ví dụ, đổi theo giá của tiệm.'),
    rows,
    trade: str(o.trade, 30) || trade,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null,
    updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy : null,
  };
}

/** What the client sees: only when switched on, only the rows ticked on. */
export function viewOf(cfg: ClientProgramsConfig): { title: string; intro: string; rows: { name: string; offer: string; why: string }[] } | null {
  if (!cfg.enabled) return null;
  const rows = cfg.rows.filter((r) => r.on && r.name).map(({ name, offer, why }) => ({ name, offer, why }));
  return rows.length ? { title: cfg.title, intro: cfg.intro, rows } : null;
}
