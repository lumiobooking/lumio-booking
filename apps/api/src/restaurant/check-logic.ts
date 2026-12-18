/**
 * Table service, the rules that do not need a database.
 *
 * A restaurant bill lives on its table while the guests eat (a TableCheck),
 * and only becomes a sale (an Order) when it is paid. Lines go through three
 * states: UNSENT (the server is still typing, edit freely) → SENT (the kitchen
 * has the ticket, locked) → VOID (taken back, with a reason). "Send to kitchen"
 * sends only what is new, split by prep station, so pressing it twice prints
 * nothing the second time. Kept pure so every rule is tested.
 */

/** PENDING = a guest ordered from the table's QR code and staff have not accepted it yet. */
export type LineState = 'PENDING' | 'UNSENT' | 'SENT' | 'VOID';
export type CheckStatus = 'OPEN' | 'PAYING' | 'PAID' | 'VOID';

export interface Station { key: string; name: string }

export interface RestaurantSettings {
  stations: Station[];
  /** Menu category (as typed by the owner) → station key. */
  byCategory: Record<string, string>;
  defaultStation: string;
  /** Print a CANCEL ticket at the station when a sent dish is taken back. */
  printVoid: boolean;
  /** Print a MOVED ticket at every station still cooking for the table. */
  printMove: boolean;
  /** rt351: how many copies of each kitchen / bar order ticket (2 = one for the cook, one for the runner). */
  kitchenCopies: 1 | 2;
  /** Taking back a sent dish needs pos.void or a manager PIN. */
  voidNeedsApproval: boolean;
  /** The floor turns a table yellow / red after this many minutes. */
  warnMinutes: number;
  lateMinutes: number;
  /** A dish marked sold out comes back by itself the next morning. */
  soldOutReset: boolean;
  /** When set, only these staff logins (and the owner) may take payment; the rest send "ready to pay". */
  cashierUserIds: string[];
  /** Guests order from a QR code on the table: off, staff accept first (VN default), or straight to the kitchen. */
  qrOrdering: 'off' | 'confirm' | 'auto';
  /** Phí phục vụ, % of the dishes, added as its own line when paying. 0 = none. */
  serviceChargePercent: number;
  /** VAT rate printed on the guest check; prices already include it unless vatIncluded is false. */
  vatPercent: number;
  vatIncluded: boolean;
  /** The restaurant's bank account, for a VietQR with the exact amount and bill code. */
  bank: { bin: string; accountNo: string; accountName: string } | null;
  /** Print the VietQR on the guest check (from Settings › Payments; not stored here). */
  printPayQr?: boolean;
  /**
   * Price rules by date (10/11/2026): an event / grand-opening discount, or a
   * holiday surcharge (staff working Tết, 30/4…). Both are a % of the dishes,
   * shown on the guest check and the receipt as their own line.
   */
  priceRules: PriceRule[];
  /**
   * The hour a business day starts (0–8, salon-local). A restaurant that sells
   * past midnight counts a 01:43 bill in the night it belongs to; the reports
   * and the home screen cut days here instead of at midnight (18/11/2026).
   */
  dayStartHour: number;
}

export interface PriceRule {
  id: string;
  kind: 'discount' | 'surcharge';
  /** Printed on the bill: "Khai trương", "Phụ thu Tết". */
  name: string;
  percent: number;
  /** Salon-local days, inclusive, YYYY-MM-DD. */
  from: string;
  to: string;
  on: boolean;
}

export const SETTINGS_KEY = 'restaurant_service';

export const DEFAULT_SETTINGS: RestaurantSettings = {
  stations: [{ key: 'KITCHEN', name: 'Bếp' }, { key: 'BAR', name: 'Bar' }],
  byCategory: {},
  defaultStation: 'KITCHEN',
  printVoid: true,
  printMove: true,
  kitchenCopies: 1,
  voidNeedsApproval: true,
  warnMinutes: 60,
  lateMinutes: 90,
  soldOutReset: true,
  cashierUserIds: [],
  qrOrdering: 'off',
  serviceChargePercent: 0,
  vatPercent: 0,
  vatIncluded: true,
  bank: null,
  priceRules: [],
  dayStartHour: 4,
};

const KEY_RE = /^[A-Z0-9_]{2,20}$/;

