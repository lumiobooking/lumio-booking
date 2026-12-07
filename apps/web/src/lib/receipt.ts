/**
 * The printed bill — one builder for every place that prints one (the till
 * after a sale, "In lại", the Orders screen), shaped by the owner's design
 * (Settings → Hoá đơn in).
 *
 * Two outputs from the same data:
 *   - text, for the reception thermal printer (32 or 48 characters wide);
 *   - HTML, for printing from the phone / iPad / computer.
 *
 * What the owner can NOT remove: the salon's name, address and phone at the
 * top. A receipt that does not say who issued it is not a receipt. The owner
 * may reword them for paper; when they leave a line empty the salon profile
 * fills it.
 *
 * Pure (no React, no fetch) so it is tested directly in receipt.spec.ts —
 * except printHtml at the bottom, which only hands a built page to the printer.
 */
import { slipRows } from './slip-rows';

export interface ReceiptDesign {
  title: string;
  language: 'en' | 'vi';
  paper: '58' | '80';
  fontSize: 'normal' | 'large';
  showLogo: boolean;
  nameOverride: string;
  addressOverride: string;
  phoneOverride: string;
  headerNote: string;
  showWebsite: boolean;
  showOrderNumber: boolean;
  showDateTime: boolean;
  showCustomer: boolean;
  showTechnician: boolean;
  showLineTips: boolean;
  showSavings: boolean;
  showPayments: boolean;
  showBookingQr: boolean;
  footer: string;
  /** Copies printed at the counter: '2' = liên 1 for the customer, liên 2 kept by the shop. */
  copies: '1' | '2';
}

export const DEFAULT_RECEIPT_DESIGN: ReceiptDesign = {
  title: '', language: 'en', paper: '80', fontSize: 'normal', showLogo: true,
  nameOverride: '', addressOverride: '', phoneOverride: '', headerNote: '',
  showWebsite: true, showOrderNumber: true, showDateTime: true, showCustomer: true,
  showTechnician: true, showLineTips: true, showSavings: true, showPayments: true,
  showBookingQr: false, footer: '', copies: '1',
};

export interface ReceiptShop { name: string; address: string; phone: string; website: string; logoUrl: string; bookingSlug?: string }
export interface ReceiptProfile { shop: ReceiptShop; design: ReceiptDesign }

export interface ReceiptLine {
  qty: number;
  name: string;
  amountCents: number;
  /** Before the line's own discount, when it had one. */
  origAmountCents?: number;
  discountPercent?: number;
  /** The sale was an amount off: print the money saved instead of a percent. */
  offIsAmount?: boolean;
  isAddon?: boolean;
  tech?: string | null;
  tipCents?: number;
  /** On a party's bill: whose line this is. Lines are printed person by person with a subtotal each. */
  guest?: string | null;
}

export interface ReceiptData {
  orderNumber: string | number;
  /** Already formatted in the salon's timezone. */
  when: string;
  customer?: string | null;
  voided?: boolean;
  lines: ReceiptLine[];
  subtotal: number;
  discount?: number;
  tax?: number;
  tip?: number;
  cardFee?: number;
  cardFeePct?: number;
  savings?: number;
  total: number;
  /** Method keys (CASH, CARD, TRANSFER, GIFT, VIETQR…) or a ready label. */
  paid?: { method: string; cents: number }[];
  change?: number;
  feedbackLink?: string | null;
  bookingUrl?: string | null;
  /** rt292: a restaurant bill — the table, the people and the times. */
  table?: ReceiptTable | null;
  /** rt292: under the discount line: what it was and who gave it. */
  discountNote?: string | null;
  /** rt292: the bank transfer's reference, under the transfer line. */
  payCode?: string | null;
}

export interface ReceiptTable {
  /** "Bàn 05" / "Mang về #12". */
  label: string;
  area?: string | null;
  checkNumber: number;
  guests?: number | null;
  /** "15:20" / "17:05". */
  openedAt?: string | null;
  closedAt?: string | null;
  server?: string | null;
  cashier?: string | null;
  /** rt352: "07/12/2026" — the day on the bill (Ngày). */
  date?: string | null;
  /** rt352: "17:06" — when this paper came out (In lúc). */
  printedAt?: string | null;
}

type Money = (cents: number) => string;

