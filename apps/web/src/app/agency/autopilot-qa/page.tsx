'use client';

/**
 * rt360 — Lumio's spot check of autopilot posts (step 6 of the autopilot).
 *
 * The machine plans and writes; a person at Lumio looks at a sample before it
 * goes out: every post of a salon's first two weeks, then one per planning run.
 * "Ổn" leaves it on its way. "Gắn cờ" needs a reason: the post is held (its
 * approval cleared) and the salon sees the reason on its plan.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth';
import { apiFetch, liveRead } from '../../../lib/api';

interface Item {
  id: string; salon: string; slug: string; timezone: string; message: string;
  media: { url: string; kind: 'image' | 'video' }[]; scheduledAt: string; approved: boolean; channels: string[];
}

export default function AutopilotQaPage() {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [flagging, setFlagging] = useState<string | null>(null);

  useEffect(() => { if (ready && !token) router.replace('/login'); }, [ready, token, router]);
  const load = useCallback(async () => {
    if (!token) return;
    liveRead();
    try { setItems((await apiFetch<{ items: Item[] }>('/support/autopilot-qa', { token })).items); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi tải'); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (id: string, ok: boolean) => {
    setBusy(id); setErr(null);
    try {
      await apiFetch(`/support/autopilot-qa/${id}`, { token, method: 'POST', body: ok ? { ok: true } : { ok: false, note: notes[id] ?? '' } });
      setItems((xs) => (xs ?? []).filter((x) => x.id !== id));
      setFlagging(null);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Lỗi'); }
    finally { setBusy(null); }
  };

  const when = (it: Item) => new Date(it.scheduledAt).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: it.timezone });

  return (
    <main style={{ minHeight: '100vh', background: 'var(--c0b1120)', color: 'var(--ce2e8f0)', padding: '16px max(16px, env(safe-area-inset-right))' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', display: 'grid', gap: 12 }}>
        <Link href="/agency" style={{ color: 'var(--ink-link)', fontSize: 14, textDecoration: 'none' }}>← Danh sách tiệm</Link>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Kiểm tra bài tự động</h1>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--c94a3b8)' }}>
            Bài do Lumio tự lên lịch cần người xem: toàn bộ 2 tuần đầu của tiệm mới, sau đó mỗi lần lên lịch 1 bài ngẫu nhiên.
            Gắn cờ thì bài bị giữ lại và tiệm thấy lý do.
          </p>
        </div>
        {err && <div role="alert" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--c450a0a)', color: 'var(--ink-bad)', fontSize: 14 }}>{err}</div>}
        {items === null && !err && <p style={{ color: 'var(--c94a3b8)' }}>Đang tải…</p>}
        {items && !items.length && <p style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>Không còn bài nào chờ kiểm tra.</p>}
        {(items ?? []).map((it) => (
          <article key={it.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 140px) minmax(0, 1fr)', gap: 12, padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--c111827)' }}>
            <div style={{ display: 'grid', gap: 4, alignContent: 'start' }}>
              {it.media.slice(0, 3).map((m, i) => (m.kind === 'video'
                ? <video key={i} src={m.url} controls muted playsInline preload="metadata" style={{ width: '100%', borderRadius: 8, background: 'var(--c1e293b)' }} />
                // eslint-disable-next-line @next/next/no-img-element
                : <img key={i} src={m.url} alt="" style={{ width: '100%', borderRadius: 8, objectFit: 'cover', aspectRatio: '4 / 5' }} />))}
              {it.media.length > 3 && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>+{it.media.length - 3} ảnh</span>}
            </div>
            <div style={{ minWidth: 0, display: 'grid', gap: 6, alignContent: 'start' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 13 }}>
                <strong style={{ fontSize: 15 }}>{it.salon}</strong>
                <span style={{ color: 'var(--c94a3b8)' }}>/{it.slug}</span>
                <span>{when(it)}</span>
                <span style={{ color: it.approved ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{it.approved ? 'Tiệm đã duyệt' : 'Tiệm chưa duyệt'}</span>
                <span style={{ color: 'var(--c94a3b8)' }}>{it.channels.map((c) => (c === 'instagram' ? 'IG' : 'FB')).join(' · ')}</span>
              </div>
              <p style={{ margin: 0, fontSize: 14, whiteSpace: 'pre-line', lineHeight: 1.5 }}>{it.message}</p>
              {flagging === it.id && (
                <textarea value={notes[it.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [it.id]: e.target.value }))} rows={2} maxLength={300}
                  placeholder="Vì sao chưa đăng được? (tiệm sẽ thấy câu này)"
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', padding: 8, fontSize: 14 }} />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" disabled={busy === it.id} onClick={() => decide(it.id, true)}
                  style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid transparent', background: '#15803d', color: '#fff', fontSize: 14, cursor: 'pointer' }}>Ổn</button>
                {flagging === it.id
                  ? <button type="button" disabled={busy === it.id || !(notes[it.id] ?? '').trim()} onClick={() => decide(it.id, false)}
                      style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid transparent', background: '#b91c1c', color: '#fff', fontSize: 14, cursor: 'pointer' }}>Giữ bài lại</button>
                  : <button type="button" onClick={() => setFlagging(it.id)}
                      style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, cursor: 'pointer' }}>Gắn cờ</button>}
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
