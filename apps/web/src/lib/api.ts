// Thin client for the Lumio Booking backend API.
import { directable, sendDirect } from './store-direct';
import { blockText, outsideHoursText } from './desk-hours';
import { writeKind, successText, cacheable, cacheKey, GetCache, SLOW_NOTICE_MS, slowText, preservesCache } from './api-feedback';
import { notify, notifyOnce } from './feedback';
import { networkNotice, isAbortError, GET_RETRY_DELAY_MS } from './net-notice';

// The page is leaving (reload, link, an OAuth consent redirect). Requests the
// browser cancels on the way out are not a lost connection — see net-notice.
let pageUnloading = false;
let lastNetNoticeAt = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { pageUnloading = true; });
  window.addEventListener('pageshow', () => { pageUnloading = false; });
  // beforeunload can be cancelled; if the page is still here a moment later it did not leave.
  window.addEventListener('beforeunload', () => { pageUnloading = true; window.setTimeout(() => { pageUnloading = false; }, 4000); });
}
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

// Multi-branch: the salon owner/manager's currently selected branch. Read fresh
// from localStorage on every call so a switch takes effect immediately (and there
// is no load-order race with the AuthProvider). Single-salon users never set it.
export const ACTIVE_BRANCH_KEY = 'lumio_active_branch';
function activeBranchId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_BRANCH_KEY) || null;
  } catch {
    return null;
  }
}

// THE SALON THIS TAB BELIEVES IT IS WORKING IN. Sent with every request as
// X-Tenant-Id; the API refuses a request whose token is for another salon
// (SESSION_TENANT_MISMATCH). It is a second lock behind the per-tab session
// (lib/support-session.ts): were a tab ever to hold a page for salon A and a
// token for salon B, nothing would be written anywhere — the page reloads
// into whatever it really is, and says so.
let sessionTenantId: string | null = null;
export function setSessionTenant(id: string | null | undefined) { sessionTenantId = id ?? null; }
function tenantStamp(): Record<string, string> { return sessionTenantId ? { 'X-Tenant-Id': sessionTenantId } : {}; }
export const SESSION_TENANT_MISMATCH = 'SESSION_TENANT_MISMATCH';
let reloadedForMismatch = false;
function onTenantMismatch() {
  if (typeof window === 'undefined' || reloadedForMismatch) return;
  reloadedForMismatch = true;
  notify('error', 'Tab này đang ở một tiệm khác với phiên đăng nhập. Đang tải lại để về đúng tiệm… / This tab was working in a different salon than its session. Reloading…');
  window.setTimeout(() => window.location.reload(), 1200);
}

// Global handler invoked when an authenticated request is rejected with 401
// (i.e. the session/token expired). The AuthProvider registers a handler that
// clears the session and redirects to /login.
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string | null;
  body?: unknown;
  /**
   * A request the SCREEN made by itself, not the person (the new Inbox asking
   * for the AI's summary when a waiting conversation is opened). Its failure
   * is the caller's to handle: a red "failed" toast about something nobody
   * pressed is the opposite of the complaint the toasts exist to answer.
   */
  quiet?: boolean;
}

/**
 * Fetch an image from the API and hand back an object URL.
 *
 * An <img src> cannot carry an Authorization header, and the alternative —
 * putting the token in the query string — writes it into every proxy and
 * access log between here and the server. So the bytes come down through a
 * normal authenticated request and become a blob url the tag can use.
 *
 * Returns null when the server says there is no picture (204), which is a
 * normal answer for a Facebook profile Meta will not share.
 */
const imageCache = new Map<string, string | null>();

/**
 * The cache, read synchronously.
 *
 * `apiImage` already never refetches a face - but it is a Promise, so a
 * component that mounts with a cached picture still renders one frame of
 * initials before the microtask resolves. Do that on every list refresh and
 * the inbox blinks. Seeding useState from here means a face that has already
 * been fetched paints on the FIRST frame, and the blink has nowhere to happen.
 *
 * `undefined` = never asked. `null` = asked, Meta has no picture.
 */
export function apiImageCached(path: string): string | null | undefined {
  return imageCache.get(path);
}

/**
 * rt224 — at most 4 pictures in flight. The inbox asked for every face on the
 * list at once (239 avatar requests in a few minutes, 1.7 s each), and those
 * stood in the same queue as opening a conversation or sending a message.
 * Pictures now wait their turn; real work never waits behind them.
 */
