/**
 * rt292 — the restaurant's paid bill: the table lines for both copies, and
 * the CONTROL block printed on liên 2 only (the copy the counter keeps).
 * The facts come from the server (restaurant/slip-facts.ts), read from the
 * bill's own history; this file only lays them out. Pure.
 */
import { cells, wrap, type ReceiptTable } from './receipt';

export interface SlipControl {
  prebills: { at: string; by: string | null }[];
  lowered: { name: string; quantity: number; cents: number; reason: string | null; by: string | null; approver: string | null }[];
  addedAfter: number;
  voids: { name: string; quantity: number; cents: number; reason: string | null; by: string | null; approver: string | null }[];
  manualCents: number;
  printedCents: number | null;
  paidCents: number;
  mergedFrom: number[];
  splitFrom: number | null;
  /** rt298: the bank got this much more than the bill; given back in cash. */
  overpaidCents?: number;
}
export interface SlipFacts { table: ReceiptTable; payCode: string | null; control: SlipControl }

type Money = (cents: number) => string;

export function controlBlock(c: SlipControl, lang: 'en' | 'vi', width: number, money: Money, cashier: string | null): string {
  const vi = lang === 'vi';
  const W = width;
  const out: string[] = [];
  // rt293: label | value in columns, like the rest of the bill.
  const row = (l: string, r: string) => cells([`${l}:`, r]);
  // A single-cell row: always printed from the left, never mistaken for a centred line.
  const sub = (t: string) => { for (const x of wrap(t, W - 2)) out.push(cells([`  ${x}`])); };
  const title = vi ? 'KIỂM SOÁT' : 'CONTROL';
  out.push('='.repeat(W));
  out.push(' '.repeat(Math.max(0, Math.floor((W - title.length) / 2))) + title);
  // Guest checks: how many, when, who.
  if (!c.prebills.length) out.push(vi ? 'Không in tạm tính' : 'No guest check printed');
  else {
    out.push(row(vi ? 'In tạm tính' : 'Guest checks', `${c.prebills.length} ${vi ? 'lần' : c.prebills.length === 1 ? 'time' : 'times'}`));
    sub(c.prebills.map((p) => [p.at, p.by].filter(Boolean).join(' ')).join(' · '));
  }
  // Taken off after the guest had a check.
  out.push(row(vi ? 'Bớt sau tạm tính' : 'Taken off after check', String(c.lowered.length)));
  for (const l of c.lowered) {
    sub(`${l.quantity} x ${l.name} (-${money(l.cents)})${l.by ? ` · ${l.by}` : ''}`);
    const why = [l.reason ? `${vi ? 'Lý do' : 'Reason'}: ${l.reason}` : '', l.approver ? `${vi ? 'Duyệt' : 'OK'}: ${l.approver}` : ''].filter(Boolean).join(' · ');
    if (why) sub(why);
  }
  if (c.addedAfter) out.push(row(vi ? 'Thêm món sau tạm tính' : 'Added after check', String(c.addedAfter)));
  // Cancelled after the kitchen had it.
  out.push(row(vi ? 'Huỷ món đã gửi bếp' : 'Cancelled after sent', String(c.voids.length)));
  for (const v of c.voids) {
    sub(`${v.quantity} x ${v.name} (-${money(v.cents)})${v.by ? ` · ${v.by}` : ''}`);
    const why = [v.reason ? `${vi ? 'Lý do' : 'Reason'}: ${v.reason}` : '', v.approver ? `${vi ? 'Duyệt' : 'OK'}: ${v.approver}` : ''].filter(Boolean).join(' · ');
    if (why) sub(why);
  }
  out.push(row(`${vi ? 'Giảm tay' : 'Manual discount'}${c.manualCents > 0 && cashier ? ` · ${cashier}` : ''}`, c.manualCents > 0 ? `-${money(c.manualCents)}` : '0'));
  // The last guest check against what was taken.
  if (c.printedCents != null) {
    out.push(row(vi ? 'Tạm tính in cuối' : 'Last check', money(c.printedCents)));
    out.push(row(vi ? 'Thực thu' : 'Taken', money(c.paidCents)));
    const diff = c.paidCents - c.printedCents;
    if (diff !== 0) out.push(cells([`${vi ? 'Chênh lệch' : 'Difference'}:`, `${diff > 0 ? '+' : '-'}${money(Math.abs(diff))}`], true));
  }
  // rt298: the guest transferred more than the bill; the difference went back in cash.
  if ((c.overpaidCents ?? 0) > 0) {
    out.push(cells([`${vi ? 'Chuyển dư' : 'Overpaid by transfer'}:`, money(c.overpaidCents ?? 0)], true));
    sub(`${vi ? 'Đã trả lại tiền mặt' : 'Given back in cash'}${cashier ? ` · ${cashier}` : ''}`);
  }
  if (c.mergedFrom.length) out.push(`${vi ? 'Gộp từ bill' : 'Merged from'} ${c.mergedFrom.map((n) => `#${n}`).join(', ')}`);
  if (c.splitFrom) out.push(`${vi ? 'Tách từ bill' : 'Split from'} #${c.splitFrom}`);
  out.push('');
  out.push(`${vi ? 'Thu ngân ký' : 'Cashier sign'}: ${'_'.repeat(Math.max(8, W - (vi ? 13 : 14)))}`);
  return out.join('\n');
}

/** rt295: what the discount was, for "Chiết khấu (KM sinh nhật 5%):" — the promo and/or the cashier's own. */
export function discountNote(promo: { name: string; percent: number } | null | undefined, manualCents: number, cashier: string | null, lang: 'en' | 'vi', _money?: unknown): string | null {
  const vi = lang === 'vi';
  const parts = [promo ? `${promo.name} ${promo.percent}%` : '', manualCents > 0 ? `${vi ? 'giảm tay' : 'manual'}${cashier ? ` · ${cashier}` : ''}` : ''].filter(Boolean);
  return parts.length ? parts.join(' + ') : null;
}
