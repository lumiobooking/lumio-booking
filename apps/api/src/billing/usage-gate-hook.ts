/**
 * rt264 — the one door SMS, AI Hotline and the chatbot ask before spending.
 *
 * Those modules sit BELOW BillingModule (billing imports voice, voice imports
 * notifications), so they cannot inject the gate service. It registers itself
 * here when it starts; until then — and on any error — the answer is "go":
 * a database hiccup must never cost a customer a booking confirmation.
 */
import type { UsageKind } from './usage-gate';

export interface UsageGateAnswer { allow: boolean; reason?: string }
type Check = (tenantId: string, kind: UsageKind, units: number) => Promise<UsageGateAnswer>;

let impl: Check | null = null;

export function registerUsageGate(fn: Check | null): void {
  impl = fn;
}

export async function usageAllowed(tenantId: string | null | undefined, kind: UsageKind, units = 1): Promise<UsageGateAnswer> {
  if (!impl || !tenantId) return { allow: true };
  try {
    return await impl(tenantId, kind, units);
  } catch {
    return { allow: true };
  }
}
