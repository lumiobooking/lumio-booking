/**
 * rt470 — the agency playbook, read against the salon's own numbers.
 *
 *  1. leaks()       — "Khách đang mất ở bước nào": the path from being seen to
 *                     coming back, and which of the seven known leaks is open.
 *  2. situations()  — "Không để mất khách đã có nhu cầu": each moment a client
 *                     with a need could be lost, the Lumio system that catches
 *                     it, and what it caught this month.
 *  3. tradeChannels() — the channels that matter for THIS trade (nail & beauty,
 *                     spa & massage, F&B), and whether the salon has them.
 *  4. adPlan()      — how an ad budget is split at each level, where the salon
 *                     is, and the Meta ad formats to run.
 *
 * Pure. The numbers are counted in GrowthService; nothing here is invented: a
 * step that cannot be measured says so and says what would measure it.
 */
import type { Mode } from './measure-mode';
import type { SystemFacts } from './systems';

export interface PlaybookFacts extends SystemFacts {
  /** Google Business Profile: people who saw the listing, and who acted on it. */
  gbp: { views: number; calls: number; directions: number; website: number } | null;
  gbpPrev: { views: number } | null;
  visits: number; returning: number; newClients: number;
  /** Appointments the counter never closed (arrived / no-show unknown). */
  unknownShow: number;
  salesPrevCents: number | null;
  spend: { metaCents: number; googleCents: number } | null;
  afterHours: number;
  selfMoves: number;
  waitNotified: number; waitConverted: number;
  tiktok: boolean;
  /** rt528: how this business is measured — appointments on Lumio, or contacts and visits */
  mode?: Mode;
  /** rt528: restaurants, cafés, bánh mì — their own words ("quán", "thực khách") */
  fnb?: boolean;
  /** rt536: premium goods sold by viewing and project (from the business brief); architects among the buyers */
  pro?: boolean;
  architects?: boolean;
  /** rt535: where the business trades (VN → budgets in đồng) */
  market?: string | null;
  /** rt583: whole months the business has been on Lumio — before ~3, most visitors are first visits by nature */
  lumioMonths?: number;
}

const ch = (f: SystemFacts, ...k: string[]) => k.reduce((n, x) => n + (f.byChannel[x] ?? 0), 0);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const n = (x: number) => x.toLocaleString('en-US');
import { growthMoney, isVnd } from './money';
const ONLINE = ['gmap', 'facebook', 'instagram', 'messenger', 'zalo', 'website', 'lumiolink', 'online'];

// ------------------------------------------------------------------ 1. leaks

export interface FunnelStep { key: string; label: string; value: number | null; note: string }
export type LeakState = 'warn' | 'ok' | 'unknown';
export interface Leak { key: string; symptom: string; sign: string; state: LeakState; check: string; lumio: string }
export interface LeakReport { steps: FunnelStep[]; leaks: Leak[]; worst: string | null }

/**
 * rt569: "Ít lượt hiển thị" from the area grid only when the shop is clearly
 * behind its rivals — within a couple of points of the best rival, or top 3 at
 * its own door, is not a weak grid (a dense city spreads every shop thin).
 */
function gridWeak(top: { top3: number; of: number; best?: number; atShop?: number | null } | null | undefined): boolean {
  if (!top || !(top.of > 0) || top.top3 / top.of >= 0.2) return false;
  if (typeof top.best === 'number' && top.top3 >= top.best - Math.max(2, Math.round(top.of * 0.08))) return false;
  if (typeof top.atShop === 'number' && top.atShop <= 3) return false;
  return true;
}

