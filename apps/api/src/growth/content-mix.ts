/**
 * rt461 — "CƠ CẤU NỘI DUNG": what the salon's posts are made of, in the words
 * of its own trade, and how a generic post becomes one that brings a booking.
 * Lumio makes content to fill appointments, not to hit a post count. The
 * shares are a starting point to test, adjusted per salon from its results.
 * Captions are written in the language the salon's customers read.
 */
import type { SeoTrade } from '../public/seo-trade';

export interface MixPillar { label: string; detail: string; pct: number; color: string }
export interface MixSwap { generic: string; better: string }
export interface ContentMix { trade: string; pillars: MixPillar[]; swaps: MixSwap[]; note: string }

const COLORS = ['#2563eb', '#0891b2', '#16a34a', '#d97706', '#9333ea'];
const PCT = [35, 25, 20, 15, 5];

type Family = 'nail' | 'lash' | 'hair' | 'spa' | 'massage' | 'wash' | 'beauty' | 'restaurant' | 'cafe' | 'bakery' | 'boba' | 'dental' | 'garden' | 'garden_pro' | 'shop';

function familyOf(trade: SeoTrade): Family {
  switch (trade) {
    case 'NAIL': return 'nail';
    case 'LASH': return 'lash';
    case 'HAIR': return 'hair';
    case 'SPA': return 'spa';
    case 'MASSAGE': return 'massage';
    case 'WASH': return 'wash';
    case 'RESTAURANT': case 'FAST_FOOD': return 'restaurant';
    case 'CAFE': return 'cafe';
    case 'BAKERY': return 'bakery';
    case 'BUBBLE_TEA': return 'boba';
    case 'DENTAL': return 'dental';
    case 'GARDEN': return 'garden';
    case 'GARDEN_PRO': return 'garden_pro';
    case 'SERVICE': case 'REAL_ESTATE': return 'shop';
    default: return 'beauty';
  }
}

const NAME: Record<Family, string> = {
  nail: 'tiệm nail', lash: 'tiệm nối mi', hair: 'tiệm tóc', spa: 'spa', massage: 'tiệm massage', wash: 'tiệm gội dưỡng sinh', beauty: 'tiệm làm đẹp',
  restaurant: 'nhà hàng', cafe: 'quán cà phê', bakery: 'tiệm bánh', boba: 'quán trà sữa', dental: 'phòng nha',
  garden: 'nhà vườn cây cảnh', garden_pro: 'nhà vườn cây cổ thụ, bán theo công trình', shop: 'cửa hàng',
};

