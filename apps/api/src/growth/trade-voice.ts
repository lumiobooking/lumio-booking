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
  wash: {
    place: 'tiệm', client: 'khách', staff: 'kỹ thuật viên', working: 'trong giờ làm việc', look: 'Gói gội',
    clips: {
      brand: 'mặt tiền, lối vào, giường gội, góc uống trà',
      hero: 'nước chảy qua tóc, bọt thảo dược, tay kỹ thuật viên massage da đầu',
      result: 'tóc vừa sấy xong nhìn từ phía sau, khách uống trà ở khu chờ (khách đồng ý)',
      team: 'kỹ thuật viên chuẩn bị giường gội, lúc chào khách',
      new: 'thảo dược, dầu gội hoặc gói gội mới trên khay',
      process: 'rửa bồn gội, thay khăn mới, pha nước thảo dược',
      space: 'đi một vòng từ đầu đường vào cửa tiệm tới giường gội',
    },
    privacy: 'Quay tay, tóc và nước; chỉ quay mặt khách khi khách đồng ý. Không quay khách đang massage body.',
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
  cafe: {
    place: 'quán', client: 'khách', staff: 'barista', working: 'khi pha chế và phục vụ', look: 'Đồ uống',
    clips: {
      brand: 'mặt tiền, lúc mở cửa buổi sáng, quầy pha chế, khách ngồi',
      hero: 'cận cảnh pha một ly: rót sữa, latte art, cà phê phin nhỏ giọt, lắc trà',
      result: 'ly vừa pha xong đặt trên bàn, ánh sáng cửa sổ',
      team: 'barista đang pha, lúc chào khách quen',
      new: 'đồ uống mới hoặc đồ uống theo mùa lúc vừa pha',
      process: 'xay hạt, pha, rót, trang trí ly',
      space: 'đi từ cửa vào quầy, góc ngồi làm việc, góc cửa sổ',
    },
    privacy: 'Chỉ quay mặt khách khi khách đồng ý; không quay màn hình laptop của khách.',
  },
  bakery: {
    place: 'tiệm', client: 'khách', staff: 'thợ làm bánh', working: 'khi làm bánh và bán hàng', look: 'Bánh',
    clips: {
      brand: 'mặt tiền, kệ bánh đầy buổi sáng, quầy bán',
      hero: 'mẻ bánh vừa ra lò, bẻ đôi, cận lớp vỏ và ruột bánh',
      result: 'kệ bánh đầy, hộp bánh đặt của khách',
      team: 'thợ làm bánh nhào bột, trang trí bánh',
      new: 'bánh mới hoặc bánh theo mùa lúc ra lò',
      process: 'nhào, nặn, nướng, trang trí',
      space: 'đi từ cửa vào kệ bánh, quầy thanh toán',
    },
    privacy: 'Chỉ quay mặt khách khi khách đồng ý.',
  },
  garden: {
    place: 'vườn', client: 'khách', staff: 'người chăm cây', working: 'khi chăm cây, tỉa dáng hoặc đóng gói cho khách', look: 'Cây',
    clips: {
      brand: 'cổng vườn, lối đi giữa các chậu cây, cây đẹp nhất vườn',
      hero: 'cận cảnh một cây đẹp: thân, dáng, tán, chậu, xoay một vòng quanh cây',
      result: 'cây vừa tỉa xong hoặc cây đã đặt ở nhà khách',
      team: 'chủ vườn hoặc người chăm cây đang tỉa, tưới, giới thiệu cây',
      new: 'lô cây mới về hoặc cây vừa tạo dáng xong',
      process: 'các bước tỉa, uốn dáng, thay chậu, đóng gói giao cây',
      space: 'đi một vòng trong vườn, từ cổng tới khu cây đẹp nhất',
    },
    privacy: null,
  },
  garden_pro: {
    place: 'vườn', client: 'chủ nhà', staff: 'đội nghệ nhân, thi công', working: 'khi chăm cây trong vườn, khảo sát, cẩu lắp hoặc trồng cây cho khách', look: 'Cây',
    clips: {
      brand: 'cổng vườn, lối dạo giữa các cây cổ thụ, khu tiếp khách thưởng trà',
      hero: 'một cây đứng trọn khung, máy quay đi chậm quanh cây, có người đứng cạnh để thấy tỉ lệ',
      result: 'cây đã trồng xong tại cổng biệt thự, sân vườn hoặc công trình của khách',
      team: 'nghệ nhân tỉa dáng, đội cẩu lắp, chủ vườn giới thiệu cây',
      new: 'cây mới về, lúc dỡ hàng hoặc vừa thuần khí hậu xong',
      process: 'khảo sát, cẩu cây, đưa vào hố, trồng và neo, bàn giao',
      space: 'đi một vòng trong vườn, từ cổng tới khu cây VIP',
    },
    privacy: 'Chỉ quay nhà và công trình của khách khi chủ nhà đồng ý; không quay biển số nhà.',
  },
  shop: {
    place: 'cửa hàng', client: 'khách', staff: 'nhân viên', working: 'khi bán hàng, tư vấn hoặc làm việc hằng ngày', look: 'Hàng',
    clips: {
      brand: 'mặt tiền, bên trong cửa hàng, quầy tư vấn',
      hero: 'cận cảnh sản phẩm hoặc dịch vụ chính',
      result: 'sản phẩm hoàn chỉnh hoặc lúc giao cho khách',
      team: 'nhân viên đang tư vấn, lúc chào khách',
      new: 'hàng mới về, sản phẩm theo mùa',
      process: 'các bước làm hoặc chuẩn bị, đóng gói giao hàng',
      space: 'đi một vòng từ cửa vào quầy',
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

/**
 * rt535 — the booking words, said for a business nobody books. A garden or a
 * shop is reached by a call, a message, a visit: "đặt lịch" becomes "liên hệ",
 * "lịch hẹn" becomes "lượt liên hệ", the salon's empty slots become what is in
 * stock, and the worker who sends photos is the owner, by Zalo or the bin.
 * Whole phrases first, single words last; word edges are Unicode-aware.
 */
const NO_BOOK_PHRASES: [RegExp, (f: Fam) => string][] = [
  [/Chỗ trống tuần tới, lấy từ lịch của tiệm/g, (f) => (f === 'garden' ? 'Cây đang có sẵn ở vườn tuần này' : 'Hàng đang có sẵn tuần này')],
  [/Khung giờ còn trống thật trong tuần, lấy từ lịch của tiệm/g, (f) => (f === 'garden' ? 'Cây đang có sẵn thật ở vườn, giá thật' : 'Hàng đang có sẵn thật, giá thật')],
  [/(một )?ảnh thợ gửi qua mã QR ở quầy( sau khi làm xong)?/gi, () => 'ảnh chủ vườn gửi qua Zalo hoặc kho ảnh'],
  [/thợ gửi qua mã QR ở quầy/g, () => 'chủ vườn gửi qua Zalo hoặc kho ảnh'],
  [/lấy từ trang đặt lịch/g, () => 'lấy từ thông tin của tiệm'],
  [/màn hình đặt lịch online trên điện thoại/g, () => 'số điện thoại, Zalo và chỉ đường tới tiệm'],
  [/đặt lịch online( 24\/7)?/g, () => 'gọi, nhắn tin hoặc chỉ đường'],
  [/nút đặt lịch/gi, () => 'nút gọi và nhắn tin'],
  [/link đặt lịch/gi, () => 'link gọi, nhắn tin'],
  [/trang đặt lịch/g, () => 'trang của tiệm'],
  [/Khách đặt lịch được ngay/g, () => 'Khách gọi, nhắn tin được ngay'],
  [/đặt lịch/g, () => 'liên hệ'],
  [/Đặt lịch/g, () => 'Liên hệ'],
  [/lịch hẹn/g, () => 'lượt liên hệ'],
  [/Lịch hẹn/g, () => 'Lượt liên hệ'],
  [/tên dịch vụ/g, (f) => (f === 'garden' ? 'tên cây' : 'tên sản phẩm')],
  [/Book Now|Book Appointment/g, () => 'Gọi ngay'],
];

/**
 * rt535: the same rewrite, as data for the web report's own fixed labels
 * (headings, tiles) — [pattern, flags, replacement], applied in this order.
 */
export function tradeWordPairs(fam: Fam): [string, string, string][] {
  if (fam === 'cafe' || fam === 'bakery') {
    // rt556: the report's own labels say "quán" for a café too ("Tiệm đang ở đâu" → "Quán đang ở đâu")
    const place = VOICE[fam].place; const capP = `${place.charAt(0).toUpperCase()}${place.slice(1)}`;
    return [
      ...DRINK_PHRASES.map(([re, to]) => [re.source, re.flags, to(fam)] as [string, string, string]),
      ...(place === 'tiệm' ? [] : [
        ['(^|[^\\p{L}])chủ tiệm(?=[^\\p{L}]|$)', 'gu', `$1chủ ${place}`],
        ['(^|[^\\p{L}])Chủ tiệm(?=[^\\p{L}]|$)', 'gu', `$1Chủ ${place}`],
        ['(^|[^\\p{L}])Tiệm(?=[^\\p{L}]|$)', 'gu', `$1${capP}`],
        ['(^|[^\\p{L}])tiệm(?=[^\\p{L}]|$)', 'gu', `$1${place}`],
      ] as [string, string, string][]),
    ];
  }
  if (fam !== 'garden' && fam !== 'shop' && fam !== 'garden_pro') return [];
  const v = VOICE[fam];
  const staff = v.staff;
  const cap = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
  return [
    ...(fam === 'garden_pro'
      ? PRO_PHRASES.map(([re, to]) => [re.source, re.flags, to] as [string, string, string])
      : NO_BOOK_PHRASES.map(([re, to]) => [re.source, re.flags, to(fam)] as [string, string, string])),
    ['(^|[^\\p{L}])thợ(?=[^\\p{L}]|$)', 'gu', `$1${staff}`],
    ['(^|[^\\p{L}])Thợ(?=[^\\p{L}]|$)', 'gu', `$1${cap(staff)}`],
    ['(^|[^\\p{L}])chủ tiệm(?=[^\\p{L}]|$)', 'gu', `$1chủ ${v.place}`],
    ['(^|[^\\p{L}])Chủ tiệm(?=[^\\p{L}]|$)', 'gu', `$1Chủ ${v.place}`],
    ['(^|[^\\p{L}])Tiệm(?=[^\\p{L}]|$)', 'gu', `$1${cap(v.place)}`],
    ['(^|[^\\p{L}])tiệm(?=[^\\p{L}]|$)', 'gu', `$1${v.place}`],
  ];
}

/** rt536: a premium garden DOES book — a viewing at the garden. Its words. */
const PRO_PHRASES: [RegExp, string][] = [
  [/: làm gì, bao lâu, giá từ menu/g, ': dáng thế, số đo, nguồn gốc'],
  [/Mỗi ảnh một ý: dịch vụ gồm gì, mất bao lâu, giá từ menu của tiệm/g, 'Mỗi ảnh một ý: dáng thế, số đo, nguồn gốc, vị trí hợp; giá liên hệ'],
  [/Chữ trên màn hình: tên dịch vụ, thời gian, giá từ menu của tiệm/g, 'Chữ trên màn hình: mã cây, chiều cao, vanh gốc, rộng tán; giá liên hệ'],
  [/Món \/ dịch vụ \/ mẫu mới tiệm đang có — hỏi tiệm hoặc xem menu mới nhất; chưa có gì mới thì làm mẫu theo mùa/g, 'Cây mới về hoặc cây vừa tạo dáng xong — hỏi vườn mã cây và số đo'],
  [/[Gg]iá từ menu của tiệm/g, 'Mã cây, số đo, giá liên hệ'],
  [/giá từ menu/g, 'số đo cây, giá liên hệ'],
  [/Giá ghi "từ … theo menu"/g, 'Giá ghi "liên hệ" hoặc "từ …"'],
  [/lấy từ dịch vụ được đặt nhiều nhất/g, 'lấy từ hồ sơ doanh nghiệp'],
  [/Chỗ trống tuần tới, lấy từ lịch của tiệm/g, 'Lịch tiếp khách xem cây tuần tới ở các vườn'],
  [/Khung giờ còn trống thật trong tuần, lấy từ lịch của tiệm/g, 'Lịch tiếp khách xem cây còn trống trong tuần'],
  [/(một )?ảnh thợ gửi qua mã QR ở quầy( sau khi làm xong)?/gi, 'ảnh vườn gửi qua Zalo hoặc kho ảnh'],
  [/thợ gửi qua mã QR ở quầy/g, 'vườn gửi qua Zalo hoặc kho ảnh'],
  [/lấy từ trang đặt lịch/g, 'lấy từ hồ sơ cây của vườn'],
  [/màn hình đặt lịch online trên điện thoại/g, 'nút đặt lịch xem cây, Zalo và địa chỉ các vườn'],
  [/đặt lịch online( 24\/7)?/g, 'đặt lịch xem cây'],
  [/Khách đặt lịch được ngay/g, 'Khách đặt lịch xem cây hoặc nhắn Zalo được ngay'],
  [/đặt lịch(?! xem)/g, 'đặt lịch xem cây'],
  [/Đặt lịch(?! xem)/g, 'Đặt lịch xem cây'],
  [/lịch hẹn/g, 'lịch xem cây'],
  [/Lịch hẹn/g, 'Lịch xem cây'],
  [/tên dịch vụ/g, 'tên cây, mã cây'],
  [/Book Now|Book Appointment/g, 'Đặt lịch xem cây'],
];

/**
 * rt537 — a coffee shop or a bakery said in its own words. The food route was
 * written for a restaurant ("nước dùng", "từ bếp ra bàn", "đầu bếp", "đặt bàn");
 * a café sells a daily drink, a bakery sells what just came out of the oven.
 */
const DRINK_PHRASES: [RegExp, (f: Fam) => string][] = [
  [/Đói mà không biết ăn gì\? (.+?) cho bữa nhanh và ngon/g, (f) => (f === 'cafe' ? 'Cần một ly cho buổi sáng? $1 pha nhanh, mang đi tiện' : 'Cần bữa sáng nhanh? $1 vừa ra lò, mang đi tiện')],
  [/Một buổi ở quán: chỗ ngồi, không khí, món ra bàn/g, (f) => (f === 'cafe' ? 'Một buổi ở quán: chỗ ngồi, wifi, ly đồ uống ra bàn' : 'Một buổi sáng ở tiệm: kệ bánh, quầy, mẻ bánh ra lò')],
  [/Bạn chọn món nào\? Bình chọn cho bữa cuối tuần/g, (f) => (f === 'cafe' ? 'Bạn chọn ly nào? Bình chọn đồ uống cuối tuần' : 'Bạn chọn bánh nào? Bình chọn cho cuối tuần')],
  [/Người đứng bếp và đội phục vụ/g, (f) => (f === 'cafe' ? 'Barista và đội phục vụ' : 'Thợ làm bánh và người bán hàng')],
  [/Món đặc trưng của quán/g, (f) => (f === 'cafe' ? 'Đồ uống signature của quán' : 'Bánh đặc trưng của tiệm')],
  [/đặt bàn hoặc đặt món online/g, (f) => (f === 'cafe' ? 'order trước, mang đi' : 'đặt bánh trước online')],
  [/Order\/Reserve/g, (f) => (f === 'cafe' ? 'Order Ahead' : 'Order')],
  [/món mang về ngon như tại quán/g, (f) => (f === 'cafe' ? 'đồ uống mang về ngon như tại quán' : 'bánh mang về giòn, mềm như lúc mua')],
  [/Đầu bếp nấu món mình tâm đắc nhất/g, (f) => (f === 'cafe' ? 'Barista pha ly mình tâm đắc nhất' : 'Thợ làm bánh làm chiếc bánh mình tâm đắc nhất')],
  [/Đầu bếp và món tâm đắc/g, (f) => (f === 'cafe' ? 'Barista và ly tâm đắc' : 'Thợ làm bánh và chiếc bánh tâm đắc')],
  [/Bếp sạch, nguyên liệu tươi/g, (f) => (f === 'cafe' ? 'Quầy pha chế sạch, nguyên liệu tươi' : 'Bếp bánh sạch, nguyên liệu tươi')],
  [/Bàn hai người, món chia sẻ/g, (f) => (f === 'cafe' ? 'Hai ly cho hai bạn' : 'Một hộp bánh cho hai người')],
  [/[Nn]gười đứng bếp/g, (f) => (f === 'cafe' ? 'barista' : 'thợ làm bánh')],
  [/đầu bếp/g, (f) => (f === 'cafe' ? 'barista' : 'thợ làm bánh')],
  [/Đầu bếp/g, (f) => (f === 'cafe' ? 'Barista' : 'Thợ làm bánh')],
  [/món bán chạy/g, (f) => (f === 'cafe' ? 'đồ uống bán chạy' : 'bánh bán chạy')],
  [/đặt bàn/g, (f) => (f === 'cafe' ? 'order mang đi' : 'đặt bánh trước')],
  [/thực khách/g, () => 'khách'],
  // rt549: a café is walked into, not booked — the plan and the report say so (Tiệm Trà Vườn Nắng)
  [/Quảng cáo nhỏ cho 1 dịch vụ bán chạy/g, (f) => (f === 'cafe' ? 'Quảng cáo nhỏ cho đồ uống bán chạy' : 'Quảng cáo nhỏ cho bánh bán chạy')],
  [/Quảng cáo nhỏ cho 1 dịch vụ/g, (f) => (f === 'cafe' ? 'Quảng cáo nhỏ cho 1 món signature' : 'Quảng cáo nhỏ cho 1 loại bánh')],
  [/mang về bao nhiêu lịch hẹn/g, () => 'mang về bao nhiêu khách ghé quán'],
  [/Lý do đặt tuần này: khung giờ còn trống/g, () => 'Lý do ghé tuần này: ưu đãi giờ vắng'],
  [/Các khung giờ còn trống thật \(lấy từ lịch của tiệm\)/g, () => 'Khung giờ quán còn vắng, còn chỗ ngồi đẹp'],
  [/Còn chỗ tuần này/g, () => 'Chiều nay còn chỗ đẹp'],
  [/Khách muốn đến phải đặt được ngay/g, () => 'Khách muốn đến phải thấy ngay giá và đường tới quán'],
  [/Mỗi ảnh một dịch vụ/g, () => 'Mỗi ảnh một món'],
  [/tên dịch vụ, thời gian làm, giá từ menu/g, () => 'tên món, giá từ menu'],
];

/**
 * rt571 — a restaurant's plan said "thợ gửi qua mã QR", "dịch vụ gồm gì, mất bao
 * lâu", "lấy từ trang đặt lịch", "khung giờ còn trống trong lịch của tiệm": words
 * of a salon with a booking page (Pho Anh Vu East Vancouver). Said a kitchen's way,
 * for every food business; a café and a bakery get theirs first (DRINK_PHRASES).
 */
const FOOD_PHRASES: [RegExp, string][] = [
  // the month's subject names
  [/^Dịch vụ nổi bật$/g, 'Món nổi bật'],
  [/^Hình ảnh kết quả thực tế$/g, 'Hình ảnh món thực tế'],
  [/^Quy trình thực hiện dịch vụ$/g, 'Quy trình nấu'],
  [/^Mẹo chăm sóc tại nhà$/g, 'Mẹo ăn ngon tại nhà'],
  [/^Sản phẩm hoặc dịch vụ mới$/g, 'Món mới'],
  [/^Ưu đãi hoặc dịch vụ nổi bật$/g, 'Ưu đãi hoặc món nổi bật'],
  [/^Mời đặt lịch hoặc quay lại$/g, 'Mời ghé quán hoặc quay lại'],
  [/Ảnh cả đội, thợ gửi qua mã QR ở quầy/g, 'Ảnh cả đội, quán gửi vào kho ảnh'],
  [/Một ảnh không gian hoặc ảnh cả đội, thợ gửi qua mã QR ở quầy/g, 'Một ảnh không gian hoặc ảnh cả đội, quán gửi vào kho ảnh'],
  [/Một ảnh không gian thợ gửi qua mã QR ở quầy/g, 'Một ảnh không gian quán chụp bằng điện thoại'],
  [/(một )?ảnh thợ gửi qua mã QR ở quầy( sau khi làm xong)?/gi, 'Một ảnh quán chụp bằng điện thoại lúc món vừa ra'],
  [/thợ gửi qua mã QR ở quầy/g, 'quán gửi vào kho ảnh'],
  [/Mỗi ảnh một ý: dịch vụ gồm gì, mất bao lâu, giá từ menu của (tiệm|quán)/g, 'Mỗi ảnh một ý: món gồm gì, phần ăn, giá từ menu của quán'],
  [/: làm gì, bao lâu, giá từ menu/g, ': có gì trong tô, ăn thế nào, giá từ menu'],
  [/Chữ trên màn hình: tên dịch vụ, thời gian, giá từ menu/g, 'Chữ trên màn hình: tên món, giá từ menu'],
  [/Ghi tên dịch vụ/g, 'Ghi tên món'],
  [/rõ nhất của dịch vụ/g, 'rõ nhất của món'],
  [/Có ảnh trước và sau thì ghép cùng khung/g, 'Cận cảnh món, thấy rõ nước dùng và topping'],
  [/Chụp gần, đủ sáng là đủ/g, 'Chụp gần lúc món còn nóng, đủ sáng là đủ'],
  [/lấy từ trang đặt lịch( của (tiệm|quán))?/g, 'lấy từ menu và thông tin của quán'],
  [/Khung giờ còn trống thật trong tuần, lấy từ lịch của (tiệm|quán)/g, 'Món hoặc combo quán đang bán, giờ quán còn vắng trong tuần'],
  [/Chỗ trống tuần tới, lấy từ lịch của (tiệm|quán)/g, 'Món đặc biệt tuần tới, giờ mở cửa, order mang về'],
  [/khách đặt đích danh thợ/g, 'khách hỏi đúng món'],
  [/Lịch hẹn trong 48 giờ sau khi đăng/g, 'Lượt gọi, chỉ đường, order online trong 48 giờ sau khi đăng'],
  [/Lịch đặt qua link, khách cũ đặt lại/g, 'Lượt order online, chỉ đường; khách cũ quay lại'],
  [/khách cũ đặt lại/g, 'khách cũ quay lại'],
  [/bớt lo trước khi đặt/g, 'bớt lo trước khi ghé'],
  [/Khách cũ quay lại, khách mới đặt ngay/g, 'Khách cũ quay lại, khách mới ghé hoặc order ngay'],
  [/chuyên viên kiểm tra nội dung/g, 'quán kiểm tra nội dung'],
  [/Bình luận hỏi giá, lượt bấm đặt/g, 'Bình luận hỏi món, lượt bấm chỉ đường, order'],
  [/(^|[^\p{L}])thợ(?=[^\p{L}]|$)/gu, '$1nhân viên'],
  [/(^|[^\p{L}])Thợ(?=[^\p{L}]|$)/gu, '$1Nhân viên'],
];
export function foodWords(fam: Fam, text: string): string {
  if (fam !== 'food') return text;
  let t = text;
  for (const [re, to] of FOOD_PHRASES) t = t.replace(re, to);
  return t;
}

export function drinkWords(fam: Fam, text: string): string {
  if (fam !== 'cafe' && fam !== 'bakery') return text;
  let t = text;
  for (const [re, to] of DRINK_PHRASES) t = t.replace(re, to(fam));
  return t;
}

export function noBookWords(fam: Fam, text: string): string {
  if (fam !== 'garden' && fam !== 'shop' && fam !== 'garden_pro') return text;
  let t = text;
  if (fam === 'garden_pro') for (const [re, to] of PRO_PHRASES) t = t.replace(re, to);
  else for (const [re, to] of NO_BOOK_PHRASES) t = t.replace(re, to(fam));
  const staff = VOICE[fam].staff;
  return t.replace(/(^|[^\p{L}])thợ(?=[^\p{L}]|$)/gu, `$1${staff}`).replace(/(^|[^\p{L}])Thợ(?=[^\p{L}]|$)/gu, `$1${staff.charAt(0).toUpperCase()}${staff.slice(1)}`);
}

/** "tiệm" in a shared sentence, said the way this trade says it. */
/** rt737: a spa, a massage or head-wash shop has therapists and sessions; "mẫu" and "thợ" are a nail shop's words. */
export const BODY_FAMS: Fam[] = ['spa', 'massage', 'wash'];
const BODY_PHRASES: [RegExp, string][] = [
  [/Món \/ dịch vụ \/ mẫu mới tiệm đang có — hỏi tiệm hoặc xem menu mới nhất; chưa có gì mới thì làm mẫu theo mùa/g, 'Gói hoặc dịch vụ mới tiệm đang có — hỏi tiệm hoặc xem menu mới nhất; chưa có gì mới thì giới thiệu một gói ít người biết'],
  [/Khách xem mẫu và không khí tiệm/g, 'Khách xem không gian và cách tiệm làm'],
  [/Mẫu thật vừa làm hôm nay tại tiệm/g, 'Phòng và buổi làm thật hôm nay tại tiệm'],
  [/mẫu thật/g, 'buổi làm thật'], [/mẫu mới/g, 'gói mới'],
  [/(^|[^\p{L}])đích danh thợ/gu, '$1đích danh kỹ thuật viên'],
  [/(^|[^\p{L}])Thợ(?=[^\p{L}]|$)/gu, '$1Kỹ thuật viên'], [/(^|[^\p{L}])thợ(?=[^\p{L}]|$)/gu, '$1kỹ thuật viên'],
];
const bodyWords = (fam: Fam, text: string): string => (BODY_FAMS.includes(fam) ? BODY_PHRASES.reduce((t, [re, to]) => t.replace(re, to), text) : text);

export function placeWords(fam: Fam, text: string): string {
  const v = VOICE[fam];
  text = bodyWords(fam, foodWords(fam, drinkWords(fam, noBookWords(fam, text))));
  if (v.place === 'tiệm') return text;
  return text
    .replace(/(^|[^\p{L}])chủ tiệm(?=[^\p{L}]|$)/gu, `$1${fam === 'dental' ? 'bác sĩ chủ phòng khám' : fam === 'garden' || fam === 'garden_pro' ? 'chủ vườn' : fam === 'shop' ? 'chủ cửa hàng' : 'chủ quán'}`)
    .replace(/(^|[^\p{L}])Tiệm(?=[^\p{L}]|$)/gu, `$1${v.place.charAt(0).toUpperCase()}${v.place.slice(1)}`)
    .replace(/(^|[^\p{L}])tiệm(?=[^\p{L}]|$)/gu, `$1${v.place}`);
}
