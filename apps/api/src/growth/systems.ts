/**
 * rt457 — "HỆ THỐNG LUMIO ĐANG CHẠY CHO TIỆM": one row per system the agency
 * runs for the salon, what it is for, whether it is on, and what it brought
 * this month. The point the report makes: Lumio is judged by results of a
 * whole operating system, not by how many posts went out. Pure: the numbers
 * are counted in GrowthService.systemFacts().
 */

export interface SystemFacts {
  booked: number;
  byChannel: Record<string, number>;
  calls: number; callsBooked: number;
  noShow: number;
  salesCents: number | null; tickets: number;
  reviews: number; reviewReplies: number;
  gbpConnected: boolean; mapTop3: { top3: number; of: number; keyword: string; /** rt556: the best rival's count on the same grid */ best?: number; /** rt558: the shop's place when searched at its door */ atShop?: number | null } | null;
  googleAds: boolean; metaAds: boolean;
  websites: number;
  posts: number; postViews: number | null;
  messengerThreads: number; messengerReplies: number;
  customers: number; newProfiles: number;
  sms: number; emails: number;
  depositOn: boolean;
  loyaltyOn: boolean; loyaltyClients: number;
  referralOn: boolean; referred: number;
  giftCards: number; giftCardCents: number;
  staff: number;
  /** rt459: for the rollout steps */
  competitors?: number; ownKeywords?: number; keywordsMeasured?: number; bookableServices?: number;
  /** rt460: bookings whose landing link carried a Google Ads click id */
  googleAdBookings?: number;
  /** rt548: 'VN' → đồng */
  market?: string | null;
}

export type SysState = 'on' | 'off' | 'partial';
export interface SystemRow { key: string; name: string; value: string; state: SysState; result: string; who: 'lumio' | 'none' }

const ch = (f: SystemFacts, ...k: string[]) => k.reduce((n, x) => n + (f.byChannel[x] ?? 0), 0);
import { growthMoney } from './money';
const money = (c: number, market?: string | null) => growthMoney(c, market);

