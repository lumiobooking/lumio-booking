/**
 * rt511 — ONE PLACE FOR HOW EACH TRADE IS TALKED ABOUT.
 *
 * "bạn hay áp dụng hết các ngành chung theo văn phong của nail. bạn hãy tránh
 * trường hợp này lặp lại" (CEO, 18/12). Lumio runs marketing for nail, lash,
 * hair, spa, massage, general beauty, restaurants and dental clinics. Every
 * line the route writes about a place, its people, its customers or what to
 * film comes from this table — never from a nail-salon sentence with a word
 * swapped. A new trade is added here, with every field, or it is not added.
 *
 * The model is online-only: Lumio never visits, never sends a shot list. The
 * business films like anybody films on a phone, during an ordinary day. What
 * may NOT be filmed (patients, people on a massage table) is said per trade.
 */
import type { Fam } from './content-plan';

export interface TradeVoice {
  /** what the business is called in a sentence: "tiệm", "quán", "phòng khám" */
  place: string;
  /** who comes in: "khách", "thực khách", "bệnh nhân" */
  client: string;
  /** who does the work: "thợ", "bếp", "bác sĩ" */
  staff: string;
  /** "khi làm cho khách", "khi nấu và phục vụ" — when the ordinary clips happen */
  working: string;
  /** the word in front of the month's look: "Mẫu", "Kiểu mi", "Món" */
  look: string;
  /** what each Reel is cut from, in this trade's own scenes */
  clips: Record<'brand' | 'hero' | 'result' | 'team' | 'new' | 'process' | 'space', string>;
  /** what must not be filmed, said plainly; null when nothing special */
  privacy: string | null;
}

