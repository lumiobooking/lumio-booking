/**
 * rt263b — WHO IS REALLY ON TRIAL.
 *
 * `tenant.subscriptionStatus` defaults to TRIALING and is never moved off it
 * for most salons (agency clients, salons billed by invoice), so on its own it
 * says nothing: on 02/12/2026 115 of 117 salons read TRIALING, Amy's included.
 * A salon is on trial only while it is TRIALING, not exempt, and still inside
 * its plan's trial days counted from when the salon was created (14 by
 * default). After that it is billed like any other salon. Pure.
 */
export const DEFAULT_TRIAL_DAYS = 14;

export function onTrial(t: { subscriptionStatus?: string | null; billingExempt?: boolean | null; createdAt?: Date | string | null; plan?: { trialDays?: number | null } | null } | null | undefined, now: Date = new Date()): boolean {
  if (!t || String(t.subscriptionStatus ?? '') !== 'TRIALING' || t.billingExempt) return false;
  if (!t.createdAt) return false;
  const created = new Date(t.createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  const days = t.plan?.trialDays && t.plan.trialDays > 0 ? t.plan.trialDays : DEFAULT_TRIAL_DAYS;
  return now.getTime() < created + days * 86_400_000;
}