const IMAGE_SLOTS = 4;
let imagesInFlight = 0;
const imageWaiters: (() => void)[] = [];
const imagePending = new Map<string, Promise<string | null>>();
async function imageSlot(): Promise<() => void> {
  if (imagesInFlight >= IMAGE_SLOTS) await new Promise<void>((r) => imageWaiters.push(r));
  imagesInFlight += 1;
  return () => { imagesInFlight -= 1; imageWaiters.shift()?.(); };
}

export async function apiImage(path: string, token: string): Promise<string | null> {
  // Cached per path for the life of the page: scrolling a list must not refetch
  // the same face, and switching filters must not either.
  if (imageCache.has(path)) return imageCache.get(path) ?? null;
  const pending = imagePending.get(path);
  if (pending) return pending;
  const p = (async () => {
    const release = await imageSlot();
    try { return await apiImageNow(path, token); } finally { release(); imagePending.delete(path); }
  })();
  imagePending.set(path, p);
  return p;
}

async function apiImageNow(path: string, token: string): Promise<string | null> {
  if (imageCache.has(path)) return imageCache.get(path) ?? null;
  try {
    const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 204 || !res.ok) { imageCache.set(path, null); return null; }
    const blob = await res.blob();
    if (!blob.size) { imageCache.set(path, null); return null; }
    const url = URL.createObjectURL(blob);
    imageCache.set(path, url);
    return url;
  } catch {
    imageCache.set(path, null);
    return null;
  }
}

/** rt361: a file from our own API as a Blob (with the session's tenant stamp), for drawing on a canvas. */
export async function apiBlob(path: string, token: string | null, timeoutMs = 120_000): Promise<Blob> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...tenantStamp() },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new ApiError('Không tải được file', res.status, null);
  return res.blob();
}

/**
 * Open a Server-Sent Events stream with the normal Authorization header.
 *
 * Not EventSource: that cannot set headers, which would force the JWT into the
 * query string — and query strings end up in proxy and access logs. fetch() with
 * a stream reader keeps the token where every other request puts it.
 *
 * Calls `onEvent` with the event name for each frame. Returns a function that
 * closes the stream.
 */
export function apiStream(
  path: string,
  token: string,
  onEvent: (name: string) => void,
  onError?: () => void,
): () => void {
  const ctrl = new AbortController();
  const branch = activeBranchId();
  void (async () => {
    try {
      const res = await fetch(`${API_URL}${path}`, {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
          ...(branch ? { 'X-Branch-Id': branch } : {}),
          ...tenantStamp(),
        },
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) { onError?.(); return; }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        // Frames are separated by a blank line. Anything not yet terminated
        // stays in the buffer — a frame split across two network packets must
        // not be read as two half frames.
        let i = buf.indexOf('\n\n');
        while (i !== -1) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const m = /^event:\s*(\S+)/m.exec(frame);
          // A frame with no event name is the keep-alive comment; ignore it.
          if (m) onEvent(m[1]);
          i = buf.indexOf('\n\n');
        }
      }
      onError?.();
    } catch {
      // Aborting on unmount lands here too, which is why the caller decides
      // whether a reconnect is wanted rather than this function retrying.
      onError?.();
    }
  })();
  return () => ctrl.abort();
}

// The 15-second GET memory. Navigating back to a page you left five seconds
// ago should not feel like visiting it for the first time. Any write wipes it
// wholesale — see api-feedback.ts for the reasoning behind both numbers.
const getCache = new GetCache();

/** The language the toasts speak. The i18n hook lives in React; this does not,
 *  so the provider tells us once and we remember. Defaults to Vietnamese. */
let toastVi = true;
export function setFeedbackLang(vi: boolean) { toastVi = vi; }

/**
 * Send one real file — a photo or a clip off a phone.
 *
 * Deliberately not routed through `apiFetch`: that one sets a JSON content type
 * and stringifies the body, and a multipart upload needs the browser to write
 * its own boundary header. It also skips the GET cache and the slow-request
 * notice, because an upload is neither.
 *
 * `onProgress` exists because this is the one request in the app where a
 * wordless wait is measured in tens of seconds on a shop's phone data, and a
 * spinner with no number reads as broken.
 */
