/**
 * rt737 — THE SHOOT LIST IN THE SHOP'S OWN TRADE.
 *
 * job-brief.ts was written for a nail salon. A head-wash shop in Sài Gòn was
 * told to film "cận bộ móng HOÀN THIỆN xoay chậm", to photograph "móng cũ lúc
 * khách vừa ngồi xuống" and to post under #nailsalon. The nail sheets stay in
 * job-brief word for word; every other trade reads its own from here.
 *
 * Bodies and faces: a spa, a massage or a head-wash shop films hands, water and
 * the room. Nobody is filmed lying down, and a face only with her yes.
 *
 * Pure.
 */
import { bi, enOf, viOf, type Txt } from './i18n';

export type ShootKind = 'nail' | 'wash' | 'body' | 'look' | 'food' | 'other';
export function shootKind(trade: Txt | null | undefined): ShootKind {
  if (!trade) return 'nail';
  const t = `${viOf(trade)} ${enOf(trade)}`.toLowerCase();
  if (/nail|móng/.test(t)) return 'nail';
  if (/gội đầu|head spa/.test(t)) return 'wash';
  if (/massage|chăm sóc da|skincare|facial|spa/.test(t)) return 'body';
  if (/tóc|hair|mi\b|lash|mày|brow|phun xăm|permanent/.test(t)) return 'look';
  if (/ăn uống|restaurant|cà phê|coffee|trà|tea|bánh|bakery|food/.test(t)) return 'food';
  return 'other';
}
export const isNailTrade = (trade: Txt | null | undefined): boolean => shootKind(trade) === 'nail';

type Kind = Exclude<ShootKind, 'nail'>;
const SAFE = bi('Quay tay, nước, khăn và phòng. Không quay khách đang nằm làm dịch vụ; chỉ quay mặt khách khi khách đồng ý', 'Film hands, water, towels and the room. Never a client on the table; a face only with her yes');
const LIGHT = bi('Dọn góc quay gọn gàng, lau ống kính, cầm điện thoại dọc (9:16). Giữ đèn phòng dịu như lúc phục vụ khách', 'Tidy the corner, wipe the lens, hold the phone upright (9:16). Keep the soft light clients see');
const DAY = bi('Dọn góc quay gọn gàng, lau ống kính, cầm điện thoại dọc (9:16), đứng gần cửa sổ để có ánh sáng tự nhiên', 'Tidy the corner, wipe the lens, hold the phone upright (9:16), stand near a window for natural light');
const SEND = bi('Không cần nhạc, không cần chữ, đội Lumio dựng. Gửi bản gốc qua nút "Đã quay xong"', 'No music, no text: the team edits. Send the originals with the "Filmed it" button');

