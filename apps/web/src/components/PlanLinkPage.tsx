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
      adsView: () => call(`${base}/ads/view`),
      adsDecide: (choice, budget, name) => call(`${base}/ads/decide`, { method: 'POST', body: JSON.stringify({ choice, budget, name }) }),
      pickSample: (id, name, note) => call(`${base}/samples/${encodeURIComponent(id)}/pick`, { method: 'POST', body: JSON.stringify({ name, note }) }),
      unpickSample: (id) => call(`${base}/samples/${encodeURIComponent(id)}/unpick`, { method: 'POST' }),
    };
  }, [token]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: '14px 14px 0' }}>
      <div style={{ maxWidth: 1320, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>Lumio<span style={{ color: '#818cf8' }}>Booking</span></span>
        <button
          onClick={() => { setVi((v) => { try { window.localStorage.setItem('lumio_lang', v ? 'en' : 'vi'); } catch { /* fine */ } return !v; }); }}
          style={{ marginLeft: 'auto', font: 'inherit', fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', background: 'var(--c151f38)', border: '1px solid var(--c334155)', borderRadius: 8, padding: '7px 12px', cursor: 'pointer', minHeight: 36 }}
        >
          {vi ? 'EN' : 'VI'}
        </button>
      </div>
      <PlanLinkView api={api} vi={vi} />
    </div>
  );
}