export function buildSystems(f: SystemFacts): SystemRow[] {
  const social = ch(f, 'facebook', 'instagram');
  const online = ch(f, 'gmap', 'facebook', 'instagram', 'messenger', 'zalo', 'website', 'lumiolink', 'online');
  const rows: SystemRow[] = [
    {
      key: 'maps', name: 'Google Maps (tìm tiệm gần đây)', value: 'Giúp khách ở khu vực lân cận tìm thấy tiệm',
      state: f.gbpConnected ? 'on' : 'off',
      result: !f.gbpConnected ? 'Chưa nối hồ sơ Google của tiệm'
        : [`${ch(f, 'gmap')} lịch hẹn từ Google Maps / tìm kiếm`, f.mapTop3 ? `top 3 ở ${f.mapTop3.top3}/${f.mapTop3.of} điểm quanh tiệm (“${f.mapTop3.keyword}”)` : ''].filter(Boolean).join(' · '),
      who: f.gbpConnected ? 'lumio' : 'none',
    },
    { key: 'gads', name: 'Quảng cáo Google', value: 'Tiếp cận người đang có nhu cầu sử dụng dịch vụ', state: f.googleAds ? 'on' : 'off', result: f.googleAds ? 'Đang chạy, số lịch hẹn tính trong Google Maps / tìm kiếm' : 'Chưa chạy', who: f.googleAds ? 'lumio' : 'none' },
    { key: 'meta', name: 'Quảng cáo Facebook & Instagram', value: 'Tạo nhu cầu, giới thiệu dịch vụ và ưu đãi', state: f.metaAds ? 'on' : 'off', result: f.metaAds ? `${social} lịch hẹn từ Facebook / Instagram` : social ? `Chưa chạy quảng cáo · ${social} lịch hẹn từ Facebook / Instagram tự nhiên` : 'Chưa chạy', who: f.metaAds || social ? 'lumio' : 'none' },
    { key: 'web', name: 'Website', value: 'Xây dựng niềm tin, cung cấp thông tin', state: f.websites ? 'on' : 'off', result: f.websites ? `${ch(f, 'website')} lịch hẹn đặt từ website` : 'Website chưa nối với Lumio', who: f.websites ? 'lumio' : 'none' },
    { key: 'content', name: 'Nội dung, thiết kế, video', value: 'Tăng độ nhận diện và thuyết phục khách', state: f.posts ? 'on' : 'off', result: f.posts ? [`${f.postViews !== null ? `${f.postViews.toLocaleString('en-US')} lượt xem` : 'chưa đọc được lượt xem'}`, `${social} lịch hẹn từ mạng xã hội`].join(' · ') : 'Chưa đăng trong tháng', who: f.posts ? 'lumio' : 'none' },
    { key: 'booking', name: 'Đặt lịch online 24/7', value: 'Chuyển người quan tâm thành lịch hẹn', state: online ? 'on' : 'partial', result: `${online} lịch hẹn khách tự đặt online · ${f.booked} lịch hẹn mới tất cả`, who: 'lumio' },
    { key: 'hotline', name: 'Tổng đài AI', value: 'Hạn chế bỏ lỡ cuộc gọi', state: f.calls ? 'on' : 'off', result: f.calls ? `${f.calls} cuộc gọi AI nghe · ${f.callsBooked} thành lịch hẹn` : 'Chưa bật tổng đài AI', who: f.calls ? 'lumio' : 'none' },
    { key: 'chat', name: 'AI trả lời tin nhắn', value: 'Trả lời khách và hỗ trợ đặt lịch', state: f.messengerReplies ? 'on' : f.messengerThreads ? 'partial' : 'off', result: f.messengerReplies ? `${f.messengerThreads} khách nhắn tin · ${f.messengerReplies} tin AI trả lời · ${ch(f, 'messenger')} lịch hẹn` : f.messengerThreads ? `${f.messengerThreads} khách nhắn tin nhưng AI chưa trả lời tin nào: cần bật trả lời tự động` : 'Chưa bật trả lời tin nhắn', who: f.messengerThreads ? 'lumio' : 'none' },
    { key: 'crm', name: 'Sổ khách hàng', value: 'Quản lý thông tin và lịch sử khách hàng', state: f.customers ? 'on' : 'off', result: `${f.customers.toLocaleString('en-US')} khách trong sổ · ${f.newProfiles} khách mới thêm trong tháng`, who: 'lumio' },
    { key: 'sms', name: 'Tin nhắn SMS & email', value: 'Nhắc lịch, chăm sóc và mời khách quay lại', state: f.sms + f.emails ? 'on' : 'off', result: f.sms + f.emails ? `${f.sms} tin SMS · ${f.emails} email đã gửi` : 'Chưa gửi tin nào trong tháng', who: 'lumio' },
    { key: 'deposit', name: 'Đặt cọc', value: 'Hạn chế khách đặt lịch nhưng không đến', state: f.depositOn ? 'on' : 'off', result: f.depositOn ? `Đang bật · ${f.noShow} khách bỏ hẹn quầy xác nhận` : `Chưa bật${f.noShow ? ` · ${f.noShow} khách bỏ hẹn trong tháng` : ''}`, who: 'lumio' },
    { key: 'pos', name: 'Máy tính tiền', value: 'Ghi nhận doanh thu và giao dịch thực tế', state: f.salesCents !== null ? 'on' : 'off', result: f.salesCents !== null ? `${f.tickets} hoá đơn · ${money(f.salesCents, f.market)}` : 'Tiệm chưa tính tiền trên Lumio', who: f.salesCents !== null ? 'lumio' : 'none' },
    { key: 'loyalty', name: 'Tích điểm', value: 'Tăng tỷ lệ khách hàng quay lại', state: f.loyaltyOn ? 'on' : 'off', result: f.loyaltyOn ? `${f.loyaltyClients} khách được cộng hoặc đổi điểm` : 'Chưa bật tích điểm', who: f.loyaltyOn ? 'lumio' : 'none' },
    { key: 'referral', name: 'Giới thiệu bạn bè', value: 'Khuyến khích khách giới thiệu bạn bè', state: f.referralOn ? 'on' : 'off', result: f.referralOn ? `${f.referred} khách mới đến qua giới thiệu` : 'Chưa bật giới thiệu bạn', who: f.referralOn ? 'lumio' : 'none' },
    { key: 'gift', name: 'Thẻ quà tặng', value: 'Tạo thêm cơ hội bán hàng', state: f.giftCards ? 'on' : 'partial', result: f.giftCards ? `${f.giftCards} thẻ bán · ${money(f.giftCardCents, f.market)}` : 'Chưa bán thẻ trong tháng', who: 'lumio' },
    { key: 'reviews', name: 'Đánh giá Google', value: 'Xây dựng uy tín của cửa tiệm', state: f.gbpConnected ? 'on' : 'off', result: f.gbpConnected ? `${f.reviews} đánh giá mới · ${f.reviewReplies} lần trả lời đánh giá` : 'Chưa nối hồ sơ Google', who: f.gbpConnected ? 'lumio' : 'none' },
    { key: 'staff', name: 'Quản lý nhân viên, ca làm', value: 'Quản lý năng lực phục vụ và lịch trống', state: f.staff ? 'on' : 'off', result: f.staff ? `${f.staff} thợ đang nhận khách trên Lumio` : 'Chưa thêm thợ', who: 'lumio' },
  ];
  return rows;
}