export function leaks(f: PlaybookFacts): LeakReport {
  if (f.mode === 'walkin') return walkinLeaks(f);
  const g = f.gbp;
  const interested = g ? g.calls + g.directions + g.website : null;
  const blind = f.visits === 0 && f.unknownShow > 0;
  const steps: FunnelStep[] = [
    { key: 'seen', label: 'Thấy tiệm trên Google', value: g ? g.views : null, note: g ? 'Lượt hiện trên Google Maps và tìm kiếm' : 'Cần nối hồ sơ Google' },
    { key: 'act', label: 'Gọi, chỉ đường, nhắn tin', value: interested === null && !f.messengerThreads && !f.calls ? null : (interested ?? 0) + f.messengerThreads + f.calls, note: 'Bấm gọi, chỉ đường, vào web, nhắn tin, gọi tổng đài AI' },
    { key: 'booked', label: 'Đặt lịch', value: f.booked, note: `${ch(f, ...ONLINE)} lịch khách tự đặt online` },
    { key: 'came', label: 'Đến tiệm', value: blind ? null : f.visits, note: blind ? 'Quầy chưa bấm "Đã đến"' : `${f.noShow} khách bỏ hẹn` },
    { key: 'back', label: 'Quay lại', value: blind ? null : f.returning, note: 'Khách cũ quay lại trong tháng' },
  ];

  const L: Leak[] = [];
  // 1. Ít lượt hiển thị
  {
    const top = f.mapTop3;
    const weakGrid = gridWeak(top);
    const fell = g && f.gbpPrev && f.gbpPrev.views > 0 && g.views < f.gbpPrev.views * 0.8;
    L.push({
      key: 'views', symptom: 'Ít lượt hiển thị',
      sign: g ? [`${n(g.views)} lượt thấy tiệm`, f.gbpPrev ? `tháng trước ${n(f.gbpPrev.views)}` : '', top ? `top 3 ở ${top.top3}/${top.of} điểm quanh tiệm` : ''].filter(Boolean).join(' · ') : (top ? `Top 3 ở ${top.top3}/${top.of} điểm quanh tiệm` : 'Chưa đọc được lượt hiển thị'),
      state: !g && !top ? 'unknown' : fell || weakGrid ? 'warn' : 'ok',
      check: 'Nhu cầu, ngân sách, khu vực, từ khoá',
      lumio: 'Tối ưu hồ sơ Google, thêm từ khoá theo khu vực, mở rộng bán kính quảng cáo',
    });
  }
  // 2. Có hiển thị nhưng ít click
  {
    const rate = g && g.views >= 200 ? (g.calls + g.directions + g.website) / g.views : null;
    L.push({
      key: 'clicks', symptom: 'Có hiển thị nhưng ít người bấm',
      sign: g ? `${n(g.calls + g.directions + g.website)} lượt bấm gọi, chỉ đường, vào web · ${g.views ? ((100 * (g.calls + g.directions + g.website)) / g.views).toFixed(1) : '0'}% số người thấy` : 'Chưa đọc được lượt bấm',
      state: rate === null ? 'unknown' : rate < 0.03 ? 'warn' : 'ok',
      check: 'Mẫu quảng cáo, ưu đãi, thông điệp, ảnh đại diện',
      lumio: 'Đổi ảnh bìa và ảnh dịch vụ, viết lại ưu đãi, thử mẫu quảng cáo mới',
    });
  }
  // 3. Nhiều click nhưng không liên hệ / đặt
  {
    const web = g?.website ?? 0;
    const viaWeb = ch(f, 'website', 'lumiolink', 'online');
    L.push({
      key: 'web', symptom: 'Nhiều người vào web nhưng không đặt lịch',
      sign: g ? `${n(web)} lượt vào web · ${viaWeb} lịch đặt từ web và link` : 'Chưa đọc được lượt vào web',
      state: !g || web < 20 ? (g ? 'ok' : 'unknown') : viaWeb / web < 0.05 ? 'warn' : 'ok',
      check: 'Website, giá, đánh giá, trải nghiệm đặt lịch',
      lumio: 'Gắn nút đặt lịch rõ trên web, hiện giá và đánh giá, rút gọn các bước đặt',
    });
  }
  // 4. Nhiều tin nhắn nhưng không đặt lịch
  {
    const fromChat = ch(f, 'messenger', 'facebook', 'instagram', 'zalo');
    L.push({
      key: 'chat', symptom: 'Nhiều tin nhắn nhưng không đặt lịch',
      sign: f.messengerThreads ? `${f.messengerThreads} khách nhắn · ${fromChat} lịch hẹn từ tin nhắn và mạng xã hội (${pct(fromChat, f.messengerThreads)}%)` : 'Chưa có tin nhắn trong tháng',
      state: f.messengerThreads < 10 ? (f.messengerThreads ? 'ok' : 'unknown') : fromChat / f.messengerThreads < 0.15 ? 'warn' : 'ok',
      check: 'Cách tư vấn, mức giá, lịch trống',
      lumio: 'Xem lại hội thoại, cho AI gửi link đặt lịch và giờ trống ngay trong tin nhắn',
    });
  }
  // 5. Nhiều booking nhưng không đến
  L.push({
    key: 'noshow', symptom: 'Nhiều lịch hẹn nhưng khách không đến',
    sign: blind ? `${f.unknownShow} lịch hẹn chưa biết khách có đến không` : `${f.noShow} khách bỏ hẹn / ${f.booked} lịch hẹn (${pct(f.noShow, f.booked)}%)`,
    state: blind ? 'unknown' : f.booked >= 10 && f.noShow / f.booked > 0.1 ? 'warn' : 'ok',
    check: 'Nhắc lịch, đặt cọc, chất lượng lịch đặt',
    lumio: f.depositOn ? 'Kiểm tra tin nhắc lịch đã gửi, siết đặt cọc cho dịch vụ dài' : 'Bật đặt cọc cho dịch vụ dài, nhắc lịch trước 24 giờ và 2 giờ',
  });
  // 6. Có khách mới nhưng không quay lại
  L.push({
    key: 'return', symptom: 'Có khách mới nhưng không quay lại',
    sign: blind ? 'Chưa đếm được lượt khách đến' : `${f.returning} khách cũ quay lại / ${f.visits} lượt khách (${pct(f.returning, f.visits)}%)`,
    // rt583: a business new to Lumio has almost only first visits on record — that is not a leak yet.
    state: blind || f.visits < 10 || (f.lumioMonths ?? 99) < 3 ? 'unknown' : f.returning / f.visits < 0.3 ? 'warn' : 'ok',
    ...(!blind && (f.lumioMonths ?? 99) < 3 ? { sign: `Mới dùng Lumio chưa tới 3 tháng: ${f.newClients} khách mới đang tới lúc quay lại lần 2` } : {}),
    check: 'Chất lượng dịch vụ, chăm sóc sau khi làm',
    lumio: 'Tin cảm ơn và mời quay lại đúng nhịp, tích điểm, nhắc khách lâu chưa quay lại',
  });
  // 7. Doanh thu tăng nhưng lợi nhuận giảm
  {
    const spend = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
    // rt548: ad spend is × 100 even in đồng; a VN shop's sales are whole đồng
    const share = spend && f.salesCents ? (isVnd(f.market) ? spend / 100 : spend) / f.salesCents : null;
    const up = f.salesCents !== null && f.salesPrevCents !== null && f.salesCents > f.salesPrevCents;
    L.push({
      key: 'profit', symptom: 'Doanh thu tăng nhưng lợi nhuận giảm',
      sign: share !== null ? `Quảng cáo ${growthMoney(spend, f.market, 'ads')} = ${Math.round(share * 100)}% doanh thu ${growthMoney(f.salesCents ?? 0, f.market)}` : f.salesCents === null ? 'Tiệm chưa tính tiền trên Lumio' : 'Chưa nhập tiền quảng cáo tháng này',
      state: share === null ? 'unknown' : up && share > 0.3 ? 'warn' : 'ok',
      check: 'Giá dịch vụ, giảm giá, chi phí thu hút một khách',
      lumio: 'Giảm ưu đãi giảm giá sâu, dồn ngân sách vào kênh có giá mỗi lịch hẹn thấp',
    });
  }
  const worst = L.find((x) => x.state === 'warn')?.key ?? null;
  return { steps, leaks: L, worst };
}