const FILM: Record<Kind, Txt[]> = {
  wash: [LIGHT,
    bi('Cảnh mở đầu (3 giây): nước chảy qua tóc hoặc bọt thảo dược, quay sát, giữ tiếng nước thật', 'Opening (3 seconds): water through the hair or herbal foam, close, with the real sound'),
    bi('Cảnh giữa: ba đoạn 5–8 giây — gội, massage da đầu, massage vai gáy. Quay từ phía sau', 'Middle: three shots of 5–8 seconds — the wash, the scalp massage, the neck and shoulders. From behind'),
    bi('Cảnh kết: khăn ấm, tách trà, góc ngồi nghỉ sau khi gội (4 giây)', 'Closing: the warm towel, the tea, the corner to rest in afterwards (4 seconds)'), SAFE, SEND],
  body: [LIGHT,
    bi('Cảnh mở đầu (3 giây): phòng đã chuẩn bị, đèn dịu, khăn gấp gọn', 'Opening (3 seconds): the room ready, soft light, folded towels'),
    bi('Cảnh giữa: ba đoạn 5–8 giây — rót tinh dầu hoặc lấy sản phẩm, tay kỹ thuật viên chuẩn bị, thay khăn mới', 'Middle: three shots of 5–8 seconds — pouring the oil or the product, the therapist’s hands getting ready, fresh towels going on'),
    bi('Cảnh kết: tách trà, góc ngồi nghỉ sau buổi (4 giây)', 'Closing: the tea and the corner to rest in afterwards (4 seconds)'), SAFE, SEND],
  look: [DAY,
    bi('Cảnh mở đầu (3 giây): kết quả vừa xong, quay sát và chậm', 'Opening (3 seconds): the finished result, close and slow'),
    bi('Cảnh giữa: ba đoạn 5–8 giây của các bước đang làm, tay người làm trong khung', 'Middle: three shots of 5–8 seconds of the work, hands in frame'),
    bi('Cảnh kết: khách nhìn gương (4 giây), khi khách đồng ý', 'Closing: the client looks in the mirror (4 seconds), with her yes'), SEND],
  food: [DAY,
    bi('Cảnh mở đầu (3 giây): món vừa ra bếp hoặc ly vừa pha, quay sát', 'Opening (3 seconds): the dish or the drink as it is served, close'),
    bi('Cảnh giữa: ba đoạn 5–8 giây trong bếp hoặc quầy pha: nguyên liệu, thao tác, bày ra', 'Middle: three shots of 5–8 seconds in the kitchen or at the bar: ingredients, hands, plating'),
    bi('Cảnh kết: bàn đã bày đủ món (4 giây)', 'Closing: the table, set (4 seconds)'), SEND],
  other: [DAY,
    bi('Cảnh mở đầu (3 giây): kết quả hoặc sản phẩm rõ nhất', 'Opening (3 seconds): the clearest result or product'),
    bi('Cảnh giữa: ba đoạn 5–8 giây của công việc đang làm', 'Middle: three shots of 5–8 seconds of the work itself'),
    bi('Cảnh kết: tên và mặt tiền nơi làm việc (4 giây)', 'Closing: the name and the front of the place (4 seconds)'), SEND],
};
const PHOTO: Record<Kind, Txt[]> = {
  wash: [bi('Ảnh 1 — giường gội đã dọn, khăn mới', 'Photo 1 — the wash bed ready, fresh towels'), bi('Ảnh 2 — thảo dược, dầu gội trên khay', 'Photo 2 — the herbs and the shampoo on a tray'), bi('Ảnh 3 — tay kỹ thuật viên massage da đầu, chụp từ phía sau', 'Photo 3 — hands on the scalp, from behind'), bi('Ảnh 4 — góc uống trà, khu chờ', 'Photo 4 — the tea corner, the waiting area'), bi('Ảnh 5 — mặt tiền và lối vào, thấy rõ bảng tên', 'Photo 5 — the front and the way in, the sign readable'), bi('Ảnh 6 — bảng giá tại quầy', 'Photo 6 — the price list at the desk'), SAFE],
  body: [bi('Ảnh 1 — phòng đã chuẩn bị, đèn dịu', 'Photo 1 — the room ready, soft light'), bi('Ảnh 2 — khăn, tinh dầu hoặc sản phẩm trên khay', 'Photo 2 — towels, oils or products on a tray'), bi('Ảnh 3 — tay kỹ thuật viên chuẩn bị', 'Photo 3 — the therapist’s hands getting ready'), bi('Ảnh 4 — góc ngồi nghỉ, tách trà', 'Photo 4 — the resting corner, the tea'), bi('Ảnh 5 — mặt tiền và lối vào', 'Photo 5 — the front and the way in'), bi('Ảnh 6 — bảng giá tại quầy', 'Photo 6 — the price list at the desk'), SAFE],
  look: [bi('Ảnh 1 — trước khi làm, đứng gần cửa sổ', 'Photo 1 — before, near the window'), bi('Ảnh 2 — sau khi xong, cùng góc, cùng ánh sáng', 'Photo 2 — after, same angle, same light'), bi('Ảnh 3 — cận chi tiết đẹp nhất', 'Photo 3 — the best detail, close'), bi('Ảnh 4 — tay người làm đang làm', 'Photo 4 — hands at work'), bi('Ảnh 5 — chỗ làm gọn gàng', 'Photo 5 — the station, tidy'), bi('Ảnh 6 — bảng giá dịch vụ vừa làm', 'Photo 6 — the price of what was just done'), bi('Chỉ chụp mặt khách khi khách đồng ý. Không dùng bộ lọc', 'A face only with the client’s yes. No filter')],
  food: [bi('Ảnh 1 — món hoặc ly bán chạy nhất, chụp gần cửa sổ', 'Photo 1 — the best seller, near the window'), bi('Ảnh 2 — nguyên liệu tươi', 'Photo 2 — the fresh ingredients'), bi('Ảnh 3 — tay người làm đang bày món', 'Photo 3 — hands plating'), bi('Ảnh 4 — bàn đã bày đủ món', 'Photo 4 — the table, set'), bi('Ảnh 5 — không gian lúc vắng', 'Photo 5 — the room while it is quiet'), bi('Ảnh 6 — menu có giá', 'Photo 6 — the menu with prices')],
  other: [bi('Ảnh 1 — kết quả hoặc sản phẩm rõ nhất', 'Photo 1 — the clearest result or product'), bi('Ảnh 2 — công việc đang làm', 'Photo 2 — the work in progress'), bi('Ảnh 3 — người làm', 'Photo 3 — the person doing it'), bi('Ảnh 4 — mặt tiền, bảng tên', 'Photo 4 — the front and the sign'), bi('Ảnh 5 — bên trong nơi làm việc', 'Photo 5 — inside the place'), bi('Ảnh 6 — bảng giá', 'Photo 6 — the price list')],
};
const TAGS: Record<Kind, { vi: string[]; en: string[] }> = {
  wash: { vi: ['goidauduongsinh', 'goidauthugian', 'massagecovaigay', 'thugian', 'chamsoctoc'], en: ['headspa', 'scalpmassage', 'headspatreatment', 'relax', 'selfcare'] },
  body: { vi: ['spa', 'massage', 'thugian', 'chamsocbanthan', 'spavietnam'], en: ['spa', 'massagetherapy', 'relax', 'selfcare', 'dayspa'] },
  look: { vi: ['lamdep', 'tiemlamdep', 'lamdepmoingay', 'truocvasau'], en: ['beautysalon', 'beforeandafter', 'beautytips', 'salonlife'] },
  food: { vi: ['quanngon', 'anuong', 'monngonmoingay', 'diachianuong'], en: ['foodie', 'localeats', 'freshfood', 'eatlocal'] },
  other: { vi: ['dichvu', 'uytin', 'diaphuong'], en: ['smallbusiness', 'localbusiness', 'supportlocal'] },
};
const POST_LEAD: Record<Kind, Txt> = {
  wash: bi('Chọn 4–6 ảnh: ảnh nước, bọt thảo dược hoặc giường gội đẹp nhất để đầu', 'Pick 4–6 photos: the best water, foam or wash-bed photo first'),
  body: bi('Chọn 4–6 ảnh: ảnh phòng đẹp nhất để đầu', 'Pick 4–6 photos: the best photo of the room first'),
  look: bi('Chọn 4–6 ảnh: kết quả đẹp nhất để đầu', 'Pick 4–6 photos: the best result first'),
  food: bi('Chọn 4–6 ảnh: món bắt mắt nhất để đầu', 'Pick 4–6 photos: the most tempting dish first'),
  other: bi('Chọn 4–6 ảnh: ảnh rõ nhất để đầu', 'Pick 4–6 photos: the clearest one first'),
};
const CLIP_LEAD: Record<Kind, Txt> = {
  wash: bi('Chọn đúng clip ghi trên việc. Cắt 15–30 giây, 3 giây đầu là cảnh nước chảy hoặc bọt thảo dược', 'Pick the clip on the job. Cut to 15–30 seconds, opening on the water or the foam'),
  body: bi('Chọn đúng clip ghi trên việc. Cắt 15–30 giây, 3 giây đầu là căn phòng đã chuẩn bị', 'Pick the clip on the job. Cut to 15–30 seconds, opening on the room'),
  look: bi('Chọn đúng clip ghi trên việc. Cắt 15–30 giây, 3 giây đầu là kết quả', 'Pick the clip on the job. Cut to 15–30 seconds, opening on the result'),
  food: bi('Chọn đúng clip ghi trên việc. Cắt 15–30 giây, 3 giây đầu là món ăn', 'Pick the clip on the job. Cut to 15–30 seconds, opening on the dish'),
  other: bi('Chọn đúng clip ghi trên việc. Cắt 15–30 giây, 3 giây đầu là cảnh rõ nhất', 'Pick the clip on the job. Cut to 15–30 seconds, opening on the clearest shot'),
};
const TALK: Record<Kind, Txt> = {
  wash: bi('Hôm nay bạn mỏi chỗ nào nhất? Bình luận bên dưới nhé.', 'Where are you tightest today? Tell us below.'),
  body: bi('Bạn thích thư giãn kiểu nào? Bình luận bên dưới nhé.', 'How do you like to unwind? Tell us below.'),
  look: bi('Bạn thích kiểu nào hơn? Bình luận bên dưới nhé.', 'Which one would you pick? Tell us below.'),
  food: bi('Bạn muốn thử món nào trước? Bình luận bên dưới nhé.', 'What would you try first? Tell us below.'),
  other: bi('Bạn muốn hỏi thêm điều gì? Bình luận bên dưới nhé.', 'What would you like to ask? Tell us below.'),
};
/** What is done for one client: "bộ" is a nail word. */
const ONE: Record<Kind, Txt> = { wash: bi('gói', 'session'), body: bi('dịch vụ', 'treatment'), look: bi('dịch vụ', 'service'), food: bi('món', 'dish'), other: bi('dịch vụ', 'service') };
/** The picture that opens a Google post or an offer. */
const HERO: Record<Kind, Txt> = {
  wash: bi('một ảnh giường gội hoặc thảo dược', 'one photo of the wash bed or the herbs'), body: bi('một ảnh phòng đẹp nhất', 'the best photo of the room'), look: bi('một ảnh kết quả đẹp nhất', 'the best result photo'),
  food: bi('một ảnh món bắt mắt nhất', 'the most tempting dish'), other: bi('một ảnh rõ nhất', 'the clearest photo'),
};
export const sheetFor = (k: Kind) => ({ film: FILM[k], photo: PHOTO[k], tags: TAGS[k], postLead: POST_LEAD[k], clipLead: CLIP_LEAD[k], talk: TALK[k], one: ONE[k], hero: HERO[k] });

