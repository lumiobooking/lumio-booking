/**
 * rt712 — "HAI LOẠI CHƯƠNG TRÌNH" (the mockup approved 27/12/2026).
 *
 * One play that brings NEW clients (type 1), one that brings them BACK (type 2),
 * a gift card, a few extras, and what the machine runs by itself. The team reads
 * it, puts in the shop's own prices, sends it on the client's link; the owner
 * picks and says yes; the team ticks off the setup and starts the 14 days.
 *
 * rt713 — in front of both, "CẦN KHÁCH NGAY": three plays for the first 7 days, for a
 * shop with empty chairs today. They go to people who already want the service now,
 * to the friends of those who come this week, and to an urgent need in the area.
 *
 * Rules kept here:
 *  - every amount is worked out from THIS shop's menu price and pay split; a play
 *    whose second visit loses money cannot be sent;
 *  - the line clients read is Vietnamese in Vietnam, English everywhere else;
 *  - no result is promised, no gift for a Google review, no gift at a clinic;
 *  - what the owner agreed to is kept word for word: change it and it must be asked again.
 *
 * rt722 — a NAIL shop has ONE program in four parts instead (program-board.ts). rt732 —
 * so has every other trade: hair, lash, spa and massage on the same board in their own
 * words (trade-lines.ts), food, cafés, clinics, services and real estate on theirs
 * (program-house.ts). The set below stays only for a shop that already said yes to it,
 * until the team moves it over: what an owner agreed to never changes under them.
 *
 * Kept per tenant in settings (key `client_plays`). Pure — no database here.
 */
import { isVnd } from '../growth/money';
import { buildHouse, isHouseTrade } from './program-house';
import { isBeauty, KITS, type BeautyKey } from '../settings/trade-kit';
import { WASH_LINE } from '../common/wash-house';
import { BOARD_KEYS, buildBoard, cleanLevels, needsHand, startLevels, type BoardLevels, type BoardMeta } from './program-board';
import type { Road } from './program-facts';
import { FIELDS_OF, cleanEdits, fieldSpec, openEdit, sharedWith, shownEdit, type EditField, type EditWords, type FieldSpec, type LineEdit } from './program-edit';

export const CLIENT_PLAYS_KEY = 'client_plays';

export type PlayGroup = 'NAIL' | 'HAIR' | 'LASH' | 'SPA' | 'FOOD' | 'CAFE' | 'DENTAL' | 'SERVICE' | 'REALTY';
const GROUP: Record<string, PlayGroup> = { NAIL: 'NAIL', HAIR: 'HAIR', LASH: 'LASH', SPA: 'SPA', MASSAGE: 'SPA', WASH: 'SPA', RESTAURANT: 'FOOD', FAST_FOOD: 'FOOD', CAFE: 'CAFE', DENTAL: 'DENTAL', SERVICE: 'SERVICE', REAL_ESTATE: 'REALTY' };
/** Trades that sell nothing at a menu price the sums need. */
const NO_PRICE: PlayGroup[] = ['DENTAL', 'SERVICE', 'REALTY'];
/** Trades that never had the older set. */
const ONLY_BOARD: PlayGroup[] = ['SERVICE', 'REALTY'];
/** The set a trade uses; null = an unknown trade. */
export const playGroup = (trade: string): PlayGroup | null => GROUP[String(trade ?? '').toUpperCase()] ?? null;

export interface Priced { name: string; cents: number; min: number; /** the menu heading it sits under */ cat?: string }
export interface PlayNums { main: Priced | null; side: Priced | null; pct: number; gift: number; cardPay: number; cardKeep: number; /** the most the owner agrees to spend on ads a day in the first 7 days; 0 = none (rt715: the start value, a paid ad is put to the owner on its own) */ ads: number; /** how much each line of the board gives */ lv: BoardLevels; /** rt732: the service each other trade of this shop sells most */ more: Record<string, Priced | null> }
export type Editable = 'title' | 'head' | 'sub' | 'rules' | 'big';
export const EDITABLE: { key: Editable; max: number }[] = [{ key: 'title', max: 80 }, { key: 'head', max: 70 }, { key: 'sub', max: 180 }, { key: 'rules', max: 320 }, /* rt753: the sentence under the headline of an offer the staff honour */ { key: 'big', max: 160 }];

export interface PlayTask { key: string; text: string; href: string | null }
export interface Play {
  key: string; type: 1 | 2; kind: 'rush' | 'main' | 'card' | 'extra' | 'item';
  /** a line of the nail board: its part, how it is started, its days */
  board?: BoardMeta;
  /** rush only: how soon it can bring somebody in */
  when?: string;
  /** gift card only: for the friend · for the buyer */
  pair?: [string, string];
  title: string; head: string; sub: string; big: string; cta: string;
  why: string; worst: string; rules: string;
  /** team only: one sentence to say to the owner, and the setup */
  say: string; tasks: PlayTask[];
  /** the shop would lose money on it, in words; null = fine */
  loss: string | null;
}
/** Days one run lasts before it is counted. */
export const daysOf = (kind: Play['kind']) => (kind === 'rush' ? 7 : 14);
/** What the shop's own rows say, put in where nobody has saved a number yet (rt723). */
export function seedNums(c: PlaysConfig, currency: string, seed: { main: Priced | null; side: Priced | null; pct: number | null; lv: ((price: number, pct: number) => BoardLevels) | null; more?: Record<string, Priced | null>; trade?: string }): PlaysConfig {
  const main = c.nums.main ?? (c.ready ? null : seed.main); const side = c.nums.side ?? (c.ready ? null : seed.side);
  const pct = !c.ready && seed.pct !== null ? seed.pct : c.nums.pct;
  const lv = c.board && !c.nums.lv.own && seed.lv && main ? cleanLevels(seed.lv(main.cents, pct), isVnd(currency), seed.trade) : c.nums.lv;
  // a trade added later has no price of its own yet: the menu's, until a person saves one
  const more = Object.fromEntries(c.extra.map((t) => [t, c.nums.more[t] ?? seed.more?.[t] ?? null]));
  return { ...c, nums: { ...c.nums, main, side, pct, lv, more } };
}
export interface PlayDecision { /** the nail board: every line said yes to */ picks?: string[]; /** the 7-day plays agreed to */ rush: string[]; first: string | null; keep: string | null; card: boolean; auto: boolean; note: string; by: string; at: string; terms: Record<string, string> }
/** "Muốn đổi": kept beside the yes, so a program already running stays agreed while the team answers. */
export interface PlayAsk { note: string; by: string; at: string }
export interface PlaysConfig {
  /** the set this was prepared for: a shop that changes trade starts again, nothing of the old trade is shown */
  group: PlayGroup | null;
  /** the one program in four parts; false = this shop agreed to the older set and still runs it */
  board: boolean;
  /** rt732: the other trades this shop also does, confirmed by a person. The main one is the shop's own trade */
  extra: string[];
  /** the trade a team member confirmed by hand */
  tradeOk: string | null;
  /** rt737: a person looked at a head-wash menu and still said "spa" */
  asSpa?: boolean;
  sent: boolean; sentAt: string | null; ready: boolean;
  nums: PlayNums; off: string[]; text: Record<string, Partial<Record<Editable, string>>>;
  decision: PlayDecision | null; ask: PlayAsk | null;
  done: Record<string, Record<string, { at: string; by: string }>>;
  run: Record<string, { from: string; to: string | null }>;
  /** rt753: what the owner asked to change, line by line; and the running lines whose agreed level is not switched over yet */
  edits: Record<string, LineEdit>; due: string[];
  updatedAt: string | null; updatedBy: string | null;
}

/** What the numbers mean in each trade, and where they start. `side` = the smaller service the second visit is about. */
export const NUM_HELP: Record<PlayGroup, { main: string; side: string | null; pct: boolean; gift: boolean; find: RegExp; findSide: RegExp | null }> = {
  NAIL: { main: 'Bộ móng hay bán nhất', side: 'Làm tay cơ bản', pct: true, gift: true, find: /full ?set|gel[- ]?x|acrylic|b(ộ|o) (móng|bột)|đắp/i, findSide: /manicure|\bmani\b|làm tay|cắt da tay|sơn tay/i },
  HAIR: { main: 'Nhuộm chân tóc', side: 'Gội sấy', pct: true, gift: false, find: /root|touch|retouch|gray|grey|color|colour|nhuộm/i, findSide: /blow|style|shampoo|gội|sấy/i },
  LASH: { main: 'Bộ mi mới', side: 'Dặm mi', pct: true, gift: true, find: /full ?set|classic|hybrid|volume|bộ mi|nối mi/i, findSide: /fill|refill|dặm/i },
  SPA: { main: 'Suất 60 phút', side: null, pct: true, gift: false, find: /60|massage|body|facial|gội/i, findSide: null },
  FOOD: { main: 'Món chính hay bán nhất', side: 'Món khai vị', pct: false, gift: false, find: /ph(ở|o)|bún|cơm|bowl|noodle|combo/i, findSide: /roll|wonton|cuốn|chả giò|appetizer|khai vị/i },
  CAFE: { main: 'Ly hay bán nhất', side: null, pct: false, gift: false, find: /latte|matcha|milk tea|trà sữa|coffee|cà phê|cold brew/i, findSide: null },
  DENTAL: { main: 'Khám lần đầu', side: null, pct: false, gift: false, find: /exam|consult|new patient|khám/i, findSide: null },
  SERVICE: { main: 'Dịch vụ hay bán nhất', side: null, pct: false, gift: false, find: /(?!)/, findSide: null },
  REALTY: { main: 'Buổi tư vấn', side: null, pct: false, gift: false, find: /(?!)/, findSide: null },
};

/** Minor units: cents, or whole đồng in Vietnam. */
const START: Record<PlayGroup, { pct: number; us: [number, number, number]; vn: [number, number, number] }> = {
  NAIL: { pct: 60, us: [1500, 10000, 1500], vn: [50_000, 500_000, 50_000] },
  HAIR: { pct: 50, us: [0, 10000, 1500], vn: [0, 500_000, 50_000] },
  LASH: { pct: 50, us: [1500, 12000, 1500], vn: [50_000, 500_000, 50_000] },
  SPA: { pct: 45, us: [0, 8500, 1500], vn: [0, 500_000, 50_000] },
  FOOD: { pct: 0, us: [0, 5000, 1000], vn: [0, 300_000, 50_000] },
  CAFE: { pct: 0, us: [0, 2500, 500], vn: [0, 200_000, 30_000] },
  DENTAL: { pct: 0, us: [0, 0, 0], vn: [0, 0, 0] },
  SERVICE: { pct: 0, us: [0, 0, 0], vn: [0, 0, 0] },
  REALTY: { pct: 0, us: [0, 0, 0], vn: [0, 0, 0] },
};
export function startNums(g: PlayGroup, currency: string, trade: string = g): PlayNums {
  const s = START[g]; const [gift, cardPay, cardKeep] = isVnd(currency) ? s.vn : s.us;
  return { main: null, side: null, pct: s.pct, gift, cardPay, cardKeep, ads: 0, lv: startLevels(isVnd(currency), trade), more: {} };
}

/** Lines that carry the right word but are not the service itself. */
const NOT_IT = /remov|take ?off|soak|repair|\bfix\b|add[- ]?on|upgrade|\bkids?\b|child|under 1\d|\beach\b|per nail|polish change|combo.*pedi|pedi.*mani|mani.*pedi|tháo|sửa|thêm|trẻ em|bé|đổi màu/i;
/** A price outside this is a misread line, not what the trade sells: [main low, main high, side low, side high] in US cents and in đồng. */
const RANGE: Record<PlayGroup, { us: [number, number, number, number]; vn: [number, number, number, number] }> = {
  NAIL: { us: [3500, 20_000, 1200, 6000], vn: [150_000, 2_000_000, 40_000, 400_000] },
  HAIR: { us: [4500, 30_000, 2000, 12_000], vn: [200_000, 3_000_000, 40_000, 500_000] },
  LASH: { us: [6000, 40_000, 3500, 20_000], vn: [150_000, 2_000_000, 80_000, 1_000_000] },
  SPA: { us: [4500, 25_000, 0, 0], vn: [150_000, 2_000_000, 0, 0] },
  FOOD: { us: [800, 6000, 300, 2500], vn: [30_000, 500_000, 15_000, 200_000] },
  CAFE: { us: [250, 1500, 0, 0], vn: [15_000, 150_000, 0, 0] },
  DENTAL: { us: [2000, 50_000, 0, 0], vn: [50_000, 2_000_000, 0, 0] },
  SERVICE: { us: [0, 0, 0, 0], vn: [0, 0, 0, 0] },
  REALTY: { us: [0, 0, 0, 0], vn: [0, 0, 0, 0] },
};
/** The menu item that looks like the one this trade sells most: a guess, so it takes only a line that is plainly that service at a believable price. */
export function guessFrom(g: PlayGroup, services: Priced[], currency = 'USD'): { main: Priced | null; side: Priced | null } {
  const h = NUM_HELP[g]; const [lo, hi, sideLo, sideHi] = isVnd(currency) ? RANGE[g].vn : RANGE[g].us;
  const like = (re: RegExp, a: number, b: number) => services.filter((s) => s.cents >= a && s.cents <= b && re.test(s.name) && !NOT_IT.test(s.name));
  // The second service is the simple one: the cheapest line that fits.
  const side = h.findSide ? like(h.findSide, sideLo, sideHi).sort((a, b) => a.cents - b.cents)[0] ?? null : null;
  const mains = like(h.find, lo, hi).filter((s) => !h.findSide?.test(s.name) && !(g !== 'LASH' && /\bfill|refill|dặm/i.test(s.name)) && (g !== 'SPA' || (s.min >= 45 && s.min <= 90)));
  // "Ombre", "Dip Pink & White" sit under a "Full Set" heading without saying it themselves.
  const underSet = g === 'NAIL' && !mains.length ? services.find((s) => /full ?set/i.test(s.cat ?? '') && s.cents >= lo && s.cents <= hi && !NOT_IT.test(`${s.cat} ${s.name}`) && !/\bfill/i.test(s.name)) : null;
  const plain = (s: Priced | null | undefined) => (s ? { name: s.name, cents: s.cents, min: s.min } : null);
  // rt733: a menu that says it another way (SNS, BIAB, balayage) is still the shop's own price, and better than an example
  const near = !mains.length && !underSet && ALSO[g] ? services.find((s) => s.cents >= lo && s.cents <= hi && ALSO[g]!.test(`${s.name} ${s.cat ?? ''}`) && !NOT_IT.test(s.name) && !/pedi|toe|foot|chân|lift|\bfill|refill|dặm|drink|beverage|đồ uống|nước/i.test(`${s.name} ${g === 'FOOD' ? s.cat ?? '' : ''}`)) : null;
  return { main: plain((g === 'NAIL' ? mains.find((s) => /full ?set/i.test(s.name)) : null) ?? mains[0] ?? underSet ?? near), side: plain(side) };
}
const ALSO: Partial<Record<PlayGroup, RegExp>> = { NAIL: /\bsns\b|\bbiab\b|\bdip|builder|extension|overlay|ombre/i, HAIR: /balayage|highlight|ombre|foil|tint/i, LASH: /lash|\bmi\b/i, FOOD: /./, CAFE: /./ };
/**
 * rt733 — a shop with no price on Lumio yet still gets its program: the sums use a usual price of the trade, the
 * page says so, and nothing that needs a price can be switched on before the real one is saved. Never stored.
 */
