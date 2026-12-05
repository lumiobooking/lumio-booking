/**
 * rt300 — the optional Email step on the check-in kiosk.
 *
 * The email is typed on the device keyboard (the salon keys have no @); the
 * common endings are one tap. Anything that doesn't look like an email is not
 * sent — the step is optional and must never block a check-in.
 */
export const EMAIL_ENDS = ['@gmail.com', '@yahoo.com', '@hotmail.com', '@icloud.com', '@outlook.com'];

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e.trim());

/** Tap an ending: replaces whatever follows the @ (or adds it). */
export function withEnding(v: string, end: string): string {
  const at = v.indexOf('@');
  return (at >= 0 ? v.slice(0, at) : v).trim().replace(/\s+/g, '') + end;
}