/**
 * rt528 — the same reading for a business that does not book on Lumio: no
 * "đặt lịch", no "đến tiệm" count the counter never makes. What Google and the
 * channels count, and the leaks that can be seen from those.
 */
function walkinLeaks(f: PlaybookFacts): LeakReport {
  const g = f.gbp;
  const place = f.fnb ? 'quán' : 'tiệm';
  const steps: FunnelStep[] = [
    { key: 'seen', label: `Thấy ${place} trên Google`, value: g ? g.views : null, note: g ? 'Lượt hiện trên Google Maps và tìm kiếm' : 'Cần nối hồ sơ Google' },
    { key: 'act', label: 'Gọi, chỉ đường, vào web', value: g ? g.calls + g.directions + g.website : null, note: g ? `${n(g.calls)} gọi · ${n(g.directions)} chỉ đường · ${n(g.website)} vào web` : 'Cần nối hồ sơ Google' },
    { key: 'msg', label: 'Nhắn tin', value: f.messengerThreads || null, note: f.messengerThreads ? `${f.messengerReplies} tin AI đã trả lời` : 'Chưa nối trang Facebook / Instagram' },
    { key: 'review', label: 'Đánh giá Google mới', value: f.gbpConnected ? f.reviews : null, note: f.gbpConnected ? `${f.reviewReplies} lần trả lời đánh giá` : 'Cần nối hồ sơ Google' },
  ];
  const L: Leak[] = [];
  {
    const top = f.mapTop3;
    const weakGrid = gridWeak(top);
    const fell = g && f.gbpPrev && f.gbpPrev.views > 0 && g.views < f.gbpPrev.views * 0.8;
    L.push({
      key: 'views', symptom: 'Ít lượt hiển thị',
      sign: g ? [`${n(g.views)} lượt thấy ${place}`, f.gbpPrev ? `tháng trước ${n(f.gbpPrev.views)}` : '', top ? `top 3 ở ${top.top3}/${top.of} điểm quanh ${place}` : ''].filter(Boolean).join(' · ') : (top ? `Top 3 ở ${top.top3}/${top.of} điểm quanh ${place}` : 'Chưa nối hồ sơ Google'),
      state: !g && !top ? 'unknown' : fell || weakGrid ? 'warn' : 'ok',
      check: 'Nhu cầu, khu vực, từ khoá, ảnh và giờ mở cửa trên Google',
      lumio: `Tối ưu hồ sơ Google, ảnh ${f.fnb ? 'món' : 'dịch vụ'} mới mỗi tuần, từ khoá theo khu vực`,
    });
  }
  {
    const acts = g ? g.calls + g.directions + g.website : 0;
    const rate = g && g.views >= 200 ? acts / g.views : null;
    L.push({
      key: 'clicks', symptom: 'Có hiển thị nhưng ít người gọi, chỉ đường',
      sign: g ? `${n(acts)} lượt gọi, chỉ đường, vào web · ${g.views ? ((100 * acts) / g.views).toFixed(1) : '0'}% số người thấy` : 'Chưa đọc được lượt bấm trên Google',
      state: rate === null ? 'unknown' : rate < 0.03 ? 'warn' : 'ok',
      check: f.fnb ? 'Ảnh món, menu và giá, giờ mở cửa, đánh giá' : 'Ảnh, bảng giá, giờ mở cửa, đánh giá',
      lumio: f.fnb ? 'Thay ảnh bìa và ảnh món, đưa menu và giá lên Google, gắn nút gọi và đặt món' : 'Thay ảnh bìa và ảnh dịch vụ, đưa bảng giá lên Google, gắn nút gọi',
    });
  }
  L.push({
    key: 'chat', symptom: 'Khách nhắn tin nhưng chưa được trả lời kịp',
    sign: f.messengerThreads ? `${f.messengerThreads} khách nhắn · ${f.messengerReplies} tin AI đã trả lời` : 'Chưa có tin nhắn trong tháng',
    state: f.messengerThreads < 5 ? (f.messengerThreads ? 'ok' : 'unknown') : f.messengerReplies === 0 ? 'warn' : 'ok',
    check: 'Ai trả lời tin nhắn, trả lời sau bao lâu',
    lumio: f.fnb ? 'Bật AI trả lời: gửi menu, giờ mở cửa, địa chỉ và link đặt bàn hoặc đặt món' : 'Bật AI trả lời: gửi bảng giá, giờ mở cửa và cách liên hệ',
  });
  L.push({
    key: 'return', symptom: `Khách ghé một lần rồi không quay lại`,
    sign: f.loyaltyOn ? `${f.loyaltyClients} khách có điểm tích luỹ trong tháng` : `Chưa đếm được: ${place} chưa bật tích điểm hoặc thẻ quà trên Lumio`,
    state: 'unknown',
    check: f.fnb ? 'Chất lượng món, phục vụ, lý do để khách quay lại' : 'Chất lượng dịch vụ, lý do để khách quay lại',
    lumio: 'Tích điểm hoặc thẻ quà để đếm và giữ khách quen, quà sinh nhật, mời khách lâu không ghé',
  });
  const worst = L.find((x) => x.state === 'warn')?.key ?? null;
  return { steps, leaks: L, worst };
}