const USUAL: Partial<Record<PlayGroup, { us: [number, number]; vn: [number, number]; min: number }>> = {
  NAIL: { us: [6000, 3000], vn: [350_000, 120_000], min: 60 }, HAIR: { us: [9000, 4500], vn: [700_000, 120_000], min: 90 }, LASH: { us: [12_000, 7000], vn: [400_000, 200_000], min: 90 },
  SPA: { us: [8500, 0], vn: [450_000, 0], min: 60 }, FOOD: { us: [1600, 800], vn: [80_000, 40_000], min: 60 }, CAFE: { us: [650, 0], vn: [45_000, 0], min: 60 },
};
export function withUsual(c: PlaysConfig, trade: string, currency: string): { config: PlaysConfig; usual: boolean } {
  const of = (t: string, i: 0 | 1): Priced | null => { const u = USUAL[playGroup(t) ?? 'DENTAL']; const cents = u ? (isVnd(currency) ? u.vn : u.us)[i] : 0; return cents ? { name: '', cents, min: u!.min } : null; };
  const more = c.board ? c.extra.filter((t) => !c.nums.more[t] && of(t, 0)) : []; const main = !c.nums.main && !!of(trade, 0);
  if (!main && !more.length) return { config: c, usual: false };
  return { usual: true, config: { ...c, nums: { ...c.nums, main: c.nums.main ?? of(trade, 0), side: c.nums.side ?? (main && !c.board ? of(trade, 1) : null), more: { ...c.nums.more, ...Object.fromEntries(more.map((t) => [t, of(t, 0)])) } } } };
}

// ------------------------------------------------------------------ money in words

const step = (n: number, s: number) => Math.round(n / s) * s;
export function playMoney(minor: number, currency: string): string {
  const n = Math.max(0, Math.round(minor || 0));
  if (isVnd(currency)) return `${n.toLocaleString('vi-VN')}đ`;
  return n % 100 === 0 ? `$${(n / 100).toLocaleString('en-US')}` : `$${(n / 100).toFixed(2)}`;
}
/** An estimate: never more exact than it is. */
const about = (minor: number, currency: string) => playMoney(isVnd(currency) ? step(minor, 1000) : minor >= 500 ? step(minor, 100) : step(minor, 5), currency);
const upTo = (n: number, s: number) => Math.ceil(n / s) * s;

// ------------------------------------------------------------------ the plays

const T = (key: string, text: string, href: string | null = null): PlayTask => ({ key, text, href });
const POSTS = T('posts', 'Đăng bài và video trong 14 ngày, dùng thống nhất một câu mời', '/salon/content');
const BRAIN = T('brain', 'Ghi chương trình vào Lời dặn AI để hệ thống trả lời khách đúng', '/salon/ai');
const NEWGIFT = (t: string) => T('newgift', `Dịch vụ › Khuyến mãi › Quà khách mới: ghi “${t}” để thợ thấy trên lịch hẹn`, '/salon/services');
const BEST = T('best', 'Nhắc tiệm xếp khách mới cho thợ có tay nghề tốt nhất');
const REBOOK = (t: string) => T('desk', `Hướng dẫn quầy đặt sẵn lịch hẹn kế tiếp trước khi khách về, ghi “${t}” vào lịch hẹn`, '/salon/calendar');
const REMIND = (d: number) => T('remind', `Bật Nhắc quay lại ở ngày thứ ${d}, chỉ chọn email`, '/salon/settings');

