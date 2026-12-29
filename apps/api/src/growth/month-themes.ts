/**
 * rt503 — EVERY MONTH ITS OWN ANGLES, AND THE HOLIDAYS PLACED BY THEMSELVES.
 *
 * The 15 subjects (content-calendar MONTH_SLOTS) stay fixed; what each one is
 * ABOUT changes month to month, the way the CEO's example reads:
 *   Tháng 1: Câu chuyện tiệm · Gel X · Phân biệt Gel và Acrylic · Mẫu mùa đông …
 *   Tháng 2: Điểm khác biệt · Pedicure · Lợi ích Pedicure · Mẫu Valentine …
 *   Tháng 3: Cam kết chất lượng · Dip Powder · Cách chọn dáng móng · Mẫu mùa xuân …
 * Angles rotate per trade; the season follows the salon's hemisphere
 * (Australia has summer at Christmas); the month's holidays for the salon's
 * market name the seasonal design, the offer ("Valentine Special") and move
 * the offer post to the slot just before the holiday.
 *
 * Pure. Dates of moving holidays are computed (nth weekday) or listed (lunar).
 */
import type { Fam } from './content-plan';
import { VOICE } from './trade-voice';
import type { SlotKey } from './content-calendar';

export type Region = 'US' | 'CA' | 'AU' | 'VN';
export function regionOf(market: string | null | undefined, tz: string | null | undefined): Region {
  if (String(market).toUpperCase() === 'VN') return 'VN';
  if (String(tz ?? '').startsWith('Australia/') || String(market).toUpperCase() === 'AU') return 'AU';
  if (String(market).toUpperCase() === 'CA') return 'CA';
  return 'US';
}

export interface Holiday { date: string; name: string; short: string; big: boolean; /** names the month's design ("Mẫu Valentine"); New Year and Black Friday only name the offer */ design?: boolean }