export const VOICE: Record<Fam, TradeVoice> = {
  nail: {
    place: 'tiệm', client: 'khách', staff: 'thợ', working: 'khi làm cho khách', look: 'Mẫu',
    clips: {
      brand: 'mặt tiền, lúc mở cửa, ghế làm móng, vài cảnh đang làm',
      hero: 'cận cảnh tay hoặc chân đang làm, sơn từng lớp',
      result: 'lúc vừa xong, khách xoay tay hoặc chân khoe móng',
      team: 'thợ đang làm, lúc chào khách',
      new: 'mẫu mới hoặc bộ màu mới lúc vừa làm xong',
      process: 'các bước đang làm, cảnh vệ sinh dụng cụ',
      space: 'đi một vòng từ cửa vào ghế làm móng',
    },
    privacy: null,
  },
  lash: {
    place: 'tiệm', client: 'khách', staff: 'thợ', working: 'khi làm cho khách', look: 'Kiểu mi',
    clips: {
      brand: 'mặt tiền, giường nối mi, đèn, vài cảnh đang nối',
      hero: 'cận cảnh đang nối mi (khách nhắm mắt)',
      result: 'lúc khách mở mắt sau khi xong, nhìn gương',
      team: 'thợ đang nối mi, lúc chào khách',
      new: 'kiểu mi mới lúc vừa xong',
      process: 'các bước nối mi, cảnh vệ sinh nhíp và dụng cụ',
      space: 'đi một vòng từ cửa vào giường nối mi',
    },
    privacy: 'Chỉ quay cận mặt khách khi khách đồng ý.',
  },
  hair: {
    place: 'tiệm', client: 'khách', staff: 'thợ', working: 'khi làm cho khách', look: 'Kiểu tóc',
    clips: {
      brand: 'mặt tiền, ghế cắt, gương, vài cảnh đang cắt',
      hero: 'đang cắt, nhuộm hoặc sấy',
      result: 'lúc xong, khách xoay ghế khoe tóc',
      team: 'thợ đang cắt hoặc sấy, lúc chào khách',
      new: 'màu hoặc kiểu tóc mới lúc vừa xong',
      process: 'các bước gội, cắt, sấy; cảnh vệ sinh dụng cụ',
      space: 'đi một vòng từ cửa vào ghế cắt',
    },
    privacy: 'Chỉ quay mặt khách khi khách đồng ý; không đồng ý thì quay sau gáy.',
  },
  spa: {
    place: 'tiệm', client: 'khách', staff: 'kỹ thuật viên', working: 'trong giờ làm việc', look: 'Liệu trình',
    clips: {
      brand: 'mặt tiền, phòng trị liệu, sản phẩm tiệm dùng',
      hero: 'sản phẩm, dụng cụ, tay kỹ thuật viên chuẩn bị liệu trình',
      result: 'phòng sau khi chuẩn bị, sản phẩm, khách thư giãn ở khu chờ (khách đồng ý)',
      team: 'kỹ thuật viên chuẩn bị phòng, lúc chào khách',
      new: 'sản phẩm hoặc liệu trình mới, trên bàn sản phẩm',
      process: 'chuẩn bị phòng, khăn sạch, khử khuẩn dụng cụ',
      space: 'đi một vòng từ cửa vào phòng trị liệu',
    },
    privacy: 'Không quay khách đang nằm làm liệu trình; chỉ quay mặt khách khi khách đồng ý.',
  },
  massage: {
    place: 'tiệm', client: 'khách', staff: 'kỹ thuật viên', working: 'trong giờ làm việc', look: 'Gói thư giãn',
    clips: {
      brand: 'mặt tiền, phòng massage, đèn và tinh dầu',
      hero: 'phòng đã chuẩn bị, đá nóng, tinh dầu, tay kỹ thuật viên trên vai người nhà hoặc đồng nghiệp',
      result: 'phòng sau khi chuẩn bị, khách thư giãn ở khu chờ (khách đồng ý)',
      team: 'kỹ thuật viên chuẩn bị phòng, lúc chào khách',
      new: 'gói hoặc liệu trình mới: phòng, đá, tinh dầu',
      process: 'thay khăn và ga mới, khử khuẩn',
      space: 'đi một vòng từ cửa vào phòng massage',
    },
    privacy: 'Không quay khách đang massage; cảnh làm thật chỉ quay trên người nhà hoặc đồng nghiệp mặc đồ.',
  },
  beauty: {
    place: 'tiệm', client: 'khách', staff: 'thợ', working: 'khi làm cho khách', look: 'Mẫu',
    clips: {
      brand: 'mặt tiền, chỗ làm, vài cảnh đang làm',
      hero: 'cận cảnh đang làm dịch vụ',
      result: 'lúc vừa xong, kết quả rõ nhất',
      team: 'thợ đang làm, lúc chào khách',
      new: 'dịch vụ hoặc mẫu mới lúc vừa xong',
      process: 'các bước đang làm, cảnh vệ sinh dụng cụ',
      space: 'đi một vòng từ cửa vào chỗ làm',
    },
    privacy: 'Chỉ quay mặt khách khi khách đồng ý.',
  },
  food: {
    place: 'quán', client: 'thực khách', staff: 'bếp và phục vụ', working: 'khi nấu và phục vụ', look: 'Món',
    clips: {
      brand: 'mặt tiền, lúc mở cửa, bếp chuẩn bị, bàn có khách',
      hero: 'món ra bàn, cận cảnh lúc gắp, chan nước, bốc khói',
      result: 'món vừa dọn ra, bàn đầy món',
      team: 'bếp đang nấu, người phục vụ bưng món',
      new: 'món mới lúc dọn ra',
      process: 'sơ chế, nấu, bày món; bếp sạch',
      space: 'đi từ cửa vào bàn, góc ngồi đẹp',
    },
    privacy: 'Chỉ quay mặt thực khách khi khách đồng ý.',
  },
  dental: {
    place: 'phòng khám', client: 'bệnh nhân', staff: 'bác sĩ và trợ thủ', working: 'trong giờ làm việc', look: 'Phòng khám',
    clips: {
      brand: 'mặt tiền, lễ tân, phòng khám trống, bác sĩ nói vài câu',
      hero: 'bác sĩ giải thích dịch vụ bằng mô hình răng hoặc thiết bị',
      result: 'phòng khám, thiết bị; nụ cười bệnh nhân chỉ khi có giấy đồng ý',
      team: 'bác sĩ, trợ thủ, lễ tân đang làm việc (không có bệnh nhân trong khung)',
      new: 'thiết bị hoặc dịch vụ mới, bác sĩ giới thiệu',
      process: 'dụng cụ, máy tiệt trùng, chuẩn bị ghế khám',
      space: 'đi từ cửa, qua khu chờ, vào phòng khám trống',
    },
    privacy: 'Không quay bệnh nhân, màn hình hồ sơ hay phim X-quang; chỉ dùng hình bệnh nhân khi có giấy đồng ý.',
  },
};

/** "tiệm" in a shared sentence, said the way this trade says it. */
export function placeWords(fam: Fam, text: string): string {
  const v = VOICE[fam];
  if (v.place === 'tiệm') return text;
  return text
    .replace(/(^|[^\p{L}])chủ tiệm(?=[^\p{L}]|$)/gu, `$1${fam === 'dental' ? 'bác sĩ chủ phòng khám' : 'chủ quán'}`)
    .replace(/(^|[^\p{L}])Tiệm(?=[^\p{L}]|$)/gu, `$1${v.place.charAt(0).toUpperCase()}${v.place.slice(1)}`)
    .replace(/(^|[^\p{L}])tiệm(?=[^\p{L}]|$)/gu, `$1${v.place}`);
}
