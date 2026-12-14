/**
 * rt408 — "LÊN QUẢNG CÁO BẰNG CÂU LỆNH".
 *
 * The owner types what they want in their own words — "chạy quảng cáo gel
 * Giáng sinh, $20 mỗi ngày trong 10 ngày, khách nữ quanh tiệm 5 dặm" — and
 * that sentence becomes the plan the analyst would otherwise have guessed.
 *
 *   - What the sentence SAYS is read here by plain rules (money, days, radius,
 *     gender, age, start day, which service). A model may fill a gap, but a
 *     number a rule read always wins over a number a model read.
 *   - What the sentence does NOT say comes from the analyst's rules and the
 *     salon's own facts, and the card says which is which.
 *   - Every number is clamped to what a plan may hold (ads-plan.ts).
 *   - The ad's words still pass wordsOk: a price or a discount in the command
 *     is not turned into an ad promise by a model; the owner types it into the
 *     text box themselves if they want it.
 *   - Nothing runs from a command. It fills the same plan card; the owner
 *     still presses "Đồng ý".
 */
import { type PlanInput, DAILY_MIN_CENTS, DAYS_MAX, RADIUS_MAX_MI, RADIUS_MIN_MI, addDays } from './ads-plan';

export const COMMAND_MAX = 400;

export interface Command {
  dailyCents?: number;
  totalCents?: number;
  days?: number;
  radiusMi?: number;
  gender?: 'women' | 'men' | 'all';
  ageMin?: number;
  ageMax?: number;
  startDay?: string;
  /** the service or theme to push, in the owner's words or a service's name */
  focus?: string;
  /** the command mentions a price or an offer (never written into the ad by a model) */
  offer?: boolean;
}

const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const rx = (src: string) => new RegExp(src, 'iu');
const num = (s: string) => Number(String(s).replace(/\s/g, '').replace(',', '.'));
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

const CUR = '(?:\\$|usd|cad|aud|đô(?:\\s?la)?|do\\s?la|dollars?|bucks?)';
const AMOUNT = `(?:\\$\\s?(\\d+(?:[.,]\\d{1,2})?)|(\\d+(?:[.,]\\d{1,2})?)\\s?${CUR}${E})`;
const PER_DAY = '(?:\\s?\\/\\s?(?:ngày|day)|\\s(?:mỗi|một|1|moi|mot)\\s(?:ngày|ngay)|\\s(?:per|a|each|every)\\s?day|\\sdaily|\\shằng ngày|\\shàng ngày)';
const TOTAL_BEFORE = '(?:tổng(?:\\s(?:cộng|ngân sách|là|khoảng))?|total(?:\\sof|\\sbudget)?|cả đợt|tất cả là|budget(?:\\sof)?)\\s*(?:là|:|=)?\\s*';
const TOTAL_AFTER = '\\s(?:tổng(?:\\scộng)?|total|in total|cả đợt|tất cả)';