/** `board`: the program in parts; `trades`: the main trade and the others; `today` puts its events in order; `south`: Australia's seasons. */
export interface PlayOpts { board?: boolean; extra?: string[]; today?: string; south?: boolean }
export function buildPlays(trade: string, currency: string, nums: PlayNums, text: PlaysConfig['text'] = {}, opts: PlayOpts = {}): Play[] {
  const g = playGroup(trade); if (!g) return [];
  const vn = isVnd(currency); const L = (e: string, v: string) => (vn ? v : e);
  const m = (n: number) => playMoney(n, currency); const ab = (n: number) => about(n, currency);
  const P = nums.main?.cents ?? 0; const S = nums.side?.cents ?? 0; const pay = nums.pct / 100;
  const min = nums.main?.min || 60; const trial = (mins: number) => ab(P * pay * Math.min(1, mins / min));
  /** A visit sold at `take` that costs `cost` in pay. */
  const tidy = (n: number) => (vn ? step(n, 1000) : n % 50 === 0 ? n : step(n, 100));
  const left = (take: number, cost: number) => `thu ${m(take)}, trả thợ ${m(tidy(cost))}, còn ${m(Math.max(0, take - tidy(cost)))}, chưa trừ vật tư`;
  const lossOf = (take: number, cost: number, what: string, fix = 'Vui lòng giảm giá trị quà tặng.') => (take > 0 && take <= cost ? `${what}: thu ${m(take)} nhưng trả thợ ${m(cost)}. ${fix}` : null);
  const dep = m(vn ? 50_000 : 1000);
  const out: Play[] = [];
  const worded = (list: Play[]) => list.map((p) => ({ ...p, ...Object.fromEntries(Object.entries(text[p.key] ?? {}).filter(([, v]) => v)) }));
  if (opts.board) {
    const t = String(trade).toUpperCase(); const today = opts.today ?? new Date().toISOString().slice(0, 10);
    const more = (opts.extra ?? []).filter((x): x is BeautyKey => isBeauty(x) && x !== t).map((x) => ({ trade: x, P: nums.more?.[x]?.cents ?? 0, min: nums.more?.[x]?.min || 60 }));
    // A line the team reworded is read in those words in English too: the owner says yes to what is written.
    return worded(isHouseTrade(t) ? buildHouse({ trade: t, vn, P, side: S, levels: nums.lv, today, m, ab }) : buildBoard({ trade: isBeauty(t) ? t : 'NAIL', more, vn, usd: currency.toUpperCase() === 'USD', P, pay, min, tidy, levels: nums.lv, today, south: opts.south === true, m, ab, trial, left, lossOf }))
      .map((p) => { const e = text[p.key]; return e && p.board ? { ...p, board: { ...p.board, en: { ...p.board.en, ...(e.title ? { title: e.title } : {}), ...(e.sub ? { sub: e.sub } : {}), ...(e.rules ? { rules: e.rules } : {}) } } } : p; });
  }
  if (ONLY_BOARD.includes(g)) return [];
  const add = (p: Omit<Play, 'loss'> & { loss?: string | null }) => out.push({ loss: null, ...p });
  rushPlays();

  if (g === 'NAIL') {
    add({ key: 'try', type: 1, kind: 'main', title: 'Làm thử một ngón, ưng ý mới làm cả bộ', head: L('See one nail first', 'Làm thử một ngón trước'), big: '', cta: L('Book my set', 'Đặt lịch'),
      sub: L(`We finish one. Love it? We do the rest, ${m(P)}. Don’t? You pay nothing.`, `Tiệm làm hoàn chỉnh một ngón. Ưng ý thì làm tiếp cả bộ, ${m(P)}. Chưa ưng, bạn không phải trả tiền.`),
      why: 'Khách được xem kết quả ngay trên tay mình rồi mới quyết định, nên yên tâm hơn khi đến tiệm lần đầu.', worst: `Khoảng 15 phút công thợ, tương đương ${trial(15)} cho mỗi khách không làm tiếp.`,
      rules: 'Dành cho khách mới, tối đa 5 suất mỗi ngày. Khi thử chỉ tháo một ngón, tháo cả bộ sẽ báo giá trước. Sau khi làm cả bộ, tiệm không hoàn tiền nhưng sửa miễn phí nếu bong tróc trong 7 ngày.',
      say: `Khách mới thường lo kết quả không như ý mà vẫn phải trả tiền. Mình mời khách làm thử một ngón, chi phí cho tiệm chỉ khoảng ${trial(15)}.`, tasks: [BRAIN, NEWGIFT('Làm thử một ngón trước'), POSTS, BEST] });
    add({ key: 'wait', type: 2, kind: 'main', title: `${m(nums.gift)} dành sẵn cho lần hẹn thứ hai`, head: L('It’s waiting for you', 'Món quà đang chờ bạn'), big: m(nums.gift), cta: L('Pick my next time', 'Chọn ngày hẹn'),
      sub: L(`${m(nums.gift)} is already on your next visit. Use it within 21 days.`, `${m(nums.gift)} đã được dành sẵn cho lần hẹn tới. Sử dụng trong 21 ngày.`),
      why: 'Khoản này dành riêng cho từng khách và có thời hạn, nên khách có lý do quay lại sớm.', worst: `Chỉ phát sinh khi khách quay lại. Khi đó tiệm ${left(P - nums.gift, P * pay)}.`,
      rules: 'Áp dụng khi khách đặt lịch hẹn thứ hai trước khi rời tiệm. Quầy ghi ưu đãi vào lịch hẹn.', say: 'Khách mới thường muốn thử thêm tiệm khác. Dành sẵn một khoản cho lần hẹn thứ hai sẽ cho họ lý do quay lại.',
      tasks: [REBOOK(`${m(nums.gift)} cho lần hẹn thứ hai`), REMIND(18)], loss: lossOf(P - nums.gift, P * pay, 'Lần hẹn thứ hai đang lỗ') });
  }
  if (g === 'HAIR') {
    const blow = S * pay; const deposit = upTo(blow, vn ? 50_000 : 500);
    add({ key: 'try', type: 1, kind: 'main', title: 'Thử màu trên một lọn tóc trước khi nhuộm', head: L('See your color on one strand first', 'Xem màu trên một lọn tóc trước'), big: '', cta: L('Book my color test', 'Đặt lịch thử màu'),
      sub: L(`Stop by two days before, free. Like it? Your roots, ${m(P)}. Don’t? You pay nothing.`, `Ghé tiệm trước hai ngày, miễn phí. Ưng ý thì nhuộm chân tóc, ${m(P)}. Chưa ưng, bạn không phải trả tiền.`),
      why: 'Khi đổi tiệm nhuộm, khách thường lo màu không như ý. Xem trước màu trên một lọn tóc giúp khách yên tâm đặt lịch.', worst: `Khoảng 20 phút công thợ, tương đương ${trial(20)}, và một ít thuốc nhuộm.`,
      rules: 'Dành cho khách mới, dịch vụ nhuộm chân tóc. Khách ghé trước 2 ngày để thử màu và thử dị ứng cùng lúc. Nếu màu chưa đều, tiệm chỉnh lại miễn phí trong 7 ngày, không hoàn tiền.',
      say: `Khách đổi tiệm nhuộm lo nhất là màu không như ý. Mình mời khách xem trước trên một lọn tóc, chi phí cho tiệm chỉ khoảng ${trial(20)}.`, tasks: [BRAIN, NEWGIFT('Thử màu một lọn tóc trước 2 ngày'), POSTS, BEST] });
    add({ key: 'mid', type: 2, kind: 'main', title: 'Tặng một lần gội sấy giữa hai lần nhuộm', head: L('A free blowout, halfway to your next color', 'Gội sấy miễn phí giữa hai lần nhuộm'), big: L('Week 3', 'Tuần 3'), cta: L('Book both visits', 'Đặt cả hai lần'),
      sub: L(`Free in week 3 when your week 6 color is booked with a ${m(deposit)} deposit.`, `Miễn phí ở tuần thứ 3 khi bạn đặt lịch nhuộm tuần thứ 6 và cọc ${m(deposit)}.`),
      why: 'Tóc khách luôn đẹp trong suốt 6 tuần, và khách có thêm một lần gắn bó với tiệm.', worst: `Tiệm trả thợ ${m(blow)} cho lần gội sấy. Nếu khách bỏ lịch nhuộm sau, khoản cọc ${m(deposit)} sẽ bù lại.`,
      rules: 'Tiền cọc được trừ vào lần nhuộm kế tiếp. Lịch gội sấy từ thứ Ba đến thứ Năm.', say: 'Khách nhuộm xong khoảng 6 tuần mới quay lại. Mình mời khách về gội sấy ở giữa, có tiền cọc nên tiệm không bị thiệt.',
      tasks: [REBOOK('Gội sấy miễn phí tuần thứ 3'), T('deposit', `Thu cọc ${m(deposit)} cho lần nhuộm kế tiếp`, '/salon/pos'), REMIND(35)] });
  }
  if (g === 'LASH') {
    const take = S - nums.gift;
    add({ key: 'try', type: 1, kind: 'main', title: 'Gắn thử vài sợi mi trước khi nối cả bộ', head: L('See a few lashes on first', 'Gắn thử vài sợi mi trước'), big: '', cta: L('Try the look', 'Đặt lịch thử'),
      sub: L(`We place a few and hand you the mirror. Like it? Full set, ${m(P)}. Don’t? You pay nothing.`, `Tiệm gắn vài sợi để bạn soi gương. Ưng ý thì nối cả bộ, ${m(P)}. Chưa ưng, bạn không phải trả tiền.`),
      why: 'Người chưa từng nối mi thường không biết mình có hợp hay không. Soi gương trước giúp họ dễ quyết định.', worst: `Khoảng 15 phút công thợ, tương đương ${trial(15)}, và vài sợi mi.`,
      rules: 'Dành cho khách mới, áp dụng một lần. Thử keo trước khi nối. Sau khi nối, nếu chưa ưng, tiệm tháo miễn phí trong 48 giờ, không hoàn tiền.', say: `Người chưa từng nối mi thường còn ngại. Mình gắn thử vài sợi để khách soi gương, chi phí cho tiệm chỉ khoảng ${trial(15)}.`,
      tasks: [BRAIN, NEWGIFT('Gắn thử vài sợi mi trước'), POSTS, BEST] });
    add({ key: 'fill', type: 2, kind: 'main', title: `Giá ưu đãi ${m(take)} cho lần dặm đầu tiên`, head: L(`Your first fill, not ${m(S)}`, `Lần dặm đầu tiên, thay vì ${m(S)}`), big: m(take), cta: L('Book my fill', 'Đặt lịch dặm'),
      sub: L('Book it before you leave. Within 21 days.', 'Đặt lịch trước khi về, sử dụng trong 21 ngày.'), why: 'Sau 2 đến 3 tuần mi bắt đầu rụng. Đây là lúc khách quyết định có tiếp tục nối mi hay không.',
      worst: `Chỉ phát sinh khi khách quay lại. Khi đó tiệm ${left(take, S * pay)}.`, rules: 'Áp dụng khi khách đặt lịch dặm trước khi rời tiệm và mi còn trên 40%.', say: 'Lần dặm đầu tiên quyết định khách có gắn bó hay không. Mình chỉ ưu đãi đúng lần đó.',
      tasks: [REBOOK(`Lần dặm đầu tiên ${m(take)}`), REMIND(14)], loss: lossOf(take, S * pay, 'Lần dặm đang lỗ') });
  }
  if (g === 'SPA') {
    const cost = P * pay * 1.5;
    add({ key: 'try', type: 1, kind: 'main', title: 'Chưa hài lòng trong 15 phút đầu, không tính phí', head: L('Not for you after 15 minutes? Don’t pay', 'Chưa hài lòng trong 15 phút đầu? Bạn không phải trả tiền'), big: '', cta: L('Book my hour', 'Đặt lịch'),
      sub: L(`${nums.main?.min || 60} minutes, ${m(P)}. Tell us in the first 15 and you’re free to go.`, `${nums.main?.min || 60} phút, ${m(P)}. Chỉ cần báo với tiệm trong 15 phút đầu.`),
      why: 'Khách mới thường ngại dành cả tiếng khi chưa biết kỹ thuật viên có hợp với mình hay không.', worst: `Khoảng ${trial(15)} tiền công và một giờ trống. Sau 15 phút, dịch vụ được tính đủ giá.`,
      rules: 'Dành cho khách mới, áp dụng một lần. Tiệm mời khách đổi kỹ thuật viên trước. Chỉ áp dụng vào giờ vắng.', say: `Khách mới thường ngại dành cả tiếng khi chưa biết có hợp hay không. Mình cho khách 15 phút để cảm nhận, chi phí cho tiệm khoảng ${trial(15)}.`,
      tasks: [BRAIN, NEWGIFT('Chưa hài lòng trong 15 phút đầu, không tính phí'), POSTS, BEST] });
    add({ key: 'long', type: 2, kind: 'main', title: 'Trả 60 phút, tận hưởng 90 phút', head: L('Pay for 60. Stay for 90', 'Trả 60 phút, tận hưởng 90 phút'), big: L('+30 min', '+30 phút'), cta: L('Hold my 90', 'Giữ chỗ cho tôi'),
      sub: L('Your second visit, within 30 days. Monday to Thursday.', 'Áp dụng cho lần hẹn thứ hai trong 30 ngày, từ thứ Hai đến thứ Năm.'), why: 'Thêm 30 phút là điều khách cảm nhận được ngay trong buổi hẹn.',
      worst: `Chỉ phát sinh khi khách quay lại. Khi đó tiệm ${left(P, cost)}.`, rules: 'Áp dụng khi khách đặt lịch trước khi rời tiệm, từ thứ Hai đến thứ Năm, vào giờ vắng.', say: 'Tặng thêm 30 phút vào giờ vắng thì tiệm chỉ trả thêm tiền công, còn khách nhớ đến mình nhiều hơn.',
      tasks: [REBOOK('Lần hẹn thứ hai: 90 phút'), REMIND(28)], loss: lossOf(P, cost, 'Lần hẹn thứ hai đang lỗ') });
  }
  if (g === 'FOOD') {
    add({ key: 'try', type: 1, kind: 'main', title: 'Mời khách nếm thử trước khi gọi món', head: L('Taste it first. Then order', 'Nếm thử trước, gọi món sau'), big: '', cta: L('Save us a table', 'Giữ bàn'),
      sub: L('A small cup of our best dish, on us. Not for you? No bill, no hard feelings.', 'Quán mời bạn một chén nhỏ món ngon nhất. Chưa hợp khẩu vị, bạn không phải trả tiền.'),
      why: 'Khách mới thường lo gọi nhầm món. Được nếm trước, họ dễ gọi món hơn.', worst: `Khoảng ${ab(P * 0.05)} cho mỗi chén nhỏ.`, rules: 'Áp dụng cho một món đặc trưng, mỗi khách một chén. Hỏi khách về dị ứng trước. Nếu món đã gọi chưa hợp, khách được đổi một lần.',
      say: `Khách mới thường lo gọi nhầm món. Mình mời một chén nhỏ, chi phí cho quán khoảng ${ab(P * 0.05)}.`, tasks: [BRAIN, POSTS, T('kitchen', 'Nhắc bếp chuẩn bị chén nhỏ, nhắc phục vụ hỏi khách về dị ứng')] });
    add({ key: 'paid', type: 2, kind: 'main', title: 'Tặng món khai vị cho lần ghé sau', head: L('Your appetizer is already paid for', 'Món khai vị đã dành sẵn cho bạn'), big: L('14 days', '14 ngày'), cta: L('Keep it for me', 'Giữ cho tôi'),
      sub: L('Come back within 14 days. It’s under your name.', 'Ghé lại trong 14 ngày. Quán đã ghi sẵn tên bạn.'), why: 'Món quà đã ghi tên khách nên gần gũi hơn một phiếu giảm giá, và có thời hạn để khách sớm quay lại.',
      worst: `Chỉ phát sinh khi khách quay lại, khoảng ${ab(S * 0.28)} tiền nguyên liệu.`, rules: 'Áp dụng khi khách gọi món chính, trong 14 ngày. Quầy ghi theo số điện thoại của khách.', say: 'Khách dùng bữa xong được tặng sẵn một món khai vị cho lần sau. Khách không quay lại thì quán không tốn chi phí.',
      tasks: [T('desk', 'Hướng dẫn quầy hỏi số điện thoại lúc tính tiền, ghi “tặng khai vị lần sau” vào hồ sơ khách', '/salon/customers'), T('points', 'Bật Điểm thưởng để khách thoải mái cho số điện thoại', '/salon/settings')] });
  }
  if (g === 'CAFE') {
    const pack = isVnd(currency) ? step(P * 2.5, 5000) : step(P * 2.5, 100); const goods = P * 7 * 0.25;
    const cup = isVnd(currency) ? step(P * 0.067, 1000) : step(P * 0.067, 5);
    add({ key: 'try', type: 1, kind: 'main', title: 'Mời khách thử vị trước khi gọi', head: L('Try any flavor free', 'Thử miễn phí vị bạn thích'), big: '', cta: L('Come taste', 'Ghé thử'),
      sub: L('Pick one, get a mini cup. Then choose your drink.', 'Chọn một vị, nhận ly nhỏ, rồi gọi thức uống của bạn.'), why: 'Khách mới thường ngại thử vị lạ. Được nếm trước, họ dễ gọi món hơn.',
      worst: `Khoảng ${m(cup)} cho mỗi ly nhỏ, tối đa ${m(cup * 30)} một ngày với 30 ly.`, rules: 'Mỗi khách một vị, tối đa 30 ly mỗi ngày, áp dụng vào giờ vắng.', say: `Mình mời khách thử ly nhỏ vào giờ vắng, chi phí tối đa khoảng ${m(cup * 30)} một ngày.`, tasks: [BRAIN, POSTS, T('cups', 'Nhắc quầy chuẩn bị ly nhỏ, tối đa 30 ly mỗi ngày')] });
    add({ key: 'week', type: 2, kind: 'main', title: 'Gói 7 ngày, mỗi ngày một ly', head: L('7 days, 7 drinks', 'Bảy ngày, bảy ly'), big: m(pack), cta: L('Start my week', 'Bắt đầu tuần của tôi'), sub: L('One a day. Starts today.', 'Mỗi ngày một ly. Bắt đầu hôm nay.'),
      why: 'Khách có lý do ghé quán mỗi ngày trong một tuần và quen dần với quán.', worst: `Khách dùng đủ 7 ly thì quán còn khoảng ${ab(Math.max(0, pack - goods))} sau nguyên liệu, chưa trừ tiền công.`, rules: 'Dành cho khách mới, áp dụng một lần. Mỗi ngày một ly cỡ thường, không cộng dồn.',
      say: 'Khách trả trước một tuần nên có lý do ghé quán mỗi ngày. Giá gói vẫn đủ bù nguyên liệu.', tasks: [T('sell', `Bán gói ${m(pack)} tại quầy, ghi số điện thoại khách`, '/salon/pos'), T('count', 'Mỗi lần khách ghé, ghi một dòng vào hồ sơ khách', '/salon/customers')] });
  }
  if (g === 'DENTAL') {
    add({ key: 'try', type: 1, kind: 'main', title: 'Báo giá bằng văn bản trước khi điều trị', head: L('The price in writing, before anything starts', 'Báo giá bằng văn bản trước khi bắt đầu'), big: '', cta: L('Book my exam', 'Đặt lịch khám'),
      sub: L(P > 0 ? `First exam, ${m(P)}. You decide after. Nothing starts until you say yes.` : 'One clear price for your first exam. You decide after. Nothing starts until you say yes.', P > 0 ? `Khám lần đầu ${m(P)}. Bạn quyết định sau khi nghe tư vấn. Phòng khám chỉ bắt đầu khi bạn đồng ý.` : 'Giá khám lần đầu rõ ràng. Bạn quyết định sau khi nghe tư vấn. Phòng khám chỉ bắt đầu khi bạn đồng ý.'),
      why: 'Nhiều người ngại đi nha sĩ vì lo chi phí và lo phải làm thêm ngoài ý muốn. Báo giá rõ ràng giúp họ yên tâm.', worst: 'Khoảng 10 phút bác sĩ tư vấn. Khám và chụp phim vẫn tính đủ giá.', rules: 'Ghi rõ giá khám bao gồm những gì. Không hứa hẹn kết quả điều trị. Bác sĩ duyệt nội dung trước khi đăng.',
      say: 'Nhiều người ngại đi nha sĩ vì lo chi phí. Phòng khám báo giá trước bằng văn bản, không cần quà tặng.', tasks: [T('doctor', 'Bác sĩ đọc và duyệt nội dung trước khi đăng'), BRAIN, T('price', 'Ghi giá khám lần đầu vào menu', '/salon/services'), POSTS] });
    add({ key: 'plan', type: 2, kind: 'main', title: 'Gói chăm sóc cả năm cho người không có bảo hiểm', head: L('No insurance? One plan for the year', 'Không có bảo hiểm? Một gói cho cả năm'), big: L('1 year', '1 năm'), cta: L('See the plan', 'Xem gói'), sub: L('Your exams, cleanings and X‑rays, in one plan.', 'Khám, cạo vôi và chụp phim trong một gói.'),
      why: 'Khách đã có sẵn gói sẽ thuận tiện hơn để đi khám đều tại phòng khám.', worst: 'Khách có thể khám nhiều hơn dự tính, nên cần ghi rõ số lần trong gói.', rules: 'Quy định về gói chăm sóc khác nhau theo từng nơi. Phòng khám cần hỏi luật sư trước khi bán.',
      say: 'Khách không có bảo hiểm thường trì hoãn việc khám. Gói chăm sóc cả năm giúp họ đi khám đều hơn.', tasks: [T('law', 'Phòng khám hỏi luật sư về gói chăm sóc cả năm'), T('terms', 'Ghi rõ gói bao gồm những gì và số lần sử dụng'), T('recall', 'Đặt lịch nhắc tái khám cho từng khách', '/salon/customers')] });
  }

  // ---- the gift card: one sale, two clients
  if (g !== 'DENTAL') {
    const food = g === 'FOOD' || g === 'CAFE'; const K = nums.cardKeep; const C = nums.cardPay;
    add({ key: 'card', type: 1, kind: 'card', pair: [m(C), m(K)], title: `Gift card: tặng bạn ${m(C)}, giữ lại ${m(K)}`, head: L(`Give ${m(C)}. Keep ${m(K)} for yourself`, `Tặng bạn ${m(C)}, giữ lại ${m(K)}`), big: '', cta: L('Buy a gift card', 'Mua thẻ quà'),
      sub: L('A gift card for someone you love.', 'Thẻ quà dành cho người bạn yêu quý.'), why: `Người nhận thẻ thường là khách mới, còn người mua có ${m(K)} để quay lại.`,
      worst: food ? `Chỉ phát sinh khi người mua quay lại dùng ${m(K)}, khoảng ${ab(K * 0.28)} tiền nguyên liệu.` : `Chỉ phát sinh khi người mua quay lại dùng ${m(K)}. Khi đó tiệm ${left(P - K, P * pay)}.`,
      rules: `Thẻ bán ra không ghi thời hạn. Khoản ${m(K)} tặng kèm có hạn 60 ngày. Tiền bán thẻ là khoản khách trả trước, ${food ? 'quán' : 'tiệm'} nên để riêng cho đến khi khách sử dụng.`,
      say: 'Một thẻ có thể mang đến hai lượt khách: người được tặng và người mua quay lại. Tiền bán thẻ nên để riêng vì khách chưa sử dụng dịch vụ.',
      tasks: [T('pay', 'Kết nối cổng thanh toán online. Nếu chưa kết nối, bán thẻ tại quầy', '/salon/payment-terminals'), T('shop', `Gift cards › Bán thẻ quà online: bật và chọn mức ${m(C)}`, '/salon/gift-cards'), T('desk', `Hướng dẫn quầy ghi ${m(K)} vào lịch hẹn kế tiếp của người mua`, '/salon/calendar'), T('posts', 'Đăng link mua thẻ trước dịp lễ hai tuần', '/salon/content')],
      loss: food ? null : lossOf(P - K, P * pay, 'Lần hẹn của người mua đang lỗ') });
  }

  // ---- extras, one a month
  const beauty = g === 'NAIL' || g === 'HAIR' || g === 'LASH' || g === 'SPA';
  if (beauty) {
    const n = g === 'SPA' ? 2 : 4; const take = n * P * 0.9; const cost = n * P * pay;
    add({ key: 'group', type: 1, kind: 'extra', title: n === 2 ? 'Đi hai người, cả hai giảm 10%' : 'Đi nhóm bốn người, cả nhóm giảm 10%', head: L(n === 2 ? 'Come together. Both save 10%' : 'Bring 3 friends. All 4 save 10%', n === 2 ? 'Đi hai người, cả hai giảm 10%' : 'Đi cùng 3 người bạn, cả nhóm giảm 10%'), big: '', cta: L('Book together', 'Đặt chung'), sub: L('Same time, one booking.', 'Cùng giờ, chỉ cần đặt lịch một lần.'),
      why: n === 2 ? 'Phù hợp với cặp đôi, mẹ và con gái. Một lịch hẹn mang đến hai khách.' : 'Phù hợp với tiệc sinh nhật, cô dâu, nhóm bạn. Một lịch hẹn mang đến bốn khách.', worst: `Với nhóm ${n === 2 ? 'hai' : 'bốn'} người, tiệm ${left(take, cost)}.`, rules: `Cả nhóm đặt chung một lịch, cọc ${dep} mỗi người.${g === 'LASH' ? ' Thử keo trước khi nối.' : ''}`,
      say: 'Một khách đặt lịch và mời thêm bạn đi cùng. Có tiền cọc nên tiệm yên tâm giữ chỗ.', tasks: [T('group', `Dịch vụ › Khuyến mãi › giảm theo nhóm: từ ${n} người, 10%`, '/salon/services'), POSTS], loss: lossOf(take, cost, 'Chương trình đi nhóm đang lỗ') });
  }
  if (g === 'NAIL') add({ key: 'pick', type: 1, kind: 'extra', title: 'Thợ tư vấn và chọn mẫu giúp khách', head: L('You pick the color. We pick the art', 'Bạn chọn màu, thợ chọn mẫu'), big: '', cta: L('Surprise me', 'Đặt lịch'), sub: L(`One price, ${m(P)}.`, `Một mức giá, ${m(P)}.`), why: 'Khách không phải mất thời gian chọn mẫu, còn thợ được làm kiểu mình thạo nhất.', worst: `Không giảm giá. Mỗi bộ tiệm ${left(P, P * pay)}.`,
    rules: 'Thợ cho khách xem mẫu phác trước. Khách có thể đổi trước khi vẽ.', say: 'Nhiều khách không biết nên chọn mẫu nào. Tiệm chọn giúp với một mức giá rõ ràng.', tasks: [T('service', 'Dịch vụ › thêm một dịch vụ mới với một mức giá', '/salon/services'), POSTS] });
  if (g === 'FOOD' || g === 'CAFE') add({ key: 'pick', type: 1, kind: 'extra', title: g === 'FOOD' ? 'Đầu bếp chọn món giúp khách, một mức giá' : 'Quán chọn thức uống giúp khách, một mức giá', head: g === 'FOOD' ? L('Let the chef pick', 'Để đầu bếp chọn') : L('Let us pick your drink', 'Để quán chọn thức uống cho bạn'), big: '', cta: L('Surprise me', 'Thử xem'), sub: L('Tell us what you don’t eat. One price.', 'Cho quán biết món bạn không dùng được. Một mức giá.'), why: 'Khách mới không phải phân vân trước menu dài, còn quán được giới thiệu món ngon nhất.', worst: 'Không giảm giá. Quán chỉ cần tính giá vốn trước.',
    rules: 'Hỏi khách về dị ứng trước. Món thay đổi theo nguyên liệu trong ngày.', say: 'Khách mới thường không biết nên gọi món gì. Quán chọn giúp món đặc trưng với một mức giá rõ ràng.', tasks: [T('service', 'Thêm “Chef’s pick” vào menu với một mức giá', '/salon/menu'), POSTS] });
  if (beauty) add({ key: 'prepay', type: 2, kind: 'extra', title: vn ? 'Trả trước 1.000.000đ, được dùng 1.100.000đ' : 'Trả trước $200, được dùng $220', head: L('Pay $200. Spend $220', 'Trả 1.000.000đ, được dùng 1.100.000đ'), big: '', cta: L('Start my balance', 'Mua thẻ'), sub: L('No expiration.', 'Không giới hạn thời gian sử dụng.'), why: 'Dành cho khách quen. Khách được thêm giá trị sử dụng và xem số dư ngay trên điện thoại.', worst: `Tiệm nhận trước ${vn ? '1.000.000đ' : '$200'} và tặng thêm ${vn ? '100.000đ' : '$20'} giá trị dịch vụ.`,
    rules: 'Dành cho khách đã đến ít nhất hai lần. Số dư chưa dùng là khoản khách trả trước, tiệm nên để riêng.', say: 'Khách quen trả trước sẽ có lý do quay lại tiệm mình. Đổi lại, tiệm tặng thêm một phần giá trị dịch vụ.', tasks: [T('issue', vn ? 'Gift cards › phát thẻ 1.000.000đ, sau đó nạp thêm 100.000đ' : 'Gift cards › phát thẻ $200, sau đó nạp thêm $20', '/salon/gift-cards'), T('desk', 'Hướng dẫn quầy giới thiệu với khách quen lúc tính tiền')] });
  if (g !== 'DENTAL') add({ key: 'bday', type: 2, kind: 'extra', title: 'Tháng sinh nhật, mời khách đi cùng bạn', head: L('It’s your month. Bring a friend', 'Tháng sinh nhật của bạn, mời thêm một người bạn'), big: '', cta: L('Book for two', 'Đặt cho hai người'), sub: L('A little something, for both of you.', 'Một phần quà nhỏ cho cả hai.'), why: `Khách thấy mình được quan tâm, và có dịp giới thiệu ${beauty ? 'tiệm' : 'quán'} với một người bạn.`, worst: beauty ? 'Khoảng 20 phút công thợ cho hai phần quà nhỏ.' : 'Hai phần tráng miệng nhỏ.',
    rules: `Hệ thống chỉ gửi lời chúc khi có ngày sinh và khách đồng ý nhận tin. Phần quà do ${beauty ? 'tiệm' : 'quán'} chọn.`, say: 'Ai cũng vui khi được nhớ ngày sinh nhật. Khách đi cùng bạn thì mình có thêm khách mới.', tasks: [T('bday', 'Marketing › Ưu đãi › Sinh nhật: bật và chỉnh nội dung đúng ngành, đúng ngôn ngữ', '/salon/marketing')] });
  if (g === 'DENTAL') add({ key: 'family', type: 1, kind: 'extra', title: 'Cả gia đình khám trong cùng một ngày', head: L('One trip for the whole family', 'Cả gia đình khám trong một buổi'), big: '', cta: L('Book for my family', 'Đặt lịch cho gia đình'), sub: L('Back-to-back times, one visit.', 'Lịch khám liền nhau, chỉ cần đi một lần.'), why: 'Phụ huynh không phải nghỉ làm nhiều buổi. Một lần đặt lịch cho nhiều thành viên.', worst: 'Không giảm giá, phòng khám chỉ cần xếp lịch liền nhau.', rules: 'Mỗi thành viên có hồ sơ riêng. Trẻ em đi cùng người lớn.', say: 'Cả gia đình khám trong một buổi sẽ tiện hơn cho phụ huynh. Phòng khám chỉ cần xếp lịch, không cần giảm giá.', tasks: [T('slots', 'Dành các khung giờ liền nhau vào buổi chiều và thứ Bảy', '/salon/calendar'), POSTS] });

  /** The first 7 days. Nothing here sells under its cost; an ad is spent only up to what the owner agreed. */
  function rushPlays() {
    const food = g === 'FOOD' || g === 'CAFE'; const dental = g === 'DENTAL'; const W = dental ? 'phòng khám' : food ? 'quán' : 'tiệm';
    const goods = g === 'FOOD' ? 0.3 : 0.25; const late = m(vn ? 50_000 : 1000); const week = nums.ads * 7;
    /** What one visit leaves; at a hair salon the walk-in is a blowout, not a color. */
    const one = dental ? P : food ? P * (1 - goods) : (g === 'HAIR' ? S : P) * (1 - pay);
    const ads = nums.ads > 0 ? `Quảng cáo tối đa ${m(nums.ads)} một ngày, 7 ngày là ${m(week)}.${one > 0 ? ` Khoảng ${Math.ceil(week / one)} khách là đủ bù khoản này${dental ? ', chưa trừ chi phí khám' : food ? ', chưa trừ tiền công' : ', chưa trừ vật tư'}.` : ''}` : 'Chưa tính quảng cáo trả tiền. Nếu cần, Lumio trình riêng để anh/chị duyệt.';
    const eat = (take: number, dishes: number) => `thu ${m(take)}, nguyên liệu khoảng ${ab(dishes * P * goods)}, còn khoảng ${ab(Math.max(0, take - dishes * P * goods))}, chưa trừ tiền công`;
    const put = (key: 'now' | 'duo' | 'fix', p: Pick<Play, 'title' | 'head' | 'sub' | 'cta' | 'why' | 'worst' | 'rules' | 'say' | 'tasks'> & { loss?: string | null }) =>
      add({ key, type: 1, kind: 'rush', big: '', when: key === 'now' ? 'Ngay hôm nay' : key === 'duo' ? 'Trong 3 ngày' : 'Trong 7 ngày', ...p });
    const NOW = (sign: string): PlayTask[] => [
      T('hours', `Xem lịch, ghi các giờ ${dental ? 'còn nhận ca gấp' : 'còn trống'} trong 7 ngày tới`, '/salon/calendar'),
      T('daily', 'Mỗi sáng đăng giờ còn trống lên các kênh đang kết nối', '/salon/content'),
      ...(nums.ads > 0 ? [T('ads', `Lên quảng cáo quanh khu vực, tối đa ${m(nums.ads)} một ngày, chỉ chạy giờ vắng`, '/salon/office/ads')] : []),
      T('brain', 'Ghi các chương trình 7 ngày vào Lời dặn AI để hệ thống trả lời khách đúng', '/salon/ai'),
      T('answer', 'Phân công một người trả lời điện thoại và tin nhắn trong 5 phút', '/salon/inbox'), T('sign', `Gửi ${W} mẫu bảng đặt trước cửa: “${sign}”`)];
    const DUO = (t: string): PlayTask[] => [T('invite', 'Gửi email mời khách đã đồng ý nhận tin, mỗi người một lần', '/salon/email'), T('desk', 'Hướng dẫn quầy hỏi từng khách trong tuần: “Tuần này anh/chị muốn rủ ai đi cùng không ạ?”'), T('note', `Ghi “${t}” vào lịch hẹn của người đi cùng`, '/salon/calendar')];
    const NEAR = (who: string, t: string): PlayTask[] => [T('near', `Lập danh sách 10 nơi gần nhất: ${who}`), T('visit', `Gửi ${W} tờ giới thiệu có mã QR để ghé từng nơi`, '/salon/client-app'), T('daily', `Đăng “${t}” lên các kênh đang kết nối`, '/salon/content')];

    if (g === 'NAIL') {
      const fixPay = P * pay * Math.min(1, 10 / min); const fix = upTo(fixPay, vn ? 10_000 : 500);
      put('now', { title: 'Còn ghế hôm nay, khách vào là được làm', head: L('Walk in now. Seated in 10 minutes', 'Ghé là có chỗ, chờ tối đa 10 phút'), sub: L(`Longer than 10? Take ${late} off.`, `Chờ quá 10 phút, tiệm giảm ${late}.`), cta: L('See today’s times', 'Xem giờ hôm nay'),
        why: 'Dành cho người đang tìm tiệm gần đây và muốn làm ngay hôm nay. Họ cần biết chắc là còn chỗ và không phải chờ lâu.', worst: `Không giảm giá, trừ khi khách chờ quá 10 phút. ${ads}`,
        rules: 'Chỉ đăng khi lịch thật sự còn trống. Giờ trống được cập nhật mỗi sáng, kín chỗ thì tắt quảng cáo.', say: 'Có người đang tìm tiệm gần đây ngay lúc này. Mình báo rõ còn ghế và chờ tối đa 10 phút, để họ chọn tiệm mình.', tasks: NOW(L('Walk in now. Seated in 10 minutes', 'Ghé là có chỗ, chờ tối đa 10 phút')) });
      put('duo', { title: 'Khách rủ bạn đi cùng, bạn được làm tay miễn phí', head: L('Bring a friend. Their manicure is free', 'Rủ bạn đi cùng, bạn được làm tay miễn phí'), sub: L(`With your set, ${m(P)}. Same time, this week.`, `Khi bạn làm bộ móng ${m(P)}. Cùng giờ, trong tuần này.`), cta: L('Book for two', 'Đặt cho hai người'),
        why: 'Dành cho khách quen và khách có hẹn trong tuần. Phần quà dành cho người bạn nên khách dễ mở lời rủ.', worst: `Hai người cùng đến, tiệm ${left(P, P * pay + S * pay)}.`, loss: lossOf(P, P * pay + S * pay, 'Chương trình rủ bạn đang lỗ', 'Vui lòng chọn dịch vụ tặng có giá thấp hơn.'),
        rules: 'Người đi cùng chưa từng đến tiệm. Hai người đặt cùng giờ, vào giờ vắng. Mỗi khách mời một người.', say: 'Một khách quen rủ thêm một người bạn là có hai ghế được lấp. Thợ vẫn nhận đủ công cho cả hai người.', tasks: DUO('Bạn đi cùng, làm tay miễn phí') });
      put('fix', { title: `Gãy móng, sửa ngay trong ngày ${m(fix)}`, head: L(`Broke a nail? Fixed today, ${m(fix)}`, `Gãy móng? Sửa ngay hôm nay, ${m(fix)}`), sub: L('No appointment needed.', 'Không cần đặt lịch trước.'), cta: L('Come in today', 'Ghé hôm nay'),
        why: 'Gãy móng thì ai cũng muốn sửa ngay. Khách ghé một lần, có dịp thấy tay nghề trước khi đặt làm cả bộ.', worst: `Mỗi lần sửa khoảng 10 phút, tiệm ${left(fix, fixPay)}.`,
        rules: 'Giá cho một ngón. Móng bị thương hoặc nhiễm trùng thì tiệm không nhận và khuyên khách gặp bác sĩ.', say: 'Người gãy móng cần nơi sửa ngay. Mình nhận sửa trong ngày, rồi mời họ đặt lịch làm cả bộ.', tasks: NEAR('văn phòng, cửa hàng, phòng tập, nhà hàng', 'Gãy móng, sửa trong ngày') });
    }
    if (g === 'HAIR') {
      put('now', { title: 'Còn ghế hôm nay, khách vào là được phục vụ', head: L('Walk in now. In the chair in 15 minutes', 'Ghé là có chỗ, chờ tối đa 15 phút'), sub: L(`Cuts and blowouts. Longer than 15? Take ${late} off.`, `Cắt, gội sấy. Chờ quá 15 phút, tiệm giảm ${late}.`), cta: L('See today’s times', 'Xem giờ hôm nay'),
        why: 'Dành cho người đang tìm tiệm gần đây và muốn làm tóc ngay hôm nay. Họ cần biết chắc là còn chỗ và không phải chờ lâu.', worst: `Không giảm giá, trừ khi khách chờ quá 15 phút. ${ads}`,
        rules: 'Áp dụng cho cắt và gội sấy. Chỉ đăng khi lịch thật sự còn trống, kín chỗ thì tắt quảng cáo.', say: 'Có người đang tìm tiệm tóc gần đây ngay lúc này. Mình báo rõ còn ghế và chờ tối đa 15 phút, để họ chọn tiệm mình.', tasks: NOW(L('Walk in now. In the chair in 15 minutes', 'Ghé là có chỗ, chờ tối đa 15 phút')) });
      put('duo', { title: 'Khách nhuộm rủ bạn, bạn được gội sấy miễn phí', head: L('Bring a friend. Their blowout is free', 'Rủ bạn đi cùng, bạn được gội sấy miễn phí'), sub: L(`With your color, ${m(P)}. Same time, this week.`, `Khi bạn nhuộm chân tóc ${m(P)}. Cùng giờ, trong tuần này.`), cta: L('Book for two', 'Đặt cho hai người'),
        why: 'Dành cho khách quen và khách có hẹn trong tuần. Phần quà dành cho người bạn nên khách dễ mở lời rủ.', worst: `Hai người cùng đến, tiệm ${left(P, P * pay + S * pay)}.`, loss: lossOf(P, P * pay + S * pay, 'Chương trình rủ bạn đang lỗ', 'Vui lòng chọn dịch vụ tặng có giá thấp hơn.'),
        rules: 'Người đi cùng chưa từng đến tiệm. Hai người đặt cùng giờ, vào giờ vắng. Mỗi khách mời một người.', say: 'Khách ngồi chờ thuốc nhuộm có bạn đi cùng sẽ vui hơn. Tiệm có thêm một khách mới, thợ vẫn nhận đủ công.', tasks: DUO('Bạn đi cùng, gội sấy miễn phí') });
      put('fix', { title: `Tối nay có hẹn, gội sấy trong ngày ${m(S)}`, head: L(`Plans tonight? Blowout today, ${m(S)}`, `Tối nay có hẹn? Gội sấy hôm nay, ${m(S)}`), sub: L('Same-day times are open.', 'Còn giờ trong ngày.'), cta: L('Save my time', 'Giữ giờ cho tôi'),
        why: 'Người có tiệc, buổi hẹn hoặc chụp hình trong ngày cần làm tóc ngay. Dịch vụ nhanh nên họ dễ thử tiệm mới.', worst: `Không giảm giá. Mỗi suất tiệm ${left(S, S * pay)}.`,
        rules: 'Giữ hai suất mỗi ngày từ 2 giờ chiều. Hết suất thì gỡ bài.', say: 'Người có hẹn tối nay cần làm tóc ngay hôm nay. Mình giữ sẵn hai suất buổi chiều cho họ, không cần giảm giá.', tasks: NEAR('văn phòng, khách sạn, tiệm váy, studio chụp hình', 'Gội sấy trong ngày') });
    }
    if (g === 'LASH') {
      const take = 2 * P - 2 * nums.gift;
      put('now', { title: 'Còn chỗ hôm nay, nhận khách trong ngày', head: L('Lashes today. A chair is open', 'Còn chỗ làm mi ngay hôm nay'), sub: L(`Full set, ${m(P)}. Text us for today’s times.`, `Bộ mi ${m(P)}. Nhắn tiệm để chọn giờ.`), cta: L('See today’s times', 'Xem giờ hôm nay'),
        why: 'Dành cho người sắp đi tiệc, đi chơi và muốn làm mi ngay hôm nay. Họ cần biết chắc là còn chỗ.', worst: `Không giảm giá. ${ads}`,
        rules: 'Hỏi tiền sử dị ứng và thử keo trước. Khách từng dị ứng keo thì hẹn thử trước 24 giờ. Kín chỗ thì tắt quảng cáo.', say: 'Có người đang tìm nơi làm mi ngay hôm nay. Mình báo rõ giờ còn trống để họ chọn tiệm mình.', tasks: NOW(L('Lashes today. A chair is open', 'Còn chỗ làm mi ngay hôm nay')) });
      put('duo', { title: `Đi cùng bạn, mỗi người giảm ${m(nums.gift)}`, head: L(`Come with a friend. ${m(nums.gift)} off each`, `Đi cùng bạn, mỗi người giảm ${m(nums.gift)}`), sub: L('Full sets, back to back. This week.', 'Áp dụng cho bộ mi mới, giờ liền nhau, trong tuần này.'), cta: L('Book for two', 'Đặt cho hai người'),
        why: 'Dành cho khách quen và khách có hẹn trong tuần. Cả hai cùng được ưu đãi nên khách dễ mở lời rủ.', worst: `Hai người cùng đến, tiệm ${left(take, 2 * P * pay)}.`, loss: lossOf(take, 2 * P * pay, 'Chương trình rủ bạn đang lỗ'),
        rules: 'Một trong hai người chưa từng đến tiệm. Áp dụng vào giờ vắng. Thử keo trước cho cả hai.', say: 'Một khách quen rủ thêm một người bạn là có hai chỗ được lấp trong tuần này.', tasks: DUO(`Đi cùng bạn, giảm ${m(nums.gift)} mỗi người`) });
      put('fix', { title: `Nhận dặm mi khách làm ở nơi khác, ${m(S)}`, head: L('Lashes from another studio? We fill them', 'Mi làm ở nơi khác? Tiệm nhận dặm'), sub: L(`Fill, ${m(S)}. We check them first, free.`, `Dặm mi ${m(S)}. Kiểm tra mi trước, miễn phí.`), cta: L('Check my lashes', 'Đặt lịch kiểm tra'),
        why: 'Có tiệm không nhận dặm mi do nơi khác nối. Khách đang cần dặm sẽ tìm nơi nhận họ ngay.', worst: `Không giảm giá, chỉ thêm 5 phút kiểm tra mi. Mỗi lần tiệm ${left(S, S * pay)}.`,
        rules: 'Mi còn dưới 40% hoặc bị dính thì tư vấn tháo và báo giá bộ mới trước khi làm.', say: 'Khách mới chuyển nhà hoặc đổi tiệm thường bị từ chối dặm. Mình nhận họ, kiểm tra kỹ trước, rồi giữ họ lại.', tasks: NEAR('tiệm tóc, phòng tập, văn phòng, studio chụp hình', 'Nhận dặm mi làm ở nơi khác') });
    }
    if (g === 'SPA') {
      const half = step(P * 0.55, vn ? 10_000 : 500); const halfPay = P * pay * Math.min(1, 30 / min);
      put('now', { title: 'Còn phòng hôm nay, khách vào là được phục vụ', head: L('Walk in now. On the table in 15 minutes', 'Ghé là có phòng, chờ tối đa 15 phút'), sub: L(`Longer than 15? Take ${late} off.`, `Chờ quá 15 phút, tiệm giảm ${late}.`), cta: L('See today’s times', 'Xem giờ hôm nay'),
        why: 'Dành cho người đang mệt và tìm nơi thư giãn gần đây ngay hôm nay. Họ cần biết chắc là còn phòng.', worst: `Không giảm giá, trừ khi khách chờ quá 15 phút. ${ads}`,
        rules: 'Chỉ đăng khi thật sự còn phòng và kỹ thuật viên. Kín chỗ thì tắt quảng cáo.', say: 'Có người đang tìm nơi thư giãn gần đây ngay lúc này. Mình báo rõ còn phòng để họ chọn tiệm mình.', tasks: NOW(L('Walk in now. On the table in 15 minutes', 'Ghé là có phòng, chờ tối đa 15 phút')) });
      put('duo', { title: 'Khách rủ bạn đi cùng, bạn được 30 phút miễn phí', head: L('Bring a friend. Their first 30 minutes are free', 'Rủ bạn đi cùng, bạn được 30 phút miễn phí'), sub: L(`With your ${min} minutes, ${m(P)}. Same time, this week.`, `Khi bạn đặt ${min} phút, ${m(P)}. Cùng giờ, trong tuần này.`), cta: L('Book for two', 'Đặt cho hai người'),
        why: 'Dành cho khách quen và khách có hẹn trong tuần. Phần quà dành cho người bạn nên khách dễ mở lời rủ.', worst: `Hai người cùng đến, tiệm ${left(P, P * pay + halfPay)}.`, loss: lossOf(P, P * pay + halfPay, 'Chương trình rủ bạn đang lỗ', 'Vui lòng kiểm tra lại giá và phần chia.'),
        rules: 'Người đi cùng chưa từng đến tiệm. Áp dụng vào giờ vắng. Bạn muốn làm lâu hơn thì trả thêm phần chênh lệch.', say: 'Một khách quen rủ thêm một người bạn là có hai phòng được lấp. Người bạn thấy hợp thì đặt tiếp.', tasks: DUO('Bạn đi cùng, 30 phút miễn phí') });
      put('fix', { title: `Vai cổ mỏi, 30 phút trong ngày ${m(half)}`, head: L(`Long day at the desk? 30 minutes, ${m(half)}`, `Ngồi làm việc cả ngày? 30 phút, ${m(half)}`), sub: L('Neck and shoulders. Today, on your break.', 'Vai và cổ. Ghé ngay giờ nghỉ trưa.'), cta: L('Book my break', 'Đặt giờ nghỉ trưa'),
        why: 'Nhân viên văn phòng quanh đây có thể ghé giờ nghỉ trưa, đúng lúc nhiều phòng còn trống.', worst: `Không giảm giá. Mỗi suất tiệm ${left(half, halfPay)}.`, loss: lossOf(half, halfPay, 'Suất 30 phút đang lỗ', 'Vui lòng kiểm tra lại giá và phần chia.'),
        rules: 'Đây là dịch vụ thư giãn, không quảng cáo là chữa bệnh. Khách mang thai, mới mổ hoặc đang điều trị cần hỏi bác sĩ trước.', say: 'Quanh tiệm có nhiều người ngồi văn phòng cả ngày. Suất 30 phút vừa giờ nghỉ trưa nên họ dễ thử.', tasks: NEAR('văn phòng, ngân hàng, phòng tập, khách sạn', '30 phút vai cổ trong ngày') });
    }
    if (g === 'FOOD') {
      put('now', { title: 'Còn bàn hôm nay, món ra trong 15 phút', head: L('Lunch in 15 minutes', 'Cơm trưa trong 15 phút'), sub: L('Longer than 15? Your drink is on us.', 'Lâu hơn 15 phút, quán mời bạn phần nước.'), cta: L('Save my table', 'Giữ bàn'),
        why: 'Dành cho người đi làm gần đây, chỉ có ít thời gian nghỉ trưa. Họ cần biết chắc còn bàn và món ra nhanh.', worst: `Không giảm giá. Món ra trễ mới tặng một phần nước. ${ads}`,
        rules: 'Áp dụng cho ba món bếp làm nhanh nhất. Bếp đông thì tạm ngưng nhận.', say: 'Người đi làm ngại nhất là chờ lâu giờ trưa. Mình hẹn rõ 15 phút cho ba món làm nhanh nhất.', tasks: [...NOW(L('Lunch in 15 minutes', 'Cơm trưa trong 15 phút')), T('kitchen', 'Bếp chọn ba món làm kịp trong 15 phút')] });
      put('duo', { title: 'Đi hai người, món chính thứ hai giảm một nửa', head: L('Bring a friend. Second main half price', 'Rủ bạn đi cùng, món chính thứ hai giảm một nửa'), sub: L('This week, 2 to 5 PM.', 'Trong tuần này, từ 2 đến 5 giờ chiều.'), cta: L('Save us a table', 'Giữ bàn cho hai người'),
        why: 'Dành cho khách quen và nhóm bạn. Khách rủ thêm người vào đúng giờ quán vắng.', worst: `Mỗi bàn hai người, quán ${eat(P * 1.5, 2)}.`,
        rules: 'Món có giá thấp hơn được giảm. Chỉ áp dụng khi dùng tại quán, từ 2 đến 5 giờ chiều.', say: 'Giờ vắng bàn trống cũng là chi phí. Một khách rủ thêm bạn thì quán vẫn có lời trên nguyên liệu.', tasks: DUO('Đi hai người, món thứ hai giảm một nửa').filter((x) => x.key !== 'note') });
      put('fix', { title: 'Cơm trưa văn phòng, 10 phần tính tiền 9', head: L('Feeding the office? 10 meals, pay for 9', 'Cơm trưa văn phòng, 10 phần tính tiền 9'), sub: L(`${m(P * 9)} for 10. Order by 10 AM.`, `10 phần ${m(P * 9)}. Đặt trước 10 giờ sáng.`), cta: L('Order for my team', 'Đặt cho nhóm'),
        why: 'Một đơn văn phòng bằng mười khách lẻ, và mười người cùng lúc biết đến quán.', worst: `Mỗi đơn quán ${eat(P * 9, 10)}.`,
        rules: 'Đặt trước 10 giờ sáng và thanh toán trước. Hỏi về dị ứng, ghi nhãn từng phần.', say: 'Thay vì chờ từng khách ghé, mình mang thực đơn đến văn phòng gần đây. Một đơn là mười phần.', tasks: [...NEAR('văn phòng, công trường, trường học, phòng khám', 'Cơm trưa văn phòng 10 phần'), T('combo', 'Thêm phần 10 người vào menu', '/salon/menu')] });
    }
    if (g === 'CAFE') {
      const top = L('Longer than 5? A free topping is yours.', 'Lâu hơn 5 phút, quán tặng bạn một phần topping.');
      put('now', { title: 'Thức uống có trong 5 phút', head: L('Your drink in 5 minutes', 'Có thức uống trong 5 phút'), sub: top, cta: L('Order ahead', 'Đặt trước'),
        why: 'Dành cho người đang trên đường đi làm, đi học và cần mua nhanh. Họ ngại nhất là đứng chờ.', worst: `Không giảm giá. Làm trễ mới tặng một phần topping. ${ads}`,
        rules: 'Áp dụng cho đơn tối đa hai ly. Quầy đông thì tạm ngưng nhận.', say: 'Buổi sáng ai cũng vội. Mình hẹn rõ 5 phút để người đi ngang dám ghé vào.', tasks: NOW(L('Your drink in 5 minutes', 'Có thức uống trong 5 phút')) });
      put('duo', { title: 'Đi hai người, ly thứ hai giảm một nửa', head: L('Bring a friend. Second drink half price', 'Rủ bạn đi cùng, ly thứ hai giảm một nửa'), sub: L('This week, 2 to 5 PM.', 'Trong tuần này, từ 2 đến 5 giờ chiều.'), cta: L('Come together', 'Đi cùng nhau'),
        why: 'Dành cho khách quen và nhóm bạn. Khách rủ thêm người vào đúng giờ quán vắng.', worst: `Mỗi hai ly, quán ${eat(P * 1.5, 2)}.`,
        rules: 'Ly có giá thấp hơn được giảm. Áp dụng từ 2 đến 5 giờ chiều.', say: 'Giờ vắng quầy vẫn có người đứng. Một khách rủ thêm bạn thì quán vẫn có lời trên nguyên liệu.', tasks: DUO('Đi hai người, ly thứ hai giảm một nửa').filter((x) => x.key !== 'note') });
      put('fix', { title: '10 ly cho văn phòng, tính tiền 9', head: L('Meeting today? 10 drinks, pay for 9', 'Họp hôm nay? 10 ly tính tiền 9'), sub: L(`${m(P * 9)} for 10. Ready when you arrive.`, `10 ly ${m(P * 9)}. Đến là có sẵn.`), cta: L('Order for my team', 'Đặt cho nhóm'),
        why: 'Một đơn văn phòng bằng mười khách lẻ, và mười người cùng lúc biết đến quán.', worst: `Mỗi đơn quán ${eat(P * 9, 10)}.`,
        rules: 'Đặt trước một giờ và thanh toán trước. Ghi tên từng ly.', say: 'Thay vì chờ từng khách ghé, mình mang menu đến văn phòng gần đây. Một đơn là mười ly.', tasks: [...NEAR('văn phòng, trường học, phòng tập, cửa hàng', '10 ly cho văn phòng'), T('combo', 'Thêm phần 10 ly vào menu', '/salon/menu')] });
    }
    if (g === 'DENTAL') {
      put('now', { title: 'Đau răng, khám ngay trong ngày', head: L('Toothache? Seen today', 'Đau răng? Khám trong hôm nay'), sub: L('We keep two times open every day. Call now.', 'Phòng khám giữ hai khung giờ mỗi ngày. Gọi ngay.'), cta: L('Call us', 'Gọi phòng khám'),
        why: 'Người đang đau răng sẽ đến nơi nhận họ sớm nhất. Họ cần biết chắc hôm nay có giờ khám.', worst: `Hai khung giờ mỗi ngày dành cho ca gấp. ${ads}`,
        rules: 'Bác sĩ khám trước khi quyết định điều trị. Khách bị sưng mặt, sốt hoặc khó thở thì hướng dẫn đến phòng cấp cứu.', say: 'Người đau răng gọi từng nơi và chọn nơi nhận họ hôm nay. Mình giữ sẵn hai khung giờ, không cần giảm giá.', tasks: NOW(L('Toothache? Seen today', 'Đau răng? Khám trong hôm nay')) });
      put('duo', { title: 'Khách có hẹn tuần này, mời người thân khám cùng buổi', head: L('Coming in this week? Bring your family along', 'Tuần này bạn đến khám? Mời người thân đi cùng'), sub: L('Back-to-back times, one visit.', 'Lịch khám liền nhau, chỉ cần đi một lần.'), cta: L('Add a family member', 'Thêm người thân'),
        why: 'Dành cho khách đã có hẹn trong tuần. Đi cùng một buổi thì cả nhà không phải nghỉ làm nhiều lần.', worst: 'Không giảm giá, không tặng quà. Phòng khám chỉ cần xếp lịch liền nhau.',
        rules: 'Mỗi người có hồ sơ riêng. Không nhắc tình trạng của người này với người kia.', say: 'Khách đã có hẹn thì dễ mời thêm người nhà nhất. Quầy chỉ cần hỏi một câu khi xác nhận lịch.', tasks: DUO('Khám cùng buổi với người thân') });
      put('fix', { title: 'Chưa yên tâm về kế hoạch điều trị, mời đến hỏi thêm', head: L('Not sure about a treatment plan? Ask us', 'Chưa yên tâm về kế hoạch điều trị? Hỏi thêm ý kiến'), sub: L('Bring your X‑rays. We explain your options.', 'Mang theo phim chụp. Bác sĩ giải thích từng lựa chọn.'), cta: L('Book a second look', 'Đặt lịch hỏi ý kiến'),
        why: 'Người vừa nhận kế hoạch điều trị tốn kém đang cần một ý kiến khác trước khi quyết định.', worst: 'Khoảng 20 phút bác sĩ tư vấn, vẫn tính phí khám như bình thường.',
        rules: 'Không nhận xét về nơi khác. Bác sĩ duyệt nội dung trước khi đăng.', say: 'Có người đang cầm kế hoạch điều trị mà chưa dám quyết định. Mình mời họ đến nghe bác sĩ giải thích.', tasks: [T('doctor', 'Bác sĩ đọc và duyệt nội dung trước khi đăng'), ...NEAR('văn phòng, trường học, nhà thuốc, phòng tập', 'Hỏi thêm ý kiến về kế hoạch điều trị')] });
    }
  }

  return worded(out);
}