/** What a holiday means for a shop that does not paint nails. Everything else about the date stays as it was written. */
const NAILY = /móng|nail|pedicure|manicure|\bpolish\b|làm nhanh/i;
export function noteFor(name: Txt, note: Txt, trade?: string | null): Txt {
  const t = String(trade ?? '').toUpperCase(); if (!t || t === 'SALON' || t === 'NAIL') return note;
  if (!NAILY.test(`${viOf(note)} ${enOf(note)}`)) return note;
  const n = `${viOf(name)} ${enOf(name)}`; const food = ['RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA'].includes(t);
  if (/valentine|mẹ|mother|cha|father|phụ nữ|women/i.test(n)) return food ? bi('Dịp đi ăn cùng người thân — nhận đặt bàn sớm, gợi ý thẻ quà tặng', 'A day people eat out together — take bookings early, suggest gift cards') : bi('Dịp tặng quà — gợi ý thẻ quà tặng và lịch hẹn cho hai người', 'A gift day — suggest gift cards and visits for two');
  if (/thiếu nhi|children|gia đình|family/i.test(n)) return bi('Gia đình đi chơi cùng nhau — gợi ý một buổi cho cả nhà', 'Families are out together — suggest a visit for everyone');
  if (/halloween/i.test(n)) return bi('Không khí lễ hội — trang trí nhẹ, đăng hình tại tiệm', 'A festive evening — a little decoration, photos of the place');
  return food ? bi('Khách nghỉ lễ và tụ họp — nhận đặt bàn sớm, báo rõ giờ mở cửa', 'People are off and gathering — take bookings early, post your hours') : bi('Khách nghỉ lễ, có thời gian cho mình — nhắc đặt lịch sớm, báo rõ giờ mở cửa', 'People are off and have time for themselves — remind them to book early, post your hours');
}
