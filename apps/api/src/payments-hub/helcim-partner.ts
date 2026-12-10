/**
 * rt259 — Helcim Integration Partner: the pure parts.
 *
 * Lumio Agency LLC is a Helcim partner. Three things follow from it:
 *  1. Every request Lumio sends to Helcim carries our partner token (header
 *     `partner-token`), so Helcim can attribute the transaction and pay the
 *     revenue share. Read from the server env HELCIM_PARTNER_TOKEN only —
 *     never in code, never sent to a browser.
 *  2. Each salon signs up for Helcim through ITS OWN link:
 *     https://hub.helcim.com/signup/register?pt=<partner token>&cid=<connected account id>
 *     The cid is a random id we keep per salon (not the tenant uuid), so the
 *     webhook can tell us which salon finished signing up.
 *  3. When Helcim approves the salon it POSTs a webhook with that cid and the
 *     salon's own API token. The webhook is signed (Svix-style): HMAC-SHA256 of
 *     `${webhook-id}.${webhook-timestamp}.${raw body}` with the base64-decoded
 *     Verifier Token (env HELCIM_WEBHOOK_VERIFIER); header `webhook-signature`
 *     holds one or more space-separated `v1,<base64>` values.
 *
 * Sources: devdocs.helcim.com (integration-partner-program,
 * connected-account-registrations, connected-account-webhooks).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

export const HELCIM_SIGNUP_BASE = 'https://hub.helcim.com/signup/register';
/** A signed webhook older (or newer) than this is refused as a replay. */
export const WEBHOOK_TOLERANCE_SEC = 5 * 60;

export function partnerToken(env: NodeJS.ProcessEnv = process.env): string | null {
  const t = String(env.HELCIM_PARTNER_TOKEN ?? '').trim();
  return /^[A-Za-z0-9_-]{8,128}$/.test(t) ? t : null;
}

/** A new connected-account id: 24 url-safe characters, prefixed so it is recognisable in Helcim's dashboard. */
export function newConnectedAccountId(): string {
  return 'lm_' + randomBytes(18).toString('base64url');
}

export function isConnectedAccountId(v: unknown): v is string {
  return typeof v === 'string' && /^lm_[A-Za-z0-9_-]{16,40}$/.test(v);
}

export function signupLink(pt: string, cid: string): string {
  const u = new URL(HELCIM_SIGNUP_BASE);
  u.searchParams.set('pt', pt);
  u.searchParams.set('cid', cid);
  return u.toString();
}

/** The Verifier Token as HMAC key bytes (`whsec_` prefix tolerated). Null when unset or malformed. */
export function verifierKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const raw = String(env.HELCIM_WEBHOOK_VERIFIER ?? '').trim().replace(/^whsec_/, '');
  if (!raw) return null;
  try {
    const b = Buffer.from(raw, 'base64');
    return b.length >= 16 ? b : null;
  } catch {
    return null;
  }
}

export function signWebhook(key: Buffer, id: string, timestamp: string, body: string | Buffer): string {
  return createHmac('sha256', key).update(`${id}.${timestamp}.`).update(body).digest('base64');
}

/**
 * True when the request is really from Helcim: a known signature over this
 * exact body, within the time window. Constant-time comparison.
 */
export function verifyWebhook(
  key: Buffer,
  headers: { id?: string | null; timestamp?: string | null; signature?: string | null },
  rawBody: string | Buffer,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  const id = String(headers.id ?? '').trim();
  const ts = String(headers.timestamp ?? '').trim();
  const sig = String(headers.signature ?? '').trim();
  if (!id || !/^\d{9,11}$/.test(ts) || !sig) return false;
  if (Math.abs(nowSec - Number(ts)) > WEBHOOK_TOLERANCE_SEC) return false;
  const want = Buffer.from(signWebhook(key, id, ts, rawBody));
  return sig.split(/\s+/).some((part) => {
    const v = part.includes(',') ? part.slice(part.indexOf(',') + 1) : part;
    const got = Buffer.from(v);
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

export interface ConnectedAccountEvent { event: string; connectedAccountId: string; apiToken: string | null }

/** The webhook body, read defensively. Null when it is not a connected-account event. */
export function readEvent(body: unknown): ConnectedAccountEvent | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const cid = b.connectedAccountId ?? b.cid;
  if (!isConnectedAccountId(cid)) return null;
  const event = String(b.event ?? '').trim().toLowerCase().slice(0, 40);
  if (!event) return null;
  // rt394: any printable token. Helcim's API tokens are not promised to be
  // [A-Za-z0-9._-] — a token with "!", "#" or "=" was silently dropped and the
  // salon stayed "approved" but never connected.
  const tok = typeof b.apiToken === 'string' && /^[\x21-\x7E]{16,512}$/.test(b.apiToken.trim()) ? b.apiToken.trim() : null;
  return { event, connectedAccountId: cid, apiToken: tok };
}