/** Offers the approved mockup shows that the software cannot run yet: the team sees them, the client never does. */
export function lockedPlays(trade: string): { title: string; needs: string }[] {
  const g = playGroup(trade);
  if (!g || NO_PRICE.includes(g)) return [];
  const rows = [{ title: 'Thẻ quà nhỏ để khách tặng bạn', needs: 'Cần thêm nút phát thẻ tặng không tính vào doanh thu' }];
  if (g !== 'FOOD' && g !== 'CAFE') rows.push({ title: 'Thành viên tháng', needs: 'Cần thêm phần thu phí tự động hằng tháng' });
  return rows;
}

// ------------------------------------------------------------------ what the machine runs

export interface AutoRow { key: string; type: 1 | 2; /** in a few words, for the summary line */ short: string; when: string; does: string; href: string; /** null = cannot be read here */ on: boolean | null }
export function autoRows(trade: string, on: Record<string, boolean | null>): AutoRow[] {
  const g = playGroup(trade); if (!g) return [];
  const food = g === 'FOOD' || g === 'CAFE'; const dental = NO_PRICE.includes(g); // no gift, no points, no reward
  const days: Record<PlayGroup, number> = { NAIL: 18, HAIR: 35, LASH: 14, SPA: 28, FOOD: 0, CAFE: 0, DENTAL: 0, SERVICE: 0, REALTY: 0 };
  const rows: (Omit<AutoRow, 'on'> | null)[] = [
    { key: 'posts', type: 1, short: 'đăng bài và video', when: 'Mỗi tuần', does: 'Soạn bài và dựng video. Lumio duyệt trước khi đăng', href: '/salon/content' },
    { key: 'bot', type: 1, short: 'trả lời tin nhắn', when: 'Khách nhắn tin', does: food ? 'Trả lời về giá, giờ mở cửa và đường đi' : 'Trả lời về giá, giờ mở cửa và gửi link đặt lịch', href: '/salon/messenger' },
    { key: 'voice', type: 1, short: 'trả lời điện thoại ngoài giờ', when: 'Khách gọi điện', does: `Trả lời điện thoại khi ${food ? 'quán' : g === 'DENTAL' ? 'phòng khám' : dental ? 'văn phòng' : 'tiệm'} bận hoặc đã đóng cửa`, href: '/salon/voice' },
    food ? null : { key: 'asked', type: 1, short: 'nhắc người hỏi mà chưa đặt', when: 'Khách hỏi nhưng chưa đặt', does: 'Nhắc một lần sau hai ngày', href: '/salon/marketing' },
    food ? null : { key: 'reminder', type: 1, short: 'nhắc trước giờ hẹn', when: 'Trước giờ hẹn', does: 'Nhắc khách trước 1 ngày và trước 3 giờ', href: '/salon/notifications' },
    dental ? null : { key: 'giftshop', type: 1, short: 'bán gift card online', when: 'Khách mua gift card', does: 'Bán gift card online suốt ngày đêm', href: '/salon/gift-cards' },
    dental ? null : { key: 'points', type: 2, short: 'tích điểm', when: 'Khách thanh toán', does: 'Cộng điểm thưởng cho lần sau', href: '/salon/settings' },
    { key: 'feedback', type: 2, short: food ? 'hỏi cảm nhận sau bữa ăn' : 'hỏi cảm nhận sau khi dùng dịch vụ', when: food ? 'Sau bữa ăn' : 'Sau khi hoàn tất dịch vụ', does: 'Hỏi cảm nhận của khách. Khách chưa hài lòng thì báo ngay cho chủ', href: '/salon/feedback' },
    days[g] ? { key: 'rebook', type: 2, short: 'nhắc đến kỳ làm lại', when: 'Đến kỳ làm lại', does: `Nhắc khách chưa có lịch hẹn ở ngày thứ ${days[g]}`, href: '/salon/settings' } : null,
    dental || g === 'CAFE' ? null : { key: 'winBack', type: 2, short: 'mời khách vắng 45 ngày', when: 'Khách vắng 45 ngày', does: food ? 'Gửi lời mời đến khách từng đặt bàn' : 'Gửi lời mời quay lại', href: '/salon/marketing' },
    g === 'CAFE' ? null : { key: 'reactivation', type: 2, short: g === 'DENTAL' ? 'mời tái khám' : dental ? 'hỏi thăm khách cũ' : 'mời lại khách vắng 120 ngày', when: g === 'DENTAL' ? 'Đã lâu chưa khám' : dental ? 'Đã lâu chưa gặp' : 'Khách vắng 120 ngày', does: g === 'DENTAL' ? 'Mời tái khám, không kèm quà tặng' : dental ? 'Gửi một lời hỏi thăm, không kèm quà tặng' : 'Gửi thêm một lời mời', href: '/salon/marketing' },
    dental ? null : { key: 'birthday', type: 2, short: 'chúc sinh nhật', when: 'Sinh nhật khách', does: 'Gửi lời chúc kèm phần quà nhỏ', href: '/salon/marketing' },
    dental ? null : { key: 'referral', type: 2, short: 'cộng điểm khi giới thiệu bạn', when: 'Khách giới thiệu bạn', does: 'Cộng điểm cho cả hai sau khi bạn đến lần đầu', href: '/salon/marketing' },
    { key: 'reviews', type: 2, short: 'trả lời đánh giá Google', when: 'Có đánh giá Google', does: 'Trả lời đánh giá tốt. Đánh giá chưa tốt chờ duyệt', href: '/salon/reviews-replies' },
  ];
  return rows.filter((r): r is Omit<AutoRow, 'on'> => !!r).map((r) => ({ ...r, on: on[r.key] ?? null }));
}

