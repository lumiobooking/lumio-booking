/**
 * rt264 — usage beyond the plan runs only on money already paid.
 *
 * A salon's SMS, AI Hotline minutes and AI chatbot replies inside its plan
 * always go out. Past the plan, each unit is "phát sinh": it costs Lumio at
 * once (Twilio, the AI model) and used to be collected only at month end —
 * so a salon could run up a bill it never paid. Now overage goes out only
 * while the salon has paid credit (a TOPUP invoice paid by card / PayPal, or
 * confirmed by Super Admin when it pays by wire or cash) and no unpaid usage
 * invoice. Otherwise it stops and waits for payment.
 *
 * Pure: the service (usage-gate.service.ts) reads the numbers, this decides.
 */

export type UsageKind = 'sms' | 'minutes' | 'chat';
export const USAGE_KINDS: UsageKind[] = ['sms', 'minutes', 'chat'];

export interface GateLine {
  /** Units the plan includes this month; 0 = no limit (as the invoice: unlimited, never over). */
  included: number;
  /** Units used so far this month (SMS parts, AI minutes, bot replies). */
  used: number;
  /** Price of one unit over the plan, in the salon's currency's minor unit. */
  centsPer: number;
  /** Whether a unit over the plan is really charged (false: not priced yet, Hotline free month, …). */
  billable: boolean;
  /** The salon's own hard stop at the allowance (chat plan "hard cap"): over the plan nothing goes out. */
  hardCap?: boolean;
  /**
   * rt397: over the plan there is NO price in force — none set, or the month
   * is before prices apply. Nothing could be collected for these units, so
   * they do not go out until Super Admin opens the salon or it moves to a
   * bigger plan. (A salon's own agreed price of 0 is a decision, not a gap,
   * and is not this.)
   */
  unpriced?: boolean;
  /**
   * rt399: a plan that states no number for this kind does NOT mean "send
   * without limit" at the gate. With this set, nothing of the kind goes out
   * until Super Admin opens the salon (SMS only: a text always costs Lumio).
   */
  needsAllowance?: boolean;
}

export interface GateState {
  exempt: boolean;
  trial: boolean;
  /** Super Admin let this salon run overage without paying first (trusted, invoiced later). */
  open: boolean;
  /** OPEN usage invoices — unpaid "phát sinh". */
  unpaid: { count: number; cents: number };
  /** Paid credit not yet used by an invoice. */
  balanceCents: number;
  /** Overage already used and not yet invoiced (this month, plus last month until its invoice exists). */
  pendingCents: number;
  lines: Record<UsageKind, GateLine>;
}

export type GateReason = 'unpaid' | 'no_credit' | 'trial' | 'cap' | 'no_price' | 'no_plan';

export interface GateDecision {
  allow: boolean;
  /** True when these units are past the plan (charged from credit). */
  overage: boolean;
  /** What these units cost from credit (0 inside the plan). */
  costCents: number;
  reason?: GateReason;
}

/** Credit left for overage right now (never negative). */
export function remainingCents(s: Pick<GateState, 'balanceCents' | 'pendingCents'>): number {
  return Math.max(0, Math.round(s.balanceCents) - Math.round(s.pendingCents));
}

export function gateDecision(s: GateState, kind: UsageKind, units = 1): GateDecision {
  const n = Math.max(1, Math.round(Number(units) || 1));
  const line = s.lines[kind];
  if (!line) return { allow: true, overage: false, costCents: 0 };
  const inc = Math.max(0, Math.round(line.included));
  // rt399: ONE rule for every salon. A plan with no number written for SMS is
  // not a licence to send without limit: it waits for Super Admin like any
  // other salon past its plan.
  if (inc <= 0) {
    // (a salon on trial has its own allowance — trial-sms-cap.ts — and is stopped there)
    if (!line.needsAllowance || s.open || s.trial) return { allow: true, overage: false, costCents: 0 };
    return { allow: false, overage: true, costCents: 0, reason: 'no_plan' };
  }
  const used = Math.max(0, Math.round(line.used));
  if (used + n <= inc) return { allow: true, overage: false, costCents: 0 };
  const overUnits = Math.min(n, used + n - inc);
  if (line.hardCap) return { allow: false, overage: true, costCents: 0, reason: 'cap' };
  if (s.trial) return { allow: false, overage: true, costCents: 0, reason: 'trial' };
  // rt399: a free salon (never billed) is stopped at its plan like everyone
  // else; it cannot pay its way past it, so only Super Admin opens it.
  if (s.exempt) return s.open ? { allow: true, overage: true, costCents: 0 } : { allow: false, overage: true, costCents: 0, reason: 'no_price' };
  const cost = line.billable && line.centsPer > 0 ? overUnits * Math.round(line.centsPer) : 0;
  // rt397: no price in force means nobody agreed to pay for these units and
  // nothing can be billed for them — Lumio would simply carry the cost, with
  // no ceiling. They wait for Super Admin (who may open the salon) or a plan change.
  if (cost <= 0 && line.unpriced && !s.open) return { allow: false, overage: true, costCents: 0, reason: 'no_price' };
  // Not charged to the salon by decision (its own agreed free price, a free Hotline month, opened by Super Admin).
  if (cost <= 0) return { allow: true, overage: true, costCents: 0 };
  if (s.open) return { allow: true, overage: true, costCents: cost };
  if (s.unpaid.count > 0) return { allow: false, overage: true, costCents: cost, reason: 'unpaid' };
  if (remainingCents(s) >= cost) return { allow: true, overage: true, costCents: cost };
  return { allow: false, overage: true, costCents: cost, reason: 'no_credit' };
}

