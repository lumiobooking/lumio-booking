/**
 * rt423 — GOOGLE, CONNECTED BY ITSELF.
 *
 * "tôi muốn tự động hóa hết được không" — for a salon whose WordPress site
 * runs the Lumio plugin, Lumio's own read-only Google account (the service
 * account that already reads Drive) does, with no one at a Google screen:
 *
 *   1 asks Google for a site-verification code; the plugin prints it on the
 *     site; Google checks it → Lumio becomes a verified owner of the site;
 *   2 adds the site to Search Console and submits its sitemap;
 *   3 GA4: uses the salon's existing GA4 if Lumio can already see a property
 *     whose web stream is this site; otherwise creates one inside the
 *     agency's own GA account (named "Lumio Agency…") and the plugin prints
 *     its tag.
 *
 * Pure rules here; the service talks to Google.
 */
export const SETUP_KEY = 'google_setup';
export const SETUP_SCOPES = 'https://www.googleapis.com/auth/siteverification https://www.googleapis.com/auth/webmasters https://www.googleapis.com/auth/analytics.edit';
export const MIN_PLUGIN: [number, number, number] = [1, 8, 2];
export const RETRY_MINUTES = 50;
export const MAX_TRIES = 24;

export interface SetupState {
  site: string | null;            // the site this state is for (https://host[/path]/)
  token: string | null;           // the verification code (content of the meta tag)
  verifiedAt: string | null;
  gscAt: string | null;           // added to Search Console
  sitemapAt: string | null;
  sitemap: string | null;
  ga4Property: string | null;     // digits
  measurementId: string | null;   // G-XXXX, only when Lumio created the property (the plugin prints it)
  ga4Mode: 'matched' | 'created' | null;
  tries: number;
  lastTryAt: string | null;
  lastError: string | null;
}
export const EMPTY_SETUP: SetupState = { site: null, token: null, verifiedAt: null, gscAt: null, sitemapAt: null, sitemap: null, ga4Property: null, measurementId: null, ga4Mode: null, tries: 0, lastTryAt: null, lastError: null };

const str = (v: unknown, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const when = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
export function cleanSetup(raw: unknown): SetupState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    site: str(r.site), token: tokenOk(r.token) ? String(r.token) : null, verifiedAt: when(r.verifiedAt), gscAt: when(r.gscAt), sitemapAt: when(r.sitemapAt), sitemap: str(r.sitemap),
    ga4Property: /^\d{6,14}$/.test(String(r.ga4Property ?? '')) ? String(r.ga4Property) : null, measurementId: measurementOk(r.measurementId) ? String(r.measurementId) : null,
    ga4Mode: r.ga4Mode === 'matched' || r.ga4Mode === 'created' ? r.ga4Mode : null, tries: Math.max(0, Math.min(999, Number(r.tries) || 0)), lastTryAt: when(r.lastTryAt), lastError: str(r.lastError, 300),
  };
}