const LABELS = {
  en: {
    title: 'RECEIPT', order: 'Order', customer: 'Customer', subtotal: 'Subtotal', discount: 'Discount', tax: 'Tax',
    tip: 'Tip', cardFee: 'Card fee', saved: 'You saved', total: 'TOTAL', paid: 'Paid', change: 'Change', addon: 'add-on',
    voided: 'VOID', feedback: 'How was your visit?', feedbackCta: 'Scan to tell us', book: 'Book your next visit', thanks: 'Thank you!',
    phone: 'Tel', guestTotal: 'Subtotal for',
    methods: { CASH: 'Cash', CARD: 'Card', TRANSFER: 'Transfer', GIFT: 'Gift card', GIFT_CARD: 'Gift card', DEPOSIT: 'Deposit (paid online)', VIETQR: 'VietQR', MOMO: 'MoMo', ZALOPAY: 'ZaloPay', CHECK: 'Check', OTHER: 'Other' } as Record<string, string>,
  },
  vi: {
    title: 'HOÁ ĐƠN', order: 'Số', customer: 'Khách', subtotal: 'Tạm tính', discount: 'Giảm giá', tax: 'Thuế',
    tip: 'Tip', cardFee: 'Phí thẻ', saved: 'Tiết kiệm', total: 'TỔNG CỘNG', paid: 'Đã trả', change: 'Tiền thối', addon: 'thêm',
    voided: 'ĐÃ HUỶ', feedback: 'Dịch vụ hôm nay thế nào?', feedbackCta: 'Quét để góp ý', book: 'Đặt lịch lần sau', thanks: 'Cảm ơn quý khách!',
    phone: 'ĐT', guestTotal: 'Tạm tính của',
    methods: { CASH: 'Tiền mặt', CARD: 'Thẻ', TRANSFER: 'Chuyển khoản', GIFT: 'Thẻ quà tặng', GIFT_CARD: 'Thẻ quà tặng', DEPOSIT: 'Tiền cọc (đã trả online)', VIETQR: 'VietQR', MOMO: 'MoMo', ZALOPAY: 'ZaloPay', CHECK: 'Séc', OTHER: 'Khác' } as Record<string, string>,
  },
};

export function receiptLabels(lang: 'en' | 'vi') { return LABELS[lang] ?? LABELS.en; }

/** A design from settings, completed with defaults (old salons have none). */
export function withDefaults(d: Partial<ReceiptDesign> | null | undefined): ReceiptDesign {
  return { ...DEFAULT_RECEIPT_DESIGN, ...(d ?? {}) };
}

/**
 * The bill as the counter printer prints it: once, or twice — liên 1 for the
 * customer, liên 2 kept by the shop — each copy saying which it is at the
 * bottom. Only the first copy opens the cash drawer (the caller decides).
 */
export function receiptCopies(text: string, design0: Partial<ReceiptDesign> | null | undefined, shopCopyExtra?: string | null): string[] {
  const d = withDefaults(design0);
  if (d.copies !== '2') return [text];
  const W = d.paper === '58' ? 32 : 48;
  const vi = d.language === 'vi';
  const centre = (s: string) => ' '.repeat(Math.max(0, Math.floor((W - s.length) / 2))) + s;
  const body = text.replace(/\n+$/, '');
  const tags = vi ? ['Liên 1 · Giao khách hàng', 'Liên 2 · Lưu tại quầy'] : ['Copy 1 · Customer', 'Copy 2 · Merchant'];
  // rt292: what the shop keeps (liên 2) also carries the control block; the guest's copy never does.
  const extra = String(shopCopyExtra ?? '').replace(/\n+$/, '');
  return tags.map((t, i) => `${body}${i === 1 && extra ? `\n${extra}` : ''}\n${centre(t)}\n`);
}

/** The three lines a bill must carry, as this salon prints them. */
export function receiptHeader(shop: ReceiptShop, design: ReceiptDesign): { name: string; address: string; phone: string } {
  return {
    name: design.nameOverride.trim() || shop.name.trim(),
    address: design.addressOverride.trim() || shop.address.trim(),
    phone: design.phoneOverride.trim() || shop.phone.trim(),
  };
}

/** What the header is still missing — the editor warns about these. */
export function missingHeader(shop: ReceiptShop, design: ReceiptDesign): ('name' | 'address' | 'phone')[] {
  const h = receiptHeader(shop, design);
  return (['name', 'address', 'phone'] as const).filter((k) => !h[k]);
}

