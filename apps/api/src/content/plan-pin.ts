/**
 * rt494 — a password on the client's plan link.
 *
 * The link alone used to be the whole credential. Now the page also asks for
 * a short PIN: 0000 until the Lumio team sets one for the salon in the admin
 * ("đặt mật khẩu thay khách"). The PIN is never stored, only its salted hash.
 *
 * After a correct PIN the browser holds an access key: an HMAC of the link's
 * own secret and the current PIN hash. So the key dies when the link is
 * revoked or renewed, and when the team changes the PIN — no session table.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

export const DEFAULT_PIN = '0000';
export const PIN_KEY = 'plan_link_pin';
/** The guard's refusal text; the web page reads `code` to show the PIN screen. */
export const PIN_REQUIRED = 'PLAN_PIN_REQUIRED';

export interface PinRow { salt?: string; hash?: string; updatedAt?: string }

/** 4–8 digits, or null. Spaces are forgiven; anything else is not a PIN. */
export function cleanPin(v: unknown): string | null {
  const s = String(v ?? '').replace(/\s+/g, '');
  return /^\d{4,8}$/.test(s) ? s : null;
}

export function hashPin(salt: string, pin: string): string {
  return createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

export function newPinRow(pin: string, now = new Date()): PinRow {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: hashPin(salt, pin), updatedAt: now.toISOString() };
}

export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8'); const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Is `pin` this salon's PIN? No custom row → the default 0000. */
export function pinMatches(row: PinRow | null | undefined, pin: unknown): boolean {
  const p = cleanPin(pin);
  if (!p) return false;
  if (row?.salt && row?.hash) return sameText(hashPin(row.salt, p), row.hash);
  return p === DEFAULT_PIN;
}

/** The browser's access key for this link + this PIN. */
export function accessKey(linkSecret: string, row: PinRow | null | undefined): string {
  return createHmac('sha256', linkSecret).update(`plan-pin|${row?.hash ?? 'default'}`).digest('base64url');
}

export function pinState(row: PinRow | null | undefined): { custom: boolean; updatedAt: string | null } {
  return { custom: Boolean(row?.salt && row?.hash), updatedAt: row?.hash ? row.updatedAt ?? null : null };
}
