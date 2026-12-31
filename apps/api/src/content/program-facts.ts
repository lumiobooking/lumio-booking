/**
 * rt723 — ONE SHOP, ITS OWN PLAN.
 *
 * CEO 28/12: "Đảm bảo đọc đúng dữ liệu tiệm để đưa ra lộ trình đúng từng tiệm".
 * The nail program (program-board.ts) is a list of twenty things that work; this
 * file reads what THIS shop's own rows say and decides which come first, on which
 * days, how much each can give, and what has to be ready before.
 *
 * Rules:
 *  - a number is used only when there are enough rows behind it; otherwise it is
 *    null, the line says nothing about it, and the plan falls back to the menu;
 *  - a day the shop is closed is never a "quiet day";
 *  - a line the shop cannot run yet waits, with the one thing that is missing —
 *    a reward counted by visits is worthless where nobody marks a visit;
 *  - a line that has nothing to stand on (a pedicure gift, no pedicure on the
 *    menu) is not shown at all.
 *
 * Pure: the service reads the rows of one tenant and passes them in.
 */
import type { Play } from './program-plays';
import type { BoardLevels, BoardState } from './program-board';
import { fitOf, isBeauty, keyFor, splitKey, type Fit } from '../settings/trade-kit';
import { TRADE_LINES } from './trade-lines';

export interface DayRow { day: string; visits: number; newClients: number; returning: number; showed: number; autoNoShow: number; unclosed: number; reviews: number }
export interface VisitRow { customerId: string | null; day: string; completed: boolean; email: boolean; since: string | null; imported: boolean }
export interface FactRows {
  today: string;
  /** the last 56 days, one row a day, counted by the growth book */
  days: DayRow[];
  /** visits of the last 200 days */
  visits: VisitRow[];
  /** the week the shop saved, by JS weekday; null = it never set its hours */
  open: boolean[] | null;
  menu: { name: string; cat: string | null }[];
  bookable: boolean; booked60: number;
  reviews: { total: number; avg: number } | null;
  google: boolean; chat: boolean; page?: boolean; voice: boolean; pay: boolean;
  birthdays: number;
  pct: { value: number; from: 'shop' | 'staff' } | null;
  /** rt732: the trades this shop does, the main one first; and how long its clients stay away when its own rhythm is not known */
  trades?: string[]; away?: number;
}
export interface ShopFacts {
  /** visits in the weeks that count, and what one is: a visit, or a booking when nobody marks arrivals */
  total: number; weeks: number; word: 'visit' | 'booking';
  /** average on each weekday the shop is open; null = closed, or not enough to say */
  perDay: (number | null)[];
  /** open on paper, and nobody came in all those weeks: the hours are probably wrong */
  silent: number[];
  closed: number[];
  /** the quiet weekdays; [] = the days are even; null = cannot say */
  quiet: number[] | null;
  new30: number | null; returning30: number | null;
  returned: { pct: number; of: number } | null; gap: number | null;
  /** nobody marks who came: anything counted by visits cannot work */
  blind: boolean; completes: boolean;
  booked60: number; bookable: boolean;
  reviews: { total: number; avg: number; last30: number } | null;
  google: boolean; chat: boolean; /** Facebook is connected, only its automatic answers are off */ page?: boolean; voice: boolean; pay: boolean;
  birthdays: number; reach: { days: number; n: number }; pedi: boolean; sets: boolean; pct: FactRows['pct']; /** what the menu has, trade by trade */ fit?: Record<string, Fit>;
  /** rt733: no service on the menu at all, so what the shop does is not known */ unlisted?: boolean; /** no price on it either */ unpriced?: boolean;
}

const wd = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const gapOf = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const PEDI = /pedi|\bfeet\b|\bfoot\b|\btoes?\b|chân/i;
const SETS = /full ?set|\bsns\b|gel[- ]?x|acrylic|\bdip\b|\bbiab\b|builder|hard gel|extension|bột|móng úp|đắp|nối móng|bộ móng/i;
/** Enough visits to compare weekdays, and enough people to speak of a share. */
export const ENOUGH_VISITS = 30; export const ENOUGH_WEEKS = 3; export const ENOUGH_NEW = 20; export const ENOUGH_GAPS = 30;