const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function methodLabel(m: string, lang: 'en' | 'vi'): string {
  return LABELS[lang].methods[m.toUpperCase()] ?? m;
}

// ------------------------------------------------------------------ text

/** Word-wrap one line to the paper width. */
export function wrap(s: string, w: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of s.split(/\s+/).filter(Boolean)) {
    if (word.length > w) { if (cur) { out.push(cur); cur = ''; } for (let i = 0; i < word.length; i += w) out.push(word.slice(i, i + w)); continue; }
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= w) cur += ' ' + word;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  return out;
}

const BANK_METHODS = new Set(['TRANSFER', 'VIETQR', 'MOMO', 'ZALOPAY']);
const centreIn = (t: string, w: number) => ' '.repeat(Math.max(0, Math.floor((w - t.length) / 2))) + t;

/** rt292: "BÀN 05 · SÂN VƯỜN" then "4 khách · Vào 15:20 · Ra 17:05". */
export function tableLines(tb: ReceiptTable, lang: 'en' | 'vi', w: number): string[] {
  const vi = lang === 'vi';
  const head = [tb.label, tb.area ?? ''].map((x) => x.trim()).filter(Boolean).join(' · ').toUpperCase();
  const when = [tb.guests ? `${tb.guests} ${vi ? 'khách' : tb.guests === 1 ? 'guest' : 'guests'}` : '', tb.openedAt ? `${vi ? 'Vào' : 'In'} ${tb.openedAt}` : '', tb.closedAt ? `${vi ? 'Ra' : 'Out'} ${tb.closedAt}` : ''].filter(Boolean).join(' · ');
  return [...wrap(head, w), ...(when ? wrap(when, w) : [])].map((t) => centreIn(t, w));
}

/** rt292: "Phục vụ: Lan · Thu ngân: Minh" — one line when it fits. */
export function peopleOf(tb: ReceiptTable, lang: 'en' | 'vi', w: number): string[] {
  const vi = lang === 'vi';
  const parts = [tb.server ? `${vi ? 'Phục vụ' : 'Server'}: ${tb.server}` : '', tb.cashier ? `${vi ? 'Thu ngân' : 'Cashier'}: ${tb.cashier}` : ''].filter(Boolean);
  if (!parts.length) return [];
  const one = parts.join(' · ');
  return (one.length <= w ? [one] : parts.flatMap((p) => wrap(p, w))).map((t) => centreIn(t, w));
}

/**
 * rt293: a line in columns for the printer — "[[ROW:a<TAB>b]]" (label | value)
 * or four cells (dish | price | qty | amount). The print agent lines the
 * columns up; the on-screen copy reads the same marker (slip-rows.ts).
 */
