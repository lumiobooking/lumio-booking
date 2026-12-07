/**
 * rt292 — what a paid restaurant bill prints about the table and its history.
 *
 * Liên 1 (the guest's copy) gets the table, area, guests, times, server and
 * cashier. Liên 2 (kept at the counter) also gets the CONTROL block: how many
 * guest checks were printed and by whom, what was taken off after the guest
 * had one, dishes cancelled after the kitchen had them, the cashier's own
 * discount, and the amount on the last guest check against the amount taken.
 *
 * Every fact is read from this bill's own audit rows (tenant + bill id), so
 * nothing here can be typed in by the cashier. Pure: the service reads the
 * rows, this shapes them.
 */
import { hmText } from './check-logic';

export interface AuditRow { action: string; userId: string | null; createdAt: Date; metadata: unknown }

export interface SlipTable {
  label: string; area: string | null; checkNumber: number; guests: number | null;
  openedAt: string; closedAt: string; server: string | null; cashier: string | null;
  /** rt352: the day of the bill, "07/12/2026" (Ngày). */
  date?: string;
}

export interface SlipControl {
  prebills: { at: string; by: string | null }[];
  /** Taken off (or fewer) after a guest check was printed. */
  lowered: { name: string; quantity: number; cents: number; reason: string | null; by: string | null; approver: string | null }[];
  /** Dishes added after a guest check was printed. */
  addedAfter: number;
  /** Dishes cancelled after the kitchen had them. */
  voids: { name: string; quantity: number; cents: number; reason: string | null; by: string | null; approver: string | null }[];
  manualCents: number;
  /** The amount on the last guest check, and what was taken. */
  printedCents: number | null;
  paidCents: number;
  mergedFrom: number[];
  splitFrom: number | null;
  /** rt298: the bank got this much more than the bill; given back in cash. */
  overpaidCents?: number;
}

export interface SlipFacts { table: SlipTable; payCode: string | null; control: SlipControl }

const meta = (m: unknown): Record<string, unknown> => (m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, unknown>) : {});
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);

/** Every user id the rows name (who did it, who approved it) — the caller looks up their names. */
export function slipUserIds(rows: AuditRow[]): string[] {
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.userId) ids.add(r.userId);
    const a = str(meta(r.metadata).approvedBy);
    if (a) ids.add(a);
  }
  return [...ids];
}

export function slipControl(rows: AuditRow[], names: Map<string, string | null>, tz: string, paid: { manualCents: number; paidCents: number; splitFrom: number | null; overpaidCents?: number }): SlipControl {
  const who = (id: string | null | undefined) => (id ? names.get(id) ?? null : null);
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const prebills = sorted.filter((r) => r.action === 'restaurant.prebill_printed');
  const out: SlipControl = {
    prebills: prebills.map((r) => ({ at: hmText(r.createdAt, tz), by: who(r.userId) })),
    lowered: [], addedAfter: 0, voids: [],
    manualCents: Math.max(0, Math.round(paid.manualCents)),
    printedCents: null, paidCents: Math.round(paid.paidCents),
    mergedFrom: [], splitFrom: paid.splitFrom,
    overpaidCents: Math.max(0, Math.round(paid.overpaidCents ?? 0)),
  };
  const last = prebills[prebills.length - 1];
  if (last) {
    const m = meta(last.metadata);
    out.printedCents = typeof m.billCents === 'number' ? Math.round(m.billCents) : typeof m.totalCents === 'number' ? Math.round(m.totalCents) : null;
  }
  for (const r of sorted) {
    const m = meta(r.metadata);
    if (r.action === 'restaurant.after_prebill_change') {
      if (m.lowered === true) {
        out.lowered.push({ name: str(m.name) ?? '?', quantity: num(m.quantity), cents: num(m.minusCents), reason: str(m.reason), by: who(r.userId), approver: approverName(m, r.userId, who) });
      } else if (typeof m.what === 'string' && m.what.startsWith('add ')) out.addedAfter += 1;
    } else if (r.action === 'restaurant.item_voided') {
      out.voids.push({ name: str(m.name) ?? '?', quantity: num(m.quantity), cents: num(m.amountCents), reason: str(m.reason), by: who(r.userId), approver: approverName(m, r.userId, who) });
    } else if (r.action === 'restaurant.checks_merged') {
      const n = num(m.fromNumber);
      if (n > 0) out.mergedFrom.push(n);
    }
  }
  return out;
}

/** The approver's name — none when the person approved their own change. */
function approverName(m: Record<string, unknown>, userId: string | null, who: (id: string | null) => string | null): string | null {
  const a = str(m.approvedBy);
  return a && a !== userId ? who(a) : null;
}