// ------------------------------------------------------------------ the saved config

const PROMISE = /(?<![\p{L}])(cam kết|bảo đảm|đảm bảo|guarantee[ds]?|tăng gấp|x\d+ (doanh thu|khách)|top ?1|số 1|\d+\s?% (khách mới|doanh thu|doanh số)|\d+ khách (mới )?(mỗi|một) (ngày|tuần|tháng))(?![\p{L}])/iu;
const REVIEW_GIFT = /(review|đánh giá).{0,40}(free|gift|off|tặng|giảm|quà)|(free|gift|off|tặng|giảm|quà).{0,40}(review|đánh giá)/iu;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const int = (v: unknown, lo: number, hi: number, or: number) => { const n = Math.round(Number(v)); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
const priced = (v: unknown): Priced | null => { const o = obj(v); const cents = int(o.cents, 0, 2_000_000_000, 0); return cents > 0 ? { name: str(o.name, 80), cents, min: int(o.min, 0, 600, 60) || 60 } : null; };
const KEYS = new Set<string>(['now', 'duo', 'fix', 'try', 'wait', 'mid', 'fill', 'long', 'paid', 'week', 'plan', 'card', 'group', 'pick', 'prepay', 'bday', 'family', ...BOARD_KEYS]);
const RUSH = ['now', 'duo', 'fix'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function cleanPlays(stored: unknown, trade: string, currency: string): PlaysConfig {
  const g = playGroup(trade); const kept = obj(stored);
  const o = kept.group && kept.group !== g ? {} : kept; const n = obj(o.nums);
  const base = startNums(g ?? 'NAIL', currency, trade); const cap = 100_000_000; const picked = Array.isArray(obj(o.decision).picks);
  const board = !!g && (ONLY_BOARD.includes(g) || (o.board !== false && (o.board === true || picked || !str(obj(o.decision).at, 40))));
  // rt732: words and ticks written for the older set of this trade say nothing about the board, though a few keys are the same
  const older = board && g !== 'NAIL' && o.board !== true && !picked;
  const text: PlaysConfig['text'] = {};
  for (const [k, v] of Object.entries(older ? {} : obj(o.text))) {
    if (!KEYS.has(k)) continue;
    const e: Partial<Record<Editable, string>> = {};
    for (const f of EDITABLE) { const s = str(obj(v)[f.key], f.max); if (s) e[f.key] = s; }
    if (Object.keys(e).length) text[k] = e;
  }
  const done: PlaysConfig['done'] = {};
  for (const [k, v] of Object.entries(obj(o.done))) if (KEYS.has(k)) done[k] = Object.fromEntries(Object.entries(obj(v)).slice(0, 12).map(([t, d]) => [t.slice(0, 20), { at: str(obj(d).at, 40), by: str(obj(d).by, 80) }]));
  const run: PlaysConfig['run'] = {};
  for (const [k, v] of Object.entries(obj(o.run))) { const from = str(obj(v).from, 10); const to = str(obj(v).to, 10); if (KEYS.has(k) && DAY.test(from)) run[k] = { from, to: DAY.test(to) ? to : null }; }
  const d = obj(o.decision); const q = obj(o.ask); const vnd = isVnd(currency);
  const extra = isBeauty(String(trade).toUpperCase()) && Array.isArray(o.extra) ? [...new Set(o.extra.map((x) => String(x).toUpperCase()))].filter((x) => isBeauty(x) && x !== String(trade).toUpperCase()) : [];
  const picks = Array.isArray(d.picks) ? [...new Set(d.picks.map(String))].filter((k) => BOARD_KEYS.includes(k)) : null;
  return {
    group: g, board, extra, tradeOk: str(o.tradeOk, 20) || null, asSpa: o.asSpa === true, sent: o.sent === true, sentAt: str(o.sentAt, 40) || null, ready: o.ready === true,
    nums: { main: priced(n.main), side: priced(n.side), pct: int(n.pct, 0, 90, base.pct), gift: int(n.gift, 0, cap, base.gift), cardPay: int(n.cardPay, 0, cap, base.cardPay), cardKeep: int(n.cardKeep, 0, cap, base.cardKeep), ads: int(n.ads, 0, isVnd(currency) ? 5_000_000 : 50_000, base.ads), lv: cleanLevels(n.lv, vnd, trade), more: Object.fromEntries(extra.map((t) => [t, priced(obj(n.more)[t])])) },
    off: Array.isArray(o.off) && !older ? [...new Set(o.off.map(String))].filter((k) => KEYS.has(k)) : [],
    text, done, run, edits: board && !older ? cleanEdits(o.edits, BOARD_KEYS, vnd, trade) : {}, due: Array.isArray(o.due) ? [...new Set(o.due.map(String))].filter((k) => run[k] && !run[k].to) : [],
    ask: str(q.note, 500) ? { note: str(q.note, 500), by: str(q.by, 80), at: str(q.at, 40) } : null,
    decision: str(d.at, 40) ? { ...(picks ? { picks } : {}), rush: Array.isArray(d.rush) ? RUSH.filter((k) => (d.rush as unknown[]).includes(k)) : [], first: str(d.first, 20) || null, keep: str(d.keep, 20) || null, card: d.card === true, auto: d.auto === true, note: str(d.note, 500), by: str(d.by, 80), at: str(d.at, 40), terms: Object.fromEntries(Object.entries(obj(d.terms)).filter(([k]) => KEYS.has(k)).map(([k, v]) => [k, str(v, 1500)])) } : null,
    updatedAt: str(o.updatedAt, 40) || null, updatedBy: str(o.updatedBy, 120) || null,
  };
}

/** "Nhuộm chân tóc (Tóc)": what the price of another trade is the price of. */
export const mainLabel = (trade: string): string => { const g = playGroup(trade); const vi = isBeauty(trade) ? KITS[trade].name.vi : ''; return `${trade === 'MASSAGE' ? 'Suất massage 60 phút' : trade === 'WASH' ? 'Gói gội hay bán nhất' : trade === 'SPA' ? 'Suất chăm sóc da' : g ? NUM_HELP[g].main : ''}${vi ? ` (${vi})` : ''}`; };
/** Why it cannot go to the client yet; [] = it can. */
export function blockers(trade: string, currency: string, c: PlaysConfig): string[] {
  const g = playGroup(trade); if (!g) return ['Ngành này chưa có bộ chương trình.'];
  const h = c.board ? { ...NUM_HELP[g], side: null } : NUM_HELP[g]; const out: string[] = [];
  if (!NO_PRICE.includes(g)) {
    if (!c.nums.main) out.push(`Chọn giá “${h.main}”.`);
    for (const t of c.board ? c.extra : []) if (!c.nums.more[t]) out.push(`Chọn giá “${mainLabel(t)}”.`);
    if (h.side && !c.nums.side) out.push(`Chọn giá “${h.side}”.`);
  }
  const plays = buildPlays(trade, currency, c.nums, c.text, { board: c.board, extra: c.extra }).filter((p) => !c.off.includes(p.key));
  if (!out.length) for (const p of plays) if (p.loss) out.push(p.loss);
  for (const p of plays) {
    const all = `${p.title} ${p.head} ${p.sub} ${p.rules}`;
    if (PROMISE.test(all)) out.push(`“${p.title}” có lời hứa hẹn kết quả. Vui lòng chỉnh lại nội dung.`);
    if (REVIEW_GIFT.test(all)) out.push(`“${p.title}” tặng quà để đổi lấy đánh giá, Google cấm việc này.`);
  }
  if (!plays.some((p) => p.type === 1 && (p.kind === 'main' || p.kind === 'extra' || (p.kind === 'item' && needsHand(p.key))))) out.push('Vui lòng giữ ít nhất một chương trình thu hút khách mới.');
  if (!plays.some((p) => p.type === 2)) out.push('Vui lòng giữ ít nhất một chương trình giữ chân khách.');
  return out;
}

/**
 * rt714 — a shop whose client already reads the OLD table gets this page in its
 * place without anybody pressing a button: prices from its own menu, and only
 * the plays those prices can carry. Null, with the reason for the team, when the
 * menu cannot carry it — then the old table stays.
 */
export function autoConfig(trade: string, currency: string, saved: PlaysConfig, menu: Priced[], tradeSure: boolean): { config: PlaysConfig | null; why: string | null } {
  const no = (why: string) => ({ config: null, why });
  const g = playGroup(trade); if (!g) return no('Ngành này chưa có bộ chương trình.');
  if (!tradeSure) return no('Cần xác nhận ngành của tiệm.');
  const h = NUM_HELP[g]; const guess = guessFrom(g, menu, currency);
  const nums = saved.ready ? saved.nums : { ...saved.nums, main: saved.nums.main ?? guess.main, side: saved.nums.side ?? guess.side };
  if (!NO_PRICE.includes(g) && !nums.main) return no(`Menu chưa có giá “${h.main}”.`);
  const off = new Set(saved.off);
  if (h.side && !nums.side && !saved.board) {
    // A play whose words move with the second price cannot be shown without it.
    const as = (cents: number, min: number) => buildPlays(trade, currency, { ...nums, side: { name: 'x', cents, min } }, saved.text);
    const b = new Map(as(8000, 50).map((p) => [p.key, termsOf(p)]));
    for (const p of as(4000, 40)) if (b.get(p.key) !== termsOf(p)) off.add(p.key);
  }
  for (const p of buildPlays(trade, currency, nums, saved.text, { board: saved.board, extra: saved.extra })) if (p.loss) off.add(p.key);
  const config: PlaysConfig = { ...saved, nums, off: [...off], sent: true };
  const stop = blockers(trade, currency, { ...config, nums: { ...nums, side: nums.side ?? { name: '', cents: 0, min: 60 } } });
  return stop.length ? no(stop[0]) : { config, why: null };
}

/** The words an owner says yes to. Changing a sentence of the sets above asks every shop that agreed to agree again: do it on purpose. */
export const termsOf = (p: Play): string => [p.title, p.head, p.big, p.sub, p.worst, p.rules].join(' | ').replace(/\s+/g, ' ').slice(0, 1500);
/** The chosen plays, in order. */
export function chosenKeys(d: PlayDecision | null): string[] {
  if (d?.picks) return d.picks;
  return d ? [...(d.rush ?? []), d.first, d.keep, d.card ? 'card' : null].filter((k): k is string => !!k) : [];
}
/** Agreed plays whose words changed since: they need a new yes. */
export function changedSince(plays: Play[], d: PlayDecision | null): string[] {
  return chosenKeys(d).filter((k) => { const p = plays.find((x) => x.key === k); return !p || sameWords(d!.terms[k] ?? '') !== sameWords(termsOf(p)); });
}
/** rt735: "hàng xóm" is now said "khu vực". Same offer, same numbers, so a yes given to the old word still stands. */
const sameWords = (s: string): string => s.toLowerCase().replace(/mã qr hàng xóm dán trước/g, 'mã qr thành viên khu vực đặt trước').replace(/hàng xóm gãy móng, ghé sửa/g, 'thành viên khu vực gãy móng, sửa')
  .replace(/thành viên khu vực|khách khu vực|cư dân khu vực|khách hàng xóm|hàng xóm/g, 'khu vực');

// ------------------------------------------------------------------ rt753: a line the owner wants changed

type Boarded = (c: PlaysConfig) => Play[];
/** The program with other numbers or other words in one line. A sentence typed by hand that holds a number would keep the old one: it goes. */
export function withChange(c: PlaysConfig, key: string, set: Partial<BoardLevels>, words: EditWords, trade: string, currency: string): PlaysConfig {
  const text = { ...c.text }; const num = Object.keys(set).length > 0;
  if (num) for (const k of [key, ...sharedWith(key, set)]) if (text[k]) { const left = Object.fromEntries(Object.entries(text[k]).filter(([, v]) => !/\d/.test(String(v)))); if (Object.keys(left).length) text[k] = left; else delete text[k]; }
  if (Object.keys(words).length) text[key] = { ...text[key], ...words };
  return { ...c, text, nums: num ? { ...c.nums, lv: cleanLevels({ ...c.nums.lv, ...set, own: true }, isVnd(currency), trade) } : c.nums };
}
export interface LineWords { title: { vi: string; en: string }; sub: { vi: string; en: string }; worst: { vi: string; en: string }; rules: { vi: string; en: string }; head: string; big: string }
export const wordsOf = (p: Play): LineWords => { const e = p.board?.en ?? { title: p.title, sub: p.sub, worst: p.worst, rules: p.rules }; const two = (f: 'title' | 'sub' | 'worst' | 'rules') => ({ vi: p[f], en: e[f] }); return { title: two('title'), sub: two('sub'), worst: two('worst'), rules: two('rules'), head: p.head, big: p.big }; };
/** Why these words cannot be offered; null = they can. */
export function wordsStop(w: LineWords): string | null {
  const all = [w.title.vi, w.sub.vi, w.rules.vi, w.head, w.big].join(' ');
  return PROMISE.test(all) ? 'Nội dung có lời hứa hẹn kết quả. Vui lòng chỉnh lại.' : REVIEW_GIFT.test(all) ? 'Nội dung tặng quà để đổi lấy đánh giá, Google cấm việc này.' : null;
}
const CUTS: EditField[] = ['gain', 'trio', 'soon', 'duo'];
/** What the change comes to: the words it would carry, what it costs, and whether the shop's price can carry it. */
export function tryChange(c: PlaysConfig, key: string, set: Partial<BoardLevels>, words: EditWords, trade: string, currency: string, plays: Boarded): { words: LineWords; loss: string | null; /** the price carries no more than this, in minor units */ most: number | null; shared: { vi: string; en: string }[] } | null {
  const p = plays(withChange(c, key, set, words, trade, currency)).find((x) => x.key === key); if (!p) return null;
  const f = CUTS.find((x) => set[x] !== undefined); const give = p.board?.give?.cents; const most = f && give !== undefined && give > 0 && give < Number(set[f]) ? give : null;
  const now = plays(c); return { words: wordsOf(p), loss: p.loss ?? p.board?.thin ?? null, most, shared: sharedWith(key, set).map((k) => now.find((x) => x.key === k)).filter((x): x is Play => !!x && !c.off.includes(x.key)).map((x) => ({ vi: x.title, en: x.board?.en.title ?? x.title })) };
}
/**
 * Both sides said yes. The line, and every line that says the same number, is agreed in its new words; one that was
 * already waiting for a new yes for another reason keeps waiting. What is running is noted, to be switched over.
 */
export function applyChange(c: PlaysConfig, key: string, set: Partial<BoardLevels>, words: EditWords, trade: string, currency: string, plays: Boarded): PlaysConfig {
  const next = withChange(c, key, set, words, trade, currency); const d = c.decision; if (!d?.picks) return next;
  const old = changedSince(plays(c), d); const now = plays(next); const terms = { ...d.terms }; const due = new Set(next.due);
  for (const k of [key, ...sharedWith(key, set)]) {
    const p = now.find((x) => x.key === k); if (!p || !d.picks.includes(k) || (k !== key && old.includes(k))) continue;
    if (terms[k] === termsOf(p)) continue; terms[k] = termsOf(p);
    if (c.run[k] && !c.run[k].to && p.board?.how === 'switch') due.add(k);
  }
  return { ...next, decision: { ...d, terms }, due: [...due] };
}

/** The owner's answer, checked against what is really on the page. Throws a sentence to show. */
export function cleanAnswer(plays: Play[], raw: unknown, now: Date): { yes: PlayDecision } | { ask: PlayAsk } {
  const o = obj(raw); const by = str(o.name, 60); const note = str(o.note, 500);
  if (by.length < 2) throw new Error('Anh/chị vui lòng cho em xin tên.');
  if (o.choice === 'ask') {
    if (note.length < 2) throw new Error('Anh/chị vui lòng ghi giúp em phần muốn điều chỉnh.');
    return { ask: { note, by, at: now.toISOString() } };
  }
  if (o.choice !== 'yes') throw new Error('Em chưa nhận được lựa chọn của anh/chị.');
  if (plays.some((p) => p.kind === 'item')) {
    // the nail board: the lines ticked, and those that are always there
    if (!Array.isArray(o.picks)) throw new Error('Trang này vừa được cập nhật. Anh/chị vui lòng tải lại trang rồi chốt giúp em.');
    const want = new Set(o.picks.map(String));
    const picks = plays.filter((p) => want.has(p.key) || p.board?.how === 'ready').map((p) => p.key);
    if (!picks.some(needsHand)) throw new Error('Anh/chị vui lòng chọn ít nhất một chương trình.');
    return { yes: { picks, rush: [], first: null, keep: null, card: false, auto: true, note, by, at: now.toISOString(), terms: Object.fromEntries(picks.map((k) => [k, termsOf(plays.find((p) => p.key === k)!)])) } };
  }
  const pick = (v: unknown, type: 1 | 2) => plays.find((p) => p.key === v && p.type === type && (p.kind === 'main' || p.kind === 'extra'))?.key ?? null;
  const first = pick(o.first, 1); const keep = pick(o.keep, 2); const card = o.card === true && plays.some((p) => p.key === 'card');
  if (!first) throw new Error('Anh/chị vui lòng chọn một chương trình thu hút khách mới.');
  if (!keep) throw new Error('Anh/chị vui lòng chọn một chương trình giữ chân khách.');
  const rush = o.rush === true ? plays.filter((p) => p.kind === 'rush').map((p) => p.key) : [];
  const d: PlayDecision = { rush, first, keep, card, auto: o.auto === true, note, by, at: now.toISOString(), terms: {} };
  for (const k of chosenKeys(d)) d.terms[k] = termsOf(plays.find((p) => p.key === k)!);
  return { yes: d };
}

/** Days since a play started, 1-based; null when it is not running. */
export function runDay(r: { from: string; to: string | null } | undefined, today: string): number | null {
  if (!r || r.to) return null;
  return Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / 86_400_000) + 1);
}

