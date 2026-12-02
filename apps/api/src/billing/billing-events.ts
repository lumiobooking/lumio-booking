/**
 * In-process billing events, so the card service (BillingModule) can tell
 * the invoices (InvoicesModule, which imports BillingModule) that something
 * happened without the two modules importing each other.
 *
 * Same shape as messenger/bot-refresh.ts: emit never throws, listeners are
 * best-effort, nothing is awaited.
 */
import { EventEmitter } from 'events';

export type BillingEvent =
  | 'card_added'
  /** rt264: an invoice or top-up was paid — the usage gate re-reads at once. */
  | 'usage_paid'
  /** rt264: overage was stopped (data: { kind, reason }). */
  | 'usage_blocked'
  /** rt264: the salon's automatic top-up is due (data: { amountCents }). */
  | 'topup_needed';

const bus = new EventEmitter();
bus.setMaxListeners(20);

export function emitBillingEvent(event: BillingEvent, tenantId: string, data?: Record<string, unknown>): void {
  try { bus.emit(event, tenantId, data ?? {}); } catch { /* listeners are best-effort */ }
}

export function onBillingEvent(event: BillingEvent, fn: (tenantId: string, data: Record<string, unknown>) => void): () => void {
  bus.on(event, fn);
  return () => bus.off(event, fn);
}