export function apiUpload(
  path: string,
  file: File,
  token: string | null,
  onProgress?: (pct: number) => void,
  /** Extra form fields sent with the file (e.g. the picture hash for the wrong-salon check). */
  fields?: Record<string, string | null | undefined>,
  /** rt293: the person pressed "Huỷ" — the request is aborted and rejects with UPLOAD_CANCELLED. */
  signal?: AbortSignal,
): Promise<{ url: string; kind: 'image' | 'video'; guard?: unknown }> {
  const server = () => uploadThroughServer(path, file, token, onProgress, fields, signal);
  if (!directable(path, file)) return server();
  // rt749: a clip goes straight to the media store when it can
  return sendDirect(directApi(token), file, { signal, phash: fields?.phash, onProgress: onProgress && ((n, all) => onProgress(Math.round((n / all) * 100))) }).then((r) => {
    if (r === 'cancelled') throw new ApiError(UPLOAD_CANCELLED, 0, null);
    return r ?? server();
  });
}
const directApi = (token: string | null) => ({ post: <T,>(path: string, body: unknown) => apiFetch<T>(path, { method: 'POST', token, body, quiet: true }) });

function uploadThroughServer(
  path: string, file: File, token: string | null, onProgress?: (pct: number) => void, fields?: Record<string, string | null | undefined>, signal?: AbortSignal,
): Promise<{ url: string; kind: 'image' | 'video'; guard?: unknown }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new ApiError(UPLOAD_CANCELLED, 0, null)); return; }
    const form = new FormData();
    for (const [k, v] of Object.entries(fields ?? {})) if (v) form.append(k, v);
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const branch = activeBranchId();
    if (branch) xhr.setRequestHeader('X-Branch-Id', branch);
    if (sessionTenantId) xhr.setRequestHeader('X-Tenant-Id', sessionTenantId);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let body: unknown = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* server sent no JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as { url: string; kind: 'image' | 'video'; guard?: unknown });
      } else {
        const msg = (body as { message?: string })?.message;
        reject(new ApiError(msg || 'Không tải lên được', xhr.status, body));
      }
    };
    xhr.onerror = () => reject(new ApiError('Mất kết nối khi đang tải lên', 0, null));
    xhr.onabort = () => reject(new ApiError(UPLOAD_CANCELLED, 0, null));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

/** rt293: what an upload the person cancelled rejects with. */
export const UPLOAD_CANCELLED = 'UPLOAD_CANCELLED';

/** Any multipart form, with upload progress. `apiUpload` above is the one-file case of this. */
export function apiUploadForm<T = unknown>(
  path: string,
  form: FormData,
  token: string | null,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
  /** rt339: a 100 MB clip on shop wifi needs longer than the default two minutes. */
  timeoutMs = 120_000,
): Promise<T> {
  const server = () => formThroughServer<T>(path, form, token, onProgress, signal, timeoutMs); const file = path === '/uploads/post-video' ? form.get('file') : null;
  if (!directable(path, file)) return server();
  return sendDirect(directApi(token), file, { signal, phash: (form.get('phash') as string | null) ?? null, onProgress, timeoutMs: Math.max(timeoutMs, 10 * 60_000) }).then((r) => {
    if (r === 'cancelled') throw new ApiError('cancelled', 0, null);
    return r ? (r as T) : server();
  });
}

function formThroughServer<T>(path: string, form: FormData, token: string | null, onProgress: ((loaded: number, total: number) => void) | undefined, signal: AbortSignal | undefined, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new ApiError('cancelled', 0, null)); return; }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.onabort = () => reject(new ApiError('cancelled', 0, null));
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const branch = activeBranchId();
    if (branch) xhr.setRequestHeader('X-Branch-Id', branch);
    if (sessionTenantId) xhr.setRequestHeader('X-Tenant-Id', sessionTenantId);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total); };
    xhr.onload = () => {
      let body: unknown = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* no JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new ApiError((body as { message?: string })?.message || 'Không tải lên được', xhr.status, body));
    };
    xhr.onerror = () => reject(new ApiError('Mất kết nối khi đang tải lên', 0, null));
    xhr.ontimeout = () => reject(new ApiError('Mạng chậm quá, thử lại', 0, null));
    xhr.timeout = timeoutMs;
    xhr.send(form);
  });
}

/**
 * A live refresh is happening: for the next moment every GET reads the
 * server, not the 15-second memory. A screen refreshes on a timer or a nudge
 * BECAUSE something may have changed — answering it from memory is exactly
 * how a booking made at the desk reached the calendar thirty seconds later,
 * and how the customer's iPad trailed the register by ten. Called by
 * useLive / useLiveRefresh / useLiveEvents before they run the screen's load.
 */
let liveUntil = 0;
export function liveRead(ms = 2_000): void { liveUntil = Math.max(liveUntil, Date.now() + ms); }