// -------------------------------------------------------------- 2. situations

export type SitState = 'on' | 'off' | 'partial';
export interface Situation { key: string; situation: string; solution: string; state: SitState; result: string }

export function situations(f: PlaybookFacts): Situation[] {
  // rt528: a business not booking on Lumio — the situations it really has, no booking, no no-show.
  if (f.mode === 'walkin') {
    const place = f.fnb ? 'quán' : 'tiệm';
    return [
      { key: 'busy', situation: `Khách gọi lúc ${place} bận`, solution: f.fnb ? 'Tổng đài AI nghe máy, trả lời menu, giờ mở cửa, đặt bàn' : 'Tổng đài AI nghe máy, trả lời giá và giờ mở cửa', state: f.calls ? 'on' : 'off', result: f.calls ? `${f.calls} cuộc AI nghe` : 'Chưa bật tổng đài AI' },
      { key: 'price', situation: f.fnb ? 'Khách hỏi menu, giá trên Facebook, Instagram' : 'Khách hỏi giá trên Facebook, Instagram', solution: f.fnb ? 'AI trả lời tin nhắn, gửi menu, địa chỉ, link đặt món' : 'AI trả lời tin nhắn, gửi bảng giá và địa chỉ', state: f.messengerReplies ? 'on' : f.messengerThreads ? 'partial' : 'off', result: f.messengerReplies ? `${f.messengerThreads} khách nhắn · ${f.messengerReplies} tin AI trả lời` : f.messengerThreads ? `${f.messengerThreads} khách nhắn, chưa bật AI trả lời` : 'Chưa nối trang Facebook / Instagram' },
      { key: 'find', situation: `Khách tìm ${place} trên Google Maps`, solution: 'Hồ sơ Google đủ ảnh, giờ, menu và giá; nút gọi, chỉ đường', state: f.gbpConnected ? 'on' : 'off', result: f.gbp ? `${f.gbp.calls} cuộc gọi · ${f.gbp.directions} lượt chỉ đường` : 'Chưa nối hồ sơ Google' },
      { key: 'review', situation: 'Khách xem đánh giá trước khi chọn', solution: 'Xin đánh giá bằng mã QR, trả lời mọi đánh giá trong ngày', state: f.reviewReplies ? 'on' : f.gbpConnected ? 'partial' : 'off', result: f.gbpConnected ? `${f.reviews} đánh giá mới · ${f.reviewReplies} lần trả lời` : 'Chưa nối hồ sơ Google' },
      { key: 'regular', situation: 'Khách ghé một lần rồi quên', solution: 'Tích điểm, quà sinh nhật, tin mời khách lâu không ghé', state: f.loyaltyOn ? 'on' : 'off', result: f.loyaltyOn ? `${f.loyaltyClients} khách tích điểm trong tháng` : 'Chưa bật tích điểm' },
      { key: 'gift', situation: 'Khách muốn mua quà tặng', solution: `Thẻ quà của ${place}, xem số dư trên điện thoại`, state: f.giftCards ? 'on' : 'off', result: f.giftCards ? `${f.giftCards} thẻ quà bán được` : 'Chưa bán thẻ quà' },
    ];
  }
  const online = ch(f, ...ONLINE);
  const chat = ch(f, 'messenger', 'facebook', 'instagram', 'zalo');
  return [
    { key: 'busy', situation: 'Khách gọi lúc tiệm bận', solution: 'Tổng đài AI nghe máy, đặt lịch giúp', state: f.calls ? 'on' : 'off', result: f.calls ? `${f.calls} cuộc AI nghe · ${f.callsBooked} thành lịch hẹn` : 'Chưa bật tổng đài AI' },
    { key: 'after', situation: 'Khách gọi hoặc tìm tiệm ngoài giờ', solution: 'AI tư vấn và đặt lịch online 24/7', state: online ? 'on' : 'partial', result: `${f.afterHours} lịch đặt ngoài giờ (20h–8h)` },
    { key: 'price', situation: 'Khách hỏi giá trên Facebook, Instagram', solution: 'AI trả lời tin nhắn và gửi link đặt', state: f.messengerReplies ? 'on' : f.messengerThreads ? 'partial' : 'off', result: f.messengerReplies ? `${f.messengerThreads} khách nhắn · ${f.messengerReplies} tin AI trả lời · ${chat} lịch hẹn` : f.messengerThreads ? `${f.messengerThreads} khách nhắn nhưng AI chưa trả lời tin nào: cần bật trả lời tự động` : 'Chưa bật trả lời tin nhắn' },
    { key: 'slots', situation: 'Khách hỏi còn giờ trống không', solution: 'Lịch trống đồng bộ, khách tự xem', state: 'on', result: `${online} lịch khách tự chọn giờ` },
    { key: 'nocall', situation: 'Khách không muốn gọi điện', solution: 'Đặt lịch online', state: online ? 'on' : 'partial', result: f.booked ? `${online}/${f.booked} lịch hẹn đặt online (${pct(online, f.booked)}%)` : 'Chưa có lịch hẹn trong tháng' },
    { key: 'forget', situation: 'Khách quên lịch', solution: 'SMS và email nhắc lịch', state: f.sms + f.emails ? 'on' : 'off', result: f.sms + f.emails ? `${f.sms} tin SMS · ${f.emails} email đã gửi` : 'Chưa gửi tin nhắc trong tháng' },
    { key: 'noshow', situation: 'Khách thường xuyên bỏ hẹn', solution: 'Đặt cọc khi đặt lịch', state: f.depositOn ? 'on' : 'off', result: f.depositOn ? `Đang bật · ${f.noShow} khách bỏ hẹn` : `Chưa bật${f.noShow ? ` · ${f.noShow} khách bỏ hẹn trong tháng` : ''}` },
    { key: 'move', situation: 'Khách muốn đổi lịch', solution: 'Khách tự đổi lịch theo chính sách của tiệm', state: 'on', result: `${f.selfMoves} lần khách tự đổi, quầy không phải nghe máy` },
    { key: 'cancel', situation: 'Tiệm có lịch vừa bị huỷ', solution: 'Danh sách chờ báo khách vào chỗ trống', state: f.waitNotified || f.waitConverted ? 'on' : 'partial', result: f.waitNotified || f.waitConverted ? `${f.waitNotified} khách được báo · ${f.waitConverted} khách vào chỗ trống` : 'Chưa có khách trong danh sách chờ' },
  ];
}