/** Which kinds are stopped right now (one more unit would be refused). */
export function blockedKinds(s: GateState): { kind: UsageKind; reason: GateReason }[] {
  const out: { kind: UsageKind; reason: GateReason }[] = [];
  for (const k of USAGE_KINDS) {
    const d = gateDecision(s, k, 1);
    if (!d.allow && d.reason) out.push({ kind: k, reason: d.reason });
  }
  return out;
}

/** The reason written on a held SMS / shown to the salon, in both languages. */
export function gateReasonText(kind: UsageKind, reason: GateReason): string {
  const what = kind === 'sms' ? ['SMS', 'SMS'] : kind === 'minutes' ? ['AI Hotline', 'AI Hotline'] : ['Chatbot AI', 'AI chatbot'];
  switch (reason) {
    case 'unpaid':
      return `Tạm dừng: ${what[0]} vượt gói — tiệm còn hoá đơn phát sinh chưa thanh toán. Thanh toán trong Gói & thanh toán để mở lại. / Paused: ${what[1]} over the plan — an unpaid usage invoice is open.`;
    case 'trial':
      return `Tạm dừng: ${what[0]} đã dùng hết phần của gói dùng thử. / Paused: ${what[1]} reached the trial allowance.`;
    case 'no_price':
      return `Tạm dừng: ${what[0]} đã dùng hết phần trong gói. Liên hệ Lumio để mở phần vượt (tính theo số dùng thực tế) hoặc nâng gói. / Paused: ${what[1]} used up the plan's allowance. Contact Lumio to open usage beyond the plan (charged as used) or move to a bigger plan.`;
    case 'no_plan':
      return `Tạm dừng: gói của tiệm chưa gồm ${what[0]}. Liên hệ Lumio để mở (tính theo số dùng thực tế) hoặc đổi gói. / Paused: the salon's plan includes no ${what[1]}. Contact Lumio to open it (charged as used) or change plan.`;
    case 'cap':
      return `Tạm dừng: ${what[0]} đã tới giới hạn tiệm đặt. / Paused: ${what[1]} reached the salon's own limit.`;
    default:
      return `Tạm dừng: ${what[0]} đã dùng hết phần trong gói và chưa có tiền nạp trước cho phần vượt. Nạp tiền trong Gói & thanh toán để mở lại. / Paused: ${what[1]} over the plan with no prepaid usage credit.`;
  }
}

/** Amounts a salon may top up with (cents). */
export const TOPUP_CHOICES = [1000, 2500, 5000, 10000];
export const TOPUP_MIN = 1000;
export const TOPUP_MAX = 100000;

/** Line items marked as credit applied to a usage invoice (negative amounts). */
export interface CreditLine { label: string; amountCents: number; credit?: boolean }

/**
 * Paid credit left: paid top-ups minus what usage invoices already took from it.
 * A voided usage invoice gives its credit back (it is simply not counted).
 */
export function creditBalance(rows: { type: string; status: string; totalCents: number; lineItems: unknown }[]): number {
  let paid = 0;
  let applied = 0;
  for (const r of rows) {
    if (r.status === 'VOID') continue;
    if (r.type === 'TOPUP') { if (r.status === 'PAID') paid += Math.max(0, Math.round(r.totalCents)); continue; }
    if (r.type !== 'OVERAGE') continue;
    const items = Array.isArray(r.lineItems) ? (r.lineItems as CreditLine[]) : [];
    for (const it of items) if (it && it.credit) applied += Math.abs(Math.round(Number(it.amountCents) || 0));
  }
  return Math.max(0, paid - applied);
}
