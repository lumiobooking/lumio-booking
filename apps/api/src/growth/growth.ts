/**
 * rt430 — SỔ TĂNG TRƯỞNG: the numbers a salon owner asks first, counted from
 * the salon's own records in Lumio, one salon-local day at a time.
 *
 * "Bạn làm sao để dữ liệu đầu vào cho khách phải đúng để đo lường mỗi ngày mỗi
 * tháng thay đổi thế nào" — so every number here is:
 *  - counted by code from rows Lumio holds (appointments, walk-ins, orders,
 *    calls, Google reviews), never estimated and never written by a model;
 *  - bucketed by the SALON's day (its timezone), so a 9 p.m. Pacific booking
 *    is not filed under tomorrow;
 *  - frozen per day (growth_days) once the day is more than RECOMPUTE_DAYS
 *    old, so last month's book does not change under the owner's eyes; the
 *    last few days are recounted because a front desk marks no-shows late;
 *  - null when nothing measured it (no POS → revenue is null, shown "—",
 *    never 0), and paired with an input check that says WHY it is missing
 *    and what the staff must do so it is measured from tomorrow.
 *
 * Pure: the service loads rows, this file counts them.
 */
import { bookingChannel, type BookingChannel } from '../common/booking-channel';

/** Days younger than this are recounted on every sweep; older days are frozen. */
export const RECOMPUTE_DAYS = 7;

/** One salon-local day of the book. Counts are whole numbers; money is cents. */
export interface DayMetrics {
  /** Bookings made that day (any channel), and by channel. */
  booked: number;
  byChannel: Partial<Record<BookingChannel, number>>;
  /** Appointments that were due that day, and how they ended. */
  due: number;
  showed: number;
  /** No-shows the desk confirmed. */
  noShow: number;
  /** Marked "no-show" by Lumio's midnight sweep because nobody checked the client in or out: it is NOT known whether they came. */
  autoNoShow: number;
  cancelled: number;
  /** Still open although the time has passed (nobody marked arrived/no-show). */
  unclosed: number;
  /** Walk-ins entered at the desk that day (not cancelled). */
  walkIns: number;
  walkInsNamed: number;
  /** Visits = appointments that showed + walk-ins served, counted once each. */
  visits: number;
  /** Of the visits with a known client: first time ever / came before. */
  newClients: number;
  returning: number;
  /** Visits we cannot tie to a client (no name, no phone): new or not is unknown. */
  unknownVisits: number;
  /** Paid tickets on the POS that day. null = the salon took no payment through Lumio. */
  tickets: number;
  salesCents: number | null;
  tipsCents: number;
  /** Calls the AI line took, and how many ended in a booking. */
  calls: number;
  callsBooked: number;
  /** Google reviews written that day. */
  reviews: number;
  reviewStars: number;
  reviewsLow: number;
}

export const EMPTY_DAY: DayMetrics = {
  booked: 0, byChannel: {}, due: 0, showed: 0, noShow: 0, autoNoShow: 0, cancelled: 0, unclosed: 0,
  walkIns: 0, walkInsNamed: 0, visits: 0, newClients: 0, returning: 0, unknownVisits: 0,
  tickets: 0, salesCents: null, tipsCents: 0, calls: 0, callsBooked: 0, reviews: 0, reviewStars: 0, reviewsLow: 0,
};

const SHOWED = new Set(['ARRIVED', 'COMPLETED']);
const OPEN = new Set(['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED']);

export interface ApptRow { id: string; customerId: string | null; status: string; startTime: Date; endTime: Date; createdAt: Date; source?: string | null; utmSource?: string | null; attrReferrer?: string | null; attrLandingUrl?: string | null }
export interface WalkInRow { id: string; customerId: string | null; phone?: string | null; customerName?: string | null; status: string; createdAt: Date; appointmentId?: string | null }
export interface OrderRow { status: string; paidAt: Date | null; subtotalCents: number; discountCents: number; tipCents: number; customerId: string | null }
export interface CallRow { createdAt: Date; appointmentId: string | null }
export interface ReviewRow { at: Date; stars: number }

