/**
 * rt493 — WHO PAYS FOR THIS TEXT.
 *
 * The plan's SMS limit, the trial cap and the spend guard must hold for every
 * text Lumio pays for. They were tied to "sent through the platform's env
 * Twilio", but most salons carry a COPY of Lumio's own Twilio account in their
 * settings (same Account SID), and without the env SID set those copies read as
 * "the salon's own account" — so no limit ever applied and Lumio paid for every
 * text past every plan (Amy's 560/100, Nancy's 289/100 in Dec 2026).
 *
 * A Twilio account is Lumio's when its SID is the env SID, is listed in
 * TWILIO_PLATFORM_SIDS, or is shared by several salons (a salon's own account
 * is never shared). Pure.
 */
export const SHARED_SID_MIN = 3;
const SID = /^AC[0-9a-f]{32}$/i;

export function platformSids(env: Record<string, string | undefined>, rows: { tenantId: string; sid: string | null | undefined }[], min = SHARED_SID_MIN): Set<string> {
  const out = new Set<string>();
  for (const s of [env.TWILIO_ACCOUNT_SID, ...String(env.TWILIO_PLATFORM_SIDS ?? '').split(',')]) {
    const v = String(s ?? '').trim();
    if (SID.test(v)) out.add(v);
  }
  const by = new Map<string, Set<string>>();
  for (const r of rows) {
    const v = String(r.sid ?? '').trim();
    if (!SID.test(v)) continue;
    const set = by.get(v) ?? new Set<string>();
    set.add(r.tenantId);
    by.set(v, set);
  }
  for (const [sid, tenants] of by) if (tenants.size >= min) out.add(sid);
  return out;
}

/** Does Lumio pay for this text (so the plan's limits apply)? */
export function lumioPays(x: { sms: boolean; vn: boolean; platformTwilio: boolean; ownTwilio: boolean; sid: string | null | undefined; platform: Set<string> }): boolean {
  if (!x.sms || x.vn) return false;
  if (x.platformTwilio) return true;
  return x.ownTwilio && x.platform.has(String(x.sid ?? '').trim());
}
