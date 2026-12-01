/**
 * rt262 — A SALON ON TRIAL STOPS AT ITS ALLOWANCE.
 *
 * A trial salon has not paid anything, so it is never billed for going over —
 * instead its texts stop at the plan's monthly allowance (counted in parts,
 * as Twilio bills them). Only texts Lumio pays for are capped (the platform
 * Twilio account); a salon sending on its own Twilio or eSMS keys is not.
 * A paying salon is never stopped here: it is billed for the overage instead.
 * Pure.
 */
export const TRIAL_DEFAULT_SMS = 100;

export interface TrialSmsState {
  status: string | null | undefined;
  exempt?: boolean | null;
  /** The plan's monthly SMS parts (null/0 → the trial default). */
  included: number | null | undefined;
  /** Parts already sent this month (UTC month). */
  usedParts: number;
  /** Parts this text would take. */
  parts: number;
}

/** The hold reason when this text would take a trial salon past its allowance, else null. */
export function trialSmsHold(s: TrialSmsState): string | null {
  if (String(s.status ?? '').toUpperCase() !== 'TRIALING' || s.exempt) return null;
  const cap = s.included && s.included > 0 ? Math.floor(s.included) : TRIAL_DEFAULT_SMS;
  const need = Math.max(1, Math.floor(s.parts || 1));
  if (s.usedParts + need <= cap) return null;
  return `Đã dùng hết ${cap} phần SMS của thời gian dùng thử tháng này — nâng cấp gói để tiếp tục gửi. · Trial SMS allowance (${cap} parts) used up — upgrade to keep sending.`;
}