/** A visit: who (if known) and on which salon day. */
export interface Visit { day: string; customerId: string | null }

/**
 * The visits of a set of rows: appointments that showed, plus walk-ins that
 * were served (not cancelled) and are not the same visit as an appointment.
 */
export function visitsOf(appts: ApptRow[], walkIns: WalkInRow[], dayOf: (d: Date) => string): Visit[] {
  const out: Visit[] = [];
  const apptIds = new Set<string>();
  for (const a of appts) {
    if (!SHOWED.has(a.status)) continue;
    apptIds.add(a.id);
    out.push({ day: dayOf(a.startTime), customerId: a.customerId || null });
  }
  for (const w of walkIns) {
    if (w.status === 'CANCELLED') continue;
    if (w.appointmentId && apptIds.has(w.appointmentId)) continue;
    out.push({ day: dayOf(w.createdAt), customerId: w.customerId || null });
  }
  return out;
}

/**
 * Count one window of rows into per-day metrics.
 *  - `firstVisitDay`: each client's first visit EVER (across all of Lumio's
 *    history), so "new" means new to the salon, not new this month.
 *  - `hadHistory`: clients imported with past visits (from the salon's old
 *    system) are never "new", even on their first Lumio visit.
 *  - `posUsed`: false when the salon has never closed a ticket on Lumio — then
 *    sales stay null instead of a misleading $0.
 */
export function countDays(input: {
  days: string[];
  dayOf: (d: Date) => string;
  now: Date;
  appts: ApptRow[];
  walkIns: WalkInRow[];
  orders: OrderRow[];
  calls: CallRow[];
  reviews: ReviewRow[];
  firstVisitDay: Map<string, string>;
  hadHistory: Set<string>;
  posUsed: boolean;
  /** Appointments the midnight sweep marked NO_SHOW (audit 'booking.no_show_auto'). */
  autoNoShowIds?: Set<string>;
}): Map<string, DayMetrics> {
  const m = new Map<string, DayMetrics>();
  for (const d of input.days) m.set(d, { ...EMPTY_DAY, byChannel: {}, salesCents: input.posUsed ? 0 : null });
  const get = (d: string) => m.get(d);
  const stale = input.now.getTime() - 6 * 3600_000;

  for (const a of input.appts) {
    const made = get(input.dayOf(a.createdAt));
    if (made) {
      made.booked++;
      const ch = bookingChannel(a);
      made.byChannel[ch] = (made.byChannel[ch] ?? 0) + 1;
    }
    const due = get(input.dayOf(a.startTime));
    if (!due) continue;
    due.due++;
    if (SHOWED.has(a.status)) due.showed++;
    else if (a.status === 'NO_SHOW') { if (input.autoNoShowIds?.has(a.id)) due.autoNoShow++; else due.noShow++; }
    else if (a.status === 'CANCELLED' || a.status === 'REJECTED') due.cancelled++;
    else if (OPEN.has(a.status) && a.endTime.getTime() < stale) due.unclosed++;
  }
  for (const w of input.walkIns) {
    if (w.status === 'CANCELLED') continue;
    const d = get(input.dayOf(w.createdAt));
    if (!d) continue;
    d.walkIns++;
    if (w.customerId || String(w.phone ?? '').replace(/\D/g, '').length >= 7) d.walkInsNamed++;
  }
  // A client who came twice on their first day is new once, returning once — "new" is a count of people.
  const countedNew = new Set<string>();
  for (const v of visitsOf(input.appts, input.walkIns, input.dayOf)) {
    const d = get(v.day);
    if (!d) continue;
    d.visits++;
    if (!v.customerId) { d.unknownVisits++; continue; }
    const first = input.firstVisitDay.get(v.customerId);
    if (first === v.day && !input.hadHistory.has(v.customerId) && !countedNew.has(v.customerId)) { countedNew.add(v.customerId); d.newClients++; }
    else d.returning++;
  }
  for (const o of input.orders) {
    if (o.status !== 'PAID' || !o.paidAt) continue;
    const d = get(input.dayOf(o.paidAt));
    if (!d) continue;
    d.tickets++;
    d.salesCents = (d.salesCents ?? 0) + Math.max(0, (o.subtotalCents ?? 0) - (o.discountCents ?? 0));
    d.tipsCents += Math.max(0, o.tipCents ?? 0);
  }
  for (const c of input.calls) {
    const d = get(input.dayOf(c.createdAt));
    if (!d) continue;
    d.calls++;
    if (c.appointmentId) d.callsBooked++;
  }
  for (const r of input.reviews) {
    const d = get(input.dayOf(r.at));
    if (!d) continue;
    d.reviews++;
    d.reviewStars += r.stars;
    if (r.stars <= 3) d.reviewsLow++;
  }
  return m;
}

