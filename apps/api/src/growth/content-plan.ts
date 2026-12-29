/**
 * rt477 — "KẾ HOẠCH NỘI DUNG THÁNG NÀY": every post of the month, written
 * the way the client asked for it.
 *
 * "khách họ cần biết mỗi bài là nội dung về cái gì theo ngành và bài hay video
 * và bài và video đó cần thể hiện được cái gì có giá trị." So each item says:
 * what kind it is (video, photo set, Google post, website article, message),
 * what it is about — the salon's own services, in its own trade's words —, what
 * it must show on screen, why that is worth something to the person watching,
 * and what number tells whether it worked.
 *
 * The month follows the agency's rollout: the first month fixes the way in
 * (week 1 booking, week 2 past clients, week 3 Google Maps, week 4 one small
 * ad), then getting found, then keeping clients. Where the report found the
 * salon losing the most clients, the plan says so and leans that way.
 *
 * Pure: the service passes the trade, the services clients book most, the city,
 * the phase and the leak; this writes the plan. No prices are invented — a
 * price appears only as "giá từ menu của tiệm".
 */
import type { SeoTrade } from '../public/seo-trade';

export type ItemKind = 'video' | 'photo' | 'carousel' | 'google' | 'web' | 'sms';
export interface PlanItem { kind: ItemKind; channel: string; title: string; show: string[]; value: string; measure: string }
export interface PlanWeek { no: number; from: string; to: string; focus: string; why: string; items: PlanItem[] }
export type Phase = 'nen-tang' | 'tim-thay' | 'giu-khach';
export interface ContentPlan { trade: string; phase: Phase; phaseName: string; phaseWhy: string; lean: string | null; weeks: PlanWeek[] }

export type Fam = 'nail' | 'lash' | 'hair' | 'spa' | 'massage'
  /** rt737: gội đầu dưỡng sinh, head spa */
  | 'wash' | 'beauty' | 'food' | 'dental'
  /** rt535: plant nursery, bonsai, flower garden — sells plants, nobody books a seat */
  | 'garden'
  /** rt537: coffee, tea and boba — a daily drink habit, not a meal */
  | 'cafe'
  /** rt537: a bakery — pastries and cakes, morning and gift orders */
  | 'bakery'
  /** rt536: premium trees sold by project — viewing, survey, crane, planting (Vườn Tùng AKITA) */
  | 'garden_pro'
  /** rt535: any other shop or service outside beauty, food and dental */
  | 'shop';
/** rt535: the families where customers come by call, message or visit — not by appointment. */
export const NO_BOOKING_FAMS: Fam[] = ['garden', 'garden_pro', 'shop'];
/** rt537: the food families — measured by walk-ins and orders, said with a counter's words. */
export const FOOD_FAMS: Fam[] = ['food', 'cafe', 'bakery'];

interface Kit {
  name: string;
  /** the verb a client uses: đặt lịch, đặt bàn */
  book: string;
  /** services to talk about when the menu says nothing */
  svc: [string, string, string];
  /** the close-up that sells this trade */
  close: string;
  /** the steps of one service, as a video shows them */
  steps: string;
  /** what proves the place is clean and safe */
  clean: string;
  /** what a happy client's proof looks like — never a before/after where that would be a medical claim */
  proof: string;
  /** what people ask before they book */
  ask: string;
  /** how long a result lasts / when to come back */
  again: string;
  /** a seasonal or trend subject */
  trend: string;
  /** the place the client sits */
  seat: string;
}