/** Read what the sentence says. `today` is the salon's own day, YYYY-MM-DD. */
export function parseCommand(raw: unknown, today: string, services: string[] = []): Command {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, COMMAND_MAX);
  const out: Command = {};
  if (!text) return out;
  const cents = (m: RegExpExecArray, a = 1, b = 2) => Math.round(num(m[a] ?? m[b]) * 100);

  // money: "… a day" first, then "total …", then a bare amount (said which way it was read by the card)
  const daily = rx(`${AMOUNT}${PER_DAY}`).exec(text);
  if (daily) out.dailyCents = cents(daily);
  const totalA = rx(`${B}${TOTAL_BEFORE}${AMOUNT}`).exec(text);
  const totalB = rx(`${AMOUNT}${TOTAL_AFTER}${E}`).exec(text);
  if (totalA) out.totalCents = cents(totalA); else if (totalB) out.totalCents = cents(totalB);
  if (out.dailyCents == null && out.totalCents == null) {
    const bare = rx(AMOUNT).exec(text);
    if (bare) { const c = cents(bare); if (c <= 15_000) out.dailyCents = c; else out.totalCents = c; }
  }
  // A second amount beyond the budget, a percentage, or an offer word: the owner is talking about a price or a deal.
  const amounts = (text.match(new RegExp(AMOUNT, 'giu')) ?? []).length;
  const budgetAmounts = (daily ? 1 : 0) + (totalA || totalB ? 1 : 0) || (out.dailyCents != null || out.totalCents != null ? 1 : 0);
  if (amounts > budgetAmounts || rx(`\\d+\\s?%|${B}(giảm|khuyến mãi|ưu đãi|miễn phí|tặng|free|discount|off|sale|deal|coupon)${E}`).test(text)) out.offer = true;

  // how long
  const d = rx(`${B}(\\d{1,2})\\s?(?:ngày|ngay|days?)${E}`).exec(text.replace(rx(PER_DAY), ' '));
  const w = rx(`${B}(\\d{1,2}|một|mot|hai|ba|a|one|two|three)\\s?(?:tuần|tuan|weeks?)${E}`).exec(text);
  const mo = rx(`${B}(?:(1|một|mot|a|one)\\s?)(?:tháng|thang|month)${E}`).exec(text);
  const word = (s: string) => ({ một: 1, mot: 1, a: 1, one: 1, hai: 2, two: 2, ba: 3, three: 3 } as Record<string, number>)[s.toLowerCase()] ?? Number(s);
  if (d) out.days = Number(d[1]); else if (w) out.days = word(w[1]) * 7; else if (mo) out.days = 30;

  // where
  const mi = rx(`${B}(\\d{1,2}(?:[.,]\\d)?)\\s?(?:dặm|dam|mi|miles?)${E}`).exec(text);
  const km = rx(`${B}(\\d{1,2}(?:[.,]\\d)?)\\s?(?:km|cây số|kilomet(?:er|re)?s?)${E}`).exec(text);
  if (mi) out.radiusMi = num(mi[1]); else if (km) out.radiusMi = Math.max(1, Math.round(num(km[1]) * 0.621));

  // who — "Việt Nam" is a country, not a gender
  const t = text.replace(/việt\s?nam/giu, ' ');
  if (rx(`${B}(cả nam (?:và|lẫn) nữ|nam (?:và|lẫn) nữ|nữ (?:và|lẫn) nam|tất cả mọi người|mọi người|mọi giới|everyone|all genders|men and women|women and men)${E}`).test(t)) out.gender = 'all';
  else if (rx(`${B}(nữ|phụ nữ|chị em|women|woman|female|ladies)${E}`).test(t)) out.gender = 'women';
  else if (rx(`${B}(nam|đàn ông|men|man|male)${E}`).test(t)) out.gender = 'men';
  const ageA = rx(`${B}(?:tuổi|độ tuổi|ages?|aged)\\D{0,10}(\\d{2})\\s?(?:-|–|đến|tới|to)\\s?(\\d{2})`).exec(text);
  const ageB = rx(`${B}(\\d{2})\\s?(?:-|–|đến|tới|to)\\s?(\\d{2})\\s?(?:tuổi|t${E}|years? old|yo${E})`).exec(text);
  const age = ageA ?? ageB;
  if (age) { out.ageMin = Number(age[1]); out.ageMax = Number(age[2]); }

  // when
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  const dm = rx(`${B}(?:từ|bắt đầu|from|start(?:ing)?)\\D{0,12}(\\d{1,2})\\/(\\d{1,2})${E}`).exec(text);
  if (iso) out.startDay = iso[1];
  else if (rx(`${B}(hôm nay|bữa nay|today|ngay bây giờ|right now)${E}`).test(text)) out.startDay = today;
  else if (rx(`${B}(ngày mai|mai|tomorrow)${E}`).test(text)) out.startDay = addDays(today, 1);
  else if (dm) {
    const day = Number(dm[1]), month = Number(dm[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      let y = Number(today.slice(0, 4));
      let cand = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (cand < today) { y += 1; cand = `${y}-${cand.slice(5)}`; }
      out.startDay = cand;
    }
  }

  // what: a service of this salon named in the sentence (the longest that fits)
  const ft = ` ${fold(text)} `;
  const hit = services.map((s) => String(s).trim()).filter((s) => s.length >= 3 && fold(s).split(/[^a-z0-9]+/).filter((x) => x.length > 1).every((x) => ft.includes(x)))
    .sort((a, b) => b.length - a.length)[0];
  if (hit) out.focus = hit;
  return out;
}