/** Add days together. Sales stay null only if EVERY day is null. */
export function sumDays(days: DayMetrics[]): DayMetrics {
  const t: DayMetrics = { ...EMPTY_DAY, byChannel: {} };
  let anySales = false;
  for (const d of days) {
    for (const k of Object.keys(EMPTY_DAY) as (keyof DayMetrics)[]) {
      if (k === 'byChannel' || k === 'salesCents') continue;
      (t[k] as number) += Number(d[k] ?? 0);
    }
    for (const [ch, n] of Object.entries(d.byChannel ?? {})) t.byChannel[ch as BookingChannel] = (t.byChannel[ch as BookingChannel] ?? 0) + Number(n ?? 0);
    if (d.salesCents !== null && d.salesCents !== undefined) { anySales = true; t.salesCents = (t.salesCents ?? 0) + d.salesCents; }
  }
  if (!anySales) t.salesCents = null;
  return t;
}

/** Read a stored day back, tolerating rows written by an older version. */
/** Bump when the way a day is counted changes: stored days of another version are counted again. */
export const COUNT_VERSION = 2;

export function cleanDay(raw: unknown): DayMetrics {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d: DayMetrics = { ...EMPTY_DAY, byChannel: {} };
  for (const k of Object.keys(EMPTY_DAY) as (keyof DayMetrics)[]) {
    if (k === 'byChannel') continue;
    const v = o[k];
    if (k === 'salesCents') d.salesCents = v === null || v === undefined ? null : Math.max(0, Math.round(Number(v) || 0));
    else (d[k] as number) = Math.max(0, Math.round(Number(v) || 0));
  }
  const bc = o.byChannel && typeof o.byChannel === 'object' ? (o.byChannel as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(bc)) { const n = Math.max(0, Math.round(Number(v) || 0)); if (n) d.byChannel[k as BookingChannel] = n; }
  return d;
}

/** Change against the comparison window, only when both sides were measured and the base is not 0. */
export function delta(cur: number | null, prev: number | null): { cur: number | null; prev: number | null; pct: number | null } {
  if (cur === null || prev === null) return { cur, prev, pct: null };
  return { cur, prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null };
}

// ------------------------------------------------------------------ input checks

export type CheckState = 'ok' | 'warn' | 'off';
export interface InputCheck {
  key: string;
  state: CheckState;
  title: string;
  /** What the numbers show, in the owner's words. */
  detail: string;
  /** What Lumio's staff (or the desk) does so the number is right from tomorrow. */
  fix: string;
  /** Which numbers in the book this check protects. */
  affects: string;
}