// ------------------------------------------------------------------ the right trade

/** One shop, one trade, one set. What the client reads names their own trade. */
const SHOP_KIND: Record<string, { vi: string; en: string }> = {
  NAIL: { vi: 'tiệm nail', en: 'nail salon' }, HAIR: { vi: 'tiệm tóc', en: 'hair salon' }, LASH: { vi: 'tiệm mi', en: 'lash studio' }, SPA: { vi: 'spa', en: 'spa' }, MASSAGE: { vi: 'tiệm massage', en: 'massage studio' }, WASH: { vi: 'tiệm gội dưỡng sinh', en: 'head spa' },
  RESTAURANT: { vi: 'nhà hàng', en: 'restaurant' }, FAST_FOOD: { vi: 'quán ăn', en: 'eatery' }, CAFE: { vi: 'quán cà phê', en: 'café' }, DENTAL: { vi: 'phòng khám', en: 'clinic' }, SERVICE: { vi: 'đơn vị dịch vụ', en: 'service business' }, REAL_ESTATE: { vi: 'văn phòng nhà đất', en: 'real estate office' },
};
/** Why these two, for this trade: what stops a stranger from coming, and what stops them from coming back. */
const ADVICE: Record<PlayGroup, string> = {
  NAIL: 'Khách mới thường lo kết quả không như ý mà vẫn phải trả tiền, nên em đề xuất cho họ làm thử trước. Để họ quay lại, tiệm dành sẵn một khoản ưu đãi cho lần hẹn thứ hai.',
  HAIR: 'Khách đổi tiệm nhuộm thường lo màu không như ý, nên em đề xuất cho họ xem trước màu trên một lọn tóc. Để giữ liên lạc giữa hai lần nhuộm, tiệm mời họ về gội sấy.',
  LASH: 'Người chưa từng nối mi thường phân vân không biết có hợp hay không, nên em đề xuất cho họ soi gương trước. Lần dặm đầu tiên quyết định khách có gắn bó hay không, nên tiệm dành ưu đãi cho lần đó.',
  SPA: 'Khách mới thường ngại dành cả tiếng khi chưa biết có hợp hay không, nên em đề xuất cho họ 15 phút để cảm nhận. Để họ quay lại, tiệm tặng thêm thời gian vào giờ vắng.',
  FOOD: 'Khách mới thường lo gọi nhầm món, nên em đề xuất mời họ nếm thử trước. Để họ quay lại, quán dành sẵn một món khai vị cho lần sau.',
  CAFE: 'Khách mới thường ngại thử vị lạ, nên em đề xuất mời họ một ly nhỏ. Để họ quen với quán, mình có gói bảy ngày, mỗi ngày một ly.',
  DENTAL: 'Nhiều người ngại đi nha sĩ vì lo chi phí, nên em đề xuất báo giá rõ ràng trước khi điều trị. Người không có bảo hiểm thường trì hoãn việc khám, nên phòng khám có thêm gói chăm sóc cả năm.',
  SERVICE: 'Khách mới thường lo bị tính thêm tiền giữa chừng, nên em đề xuất báo giá rõ ràng trước khi làm. Khách cũ thì chỉ cần được hỏi thăm đúng lúc.',
  REALTY: 'Người mua và người bán đều bắt đầu từ những câu hỏi nhỏ, nên em đề xuất trả lời trước, miễn phí. Họ sẽ chọn người đã giúp mình từ đầu.',
};

