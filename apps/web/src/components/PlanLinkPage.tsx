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

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { PlanLinkView } from './PlanLinkView';
import type { ReviewApi, ReviewFeed, ReviewMsg } from './PostReview';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body as { message?: string })?.message || 'Không tải được, thử lại giúp em.');
  return body as T;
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
    try { chosen = window.localStorage.getItem('lumio.theme'); } catch { /* private mode */ }
    if (chosen === 'dark' || document.documentElement.dataset.theme === 'light') return;
    document.documentElement.dataset.theme = 'light';
    return () => { delete document.documentElement.dataset.theme; };
  }, []);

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
      samples: () => call(`${base}/samples/all`),
      evalView: () => call(`${base}/eval/view`),
      report: () => call(`${base}/report/view`),
      growth: (month?: string) => call(`${base}/growth/view${month ? `?month=${month}` : ''}`),
      visibility: () => call(`${base}/growth/visibility`),
      approvePlan: (name: string) => call(`${base}/growth/plan/approve`, { method: 'POST', body: JSON.stringify({ name }) }),
      adsView: () => call(`${base}/ads/view`),
      adsVoiceUrl: (budget, lang) => `${API_URL}${base}/ads/voice?budget=${encodeURIComponent(String(budget))}&lang=${lang}`,
      adsDecide: (choice, plan, name) => call(`${base}/ads/decide`, { method: 'POST', body: JSON.stringify({ choice, plan, name }) }),
      pickSample: (id, name, note) => call(`${base}/samples/${encodeURIComponent(id)}/pick`, { method: 'POST', body: JSON.stringify({ name, note }) }),
      unpickSample: (id) => call(`${base}/samples/${encodeURIComponent(id)}/unpick`, { method: 'POST' }),
    };
  }, [token]);

  // rt378: the salon's own header (in PlanLinkView) carries the language switch.
  const langToggle = (
    <button
      type="button"
      aria-label={vi ? 'Switch to English' : 'Chuyển sang tiếng Việt'}
      onClick={() => { setVi((v) => { try { window.localStorage.setItem('lumio_lang', v ? 'en' : 'vi'); } catch { /* fine */ } return !v; }); }}
      style={{ font: 'inherit', fontSize: 13, fontWeight: 700, color: '#1c1f24', background: '#ffffff', border: '1px solid #cfccc5', borderRadius: 8, padding: '0 12px', cursor: 'pointer', minHeight: 36, flex: 'none' }}
    >
      {vi ? 'EN' : 'VI'}
    </button>
  );
  return <PlanLinkView api={api} vi={vi} langToggle={langToggle} />;
}