/** Whatever was stored (or sent), as settings the till can trust. */
export function cleanSettings(raw: unknown): RestaurantSettings {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const stations: Station[] = [];
  if (Array.isArray(r.stations)) {
    for (const s of r.stations.slice(0, 8)) {
      const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      const key = String(o.key ?? '').trim().toUpperCase();
      const name = String(o.name ?? '').trim().slice(0, 30);
      if (KEY_RE.test(key) && name && !stations.some((x) => x.key === key)) stations.push({ key, name });
    }
  }
  const list = stations.length ? stations : DEFAULT_SETTINGS.stations.map((s) => ({ ...s }));
  const keys = new Set(list.map((s) => s.key));
  const byCategory: Record<string, string> = {};
  if (r.byCategory && typeof r.byCategory === 'object' && !Array.isArray(r.byCategory)) {
    for (const [cat, key] of Object.entries(r.byCategory as Record<string, unknown>).slice(0, 200)) {
      const c = catKey(cat);
      const k = String(key ?? '').trim().toUpperCase();
      if (c && (keys.has(k) || k === NO_PRINT)) byCategory[c] = k;
    }
  }
  const def = String(r.defaultStation ?? '').trim().toUpperCase();
  const minutes = (v: unknown, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 5 && n <= 600 ? n : d;
  };
  const warn = minutes(r.warnMinutes, DEFAULT_SETTINGS.warnMinutes);
  const late = Math.max(warn + 5, minutes(r.lateMinutes, DEFAULT_SETTINGS.lateMinutes));
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    stations: list,
    byCategory,
    defaultStation: keys.has(def) ? def : list[0].key,
    printVoid: bool(r.printVoid, DEFAULT_SETTINGS.printVoid),
    printMove: bool(r.printMove, DEFAULT_SETTINGS.printMove),
    kitchenCopies: Number(r.kitchenCopies) === 2 ? 2 : 1,
    voidNeedsApproval: bool(r.voidNeedsApproval, DEFAULT_SETTINGS.voidNeedsApproval),
    warnMinutes: warn,
    lateMinutes: late,
    soldOutReset: bool(r.soldOutReset, DEFAULT_SETTINGS.soldOutReset),
    cashierUserIds: Array.isArray(r.cashierUserIds)
      ? [...new Set(r.cashierUserIds.map((x) => String(x ?? '').trim()).filter((x) => /^[A-Za-z0-9-]{8,64}$/.test(x)))].slice(0, 50)
      : [],
    qrOrdering: r.qrOrdering === 'confirm' || r.qrOrdering === 'auto' ? r.qrOrdering : 'off',
    serviceChargePercent: pct(r.serviceChargePercent, 0, 20),
    vatPercent: [0, 5, 8, 10].includes(Math.round(Number(r.vatPercent))) ? Math.round(Number(r.vatPercent)) : 0,
    vatIncluded: bool(r.vatIncluded, true),
    bank: cleanBank(r.bank),
    priceRules: cleanPriceRules(r.priceRules),
    dayStartHour: dayStartHourOf(r.dayStartHour),
  };
}

/** 0–8 o'clock; anything else is the default (04:00: after the late bars close, before the breakfast shops open). */
export function dayStartHourOf(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 8 ? n : DEFAULT_SETTINGS.dayStartHour;
}

function pct(v: unknown, min: number, max: number): number {
  const n = Math.round(Number(v) * 10) / 10;
  return Number.isFinite(n) && n >= min && n <= max ? n : 0;
}

/** A bank account a VietQR can be made for: a 6-digit bank BIN and an account number. */
export function cleanBank(raw: unknown): RestaurantSettings['bank'] {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bin = String(o.bin ?? '').replace(/\D/g, '');
  const accountNo = String(o.accountNo ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 24);
  const accountName = String(o.accountName ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 50);
  return bin.length === 6 && accountNo.length >= 4 ? { bin, accountNo, accountName } : null;
}