export function cells(values: string[], bold = false): string {
  return `[[ROW${bold ? '!' : ''}:${values.map((v) => String(v ?? '').replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

/**
 * rt352: a dish line in a ruled table — "[[GRID:name<TAB>qty<TAB>unit<TAB>price<TAB>amount]]"
 * ("[[GRID!:" = the header row). The print agent draws the cell borders and
 * wraps the name inside its own cell; the on-screen copy reads the same marker.
 */
export function grid(values: string[], head = false): string {
  return `[[GRID${head ? '!' : ''}:${values.map((v) => String(v ?? '').replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

/** rt352: a two-sided line printed large ("Tổng" on the paid bill). */
export function bigCells(values: string[]): string {
  return cells(values).replace(/^\[\[ROW:/, '[[ROW+:');
}

/**
 * rt352: the unit (ĐVT) printed beside a dish, read from its name: cans and
 * bottles for drinks sold that way, a glass for drinks made at the bar, a
 * portion for everything else. The API's check-logic dishUnit is the same.
 */
export function dishUnit(name: string, lang: 'en' | 'vi' = 'vi'): string {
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
 * rt293 → rt352: a restaurant's paid bill, laid out like the sales receipts
 * restaurants already print (HÓA ĐƠN BÁN HÀNG): the shop big at the top, the
 * table, the bill's facts two to a line (Ngày | Số, Thu ngân | In lúc, Giờ
 * vào | Giờ ra), the dishes in a ruled table (Mặt hàng | SL | ĐVT | Giá |
 * T tiền) whose names wrap inside their cell, then Tổng large, what the
 * guest handed over and the change, and thanks.
 */
function restaurantBody(data: ReceiptData, tb: ReceiptTable, shop: ReceiptShop, d: ReceiptDesign, money: Money, W: number, center: (s: string) => string): string {
  const L = receiptLabels(d.language);
  const vi = d.language === 'vi';
  const num = (c: number) => money(c).replace(/\s*đ$/, '');
  const out: string[] = [];
  const h = receiptHeader(shop, d);
  out.push(center(h.name.toUpperCase()));
  if (h.address) out.push(center(`${vi ? 'ĐC' : 'Addr'}: ${h.address}`));
  if (h.phone) out.push(center(`${L.phone}: ${h.phone}`));
  for (const n of lines(d.headerNote)) out.push(center(n));
  // rt352c: dotted rules between the sections (shop | bill | totals | paid | thanks).
  const dots = '.'.repeat(W);
  out.push(dots);
  const title = (d.title.trim() || (vi ? 'HÓA ĐƠN BÁN HÀNG' : 'SALES RECEIPT')) + (data.voided ? ` · ${L.voided}` : '');
  out.push(center(title.toUpperCase()));
  const box = (/^(bàn|ban|table)\b/i.test(tb.label.trim()) || /^(mang về|to go)/i.test(tb.label.trim()) ? tb.label : `${vi ? 'Bàn' : 'Table'} ${tb.label}`).toUpperCase();
  out.push(center([box, (tb.area ?? '').trim()].filter(Boolean).join(' · ')));
  const date = tb.date || (data.when.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] ?? '');
  out.push(cells([date ? `${vi ? 'Ngày' : 'Date'}: ${date}` : '', `${vi ? 'Số' : 'No.'}: ${data.orderNumber}`]));
  const printedAt = tb.printedAt || tb.closedAt || '';
  if (tb.cashier || printedAt) out.push(cells([tb.cashier ? `${vi ? 'Thu ngân' : 'Cashier'}: ${tb.cashier}` : '', printedAt ? `${vi ? 'In lúc' : 'Printed'}: ${printedAt}` : '']));
  if (tb.openedAt || tb.closedAt) out.push(cells([tb.openedAt ? `${vi ? 'Giờ vào' : 'In'}: ${tb.openedAt}` : '', tb.closedAt ? `${vi ? 'Giờ ra' : 'Out'}: ${tb.closedAt}` : '']));
  const side = [W >= 40 ? `${vi ? 'Bill bàn' : 'Check'} #${tb.checkNumber}` : `#${tb.checkNumber}`, tb.guests ? `${tb.guests} ${vi ? 'khách' : tb.guests === 1 ? 'guest' : 'guests'}` : ''].filter(Boolean).join(' · ');
  out.push(cells([tb.server ? `${vi ? 'Phục vụ' : 'Server'}: ${tb.server}` : '', side]));
  if (d.showCustomer && data.customer) out.push(cells([`${L.customer}: ${data.customer}`]));
  out.push(grid(vi ? ['Mặt hàng', 'SL', 'ĐVT', 'Giá', 'T tiền'] : ['Item', 'Qty', 'Unit', 'Price', 'Amount'], true));
  for (const l of data.lines) out.push(grid([l.name, String(l.qty), dishUnit(l.name, d.language), num(Math.round(l.amountCents / Math.max(1, l.qty))), num(l.amountCents)]));
  const disc = vi ? 'Chiết khấu' : 'Discount';
  const sums = data.discount || data.tax || data.subtotal !== data.total;
  if (sums) out.push(cells([vi ? 'Tổng tiền hàng:' : 'Items:', num(data.subtotal)]));
  if (data.discount) out.push(cells([data.discountNote ? `${disc} (${data.discountNote}):` : `${disc}:`, `-${num(data.discount)}`]));
  if (data.tax) out.push(cells([`${L.tax}:`, num(data.tax)]));
  out.push(dots);
  out.push(bigCells([vi ? 'Tổng:' : 'Total:', num(data.total)]));
  out.push(dots);
  if (d.showPayments) {
    const paid = data.paid ?? [];
    const onlyCash = paid.length === 1 && paid[0].method.toUpperCase() === 'CASH';
    for (const p of paid) {
      const ref = data.payCode && BANK_METHODS.has(p.method.toUpperCase()) ? ` (${data.payCode})` : '';
      out.push(cells([onlyCash ? (vi ? 'Khách đưa:' : 'Cash given:') : `${methodLabel(p.method, d.language)}${ref}:`, num(p.cents)]));
    }
  }
  if (data.change) out.push(cells([vi ? 'Trả lại:' : 'Change:', num(data.change)]));
  if ((d.showPayments && (data.paid ?? []).length > 0) || data.change) out.push(dots);
  const foot = lines(d.footer);
  for (const f of foot.length ? foot : vi ? ['Cảm ơn Quý khách.', 'Hẹn gặp lại!'] : ['Thank you.', 'See you again!']) out.push(center(f));
  return out.join('\n') + '\n';
}

/** rt295: the boxed table with the title lines beside it (the API's print-devices.logic HEAD_LINE). */
export function headLine(box: string, rest: string[]): string {
  return `[[HEAD:${[box, ...rest.filter(Boolean)].map((v) => String(v).replace(/[\t\n\r]+/g, ' ').replace(/\]\]/g, ']').trim()).join('\t')}]]`;
}

export function buildReceiptText(data: ReceiptData, shop: ReceiptShop, design0: Partial<ReceiptDesign>, money: Money): string {
  const d = withDefaults(design0);
  const L = receiptLabels(d.language);
  const W = d.paper === '58' ? 32 : 48;
  const row = (l: string, r: string) => {
    const left = l.length > W - r.length - 1 ? l.slice(0, W - r.length - 1) : l;
    return left + ' '.repeat(Math.max(1, W - left.length - r.length)) + r;
  };
  const center = (s: string) => wrap(s, W).map((x) => ' '.repeat(Math.max(0, Math.floor((W - x.length) / 2))) + x).join('\n');
  const sep = '-'.repeat(W);
  if (data.table) return restaurantBody(data, data.table, shop, d, money, W, center);
  const h = receiptHeader(shop, d);
  const out: string[] = [];
  out.push(center(h.name.toUpperCase()));
  if (h.address) out.push(center(h.address));
  if (h.phone) out.push(center(`${L.phone}: ${h.phone}`));
  if (d.showWebsite && shop.website) out.push(center(shop.website));
  for (const n of lines(d.headerNote)) out.push(center(n));
  out.push(sep);
  out.push(center((d.title.trim() || L.title) + (data.voided ? ` · ${L.voided}` : '')));
  const vi = d.language === 'vi';
  if (d.showOrderNumber) out.push(center(`${L.order} #${data.orderNumber}`));
  if (d.showDateTime) out.push(center(data.when));
  if (d.showCustomer && data.customer) out.push(center(`${L.customer}: ${data.customer}`));
  out.push(sep);
  for (const g of receiptGroups(data.lines)) {
    if (g.guest) out.push(`* ${g.guest.toUpperCase()}`);
    for (const l of g.lines) {
      out.push(row(`${l.qty}x ${l.name}${l.isAddon ? ` (${L.addon})` : ''}`, money(l.amountCents)));
      if (d.showTechnician && l.tech) out.push(`  ${l.tech}`);
      if (d.showLineTips && l.tipCents) out.push(`  ${L.tip}: ${money(l.tipCents)}`);
    }
    if (g.guest) out.push(row(`  ${L.guestTotal} ${g.guest}`, money(g.subtotalCents)));
  }
  out.push(sep);
  out.push(row(L.subtotal, money(data.subtotal)));
  if (data.discount) out.push(row(L.discount, '-' + money(data.discount)));
  if (data.discount && data.discountNote) for (const t of wrap(data.discountNote, W - 2)) out.push(`  ${t}`);
  if (data.tax) out.push(row(L.tax, money(data.tax)));
  if (data.tip) out.push(row(L.tip, money(data.tip)));
  if (data.cardFee) out.push(row(`${L.cardFee}${data.cardFeePct ? ` (${data.cardFeePct}%)` : ''}`, money(data.cardFee)));
  if (d.showSavings && data.savings) out.push(row(L.saved, '-' + money(data.savings)));
  out.push(row(L.total, money(data.total)));
  if (d.showPayments) for (const p of data.paid ?? []) {
    out.push(row(`${L.paid} · ${methodLabel(p.method, d.language)}`, money(p.cents)));
    if (data.payCode && BANK_METHODS.has(p.method.toUpperCase())) out.push(`  ${vi ? 'Mã CK' : 'Ref'}: ${data.payCode}`);
  }
  if (data.change) out.push(row(L.change, money(data.change)));
  out.push(sep);
  const foot = lines(d.footer);
  for (const f of foot.length ? foot : [L.thanks]) out.push(center(f));
  if (data.feedbackLink) out.push('', center(L.feedback), center(data.feedbackLink));
  if (d.showBookingQr && data.bookingUrl) out.push('', center(L.book), center(data.bookingUrl));
  return out.join('\n') + '\n';
}

// ------------------------------------------------------------------ parties

/**
 * A party's bill reads person by person: her lines under her name, then her
 * subtotal, then the next person — instead of forty lines prefixed with names.
 * Lines without a guest print as before (one group, no headings).
 */
export function receiptGroups(lines: ReceiptLine[]): { guest: string | null; lines: ReceiptLine[]; subtotalCents: number }[] {
  if (!lines.some((l) => l.guest)) return [{ guest: null, lines, subtotalCents: lines.reduce((a, l) => a + l.amountCents, 0) }];
  const order: string[] = [];
  const by = new Map<string, ReceiptLine[]>();
  for (const l of lines) {
    const g = l.guest || '';
    if (!by.has(g)) { by.set(g, []); order.push(g); }
    // The line was named "Anna · Gel Manicure" for the till; under her heading the name alone reads better.
    const name = l.guest && l.name.startsWith(`${l.guest} · `) ? l.name.slice(l.guest.length + 3) : l.name;
    by.get(g)!.push({ ...l, name });
  }
  return order.map((g) => { const ls = by.get(g)!; return { guest: g || null, lines: ls, subtotalCents: ls.reduce((a, l) => a + l.amountCents, 0) }; });
}

// ------------------------------------------------------------------ html

const qr = (url: string, px: number) =>
  `https://api.qrserver.com/v1/create-qr-code/?size=${px * 2}x${px * 2}&margin=1&data=${encodeURIComponent(url)}`;

/**
 * rt352: a restaurant bill printed from a phone or computer: the very text the
 * counter printer gets, drawn as HTML — the same ruled dish table, the same
 * two-sided lines — so a reprint from Đơn hàng reads like the bill from the till.
 */
export function restaurantReceiptHtml(text: string, design0: Partial<ReceiptDesign>, title = 'Bill'): string {
  const d = withDefaults(design0);
  const big = d.fontSize === 'large';
  const fs = big ? 15 : 13;
  const widthMm = d.paper === '58' ? 48 : 72;
  let titles = 0;
  const body = slipRows(text).map((r) => {
    if (r.kind === 'rule') return r.text === '.' ? '<hr class="dot">' : '<hr>';
    if (r.kind === 'qr' || r.kind === 'head') return r.kind === 'head' ? `<div class="c t">${esc(r.text)}</div>${(r.cells ?? []).map((c) => `<div class="c">${esc(c)}</div>`).join('')}` : '';
    // The shop name the largest; HÓA ĐƠN and the table a step smaller (as on paper).
    const cls = r.size === 'title' ? (r.right === undefined && titles++ > 0 ? 't2' : 't') : r.size === 'bold' ? 'b' : '';
    if (r.kind === 'grid') {
      const tds = [r.text, ...(r.cells ?? [])].map((c, j) => `<td class="${r.head || j < 3 ? 'gc' : 'gr'}">${esc(c)}</td>`).join('');
      return `<table class="grid${r.head ? ' gh' : ''}"><colgroup><col><col style="width:7%"><col style="width:12%"><col style="width:18%"><col style="width:19%"></colgroup><tr>${tds}</tr></table>`;
    }
    if (r.kind === 'cols') return `<div class="row ${cls}"><span>${esc(r.text)}</span>${(r.cells ?? []).map((c) => `<span class="n">${esc(c)}</span>`).join('')}</div>`;
    if (r.right !== undefined) return `<div class="two ${cls}"><span>${esc(r.text)}</span><span class="n">${esc(r.right)}</span></div>`;
    return `<div class="${r.centre ? 'c ' : ''}${cls}">${esc(r.text) || '&nbsp;'}</div>`;
  }).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page{size:${d.paper}mm auto;margin:0}
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;width:${widthMm}mm;margin:0 auto;padding:4mm 0;color:#000;font-size:${fs}px;line-height:1.35;font-variant-numeric:tabular-nums}
.c{text-align:center}.t{font-size:${fs + 5}px;font-weight:700;text-wrap:balance}.t2{font-size:${fs + 3}px;font-weight:700;text-wrap:balance}.b{font-weight:700;font-size:${fs + 1}px}
.two{display:flex;justify-content:space-between;gap:8px}.two .n{white-space:nowrap}
.row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:6px}
table.grid{width:100%;border-collapse:collapse;table-layout:fixed}
table.grid{font-size:${fs - 2}px}table.grid td{border:1px solid #000;border-top:none;padding:2px 3px;vertical-align:middle;overflow-wrap:break-word;text-wrap:balance}table.grid td+td{white-space:nowrap;overflow-wrap:normal;padding:2px 2px}
table.grid.gh{margin-top:6px}table.grid.gh td{border-top:1px solid #000;font-weight:700;text-align:center}
td.gc{text-align:center}td.gr{text-align:right}
hr{border:none;border-top:1px dashed #000;margin:6px 0}hr.dot{border-top:2px dotted #000;margin:7px 0}
</style></head><body>
${body}
</body></html>`;
}

export function buildReceiptHtml(data: ReceiptData, shop: ReceiptShop, design0: Partial<ReceiptDesign>, money: Money, opts: { autoPrint?: boolean } = {}): string {
  const d = withDefaults(design0);
  if (data.table) return restaurantReceiptHtml(buildReceiptText(data, shop, d, money), d, `${d.language === 'vi' ? 'Hoá đơn' : 'Receipt'} #${data.orderNumber}`);
  const L = receiptLabels(d.language);
  const h = receiptHeader(shop, d);
  const big = d.fontSize === 'large';
  const fs = big ? 15 : 13;
  const small = big ? 13 : 11;
  const widthMm = d.paper === '58' ? 48 : 72;
  const line = (label: string, val: string, bold = false) =>
    `<tr${bold ? ' class="b"' : ''}><td>${label}</td><td class="r">${val}</td></tr>`;
  const lineRow = (l: ReceiptLine) => {
    const disc = d.showSavings && l.discountPercent && l.origAmountCents
      ? `<div class="s"><s>${money(l.origAmountCents)}</s> &nbsp;-${l.offIsAmount ? money(l.origAmountCents - l.amountCents) : `${l.discountPercent}%`}</div>` : '';
    const tech = d.showTechnician && l.tech ? `<div class="s">${esc(l.tech)}</div>` : '';
    const tip = d.showLineTips && l.tipCents ? `<div class="s">${L.tip}: ${money(l.tipCents)}</div>` : '';
    const addon = l.isAddon ? ` <span class="s">(${L.addon})</span>` : '';
    return `<tr><td>${l.qty}× ${esc(l.name)}${addon}${disc}${tech}${tip}</td><td class="r">${money(l.amountCents)}</td></tr>`;
  };
  const rows = receiptGroups(data.lines).map((g) => (g.guest
    ? `<tr class="g"><td colspan="2">${esc(g.guest)}</td></tr>${g.lines.map(lineRow).join('')}<tr class="gt"><td>${L.guestTotal} ${esc(g.guest)}</td><td class="r">${money(g.subtotalCents)}</td></tr>`
    : g.lines.map(lineRow).join(''))).join('');
  const foot = lines(d.footer);
  const meta = [
    d.showOrderNumber ? `${L.order} #${esc(String(data.orderNumber))}` : '',
    d.showDateTime ? esc(data.when) : '',
  ].filter(Boolean).join(' · ');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.title.trim() || L.title)} #${esc(String(data.orderNumber))}</title>
<style>
@page{size:${d.paper}mm auto;margin:0}
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;width:${widthMm}mm;margin:0 auto;padding:4mm 0;color:#000;font-size:${fs}px;line-height:1.35}
.c,.center{text-align:center}.r{text-align:right;white-space:nowrap;vertical-align:top;padding-left:6px}
.name{font-size:${fs + 5}px;font-weight:700;letter-spacing:.02em}
.s{font-size:${small}px;color:#333}
.t{font-size:${fs + 1}px;font-weight:700;letter-spacing:.08em;margin-top:2px}
table{width:100%;border-collapse:collapse}td{padding:2px 0;vertical-align:top}
tr.b td{font-weight:700;font-size:${fs + 2}px;padding-top:4px}
tr.g td{font-weight:700;padding-top:6px;letter-spacing:.04em;text-transform:uppercase;font-size:${small}px}
tr.gt td{font-size:${small}px;color:#333;border-bottom:1px dotted #999;padding-bottom:4px}
hr{border:none;border-top:1px dashed #000;margin:6px 0}
img.logo{display:block;margin:0 auto 4px;max-width:60%;max-height:${big ? 70 : 56}px}
img.qr{display:block;margin:4px auto 0}
</style></head><body>
${d.showLogo && shop.logoUrl ? `<img class="logo" src="${esc(shop.logoUrl)}" alt="">` : ''}
<div class="c name">${esc(h.name)}</div>
${h.address ? `<div class="c">${esc(h.address)}</div>` : ''}
${h.phone ? `<div class="c">${L.phone}: ${esc(h.phone)}</div>` : ''}
${d.showWebsite && shop.website ? `<div class="c s">${esc(shop.website)}</div>` : ''}
${lines(d.headerNote).map((n) => `<div class="c s">${esc(n)}</div>`).join('')}
<hr>
<div class="c t">${esc(d.title.trim() || L.title)}${data.voided ? ` · ${L.voided}` : ''}</div>
${meta ? `<div class="c s">${meta}</div>` : ''}
${d.showCustomer && data.customer ? `<div class="c s">${L.customer}: ${esc(data.customer)}</div>` : ''}
<hr>
<table>${rows}</table>
<hr>
<table>
${line(L.subtotal, money(data.subtotal))}
${data.discount ? line(L.discount, '-' + money(data.discount)) : ''}
${data.tax ? line(L.tax, money(data.tax)) : ''}
${data.tip ? line(L.tip, money(data.tip)) : ''}
${data.cardFee ? line(`${L.cardFee}${data.cardFeePct ? ` (${data.cardFeePct}%)` : ''}`, money(data.cardFee)) : ''}
${d.showSavings && data.savings ? line(L.saved, '-' + money(data.savings)) : ''}
${line(L.total, money(data.total), true)}
${d.showPayments ? (data.paid ?? []).map((p) => line(`${L.paid} · ${esc(methodLabel(p.method, d.language))}`, money(p.cents))).join('') : ''}
${data.change ? line(L.change, money(data.change)) : ''}
</table>
<hr>
${(foot.length ? foot : [L.thanks]).map((f) => `<div class="c">${esc(f)}</div>`).join('')}
${data.feedbackLink ? `<hr><div class="c"><b>${L.feedback}</b><img class="qr" src="${qr(data.feedbackLink, 110)}" width="110" height="110" alt=""><div class="s">${L.feedbackCta}</div></div>` : ''}
${d.showBookingQr && data.bookingUrl ? `<hr><div class="c"><b>${L.book}</b><img class="qr" src="${qr(data.bookingUrl, 100)}" width="100" height="100" alt=""><div class="s">${esc(data.bookingUrl.replace(/^https?:\/\//, ''))}</div></div>` : ''}
${opts.autoPrint ? '<script>window.onload=function(){window.print();}</script>' : ''}
</body></html>`;
}

// ------------------------------------------------------------------ print

/**
 * Print a built receipt through a hidden same-page iframe. Reliable on iOS
 * Safari and Android Chrome (popups are blocked on phones) and uses the
 * device's own print sheet (AirPrint / Android Print / desktop dialog).
 */
export function printHtml(html: string): void {
  if (typeof document === 'undefined') return;
  const prev = document.getElementById('lumio-print-frame');
  if (prev) prev.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'lumio-print-frame';
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', opacity: '0' });
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) return;
  doc.open(); doc.write(html); doc.close();
  let printed = false;
  const fire = () => {
    if (printed) return; printed = true;
    // "@page { size: 80mm auto }" leaves the length to the printer driver, and
    // thermal drivers often default to a very long page (80 x 3276 mm): a short
    // bill then came out with a metre of blank paper. Give the page the bill's
    // own length (Nau Chill, 10/11/2026).
    try {
      const px = Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
      const mm = Math.ceil((px * 25.4) / 96) + 8;
      const paper = /size:\s*(\d+)mm/.exec(html)?.[1];
      if (paper && mm > 20) {
        const st = doc.createElement('style');
        st.textContent = `@page{size:${paper}mm ${mm}mm;margin:0}`;
        doc.head.appendChild(st);
      }
    } catch { /* keep the stylesheet's own page */ }
    try { win.focus(); win.print(); } catch { /* ignore */ }
  };
  iframe.onload = () => setTimeout(fire, 60);
  setTimeout(fire, 400); // some mobile browsers never fire onload
  setTimeout(() => iframe.remove(), 60000);
}
