import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Signed, short-lived addresses for the AI Video player.
 *
 * The editor draws footage onto a canvas and the browser encodes the MP4, so
 * every clip must load with CORS (`crossOrigin="anonymous"`, ranged fetches).
 * The salon's media host makes no CORS promise, so the player reads footage
 * through the API instead: `/api/ai-video/file?t=<token>`.
 *
 * The token names ONE file of ONE salon and expires. It is minted only by the
 * detail endpoint, after the tenant check, for a URL read from that salon's
 * own rows — so the proxy can never be pointed at an arbitrary address (no
 * SSRF) or at another salon's file.
 */
const secret = (env: Record<string, string | undefined> = process.env) => {
  const k = String(env.JWT_SECRET || env.APP_SECRET || '').trim();
  if (k.length < 16) throw new Error('JWT_SECRET is not set');
  return `av-file:${k}`;
};

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s: string) => Buffer.from(s, 'base64url').toString('utf8');
const sig = (body: string, env?: Record<string, string | undefined>) => createHmac('sha256', secret(env)).update(body).digest('base64url').slice(0, 43);

export function signFile(tenantId: string, url: string, ttlSec = 6 * 3600, now = Date.now(), env?: Record<string, string | undefined>): string {
  const body = b64(JSON.stringify({ t: tenantId, u: url, e: Math.floor(now / 1000) + ttlSec }));
  return `${body}.${sig(body, env)}`;
}

export function readFileToken(token: string, now = Date.now(), env?: Record<string, string | undefined>): { tenantId: string; url: string } | null {
  const [body, mac] = String(token ?? '').split('.');
  if (!body || !mac) return null;
  const want = sig(body, env);
  const a = Buffer.from(mac);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const j = JSON.parse(unb64(body)) as { t?: unknown; u?: unknown; e?: unknown };
    if (typeof j.t !== 'string' || typeof j.u !== 'string' || typeof j.e !== 'number') return null;
    if (j.e * 1000 < now) return null;
    if (!/^https:\/\//.test(j.u)) return null;
    return { tenantId: j.t, url: j.u };
  } catch {
    return null;
  }
}

/** The proxied address the browser uses. Relative: the web app proxies /api to the API. */
export const fileHref = (base: string, token: string) => `${base}/ai-video/file?t=${encodeURIComponent(token)}`;
