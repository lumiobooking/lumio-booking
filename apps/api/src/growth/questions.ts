import { growthMoney, isVnd } from './money';
/**
 * rt460 — "6 CÂU ANH/CHỊ HỎI": the report opens with the six things an owner
 * actually asks, each answered Có / Không / Chưa đo được with one number
 * against last month and where that number comes from. A question Lumio
 * cannot answer yet says why and what fixes it — never a made-up zero.
 */

export type Answer = 'yes' | 'no' | 'same' | 'unknown' | 'none';
export interface OwnerQuestion { key: string; q: string; answer: Answer; big: string; sub: string; source: string; fix?: string; see?: string }

export interface QuestionFacts {
  state: 'live' | 'closed';
  dayCount: number;
  today: { booked: number; visits: number; newClients: number } | null;
  blind: boolean; unknownShow: number;
  now: { booked: number; visits: number; newClients: number; returning: number; salesCents: number | null; aiCalls: number };
  prev: { booked: number; visits: number; newClients: number; salesCents: number | null; aiCalls: number } | null;
  compareLabel: string | null;
  maps: { calls: number; directions: number } | null;
  mapsPrev: { calls: number; directions: number } | null;
  ads: { spendCents: number; metaCents: number; googleCents: number; metaBookings: number; googleBookings: number } | null;
  adsRunning: boolean;
  /** rt548: 'VN' → đồng */
  market?: string | null;
}

const money = (c: number) => '$' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: c % 100 ? 2 : 0 });
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
const trend = (a: number, b: number | null | undefined): Answer => (b === null || b === undefined ? (a > 0 ? 'yes' : 'no') : a > b ? 'yes' : a < b ? 'no' : 'same');
const vs = (a: number, b: number | null | undefined, label: string | null, isMoney: false | ((c: number) => string) = false) => {
  if (b === null || b === undefined || !label) return '';
  const p = pct(a, b);
  return `so với ${label}: ${isMoney ? isMoney(b) : b}${p === null ? '' : ` (${p >= 0 ? '+' : ''}${p}%)`}`;
};