export const KIT: Record<Fam, Kit> = {
  nail: {
    name: 'tiệm nail', book: 'đặt lịch', svc: ['Gel-X', 'Pedicure', 'Dip powder'],
    close: 'cận cảnh bộ móng dưới ánh sáng tự nhiên, thấy rõ form móng, độ bóng và màu thật',
    steps: 'dũa form, làm da, sơn từng lớp, hơ đèn, hoàn thiện',
    clean: 'dụng cụ lấy ra từ túi tiệt trùng, bồn pedicure có lót mới, thợ đeo khẩu trang',
    proof: 'bàn tay khách cầm ly cà phê hoặc điện thoại sau khi làm, kèm một câu khen thật (có sự đồng ý của khách)',
    ask: 'gel hay dip giữ được bao lâu, có hại móng không, bao lâu nên làm lại',
    again: 'giữ đẹp khoảng 2–3 tuần, cách chăm để không bong',
    trend: 'mẫu móng theo mùa (Noel, Tết, mùa hè) làm trên tay khách thật',
    seat: 'ghế làm tay và ghế pedicure',
  },
  lash: {
    name: 'tiệm nối mi', book: 'đặt lịch', svc: ['Nối mi classic', 'Nối mi volume', 'Dặm mi'],
    close: 'cận cảnh mắt khách khi mở mắt, thấy độ dài, độ cong và độ dày của bộ mi',
    steps: 'tư vấn kiểu mi, làm sạch, dán từng sợi, chải mi, khách mở mắt xem kết quả',
    clean: 'giường nằm có khăn mới, nhíp tiệt trùng, keo còn niêm phong',
    proof: 'khách soi gương lần đầu sau khi nối và nói cảm giác nhẹ mắt (có sự đồng ý của khách)',
    ask: 'classic khác volume thế nào, giữ bao lâu, có cộm mắt không',
    again: 'dặm mi sau 2–3 tuần, cách rửa mặt để mi bền',
    trend: 'kiểu mi theo dịp: cưới, tiệc cuối năm, đi du lịch',
    seat: 'giường nối mi',
  },
  hair: {
    name: 'tiệm tóc', book: 'đặt lịch', svc: ['Cắt tóc', 'Nhuộm balayage', 'Uốn'],
    close: 'tóc dưới ánh sáng tự nhiên, xoay đầu để thấy màu và độ bồng thật',
    steps: 'tư vấn kiểu, gội, cắt hoặc pha màu, sấy tạo kiểu, khách xem kết quả',
    clean: 'khăn sạch cho mỗi khách, ghế gội sạch, dụng cụ được lau',
    proof: 'khách xoay ghế lại nhìn gương và nói cảm nhận (có sự đồng ý của khách)',
    ask: 'tẩy có hư tóc không, màu giữ bao lâu, kiểu nào hợp khuôn mặt',
    again: 'màu giữ khoảng 6–8 tuần, cách gội để màu lâu phai',
    trend: 'màu và kiểu tóc đang được hỏi nhiều mùa này',
    seat: 'ghế cắt và ghế gội',
  },
  spa: {
    name: 'spa', book: 'đặt lịch', svc: ['Chăm sóc da mặt', 'Massage body', 'Tẩy tế bào chết'],
    close: 'không gian phòng: ánh đèn dịu, khăn gấp gọn, tinh dầu, không thấy mặt khách nếu khách không muốn',
    steps: 'đón khách, thay đồ, các bước của liệu trình, trà sau buổi',
    clean: 'phòng riêng, khăn và ga mới cho từng khách, sản phẩm có nhãn rõ ràng',
    proof: 'khách thư giãn sau buổi và một câu cảm nhận thật — không hứa kết quả trên da',
    ask: 'liệu trình bao lâu, có phù hợp da nhạy cảm không, cần chuẩn bị gì',
    again: 'nên làm lại sau bao lâu để duy trì, chăm sóc tại nhà giữa hai lần',
    trend: 'liệu trình theo mùa: da khô mùa lạnh, phục hồi sau nắng',
    seat: 'phòng trị liệu',
  },
  massage: {
    name: 'tiệm massage', book: 'đặt lịch', svc: ['Massage body 60 phút', 'Massage chân', 'Đá nóng'],
    close: 'phòng massage: đèn dịu, giường có khăn sạch, đá nóng, tinh dầu — không quay cơ thể khách',
    steps: 'hỏi chỗ đau mỏi, chọn lực tay, vào liệu trình, khách nghỉ và uống trà',
    clean: 'phòng riêng, ga và khăn mới cho từng khách, tay thợ rửa sạch trước buổi',
    proof: 'khách bước ra thư thái và nói một câu thật — không nói chữa bệnh, không hứa hết đau',
    ask: 'nên chọn 60 hay 90 phút, lực tay mạnh hay nhẹ, có massage cho cặp đôi không',
    again: 'nên quay lại mỗi 2–4 tuần nếu ngồi nhiều, căng vai gáy',
    trend: 'quà tặng thẻ massage dịp lễ, massage sau tuần làm việc dài',
    seat: 'giường massage',
  },
  wash: {
    name: 'tiệm gội dưỡng sinh', book: 'đặt lịch', svc: ['Gội đầu dưỡng sinh', 'Gội và massage cổ vai gáy', 'Massage body'],
    close: 'nước chảy qua tóc, bọt thảo dược, tay kỹ thuật viên massage da đầu; góc quay từ phía sau, không thấy rõ mặt khách',
    steps: 'đón khách, chải tóc, gội hai nước, massage đầu và vai gáy, xả ủ, sấy khô, uống trà',
    clean: 'bồn gội được rửa sau mỗi khách, khăn mới cho từng khách, sản phẩm có nhãn rõ ràng',
    proof: 'khách ngồi dậy uống trà và nói một câu thật — không nói chữa bệnh, không hứa hết đau',
    ask: 'gội dưỡng sinh khác gội thường thế nào, mất bao lâu, có massage vai gáy không',
    again: 'nên quay lại sau 1–2 tuần, chăm tóc và da đầu ở nhà giữa hai lần',
    trend: 'gội thư giãn sau giờ làm, thẻ quà tặng mẹ và người thân dịp lễ',
    seat: 'giường gội',
  },
  beauty: {
    name: 'tiệm làm đẹp', book: 'đặt lịch', svc: ['Dịch vụ chính', 'Dịch vụ bán chạy', 'Dịch vụ mới'],
    close: 'kết quả dịch vụ thật dưới ánh sáng tự nhiên',
    steps: 'tư vấn, làm dịch vụ từng bước, khách xem kết quả',
    clean: 'dụng cụ sạch, chỗ ngồi gọn gàng, khăn mới cho từng khách',
    proof: 'khách xem kết quả và nói một câu thật (có sự đồng ý của khách)',
    ask: 'mất bao lâu, giữ được bao lâu, giá từ bao nhiêu',
    again: 'bao lâu nên quay lại, chăm sóc tại nhà',
    trend: 'dịch vụ theo mùa đang được hỏi nhiều',
    seat: 'chỗ làm dịch vụ',
  },
  food: {
    name: 'nhà hàng / quán', book: 'đặt bàn hoặc đặt món', svc: ['Món bán chạy nhất', 'Món đặc trưng', 'Combo'],
    close: 'món vừa ra khỏi bếp: hơi nóng bốc lên, gắp hoặc rưới nước dùng, thấy rõ topping',
    steps: 'nguyên liệu tươi, nấu, bày món, mang ra bàn khách',
    clean: 'bếp gọn sạch, nguyên liệu tươi, người đứng bếp đội mũ đeo găng',
    proof: 'khách ăn miếng đầu và phản ứng thật, bàn đông khách giờ cao điểm (có sự đồng ý của khách)',
    ask: 'món nào nên thử lần đầu, phần ăn lớn cỡ nào, có món chay/không cay không',
    again: 'món theo ngày trong tuần, combo cho gia đình',
    trend: 'món theo mùa, món mùa lạnh, món cho dịp lễ',
    seat: 'bàn ăn',
  },
  cafe: {
    name: 'quán cà phê', book: 'ghé quán hoặc order trước mang đi', svc: ['Đồ uống signature', 'Đồ uống bán chạy', 'Combo bánh và đồ uống'],
    close: 'ly vừa pha xong: rót sữa, lớp crema, đá va vào ly, giọt cà phê phin, hạt trân châu',
    steps: 'chọn hạt hoặc trà, pha, rót, trang trí, đưa ly cho khách',
    clean: 'quầy pha chế gọn sạch, máy pha sạch, ly và dụng cụ ngăn nắp',
    proof: 'khách nhấp ngụm đầu và cười, khách quen ngồi làm việc buổi sáng (có sự đồng ý của khách)',
    ask: 'ly nào nên thử lần đầu, ít ngọt được không, có sữa hạt không, có wifi và ổ cắm không',
    again: 'đồ uống mới theo mùa, thẻ tích điểm, ưu đãi buổi sáng ngày thường',
    trend: 'đồ uống theo mùa: ly nóng mùa lạnh, ly đá mùa nóng, ly theo dịp lễ',
    seat: 'góc ngồi cạnh cửa sổ',
  },
  bakery: {
    name: 'tiệm bánh', book: 'ghé tiệm hoặc đặt bánh trước', svc: ['Bánh bán chạy nhất', 'Bánh mới ra lò', 'Bánh đặt cho dịp lễ, sinh nhật'],
    close: 'mẻ bánh vừa ra lò: lớp vỏ giòn, bẻ đôi thấy ruột, hơi nóng bốc lên',
    steps: 'nhào bột, ủ, nặn, nướng, trang trí, xếp lên kệ',
    clean: 'bếp bánh gọn sạch, người làm bánh đội mũ đeo găng, kệ bánh có nhãn giá',
    proof: 'khách cắn miếng đầu, khách xếp hàng lúc bánh ra lò (có sự đồng ý của khách)',
    ask: 'bánh nào ra lò giờ nào, có đặt bánh sinh nhật không, có bánh ít ngọt không, giữ bánh được mấy ngày',
    again: 'giờ bánh ra lò mỗi ngày, bánh theo mùa, đặt trước cho dịp lễ',
    trend: 'bánh theo mùa và theo dịp lễ: Trung thu, Giáng sinh, Tết, sinh nhật',
    seat: 'kệ bánh',
  },
  garden: {
    name: 'nhà vườn', book: 'gọi, nhắn tin hoặc ghé vườn xem cây', svc: ['Cây tùng, bonsai dáng đẹp', 'Cây cảnh trang trí nhà, văn phòng', 'Chăm sóc, tạo dáng, ship cây'],
    close: 'cận cảnh dáng cây, thân, tán và chậu dưới ánh nắng tự nhiên, thấy rõ cây khoẻ, lá xanh',
    steps: 'chọn cây, tỉa và tạo dáng, thay chậu, bón và tưới, đóng gói giao cho khách',
    clean: 'cây được chăm đều, chậu sạch, lối đi trong vườn gọn gàng, cây có bảng tên và giá',
    proof: 'cây đã đặt tại nhà hoặc văn phòng của khách, kèm một câu khách nói thật (có sự đồng ý của khách)',
    ask: 'cây này hợp đặt trong nhà hay ngoài trời, chăm có khó không, giá bao nhiêu, có giao tận nơi không',
    again: 'lịch tưới, bón phân, tỉa dáng theo mùa và khi nào nên mang cây đi chăm lại',
    trend: 'cây hợp dịp lễ, Tết, tân gia, khai trương và quà tặng theo mùa',
    seat: 'lối đi trong vườn',
  },
  garden_pro: {
    name: 'nhà vườn cây cổ thụ', book: 'đặt lịch xem cây tại vườn hoặc nhắn Zalo xin hồ sơ cây', svc: ['Cây cổ thụ dáng thế', 'Cây thế cổng biệt thự', 'Thi công, cẩu lắp, trồng cây'],
    close: 'cây đứng trọn khung dưới nắng: thân, dáng thế, tầng tán, kèm người đứng cạnh để thấy tỉ lệ; cận vỏ thân và tán lá',
    steps: 'khảo sát vị trí, chọn cây theo dáng và kích thước, cẩu lắp, trồng và neo, bàn giao và hướng dẫn chăm sóc',
    clean: 'cây có mã, số đo và lai lịch; bầu rễ chắc; vườn gọn, mỗi cây có biển thông tin',
    proof: 'cây đã trồng tại cổng biệt thự, sân vườn, sảnh công trình của khách (có sự đồng ý của chủ nhà)',
    ask: 'cây bao nhiêu tuổi, cao và rộng tán bao nhiêu, nguồn gốc ở đâu, có hợp vị trí cổng hay sân không, thi công và bảo hành thế nào',
    again: 'chăm sóc định kỳ sau trồng, cắt tỉa giữ dáng theo mùa',
    trend: 'cây cho công trình hoàn thiện trước Tết, mùa trồng cây và di chuyển cây lớn',
    seat: 'lối dạo giữa các cây trong vườn',
  },
  shop: {
    name: 'cửa hàng', book: 'gọi, nhắn tin hoặc ghé cửa hàng', svc: ['Sản phẩm, dịch vụ chính', 'Sản phẩm bán chạy', 'Hàng mới về'],
    close: 'cận cảnh sản phẩm hoặc dịch vụ chính dưới ánh sáng tự nhiên, thấy rõ chất lượng thật',
    steps: 'khách hỏi nhu cầu, tư vấn, chọn sản phẩm hoặc làm dịch vụ, giao cho khách',
    clean: 'cửa hàng gọn gàng, sản phẩm sắp xếp rõ ràng, có giá',
    proof: 'khách nhận sản phẩm hoặc dịch vụ và nói một câu thật (có sự đồng ý của khách)',
    ask: 'giá bao nhiêu, có sẵn hàng không, có giao tận nơi không, bảo hành thế nào',
    again: 'khi nào nên mua thêm, bảo dưỡng hoặc quay lại',
    trend: 'sản phẩm theo mùa và theo dịp lễ đang được hỏi nhiều',
    seat: 'quầy tư vấn',
  },
  dental: {
    name: 'phòng nha', book: 'đặt lịch hẹn', svc: ['Khám và lấy cao răng', 'Tẩy trắng', 'Niềng răng'],
    close: 'phòng khám sáng sủa, máy móc sạch, bác sĩ giải thích cho khách — không hình ảnh trước–sau trong miệng',
    steps: 'đón khách, khám, bác sĩ giải thích, làm, hẹn lần sau',
    clean: 'dụng cụ trong túi tiệt trùng, ghế được bọc mới, nhân viên đeo găng',
    proof: 'một câu cảm nhận về sự nhẹ nhàng, không đau — không hứa kết quả điều trị',
    ask: 'bao lâu nên khám một lần, có đau không, bảo hiểm có trả không',
    again: 'nhắc khám định kỳ 6 tháng',
    trend: 'chăm sóc răng dịp cuối năm, trước khi hết quyền lợi bảo hiểm',
    seat: 'ghế nha',
  },
};