export function readFacts(r: FactRows): ShopFacts {
  const sum = (k: keyof DayRow, xs = r.days) => xs.reduce((a, d) => a + (Number(d[k]) || 0), 0);
  const showed = sum('visits'); const open = sum('autoNoShow') + sum('unclosed');
  const blind = open >= 5 && open > showed;
  const load = (d: DayRow) => d.visits + (blind ? d.autoNoShow + d.unclosed : 0);
  const past = r.days.filter((d) => d.day < r.today); const first = past.find((d) => load(d) > 0)?.day ?? null;
  const seen = first ? past.filter((d) => d.day >= first) : []; const weeks = Math.round(seen.length / 7);
  const total = seen.reduce((a, d) => a + load(d), 0); const judge = weeks >= ENOUGH_WEEKS && total >= ENOUGH_VISITS;
  const by = Array.from({ length: 7 }, (_, i) => { const xs = seen.filter((d) => wd(d.day) === i); return xs.length ? xs.reduce((a, d) => a + load(d), 0) / xs.length : 0; });
  const closed = r.open ? [0, 1, 2, 3, 4, 5, 6].filter((i) => !r.open![i]) : [];
  const silent = judge ? [0, 1, 2, 3, 4, 5, 6].filter((i) => !closed.includes(i) && by[i] === 0) : [];
  const perDay = by.map((n, i) => (!judge || closed.includes(i) || silent.includes(i) ? null : Math.round(n * 10) / 10));
  let quiet: number[] | null = null;
  if (judge) {
    const on = perDay.map((n, i) => ({ i, n })).filter((x): x is { i: number; n: number } => x.n !== null);
    const mean = on.reduce((a, x) => a + x.n, 0) / Math.max(1, on.length);
    quiet = on.length < 3 ? [] : on.filter((x) => x.n <= mean * 0.8).sort((a, b) => a.n - b.n).slice(0, 3).map((x) => x.i).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  }
  const last30 = r.days.filter((d) => gapOf(d.day, r.today) < 30);
  // one person's visit days
  const people = new Map<string, { days: string[]; last: string | null; email: boolean; fresh: boolean }>();
  for (const v of r.visits) {
    if (!v.customerId) continue;
    const p = people.get(v.customerId) ?? { days: [], last: null, email: v.email, fresh: !v.imported };
    if (!p.days.includes(v.day)) p.days.push(v.day);
    if (v.completed && (!p.last || v.day > p.last)) p.last = v.day;
    // on file well before the first visit we can see: not a new client
    if (v.since && gapOf(v.since, v.day) > 200) p.fresh = false;
    people.set(v.customerId, p);
  }
  let cohort = 0; let back = 0; const gaps: number[] = [];
  for (const p of people.values()) {
    p.days.sort(); const age = gapOf(p.days[0], r.today);
    if (p.fresh && age >= 45 && age <= 135) { cohort++; if (p.days.some((d) => { const g = gapOf(p.days[0], d); return g > 0 && g <= 45; })) back++; }
    for (let i = 1; i < p.days.length; i++) { const g = gapOf(p.days[i - 1], p.days[i]); if (g >= 5 && g <= 120) gaps.push(g); }
  }
  gaps.sort((a, b) => a - b); const gap = gaps.length >= ENOUGH_GAPS ? gaps[Math.floor(gaps.length / 2)] : null;
  const away = awayFrom(gap, r.away);
  return {
    total, weeks, word: blind ? 'booking' : 'visit', perDay, silent, closed, quiet,
    new30: showed > 0 && !blind ? sum('newClients', last30) : null, returning30: showed > 0 && !blind ? sum('returning', last30) : null,
    returned: !blind && cohort >= ENOUGH_NEW ? { pct: Math.round((back / cohort) * 100), of: cohort } : null, gap,
    blind, completes: r.visits.some((v) => v.completed), booked60: r.booked60, bookable: r.bookable,
    reviews: r.reviews ? { ...r.reviews, last30: sum('reviews', last30) } : null,
    google: r.google, chat: r.chat, page: r.page === true, voice: r.voice, pay: r.pay, birthdays: r.birthdays,
    reach: { days: away, n: [...people.values()].filter((p) => p.email && p.last && gapOf(p.last, r.today) < away).length },
    pedi: r.menu.some((m) => PEDI.test(`${m.name} ${m.cat ?? ''}`)), sets: r.menu.some((m) => SETS.test(`${m.name} ${m.cat ?? ''}`)), pct: r.pct,
    unlisted: !r.menu.length, fit: Object.fromEntries((r.trades ?? ['NAIL']).filter(isBeauty).map((t) => [t, fitOf(r.menu, t)])),
  };
}
/** Away = one and a half of this shop's own rhythm, to the nearest five days; 45 when the rhythm is not known. */
export const awayFrom = (gap: number | null, base = 45): number => (gap === null ? base : Math.min(90, Math.max(30, Math.round((gap * 1.5) / 5) * 5)));