export async function apiFetch<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', token, body } = options;

  const branch = activeBranchId();

  // Serve a fresh-enough GET from memory: hopping between two screens stops
  // re-downloading a world that is seconds old from a server an ocean away.
  const key = cacheKey(path, token, branch);
  if (cacheable(method, path) && Date.now() > liveUntil) {
    const hit = getCache.get(key);
    if (hit.hit) return hit.data as T;
    // The same GET already on the wire: share it. The shell asks for
    // /me/tenant three times and /content/posts twice on one paint, and the
    // cache only fills once an answer is back — so all of them went out.
    const flying = inFlight.get(key);
    if (flying) return flying as Promise<T>;
    const p = fetchOnce<T>(path, options, key).finally(() => { if (inFlight.get(key) === p) inFlight.delete(key); });
    inFlight.set(key, p);
    return p;
  }
  return fetchOnce<T>(path, options, key);
}

/** GETs in progress, by cache key, so parallel duplicates collapse into one request. */
const inFlight = new Map<string, Promise<unknown>>();

async function fetchOnce<T>(path: string, options: ApiOptions, key: string): Promise<T> {
  const { method = 'GET', token, body, quiet = false } = options;
  const branch = activeBranchId();

  // If the answer takes long enough that the app starts to look dead, say WHY.
  // Render spins the API down when idle; the first request of the morning can
  // take tens of seconds, and a wordless spinner that long reads as "broken".
  // rt220: a background read (quiet) never raises it, and it is said once at a time, not once per request.
  const slowTimer = setTimeout(() => { if (!quiet) notifyOnce('info', slowText(toastVi)); }, SLOW_NOTICE_MS);

  const send = () => fetch(`${API_URL}${path}`, {
    method,
    headers: {
      // Only with a body. A Content-Type on a GET made every request
      // "non-simple", which cost a CORS preflight on each one.
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(branch ? { 'X-Branch-Id': branch } : {}),
      ...tenantStamp(),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let res: Response | null = null;
  let failure: unknown = null;
  try {
    res = await send();
  } catch (e) {
    failure = e;
    // A read that failed is tried once more, quietly: a laptop waking from
    // sleep, a Wi-Fi hand-off or a deploy swapping servers are all gone a
    // second later. A WRITE is never repeated here — it might have landed.
    if (method === 'GET' && !isAbortError(e) && !pageUnloading) {
      await new Promise((r) => setTimeout(r, GET_RETRY_DELAY_MS));
      try { res = await send(); failure = null; } catch (e2) { failure = e2; }
    }
  }
  clearTimeout(slowTimer);
  if (!res) {
    const notice = networkNotice({
      method, aborted: isAbortError(failure), unloading: pageUnloading,
      online: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
      now: Date.now(), lastShownAt: lastNetNoticeAt, vi: toastVi,
    });
    if (notice) { lastNetNoticeAt = Date.now(); notify(notice.kind, notice.text); }
    throw failure;
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // Only treat 401 as a session expiry when we actually sent a token; a 401
    // from the login request itself (wrong password) must NOT trigger a redirect.
    if (res.status === 401 && token) {
      onUnauthorized?.();
    }
    const message =
      (data && typeof data === 'object' && 'message' in data && String((data as any).message)) ||
      `Request failed (${res.status})`;
    if (res.status === 403 && message === SESSION_TENANT_MISMATCH) { onTenantMismatch(); throw new ApiError(message, res.status, data); }
    // EVERY failure is announced, even where a page also shows its own banner.
    // The complaint this answers is "I pressed it and nothing told me anything"
    // — an error that only lands in a corner of one page is exactly that.
    // Codes the server puts in front of a refusal, made readable (body keeps the original).
    const shown = blockText(outsideHoursText(message, toastVi), toastVi);
    if (method !== 'GET' && !quiet && !(res.status === 401 && token)) notify('error', shown);
    throw new ApiError(shown, res.status, data);
  }

  if (method === 'GET') {
    if (cacheable(method, path)) getCache.set(key, data);
  } else {
    // The world changed: every remembered answer is now suspect — except for
    // the bookkeeping writes (read-marks, push renewals) that change nothing a
    // GET ever showed. See CACHE_PRESERVING for why the read-mark matters.
    if (!preservesCache(method, path)) getCache.clear();
    // The receipt. Only for things a person did on purpose — see writeKind.
    if (writeKind(method, path) === 'announce') notify('success', successText(path, toastVi));
  }

  return data as T;
}