export function ownerQuestions(f: QuestionFacts): OwnerQuestion[] {
  // rt548: a Vietnamese shop reads đồng (ad spend arrives × 100, sales in whole đồng)
  const M = (c: number, from: 'pos' | 'ads' = 'pos') => (isVnd(f.market) ? growthMoney(c, 'VN', from) : money(c));
  const out: OwnerQuestion[] = [];
  const p = f.prev;

  // 1. Hôm nay có thêm khách không?
  if (f.state === 'live' && f.today) {
    const t = f.today;
    out.push({
      key: 'today', q: 'Hôm nay có thêm khách không?', answer: t.booked || t.visits ? 'yes' : 'no',
      big: `${t.booked} lịch hẹn mới`, sub: f.blind ? 'Lượt khách hôm nay: quầy chưa bấm "Đã đến"' : `${t.visits} lượt khách đã đến · ${t.newClients} khách mới`,
      source: 'Lumio đếm, cập nhật trực tiếp', see: 'khach',
    });
  } else {
    const avg = f.dayCount ? Math.round((f.now.booked / f.dayCount) * 10) / 10 : 0;
    out.push({ key: 'today', q: 'Mỗi ngày có thêm khách không?', answer: avg > 0 ? 'yes' : 'no', big: `${avg} lịch hẹn mới mỗi ngày`, sub: 'Trung bình cả tháng', source: 'Lumio đếm', see: 'khach' });
  }

  // 2. Có khách mới đặt lịch không?
  out.push({
    key: 'new', q: 'Có khách mới đặt lịch không?', answer: trend(f.now.booked, p?.booked),
    big: `${f.now.booked} lịch hẹn mới`,
    sub: [vs(f.now.booked, p?.booked, f.compareLabel), f.blind ? '' : `${f.now.newClients} khách lần đầu đến tiệm`].filter(Boolean).join(' · '),
    source: 'Lumio đếm từ trang đặt lịch, tổng đài, tin nhắn và quầy', see: 'khach',
  });

  // 3. Tiệm có đông hơn không?
  if (f.blind) {
    out.push({ key: 'busier', q: 'Tiệm có đông hơn không?', answer: 'unknown', big: 'Chưa đo được', sub: `${f.unknownShow} lịch hẹn chưa biết khách có đến không`, source: 'Lượt khách đến tiệm', fix: 'Quầy bấm "Đã đến" khi khách tới, hoặc dùng check-in tại quầy.', see: 'du-lieu' });
  } else {
    out.push({ key: 'busier', q: 'Tiệm có đông hơn không?', answer: trend(f.now.visits, p?.visits), big: `${f.now.visits} lượt khách`, sub: [vs(f.now.visits, p?.visits, f.compareLabel), `${f.now.returning} khách cũ quay lại`].filter(Boolean).join(' · '), source: 'Lumio đếm: lịch hẹn đã đến + khách vào thẳng', see: 'khach' });
  }

  // 4. Tiền quảng cáo có hiệu quả không?
  if (f.ads && f.ads.spendCents > 0) {
    const a = f.ads;
    const got = a.metaBookings + a.googleBookings;
    out.push({
      key: 'ads', q: 'Tiền quảng cáo có hiệu quả không?', answer: got ? 'yes' : 'no',
      big: got ? `${M(Math.round(a.spendCents / got), 'ads')} mỗi lịch hẹn` : `Chi ${M(a.spendCents, 'ads')}, chưa ra lịch hẹn`,
      sub: [`Đã chi ${M(a.spendCents, 'ads')}`, a.metaCents ? `Facebook/Instagram ${M(a.metaCents, 'ads')} → ${a.metaBookings} lịch hẹn` : '', a.googleCents ? `Google Ads ${M(a.googleCents, 'ads')} → ${a.googleBookings} lịch hẹn` : ''].filter(Boolean).join(' · '),
      source: 'Tiền chi: chuyên viên nhập · lịch hẹn: Lumio đếm theo nguồn', see: 'he-thong',
    });
  } else if (f.adsRunning) {
    out.push({ key: 'ads', q: 'Tiền quảng cáo có hiệu quả không?', answer: 'unknown', big: 'Chưa đo được', sub: 'Quảng cáo đang chạy nhưng chưa có số tiền đã chi tháng này', source: 'Tiền quảng cáo', fix: 'Chuyên viên nhập số tiền đã chi ở mục này.', see: 'he-thong' });
  } else {
    out.push({ key: 'ads', q: 'Tiền quảng cáo có hiệu quả không?', answer: 'none', big: 'Chưa chạy quảng cáo', sub: 'Tháng này tiệm không tốn tiền quảng cáo', source: 'Tiền quảng cáo', see: 'he-thong' });
  }

  // 5. Có thêm cuộc gọi không?
  if (f.maps || f.now.aiCalls) {
    const now = (f.maps?.calls ?? 0) + f.now.aiCalls;
    const before = f.mapsPrev || p ? (f.mapsPrev?.calls ?? 0) + (p?.aiCalls ?? 0) : null;
    out.push({
      key: 'calls', q: 'Có thêm cuộc gọi không?', answer: trend(now, before),
      big: `${now} cuộc gọi`,
      sub: [f.maps ? `${f.maps.calls} khách bấm gọi từ Google Maps · ${f.maps.directions} khách bấm chỉ đường` : '', f.now.aiCalls ? `${f.now.aiCalls} cuộc tổng đài AI nghe` : '', vs(now, before, f.compareLabel)].filter(Boolean).join(' · '),
      source: f.maps ? 'Google Business Profile (trễ 2–3 ngày) + tổng đài AI' : 'Tổng đài AI', see: 'thay-gi',
    });
  } else {
    out.push({ key: 'calls', q: 'Có thêm cuộc gọi không?', answer: 'unknown', big: 'Chưa đo được', sub: 'Chưa đọc được cuộc gọi từ Google Maps', source: 'Google Business Profile', fix: 'Nối hồ sơ Google của tiệm với Lumio.', see: 'thay-gi' });
  }

  // 6. Doanh thu có tăng không?
  if (f.now.salesCents === null) {
    out.push({ key: 'revenue', q: 'Doanh thu có tăng không?', answer: 'unknown', big: 'Chưa đo được', sub: 'Tiệm chưa tính tiền trên Lumio', source: 'Hoá đơn', fix: 'Tính tiền trên Lumio, nối Square, hoặc chủ tiệm báo tổng doanh thu mỗi thứ Hai.', see: 'du-lieu' });
  } else {
    out.push({ key: 'revenue', q: 'Doanh thu có tăng không?', answer: trend(f.now.salesCents, p?.salesCents ?? null), big: M(f.now.salesCents), sub: vs(f.now.salesCents, p?.salesCents ?? null, f.compareLabel, (c) => M(c)), source: 'Hoá đơn đã thanh toán trên Lumio', see: 'khach' });
  }
  return out;
}
