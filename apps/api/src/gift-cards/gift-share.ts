/**
 * rt532 — the gift page. A card bought for someone else used to arrive as a
 * code in a text message. Now it arrives as a page: the salon's card face,
 * who it is from, what they wrote, the balance, and a button to book.
 *
 * The page is opened by an unguessable token (/g/{token}), never by the code:
 * the code is what spends the money, so it must not be the address too.
 * Pure: the token, the message's cleaning, and what the page may show.
 */
import { randomBytes } from 'crypto';

export const GIFT_MESSAGE_MAX = 300;

export function newShareToken(): string {
  return randomBytes(12).toString('base64url');
}

export function isShareToken(t: unknown): t is string {
  return typeof t === 'string' && /^[A-Za-z0-9_-]{12,40}$/.test(t);
}

/** Keeps line breaks (a short letter), drops control characters, bounds the length. */
export function cleanGiftMessage(raw: unknown): string | null {
  const s = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return s ? s.slice(0, GIFT_MESSAGE_MAX) : null;
}

export interface GiftPageRow {
  code: string; initialCents: number; balanceCents: number; currency: string; status: string;
  purchaserName: string | null; recipientName: string | null; giftMessage: string | null; expiresAt: Date | null;
}

/**
 * What the recipient sees. Only first names (the page can be forwarded), no
 * contact, no salon-side note. The code shows — it is their card — but a
 * void or spent card says so instead of offering it.
 */
export function giftPage(c: GiftPageRow, now = new Date()) {
  const first = (n: string | null) => (n ? n.trim().split(/\s+/)[0].slice(0, 40) : null);
  const expired = !!c.expiresAt && c.expiresAt.getTime() < now.getTime();
  const state = c.status === 'VOID' ? 'void' : expired ? 'expired' : c.balanceCents <= 0 ? 'used' : 'active';
  return {
    state,
    from: first(c.purchaserName),
    to: first(c.recipientName),
    message: c.giftMessage ?? null,
    amountCents: c.initialCents,
    balanceCents: Math.max(0, c.balanceCents),
    currency: c.currency,
    code: state === 'active' ? c.code : null,
    expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
  };
}
