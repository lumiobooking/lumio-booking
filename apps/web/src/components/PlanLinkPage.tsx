'use client';

/**
 * The page behind the client's link: /plan/{token}, and the older
 * /review-posts/{token} (links already sitting in group chats keep working
 * and get the same month view).
 *
 * The token in the URL is the whole credential — the server resolves it to
 * exactly one salon or refuses (api post-review.ts). No shell and no
 * navigation: someone arriving from Zalo sees their plan and nothing that
 * hints at what else lives on this domain. Vietnamese by default — the owners
 * this link is sent to read Vietnamese.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { PlanLinkView } from './PlanLinkView';
import { PlanPinGate } from './PlanPinGate';
import { AutoTranslate } from './AutoTranslate';
import type { ReviewApi, ReviewFeed, ReviewMsg } from './PostReview';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

// rt494: the PIN screen's access key rides on every call. A 401 with this code
// means the key is missing or stale (PIN changed, link renewed) → ask again.
const PIN_REQUIRED = 'PLAN_PIN_REQUIRED';
const keyStore = (token: string) => `lumio_plan_key:${token}`;
const readKey = (token: string) => { try { return window.localStorage.getItem(keyStore(token)) ?? ''; } catch { return ''; } };
const writeKey = (token: string, key: string) => { try { if (key) window.localStorage.setItem(keyStore(token), key); else window.localStorage.removeItem(keyStore(token)); } catch { /* private mode: key lives in memory */ } };

let onLocked: (() => void) | null = null;
let planKey = '';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(planKey ? { 'x-plan-key': planKey } : {}), ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (res.status === 401 && (body as { code?: string })?.code === PIN_REQUIRED) {
    onLocked?.();
    throw new Error('Nhập mật khẩu để xem.');
  }
  if (!res.ok) throw new Error((body as { message?: string })?.message || 'Không tải được, thử lại giúp em.');
  return body as T;
}

/** rt659: one file through the link's own door — multipart, with the key the PIN screen handed out. */
function sendForm<T>(path: string, form: FormData, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    if (planKey) xhr.setRequestHeader('x-plan-key', planKey);
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      let body: unknown = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* no JSON */ }
      if (xhr.status === 401 && (body as { code?: string })?.code === PIN_REQUIRED) { onLocked?.(); reject(new Error('Nhập mật khẩu để xem.')); return; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new Error((body as { message?: string })?.message || 'Không tải lên được'));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi đang tải lên'));
    xhr.ontimeout = () => reject(new Error('Mạng chậm quá, thử lại'));
    xhr.send(form);
  });
}