/** One menu line → a beauty trade. Lash first: "full set" and "fill" are also nail words. */
const LINE: [string, RegExp][] = [
  ['WASH', WASH_LINE], ['LASH', /lash|\bbrow|nối mi|dặm mi|chân mày/i], ['NAIL', /nail|manicure|\bmani\b|pedi|gel[- ]?x|\bgel\b|acrylic|\bdip\b|shellac|polish|móng|sơn gel/i], ['MASSAGE', /massage|mát ?xa|bấm huyệt|shiatsu|reflexology/i],
  ['HAIR', /hair|\bcut\b|colou?r|blow ?(dry|out)|perm\b|balayage|highlight|root|barber|tóc|uốn|nhuộm/i], ['SPA', /facial|\bspa\b|skin|peel|scrub|chăm sóc da/i],
];
/** How many lines of the menu belong to each beauty trade, the most first. A trade needs three lines and a twentieth of the menu to count as one the shop really does. */
export function menuTrades(names: string[]): { key: string; n: number }[] {
  const n = new Map<string, number>();
  for (const x of names) { const hit = LINE.find(([, re]) => re.test(x)); if (hit) n.set(hit[0], (n.get(hit[0]) ?? 0) + 1); }
  return [...n].map(([key, c]) => ({ key, n: c })).filter((x) => x.n >= 3 && x.n / names.length >= 0.05).sort((a, b) => b.n - a.n);
}
/** What the shop's own menu clearly says it is; null when it does not say. */
export function menuTrade(names: string[]): string | null {
  if (names.length < 3) return null;
  const n = new Map<string, number>();
  for (const x of names) { const hit = LINE.find(([, re]) => re.test(x)); if (hit) n.set(hit[0], (n.get(hit[0]) ?? 0) + 1); }
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] / names.length >= 0.6 ? top[0] : null;
}
/** The best seller of ONE trade in a menu that holds several: looked for among that trade's own lines first. */
export function guessFor(trade: string, menu: Priced[], currency = 'USD'): Priced | null {
  const g = playGroup(trade); if (!g) return null;
  const own = menu.filter((x) => LINE.find(([, re]) => re.test(`${x.name} ${x.cat ?? ''}`))?.[0] === trade);
  return guessFrom(g, own, currency).main ?? (own.length ? null : guessFrom(g, menu, currency).main);
}
export interface TradeState { key: string; options: { key: string; vi: string }[]; sure: boolean; menuSays: string | null; /** rt732: the other trades a person confirmed, and those the menu shows (with how many lines) */ extra: string[]; seen: { key: string; n: number }[] }
/**
 * Is the trade certain enough to advise a client on it? A shop that never chose
 * one is NAIL (or a plain service) only by default, and a menu can disagree with
 * what was chosen: in both cases a person confirms first.
 */