/** [label, detail] for the 5 pillars, in the trade's own words. */
const PILLARS: Record<Family, [string, string][]> = {
  nail: [
    ['Bộ nail thật vừa làm tại tiệm', 'Ảnh, video cận tay: đúng màu, đúng form, ghi tên dịch vụ (gel-X, dip, acrylic, ombre)'],
    ['Khách thật và không gian tiệm', 'Trước–sau, khách ngồi ghế pedicure, lời khen của khách, góc tiệm sạch sẽ'],
    ['Dịch vụ và giải đáp', 'Gel hay dip giữ được bao lâu, có hại móng không, bao lâu làm lại, giá từ bao nhiêu'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Còn 3 chỗ chiều nay, ưu đãi khung giờ vắng, mẫu theo mùa'],
    ['Thợ, câu chuyện tiệm, dịp lễ', 'Giới thiệu thợ, tay nghề, ngày lễ (chỉ một phần nhỏ)'],
  ],
  lash: [
    ['Bộ mi thật vừa nối', 'Cận mắt, ghi rõ classic, hybrid hay volume, độ dài, độ cong'],
    ['Khách thật: trước–sau', 'Mắt trước và sau, khách kể cảm giác nhẹ mắt, không cộm'],
    ['Dịch vụ và giải đáp', 'Classic khác volume thế nào, giữ bao lâu, chăm mi sau khi nối, dặm mi'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Chỗ trống tuần này, dặm mi trong 3 tuần, mi cho dịp đặc biệt'],
    ['Thợ, câu chuyện tiệm, dịp lễ', 'Chứng chỉ, keo dùng, quy trình vệ sinh'],
  ],
  hair: [
    ['Kiểu tóc, màu tóc thật vừa làm', 'Ảnh dưới ánh sáng tự nhiên, ghi kỹ thuật: balayage, highlight, uốn, cắt layer'],
    ['Khách thật: trước–sau', 'Tóc trước và sau, khách nói về độ dễ chăm, độ giữ màu'],
    ['Dịch vụ và giải đáp', 'Tẩy có hư tóc không, màu giữ bao lâu, nên cắt kiểu gì với khuôn mặt'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Lịch trống của stylist, gội sấy nhanh trước sự kiện'],
    ['Stylist, câu chuyện tiệm, dịp lễ', 'Giới thiệu stylist, sản phẩm tiệm dùng'],
  ],
  spa: [
    ['Liệu trình thật tại spa', 'Phòng trị liệu, bước chăm da, sản phẩm thật, kết quả da sau buổi làm'],
    ['Khách thật và không gian thư giãn', 'Khách kể cảm nhận, phòng yên tĩnh, trà sau liệu trình'],
    ['Dịch vụ và giải đáp', 'Facial nào hợp da dầu, bao lâu làm một lần, khác gì tự chăm ở nhà'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Chỗ trống cuối tuần, gói đôi, quà tặng theo mùa'],
    ['Chuyên viên, câu chuyện spa, dịp lễ', 'Chứng chỉ, quy trình vệ sinh'],
  ],
  massage: [
    ['Liệu trình massage thật', 'Phòng, đá nóng, tinh dầu, động tác chính (không quay mặt khách)'],
    ['Khách thật và cảm nhận', 'Khách kể cảm giác nhẹ người sau buổi, không gian yên tĩnh; không nói chữa bệnh'],
    ['Dịch vụ và giải đáp', 'Deep tissue khác Swedish thế nào, 60 hay 90 phút, foot massage có gì'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Còn chỗ sau giờ làm, massage đôi, thẻ quà tặng'],
    ['Thợ, câu chuyện tiệm, dịp lễ', 'Kinh nghiệm thợ, quy trình vệ sinh'],
  ],
  wash: [
    ['Buổi gội thật tại tiệm', 'Nước chảy, bọt thảo dược, tay massage da đầu, ghi tên gói và thời gian'],
    ['Khách thật và không gian', 'Khách kể cảm giác nhẹ đầu sau buổi, góc uống trà, giường gội'],
    ['Dịch vụ và giải đáp', 'Gội dưỡng sinh khác gội thường thế nào, gói 60 hay 90 phút, bao lâu nên quay lại'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Còn chỗ buổi trưa và sau giờ làm, combo gội và massage, thẻ quà tặng'],
    ['Kỹ thuật viên, câu chuyện tiệm, dịp lễ', 'Kinh nghiệm kỹ thuật viên, vệ sinh bồn gội và khăn, Tết, 8/3, 20/10'],
  ],
  beauty: [
    ['Kết quả dịch vụ thật tại tiệm', 'Ảnh, video thật của dịch vụ vừa làm, ghi rõ tên dịch vụ'],
    ['Khách thật và không gian tiệm', 'Trước–sau, cảm nhận của khách, góc tiệm'],
    ['Dịch vụ và giải đáp', 'Câu khách hay hỏi: giữ bao lâu, giá từ bao nhiêu, ai nên làm'],
    ['Giờ còn trống và lý do đặt hôm nay', 'Chỗ trống, ưu đãi khung giờ vắng'],
    ['Thợ, câu chuyện tiệm, dịp lễ', 'Giới thiệu đội ngũ, dịp lễ'],
  ],
  restaurant: [
    ['Món ăn thật vừa ra bếp', 'Cận món, khói nóng, nước dùng, ghi tên món và giá'],
    ['Không gian và khách ăn thật', 'Bàn đông khách, gia đình ăn tối, lời khen trên Google'],
    ['Thực đơn và giải đáp', 'Món đặc trưng, món chay, độ cay, phần ăn cho mấy người'],
    ['Bàn trống và lý do ghé hôm nay', 'Set trưa, giờ vắng có ưu đãi, đặt bàn cuối tuần, món theo mùa'],
    ['Bếp, chủ quán, dịp lễ', 'Câu chuyện bếp, nguyên liệu, dịp lễ'],
  ],
  cafe: [
    ['Đồ uống thật vừa pha', 'Cận ly, latte art, cà phê phin, ghi tên và giá'],
    ['Không gian và khách thật', 'Góc ngồi làm việc, nắng buổi sáng, khách quen'],
    ['Thực đơn và giải đáp', 'Hạt gì, độ ngọt, đồ uống không caffeine, bánh ăn kèm'],
    ['Lý do ghé hôm nay', 'Combo sáng, giờ vắng, đồ uống theo mùa'],
    ['Barista, câu chuyện quán, dịp lễ', 'Nguồn hạt, barista'],
  ],
  bakery: [
    ['Bánh thật vừa ra lò', 'Cận vỏ bánh, lát cắt, ghi tên và giá'],
    ['Khách thật và cửa hàng', 'Khách xếp hàng, bánh cho tiệc, lời khen'],
    ['Sản phẩm và giải đáp', 'Bánh nào bán chạy, đặt bánh sinh nhật trước mấy ngày, bảo quản'],
    ['Lý do ghé hôm nay', 'Mẻ bánh mới lúc mấy giờ, bánh theo mùa, đặt trước cho lễ'],
    ['Thợ bánh, câu chuyện tiệm, dịp lễ', 'Công thức, nguyên liệu'],
  ],
  boba: [
    ['Ly trà sữa thật vừa làm', 'Cận ly, trân châu, lớp kem, ghi tên và giá'],
    ['Khách thật và quán', 'Khách check-in, nhóm bạn, lời khen'],
    ['Thực đơn và giải đáp', 'Độ ngọt, topping, món ít đường, món mới'],
    ['Lý do ghé hôm nay', 'Giờ vàng, mua 2 tặng 1, món theo mùa'],
    ['Quán và dịp lễ', 'Câu chuyện quán, dịp lễ'],
  ],
  garden: [
    ['Cây thật đang có ở vườn', 'Cận dáng cây, thân, tán, chậu dưới nắng; ghi tên cây, tuổi cây, kích thước, giá'],
    ['Khách thật và cây tại nhà khách', 'Cây đã giao đặt ở nhà, văn phòng, quán của khách; lời khách nói về cây'],
    ['Kiến thức chăm cây và giải đáp', 'Tưới bao nhiêu, đặt chỗ nào đủ nắng, vì sao cây vàng lá, có giao xa không'],
    ['Lý do liên hệ hôm nay', 'Lô cây mới về, cây hợp dịp lễ, Tết, tân gia, khai trương; nhắn Zalo xin ảnh và giá'],
    ['Chủ vườn, câu chuyện vườn, tay nghề tạo dáng', 'Người chăm cây, quy trình tỉa, uốn, thay chậu'],
  ],
  garden_pro: [
    ['Hồ sơ từng cây', 'Mã cây, cao, vanh gốc, rộng tán, dáng thế, nơi chọn ở Nhật; video đi quanh cây có người đứng cạnh'],
    ['Công trình đã thi công', 'Cổng biệt thự, sân Zen, sảnh toà nhà: trước và sau, chủ nhà hoặc kiến trúc sư nói về cây'],
    ['Kiến thức cho chủ nhà và kiến trúc sư', 'Chọn dáng theo vị trí, đọc số đo cây, phối với hồ Koi, phòng sâu bệnh, chăm cây lớn sau trồng'],
    ['Lý do đặt lịch xem cây', 'Lô cây mới về, cây VIP, khảo sát trước Tết; mời thưởng trà tại vườn, nhận hồ sơ cây qua Zalo'],
    ['Hành trình và tay nghề', 'Chọn cây ở Nhật, thuần khí hậu, vận chuyển, cẩu lắp; nghệ nhân và đội thi công'],
  ],
  shop: [
    ['Sản phẩm, dịch vụ thật đang có', 'Ảnh, video thật, ghi tên và giá'],
    ['Khách thật nhận hàng', 'Khách nhận sản phẩm, lời khen, ảnh khách gửi lại'],
    ['Sản phẩm và giải đáp', 'Chọn loại nào, dùng thế nào, giao hàng, bảo hành'],
    ['Lý do liên hệ hôm nay', 'Hàng mới về, quà theo dịp, ưu đãi đang có'],
    ['Đội ngũ, câu chuyện cửa hàng', 'Người tư vấn, cách làm việc'],
  ],
  dental: [
    ['Kết quả điều trị thật (có đồng ý của khách)', 'Trước–sau tẩy trắng, niềng, trám'],
    ['Khách thật và phòng khám', 'Cảm nhận của bệnh nhân, phòng khám sạch'],
    ['Dịch vụ và giải đáp', 'Bao lâu cạo vôi một lần, bảo hiểm, đau không'],
    ['Lịch trống và lý do đặt hôm nay', 'Lịch khám tuần này, ưu đãi khám lần đầu'],
    ['Bác sĩ, câu chuyện phòng khám', 'Giới thiệu bác sĩ'],
  ],
};

/** Generic post → post that brings a booking, in the customers' language. */
const SWAPS_EN: Partial<Record<Family, [string, string][]>> = {
  nail: [
    ['Good Morning', '3 openings this afternoon – book your gel mani'],
    ['Happy Monday', 'Monday reset: pedicure + paraffin, book in one tap'],
    ['Happy weekend', 'Get your nails weekend-ready – Saturday spots left'],
    ['A stock nail design photo', 'Fresh ombre set done today at our salon'],
    ['“Visit our salon”', 'Why clients come back to us for dip powder'],
    ['A discount every week', '$5 off gel mani, Tue–Wed before 2pm only'],
  ],
  lash: [
    ['Good Morning', '2 lash spots left today – classic or hybrid'],
    ['Happy Monday', 'Start the week with a 3-week lash fill'],
    ['Happy weekend', 'Weekend-ready lashes – book Friday evening'],
    ['A stock eye photo', 'Hybrid set done today: before and after'],
    ['“We do lashes”', 'Classic vs volume: which suits your eyes?'],
    ['A discount every week', 'Fill within 3 weeks: $10 off, weekdays only'],
  ],
  hair: [
    ['Good Morning', 'Same-day cut available with Anna at 3pm'],
    ['Happy Monday', 'Monday color refresh – gloss in 45 minutes'],
    ['Happy weekend', 'Blowout before your Saturday event – book now'],
    ['A stock hairstyle photo', 'Balayage we did today, natural light'],
    ['“Visit our salon”', 'How to keep your color bright for 8 weeks'],
    ['A discount every week', 'Weekday mornings: free toner with any color'],
  ],
  spa: [
    ['Good Morning', 'Facial openings this afternoon – book in one tap'],
    ['Happy Monday', 'Monday glow: 60-minute hydrating facial'],
    ['Happy weekend', 'Couples spa Saturday – 2 rooms left'],
    ['A stock spa photo', 'Our treatment room today, ready for you'],
    ['“Relax with us”', 'Which facial suits oily skin? Our therapist explains'],
    ['A discount every week', 'Weekday 11am–2pm: add a mask for free'],
  ],
  wash: [
    ['Good Morning', 'Head spa openings today after 5pm'],
    ['Happy Monday', 'Long Monday at the desk? 60-minute head spa'],
    ['Happy weekend', 'Saturday head spa for two – book together'],
    ['A stock spa photo', 'Our wash bed today, warm towels ready'],
    ['“Relax with us”', 'What happens in a 90-minute head spa'],
    ['A discount every week', 'Weekday lunch: 10 extra minutes on your neck'],
  ],
  massage: [
    ['Good Morning', 'After-work massage spots open today at 6pm'],
    ['Happy Monday', 'Monday stiff neck? 60-min deep tissue, book now'],
    ['Happy weekend', 'Couples massage Saturday – book together'],
    ['A stock massage photo', 'Hot stone set up in our room today'],
    ['“Come relax”', 'Deep tissue or Swedish: which one do you need?'],
    ['A discount every week', 'Weekday lunch hour: 30-min foot massage $25'],
  ],
  beauty: [
    ['Good Morning', 'Openings this afternoon – book in one tap'],
    ['Happy Monday', 'Start the week fresh – book your appointment'],
    ['Happy weekend', 'Weekend spots are filling – book now'],
    ['A stock photo', 'Done today at our salon'],
    ['“Visit our salon”', 'Why our clients come back'],
    ['A discount every week', 'Slow-hour offer: weekdays before 2pm only'],
  ],
  restaurant: [
    ['Good Morning', 'Lunch from 11am – tables open, no wait today'],
    ['Happy Monday', 'Monday pho: broth simmered 12 hours'],
    ['Happy weekend', 'Saturday family set for 4 – reserve a table'],
    ['A stock food photo', 'Bun bo Hue straight from our kitchen today'],
    ['“Come eat with us”', 'Why regulars order our banh mi twice a week'],
    ['A discount every week', 'Free drink with lunch combo, Mon–Thu 2–5pm'],
  ],
  cafe: [
    ['Good Morning', 'Phin coffee ready – grab it on your way to work'],
    ['Happy Monday', 'Monday fuel: salted cream coffee'],
    ['Happy weekend', 'Weekend brunch spot with window seats'],
    ['A stock coffee photo', 'Latte art from our barista this morning'],
    ['“Visit our café”', 'Where our beans come from'],
    ['A discount every week', '2–4pm: any drink + pastry $8'],
  ],
  bakery: [
    ['Good Morning', 'Fresh baguettes out at 7am'],
    ['Happy Monday', 'Monday: croissants just out of the oven'],
    ['Happy weekend', 'Order your party cake by Thursday'],
    ['A stock bread photo', 'Today’s first batch, cut open'],
    ['“Visit our bakery”', 'How long our bread stays fresh'],
    ['A discount every week', 'After 6pm: day’s pastries 30% off'],
  ],
  boba: [
    ['Good Morning', 'Open from 11 – brown sugar boba ready'],
    ['Happy Monday', 'Monday treat: new mango slush'],
    ['Happy weekend', 'Weekend group order: 4 drinks, 1 free'],
    ['A stock drink photo', 'Fresh pearls made this morning'],
    ['“Try our drinks”', 'Less sugar? Here is how to order it'],
    ['A discount every week', 'Happy hour 2–4pm on weekdays'],
  ],
  dental: [
    ['Good Morning', 'Cleaning appointments open this week'],
    ['Happy Monday', 'New patient exam this week – book online'],
    ['Happy weekend', 'Saturday appointments available'],
    ['A stock smile photo', 'Whitening result (shared with consent)'],
    ['“Visit our clinic”', 'How often should you get a cleaning?'],
    ['A discount every week', 'New patients: exam + x-ray special'],
  ],
};
const SWAPS_VI: Record<'beauty' | 'food' | 'garden' | 'garden_pro' | 'shop', [string, string][]> = {
  garden_pro: [
    ['Chào buổi sáng', 'Mã cây, cao 9 m, dáng trực, nơi chọn cây – nhắn Zalo nhận hồ sơ cây'],
    ['Ảnh cây đẹp không có thông tin', 'Cây có mã, số đo, nguồn gốc và người đứng cạnh để thấy tỉ lệ'],
    ['Chúc cuối tuần', 'Cuối tuần mời anh chị ghé vườn thưởng trà, xem cây tận nơi'],
    ['Giới thiệu vườn chung chung', 'Một cây từ vườn tới cổng biệt thự của khách: khảo sát, cẩu lắp, trồng trong một ngày'],
    ['Giảm giá', 'Khảo sát vị trí miễn phí cho công trình hoàn thiện trước Tết'],
  ],
  garden: [
    ['Chào buổi sáng', 'Sáng nay vườn vừa tỉa xong 3 cây tùng – nhắn Zalo xem ảnh và giá'],
    ['Chúc thứ Hai vui vẻ', 'Cây hợp bàn làm việc: nhỏ, dễ chăm, có giá sẵn'],
    ['Chúc cuối tuần', 'Cuối tuần ghé vườn xem cây tận nơi – chỉ đường trên Google Maps'],
    ['Ảnh cây lấy trên mạng', 'Cây thật đang có ở vườn, chụp hôm nay, ghi kích thước'],
    ['Giới thiệu vườn chung chung', 'Vì sao cây của vườn sống khoẻ sau khi về nhà khách'],
    ['Giảm giá liên tục', 'Tặng chậu hoặc giao miễn phí cho cây mua làm quà dịp lễ'],
  ],
  shop: [
    ['Chào buổi sáng', 'Hàng mới về sáng nay – nhắn tin để giữ hàng'],
    ['Chúc thứ Hai vui vẻ', 'Đầu tuần: mẹo chọn đúng sản phẩm cho nhu cầu của bạn'],
    ['Chúc cuối tuần', 'Cuối tuần ghé cửa hàng – chỉ đường trên Google Maps'],
    ['Ảnh mẫu chung chung', 'Sản phẩm thật đang có, chụp hôm nay, có giá'],
    ['Giới thiệu cửa hàng chung chung', 'Vì sao khách quay lại mua lần hai'],
    ['Giảm giá liên tục', 'Quà nhỏ theo dịp, chỉ trong tuần này'],
  ],
  beauty: [
    ['Chào buổi sáng', 'Chiều nay còn 3 chỗ – đặt lịch trong 1 chạm'],
    ['Chúc thứ Hai vui vẻ', 'Đầu tuần thư giãn – đặt lịch chăm sóc'],
    ['Chúc cuối tuần', 'Cuối tuần còn ít chỗ – đặt trước kẻo hết'],
    ['Ảnh mẫu chung chung', 'Mẫu thật vừa làm hôm nay tại tiệm'],
    ['Giới thiệu tiệm chung chung', 'Vì sao khách quay lại tiệm mỗi tháng'],
    ['Giảm giá liên tục', 'Ưu đãi riêng khung giờ vắng, chỉ thứ 3–4'],
  ],
  food: [
    ['Chào buổi sáng', 'Trưa nay còn bàn – đến là có chỗ'],
    ['Chúc thứ Hai vui vẻ', 'Thứ Hai: nồi nước dùng ninh 12 tiếng'],
    ['Chúc cuối tuần', 'Set gia đình cuối tuần – đặt bàn trước'],
    ['Ảnh món ăn trên mạng', 'Món thật vừa ra bếp hôm nay'],
    ['Giới thiệu quán chung chung', 'Vì sao khách quen gọi món này mỗi tuần'],
    ['Giảm giá liên tục', 'Tặng nước với set trưa, 2–5 giờ chiều'],
  ],
};

export function contentMix(trade: SeoTrade, vi: boolean): ContentMix {
  const fam = familyOf(trade);
  const food = ['restaurant', 'cafe', 'bakery', 'boba'].includes(fam);
  const noBook = fam === 'garden' || fam === 'garden_pro' || fam === 'shop';
  const swaps = (vi ? SWAPS_VI[noBook ? fam : food ? 'food' : 'beauty'] : SWAPS_EN[fam] ?? SWAPS_EN.beauty!).map(([generic, better]) => ({ generic, better }));
  return {
    trade: NAME[fam],
    pillars: PILLARS[fam].map(([label, detail], i) => ({ label, detail, pct: PCT[i], color: COLORS[i] })),
    swaps,
    note: noBook
      ? `Tỷ trọng đề xuất để thử cho ${NAME[fam]}, chuyên viên điều chỉnh theo kết quả. Mỗi bài đều có lý do để khách ${fam === 'garden_pro' ? 'đặt lịch xem cây hoặc nhắn Zalo xin hồ sơ cây' : `gọi, nhắn tin hoặc ghé ${fam === 'garden' ? 'vườn' : 'cửa hàng'}`}.`
      : `Tỷ trọng đề xuất để thử cho ${NAME[fam]}, chuyên viên điều chỉnh theo kết quả của từng tiệm. Mỗi bài đều có lý do để khách đặt lịch.`,
  };
}