export function famOf(trade: SeoTrade | string): Fam {
  switch (String(trade).toUpperCase()) {
    case 'NAIL': return 'nail';
    case 'LASH': return 'lash';
    case 'HAIR': return 'hair';
    case 'SPA': return 'spa';
    case 'MASSAGE': return 'massage';
    case 'WASH': return 'wash';
    case 'RESTAURANT': case 'FAST_FOOD': return 'food';
    case 'CAFE': case 'BUBBLE_TEA': return 'cafe';
    case 'BAKERY': return 'bakery';
    case 'DENTAL': return 'dental';
    case 'GARDEN': return 'garden';
    case 'GARDEN_PRO': return 'garden_pro';
    case 'SERVICE': case 'REAL_ESTATE': return 'shop';
    default: return 'beauty';
  }
}

export interface PlanInput {
  trade: SeoTrade | string;
  /** the salon's services, most booked first (names only) */
  services: string[];
  city: string | null;
  phase: Phase;
  /** the step the report found the salon losing most clients at, if any */
  leak: { key: string; label: string } | null;
  /** first day of the month, YYYY-MM-DD */
  monthStart: string;
  daysInMonth: number;
}

const PHASE: Record<Phase, [string, string]> = {
  'nen-tang': ['Tháng nền tảng', 'Khách muốn đến phải đặt được ngay, khách cũ phải được mời lại, Google Maps phải đủ thông tin — rồi mới chạy quảng cáo.'],
  'tim-thay': ['Được tìm thấy nhiều hơn', 'Nền đã xong. Tháng này đưa tiệm đến khách chưa biết tiệm: Google, website, video ngắn.'],
  'giu-khach': ['Giữ khách và tối ưu', 'Khách mới đã đến đều. Tháng này giữ họ quay lại và dồn sức vào dịch vụ đang mang lại nhiều lịch hẹn nhất.'],
};