export interface InputFacts {
  timezone: string;
  activeServices: number;
  /** Last 30 days. */
  apptsDue30: number;
  unclosed30: number;
  /** Marked no-show by the midnight sweep, nobody checked them in or out. */
  autoNoShow30: number;
  booked30: number;
  unknownSource30: number;
  walkIns30: number;
  walkInsNamed30: number;
  visits30: number;
  unknownVisits30: number;
  paidTickets30: number;
  ticketsWithClient30: number;
  googleReviewsKnown: number;
  voiceLines: number;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/**
 * "Dữ liệu đầu vào phải đúng": the few things the desk must do for the book
 * to be right. Each check says what is wrong, what to do, and which number
 * it protects. A salon that does not use a part of Lumio gets 'off', not a
 * failure: that number is simply not measured, and the book says so.
 */
export function inputChecks(f: InputFacts): InputCheck[] {
  const out: InputCheck[] = [];
  const tzOk = !!f.timezone && f.timezone !== 'UTC';
  out.push({ key: 'timezone', state: tzOk ? 'ok' : 'warn', title: 'Múi giờ của tiệm',
    detail: tzOk ? `Đang dùng ${f.timezone}.` : 'Tiệm đang để giờ UTC, nên lịch hẹn buổi tối có thể bị tính sang ngày hôm sau.',
    fix: 'Vào Cài đặt › Thông tin tiệm, chọn đúng múi giờ của tiệm.', affects: 'Mọi số theo ngày' });

  out.push({ key: 'services', state: f.activeServices > 0 ? 'ok' : 'warn', title: 'Dịch vụ trên trang đặt lịch',
    detail: f.activeServices > 0 ? `${f.activeServices} dịch vụ đang mở cho khách đặt.` : 'Chưa có dịch vụ nào mở cho khách đặt, nên khách không đặt lịch online được.',
    fix: 'Nhập dịch vụ (giá và thời gian có thể để trống nếu tiệm không muốn hiện).', affects: 'Lịch hẹn mới, nguồn khách' });

  if (f.apptsDue30 === 0) out.push({ key: 'closing', state: 'off', title: 'Đánh dấu khách đến hay không đến', detail: '30 ngày qua chưa có lịch hẹn nào.', fix: 'Không cần làm gì lúc này.', affects: 'Khách đến, khách bỏ hẹn' });
  else {
    const open = f.unclosed30 + f.autoNoShow30;
    const p = pct(open, f.apptsDue30);
    const parts: string[] = [];
    if (f.autoNoShow30) parts.push(`${f.autoNoShow30} lịch bị máy tự ghi "không đến" lúc nửa đêm vì quầy không bấm "Đã đến"`);
    if (f.unclosed30) parts.push(`${f.unclosed30} lịch đã qua giờ mà chưa ai đánh dấu`);
    out.push({ key: 'closing', state: open === 0 ? 'ok' : 'warn', title: 'Đánh dấu khách đến hay không đến',
      detail: open === 0 ? `Cả ${f.apptsDue30} lịch hẹn 30 ngày qua đã được quầy đánh dấu.` : `${open}/${f.apptsDue30} lịch hẹn (${p}%) chưa biết khách có đến không: ${parts.join('; ')}. Vì vậy số lượt khách và khách mới đang thấp hơn thực tế.`,
      fix: 'Quầy bấm "Đã đến" khi khách tới (hoặc tính tiền trên Lumio, tự đánh dấu đã đến). Nếu tiệm không check-in trên Lumio, tắt "Tự ghi không đến" trong Cài đặt › Lịch hẹn để số bỏ hẹn không bị sai.', affects: 'Lượt khách, khách mới, khách bỏ hẹn' });
  }

  if (f.booked30 === 0) out.push({ key: 'source', state: 'off', title: 'Nguồn của lịch hẹn', detail: '30 ngày qua chưa có lịch hẹn mới.', fix: 'Gắn nút đặt lịch lên Google Maps, Facebook, Instagram, website.', affects: 'Khách đến từ đâu' });
  else {
    const p = pct(f.unknownSource30, f.booked30);
    out.push({ key: 'source', state: p <= 30 ? 'ok' : 'warn', title: 'Nguồn của lịch hẹn',
      detail: `${f.booked30 - f.unknownSource30}/${f.booked30} lịch hẹn 30 ngày qua biết khách đến từ đâu${p ? ` (${p}% chưa rõ nguồn)` : ''}.`,
      fix: 'Mỗi kênh dùng đúng link đặt lịch riêng (Google, Facebook, Instagram, website) để Lumio ghi được nguồn.', affects: 'Khách đến từ đâu, hiệu quả quảng cáo' });
  }

  if (f.visits30 === 0) out.push({ key: 'identity', state: 'off', title: 'Biết khách là ai', detail: '30 ngày qua chưa ghi nhận lượt khách nào.', fix: 'Dùng lịch hẹn hoặc check-in tại quầy để ghi lượt khách.', affects: 'Khách mới, khách quay lại' });
  else {
    const p = pct(f.unknownVisits30, f.visits30);
    out.push({ key: 'identity', state: p <= 15 ? 'ok' : 'warn', title: 'Biết khách là ai',
      detail: p ? `${f.unknownVisits30}/${f.visits30} lượt khách (${p}%) không có tên hoặc số điện thoại, nên không biết là khách mới hay khách cũ.` : `Cả ${f.visits30} lượt khách đều có tên hoặc số điện thoại.`,
      fix: 'Khách vào thẳng tiệm: nhập số điện thoại ở màn hình check-in ("nhập số để tích điểm").', affects: 'Khách mới, khách quay lại, nhắn khách cũ' });
  }

  if (f.paidTickets30 === 0) out.push({ key: 'pos', state: 'off', title: 'Doanh thu', detail: '30 ngày qua tiệm chưa tính tiền trên Lumio, nên Lumio chưa đo được doanh thu.', fix: 'Tính tiền trên Lumio, hoặc nối Square; nếu dùng máy tính tiền khác, chủ tiệm báo tổng doanh thu mỗi thứ Hai.', affects: 'Doanh thu, hoá đơn trung bình' });
  else {
    const p = pct(f.paidTickets30 - f.ticketsWithClient30, f.paidTickets30);
    out.push({ key: 'pos', state: p <= 30 ? 'ok' : 'warn', title: 'Doanh thu gắn với khách',
      detail: `${f.paidTickets30} hoá đơn 30 ngày qua${p ? `, ${p}% chưa gắn với khách nào` : ', đều gắn với khách'}.`,
      fix: 'Khi tính tiền, chọn đúng khách (hoặc tính từ lịch hẹn) để biết khách mới mang về bao nhiêu tiền.', affects: 'Doanh thu từ khách mới, khách quay lại' });
  }

  out.push({ key: 'google', state: f.googleReviewsKnown > 0 ? 'ok' : 'off', title: 'Đánh giá Google',
    detail: f.googleReviewsKnown > 0 ? `Lumio đang đọc được đánh giá Google của tiệm (${f.googleReviewsKnown} đánh giá).` : 'Lumio chưa đọc được đánh giá Google của tiệm.',
    fix: 'Vào Kênh mạng xã hội › Google Business Profile, kết nối bằng tài khoản quản lý hồ sơ Maps.', affects: 'Đánh giá mới, điểm sao' });

  out.push({ key: 'voice', state: f.voiceLines > 0 ? 'ok' : 'off', title: 'Tổng đài AI',
    detail: f.voiceLines > 0 ? 'Tiệm có tổng đài AI, Lumio đếm được cuộc gọi.' : 'Tiệm chưa dùng tổng đài AI, Lumio chưa đếm được cuộc gọi.',
    fix: 'Bật tổng đài AI nếu tiệm hay bỏ lỡ cuộc gọi.', affects: 'Cuộc gọi, cuộc gọi thành lịch hẹn' });
  return out;
}
