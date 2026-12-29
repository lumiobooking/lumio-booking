/**
 * rt489 — "GIỮ KHÁCH VÀ TĂNG HOÁ ĐƠN" in the client document.
 *
 * The programs that bring a client back and raise what they spend, chosen for
 * the salon's trade and written in its words, each with where it stands (B)
 * and what it did this month (C). Pure: the service counts, this file decides
 * what is shown and how it reads.
 *
 * Rules:
 *  - a program the trade does not use is not listed (no "nhắc làm lại" for a
 *    restaurant, no gift cards for a clinic);
 *  - a program that is off shows in B with what it waits on, never as a row of
 *    zeros in C;
 *  - money is only what was paid or priced on Lumio; a program with no priced
 *    booking says "—", never a guess;
 *  - one client brought back by two messages counts once, for the first.
 */
import type { PlanSetting } from './strategy';

export type ProgramKey = 'rebook' | 'winBack' | 'reactivation' | 'birthday' | 'askedNotBooked' | 'upsell' | 'design' | 'gift' | 'points' | 'app' | 'referral';
export type ProgramState = 'on' | 'scheduled' | 'waiting' | 'off';
export const ATTRIBUTION_DAYS = 14;

export interface Proof { name: string; at: string }
export interface RetentionProgram {
  key: ProgramKey; name: string; gets: string; when: string; state: ProgramState; note?: string | null;
  did?: string | null; result?: string | null; cents?: number | null; sign?: '+' | '−' | null; proof?: Proof[];
}
export interface RetentionView {
  tradeLabel: string;
  programs: RetentionProgram[];
  totals: { returned: number; extraCents: number | null; giftCents: number | null; totalCents: number | null };
  counted: string;
  currency: string;
}