/** Categories are matched loosely: "Đồ uống" and " đồ  uống " are the same. */
export function catKey(cat: unknown): string {
  return String(cat ?? '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
}

/**
 * rt512 — "khăn, nước, bia, thuốc lá… không cần in báo bếp". A group (or an
 * item that is plainly not food: wet towels, cigarettes) can be set to
 * NO_PRINT: it is still on the bill and still locked once sent, but no ticket
 * prints, the kitchen screen never shows it, and a cancel prints nothing.
 * Staff hand it over from the counter or the fridge.
 */
export const NO_PRINT = 'NONE';
/** Things that are never cooked, recognised by name when the owner has not set the group. */
const NO_PRINT_RE = /(khăn lạnh|khăn ướt|khăn giấy|khan lanh|khan uot|thuốc lá|thuoc la|cigarette|tobacco|wet towel|napkin|giấy ăn|tăm\b)/i;

const DRINK_RE = /(uống|uong|drink|beverage|bia|beer|bar\b|cà phê|ca phe|cafe|coffee|trà|tea|nước|juice|sinh tố|smoothie|cocktail|wine|rượu|soda|sữa|milk)/i;

/**
 * Where a dish is made. The owner's mapping wins; with none, a drinks-looking
 * category goes to the bar when the restaurant has one, everything else to the
 * default station.
 */
export function stationFor(category: string | null | undefined, s: RestaurantSettings, name?: string | null): string {
  const c = catKey(category);
  if (c && s.byCategory[c]) return s.byCategory[c];
  if (NO_PRINT_RE.test(c) || NO_PRINT_RE.test(String(name ?? ''))) return NO_PRINT;
  if (c && DRINK_RE.test(c) && s.stations.some((x) => x.key === 'BAR')) return 'BAR';
  return s.defaultStation;
}

export function stationName(key: string | null | undefined, s: RestaurantSettings): string {
  if (key === NO_PRINT) return 'Không in (lấy tại quầy)';
  return s.stations.find((x) => x.key === key)?.name ?? String(key ?? '');
}

export interface LineLike {
  id: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  note?: string | null;
  station: string;
  state: LineState | string;
  batch?: number | null;
  /** Unsent, and kept back on purpose (the main course after the starters). */
  held?: boolean | null;
}

/** What the guests owe: every line not taken back. */
export function checkTotals(lines: LineLike[]) {
  let subtotal = 0; let unsent = 0; let sent = 0; let voided = 0; let count = 0; let pending = 0; let held = 0;
  for (const l of lines) {
    const amt = Math.max(0, l.unitPriceCents) * Math.max(0, l.quantity);
    if (l.state === 'VOID') { voided += amt; continue; }
    // A guest's QR order is not on the bill until staff accept it.
    if (l.state === 'PENDING') { pending += l.quantity; continue; }
    subtotal += amt;
    count += l.quantity;
    if (l.state === 'UNSENT') { unsent += l.quantity; if (l.held) held += l.quantity; } else sent += l.quantity;
  }
  return { subtotalCents: subtotal, itemCount: count, unsentCount: unsent - held, heldCount: held, sentCount: sent, voidedCents: voided, pendingCount: pending };
}

/**
 * The new lines of one send, one group per station, in the station order.
 * A normal send leaves held dishes behind; "fire" sends exactly those.
 */
export function groupForSend(lines: LineLike[], s: RestaurantSettings, fireHeld = false): { station: string; lines: LineLike[] }[] {
  const todo = lines.filter((l) => l.state === 'UNSENT' && l.quantity > 0 && !!l.held === fireHeld && l.station !== NO_PRINT);
  const order = s.stations.map((x) => x.key);
  const keys = [...new Set(todo.map((l) => l.station))].sort((a, b) => {
    const ia = order.indexOf(a); const ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return keys.map((station) => ({ station, lines: todo.filter((l) => l.station === station) }));
}

/** Stations still cooking something for this bill (for a MOVED ticket). A no-print item cooks nowhere. */
export function stationsCooking(lines: LineLike[]): string[] {
  return [...new Set(lines.filter((l) => l.state === 'SENT' && l.station !== NO_PRINT).map((l) => l.station))];
}

/** rt512: the new lines of a send that print nowhere — marked sent with the rest, no ticket. */
export function silentForSend(lines: LineLike[], fireHeld = false): LineLike[] {
  return lines.filter((l) => l.state === 'UNSENT' && l.quantity > 0 && !!l.held === fireHeld && l.station === NO_PRINT);
}

/** A clean quantity: whole, 1–999 (a case of beer is easily 100+ cans). */
export function qty(v: unknown, min = 1): number | null {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= 999 ? n : null;
}

/** A free-text kitchen note: one line, short, never priced. */
export function cleanNote(v: unknown): string | null {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return t || null;
}

// ---------------------------------------------------------------- printing --

export type Lang = 'vi' | 'en';
export const langFor = (currency: string | null | undefined): Lang => (String(currency || '').toUpperCase() === 'VND' ? 'vi' : 'en');

const W = 32; // fits 58 mm and 80 mm paper in the default font

const L = {
  vi: { FIRE: 'LÀM MÓN ĐANG GIỮ', NEW: 'MÓN MỚI', VOID: '*** HUỶ MÓN ***', MOVE: 'CHUYỂN BÀN', table: 'BÀN', check: 'Bill bàn', send: 'Lần gửi', guests: 'khách', server: 'PV', reason: 'Lý do', by: 'Huỷ', ok: 'Duyệt', items: 'món', sentAt: 'gửi lúc', still: 'Món đang làm ra bàn mới:', prebill: 'PHIẾU TẠM TÍNH', printed: 'in lần', total: 'TỔNG', notReceipt: 'CHƯA PHẢI HOÁ ĐƠN', cashier: 'TN', taken: 'Đã trừ khỏi bill', left: 'Bill còn', voidNot: '(Không phải hoá đơn)' },
  en: { FIRE: 'FIRE HELD DISHES', NEW: 'NEW ORDER', VOID: '*** CANCEL ***', MOVE: 'TABLE MOVED', table: 'TABLE', check: 'Check', send: 'Send', guests: 'guests', server: 'Server', reason: 'Reason', by: 'By', ok: 'Approved', items: 'items', sentAt: 'sent', still: 'Now cooking for the new table:', prebill: 'GUEST CHECK', printed: 'print', total: 'TOTAL', notReceipt: 'NOT A RECEIPT', cashier: 'Cashier', taken: 'Taken off the bill', left: 'Bill now', voidNot: '(Not a receipt)' },
};

const center = (t: string) => {
  const s = t.slice(0, W);
  const pad = Math.max(0, Math.floor((W - s.length) / 2));
  return ' '.repeat(pad) + s;
};
const rule = () => '-'.repeat(W);
const wrap = (t: string, indent = '') => {
  const out: string[] = [];
  let line = '';
  for (const word of t.split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + word).trim().length > W - indent.length) { if (line) out.push(indent + line); line = word; } else line = (line + ' ' + word).trim();
  }
  if (line) out.push(indent + line);
  return out;
};
const twoCol = (left: string, right: string) => {
  const room = W - right.length - 1;
  const l = left.length > room ? left.slice(0, room) : left;
  return l + ' '.repeat(Math.max(1, W - l.length - right.length)) + right;
};

export interface TicketInput {
  kind: 'NEW' | 'FIRE' | 'VOID' | 'MOVE';
  lang: Lang;
  stationName: string;
  tables: string;
  /** A to-go bill: print its label without "TABLE". */
  takeaway?: boolean;
  checkNumber: number;
  batch?: number | null;
  guests?: number | null;
  server?: string | null;
  at: string;
  lines: { quantity: number; name: string; note?: string | null; options?: string[] | null; sentAt?: string | null }[];
  reason?: string | null;
  by?: string | null;
  approver?: string | null;
  fromTables?: string | null;
  /** rt354: on a cancel ticket — what the table's bill comes to now ("358.000 đ"). */
  billLeft?: string | null;
}

/** A kitchen / bar ticket: big table name, quantities first, notes indented. */
export function ticketText(t: TicketInput): string {
  const w = L[t.lang];
  const out: string[] = [];
  out.push(center(`${t.stationName.toUpperCase()} · ${w[t.kind]}`));
  if (t.kind === 'MOVE') out.push(center(`${t.fromTables ?? ''} -> ${t.tables}`));
  else out.push(center(tableName(t.tables, t.takeaway, w.table)));
  out.push(`${w.check} #${t.checkNumber}${(t.kind === 'NEW' || t.kind === 'FIRE') && t.batch ? ` · ${w.send} ${t.batch}` : ''}`);
  const who = [t.guests ? `${t.guests} ${w.guests}` : '', t.server ? `${w.server}: ${t.server}` : ''].filter(Boolean).join(' · ');
  if (who) out.push(who);
  out.push(t.at);
  out.push(rule());
  if (t.kind === 'MOVE') out.push(...wrap(w.still));
  for (const l of t.lines) {
    // rt354: a cancelled dish is printed with a minus, so nobody reads the slip as a bill for it.
    out.push(...wrap(`${t.kind === 'VOID' ? '-' : ''}${l.quantity} x ${l.name}`));
    for (const o of l.options ?? []) out.push(...wrap(`+ ${o}`, '    '));
    if (l.note) out.push(...wrap(`- ${l.note}`, '    '));
    if (t.kind === 'VOID' && l.sentAt) out.push(`    (${w.sentAt} ${l.sentAt})`);
  }
  out.push(rule());
  if (t.kind === 'VOID') {
    if (t.reason) out.push(...wrap(`${w.reason}: ${t.reason}`));
    const by = [t.by ? `${w.by}: ${t.by}` : '', t.approver ? `${w.ok}: ${t.approver}` : ''].filter(Boolean).join(' · ');
    if (by) out.push(...wrap(by));
    out.push(wrap(w.taken)[0]);
    if (t.billLeft) out.push(twoCol(`${w.left}:`, t.billLeft));
    out.push(center(w.voidNot));
  } else {
    out.push(center(`${t.lines.reduce((s, l) => s + l.quantity, 0)} ${w.items}`));
  }
  return out.join('\n') + '\n\n\n';
}

export interface PrebillInput {
  lang: Lang;
  business: string;
  address?: string | null;
  phone?: string | null;
  tables: string;
  takeaway?: boolean;
  checkNumber: number;
  count: number;
  at: string;
  cashier?: string | null;
  /** Guests at the table and who serves it, printed under the table. */
  guests?: number | null;
  /** rt292: the tables' area ("Sân vườn") and when the guests sat down ("15:20"). */
  area?: string | null;
  openedAt?: string | null;
  /** rt298: a discount given on the open bill (with its reason), already off totalCents. */
  manual?: { cents: number; note: string | null } | null;
  server?: string | null;
  lines: { quantity: number; name: string; amountCents: number; options?: string[] | null }[];
  /** Phí phục vụ, already in totalCents. */
  serviceCents?: number;
  /** The dishes alone, when a surcharge or discount sits between them and the total. */
  subtotalCents?: number;
  /** The day's surcharge / discount (already in totalCents). */
  surcharge?: { name: string; percent: number; cents: number } | null;
  promo?: { name: string; percent: number; cents: number } | null;
  servicePercent?: number;
  /** VAT printed as "included" (or as added, when the till adds it). */
  vatPercent?: number;
  vatCents?: number;
  vatIncluded?: boolean;
  /** A VietQR for the exact amount (the till prints it as a link/code line). */
  payCode?: string | null;
  /** The VietQR to print (exact amount + bill code), with the account it pays. */
  payQr?: { line: string; bank: string; name: string; code: string } | null;
  totalCents: number;
  money: (cents: number) => string;
  footer?: string | null;
}

/** The guest check printed before paying (tạm tính). Says plainly it is not the receipt. */
export function prebillText(p: PrebillInput): string {
  const w = L[p.lang];
  const vi = p.lang === 'vi';
  const out: string[] = [];
  // rt295: laid out as the approved mockup — the shop; the table in a box with
  // the title beside it; times and people on two-sided lines; the dishes in
  // columns; the totals; the QR with the transfer details beside it.
  const num = (c: number) => p.money(c).replace(/\s*đ$/, '');
  out.push(center(p.business.toUpperCase()));
  if (p.address) out.push(...wrap(`${vi ? 'ĐC' : 'Addr'}: ${p.address}`).map(center));
  if (p.phone) out.push(center(`${vi ? 'ĐT' : 'Tel'}: ${p.phone}`));
  out.push(headLine(tableName(p.tables, p.takeaway, w.table), [w.prebill, [`Bill #${p.checkNumber}`, p.guests ? `${p.guests} ${w.guests}` : ''].filter(Boolean).join(' · '), p.takeaway ? '' : p.area ?? '']));
  // A reprint says so loudly: a second guest check for a lower amount is how money goes missing.
  if (p.count > 1) out.push(center(vi ? `*** IN LẠI LẦN ${p.count} ***` : `*** REPRINT ${p.count} ***`));
  out.push(cells([p.openedAt ? `${vi ? 'Giờ vào' : 'In'}: ${p.openedAt}` : '', `${vi ? 'Giờ in' : 'Printed'}: ${p.at}`]));
  if (p.server || p.cashier) out.push(cells([p.server ? `${vi ? 'Phục vụ' : 'Server'}: ${p.server}` : '', p.cashier ? `${vi ? 'Thu ngân' : 'Cashier'}: ${p.cashier}` : '']));
  // rt352: the dishes in a ruled table (Mặt hàng | SL | ĐVT | Giá | T tiền), as on the paid bill.
  out.push(grid(vi ? ['Mặt hàng', 'SL', 'ĐVT', 'Giá', 'T tiền'] : ['Item', 'Qty', 'Unit', 'Price', 'Amount'], true));
  for (const l of p.lines) {
    const opts = (l.options ?? []).filter(Boolean);
    out.push(grid([opts.length ? `${l.name} (${opts.join(', ')})` : l.name, String(l.quantity), dishUnit(l.name, p.lang), num(Math.round(l.amountCents / Math.max(1, l.quantity))), num(l.amountCents)]));
  }
  out.push(cells([vi ? 'Tổng tiền hàng:' : 'Items:', num(p.subtotalCents ?? (p.totalCents - (p.serviceCents ?? 0)))]));
  if (p.serviceCents) out.push(cells([`${vi ? 'Phí phục vụ' : 'Service charge'} ${p.servicePercent ?? ''}%:`, num(p.serviceCents)]));
  if (p.surcharge?.cents) out.push(cells([`${p.surcharge.name} +${p.surcharge.percent}%:`, num(p.surcharge.cents)]));
  const dw = vi ? 'Chiết khấu' : 'Discount';
  if (p.promo?.cents) out.push(cells([`${dw} (${p.promo.name} ${p.promo.percent}%):`, `-${num(p.promo.cents)}`]));
  if (p.manual?.cents) out.push(cells([p.manual.note ? `${dw} (${p.manual.note}):` : `${p.promo?.cents ? (vi ? 'Giảm thêm' : 'Extra discount') : dw}:`, `-${num(p.manual.cents)}`]));
  if (!p.promo?.cents && !p.manual?.cents) out.push(cells([`${dw}:`, '0']));
  if (p.vatPercent && p.vatCents) out.push(cells([p.vatIncluded === false ? `VAT ${p.vatPercent}%:` : `${vi ? 'Đã gồm VAT' : 'Incl. VAT'} ${p.vatPercent}%:`, num(p.vatCents)]));
  out.push(cells([vi ? 'Tổng cộng:' : 'Total:', num(p.totalCents)], true));
  out.push(rule());
  if (p.payQr) {
    out.push(p.payQr.line);
    out.push(`[[QRTEXT:${[vi ? 'Quét mã để chuyển khoản' : 'Scan to pay by transfer', `${vi ? 'Số tiền' : 'Amount'}: ${p.money(p.totalCents)}`, `${vi ? 'Nội dung' : 'Reference'}: ${p.payQr.code}`, p.payQr.bank, p.payQr.name].filter(Boolean).map((x) => String(x).replace(/[\t\n]+/g, ' ')).join('\t')}]]`);
  } else if (p.payCode) out.push(...wrap(`${vi ? 'Chuyển khoản ghi nội dung' : 'Bank transfer reference'}: ${p.payCode}`));
  out.push('');
  // Two short lines, so both print centred.
  out.push(center(vi ? 'Quý khách vui lòng kiểm tra' : 'Please check the dishes'), center(vi ? 'món trước khi thanh toán' : 'before paying'));
  if (p.footer) out.push(...wrap(p.footer).map(center));
  out.push(center(vi ? '(Chưa phải hoá đơn)' : '(Not a receipt)'));
  return out.join('\n') + '\n\n\n';
}

/** rt352: a dish line in a ruled table — "[[GRID:name<TAB>qty<TAB>unit<TAB>price<TAB>amount]]" ('!' = the header). */
export function grid(values: string[], head = false): string {
  return `[[GRID${head ? '!' : ''}:${values.map((v) => String(v ?? '').replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

/**
 * rt352: the unit (ĐVT) printed beside a dish, read from its name: cans and
 * bottles for drinks sold that way, a glass for drinks made at the bar, a
 * portion for everything else. The web's receipt.ts dishUnit is the same.
 */
export function dishUnit(name: string, lang: Lang = 'vi'): string {
  const vi = lang === 'vi';
  const words = String(name ?? '').toLowerCase().normalize('NFC').split(/[\s,.()/+-]+/).filter(Boolean);
  const head = words.slice(0, 2).join(' ');
  const has = (w: string) => words.includes(w);
  const starts = (...xs: string[]) => xs.some((x) => head === x || head.startsWith(`${x} `) || words[0] === x);
  if (!words.length || starts('phí', 'service')) return '';
  if (has('lon') || has('can')) return vi ? 'Lon' : 'Can';
  if (has('chai') || has('bottle')) return vi ? 'Chai' : 'Btl';
  if (starts('bia', 'beer', 'coca', 'pepsi', '7up', 'sting', 'redbull', 'red bull', 'revive', 'sprite', 'fanta', 'tiger', 'heineken', 'saigon', 'larue', 'budweiser', 'nước ngọt', 'nuoc ngot')) return vi ? 'Lon' : 'Can';
  if (starts('rượu', 'ruou', 'vang', 'wine', 'whisky', 'vodka', 'soju', 'sake', 'nước suối', 'nuoc suoi', 'lavie', 'aquafina')) return vi ? 'Chai' : 'Btl';
  if (starts('trà', 'tra', 'cà phê', 'ca phe', 'cafe', 'coffee', 'tea', 'sinh tố', 'sinh to', 'nước', 'nuoc', 'juice', 'smoothie', 'sữa', 'sua', 'latte', 'cacao', 'matcha', 'soda', 'chanh', 'ly', 'đá')) return vi ? 'Ly' : 'Glass';
  return vi ? 'Phần' : 'Srv';
}

/**
 * rt293: a line in columns for the printer — "[[ROW:a<TAB>b]]" (label and
 * value) or four cells (dish, price, qty, amount); `bold` for the header and
 * the total. The printer lines the columns up (print-devices.logic ROW_LINE).
 */
export function cells(values: string[], bold = false): string {
  return `[[ROW${bold ? '!' : ''}:${values.map((v) => String(v ?? '').replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

/** rt295: "BÀN 3" — once, even when the table is already named "Bàn 3". */
export function tableName(tables: string, takeaway: boolean | undefined, word: string): string {
  const t = tables.trim();
  return (takeaway || /^(bàn|ban|table)\b/i.test(t) ? t : `${word} ${t}`).toUpperCase();
}

/** rt295: the boxed table with the title lines beside it (print-devices.logic HEAD_LINE). */
export function headLine(box: string, lines: string[]): string {
  return `[[HEAD:${[box, ...lines.filter(Boolean)].map((v) => String(v).replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

/** rt292: "BÀN 05 · SÂN VƯỜN", on a second line when it does not fit. */
function tableHead(table: string, area: string | null): string[] {
  const t = table.toUpperCase();
  const a = (area ?? '').trim().toUpperCase();
  if (!a) return wrap(t).map(center);
  const one = `${t} · ${a}`;
  return one.length <= W ? [center(one)] : [...wrap(t).map(center), ...wrap(a).map(center)];
}

/** rt292: "Phục vụ: Lan · Thu ngân: Minh" — one line when it fits, else two. */
export function peopleLines(server: string | null, cashier: string | null, lang: Lang, width = W): string[] {
  const vi = lang === 'vi';
  const parts = [server ? `${vi ? 'Phục vụ' : 'Server'}: ${server}` : '', cashier ? `${vi ? 'Thu ngân' : 'Cashier'}: ${cashier}` : ''].filter(Boolean);
  if (!parts.length) return [];
  const one = parts.join(' · ');
  const c = (t: string) => ' '.repeat(Math.max(0, Math.floor((width - t.length) / 2))) + t.slice(0, width);
  return one.length <= width ? [c(one)] : parts.map(c);
}

/** rt292: one area when every table of the bill is in the same one. */
export function areaOf(tableIds: string[], areas: Map<string, string | null>): string | null {
  const set = new Set(tableIds.map((id) => (areas.get(id) ?? '').trim()));
  if (set.size !== 1) return null;
  const [a] = [...set];
  return a || null;
}

/** rt292: "15:20" in the restaurant's own time. */
export function hmText(d: Date, tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

/** rt352: "07/12/2026" in the restaurant's own time (Ngày on the paid bill). */
export function dmyText(d: Date, tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  } catch {
    const x = d.toISOString();
    return `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`;
  }
}

/** A dish line with its amount on the right; a long name wraps and the amount sits on its last line. */
function itemLines(text: string, amount: string): string[] {
  if (text.length + amount.length + 1 <= W) return [twoCol(text, amount)];
  const room = W - amount.length - 1;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > (lines.length ? room - 4 : room) && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines.map((l, i) => {
    const t = i === 0 ? l : `    ${l}`;
    return i === lines.length - 1 ? twoCol(t, amount) : t;
  });
}

/** "415.000 ₫" / "$12.50": the restaurant's own currency, no fractions for the đồng. */
export function moneyText(cents: number, currency: string | null | undefined): string {
  const code = String(currency || 'USD').toUpperCase();
  if (code === 'VND') return `${Math.round(cents).toLocaleString('vi-VN')} đ`;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${code}`;
  }
}

/** "22/10 19:24" in the restaurant's own time zone. */
export function clockText(d: Date, tz: string | null | undefined, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      timeZone: tz || 'UTC', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: lang !== 'vi',
    }).format(d);
  } catch {
    return d.toISOString().slice(5, 16).replace('T', ' ');
  }
}

/** Table names for a bill on one or more tables: "A7 + A8". */
export function tablesLabel(ids: string[], names: Map<string, string>): string {
  return ids.map((id) => names.get(id) ?? '?').join(' + ');
}

// ------------------------------------------------------------ dish options --

export interface OptionChoice { id: string; name: string; priceCents: number }
export interface OptionGroup { id: string; name: string; required: boolean; max: number; choices: OptionChoice[] }
export interface ChosenOption { group: string; name: string; priceCents: number }

const OID = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * The owner's option groups for a dish ("Cỡ tô: thường / lớn +15k", "Thêm:
 * trứng +10k, quẩy +5k"), made safe: named groups with named choices, no
 * negative prices, at most 8 groups of 20 choices, ids kept or made up.
 */
export function cleanOptionGroups(raw: unknown): OptionGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: OptionGroup[] = [];
  raw.slice(0, 8).forEach((g, gi) => {
    const o = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>;
    const name = String(o.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return;
    const choices: OptionChoice[] = [];
    (Array.isArray(o.choices) ? o.choices : []).slice(0, 20).forEach((c, ci) => {
      const x = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      const cn = String(x.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!cn) return;
      const price = Math.round(Number(x.priceCents ?? 0));
      const id = OID.test(String(x.id ?? '')) ? String(x.id) : `c${gi}_${ci}`;
      if (choices.some((y) => y.id === id)) return;
      choices.push({ id, name: cn, priceCents: Number.isFinite(price) && price > 0 ? Math.min(price, 100_000_000) : 0 });
    });
    if (!choices.length) return;
    const id = OID.test(String(o.id ?? '')) ? String(o.id) : `g${gi}`;
    if (out.some((y) => y.id === id)) return;
    const max = Math.round(Number(o.max ?? 1));
    out.push({ id, name, required: o.required === true, max: Number.isFinite(max) && max >= 1 ? Math.min(max, choices.length) : 1, choices });
  });
  return out;
}

/**
 * What the server picked, checked against the dish's groups: every required
 * group answered, no group over its maximum, nothing invented. Throws a code
 * the till turns into words.
 */
export function pickOptions(groups: OptionGroup[], picks: unknown): { chosen: ChosenOption[]; extraCents: number } {
  const list = Array.isArray(picks) ? picks : [];
  const byGroup = new Map<string, string[]>();
  for (const p of list) {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const gid = String(o.groupId ?? '');
    const ids = Array.isArray(o.choiceIds) ? o.choiceIds.map((x) => String(x)) : [];
    byGroup.set(gid, [...new Set([...(byGroup.get(gid) ?? []), ...ids])]);
  }
  for (const gid of byGroup.keys()) if (!groups.some((g) => g.id === gid)) throw new Error('OPTION_UNKNOWN');
  const chosen: ChosenOption[] = [];
  for (const g of groups) {
    const ids = byGroup.get(g.id) ?? [];
    if (g.required && ids.length === 0) throw new Error(`OPTION_REQUIRED:${g.name}`);
    if (ids.length > g.max) throw new Error(`OPTION_TOO_MANY:${g.name}`);
    for (const id of ids) {
      const c = g.choices.find((x) => x.id === id);
      if (!c) throw new Error('OPTION_UNKNOWN');
      chosen.push({ group: g.name, name: c.name, priceCents: c.priceCents });
    }
  }
  return { chosen, extraCents: chosen.reduce((s, c) => s + c.priceCents, 0) };
}

/** Chosen options as stored on a line, read back safely. */
export function chosenOf(raw: unknown): ChosenOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>)
    .filter((x) => typeof x.name === 'string' && x.name)
    .map((x) => ({ group: String(x.group ?? ''), name: String(x.name), priceCents: Math.max(0, Math.round(Number(x.priceCents) || 0)) }));
}

