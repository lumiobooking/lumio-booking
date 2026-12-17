/**
 * rt482 — "GỬI ẢNH BẰNG MÃ QR Ở QUẦY".
 *
 * The owner's team works online: nobody from Lumio can stand in the salon with
 * a camera, and the salon owner cannot be asked for anything that takes skill.
 * So the photo comes the easy way: a QR on the counter, the technician scans
 * it with their own phone after finishing a set, picks the photo, done — no
 * login, no app, nothing to learn. The photo lands in the salon's own bin,
 * where it is read and judged like any other.
 *
 * The code on the QR is the whole credential: it belongs to one salon's row
 * (or to none), can be turned off, and can be replaced (the old QR then dies).
 */
export const DROP_KEY = 'photo_drop';
/** What one salon's counter may send in a day — a wall against a leaked QR. */
export const DROP_PER_DAY = 60;
export interface DropSetting { code: string; enabled: boolean; createdAt: string }

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // no look-alikes; typed from a printed card if the camera fails
export const CODE_LEN = 16;
export function makeCode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
export const isCode = (x: unknown): x is string => typeof x === 'string' && x.length === CODE_LEN && [...x].every((c) => ALPHABET.includes(c));

export function cleanDrop(raw: unknown): DropSetting | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null;
  if (!r || !isCode(r.code)) return null;
  return { code: r.code, enabled: r.enabled !== false, createdAt: typeof r.createdAt === 'string' ? r.createdAt : '' };
}