type Group = 'beauty' | 'dental' | 'food' | 'service';
const FOOD = new Set(['RESTAURANT', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'FAST_FOOD']);
export function retentionGroup(trade: string): Group | null {
  const t = String(trade || '').toUpperCase();
  if (t === 'REAL_ESTATE') return null;
  if (t === 'DENTAL') return 'dental';
  if (FOOD.has(t)) return 'food';
  if (['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'WASH', 'BEAUTY'].includes(t)) return 'beauty';
  return 'service';
}
const LABEL: Record<string, string> = {
  NAIL: 'Tiệm nail', LASH: 'Tiệm mi', HAIR: 'Tiệm tóc', SPA: 'Spa', MASSAGE: 'Tiệm massage', WASH: 'Tiệm gội dưỡng sinh', BEAUTY: 'Tiệm làm đẹp',
  DENTAL: 'Phòng khám', RESTAURANT: 'Nhà hàng', CAFE: 'Quán cà phê', BAKERY: 'Tiệm bánh', BUBBLE_TEA: 'Quán trà sữa', FAST_FOOD: 'Quán ăn',
};
export const tradeLabel = (trade: string) => LABEL[String(trade || '').toUpperCase()] ?? 'Cửa hàng';

const USES: Record<Group, ProgramKey[]> = {
  beauty: ['rebook', 'winBack', 'reactivation', 'birthday', 'askedNotBooked', 'upsell', 'design', 'gift', 'points', 'app', 'referral'],
  dental: ['rebook', 'reactivation', 'askedNotBooked', 'app', 'referral'],
  food: ['winBack', 'reactivation', 'birthday', 'gift', 'points', 'app', 'referral'],
  service: ['rebook', 'winBack', 'reactivation', 'birthday', 'askedNotBooked', 'upsell', 'gift', 'points', 'app', 'referral'],
};

function rebookName(trade: string): string {
  switch (String(trade).toUpperCase()) {
    case 'NAIL': return 'Nhắc làm lại bộ móng';
    case 'LASH': return 'Nhắc dặm mi';
    case 'HAIR': return 'Nhắc hẹn tóc lần tới';
    case 'DENTAL': return 'Nhắc tái khám';
    case 'SPA': case 'MASSAGE': case 'WASH': case 'BEAUTY': return 'Nhắc lịch chăm sóc tiếp';
    default: return 'Nhắc hẹn lần tới';
  }
}

export interface Offer { enabled?: boolean; kind?: string; value?: number; gift?: string }
export function offerVi(o: Offer | null | undefined, fallback: string, currency?: string | null): string {
  if (!o?.enabled) return fallback;
  if (o.kind === 'gift') return o.gift?.trim() ? `Quà: ${o.gift.trim()}` : fallback;
  if (o.kind === 'amount') return `Giảm ${money(Math.max(0, Number(o.value) || 0), currency)} lần tới`;
  return `Giảm ${Math.max(0, Math.min(90, Number(o.value) || 0))}% lần tới`;
}

/** What each program is set to at this salon. */
export interface ProgramSettings {
  rebook: { on: boolean; days: number };
  winBack: { on: boolean; days: number; offer?: Offer };
  reactivation: { on: boolean; days: number; offer?: Offer };
  birthday: { on: boolean; offer?: Offer };
  askedNotBooked: { on: boolean; days: number; offer?: Offer };
  upsell: { on: boolean };
  /** rt491: clients send a design photo when booking (nail, lash, hair only) */
  design?: { on: boolean; showPrices: boolean };
  /** always available; `any` = the salon has ever issued a card */
  gift: { on: boolean; any?: boolean };
  points: { on: boolean; perDollar: number; minRedeem: number; centsPerPoint: number };
  /** always available; `any` = at least one client keeps the icon */
  app: { on: boolean; any?: boolean };
  referral: { on: boolean; youGet: number; friendGets: number };
}

/** What happened this month. A message program: who got it and who came back. */
export interface MessageCount { sent: number; back: { name: string; at: string; cents: number }[] }
export interface MonthCounts {
  rebook: MessageCount; winBack: MessageCount; reactivation: MessageCount; birthday: MessageCount; askedNotBooked: MessageCount;
  upsell: { bookings: { name: string; at: string; cents: number }[] };
  design?: { bookings: { name: string; at: string; minCents: number; maxCents: number }[]; photos: number };
  gift: { sold: { name: string; at: string; cents: number }[]; given: number };
  points: { earnedClients: number; redeemed: { name: string; at: string; points: number }[] };
  app: { total: number; month: { name: string; at: string }[] };
  referral: { joined: { name: string; at: string }[]; rewarded: number };
}

import { growthMoney, isVnd } from './money';
const money = (c: number, cur?: string | null) => growthMoney(c, cur);
const sumCents = (xs: { cents: number }[]) => xs.reduce((a, x) => a + Math.max(0, x.cents || 0), 0);
const priced = (xs: { cents: number }[]) => xs.some((x) => x.cents > 0);

/** A team note for a program that is not running yet: "Lumio bật ngày 22/12", "Chờ tiệm duyệt ưu đãi". */
export type ProgramMarks = NonNullable<PlanSetting['programs']>;

export function retention(input: { trade: string; currency: string; s: ProgramSettings; m: MonthCounts; marks?: ProgramMarks; walkin?: boolean }): RetentionView | null {
  const group = retentionGroup(input.trade);
  if (!group) return null;
  const { s, m } = input;
  const dental = group === 'dental';
  const food = group === 'food';
  const visitWord = food ? 'lần ghé' : dental ? 'lần khám' : 'lần làm';
  const seen = new Set<string>();
  /** First program to bring a client back keeps them. */
  const once = (xs: MessageCount['back']) => xs.filter((x) => { const k = `${x.name}|${x.at.slice(0, 10)}`; if (seen.has(k)) return false; seen.add(k); return true; });

  const msg = (key: 'rebook' | 'winBack' | 'reactivation' | 'birthday' | 'askedNotBooked', name: string, gets: string, when: string, backWord: string): RetentionProgram => {
    const on = (s[key] as { on: boolean }).on;
    const c = m[key];
    const back = once(c.back);
    return {
      key, name, gets, when, state: on ? 'on' : 'off',
      did: c.sent > 0 ? `Gửi ${c.sent} tin` : null,
      result: c.sent > 0 ? (back.length ? `${back.length} ${backWord}` : 'Chưa có khách đặt lại qua tin') : null,
      cents: back.length && priced(back) ? sumCents(back) : null, sign: '+',
      proof: back.map((x) => ({ name: x.name, at: x.at })),
    };
  };

  const all: Record<ProgramKey, () => RetentionProgram> = {
    rebook: () => msg('rebook', rebookName(input.trade),
      dental ? 'Tin nhắc đến hạn kiểm tra, kèm nút đặt lịch' : 'Tin nhắn kèm nút đặt lại 1 chạm (cùng dịch vụ, cùng thợ)',
      dental ? 'Theo số tháng ghi trong hồ sơ' : `${s.rebook.days} ngày sau ${visitWord}`, 'khách đặt lại'),
    winBack: () => msg('winBack', 'Mời khách vắng lâu', offerVi(s.winBack.offer, 'Lời mời quay lại, kèm nút đặt lịch', input.currency), `Vắng ${s.winBack.days} ngày`, 'khách quay lại'),
    reactivation: () => msg('reactivation', 'Mời lại khách lâu không đến', offerVi(s.reactivation.offer, 'Lời mời quay lại, kèm nút đặt lịch', input.currency), `Vắng ${s.reactivation.days} ngày`, 'khách quay lại'),
    birthday: () => msg('birthday', 'Quà sinh nhật', offerVi(s.birthday.offer, 'Lời chúc kèm nút đặt lịch', input.currency), 'Đầu tháng sinh nhật', 'khách đến'),
    askedNotBooked: () => msg('askedNotBooked', 'Hỏi mà chưa đặt', offerVi(s.askedNotBooked.offer, 'Tin nhắn mời chọn giờ', input.currency), `${s.askedNotBooked.days} ngày sau khi hỏi`, 'khách đặt lịch'),
    upsell: () => {
      const b = m.upsell.bookings;
      return {
        key: 'upsell', name: 'Bán thêm khi đặt lịch', gets: 'Gợi ý dịch vụ khách hay làm kèm, ngay lúc chọn dịch vụ', when: 'Lúc đặt lịch online',
        state: s.upsell.on ? 'on' : 'off',
        did: b.length ? 'Gợi ý trên trang đặt lịch' : null,
        result: b.length ? `${b.length} lịch có thêm dịch vụ` : null,
        cents: b.length && priced(b) ? sumCents(b) : null, sign: '+', proof: b.map(({ name, at }) => ({ name, at })),
      };
    },
    design: () => {
      const d = m.design ?? { bookings: [], photos: 0 };
      const lo = d.bookings.reduce((a, x) => a + Math.max(0, x.minCents || 0), 0);
      const hi = d.bookings.reduce((a, x) => a + Math.max(0, x.maxCents || 0), 0);
      const word = String(input.trade).toUpperCase() === 'NAIL' ? 'làm móng theo mẫu' : 'làm theo mẫu';
      return {
        key: 'design', name: 'Khách gửi ảnh mẫu',
        gets: s.design?.showPrices ? `Gửi ảnh mẫu khi đặt lịch, thấy trước giá ${word}` : 'Gửi ảnh mẫu khi đặt lịch, thợ chuẩn bị trước',
        when: 'Lúc chọn dịch vụ', state: s.design?.on ? 'on' : 'off',
        did: d.bookings.length ? `Nhận ${d.photos || d.bookings.length} ảnh mẫu` : null,
        result: d.bookings.length ? `${d.bookings.length} lịch có ảnh mẫu${hi > 0 ? ` · phụ thu dự kiến ${money(lo, input.currency)}–${money(hi, input.currency)}` : ''}` : null,
        cents: null, sign: null, proof: d.bookings.map(({ name, at }) => ({ name, at })),
      };
    },
    gift: () => {
      const g = m.gift;
      const did = [g.sold.length ? `Bán ${g.sold.length} thẻ` : '', g.given ? `tặng ${g.given} thẻ` : ''].filter(Boolean).join(', ');
      return {
        key: 'gift', name: 'Thẻ quà', gets: 'Thẻ quà bán tại quầy, khách xem số dư trên điện thoại', when: food ? 'Mùa lễ, dịp tặng quà' : 'Mùa lễ, sinh nhật',
        state: s.gift.on ? 'on' : 'off', note: s.gift.any === false ? 'Tiệm chưa bán thẻ nào' : null,
        did: did ? did.charAt(0).toUpperCase() + did.slice(1) : null,
        result: g.sold.length ? 'Tiền thu trước' : g.given ? 'Thẻ tặng khách' : null,
        cents: g.sold.length ? sumCents(g.sold) : null, sign: '+', proof: g.sold.map(({ name, at }) => ({ name, at })),
      };
    },
    points: () => {
      const p = m.points;
      const redeemedPts = p.redeemed.reduce((a, x) => a + Math.abs(x.points), 0);
      return {
        key: 'points', name: 'Tích điểm',
        gets: `${isVnd(input.currency) ? `10.000đ = ${Math.round(s.points.perDollar * 100 * 100) / 100}` : `$1 = ${s.points.perDollar}`} điểm, đủ ${s.points.minRedeem} điểm giảm ${money(s.points.minRedeem * s.points.centsPerPoint, input.currency)}`,
        when: 'Sau mỗi lần trả tiền', state: s.points.on ? 'on' : 'off',
        did: p.earnedClients ? `Cộng điểm cho ${p.earnedClients} khách` : null,
        result: p.earnedClients || p.redeemed.length ? (p.redeemed.length ? `${p.redeemed.length} lần đổi điểm` : 'Chưa có lần đổi điểm') : null,
        cents: redeemedPts ? redeemedPts * s.points.centsPerPoint : null, sign: '−', proof: p.redeemed.map(({ name, at }) => ({ name, at })),
      };
    },
    app: () => ({
      key: 'app', name: 'App của tiệm trên điện thoại', gets: food ? 'Icon quán: đặt bàn, xem điểm, thẻ quà' : 'Icon tiệm: đặt lại, xem điểm, thẻ quà', when: 'Mời quét mã ở quầy',
      state: s.app.on ? 'on' : 'off', note: s.app.any === false ? 'Chưa khách nào lưu icon: in mã QR đặt ở quầy' : null,
      did: m.app.total ? `${m.app.total} khách đã lưu icon` : null,
      result: m.app.total ? (m.app.month.length ? `${m.app.month.length} khách mới lưu tháng này` : 'Tháng này chưa có khách mới lưu') : null,
      cents: null, sign: null, proof: m.app.month,
    }),
    referral: () => ({
      key: 'referral', name: 'Giới thiệu bạn', gets: `Khách được ${s.referral.youGet} điểm, bạn được ${s.referral.friendGets} điểm`, when: 'Khi bạn đến lần đầu',
      state: s.referral.on ? 'on' : 'off',
      did: m.referral.joined.length ? 'Link giới thiệu riêng của từng khách' : null,
      result: m.referral.joined.length ? `${m.referral.joined.length} bạn được giới thiệu${m.referral.rewarded ? `, ${m.referral.rewarded} đã đến` : ''}` : null,
      cents: null, sign: null, proof: m.referral.joined,
    }),
  };

  const designOk = ['NAIL', 'LASH', 'HAIR'].includes(String(input.trade).toUpperCase());
  // rt528: without Lumio bookings the programs that live on a booking (re-book, upsell, design photo, asked-not-booked) are left out.
  const NEEDS_BOOKING = new Set<ProgramKey>(['rebook', 'upsell', 'design', 'askedNotBooked']);
  const programs = USES[group].filter((k) => (k !== 'design' || designOk) && !(input.walkin && NEEDS_BOOKING.has(k))).map((k) => all[k]()).map((p) => {
    if (p.state === 'on') return p;
    const mk = input.marks?.[p.key];
    if (mk && (mk.state === 'scheduled' || mk.state === 'waiting')) return { ...p, state: mk.state, note: mk.note || null };
    return { ...p, note: null };
  });

  const on = programs.filter((p) => p.state === 'on');
  const returned = on.filter((p) => ['rebook', 'winBack', 'reactivation', 'birthday', 'askedNotBooked'].includes(p.key)).reduce((a, p) => a + (p.proof?.length ?? 0), 0);
  const up = on.find((p) => p.key === 'upsell');
  const gf = on.find((p) => p.key === 'gift');
  const withMoney = on.filter((p) => p.cents != null && p.did);
  const total = withMoney.length ? withMoney.reduce((a, p) => a + (p.sign === '−' ? -(p.cents ?? 0) : (p.cents ?? 0)), 0) : null;
  return {
    tradeLabel: tradeLabel(input.trade),
    programs,
    totals: { returned, extraCents: up?.cents ?? null, giftCents: gf?.cents ?? null, totalCents: total },
    counted: `Cách đếm: khách quay lại là khách đặt lịch trong ${ATTRIBUTION_DAYS} ngày sau khi nhận tin. Khách đọc tin rồi gọi điện cũng được đếm nếu quầy ghi lịch vào hồ sơ của khách; khách tự đến không đặt lịch thì không đếm được. Một khách nhận hai tin chỉ tính một lần. Tiền tính theo giá dịch vụ trên Lumio; điểm đổi được ghi là tiền giảm cho khách.`,
    currency: input.currency || 'USD',
  };
}

/** The scorecard's last area, from the programs: "Giữ khách". */
export function retainScore(r: RetentionView): { key: 'retain'; name: string; level: 'good' | 'improve' | 'weak'; proof: string } {
  const msgKeys = ['rebook', 'winBack', 'reactivation', 'birthday', 'askedNotBooked'];
  const running = r.programs.filter((p) => p.state === 'on' && msgKeys.includes(p.key));
  if (!running.length) return { key: 'retain', name: 'Giữ khách', level: 'weak', proof: 'Chưa chạy chương trình nhắc khách quay lại' };
  if (r.totals.returned > 0) return { key: 'retain', name: 'Giữ khách', level: 'good', proof: `${r.totals.returned} khách quay lại nhờ ${running.map((p) => p.name.toLowerCase()).slice(0, 3).join(', ')}` };
  return { key: 'retain', name: 'Giữ khách', level: 'improve', proof: `Đang chạy ${running.length} chương trình, tháng này chưa có khách đặt lại qua tin` };
}

/** One line added to the summary when the programs brought something back. */
export function retentionLine(r: RetentionView): string {
  const bits: string[] = [];
  if (r.totals.returned) bits.push(`${r.totals.returned} khách cũ quay lại nhờ chương trình chăm sóc`);
  // rt572: the summary's first lines carry only sums that matter; "Bán thêm được $30" read as nothing happening (Resort Nail).
  // A small sum stays in the programs section, where it is counted with its detail.
  const big = (c: number | null) => !!c && c >= (r.currency === 'VND' ? 20_000_000 : 10_000);
  if (big(r.totals.extraCents)) bits.push(`bán thêm được ${money(r.totals.extraCents!, r.currency)}`);
  if (big(r.totals.giftCents)) bits.push(`thẻ quà bán được ${money(r.totals.giftCents!, r.currency)}`);
  if (!bits.length) return '';
  const s = bits.join(', ');
  return ` ${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
}

/** Keep only the marks a specialist may set: a planned date or what the salon must approve. */
export function cleanMarks(raw: unknown): ProgramMarks {
  const out: ProgramMarks = {};
  if (!raw || typeof raw !== 'object') return out;
  const keys: ProgramKey[] = ['rebook', 'winBack', 'reactivation', 'birthday', 'askedNotBooked', 'upsell', 'design', 'gift', 'points', 'app', 'referral'];
  for (const k of keys) {
    const v = (raw as Record<string, unknown>)[k] as { state?: unknown; note?: unknown } | undefined;
    if (!v || (v.state !== 'scheduled' && v.state !== 'waiting')) continue;
    out[k] = { state: v.state, note: String(v.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) };
  }
  return out;
}