export const optionsKey = (c: ChosenOption[]) => c.map((x) => `${x.group}:${x.name}`).join('|');

// ---------------------------------------------------------------- sold out --

/** YYYY-MM-DD of an instant in the restaurant's own time zone. */
export function dayIn(d: Date, tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Sold out now? With the daily reset a dish marked yesterday is back today. */
export function soldOutNow(soldOutAt: Date | null | undefined, reset: boolean, tz: string | null | undefined, now: Date = new Date()): boolean {
  if (!soldOutAt) return false;
  if (!reset) return true;
  return dayIn(soldOutAt, tz) === dayIn(now, tz);
}

/** What a bill is called on screens and tickets: its tables, or "Mang về #12". */
export function checkLabel(tableIds: string[], names: Map<string, string>, number: number, lang: Lang): string {
  return tableIds.length ? tablesLabel(tableIds, names) : `${lang === 'vi' ? 'Mang về' : 'To go'} #${number}`;
}

// ------------------------------------------------------- money on the bill --

/** Phí phục vụ on the dishes, rounded to the currency (whole đồng). */
export function serviceChargeOf(subtotalCents: number, percent: number): number {
  return percent > 0 ? Math.round((subtotalCents * percent) / 100) : 0;
}

/** The VAT inside a VAT-inclusive total (8% of 108 → 8). */
export function vatInside(totalCents: number, percent: number): number {
  return percent > 0 ? Math.round((totalCents * percent) / (100 + percent)) : 0;
}

// -------------------------------------------------- VietQR and the bank feed --

/** The code a guest types (or the QR fills in) as the transfer description: LM + bill number. */
export const payCodeOf = (checkNumber: number) => `LM${checkNumber}`;

/** The bill number in a bank transfer's description, wherever the bank put it. */
export function payCodeIn(text: string | null | undefined): number | null {
  const m = /(?:^|[^A-Z0-9])LM\s?(\d{1,7})(?![0-9])/i.exec(String(text ?? '').toUpperCase());
  return m ? Number(m[1]) : null;
}

/** A VietQR image (napas 247 via img.vietqr.io) with the exact amount and bill code. */
export function vietQrUrl(bank: RestaurantSettings['bank'], amount: number, code: string): string | null {
  if (!bank) return null;
  const q = new URLSearchParams({ amount: String(Math.max(0, Math.round(amount))), addInfo: code, ...(bank.accountName ? { accountName: bank.accountName } : {}) });
  return `https://img.vietqr.io/image/${bank.bin}-${bank.accountNo}-compact2.png?${q.toString()}`;
}

export interface BankCredit { id: string; amount: number; description: string; accountNo: string | null; at: string | null }

/**
 * Money IN from a bank-feed webhook, in one shape. SePay sends one transfer
 * per call ({ id, transferType: "in", transferAmount, content }); Casso's
 * classic webhook sends a batch ({ data: [{ id|tid, amount, description }] }).
 * Outgoing transfers and junk are dropped.
 */
export function bankCredits(body: unknown): BankCredit[] {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const out: BankCredit[] = [];
  const add = (id: unknown, amount: unknown, desc: unknown, acct: unknown, at: unknown) => {
    const a = Math.round(Number(amount));
    const i = String(id ?? '').trim();
    if (!i || !Number.isFinite(a) || a <= 0) return;
    out.push({ id: i.slice(0, 80), amount: a, description: String(desc ?? '').slice(0, 500), accountNo: acct ? String(acct).slice(0, 40) : null, at: at ? String(at).slice(0, 40) : null });
  };
  if ('transferAmount' in b || 'transferType' in b) {
    if (String(b.transferType ?? 'in').toLowerCase() === 'in') add(b.id, b.transferAmount, b.content ?? b.description, b.accountNumber, b.transactionDate);
  } else if (Array.isArray(b.data)) {
    for (const d of b.data.slice(0, 50)) {
      const x = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
      add(x.id ?? x.tid, x.amount, x.description, x.bank_sub_acc_id ?? x.subAccId, x.when);
    }
  }
  return out;
}

// --------------------------------------------------------- guest QR orders --

/** A guest's basket from the table QR: known shape, sane sizes, never a price. */
export function cleanGuestOrder(raw: unknown): { menuItemId: string; quantity: number; note: string | null; options: unknown }[] {
  if (!Array.isArray(raw)) return [];
  const out: { menuItemId: string; quantity: number; note: string | null; options: unknown }[] = [];
  for (const r of raw.slice(0, 30)) {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const id = String(o.menuItemId ?? '').trim();
    const n = qty(o.quantity ?? 1);
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(id) || !n) continue;
    out.push({ menuItemId: id, quantity: Math.min(n, 20), note: cleanNote(o.note), options: Array.isArray(o.options) ? o.options.slice(0, 8) : [] });
  }
  return out;
}