// ------------------------------------------------------------------ the levels

/** The most a visit can give and still leave the shop 8% of the price after the technician is paid. */
export const roomFor = (pct: number): number => Math.max(0, Math.floor((100 - pct - 8) / 5) * 5);
/** Starting levels for this shop: its own quiet days and rhythm, what it already offers, and never more than its pay split leaves. */
export function seedLevels(base: BoardLevels, f: ShopFacts, price: number, pct: number, vn: boolean, running: Map<string, unknown>): BoardLevels {
  const room = roomFor(pct); const cap = (n: number) => Math.max(1, Math.min(n, room)); const v = { ...base };
  const wdNow = running.get('weekday_discounts') as { enabled?: boolean; appliesTo?: string; rules?: { day: number; categoryId: string | null; percent: number }[] } | undefined;
  const own = wdNow?.enabled && wdNow.appliesTo === 'online' && wdNow.rules?.length && wdNow.rules.every((r) => !r.categoryId && r.percent === wdNow.rules![0].percent) ? wdNow.rules : null;
  v.quiet = own ? own[0].percent : cap(base.quiet);
  const openDays = [1, 2, 3, 4].filter((d) => !f.closed.includes(d) && !f.silent.includes(d)).slice(0, 3);
  v.days = own ? [...new Set(own.map((r) => r.day))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : f.quiet?.length ? f.quiet : openDays.length ? openDays : base.days;
  const g = running.get('group_discount') as { enabled?: boolean; tiers?: { minSize: number; percent: number }[] } | undefined;
  const two = g?.enabled && g.tiers?.[0]?.minSize === 2 && (g.tiers.length === 1 || (g.tiers.length === 2 && g.tiers[1].minSize === 3 && g.tiers[1].percent === g.tiers[0].percent + 5)) ? g.tiers[0].percent : null;
  v.two = two ?? Math.max(1, Math.min(base.two, room - 5));
  v.visit = cap(base.visit); v.tenth = cap(base.tenth);
  const card = running.get('gift_card_sale') as { enabled?: boolean; bonusPercent?: number } | undefined;
  v.card = card?.enabled && (card.bonusPercent ?? 0) > 0 ? card.bonusPercent! : cap(base.card);
  const step = vn ? 10_000 : 500; v.back = Math.max(step, Math.min(base.back, Math.floor((price * (92 - pct)) / 100 / step) * step)); v.pre = Math.min(base.pre, v.back); v.hood = Math.min(base.hood, v.back);
  v.away = f.reach.days; if (f.gap !== null) v.refill = Math.min(45, Math.max(10, f.gap));
  return v;
}

// ------------------------------------------------------------------ the plan

export type Two = { vi: string; en: string };
export interface Need extends Two { key: 'services' | 'take' | 'mark' | 'finish' | 'google' | 'chat' | 'pay'; href: string }
/** Without these a switch would do nothing, or reward the wrong person: the button waits. */
export const HOLDS: Need['key'][] = ['services', 'mark', 'finish'];
export interface Step { key: 'first' | 'second' | 'third' | 'later'; name: Two; /** the week goes to getting ready */ note?: Two; lines: { key: string; why: Two | null; need: Need['key'] | null }[] }
export interface Road { /** the shop's own numbers, as read */ facts: { label: Two; value: Two }[]; needs: Need[]; steps: Step[]; hide: Record<string, string>; why: Record<string, Two>; blocked: Record<string, Need['key']>; /** no bookings to read: the plan stands on the menu and the profile only */ thin: boolean }

const DAY_VI = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** [1,2,3] → "thứ Hai đến thứ Tư"; [2,3] → "thứ Ba và thứ Tư" */
export function daysWords(days: number[], start = true): Two {
  const xs = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); if (!xs.length) return { vi: '', en: '' };
  const run = xs.length >= 3 && xs.every((d, i) => !i || (((d + 6) % 7) - ((xs[i - 1] + 6) % 7)) === 1);
  const say = (names: string[], to: string, and: string) => (run ? `${names[xs[0]]} ${to} ${names[xs[xs.length - 1]]}` : xs.length === 1 ? names[xs[0]] : `${xs.slice(0, -1).map((d) => names[d]).join(', ')} ${and} ${names[xs[xs.length - 1]]}`);
  const vi = say(DAY_VI, 'đến', 'và'); return { vi: start ? cap1(vi) : vi, en: say(DAY_EN, 'to', 'and') };
}
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function buildRoad(plays: Play[], f: ShopFacts, on: Record<string, BoardState>, today: string, trade = 'NAIL'): Road {
  const has = (k: string) => plays.some((p) => p.key === k);
  const hide: Record<string, string> = {}; const why: Record<string, Two> = {}; const blocked: Record<string, Need['key']> = {};
  // rt733: nothing on the menu yet says nothing about what the shop does; switching on still waits for the services
  if ((f.unlisted || f.unpriced) && has('price')) hide.price = 'Trang đặt lịch chưa có giá';
  if (trade === 'NAIL' && !f.unlisted && !f.pedi && has('evToes')) hide.evToes = 'Menu của tiệm chưa có dịch vụ làm chân';
  // rt732: each trade of the shop against its own part of the menu
  const beauty = isBeauty(trade);
  for (const [t, x] of beauty && !f.unlisted ? Object.entries(f.fit ?? { NAIL: { sets: f.sets, today: f.sets, pedi: f.pedi, hands: true } }) : []) {
    if (!isBeauty(t)) continue; const D = TRADE_LINES[t]; const own = t === trade; const k = (b: string) => (own ? b : keyFor(b, t)); const no = (b: string, why: string) => { if (has(k(b))) hide[k(b)] = why; };
    if (!x.sets) { no('off', D.off.none); no('try1', D.off.none); no('redo', D.off.none); }
    if (!x.today) no('art', D.art.none);
    if (own && D.fixLine && !x.today) no('fix', D.art.none);
    if (!(x.pedi && (x.hands || t === 'NAIL'))) no('duo', D.pair.none);
  }
  // rt729: this shop's price and pay split leave nothing on it
  for (const p of plays) if (p.board?.thin && !hide[p.key]) hide[p.key] = p.board.thin;

  // what has to be there first
  const counted = ['off', 'visits', 'back', 'gain', 'soon', 'art', 'duo', 'try1', ...plays.filter((p) => p.board?.trade && splitKey(p.key).base !== 'redo').map((p) => p.key)];
  // food, clinics and services: only what really stands on bookings waits for them
  if (!beauty) { if (!f.bookable && (trade === 'DENTAL' || trade === 'SERVICE' || trade === 'REAL_ESTATE')) for (const k of ['remind', 'recall', 'asked', 'thanks', 'wait']) blocked[k] = 'services'; }
  else if (!f.bookable) for (const k of ['quiet', 'two', 'photo', 'invite', 'pts', 'birth', 'remind', 'asked', 'refill', 'long', 'thanks', 'hood', 'dbl', 'hqr', 'fix', 'pre', 'wait', 'app', 'trio', 'redo', ...counted, ...plays.filter((p) => p.board?.trade).map((p) => p.key)]) blocked[k] = 'services';
  else if (f.booked60 === 0 && f.total === 0) for (const k of ['visits', 'back', 'pts', 'birth', 'refill', 'long', 'thanks', 'hood', 'dbl', 'fix', 'pre']) blocked[k] = 'take';
  else if (f.blind) for (const k of counted) blocked[k] = 'mark';
  // these three count from a visit marked as completed
  if (beauty && f.bookable && !blocked.back && !f.completes && f.total > 0) blocked.back = 'finish';
  if (beauty && f.bookable && !f.completes && f.total > 0) for (const k of ['refill', 'long', 'thanks', 'hood', 'fix', 'pre']) blocked[k] = 'finish';
  if (!f.google) { blocked.rev = 'google'; }
  if (!f.chat && !f.voice) blocked.ans = 'chat';
  const NEED: Record<Need['key'], Omit<Need, 'key'>> = {
    services: { vi: 'Đưa dịch vụ lên trang đặt lịch để khách đặt được online', en: 'Put your services on the booking page so clients can book online', href: '/salon/services' },
    take: { vi: 'Nhận lịch hẹn hoặc ghi khách tại quầy trên Lumio, để hệ thống đếm được lần đến', en: 'Take bookings or check clients in on Lumio, so visits can be counted', href: '/salon/calendar' },
    mark: { vi: 'Quầy bấm “Đã đến” cho từng lịch hẹn, để hệ thống biết khách đến lần thứ mấy', en: 'Mark each client as arrived, so visits can be counted', href: '/salon/calendar' },
    finish: { vi: 'Quầy bấm “Hoàn tất” sau mỗi lần làm, để hệ thống biết khách đã vắng bao lâu', en: 'Mark each visit as completed, so we know how long a client has been away', href: '/salon/calendar' },
    google: { vi: 'Kết nối trang Google của tiệm để theo dõi và trả lời đánh giá', en: 'Connect your Google profile to follow and answer reviews', href: '/salon/channels' },
    chat: f.page ? { vi: 'Facebook đã kết nối. Bật trả lời tin nhắn tự động để khách hỏi ngoài giờ vẫn có câu trả lời', en: 'Facebook is connected. Switch on automatic replies, so messages after hours get an answer', href: '/salon/channels' }
      : { vi: 'Kết nối Facebook hoặc bật tổng đài tự động để trả lời khách ngoài giờ', en: 'Connect Facebook or switch on the phone assistant, to answer after hours', href: '/salon/channels' },
    pay: { vi: 'Kết nối thanh toán online để bán gift card trên mạng', en: 'Connect online payments to sell gift cards on the web', href: '/salon/payment-terminals' },
  };

  // how much each line matters here, and the number that says so
  const score: Record<string, number> = { off: 74, visits: 72, rev: 60, ans: 62, quiet: 52, two: 46, invite: 44, photo: 42, hood: 70, dbl: 67, fix: 65, pre: 63, hqr: 45, wait: 38, pts: 34, gc: 32, back: 30, birth: 14, remind: 58, refill: 56, thanks: 66, app: 47, asked: 40, long: 26, gain: 69, soon: 68, try1: 64, trio: 61, redo: 57, duo: 54, art: 53 };
  // rt732: another trade's lines follow the main one's; the lines of food, clinics and services stand in the order they are written
  for (const p of plays) if (p.board?.trade) score[p.key] = (score[splitKey(p.key).base] ?? 50) - 6;
  if (!beauty) { const from = { 1: 74, 2: 90, 3: 62, 4: 52, 5: 20 }; const seen: Record<number, number> = {}; for (const p of plays) if (p.board) { const n = p.board.part; seen[n] = (seen[n] ?? 0) + 1; score[p.key] = from[n] - seen[n] * 2; } }
  const say = (k: string, s: number, vi: string, en: string) => { score[k] = s; why[k] = { vi, en }; };
  if (f.new30 !== null) {
    const all = f.new30 + (f.returning30 ?? 0);
    if (all >= 10 && f.new30 / all < 0.25) say('off', 90, `30 ngày qua chỉ có ${f.new30} khách mới trong ${all} lượt khách biết tên`, `Only ${f.new30} of ${all} known visits in the last 30 days were new clients`);
    else say('off', 74, `30 ngày qua có ${f.new30} khách mới`, `${f.new30} new client${f.new30 === 1 ? '' : 's'} in the last 30 days`);
  }
  // rt753: sold at the desk from the first day; the web shop opens once online payments are connected
  if (!f.pay) say('gc', 32, 'Bán tại quầy được ngay. Muốn bán trên mạng thì kết nối thanh toán online', 'Sold at the desk right away. To sell on the web, connect online payments');
  // rt729: a shop with hardly anyone in it needs people today, before anything that works on those it has
  const empty = f.total < ENOUGH_VISITS; if (empty && beauty) Object.assign(score, { gain: 98, soon: 97, try1: 96, trio: 94, duo: 82, art: 81 });
  if (f.returned) {
    const { pct, of } = f.returned;
    say('visits', pct < 40 ? 95 : pct < 60 ? 72 : 48, `${pct}% khách mới quay lại trong 45 ngày, tính trên ${of} khách`, `${pct}% of new clients came back within 45 days, out of ${of}`);
  }
  if (f.reviews) {
    const { total, avg, last30 } = f.reviews; const low = avg < 4.4 || last30 < 2 || total < 20;
    say('rev', low ? 88 : 34, `30 ngày qua có ${last30} đánh giá mới. Điểm trung bình ${avg.toFixed(1).replace('.', ',')}`, `${last30} new review${last30 === 1 ? '' : 's'} in the last 30 days. Average ${avg.toFixed(1)}`);
  }
  if (f.quiet?.length) {
    const q = f.quiet.map((d) => f.perDay[d] ?? 0); const busiest = f.perDay.reduce<number>((b, n, i) => ((n ?? -1) > (f.perDay[b] ?? -1) ? i : b), 0); const top = f.perDay[busiest] ?? 0; const low = f.quiet[q.indexOf(Math.min(...q))]; const u = f.word === 'visit' ? ['khách', 'clients'] : ['lịch hẹn', 'bookings'];
    say('quiet', Math.min(...q) < top * 0.5 ? 84 : 66, `${cap1(DAY_VI[low])} trung bình ${num(f.perDay[low] ?? 0)} ${u[0]}, ${DAY_VI[busiest]} là ${num(top)}`, `${DAY_EN[low]} averages ${num(f.perDay[low] ?? 0)} ${u[1]}, ${DAY_EN[busiest]} ${num(top)}`);
  } else if (f.quiet) say('quiet', 10, 'Các ngày trong tuần khá đều nhau, chưa cần giảm giá theo ngày', 'Your days are fairly even: no need for a weekday discount yet');
  if (f.gap !== null) say('refill', 64, `Khách của tiệm thường quay lại sau ${f.gap} ngày`, `Your clients usually come back after ${f.gap} days`);
  if (f.reach.n >= 10 && f.completes) say('back', 70, `${f.reach.n} khách có email đã đến trong ${f.reach.days} ngày qua. Ai chưa quay lại sẽ nhận lời mời`, `${f.reach.n} clients with an email came in the last ${f.reach.days} days. Those who do not return get the invitation`);
  else if (!f.blind) say('back', 12, f.reach.n ? `Mới có ${f.reach.n} khách để lại email` : 'Chưa có khách nào để lại email', `${f.reach.n || 'No'} clients have left an email so far`);
  say('birth', f.birthdays >= 20 ? 40 : 8, f.birthdays ? `${f.birthdays} khách có ghi ngày sinh và email` : 'Chưa có khách nào ghi ngày sinh và email', `${f.birthdays || 'No'} clients have a birthday and an email on file`);

  const lines = plays.filter((p) => p.board && p.board.how !== 'ready' && !hide[p.key]);
  const soon = (p: Play) => !!p.board!.span && p.board!.span.from <= new Date(Date.parse(`${today}T00:00:00Z`) + 21 * 86_400_000).toISOString().slice(0, 10);
  const line = (p: Play) => ({ key: p.key, why: why[p.key] ?? null, need: blocked[p.key] ?? null });
  const rank = lines.filter((p) => !p.board!.span && !blocked[p.key] && on[p.key] !== 'on').sort((a, b) => (score[b.key] ?? 0) - (score[a.key] ?? 0));
  const already = lines.filter((p) => !p.board!.span && !blocked[p.key] && on[p.key] === 'on');
  const event = lines.find(soon); const waits = lines.filter((p) => blocked[p.key]);
  // too little can start today: the first week goes to getting ready, then the lines that wait take their own place
  const strong = rank.filter((p) => (score[p.key] ?? 0) >= 30); const weak = rank.filter((p) => (score[p.key] ?? 0) < 30);
  const mk = (key: Step['key'], vi: string, en: string, xs: Play[]): Step => ({ key, name: { vi, en }, lines: xs.map(line) });
  const tail = lines.filter((p) => p.board!.span && p !== event);
  const prep = strong.length < 2; const queue = prep ? [...strong, ...waits.filter((p) => blocked[p.key] !== 'pay')].sort((a, b) => (score[b.key] ?? 0) - (score[a.key] ?? 0)) : strong;
  const from = prep ? 0 : 2; const second = [...(event ? [event] : []), ...queue.slice(from, from + (event ? 1 : 2))]; const at = from + (event ? 1 : 2);
  const rest = prep ? [...weak, ...already, ...waits.filter((p) => blocked[p.key] === 'pay'), ...tail] : [...weak, ...already, ...waits, ...tail];
  const steps = [(prep ? { ...mk('first', 'Tuần 1', 'Week 1', []), note: { vi: 'Hoàn tất phần cần chuẩn bị', en: 'Finish what has to be ready' } } : mk('first', 'Tuần 1', 'Week 1', queue.slice(0, 2))) as Step, mk('second', 'Tuần 2', 'Week 2', second), mk('third', 'Tuần 3 và 4', 'Weeks 3 and 4', queue.slice(at, at + 3)), mk('later', 'Các tuần sau', 'After that', [...queue.slice(at + 3), ...rest])].filter((s: Step) => s.lines.length || s.note);

  const wanted = [...new Set(waits.map((p) => blocked[p.key]))]; const order: Need['key'][] = ['services', 'take', 'mark', 'finish', 'google', 'chat', 'pay'];
  const facts: Road['facts'] = []; const add = (lv: string, le: string, vv: string, ve: string) => facts.push({ label: { vi: lv, en: le }, value: { vi: vv, en: ve } });
  if (f.total > 0) add(f.word === 'visit' ? 'Lượt khách' : 'Lịch hẹn', f.word === 'visit' ? 'Visits' : 'Bookings', `${f.total} trong ${f.weeks || 1} tuần`, `${f.total} in ${f.weeks || 1} weeks`);
  if (f.quiet?.length) { const w = daysWords(f.quiet); add('Ngày vắng', 'Quiet days', w.vi, w.en); }
  if (f.new30 !== null) add('Khách mới', 'New clients', `${f.new30} trong 30 ngày`, `${f.new30} in 30 days`);
  if (f.returned) add('Khách mới quay lại', 'New clients who returned', `${f.returned.pct}% trong 45 ngày`, `${f.returned.pct}% within 45 days`);
  if (f.reviews) add('Google', 'Google', `${f.reviews.avg.toFixed(1).replace('.', ',')} sao, ${f.reviews.last30} đánh giá mới trong 30 ngày`, `${f.reviews.avg.toFixed(1)} stars, ${f.reviews.last30} new review${f.reviews.last30 === 1 ? '' : 's'} in 30 days`);
  return { facts, needs: order.filter((k) => wanted.includes(k)).map((key) => ({ key, ...NEED[key] })), steps, hide, why, blocked, thin: f.total < ENOUGH_VISITS };
}