/** A model's reading may fill gaps; it never overrides what the rules read, and its focus must be in the sentence. */
export function mergeCommand(ruled: Command, model: Record<string, unknown> | null, text: string): Command {
  if (!model) return ruled;
  const out: Command = { ...ruled };
  const n = (k: string) => { const v = Number(model[k]); return Number.isFinite(v) && v > 0 ? v : undefined; };
  if (out.dailyCents == null && out.totalCents == null) {
    const d = n('dailyUsd'), t = n('totalUsd');
    if (d) out.dailyCents = Math.round(d * 100); else if (t) out.totalCents = Math.round(t * 100);
  }
  if (out.days == null && n('days')) out.days = Math.round(n('days') as number);
  if (out.radiusMi == null && n('radiusMi')) out.radiusMi = n('radiusMi');
  if (out.gender == null && ['women', 'men', 'all'].includes(String(model.gender))) out.gender = model.gender as Command['gender'];
  if (out.focus == null) {
    const f = String(model.focus ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    // Only a theme the owner actually wrote: every word of it is in the sentence.
    const ft = fold(text);
    if (f.length >= 3 && fold(f).split(/[^a-z0-9]+/).filter((x) => x.length > 2).every((x) => ft.includes(x)) && !/[$%\d]/.test(f)) out.focus = f;
  }
  return out;
}

export const COMMAND_SYSTEM = `You read ONE instruction a shop owner typed (Vietnamese or English) about running a local ad, and return what it says as JSON. Nothing else.
{"dailyUsd":number|null,"totalUsd":number|null,"days":number|null,"radiusMi":number|null,"gender":"women"|"men"|"all"|null,"focus":string|null}
- Only what the instruction states. Never guess a number that is not there: use null.
- "focus" is the service or theme to promote, in the owner's own words (at most 6 words), with no price and no offer. null if none is named.`;

/**
 * Lay the command over the analyst's plan. Returns the plan, what was taken
 * from the command, and what had to be changed to fit a plan's limits.
 */
export function applyCommand(base: PlanInput, c: Command, today: string): { input: PlanInput; understood: string[]; adjusted: string[] } {
  const p: PlanInput = { ...base };
  const understood: string[] = [];
  const adjusted: string[] = [];
  const money = (cents: number) => (cents / 100).toFixed(2);

  if (c.startDay) {
    const s = c.startDay < today ? today : c.startDay;
    if (s !== c.startDay) adjusted.push('Ngày bắt đầu đã qua, em đổi thành hôm nay.');
    p.startDay = s; understood.push(`Bắt đầu ngày ${s}.`);
  }
  if (c.days != null) {
    const d = Math.min(DAYS_MAX, Math.max(1, Math.round(c.days)));
    if (d !== c.days) adjusted.push(`Một kế hoạch chạy tối đa ${DAYS_MAX} ngày, em đặt ${d} ngày.`);
    p.days = d; understood.push(`Chạy ${d} ngày.`);
  }
  if (c.dailyCents != null) { p.dailyCents = Math.round(c.dailyCents); understood.push(`Ngân sách ${money(p.dailyCents)} mỗi ngày.`); }
  else if (c.totalCents != null) {
    p.dailyCents = Math.floor(c.totalCents / Math.max(1, p.days));
    understood.push(`Tổng ${money(c.totalCents)} chia cho ${p.days} ngày: ${money(p.dailyCents)} mỗi ngày.`);
  }
  if (p.dailyCents < DAILY_MIN_CENTS) {
    adjusted.push(`Ngân sách mỗi ngày thấp hơn mức tối thiểu ${money(DAILY_MIN_CENTS)}: em đặt ${money(DAILY_MIN_CENTS)}. Anh/chị xem lại số ngày hoặc số tiền.`);
    p.dailyCents = DAILY_MIN_CENTS;
  }
  if (c.radiusMi != null) {
    const r = Math.min(RADIUS_MAX_MI, Math.max(RADIUS_MIN_MI, Math.round(c.radiusMi)));
    if (r !== c.radiusMi) adjusted.push(`Bán kính phải từ ${RADIUS_MIN_MI} đến ${RADIUS_MAX_MI} dặm, em đặt ${r} dặm.`);
    p.radiusMi = r; understood.push(`Nhắm khách trong ${r} dặm quanh tiệm.`);
  }
  if (c.gender) { p.gender = c.gender; understood.push(c.gender === 'women' ? 'Nhắm khách nữ.' : c.gender === 'men' ? 'Nhắm khách nam.' : 'Nhắm mọi giới tính.'); }
  if (c.ageMin != null && c.ageMax != null) {
    const lo = Math.min(65, Math.max(18, Math.min(c.ageMin, c.ageMax))), hi = Math.min(65, Math.max(18, Math.max(c.ageMin, c.ageMax)));
    if (lo !== c.ageMin || hi !== c.ageMax) adjusted.push(`Độ tuổi phải trong 18–65, em đặt ${lo}–${hi}.`);
    p.ageMin = lo; p.ageMax = hi; understood.push(`Độ tuổi ${lo}–${hi}.`);
  }
  if (c.focus) { p.name = c.focus.slice(0, 80); understood.push(`Đẩy mạnh: ${c.focus}.`); }
  if (c.offer) adjusted.push('Câu lệnh có nhắc giá hoặc ưu đãi. AI không tự viết giá hay ưu đãi vào quảng cáo; nếu anh/chị muốn, gõ thẳng vào ô Nội dung bên dưới.');
  return { input: p, understood, adjusted };
}