export function PlanLinkPage() {
  const params = useParams();
  const token = String((params as Record<string, string | string[]>)?.token ?? '');
  const [vi, setVi] = useState<boolean>(() => {
    try { return (window.localStorage.getItem('lumio_lang') ?? 'vi') !== 'en'; } catch { return true; }
  });

  // A client opening the link has never chosen a theme: show the light page
  // (as approved in the mockup). Someone who picked dark on this device keeps it.
  useEffect(() => {
    let chosen: string | null = null;
    try { chosen = window.localStorage.getItem('lumio.theme.v2'); } catch { /* private mode */ }
    if (chosen === 'dark' || document.documentElement.dataset.theme === 'light') return;
    document.documentElement.dataset.theme = 'light';
    return () => { delete document.documentElement.dataset.theme; };
  }, []);

  // rt494: no key yet → the PIN screen first; nothing else is fetched until it opens.
  const [key, setKey] = useState<string>('');
  const [ready, setReady] = useState(false);
  useEffect(() => { const k = readKey(token); planKey = k; setKey(k); setReady(true); }, [token]);
  useEffect(() => {
    onLocked = () => { planKey = ''; writeKey(token, ''); setKey(''); };
    return () => { onLocked = null; };
  }, [token]);
  async function unlock(pin: string) {
    const r = await call<{ key: string }>(`/public/review/${encodeURIComponent(token)}/pin/unlock`, { method: 'POST', body: JSON.stringify({ pin }) });
    planKey = r.key; writeKey(token, r.key); setKey(r.key);
  }

  const api = useMemo<ReviewApi>(() => {
    const base = `/public/review/${encodeURIComponent(token)}`;
    return {
      needsName: true, // no account behind this door — ask once, remember on the device
      feed: () => call<ReviewFeed>(base),
      approve: (postId, name) => call(`${base}/posts/${postId}/approve`, { method: 'POST', body: JSON.stringify({ name }) }),
      comments: (postId) => call<{ messages: ReviewMsg[] }>(`${base}/posts/${postId}/comments`),
      comment: (postId, body, name) => call(`${base}/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ name, body }) }),
      approveIdea: (day, name) => call(`${base}/plan/${day}/approve`, { method: 'POST', body: JSON.stringify({ name }) }),
      changeIdea: (day, body, name) => call(`${base}/plan/${day}/change`, { method: 'POST', body: JSON.stringify({ name, body }) }),
      media: {
        read: () => call(`${base}/media/view`),
        io: {
          upload: (kind, form, timeoutMs) => sendForm<{ url: string }>(`${base}/media/${kind}`, form, timeoutMs),
          add: (body) => call(`${base}/media/assets`, { method: 'POST', body: JSON.stringify(body) }),
          direct: {
            session: (body) => call(`${base}/media/video/session`, { method: 'POST', body: JSON.stringify(body) }),
            import: (body) => call(`${base}/media/video/import`, { method: 'POST', body: JSON.stringify(body) }),
            status: (jobId) => call(`${base}/media/video/import/${encodeURIComponent(jobId)}`),
          },
        },
      },
      samples: () => call(`${base}/samples/all`),
      evalView: () => call(`${base}/eval/view`),
      report: () => call(`${base}/report/view`),
      growth: (month?: string) => call(`${base}/growth/view${month ? `?month=${month}` : ''}`),
      visibility: () => call(`${base}/growth/visibility`),
      approvePlan: (name: string) => call(`${base}/growth/plan/approve`, { method: 'POST', body: JSON.stringify({ name }) }),
      adsView: () => call(`${base}/ads/view`),
      programsView: () => call(`${base}/programs/view`),
      programsAnswer: (body, name) => call(`${base}/programs/answer`, { method: 'POST', body: JSON.stringify({ ...body, name }) }),
      adsVoiceUrl: (budget, lang) => `${API_URL}${base}/ads/voice?budget=${encodeURIComponent(String(budget))}&lang=${lang}&k=${encodeURIComponent(planKey)}`,
      adsDecide: (choice, plan, name) => call(`${base}/ads/decide`, { method: 'POST', body: JSON.stringify({ choice, plan, name }) }),
      pickSample: (id, name, note) => call(`${base}/samples/${encodeURIComponent(id)}/pick`, { method: 'POST', body: JSON.stringify({ name, note }) }),
      unpickSample: (id) => call(`${base}/samples/${encodeURIComponent(id)}/unpick`, { method: 'POST' }),
    };
  }, [token, key]);

  // rt378: the salon's own header (in PlanLinkView) carries the language switch.
  const langToggle = (
    <button
      type="button"
      aria-label={vi ? 'Switch to English' : 'Chuyển sang tiếng Việt'}
      onClick={() => { setVi((v) => { try { window.localStorage.setItem('lumio_lang', v ? 'en' : 'vi'); } catch { /* fine */ } return !v; }); }}
      style={{ font: 'inherit', fontSize: 13, fontWeight: 700, color: '#1c1b19', background: '#ffffff', border: 0, borderRadius: 3, padding: '0 12px', cursor: 'pointer', minHeight: 34, flex: 'none' }}
    >
      {vi ? 'EN' : 'VI'}
    </button>
  );
  // rt545: EN translates the page's Vietnamese lines too, not only the menu.
  const translate = useCallback(
    (texts: string[]) => call<{ map: Record<string, string> }>(`/public/review/${encodeURIComponent(token)}/translate`, { method: 'POST', body: JSON.stringify({ texts, lang: 'en' }) }),
    [token],
  );
  if (!ready) return null;
  if (!key) return <PlanPinGate vi={vi} langToggle={langToggle} onUnlock={unlock} />;
  return <AutoTranslate on={!vi} translate={translate}><PlanLinkView key={key} api={api} vi={vi} langToggle={langToggle} /></AutoTranslate>;
}