export const CALL_REASONS = ['staff', 'bill', 'water', 'cutlery'] as const;
export type CallReason = typeof CALL_REASONS[number];


// ------------------------------------------------------------ price rules --

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Whatever was stored or sent, as at most 30 well-formed rules. */
export function cleanPriceRules(raw: unknown): PriceRule[] {
  if (!Array.isArray(raw)) return [];
  const out: PriceRule[] = [];
  for (const x of raw.slice(0, 30)) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const kind = o.kind === 'surcharge' ? 'surcharge' : o.kind === 'discount' ? 'discount' : null;
    const name = String(o.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const percent = Math.round(Number(o.percent) * 10) / 10;
    let from = String(o.from ?? '').trim();
    let to = String(o.to ?? '').trim() || from;
    if (!kind || !name || !YMD.test(from) || !YMD.test(to)) continue;
    if (!Number.isFinite(percent) || percent <= 0 || percent > (kind === 'discount' ? 100 : 50)) continue;
    if (to < from) [from, to] = [to, from];
    const id = /^[A-Za-z0-9_-]{4,40}$/.test(String(o.id ?? '')) ? String(o.id) : `r${out.length + 1}${from.replace(/-/g, '')}`;
    out.push({ id, kind, name, percent, from, to, on: o.on !== false });
  }
  return out;
}

