'use client';

/**
 * Văn phòng AI › Video AI — Ngọc's video desk (rt339).
 *
 * The AI video editor from Lumio AI Audit Automation, brought over whole:
 * the salon uploads phone footage (someone talking, the room, the work, or
 * just photos); AssemblyAI writes down every word with its timing; Claude
 * cuts the silences, the "ờ, à" and the stumbles and lays out captions,
 * keyword callouts, transitions and the call-to-action card; the owner
 * watches it here and asks for changes in plain words. The same drawing
 * engine encodes the MP4 in the browser, and the clip goes to the owner's
 * approval tray — nothing is posted from here.
 *
 * One salon's videos only: every request carries the salon's own token, and
 * the footage plays through short-lived single-file addresses.
 */

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { useVi } from '../../../../components/office/OfficeKit';
import type { AvDetail, AvList, AvProject } from '../../../../lib/ai-video/types';
import { AV_ASPECTS, AV_ASPECT_VI, AV_STATUS_VI, type AvAspect, type AvStatus } from '../../../../lib/ai-video/script';
import { AvEditor } from '../../../../components/ai-video/av-editor';
import { fixDetail, setAvToken } from '../../../../components/ai-video/av-lumio';
import '../../../../components/ai-video/av-studio.css';
import { LibraryPanel, MemoryPanel } from '../../../../components/ai-video/AvPanels';
import { IdeasBox, type Idea } from '../../../../components/ai-video/AvTools';

export default function VideoPage() {
  return <SalonShell><Suspense fallback={null}><Inner /></Suspense></SalonShell>;
}

function Inner() {
  const params = useSearchParams();
  const id = params?.get('id') ?? '';
  const tab = params?.get('tab') ?? '';
  return /^[0-9a-f-]{36}$/i.test(id) ? <Editor id={id} /> : <ListView tab={tab === 'library' || tab === 'memory' ? tab : 'videos'} />;
}

// ------------------------------------------------------------------ list + new

const STATUS_TONE: Record<AvStatus, string> = {
  draft: 'var(--c94a3b8)', processing: 'var(--ca5b4fc)', ready: 'var(--cfcd34d)', in_review: 'var(--cfcd34d)',
  approved: 'var(--c86efac)', done: 'var(--c86efac)', failed: 'var(--cfca5a5)',
};
const statusLabel = (s: AvStatus, vi: boolean) => (vi ? (s === 'ready' ? 'Chờ anh/chị xem, sửa' : s === 'in_review' ? 'Chờ duyệt' : s === 'done' ? 'Đã duyệt — trong thư viện' : AV_STATUS_VI[s]) : ({ draft: 'Draft', processing: 'AI is editing', ready: 'Ready to review', in_review: 'Awaiting approval', approved: 'Approved', done: 'Approved — in the library', failed: 'Failed — try again' } as Record<AvStatus, string>)[s]);