const pad = (n: number) => String(n).padStart(2, '0');
/** The nth weekday (0 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(y: number, m: number, wd: number, n: number): number {
  if (n > 0) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return 1 + ((wd - first + 7) % 7) + (n - 1) * 7; }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate(); const lastWd = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return lastDay - ((lastWd - wd + 7) % 7);
}
/** Lunar New Year (Tết) and Mid-Autumn, by year. */
const TET: Record<number, string> = { 2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03', 2031: '01-23' };
const MID_AUTUMN: Record<number, string> = { 2026: '09-25', 2027: '09-15', 2028: '10-03', 2029: '09-22', 2030: '09-12', 2031: '10-01' };
const EASTER: Record<number, string> = { 2026: '04-05', 2027: '03-28', 2028: '04-16', 2029: '04-01', 2030: '04-21', 2031: '04-13' };

/** The holidays of one month that sell for a salon in this market. */
export function holidaysOf(month: string, region: Region): Holiday[] {
  const y = Number(month.slice(0, 4)); const m = Number(month.slice(5, 7));
  const out: Holiday[] = [];
  const add = (mm: number, d: number, name: string, short: string, big = true, design = big) => { if (mm === m) out.push({ date: `${y}-${pad(mm)}-${pad(d)}`, name, short, big, design }); };
  const fixed = (md: string | undefined, name: string, short: string, big = true) => { if (md) add(Number(md.slice(0, 2)), Number(md.slice(3, 5)), name, short, big); };
  add(1, 1, 'Năm mới', region === 'VN' ? 'Năm mới' : 'New Year', true, false);
  // Tết leads in Vietnam; elsewhere Valentine leads February and Lunar New Year is mentioned.
  fixed(TET[y], 'Tết Nguyên Đán', region === 'VN' ? 'Tết' : 'Lunar New Year', region === 'VN');
  add(2, 14, 'Valentine', 'Valentine');
  add(3, 8, 'Quốc tế Phụ nữ 8/3', region === 'VN' ? '8/3' : "Women's Day", region === 'VN');
  if (region !== 'VN') fixed(EASTER[y], 'Lễ Phục Sinh', 'Easter', false);
  if (region === 'US' || region === 'CA' || region === 'AU') add(5, nthWeekday(y, 5, 0, 2), 'Ngày của Mẹ', "Mother's Day");
  if (region === 'US' || region === 'CA') add(6, nthWeekday(y, 6, 0, 3), 'Ngày của Cha', "Father's Day", false);
  if (region === 'AU') add(9, nthWeekday(y, 9, 0, 1), 'Ngày của Cha', "Father's Day", false);
  if (region === 'US') add(7, 4, 'Quốc khánh Mỹ', '4th of July', false);
  if (region === 'CA') add(7, 1, 'Canada Day', 'Canada Day', false);
  if (region === 'VN') { fixed(MID_AUTUMN[y], 'Trung Thu', 'Trung Thu', false); add(10, 20, 'Phụ nữ Việt Nam 20/10', '20/10'); add(11, 20, 'Nhà giáo 20/11', '20/11', false); }
  if (region === 'CA') add(10, nthWeekday(y, 10, 1, 2), 'Lễ Tạ Ơn (Canada)', 'Thanksgiving', false);
  if (region !== 'VN') add(10, 31, 'Halloween', 'Halloween');
  if (region === 'US') { const tg = nthWeekday(y, 11, 4, 4); add(11, tg, 'Lễ Tạ Ơn', 'Thanksgiving', true, true); add(11, tg + 1, 'Black Friday', 'Black Friday', true, false); }
  if (region === 'AU' || region === 'CA') add(11, nthWeekday(y, 11, 5, -1), 'Black Friday', 'Black Friday', true, false);
  add(12, 25, 'Giáng sinh', region === 'VN' ? 'Noel' : 'Christmas');
  if (region === 'AU' || region === 'CA') add(12, 26, 'Boxing Day', 'Boxing Day', false);
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Season by hemisphere. */
export function seasonOf(month: string, region: Region): { vi: string; en: string } {
  const m = Number(month.slice(5, 7));
  const north = ['đông', 'đông', 'xuân', 'xuân', 'xuân', 'hè', 'hè', 'hè', 'thu', 'thu', 'thu', 'đông'][m - 1];
  const flip: Record<string, string> = { 'đông': 'hè', 'hè': 'đông', 'xuân': 'thu', 'thu': 'xuân' };
  const vi = region === 'AU' ? flip[north] : north;
  const en: Record<string, string> = { 'đông': 'Winter', 'xuân': 'Spring', 'hè': 'Summer', 'thu': 'Fall' };
  return { vi: `mùa ${vi}`, en: en[vi] };
}

/** Each slot's angle, three (or more) per trade, rotating by month. {svc} = one of the salon's services. */
type Angles = Partial<Record<SlotKey, string[]>>;
const COMMON: Angles = {
  brand: ['Câu chuyện tiệm', 'Điểm khác biệt của tiệm', 'Cách tiệm giữ chất lượng mỗi ngày'],
  team: ['Giới thiệu chủ tiệm', 'Giới thiệu đội ngũ', 'Kỹ năng và kinh nghiệm của đội ngũ'],
  review: ['Trải nghiệm dịch vụ', 'Chất lượng phục vụ', 'Khách hàng thân thiết'],
  new: ['Bộ sưu tập mới', 'Mẫu thiết kế mới', 'Combo dịch vụ'],
  space: ['Không gian tiệm', 'Khu vực {svc}', 'Trải nghiệm thư giãn'],
  book: ['Mời đặt lịch', 'Mời đi cùng bạn bè', 'Mời khách cũ quay lại'],
};
const BY_FAM: Record<Fam, Angles> = {
  nail: {
    tips: ['Phân biệt Gel và Acrylic', 'Lợi ích của Pedicure', 'Cách chọn dáng móng'],
    problem: ['Móng dễ gãy', 'Da chân khô, nứt gót', 'Móng yếu, mỏng'],
    process: ['Vệ sinh dụng cụ', 'Quy trình Pedicure', 'Quy trình {svc}'],
    home: ['Dưỡng móng tại nhà', 'Dưỡng da tay', 'Giữ màu móng lâu'],
    faq: ['Gel giữ được bao lâu?', 'Có cần đặt lịch trước không?', 'Nên làm móng bao lâu một lần?'],
    engage: ['Bình chọn màu móng', 'Chọn mẫu yêu thích', 'Chọn dáng móng'],
    new: ['Bộ màu mới', 'Mẫu thiết kế mới', 'Combo dịch vụ'],
  },
  lash: {
    tips: ['Classic, Hybrid hay Volume?', 'Chọn độ dài mi hợp mắt', 'Nối mi có hại mi thật không?'],
    problem: ['Mi thưa, ngắn', 'Mi rụng sau khi nối', 'Mắt nhạy cảm khi nối mi'],
    process: ['Vệ sinh và an toàn khi nối mi', 'Quy trình nối mi Volume', 'Quy trình dặm mi'],
    home: ['Rửa mặt khi đang nối mi', 'Ngủ sao cho mi bền', 'Chải mi mỗi sáng'],
    faq: ['Nối mi giữ được bao lâu?', 'Bao lâu nên dặm mi?', 'Có cộm mắt không?'],
    engage: ['Bình chọn kiểu mi', 'Mi tự nhiên hay mi đậm?', 'Chọn độ cong mi'],
    new: ['Kiểu mi mới', 'Mi màu theo mùa', 'Combo nối mi và uốn mi'],
  },
  hair: {
    tips: ['Balayage khác nhuộm thường thế nào', 'Chọn kiểu tóc hợp khuôn mặt', 'Phục hồi tóc hư tổn'],
    problem: ['Tóc khô xơ, chẻ ngọn', 'Màu nhuộm nhanh phai', 'Tóc mỏng, xẹp'],
    process: ['Quy trình tư vấn trước khi cắt', 'Quy trình nhuộm balayage', 'Quy trình {svc}'],
    home: ['Gội đúng cách để giữ màu', 'Sấy tóc không hư', 'Dưỡng tóc qua đêm'],
    faq: ['Tẩy có hư tóc không?', 'Màu giữ được bao lâu?', 'Bao lâu nên cắt tỉa một lần?'],
    engage: ['Bình chọn màu tóc', 'Tóc ngắn hay tóc dài?', 'Chọn kiểu cho mùa tới'],
    new: ['Màu tóc của mùa', 'Kiểu cắt mới', 'Combo cắt và phục hồi'],
  },
  spa: {
    tips: ['Da khô, da dầu chăm khác nhau thế nào', 'Lợi ích của tẩy tế bào chết', 'Chọn liệu trình hợp loại da'],
    problem: ['Da khô mùa lạnh', 'Da xỉn màu, mệt mỏi', 'Căng thẳng, mất ngủ'],
    process: ['Vệ sinh phòng và dụng cụ', 'Quy trình chăm sóc da mặt', 'Quy trình {svc}'],
    home: ['Chăm da buổi tối', 'Uống nước và giấc ngủ cho da', 'Dưỡng ẩm đúng cách'],
    faq: ['Liệu trình mất bao lâu?', 'Da nhạy cảm có làm được không?', 'Bao lâu nên làm một lần?'],
    engage: ['Bình chọn liệu trình yêu thích', 'Bạn thư giãn bằng cách nào?', 'Chọn hương tinh dầu'],
    new: ['Liệu trình mới', 'Sản phẩm mới tiệm dùng', 'Gói chăm sóc theo mùa'],
    space: ['Không gian tiệm', 'Phòng trị liệu', 'Trải nghiệm thư giãn'],
  },
  massage: {
    tips: ['Massage Thái, Thụy Điển hay đá nóng?', 'Chọn 60 hay 90 phút', 'Lực tay mạnh hay nhẹ?'],
    problem: ['Đau mỏi vai gáy do ngồi nhiều', 'Căng cơ sau tập luyện', 'Chân mỏi sau ngày dài đứng'],
    process: ['Vệ sinh phòng, khăn và ga mới', 'Một buổi massage diễn ra thế nào', 'Quy trình {svc}'],
    home: ['Giãn cơ vai gáy 5 phút', 'Ngâm chân thư giãn', 'Tư thế ngồi làm việc đúng'],
    faq: ['Có massage cặp đôi không?', 'Nên đặt trước bao lâu?', 'Bao lâu nên massage một lần?'],
    engage: ['Bình chọn liệu trình', 'Bạn mỏi chỗ nào nhất?', 'Đá nóng hay tinh dầu?'],
    new: ['Liệu trình mới', 'Gói massage theo mùa', 'Combo massage và ngâm chân'],
    space: ['Không gian tiệm', 'Phòng massage', 'Trải nghiệm thư giãn'],
  },
  wash: {
    tips: ['Gội dưỡng sinh khác gội thường thế nào', 'Chọn gói 60 hay 90 phút', 'Da đầu dầu, da đầu khô gội khác nhau ra sao'],
    problem: ['Mỏi vai gáy vì ngồi máy tính', 'Đầu nặng sau ngày dài làm việc', 'Tóc bết, da đầu dầu'],
    process: ['Vệ sinh bồn gội và khăn', 'Một buổi gội dưỡng sinh diễn ra thế nào', 'Quy trình {svc}'],
    home: ['Tự massage da đầu 3 phút', 'Gội đầu đúng cách tại nhà', 'Thả lỏng vai gáy ngay tại bàn làm việc'],
    faq: ['Gội dưỡng sinh mất bao lâu?', 'Bao lâu nên gội dưỡng sinh một lần?', 'Có cần đặt lịch trước không?'],
    engage: ['Bạn mỏi chỗ nào nhất hôm nay?', 'Cuối tuần của bạn: gội hay massage body?', 'Chọn mùi thảo dược bạn thích'],
    new: ['Gói gội mới', 'Thảo dược mới tiệm dùng', 'Combo gội và massage body'],
    space: ['Không gian tiệm', 'Góc uống trà sau khi gội', 'Đường vào tiệm'],
  },
  beauty: {
    tips: ['Chọn dịch vụ hợp với bạn', 'Lợi ích của {svc}', 'Chăm sóc đúng cách'],
    problem: ['Vấn đề khách hay gặp nhất', 'Kết quả không giữ được lâu', 'Không biết bắt đầu từ đâu'],
    process: ['Vệ sinh dụng cụ', 'Quy trình {svc}', 'Một buổi tại tiệm'],
    home: ['Chăm sóc tại nhà', 'Giữ kết quả lâu hơn', 'Mẹo nhỏ mỗi ngày'],
    faq: ['Mất bao lâu?', 'Có cần đặt lịch trước không?', 'Bao lâu nên quay lại?'],
    engage: ['Bình chọn mẫu yêu thích', 'Bạn thích kiểu nào?', 'Chọn cho mùa tới'],
    new: ['Dịch vụ mới', 'Mẫu mới của mùa', 'Combo dịch vụ'],
  },
  food: {
    brand: ['Câu chuyện của quán', 'Điều làm quán khác biệt', 'Cam kết nguyên liệu tươi'],
    team: ['Người đứng bếp', 'Đội phục vụ', 'Một ngày trong bếp'],
    review: ['Khách nói gì về món ăn', 'Chất lượng phục vụ', 'Khách quen của quán'],
    new: ['Món mới trong thực đơn', 'Món theo mùa', 'Combo gia đình'],
    space: ['Không gian quán', 'Góc ngồi đẹp nhất quán', 'Bữa tối ấm cúng'],
    book: ['Mời đặt bàn', 'Mời đi cùng bạn bè, gia đình', 'Mời khách cũ quay lại'],
    tips: ['Ăn {svc} đúng điệu', 'Món nào hợp với ai', 'Bí quyết nước dùng'],
    problem: ['Đói mà không biết ăn gì', 'Cần bữa nhanh giờ trưa', 'Tiệc đông người chọn món gì'],
    process: ['Bếp sạch, nguyên liệu tươi', 'Nấu {svc} thế nào', 'Từ bếp ra bàn'],
    home: ['Hâm nóng món mang về đúng cách', 'Bảo quản đồ ăn còn thừa', 'Mẹo ăn ngon hơn'],
    faq: ['Có món chay không?', 'Có nhận đặt tiệc không?', 'Có giao hàng không?'],
    engage: ['Bình chọn món yêu thích', 'Cay hay không cay?', 'Chọn món cho cuối tuần'],
  },
  cafe: {
    brand: ['Câu chuyện của quán', 'Hạt cà phê, lá trà quán chọn', 'Điều làm quán khác biệt'],
    team: ['Gặp barista', 'Một buổi sáng sau quầy', 'Barista pha ly tâm đắc'],
    review: ['Khách quen nói gì', 'Khách ngồi làm việc mỗi sáng', 'Ly khách gọi lại nhiều nhất'],
    new: ['Đồ uống mới', 'Đồ uống theo mùa', 'Combo bánh và đồ uống'],
    space: ['Góc ngồi làm việc có wifi', 'Góc cửa sổ buổi sáng', 'Quán lúc mở cửa'],
    book: ['Order trước, ghé lấy không cần chờ', 'Rủ bạn ghé quán', 'Thẻ tích điểm: ly thứ 10 miễn phí'],
    tips: ['Phân biệt latte, cappuccino, flat white', 'Cà phê phin pha thế nào', 'Chọn độ ngọt, sữa hạt, size'],
    problem: ['Buổi sáng vội, cần ly nhanh', 'Cần chỗ ngồi yên để làm việc', 'Muốn đồ uống ít ngọt'],
    process: ['Pha một ly {svc}', 'Rót sữa, latte art', 'Từ hạt cà phê tới ly'],
    home: ['Bảo quản cà phê mang về', 'Pha cold brew ở nhà', 'Uống cà phê lúc nào là hợp'],
    faq: ['Có wifi, ổ cắm không?', 'Có sữa hạt, ít ngọt không?', 'Có order trước, giao hàng không?'],
    engage: ['Bình chọn đồ uống yêu thích', 'Nóng hay đá?', 'Cà phê hay trà?'],
  },
  bakery: {
    brand: ['Câu chuyện của tiệm bánh', 'Bột, bơ, nguyên liệu tiệm chọn', 'Bánh làm mới mỗi sáng'],
    team: ['Gặp thợ làm bánh', 'Một buổi sáng trong bếp bánh', 'Thợ làm chiếc bánh tâm đắc'],
    review: ['Khách quen nói gì', 'Bánh khách mua lại nhiều nhất', 'Bánh đặt cho dịp đặc biệt'],
    new: ['Bánh mới', 'Bánh theo mùa', 'Hộp quà bánh'],
    space: ['Kệ bánh buổi sáng', 'Mẻ bánh vừa ra lò', 'Quầy bánh lúc mở cửa'],
    book: ['Đặt bánh trước cho dịp lễ', 'Giờ bánh ra lò hôm nay', 'Thẻ tích điểm của tiệm'],
    tips: ['Giữ bánh mềm, giòn được lâu', 'Bánh nào hợp với trà, cà phê', 'Chọn bánh sinh nhật theo số người'],
    problem: ['Cần bữa sáng nhanh', 'Cần bánh sinh nhật gấp', 'Muốn bánh ít ngọt'],
    process: ['Làm {svc}', 'Từ bột tới lò nướng', 'Trang trí một chiếc bánh'],
    home: ['Hâm bánh đúng cách', 'Bảo quản bánh mấy ngày', 'Cắt bánh đẹp'],
    faq: ['Bánh ra lò mấy giờ?', 'Có nhận đặt bánh sinh nhật không?', 'Có bánh ít ngọt, không đường không?'],
    engage: ['Bình chọn bánh yêu thích', 'Ngọt hay mặn?', 'Bánh cho bữa sáng hay bữa xế?'],
  },
  garden: {
    brand: ['Câu chuyện của nhà vườn', 'Điều làm vườn khác biệt', 'Cây khoẻ, chăm kỹ trước khi giao'],
    team: ['Gặp chủ vườn', 'Người chăm cây mỗi ngày', 'Kinh nghiệm tạo dáng của vườn'],
    review: ['Khách nói gì về cây đã mua', 'Cây ở nhà khách sau một năm', 'Khách quen của vườn'],
    new: ['Lô cây mới về', 'Cây vừa tạo dáng xong', 'Cây hợp dịp lễ sắp tới'],
    space: ['Một vòng quanh vườn', 'Góc cây đẹp nhất vườn', 'Vườn buổi sáng'],
    book: ['Mời ghé vườn xem cây', 'Đặt cây làm quà', 'Mời khách cũ mang cây về chăm lại'],
    tips: ['Chọn cây hợp nhà, hợp mệnh', 'Cây nào sống được trong nhà', 'Phân biệt các loại tùng'],
    problem: ['Cây vàng lá, rụng lá', 'Cây úng rễ vì tưới nhiều', 'Cây mất dáng sau vài tháng'],
    process: ['Tỉa dáng {svc}', 'Thay chậu, thay đất', 'Đóng gói cây giao xa an toàn'],
    home: ['Lịch tưới cây theo mùa', 'Bón phân đúng lúc', 'Đặt cây chỗ nào cho đủ nắng'],
    faq: ['Có giao cây tận nơi không?', 'Cây này chăm có khó không?', 'Có nhận chăm, tạo dáng lại cây không?'],
    engage: ['Bình chọn dáng cây đẹp nhất', 'Bạn thích cây to hay cây mini?', 'Đoán tuổi cây này'],
  },
  garden_pro: {
    brand: ['Hành trình một cây từ nơi chọn về tới công trình', 'Vì sao mỗi cây có lai lịch và mã riêng', 'Tiêu chuẩn chọn cây: gốc thân, dáng tán, thích nghi khí hậu'],
    team: ['Gặp chủ vườn', 'Nghệ nhân tỉa dáng', 'Đội khảo sát và cẩu lắp'],
    review: ['Chủ nhà nói gì sau khi trồng', 'Kiến trúc sư chọn cây cho công trình', 'Cây ở công trình sau một năm'],
    new: ['Lô cây mới về', 'Cây vừa thuần khí hậu xong', 'Bộ sưu tập cây VIP'],
    space: ['Một vòng quanh vườn', 'Khu cây VIP của vườn', 'Thưởng trà giữa vườn'],
    book: ['Mời đặt lịch xem cây tại vườn', 'Mời kiến trúc sư nhận hồ sơ cây', 'Khảo sát vị trí trồng trước Tết'],
    tips: ['Chọn dáng cây theo vị trí: cổng, sân, sảnh', 'Dáng trực, dáng hoành, đa thân khác nhau thế nào', 'Đọc số đo cây: cao, vanh gốc, rộng tán'],
    problem: ['Cây lớn trồng xong bị sốc, vàng lá', 'Chọn cây sai tỉ lệ với mặt tiền', 'Sâu bệnh thường gặp trên cây lớn'],
    process: ['Khảo sát vị trí và lối đưa cây vào', 'Cẩu lắp {svc}', 'Trồng, thoát nước và neo cây'],
    home: ['Tưới và bón cho cây lớn sau trồng', 'Cắt tỉa giữ dáng theo mùa', 'Theo dõi cây trong 3 tháng đầu'],
    faq: ['Cây bao nhiêu tuổi, nguồn gốc ở đâu?', 'Thi công, cẩu lắp tính thế nào?', 'Có bảo hành, chăm sóc sau trồng không?'],
    engage: ['Bạn chọn dáng nào cho cổng nhà?', 'Đoán tuổi cây này', 'Tùng đơn thân hay đa thân?'],
  },
  shop: {
    brand: ['Câu chuyện cửa hàng', 'Điều làm cửa hàng khác biệt', 'Cam kết chất lượng'],
    team: ['Gặp chủ cửa hàng', 'Đội ngũ tư vấn', 'Kinh nghiệm của cửa hàng'],
    review: ['Khách nói gì', 'Chất lượng phục vụ', 'Khách quen của cửa hàng'],
    new: ['Hàng mới về', 'Sản phẩm theo mùa', 'Combo, quà tặng'],
    space: ['Không gian cửa hàng', 'Góc trưng bày', 'Một ngày ở cửa hàng'],
    book: ['Mời ghé cửa hàng', 'Gọi hoặc nhắn tin đặt hàng', 'Mời khách cũ quay lại'],
    tips: ['Chọn {svc} thế nào cho đúng', 'Những điều nên biết trước khi mua', 'So sánh các lựa chọn'],
    problem: ['Vấn đề khách hay gặp', 'Mua sai loại, phí tiền', 'Không biết bắt đầu từ đâu'],
    process: ['Cách chuẩn bị {svc}', 'Kiểm tra chất lượng trước khi giao', 'Đóng gói và giao hàng'],
    home: ['Dùng và bảo quản đúng cách', 'Mẹo dùng bền hơn', 'Khi nào nên thay mới'],
    faq: ['Có giao tận nơi không?', 'Có sẵn hàng không?', 'Bảo hành thế nào?'],
    engage: ['Bình chọn sản phẩm yêu thích', 'Bạn chọn cái nào?', 'Chọn cho mùa tới'],
  },
  dental: {
    brand: ['Câu chuyện phòng khám', 'Điều làm phòng khám khác biệt', 'Cam kết an toàn, nhẹ nhàng'],
    team: ['Gặp bác sĩ', 'Đội ngũ trợ thủ và lễ tân', 'Kinh nghiệm của bác sĩ'],
    review: ['Bệnh nhân nói gì', 'Trải nghiệm không đau', 'Bệnh nhân lâu năm'],
    new: ['Thiết bị mới', 'Dịch vụ mới', 'Gói khám gia đình'],
    space: ['Phòng khám sạch sẽ', 'Khu chờ thoải mái', 'Trải nghiệm một lần khám'],
    book: ['Đặt lịch khám', 'Khám cho cả gia đình', 'Nhắc khám định kỳ 6 tháng'],
    tips: ['Đánh răng và dùng chỉ đúng cách', 'Tẩy trắng an toàn', 'Niềng răng: những điều cần biết'],
    problem: ['Ê buốt răng', 'Chảy máu chân răng', 'Răng ố vàng'],
    process: ['Dụng cụ tiệt trùng', 'Một lần lấy cao răng', 'Quy trình {svc}'],
    home: ['Chăm răng cho trẻ', 'Thực phẩm tốt cho răng', 'Chọn bàn chải và kem đánh răng'],
    faq: ['Bao lâu nên khám một lần?', 'Có đau không?', 'Bảo hiểm có trả không?'],
    engage: ['Bạn đánh răng mấy lần một ngày?', 'Bình chọn câu hỏi tuần sau', 'Đố vui về răng'],
  },
};

/** Months since 2000 — the rotation index. */
/**
 * rt571 — A PHỞ / BÚN / HỦ TIẾU SHOP (Pho Anh Vu East Vancouver). The restaurant
 * angles were for any restaurant ("Đói mà không biết ăn gì", "Mời đặt bàn"); a
 * noodle shop sells a broth simmered for hours, is walked into, ordered to go and
 * delivered by app. Its own subjects, month by month.
 */
export type FoodSub = 'noodle';
const NOODLE: Angles = {
  brand: ['Nồi nước dùng ninh nhiều giờ của quán', 'Câu chuyện tô {dish} của quán', 'Điều làm tô {dish} của quán khác biệt'],
  team: ['Người nấu nước dùng của quán', 'Bếp và đội phục vụ giờ trưa', 'Một ngày trong bếp từ sáng sớm'],
  review: ['Khách nói gì về nước dùng', 'Khách quen hay gọi món gì', 'Khách lần đầu ăn {dish} nói gì'],
  new: ['Món ăn kèm: gỏi cuốn, chả giò, cà phê sữa đá', 'Combo cho gia đình', 'Món theo mùa của quán'],
  space: ['Không gian quán giờ trưa', 'Góc ngồi ấm áp ngày mưa lạnh', 'Bàn gia đình cuối tuần'],
  book: ['Mời ghé ăn hoặc order mang về', 'Mời đi cùng gia đình, bạn bè', 'Mời khách cũ quay lại'],
  tips: ['Gọi {dish} như người Việt: tái, nạm, gầu, gân, sách', 'Ăn {dish} đúng điệu: nếm nước dùng trước, rồi mới thêm rau, chanh, tương', 'Rau thơm, giá, chanh, ớt: thêm gì, thêm lúc nào'],
  problem: ['Trời mưa lạnh, cần một tô nóng', 'Giờ trưa ngắn, cần bữa nhanh và no', 'Cả nhà đi ăn, gọi món gì cho đủ'],
  process: ['Một đêm ninh xương: từ nồi nước dùng tới tô {dish}', 'Nước dùng: xương, quế, hồi, gừng và hành nướng', 'Từ bếp ra bàn trong vài phút'],
  home: ['Mang {dish} về: nước dùng để riêng, ăn vẫn ngon', 'Hâm nước dùng mang về đúng cách', 'Order mang về cho cả nhà'],
  faq: ['Có món chay, món gà không?', 'Order mang về, giao qua app được không?', 'Phần nhỏ, phần lớn, thêm topping thế nào?'],
  engage: ['Bạn ăn {dish} với gì: tương đen, tương ớt hay chanh?', 'Tái hay chín, bạn chọn gì?', 'Bình chọn món ăn kèm yêu thích'],
};
const NOODLE_RESULT = ['Tô {dish} vừa ra bàn, còn bốc khói', 'Cận cảnh lúc chan nước dùng', 'Bàn đầy món cho cả nhà'];
/** "phở", "bún bò", "hủ tiếu" — what the shop's bowl is called, from its name and its menu. */
export function noodleDish(texts: string[]): string | null {
  const t = texts.join(' ').toLowerCase();
  const w = (re: string) => new RegExp(`(^|[^\\p{L}])(${re})(?=[^\\p{L}]|$)`, 'u').test(t);
  if (w('phở|phơ|pho')) return 'phở';
  if (/bún bò|bun bo/.test(t)) return 'bún bò';
  if (/hủ tiếu|hu tieu|hủ tíu/.test(t)) return 'hủ tiếu';
  if (/mì quảng|mi quang/.test(t)) return 'mì Quảng';
  if (w('bún|bun')) return 'bún';
  return null;
}

const idx = (month: string) => (Number(month.slice(0, 4)) - 2000) * 12 + Number(month.slice(5, 7)) - 1;

export interface MonthTheme {
  season: { vi: string; en: string };
  holidays: Holiday[];
  /** the month's design line: "Mẫu Valentine", "Mẫu mùa đông" */
  design: string;
  /** the month's offer: "Valentine Special", "Weekday Special" */
  offer: string;
  /** slot → its angle this month */
  /** k: which time this subject comes up this month (0 first, 1 second …) — a repeat gets another angle (rt574) */
  angle: (slot: SlotKey, services: string[], n: number, k?: number) => string | null;
  /** the holiday the offer post should land just before, if any */
  anchor: Holiday | null;
}

export function monthTheme(fam: Fam, month: string, region: Region, defaultOffer: string, dish?: string | null): MonthTheme {
  const season = seasonOf(month, region);
  // rt536: a premium garden sells for homes and buildings — Tết (and its run-up) matters, Noel and Valentine do not.
  const holidays = holidaysOf(month, region).filter((h) => fam !== 'garden_pro' || /Tết|Lunar/.test(h.name));
  const big = holidays.find((h) => h.big) ?? null;
  const designBy = holidays.find((h) => h.big && h.design) ?? null;
  // rt511: the month's look in the trade's own word — Mẫu, Kiểu mi, Kiểu tóc, Liệu trình, Gói thư giãn, Món, Phòng khám.
  const design = `${VOICE[fam].look} ${designBy ? designBy.name : season.vi}`;
  // rt555: a shop in Vietnam reads "Ưu đãi Noel", never "Noel Special"
  const vn = region === 'VN';
  const offer = fam === 'garden_pro' ? (big ? `Khảo sát trước ${big.short}` : 'Mời xem cây tại vườn')
    : big ? (vn ? `Ưu đãi ${big.short}` : `${big.short} Special`)
      : (Number(month.slice(5, 7)) % 3 === 0 ? (vn ? `Ưu đãi ${season.vi}` : `${season.en} Special`) : defaultOffer);
  const i = idx(month);
  const angle = (slot: SlotKey, services: string[], n: number, k = 0): string | null => {
    if (slot === 'hero') return services.length ? services[i % services.length] : null;
    // rt574: the second time a subject comes up in the month it gets another angle (only hero and offer pair a photo with a video)
    if (k > 0 && slot === 'result' && fam !== 'dental' && fam !== 'garden_pro' && !(fam === 'food' && dish)) return `${VOICE[fam].look} khách chọn nhiều nhất tuần này`;
    const noodle = fam === 'food' && !!dish;
    if (noodle && slot === 'result') return NOODLE_RESULT[(i + k) % 3].replace('{dish}', dish!);
    // rt571: a noodle shop's January says its Tết menu is coming (Tết falls in late January or February)
    if (noodle && slot === 'new' && TET[Number(month.slice(0, 4))] && Number(TET[Number(month.slice(0, 4))].slice(0, 2)) - Number(month.slice(5, 7)) === 1) return region === 'VN' ? 'Món đón Tết của quán sắp có' : 'Món đón Tết (Lunar New Year) sắp có';
    if (noodle && NOODLE[slot]?.length) return NOODLE[slot]![(i + k) % NOODLE[slot]!.length].replace(/\{dish\}/g, dish!);
    if (slot === 'result') return fam === 'dental' ? `Phòng khám ${season.vi}` : fam === 'garden_pro' ? ['Công trình đã thi công', 'Cây đã trồng ở cổng biệt thự', 'Sân vườn sau khi trồng cây'][i % 3] : design;
    if (slot === 'offer') return offer;
    const list = BY_FAM[fam][slot] ?? COMMON[slot];
    if (!list?.length) return null;
    const svc = services.length ? services[(i + n) % services.length] : '';
    return list[(i + k) % list.length].replace('{svc}', svc || 'dịch vụ chính');
  };
  return { season, holidays, design, offer, angle, anchor: big };
}