export const tokenOk = (v: unknown) => /^[A-Za-z0-9_-]{10,120}$/.test(String(v ?? ''));
export const measurementOk = (v: unknown) => /^G-[A-Z0-9]{4,15}$/.test(String(v ?? ''));
/** Google answers with the whole meta tag; the plugin only needs its content. */
export function tokenFrom(meta: unknown): string | null {
  const m = /content="([^"]+)"/.exec(String(meta ?? ''));
  const t = m ? m[1] : String(meta ?? '');
  return tokenOk(t) ? t : null;
}
/** The Search Console property for a site: its URL with a trailing slash. */
export function siteKey(siteUrl: string | null | undefined): string | null {
  try { const u = new URL(String(siteUrl ?? '')); if (u.protocol !== 'https:') return null; return `${u.origin}${u.pathname.replace(/\/+$/, '')}/`; } catch { return null; }
}
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
export function sameSite(a: string | null | undefined, b: string | null | undefined): boolean { return !!a && !!b && host(a) !== '' && host(a) === host(b); }
export function pluginReady(version: string | null | undefined): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ''));
  if (!m) return false;
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  for (let i = 0; i < 3; i++) if (v[i] !== MIN_PLUGIN[i]) return v[i] > MIN_PLUGIN[i];
  return true;
}
/** A sitemap the plugin reported, only on the site itself. */
export function sitemapFor(site: string, reported: unknown): string {
  const r = str(reported, 300);
  if (r && sameSite(r, site) && /^https:\/\//.test(r)) return r;
  return `${site}wp-sitemap.xml`;
}

/** The agency's GA account: the one Lumio can see whose name starts with "Lumio Agency". */
export function agencyAccount(summaries: unknown, override?: string | null): string | null {
  if (override && /^\d{5,14}$/.test(override)) return override;
  const list = ((summaries as { accountSummaries?: unknown[] } | null)?.accountSummaries ?? []) as { account?: string; displayName?: string }[];
  const hit = list.find((a) => /^lumio agency/i.test(String(a.displayName ?? '').trim()));
  const id = /^accounts\/(\d+)$/.exec(String(hit?.account ?? ''));
  return id ? id[1] : null;
}
export function propertiesOf(summaries: unknown, max = 150): { id: string; account: string }[] {
  const list = ((summaries as { accountSummaries?: unknown[] } | null)?.accountSummaries ?? []) as { account?: string; propertySummaries?: { property?: string }[] }[];
  const out: { id: string; account: string }[] = [];
  for (const a of list) for (const p of a.propertySummaries ?? []) { const m = /^properties\/(\d+)$/.exec(String(p.property ?? '')); if (m && out.length < max) out.push({ id: m[1], account: String(a.account ?? '') }); }
  return out;
}
/** A web stream of this site among a property's streams → its measurement id (or '' when it matches without one). */
export function streamFor(streams: unknown, site: string): string | null {
  const list = ((streams as { dataStreams?: unknown[] } | null)?.dataStreams ?? []) as { type?: string; webStreamData?: { defaultUri?: string; measurementId?: string } }[];
  const hit = list.find((s) => s.type === 'WEB_DATA_STREAM' && sameSite(s.webStreamData?.defaultUri, site));
  return hit ? String(hit.webStreamData?.measurementId ?? '') : null;
}

export type Step = 'site' | 'plugin' | 'token' | 'wait_tag' | 'verify' | 'gsc' | 'sitemap' | 'ga4' | 'done';
/** What to do next. `seen` = the verification code the site reported printing. */
export function nextStep(s: SetupState, site: string | null, version: string | null, seen: string | null, ga4Set: boolean): Step {
  if (!site) return 'site';
  if (!pluginReady(version)) return 'plugin';
  if (!s.verifiedAt) { if (!s.token) return 'token'; return seen === s.token ? 'verify' : 'wait_tag'; }
  if (!s.gscAt) return 'gsc';
  if (!s.sitemapAt) return 'sitemap';
  if (!ga4Set && !s.ga4Property) return 'ga4';
  return 'done';
}
/** Wait between tries: Google may not see a new tag yet (page caches), and a refusal should not hammer it. */
export function due(s: SetupState, now = Date.now()): boolean {
  if (s.tries >= MAX_TRIES) return false;
  return !s.lastTryAt || now - Date.parse(s.lastTryAt) >= RETRY_MINUTES * 60_000;
}

/** The owner's view: each step and where it stands. */
export function steps(s: SetupState, step: Step, opts: { gscReadable: boolean; ga4Readable: boolean; ga4Set: boolean }) {
  const st = (done: boolean, now: boolean) => (done ? 'done' : now ? 'doing' : 'todo');
  return [
    { key: 'site', label: 'Website có plugin Lumio 1.8.2 trở lên', status: st(step !== 'site' && step !== 'plugin', step === 'site' || step === 'plugin') },
    { key: 'verify', label: 'Xác minh website với Google', status: st(!!s.verifiedAt, step === 'token' || step === 'wait_tag' || step === 'verify') },
    { key: 'gsc', label: 'Thêm website vào Search Console', status: st(!!s.gscAt, step === 'gsc') },
    { key: 'sitemap', label: 'Gửi sơ đồ trang (sitemap)', status: st(!!s.sitemapAt, step === 'sitemap') },
    { key: 'ga4', label: s.ga4Mode === 'matched' ? 'Dùng GA4 có sẵn của website' : 'Tạo GA4 và gắn mã đo vào website', status: st(!!s.ga4Property || opts.ga4Set, step === 'ga4') },
    { key: 'read', label: 'Báo cáo đọc được số liệu Google', status: st(opts.gscReadable && opts.ga4Readable, step === 'done') },
  ] as { key: string; label: string; status: 'done' | 'doing' | 'todo' }[];
}