function ListView({ tab }: { tab: 'videos' | 'library' | 'memory' }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const router = useRouter();
  const [data, setData] = useState<AvList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState('talking-head');
  const [aspect, setAspect] = useState<AvAspect>('9:16');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    apiFetch<AvList>('/ai-video/projects', { token, quiet: true }).then(setData).catch((e) => setErr(e?.message || 'error'));
  }, [token]);
  useEffect(load, [load]);

  const pickIdea = async (i: Idea) => {
    try {
      const p = await apiFetch<AvProject>('/ai-video/projects', { method: 'POST', token, body: { title: i.title, template: i.template, aspect } });
      await apiFetch(`/ai-video/projects/${p.id}`, { method: 'PATCH', token, body: { brief: `${i.hook ? `Mở đầu: ${i.hook}\n` : ''}${i.brief}` } });
      router.push(`/salon/office/video?id=${p.id}`);
    } catch (e) { setErr((e as Error)?.message || 'error'); }
  };
  const create = async () => {
    setBusy(true);
    try {
      const p = await apiFetch<AvProject>('/ai-video/projects', { method: 'POST', token, body: { title: title.trim() || L('Video mới', 'New video'), template, aspect } });
      router.push(`/salon/office/video?id=${p.id}`);
    } catch (e) {
      setErr((e as Error)?.message || 'error');
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <h1 style={{ margin: '0 0 4px', fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Video AI — Ngọc dựng', 'AI video — made by Ngọc')}</h1>
          <p style={{ margin: 0, color: 'var(--c94a3b8)', fontSize: 14, maxWidth: 720 }}>
            {L('Tải clip quay bằng điện thoại: Ngọc tách lời, cắt im lặng và chỗ nói vấp, thêm phụ đề, chữ nhấn, chuyển cảnh và màn kêu gọi. Anh/chị xem thử, nhắn để sửa, rồi gửi duyệt.',
              'Upload phone clips: Ngọc transcribes, cuts silences and stumbles, adds captions, keyword callouts, transitions and a call-to-action card. Watch it, ask for changes in plain words, then send it for approval.')}
          </p>
        </div>
        {tab === 'videos' && <button type="button" onClick={() => setCreating((v) => !v)} style={primary}>+ {L('Tạo video', 'New video')}</button>}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {([['videos', L('Video', 'Videos')], ['library', L('Nhạc & âm thanh', 'Music & sounds')], ['memory', L('Ngọc ghi nhớ', 'Ngọc’s memory')]] as const).map(([k, t]) => (
          <button key={k} type="button" onClick={() => router.push(k === 'videos' ? '/salon/office/video' : `/salon/office/video?tab=${k}`)} aria-pressed={tab === k} style={chip(tab === k)}>{t}</button>
        ))}
      </div>
      {tab === 'library' && <LibraryPanel token={token} L={L} />}
      {tab === 'memory' && <MemoryPanel token={token} L={L} />}
      {tab === 'videos' && <>
      {data && (!data.ready.claude || !data.ready.stt) && (
        <div role="status" style={note}>
          {!data.ready.claude ? L('Máy chủ chưa có khoá AI (Claude) — Lumio cần bật trước khi dựng.', 'The server has no AI key yet — Lumio must switch it on first.')
            : L('Máy chủ chưa bật tách lời (AssemblyAI): dựng được video từ ảnh, chưa dựng được clip có người nói.', 'Speech-to-text is not on yet: photo videos work, talking clips do not.')}
        </div>
      )}
      {err && <div role="alert" style={{ ...note, color: 'var(--cfca5a5)' }}>{err}</div>}
      <IdeasBox token={token} L={L} onUse={(i: Idea) => void pickIdea(i)} />

      {creating && (
        <div style={{ ...card, display: 'grid', gap: 10, marginBottom: 14 }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={L('Tên video, ví dụ: Móng Noel 2026', 'Video name')} style={field} />
          <label style={lab}>{L('Kiểu video', 'Style')}
            <select value={template} onChange={(e) => setTemplate(e.target.value)} style={field}>
              {(data?.templates ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{data?.templates.find((t) => t.id === template)?.hint}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {AV_ASPECTS.map((a) => <button key={a} type="button" onClick={() => setAspect(a)} aria-pressed={aspect === a} style={chip(aspect === a)}>{vi ? AV_ASPECT_VI[a] : a}</button>)}
          </div>
          <div><button type="button" disabled={busy} onClick={create} style={primary}>{busy ? L('Đang tạo…', 'Creating…') : L('Tạo và tải clip lên', 'Create and upload clips')}</button></div>
        </div>
      )}

      <div style={{ ...card, padding: 0 }}>
        {!data ? <div style={{ padding: 16, color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Đang tải…', 'Loading…')}</div>
          : data.items.length === 0 ? <div style={{ padding: 16, color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Chưa có video nào. Bấm “+ Tạo video” để bắt đầu.', 'No videos yet. Press “+ New video” to start.')}</div>
            : data.items.map((p, i) => (
              <button key={p.id} type="button" onClick={() => router.push(`/salon/office/video?id=${p.id}`)} style={{ display: 'flex', width: '100%', gap: 12, alignItems: 'center', padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : 0, borderLeft: 0, borderRight: 0, borderBottom: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title || L('Video mới', 'New video')}</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{new Date(p.updatedAt).toLocaleString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}{p.currentVersion ? ` · v${p.currentVersion}` : ''}</span>
                </span>
                <span style={{ fontSize: 13, fontWeight: 600, color: STATUS_TONE[p.status] ?? 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>{statusLabel(p.status, vi)}</span>
              </button>
            ))}
      </div>
      </>}
    </div>
  );
}

// ------------------------------------------------------------------ editor

/**
 * rt350 — the editor IS the agency tool's (lumioagency.work › AI Video): scene
 * script, 9:16 monitor with safe area, V1/V2 timeline, scopes, colour wheels,
 * mixer, the AI team's log and "Xem AI dựng". Its code lives under
 * components/ai-video/av-*, styled by av-studio.css (scoped to .av-root) and
 * talking to Lumio's API through av-lumio.ts.
 */
function Editor({ id }: { id: string }) {
  const { token } = useAuth();
  const [d, setD] = useState<AvDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setAvToken(token ?? null); }, [token]);
  // the editor needs the whole width: fold Lumio's menu while it is open (the « button still opens it)
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('lumio-nav-fold', { detail: { fold: true } }));
    return () => { window.dispatchEvent(new CustomEvent('lumio-nav-fold', { detail: { fold: false } })); };
  }, []);
  useEffect(() => {
    if (!token) return;
    let off = false;
    setAvToken(token);
    apiFetch<AvDetail>(`/ai-video/projects/${id}`, { token, quiet: true })
      .then((x) => { if (!off) setD(fixDetail(x)); })
      .catch((e) => { if (!off) setErr(e?.message || 'error'); });
    return () => { off = true; };
  }, [id, token]);
  if (err) return <div style={{ ...note, borderColor: '#ef4444' }}>{err}</div>;
  if (!d) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--c94a3b8)' }}>…</div>;
  return <div className="av-root"><AvEditor key={d.project.id} initial={d} /></div>;
}

const card = { border: '1px solid var(--line)', borderRadius: 14, padding: 14, background: 'var(--c111827)' } as const;
const note = { border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', marginBottom: 12, fontSize: 14, color: 'var(--ce2e8f0)' } as const;
const field = { padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15, minWidth: 0, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } as const;
const lab = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--c94a3b8)' } as const;
const chip = (on: boolean) => ({ padding: '7px 11px', borderRadius: 999, border: `1px solid ${on ? '#5B3FD9' : 'var(--line)'}`, background: on ? 'rgba(91,63,217,.18)' : 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const);
const primary = { minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' } as const;