// ---------------------------------------------------------- 3. trade channels

export type TradeGroup = 'beauty' | 'spa' | 'fnb' | 'retail';
export const GROUP_NAME: Record<TradeGroup, string> = { beauty: 'Nail & Beauty', spa: 'Spa & Massage', fnb: 'Nhà hàng & F&B', retail: 'Nhà vườn, cửa hàng' };

/** The trade's column in the agency's channel table. */
export function tradeGroup(trade: string): TradeGroup {
  const t = String(trade ?? '').toUpperCase();
  if (['SPA', 'MASSAGE', 'WASH'].includes(t)) return 'spa';
  if (['RESTAURANT', 'FAST_FOOD', 'CAFE', 'BAKERY', 'BUBBLE_TEA'].includes(t)) return 'fnb';
  // rt535: a garden or any business outside beauty and food — sold by call, message, visit.
  if (['GARDEN', 'GARDEN_PRO', 'SERVICE', 'REAL_ESTATE'].includes(t)) return 'retail';
  return 'beauty';
}

type Prio = 'Rất cao' | 'Cao' | 'Khá cao' | 'Hỗ trợ' | 'Tuỳ mô hình' | 'Không cần' | 'Cao nếu có dữ liệu phù hợp';
const CHANNELS: { key: string; name: string; prio: Record<TradeGroup, Prio>; why: string }[] = [
  { key: 'maps', name: 'Google Maps', prio: { beauty: 'Rất cao', spa: 'Rất cao', fnb: 'Rất cao', retail: 'Rất cao' }, why: 'Khách quanh tiệm tìm và chọn ngay trên bản đồ' },
  { key: 'gads', name: 'Google Search Ads', prio: { beauty: 'Cao', spa: 'Cao', fnb: 'Tuỳ mô hình', retail: 'Cao' }, why: 'Đón người đang tìm đúng dịch vụ' },
  { key: 'meta', name: 'Facebook Ads', prio: { beauty: 'Cao', spa: 'Cao', fnb: 'Cao', retail: 'Cao' }, why: 'Tạo nhu cầu bằng hình ảnh và ưu đãi' },
  { key: 'ig', name: 'Instagram', prio: { beauty: 'Cao', spa: 'Khá cao', fnb: 'Cao', retail: 'Khá cao' }, why: 'Khách xem mẫu và không khí tiệm' },
  { key: 'tiktok', name: 'TikTok', prio: { beauty: 'Hỗ trợ', spa: 'Hỗ trợ', fnb: 'Cao', retail: 'Cao' }, why: 'Video ngắn kéo khách trẻ' },
  { key: 'booking', name: 'Booking', prio: { beauty: 'Rất cao', spa: 'Rất cao', fnb: 'Tuỳ mô hình', retail: 'Không cần' }, why: 'Biến người quan tâm thành lịch hẹn' },
  { key: 'zalo', name: 'Zalo, Messenger, gọi điện', prio: { beauty: 'Không cần', spa: 'Không cần', fnb: 'Không cần', retail: 'Rất cao' }, why: 'Khách hỏi giá, xin ảnh cây, chốt đơn qua tin nhắn và cuộc gọi' },
  { key: 'order', name: 'Online Ordering', prio: { beauty: 'Không cần', spa: 'Không cần', fnb: 'Rất cao', retail: 'Không cần' }, why: 'Khách đặt món mang về, giao tận nơi' },
  { key: 'sms', name: 'SMS mời khách quay lại', prio: { beauty: 'Cao', spa: 'Cao', fnb: 'Cao nếu có dữ liệu phù hợp', retail: 'Cao nếu có dữ liệu phù hợp' }, why: 'Gọi lại khách cũ, chi phí thấp nhất' },
  { key: 'loyalty', name: 'Tích điểm (Loyalty)', prio: { beauty: 'Cao', spa: 'Cao', fnb: 'Rất cao', retail: 'Hỗ trợ' }, why: 'Cho khách lý do quay lại' },
  { key: 'review', name: 'Đánh giá Google', prio: { beauty: 'Rất cao', spa: 'Rất cao', fnb: 'Rất cao', retail: 'Rất cao' }, why: 'Khách so sao trước khi chọn tiệm' },
];
const RANK: Record<Prio, number> = { 'Rất cao': 0, 'Cao': 1, 'Cao nếu có dữ liệu phù hợp': 1, 'Khá cao': 2, 'Tuỳ mô hình': 3, 'Hỗ trợ': 4, 'Không cần': 9 };