/** Sure enough to show without a person: chosen or confirmed, or the menu itself says so, or a type picked when the shop was opened (food, clinic). */
export const tradeShown = (t: TradeState, salon = ''): boolean => {
  if (t.sure || !isBeauty(t.key)) return true;
  // rt733: "Fremantle Nail Spa" says what it is. A name or a menu that says something else waits for a person.
  const said = NAMED.filter(([, re]) => re.test(salon)).map(([g]) => g); const mine = playGroup(t.key)!;
  return said.includes(mine) || (!said.length && !t.menuSays);
};
const NAMED: [PlayGroup, RegExp][] = [['NAIL', /nail|móng/i], ['HAIR', /hair|barber|tóc/i], ['LASH', /lash|\bbrow|\bmi\b/i], ['SPA', /\bspa\b|massage|skin|facial|gội|dưỡng sinh/i]];
export function tradeState(trade: string, picked: boolean, names: string[], tradeOk: string | null, extra: string[] = []): TradeState {
  const family = [['NAIL', 'HAIR', 'LASH', 'SPA', 'WASH', 'MASSAGE'], ['RESTAURANT', 'FAST_FOOD', 'CAFE'], ['DENTAL', 'SERVICE']].find((f) => f.includes(trade)) ?? [trade];
  const VI: Record<string, string> = { NAIL: 'Nail', HAIR: 'Tóc', LASH: 'Mi, chân mày', SPA: 'Spa', WASH: 'Gội dưỡng sinh', MASSAGE: 'Massage', RESTAURANT: 'Nhà hàng', FAST_FOOD: 'Quán ăn', CAFE: 'Cà phê, trà sữa', DENTAL: 'Nha khoa, phòng khám', SERVICE: 'Dịch vụ khác', REAL_ESTATE: 'Bất động sản' };
  const says = family[0] === 'NAIL' ? menuTrade(names) : null;
  const other = says && playGroup(says) !== playGroup(trade) ? says : null;
  return { key: trade, options: family.map((key) => ({ key, vi: VI[key] ?? key })), sure: tradeOk === trade || (picked && !other), menuSays: tradeOk === trade ? null : other, extra, seen: family[0] === 'NAIL' ? menuTrades(names) : [] };
}

// ------------------------------------------------------------------ the client's view

export interface ClientEdit { kind: LineEdit['kind']; state: LineEdit['state']; by: string; at: string; want: string; reply: string; seen: string | null; /** how the line would read: as asked, and as Lumio offers it */ ask: LineWords | null; offer: LineWords | null }
export type ClientPlay = Omit<Play, 'say' | 'tasks' | 'loss'> & { state: 'pick' | 'setup' | 'running' | 'ended'; day: number | null; /** rt753 */ edit?: ClientEdit | null; fields?: ({ key: EditField; value: number | number[] } & FieldSpec)[]; /** agreed at a new level, the old one still runs */ due?: boolean; /** what it did in the last 30 days, and whom it can reach */ did?: { vi: string; en: string } | null };
/** What is really on at the shop, and what each line did: read by the service. */
export interface ClientLive { on: Record<string, string | null>; did: Record<string, { vi: string; en: string }> }
export interface ClientPlays {
  group: PlayGroup; tradeWord: string; /** "tiệm tóc", and why these two were picked for that trade */ shopKind: { vi: string; en: string }; /** rt732: the trades of a beauty shop, the main one first */ trades: { key: string; name: { vi: string; en: string } }[]; advice: string; market: 'VN' | 'EN'; plays: ClientPlay[]; auto: { type: 1 | 2; short: string; when: string; does: string; on: boolean }[];
  /** nail: the page is the one program in four parts */ board: boolean;
  decision: { picks?: string[]; rush: string[]; first: string | null; keep: string | null; card: boolean; auto: boolean; by: string; at: string; note: string } | null;
  ask: PlayAsk | null;
  /** agreed plays whose words changed: ask again */
  changed: boolean; photo: string | null;
  /** prices read from the menu, not yet checked by a person; `pct` = the share used in the sums */
  estimate: { pct: number | null; /** the split is the shop's own, not an example */ real?: boolean; /** rt733: no price on the menu yet, the sums use this usual one */ usual?: string } | null;
  /** rt723: this shop's own plan */ road?: Road | null;
  /** rt725: the numbers shown in the picture of the client's account, in this shop's levels */ peek?: { visit: number; percent: number; points: string; card: string; friend: string } | null;
}
export function clientView(trade: string, currency: string, c: PlaysConfig, auto: AutoRow[], photo: string | null, today: string, south = false, own: { road: Road | null; realPct: boolean; usual?: boolean } = { road: null, realPct: false }, live: ClientLive | null = null): ClientPlays | null {
  const g = playGroup(trade);
  if (!c.sent || !g) return null;
  const build = (x: PlaysConfig) => buildPlays(trade, currency, x.nums, x.text, { board: x.board, extra: x.extra, today, south }); const all = build(c); const chosen = chosenKeys(c.decision); const vn = isVnd(currency); const now = Date.now();
  const face = (k: string, set: Partial<BoardLevels>, words: EditWords) => (Object.keys(set).length || Object.keys(words).length ? tryChange(c, k, set, words, trade, currency, build)?.words ?? null : null);
  const editOf = (k: string): ClientEdit | null => { const e = c.edits[k]; if (!shownEdit(e, now)) return null; return { kind: e.kind, state: e.state, by: e.by, at: e.at, want: e.want, reply: e.reply, seen: e.repliedAt, ask: openEdit(e) ? face(k, e.set, {}) : null, offer: e.state === 'offer' && e.offer ? face(k, e.offer.set, e.offer.words) : null }; };
  const plays = all.filter((p) => (!c.off.includes(p.key) && !own.road?.hide[p.key] && !p.board?.thin) || chosen.includes(p.key)).map(({ say: _s, tasks: _t, loss: _l, board, ...p }) => {
    const r = c.run[p.key]; const picked = chosen.includes(p.key); const e = editOf(p.key);
    // rt753: "running" is what the shop's own settings say, not only what was pressed here
    const gone = !!r && !r.to && board?.how === 'switch' && live?.on[p.key] === 'off' && !c.due.includes(p.key);
    return { ...p, ...(board ? { board: { ...board, href: null } } : {}), state: (!picked ? 'pick' : r?.to ? 'ended' : r && !gone ? 'running' : 'setup') as ClientPlay['state'], day: picked && !gone ? runDay(r, today) : null,
      ...(e ? { edit: e } : {}), ...(c.due.includes(p.key) ? { due: true } : {}), ...(live?.did[p.key] ? { did: live.did[p.key] } : {}), ...(board && FIELDS_OF[p.key] ? { fields: FIELDS_OF[p.key].map((f) => ({ key: f, value: c.nums.lv[f] as number | number[], ...fieldSpec(f, vn) })) } : {}) };
  });
  if (!plays.length) return null;
  const d = c.decision;
  return {
    group: g, board: c.board,
    tradeWord: g === 'SERVICE' ? 'đơn vị' : g === 'REALTY' ? 'văn phòng' : g === 'DENTAL' ? 'phòng khám' : g === 'FOOD' || g === 'CAFE' ? 'quán' : 'tiệm', shopKind: c.board && c.extra.length ? { vi: 'tiệm làm đẹp', en: 'beauty salon' } : SHOP_KIND[trade] ?? { vi: 'tiệm', en: 'shop' }, trades: c.board && isBeauty(trade) ? [trade, ...c.extra].map((t) => ({ key: t, name: KITS[t as BeautyKey].name })) : [], advice: ADVICE[g], market: isVnd(currency) ? 'VN' : 'EN', plays, photo,
    // our own posting work is not something the owner has to read about (rt726)
    auto: auto.filter((a) => a.key !== 'posts').map((a) => ({ type: a.type, short: a.short, when: a.when, does: a.does, on: a.on === true })),
    ask: c.ask, decision: d ? { ...(d.picks ? { picks: d.picks } : {}), rush: d.rush, first: d.first, keep: d.keep, card: d.card, auto: d.auto, by: d.by, at: d.at, note: d.note } : null,
    changed: changedSince(all, d).length > 0, estimate: c.ready && !own.usual ? null : { ...(own.usual && c.nums.main ? { usual: playMoney(c.nums.main.cents, currency) } : {}), pct: NUM_HELP[g].pct ? c.nums.pct : null, ...(own.realPct ? { real: true } : {}) },
    ...(c.board && isBeauty(trade) ? { peek: { visit: 5, percent: c.nums.lv.visit, points: playMoney(isVnd(currency) ? 60_000 : 1200, currency), card: playMoney(isVnd(currency) ? 500_000 : 11_500, currency), friend: playMoney(c.nums.lv.back, currency) } } : {}),
    ...(own.road ? { road: { ...own.road, hide: {}, needs: own.road.needs.map((n) => ({ ...n, href: '' })), steps: own.road.steps.map((s) => ({ ...s, lines: s.lines.filter((l) => plays.some((p) => p.key === l.key)) })).filter((s) => s.lines.length || s.note) } } : {}),
  };
}