/** The salon-local calendar day of an instant, YYYY-MM-DD. */
export function ymdIn(tz: string, at: Date = new Date()): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}

/** The rule of each kind in force that day; when two overlap, the larger one (they never stack). */
export function rulesOn(rules: PriceRule[] | undefined, ymd: string): { discount: PriceRule | null; surcharge: PriceRule | null } {
  const live = (rules ?? []).filter((r) => r.on && r.from <= ymd && ymd <= r.to);
  const top = (k: PriceRule['kind']) => live.filter((r) => r.kind === k).sort((a, b) => b.percent - a.percent)[0] ?? null;
  return { discount: top('discount'), surcharge: top('surcharge') };
}

export interface BillParts {
  serviceCents: number;
  surcharge: { name: string; percent: number; cents: number } | null;
  promo: { name: string; percent: number; cents: number } | null;
  /** Dishes + service + surcharge − promo: what the guest pays (before a manual discount). */
  billCents: number;
}

/**
 * One bill, the same everywhere (screen, guest check, payment): the service
 * charge, the day's surcharge and the day's discount are each a % of the
 * dishes, never of each other.
 */
export function billOf(subtotalCents: number, settings: Pick<RestaurantSettings, 'serviceChargePercent' | 'priceRules'>, ymd: string): BillParts {
  const sub = Math.max(0, Math.round(subtotalCents));
  const serviceCents = serviceChargeOf(sub, settings.serviceChargePercent);
  const on = rulesOn(settings.priceRules, ymd);
  const part = (r: PriceRule | null) => (r && sub > 0 ? { name: r.name, percent: r.percent, cents: Math.round((sub * r.percent) / 100) } : null);
  const surcharge = part(on.surcharge);
  const promo = part(on.discount);
  const billCents = Math.max(0, sub + serviceCents + (surcharge?.cents ?? 0) - (promo?.cents ?? 0));
  return { serviceCents, surcharge, promo, billCents };
}