export interface TradeChannel { key: string; name: string; priority: Prio; why: string; has: boolean | null; gap: boolean }

export function tradeChannels(group: TradeGroup, f: PlaybookFacts): { group: string; rows: TradeChannel[] } {
  const has: Record<string, boolean | null> = {
    maps: f.gbpConnected, gads: f.googleAds, meta: f.metaAds, ig: f.posts > 0 || f.metaAds || ch(f, 'instagram') > 0,
    tiktok: f.tiktok, booking: true, order: null, zalo: ch(f, 'messenger', 'zalo') > 0 || (f.gbp?.calls ?? 0) > 0 || null, sms: f.sms > 0, loyalty: f.loyaltyOn, review: f.gbpConnected,
  };
  const base = CHANNELS.map((c) => ({ key: c.key, name: c.name, priority: c.prio[group], why: c.why, has: has[c.key] ?? null, gap: false }));
  // rt536: a premium garden sold by viewing and project — people search the tree by name, watch it on video, and book a visit.
  const pro: TradeChannel[] = group === 'retail' && f.pro ? [
    { key: 'web', name: 'Website, bài SEO theo tên cây', priority: 'Rất cao', why: 'Khách tìm đúng tên cây, dáng, giá trước khi liên hệ', has: f.websites > 0, gap: false },
    { key: 'youtube', name: 'YouTube, video dài', priority: 'Cao', why: 'Tour vườn, hành trình cây, cẩu lắp: khách mua cây giá trị cao xem kỹ trước khi đến', has: null, gap: false },
    ...(f.architects ? [{ key: 'architect', name: 'Kiến trúc sư, đơn vị cảnh quan', priority: 'Cao' as Prio, why: 'Gửi hồ sơ cây có mã và số đo để đưa vào bản vẽ', has: null, gap: false }] : []),
  ] : [];
  const rows = [...base.map((r) => (group === 'retail' && f.pro
      ? r.key === 'booking' ? { ...r, name: 'Đặt lịch xem cây', priority: 'Cao' as Prio, why: 'Khách đến vườn xem cây tận nơi trước khi chốt' }
        : r.key === 'gads' ? { ...r, priority: 'Rất cao' as Prio, why: 'Đón người đang tìm đúng tên cây' }
          : r.key === 'loyalty' || r.key === 'sms' ? { ...r, priority: 'Không cần' as Prio } : r
      : r)), ...pro]
    .filter((r) => r.priority !== 'Không cần')
    .map((r) => ({ ...r, gap: r.has === false && RANK[r.priority] <= 1 }))
    .sort((a, b) => RANK[a.priority] - RANK[b.priority]);
  return { group: GROUP_NAME[group], rows };
}