const pad = (n: number) => String(n).padStart(2, '0');

export function contentPlan(x: PlanInput): ContentPlan {
  const fam = famOf(x.trade);
  const k = KIT[fam];
  const s = [...x.services.filter(Boolean), ...k.svc].slice(0, 3) as [string, string, string];
  const where = x.city ? ` ở ${x.city}` : '';
  const food = FOOD_FAMS.includes(fam);
  const bookSay = food ? 'đặt bàn hoặc đặt món online' : 'đặt lịch online';
  const W = (focus: string, why: string, items: PlanItem[]): Omit<PlanWeek, 'no' | 'from' | 'to'> => ({ focus, why, items });

  const weeks: Omit<PlanWeek, 'no' | 'from' | 'to'>[] = x.phase === 'nen-tang' ? [
    W(`Khách ${k.book} được ngay`, 'Người đã muốn đến mà không biết giá, không thấy nút đặt thì bỏ đi. Tuần này mọi bài đều dẫn thẳng về trang đặt.', [
      { kind: 'video', channel: 'Reels · TikTok', title: `${s[0]} từ đầu đến cuối trong 20 giây`, show: [`Các bước: ${k.steps}`, `Kết quả: ${k.close}`, 'Chữ trên màn hình: tên dịch vụ, thời gian làm, giá từ menu của tiệm', `Cảnh cuối: màn hình ${bookSay} trên điện thoại`], value: `Người xem biết ngay ${s[0]} là gì, mất bao lâu, bao nhiêu tiền và ${k.book} ở đâu — không phải nhắn hỏi.`, measure: `Lượt bấm vào link ${k.book}` },
      { kind: 'carousel', channel: 'Facebook · Instagram', title: `3 dịch vụ được ${food ? 'gọi' : 'đặt'} nhiều nhất: ${s.join(', ')}`, show: ['Mỗi ảnh một dịch vụ, ảnh thật làm tại tiệm', 'Giá "từ" lấy đúng menu của tiệm', `Ảnh cuối: nút ${bookSay}, giờ mở cửa`], value: 'Khách so sánh và chọn được dịch vụ trong vài giây.', measure: `Lượt lưu bài, lượt bấm ${k.book}` },
      { kind: 'google', channel: 'Google Maps', title: `Bài Google: ${bookSay} 24/7`, show: ['Ảnh có sẵn của tiệm hoặc ảnh thiết kế theo màu của tiệm', `Nút "${food ? 'Order/Reserve' : 'Book'}" trỏ về trang đặt của tiệm`], value: 'Người tìm tiệm trên Google bấm đặt luôn, không cần gọi.', measure: 'Lượt bấm đặt từ Google Maps' },
    ]),
    W('Mời khách cũ quay lại', 'Khách cũ là nguồn rẻ nhất. Một tin nhắn đúng lúc thường mang về lịch hẹn ngay trong tuần.', [
      { kind: 'sms', channel: 'Tin nhắn SMS', title: 'Mời khách lâu chưa quay lại', show: ['Gọi tên khách, nhắc dịch vụ lần trước', 'Một lý do để quay lại tuần này (chỗ trống, mẫu mới)', 'Link đặt lại đúng dịch vụ cũ'], value: 'Khách thấy tiệm nhớ mình, đặt lại bằng một chạm.', measure: 'Số khách cũ đặt lại trong 7 ngày' },
      { kind: 'photo', channel: 'Facebook · Instagram', title: `Khách thật: ${s[0]}`, show: [k.proof, `Ghi rõ tên dịch vụ: ${s[0]}`], value: 'Bằng chứng thật từ người giống mình — đáng tin hơn mọi lời quảng cáo.', measure: 'Bình luận, lượt chia sẻ' },
      { kind: 'video', channel: 'Reels · TikTok', title: `Giữ ${food ? 'món mang về ngon như tại quán' : `${s[0]} đẹp lâu`}`, show: [`Mẹo thật từ ${food ? 'đầu bếp' : 'thợ'}: ${k.again}`, 'Người nói là người của tiệm, nói ngắn, nhìn vào máy'], value: 'Khách cũ thấy tiệm quan tâm sau khi về, và nhớ đến lúc cần quay lại.', measure: 'Lượt xem hết video' },
    ]),
    W('Google Maps đủ và đẹp', `Khách quanh tiệm chọn trên bản đồ: ai có ảnh thật, đánh giá mới và trả lời đầy đủ thì được chọn${where}.`, [
      { kind: 'google', channel: 'Google Maps', title: 'Ảnh của tiệm lên Google Maps', show: ['Chọn ảnh rõ nhất đang có trên trang và trong kho của tiệm', 'Thợ gửi thêm ảnh vừa làm qua mã QR ở quầy (không bắt buộc)', 'Đặt tên ảnh theo dịch vụ để Google hiểu'], value: 'Khách yên tâm trước khi đến và tìm thấy tiệm dễ dàng.', measure: 'Lượt xem ảnh, lượt chỉ đường' },
      { kind: 'video', channel: 'Reels · Google Maps', title: food ? 'Bếp sạch, nguyên liệu tươi' : 'Vệ sinh và dụng cụ', show: [k.clean, 'Quay thật, không dàn dựng'], value: 'Trả lời nỗi lo lớn nhất của khách mới trước khi họ phải hỏi.', measure: 'Lượt xem, câu hỏi về vệ sinh giảm' },
      { kind: 'google', channel: 'Google Maps', title: `Bài Google: ${s[1]}${where}`, show: [`Ảnh ${s[1]} có sẵn, hoặc ảnh thiết kế`, 'Giá từ menu của tiệm, thời gian làm', 'Nút đặt'], value: `Tiệm hiện khi khách tìm "${s[1]}${x.city ? ' ' + x.city : ' near me'}".`, measure: 'Lượt hiển thị trên Maps, lượt gọi' },
    ]),
    W('Quảng cáo nhỏ cho 1 dịch vụ', `Nền đã sẵn sàng. Chạy một quảng cáo nhỏ cho ${s[0]} để đo xem tiền bỏ ra mang về bao nhiêu lịch hẹn.`, [
      { kind: 'video', channel: 'Quảng cáo Facebook · Instagram', title: `Quảng cáo 15 giây: ${s[0]}`, show: [`3 giây đầu: ${k.close}`, 'Giá từ menu, khu vực của tiệm', 'Lý do đặt tuần này: khung giờ còn trống', `Nút ${k.book}`], value: 'Người quanh tiệm chưa biết tiệm thấy kết quả thật và đặt luôn.', measure: 'Số lịch hẹn từ quảng cáo, giá mỗi lịch hẹn' },
      { kind: 'photo', channel: 'Facebook · Instagram · Story', title: 'Còn chỗ tuần này', show: ['Các khung giờ còn trống thật (lấy từ lịch của tiệm)', `${s[0]} hoặc ${s[1]}`, `Link ${k.book}`], value: 'Khách thấy chỗ trống cụ thể, quyết định nhanh.', measure: 'Lịch hẹn vào khung giờ vắng' },
      { kind: 'web', channel: 'Website', title: `${s[0]}${where}: giá, thời gian, cách chăm sóc`, show: ['Trả lời đúng câu khách hay hỏi: ' + k.ask, 'Ảnh có sẵn của tiệm, giá từ menu', 'Nút đặt ở đầu và cuối bài'], value: 'Google và các trợ lý AI đọc được tiệm làm gì, giá bao nhiêu, để giới thiệu tiệm.', measure: 'Lượt vào bài từ Google' },
    ]),
  ] : x.phase === 'tim-thay' ? [
    W('Mẫu mới, xu hướng', 'Khách mới tìm cảm hứng trước khi tìm tiệm. Nội dung xu hướng làm trên khách thật kéo người chưa biết tiệm.', [
      { kind: 'video', channel: 'Reels · TikTok', title: `Xu hướng: ${k.trend}`, show: [k.close, 'Làm trên khách thật tại tiệm, ghi tên dịch vụ', 'Câu cuối: "đặt mẫu này" kèm link'], value: 'Người đang tìm ý tưởng thấy tiệm làm được đúng thứ họ muốn.', measure: 'Lượt xem, lượt theo dõi mới' },
      { kind: 'web', channel: 'Website', title: `${s[1]}${where}`, show: ['Trả lời: ' + k.ask, 'Ảnh có sẵn của tiệm, giá từ menu'], value: 'Tiệm có mặt khi khách gõ tìm trên Google và hỏi AI.', measure: 'Lượt hiển thị trên Google Search' },
      { kind: 'google', channel: 'Google Maps', title: 'Ảnh mới mỗi tuần', show: ['Ảnh thợ gửi qua mã QR ở quầy', 'Chưa có ảnh mới thì dùng ảnh có sẵn chưa đăng'], value: 'Hồ sơ sống động, Google ưu tiên hiện.', measure: 'Lượt xem hồ sơ' },
    ]),
    W('Giải đáp trước khi đặt', 'Mỗi câu hỏi chưa được trả lời là một khách chưa đặt.', [
      { kind: 'video', channel: 'Reels · TikTok', title: `Hỏi thật đáp thật: ${k.ask}`, show: ['Người của tiệm trả lời, nhìn vào máy, dưới 30 giây', 'Chữ trên màn hình cho người xem không bật tiếng'], value: 'Khách bớt lo, tin tiệm hiểu nghề.', measure: 'Bình luận hỏi thêm, tin nhắn' },
      { kind: 'carousel', channel: 'Facebook · Instagram', title: `So sánh: ${s[0]} và ${s[1]}`, show: ['Khác nhau ở đâu, hợp với ai, giữ bao lâu', 'Giá từ menu'], value: 'Khách chọn đúng dịch vụ, không phải nhắn hỏi.', measure: 'Lượt lưu bài' },
      { kind: 'web', channel: 'Website', title: `Câu hỏi thường gặp về ${s[0]}`, show: ['Mỗi câu một đoạn ngắn, trả lời thẳng'], value: 'AI và Google trích câu trả lời của tiệm.', measure: 'Lượt vào bài' },
    ]),
    W('Người làm ra kết quả', 'Khách đặt vì tin người làm. Giới thiệu thợ thật giúp khách chọn và quay lại đúng người.', [
      { kind: 'video', channel: 'Reels · TikTok', title: food ? 'Đầu bếp và món tâm đắc' : 'Gặp thợ của tiệm', show: [food ? 'Đầu bếp nấu món mình tâm đắc nhất' : 'Thợ làm dịch vụ mình giỏi nhất', 'Một câu giới thiệu ngắn, tên thật'], value: 'Khách có lý do chọn tiệm và hỏi đúng người khi đặt.', measure: `Lượt ${k.book} theo tên ${food ? 'món' : 'thợ'}` },
      { kind: 'photo', channel: 'Facebook · Instagram', title: `Khách thật: ${s[2]}`, show: [k.proof], value: 'Bằng chứng cho dịch vụ thứ ba, mở rộng lựa chọn.', measure: 'Bình luận' },
      { kind: 'google', channel: 'Google Maps', title: 'Trả lời mọi đánh giá trong ngày', show: ['Cảm ơn bằng tên, nhắc dịch vụ khách đã làm', 'Đánh giá chưa tốt: xin lỗi, mời liên hệ'], value: 'Người đọc đánh giá thấy tiệm có trách nhiệm.', measure: 'Điểm sao, số đánh giá mới' },
    ]),
    W('Quảng cáo theo kết quả', 'Dồn tiền vào mẫu quảng cáo đã ra nhiều lịch hẹn nhất tháng trước.', [
      { kind: 'video', channel: 'Quảng cáo Facebook · Instagram', title: `Quảng cáo: ${s[0]} — mẫu đang hiệu quả nhất`, show: [`3 giây đầu: ${k.close}`, 'Giá từ menu, khu vực', `Nút ${k.book}`], value: 'Mỗi đồng quảng cáo đi vào thứ đã chứng minh ra khách.', measure: 'Giá mỗi lịch hẹn' },
      { kind: 'web', channel: 'Website', title: `${s[2]}${where}`, show: ['Ảnh có sẵn của tiệm, giá, thời gian'], value: 'Thêm một cửa vào từ Google.', measure: 'Lượt vào bài' },
    ]),
  ] : [
    W('Nhắc khách đến hạn quay lại', 'Khách cũ đến hạn làm lại là lịch hẹn dễ nhất.', [
      { kind: 'sms', channel: 'Tin nhắn SMS', title: `Đến hạn: ${k.again}`, show: ['Tên khách, dịch vụ và ngày làm lần trước', 'Link đặt lại đúng dịch vụ, đúng người làm'], value: 'Khách quay lại đúng nhịp, không phải nhớ.', measure: 'Tỉ lệ khách quay lại' },
      { kind: 'video', channel: 'Reels', title: `Chăm sóc sau ${s[0]}`, show: [k.again], value: 'Nhắc khéo đến lúc quay lại.', measure: 'Lượt xem hết' },
    ]),
    W('Tích điểm và giới thiệu bạn', 'Cho khách lý do quay lại và lý do rủ bạn.', [
      { kind: 'carousel', channel: 'Facebook · Instagram', title: 'Tích điểm: đến 5 lần được quà', show: ['Cách tích điểm bằng số điện thoại', 'Quà cụ thể của tiệm'], value: 'Khách biết mình được gì khi quay lại.', measure: 'Số khách có điểm' },
      { kind: 'photo', channel: 'Story', title: 'Rủ bạn cùng đến', show: [food ? 'Bàn hai người, món chia sẻ' : `Hai bạn cùng làm ${s[1]}`, 'Ưu đãi giới thiệu của tiệm'], value: 'Khách cũ mang khách mới đến.', measure: 'Khách mới do giới thiệu' },
    ]),
    W('Mùa và dịp lễ', 'Đặt trước cho dịp sắp tới để lấp lịch sớm.', [
      { kind: 'video', channel: 'Reels · TikTok', title: k.trend, show: [k.close, 'Ngày lễ, khung giờ còn trống'], value: 'Khách đặt sớm cho dịp lễ.', measure: 'Lịch hẹn đặt trước' },
      { kind: 'google', channel: 'Google Maps', title: 'Giờ mở cửa dịp lễ', show: ['Giờ mở cửa chính xác ngày lễ'], value: 'Khách không đến khi tiệm đóng cửa.', measure: 'Lượt chỉ đường ngày lễ' },
    ]),
    W('Dồn sức vào dịch vụ hiệu quả nhất', `Dịch vụ mang lại nhiều lịch hẹn nhất (${s[0]}) được thêm bài và quảng cáo.`, [
      { kind: 'video', channel: 'Reels · Quảng cáo', title: `${s[0]} — phiên bản mới`, show: [k.close, k.proof], value: 'Giữ đà cho dịch vụ đang bán chạy.', measure: 'Lịch hẹn của dịch vụ này' },
      { kind: 'web', channel: 'Website', title: `${s[0]}${where}: cập nhật giá và hình`, show: ['Ảnh mới, giá mới từ menu'], value: 'Thông tin luôn đúng cho Google và AI.', measure: 'Lượt vào bài' },
    ]),
  ];

  // Leaning towards the step where the salon loses the most clients.
  let lean: string | null = null;
  if (x.leak) {
    const L: Record<string, string> = {
      views: 'Ít người thấy tiệm: mỗi tuần thêm ảnh thật và bài Google, ưu tiên bài website theo từ khoá khu vực.',
      clicks: 'Người thấy nhưng ít bấm: ảnh bìa và 3 giây đầu mỗi video phải là kết quả đẹp nhất của tiệm, có giá từ menu.',
      web: 'Vào website nhưng không đặt: mỗi bài website có nút đặt ở đầu và cuối, ghi rõ giá và thời gian.',
      chat: 'Nhắn tin nhưng không đặt: mỗi bài kèm link đặt, tin nhắn được trả lời trong 5 phút.',
      noshow: 'Đặt nhưng không đến: thêm tin nhắc lịch và nói rõ chính sách giữ chỗ.',
      return: 'Đến nhưng không quay lại: tin nhắn mời khách cũ là việc quan trọng nhất tháng; bài nào cũng nhắc khách tích điểm và đặt lại.',
      profit: 'Doanh thu tăng nhưng lời giảm: bớt bài giảm giá sâu, dồn nội dung vào dịch vụ có lời.',
    };
    lean = L[x.leak.key] ?? `Tháng này dồn sức vào bước "${x.leak.label}".`;
  }

  const ranges: [number, number][] = [[1, 7], [8, 14], [15, 21], [22, x.daysInMonth]];
  const m = x.monthStart.slice(0, 8);
  return {
    trade: k.name, phase: x.phase, phaseName: PHASE[x.phase][0], phaseWhy: PHASE[x.phase][1], lean,
    weeks: weeks.slice(0, 4).map((w, i) => ({ no: i + 1, from: `${m}${pad(ranges[i][0])}`, to: `${m}${pad(ranges[i][1])}`, ...w })),
  };
}

/** The phase from how far the 8 rollout steps have got. */
export function phaseOf(steps: { no: number; status: string }[]): Phase {
  const done = new Set(steps.filter((s) => s.status === 'done').map((s) => s.no));
  // Steps 2 (Maps), 3 (Review), 4 (Photos), 6 (Booking) are the foundation.
  if (![2, 3, 4, 6].every((n) => done.has(n))) return 'nen-tang';
  if (!done.has(7) || !done.has(5)) return 'tim-thay';
  return 'giu-khach';
}