// ---------------------------------------------------------------- 4. ad plan

export interface AdTier { budget: string; minCents: number; google: string; meta: string; aim: string }
export const AD_TIERS: AdTier[] = [
  { budget: '$150', minCents: 1, google: 'Chọn một kênh', meta: 'hoặc chọn Meta', aim: 'Kiểm tra nhu cầu' },
  { budget: '$300', minCents: 22_500, google: '$300', meta: '$0', aim: 'Ưu tiên Search cho ngành có nhu cầu tìm kiếm' },
  { budget: '$500', minCents: 40_000, google: '$350', meta: '$150', aim: 'Tìm khách và tạo nhu cầu' },
  { budget: '$750', minCents: 62_500, google: '$450', meta: '$300', aim: 'Kết hợp hai kênh' },
  { budget: '$1.000', minCents: 87_500, google: '$600', meta: '$400', aim: 'Mở rộng chiến dịch hiệu quả' },
  { budget: '$1.500+', minCents: 125_000, google: 'Theo dữ liệu', meta: 'Theo dữ liệu', aim: 'Tăng trưởng có kiểm soát' },
];
export const META_FORMATS = [
  { name: 'Video trải nghiệm tại tiệm', aim: 'Tạo nhu cầu' },
  { name: 'Ảnh dịch vụ đẹp', aim: 'Thu hút sự quan tâm' },
  { name: 'Feedback khách thật', aim: 'Tăng niềm tin' },
  { name: 'Ưu đãi hoặc giờ trống', aim: 'Thúc đẩy hành động' },
];

/** rt535: what a garden or a shop shows in its ads — never "giờ trống". */
export const META_FORMATS_RETAIL = [
  { name: 'Video một vòng quanh vườn, cửa hàng', aim: 'Tạo nhu cầu' },
  { name: 'Ảnh sản phẩm thật, có giá', aim: 'Thu hút sự quan tâm' },
  { name: 'Khách nhận hàng, cây đặt tại nhà khách', aim: 'Tăng niềm tin' },
  { name: 'Quà theo dịp lễ, hàng mới về', aim: 'Thúc đẩy hành động' },
];
/** rt535: the same steps in Vietnamese đồng for a business that trades in Vietnam (amounts × 100, like cents). */
export const AD_TIERS_VN: AdTier[] = [
  { budget: '3 triệu', minCents: 1, google: 'Chọn một kênh', meta: 'hoặc chọn Meta', aim: 'Kiểm tra nhu cầu' },
  { budget: '6 triệu', minCents: 450_000_000, google: '6 triệu', meta: '0', aim: 'Ưu tiên tìm kiếm cho ngành có nhu cầu tìm kiếm' },
  { budget: '10 triệu', minCents: 800_000_000, google: '7 triệu', meta: '3 triệu', aim: 'Tìm khách và tạo nhu cầu' },
  { budget: '15 triệu', minCents: 1_250_000_000, google: '9 triệu', meta: '6 triệu', aim: 'Kết hợp hai kênh' },
  { budget: '20 triệu', minCents: 1_750_000_000, google: '12 triệu', meta: '8 triệu', aim: 'Mở rộng chiến dịch hiệu quả' },
  { budget: '30 triệu+', minCents: 2_500_000_000, google: 'Theo dữ liệu', meta: 'Theo dữ liệu', aim: 'Tăng trưởng có kiểm soát' },
];

export interface AdPlan {
  tiers: AdTier[]; current: number | null;
  spend: { metaCents: number; googleCents: number; totalCents: number } | null;
  bookings: { meta: number; google: number };
  perBooking: { meta: number | null; google: number | null };
  formats: { name: string; aim: string }[]; note: string;
  /** rt528: a business not booking on Lumio — spend against the month's calls and directions, said honestly */
  walkin?: { contacts: number | null; perContact: number | null; note: string };
}

export function adPlan(group: TradeGroup, f: PlaybookFacts): AdPlan {
  const total = f.spend ? f.spend.metaCents + f.spend.googleCents : 0;
  let current: number | null = null;
  const tiers = String(f.market ?? '').toUpperCase() === 'VN' ? AD_TIERS_VN : AD_TIERS;
  if (total > 0) tiers.forEach((t, i) => { if (total >= t.minCents) current = i; });
  const meta = ch(f, 'facebook', 'instagram');
  const google = f.googleAdBookings ?? 0;
  return {
    tiers, current,
    spend: f.spend && total ? { metaCents: f.spend.metaCents, googleCents: f.spend.googleCents, totalCents: total } : null,
    bookings: { meta, google },
    perBooking: {
      meta: f.spend?.metaCents && meta ? Math.round(f.spend.metaCents / meta) : null,
      google: f.spend?.googleCents && google ? Math.round(f.spend.googleCents / google) : null,
    },
    formats: group === 'retail' ? META_FORMATS_RETAIL : META_FORMATS,
    ...(f.mode === 'walkin' ? (() => {
      const contacts = f.gbp ? f.gbp.calls + f.gbp.directions : null;
      return { walkin: {
        contacts, perContact: total && contacts ? Math.round(total / contacts) : null,
        note: 'Quán, tiệm không dùng đặt lịch Lumio nên không biết khách nào đến từ quảng cáo. Lumio so tiền quảng cáo với tổng lượt gọi và chỉ đường trên Google cả tháng, và so tháng có chạy với tháng không chạy.',
      } };
    })() : {}),
    note: group === 'fnb'
      ? 'Nhà hàng có hình ảnh tốt và chương trình bán hàng hấp dẫn có thể ưu tiên Meta hơn Google.'
      : group === 'retail' && f.pro
        ? 'Hàng giá trị cao: tính theo giá mỗi khách tiềm năng (đặt lịch xem, tin Zalo, yêu cầu hồ sơ cây), không theo lượt xem. Một khách tiềm năng đúng có thể đáng vài triệu tiền quảng cáo. Ưu tiên Google tìm kiếm theo tên cây và video dài.'
      : group === 'retail'
        ? 'Khách hỏi giá và chốt qua tin nhắn, cuộc gọi: quảng cáo nên dẫn về Zalo, Messenger hoặc nút gọi, không dẫn về trang đặt lịch. Ngân sách thấp thì dồn vào một kênh.'
      : 'Không bắt buộc mọi tiệm chia như bảng. Ngân sách thấp thì dồn vào một kênh, không chia nhỏ cho nhiều chiến dịch cùng lúc.',
  };
}
