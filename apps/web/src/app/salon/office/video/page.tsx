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

import dynamic from 'next/dynamic';
import { ChangeEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch, apiUploadForm } from '../../../../lib/api';
import { useVi } from '../../../../components/office/OfficeKit';
import type { AvAssetUrls, AvDetail, AvFootage, AvList, AvProject } from '../../../../lib/ai-video/types';
import { AV_ASPECTS, AV_ASPECT_VI, AV_STATUS_VI, type AvAspect, type AvStatus } from '../../../../lib/ai-video/script';
import type { AvPlayerHandle } from '../../../../components/ai-video/av-player';
import { LibraryPanel, MemoryPanel } from '../../../../components/ai-video/AvPanels';
import { EditPanel, IdeasBox, StatsBox, VoiceBox, type Idea } from '../../../../components/ai-video/AvTools';

const AvPlayer = dynamic(() => import('../../../../components/ai-video/av-player').then((m) => m.AvPlayer), {
  ssr: false,
  loading: () => <div style={{ margin: '0 auto', width: '100%', maxWidth: 340, aspectRatio: '9 / 16', borderRadius: 18, background: 'var(--c1e293b)' }} />,
});

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
/** The detail endpoint hands back API-relative file addresses; the player needs them absolute. */
const abs = (u: string | null | undefined) => (u ? (u.startsWith('/') ? `${API}${u}` : u) : null);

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

async function mediaMeta(file: File): Promise<{ durationMs: number; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith('image/')) {
      const img = new Image();
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image')); img.src = url; });
      return { durationMs: 0, width: img.naturalWidth, height: img.naturalHeight };
    }
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    await new Promise<void>((res, rej) => { v.onloadedmetadata = () => res(); v.onerror = () => rej(new Error('video')); v.src = url; setTimeout(() => res(), 15_000); });
    return { durationMs: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : 0, width: v.videoWidth || 0, height: v.videoHeight || 0 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const QUICK_VI = ['Thêm cụm từ khoá lớn cho ý chính', 'Phụ đề to hơn, viết hoa', 'Cắt gọn còn khoảng 20 giây', 'Đổi màn kêu gọi thành “Đặt lịch ngay hôm nay”', 'Thêm chuyển cảnh nhanh hơn'];
const QUICK_EN = ['Add big keyword callouts for the main points', 'Bigger captions, all caps', 'Trim to about 20 seconds', 'Change the end card to “Book today”', 'Snappier transitions'];

function Editor({ id }: { id: string }) {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const router = useRouter();
  const [d, setD] = useState<AvDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState('');
  const [showSafe, setShowSafe] = useState(true);
  const [brief, setBrief] = useState('');
  const [cta, setCta] = useState('');
  const playerRef = useRef<AvPlayerHandle | null>(null);
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const x = await apiFetch<AvDetail>(`/ai-video/projects/${id}`, { token, quiet: true });
      setD(x);
      setErr(null);
    } catch (e) {
      setErr((e as Error)?.message || 'error');
    }
  }, [token, id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (d) { setBrief(d.project.brief); setCta(d.project.brand.cta); } }, [d?.project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // While Ngọc works (or a chat edit runs), read the job again every few seconds.
  const working = d?.project.status === 'processing' || busy === 'chat';
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => { void load(); }, 4000);
    return () => clearInterval(t);
  }, [working, load]);

  const assets: AvAssetUrls | null = useMemo(() => {
    if (!d) return null;
    const sources: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.assets.sources)) { const a = abs(v); if (a) sources[k] = a; }
    return { ...d.assets, sources, logo: abs(d.assets.logo), music: abs(d.assets.music) };
  }, [d]);

  if (err && !d) return <div style={{ maxWidth: 900, margin: '0 auto', color: 'var(--cfca5a5)', fontSize: 14 }}>{err}</div>;
  if (!d || !assets) return <div style={{ maxWidth: 900, margin: '0 auto', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Đang mở video…', 'Opening the video…')}</div>;
  const p = d.project;
  const draft = p.status === 'draft' || p.status === 'failed';
  const editable = !!d.script && ['ready', 'in_review', 'approved', 'done'].includes(p.status);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error)?.message || L('Có lỗi, thử lại.', 'Something went wrong, try again.') }); } finally { setBusy(null); await load(); }
  };

  const upload = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 20);
    e.target.value = '';
    if (!files.length) return;
    void run('upload', async () => {
      for (const [i, f] of files.entries()) {
        const meta = await mediaMeta(f).catch(() => ({ durationMs: 0, width: 0, height: 0 }));
        const form = new FormData();
        form.append('durationMs', String(meta.durationMs));
        form.append('width', String(meta.width));
        form.append('height', String(meta.height));
        form.append('file', f);
        await apiUploadForm(`/ai-video/projects/${id}/footage`, form, token, (lo, to) => setBusy(`upload:${i + 1}/${files.length}:${Math.round((lo / to) * 100)}`), undefined, 15 * 60_000);
      }
    });
  };

  const removeFootage = (f: AvFootage) => run('remove', async () => { await apiFetch(`/ai-video/projects/${id}/footage/${f.id}`, { method: 'DELETE', token }); });
  const saveSetup = (patch: Record<string, unknown>) => run('save', async () => { await apiFetch(`/ai-video/projects/${id}`, { method: 'PATCH', token, body: patch }); });
  const start = () => run('start', async () => {
    await apiFetch(`/ai-video/projects/${id}`, { method: 'PATCH', token, body: { brief, cta } });
    await apiFetch(`/ai-video/projects/${id}/start`, { method: 'POST', token });
  });
  const send = (text: string, review = false, images: string[] = []) => run('chat', async () => {
    const r = await apiFetch<{ ok: boolean; error?: string }>(`/ai-video/projects/${id}/chat`, { method: 'POST', token, body: { message: text, review, images } });
    if (!r.ok) setMsg({ ok: false, text: r.error || L('Ngọc chưa sửa được.', 'Ngọc could not make that change.') });
    setAsk('');
  });
  const selfReview = () => run('review', async () => {
    if (!d.script) return;
    const { storyboardFrames } = await import('../../../../components/ai-video/av-review');
    const sb = await storyboardFrames(d.script, assets);
    const r = await apiFetch<{ ok: boolean; error?: string }>(`/ai-video/projects/${id}/chat`, { method: 'POST', token, body: { message: '', review: true, images: sb.frames } });
    if (!r.ok) setMsg({ ok: false, text: r.error || '' });
  });
  const restore = (version: number) => run('restore', async () => {
    const r = await apiFetch<{ ok: boolean; error?: string }>(`/ai-video/projects/${id}/restore`, { method: 'POST', token, body: { version } });
    if (!r.ok) setMsg({ ok: false, text: r.error || '' });
  });
  const setMusic = (assetId: string | null) => run('music', async () => {
    const music = assetId ? { assetId, volume: 0.6, duckVolume: 0.18, fadeInMs: 400, fadeOutMs: 1500 } : null;
    const r = await apiFetch<{ ok: boolean; error?: string }>(`/ai-video/projects/${id}/tweak`, { method: 'POST', token, body: { tweak: { music }, note: assetId ? L('Đổi nhạc nền', 'Music changed') : L('Bỏ nhạc nền', 'Music removed') } });
    if (!r.ok) { setMsg({ ok: false, text: r.error || '' }); return; }
    // the picture pulses with the beat: measure it here, on this device
    const item = d.library.music.find((m) => m.id === assetId);
    const url = abs(item?.url);
    if (url && d.script) {
      const { detectBeats } = await import('../../../../components/ai-video/av-beats');
      const { buildTimeline } = await import('../../../../lib/ai-video/timeline');
      const got = await detectBeats(url, buildTimeline(d.script).totalMs).catch(() => null);
      if (got?.beats.length) await apiFetch(`/ai-video/projects/${id}/tweak`, { method: 'POST', token, body: { tweak: { beats: got.beats, beatPulse: true }, note: `${L('Đo nhịp nhạc', 'Beat')}: ${Math.round(got.bpm)} BPM` } });
    }
  });
  const exportSend = () => run('export', async () => {
    if (!d.script) return;
    playerRef.current?.pause();
    const ctrl = new AbortController();
    abort.current = ctrl;
    const { exportMp4 } = await import('../../../../components/ai-video/av-export');
    const out = await exportMp4({ script: d.script, assets, signal: ctrl.signal, onProgress: (r) => setBusy(`export:${Math.round(r * 100)}`) });
    const form = new FormData();
    form.append('version', String(p.currentVersion));
    form.append('durationMs', String(out.durationMs));
    form.append('file', new File([out.blob], `ngoc-${Date.now()}.mp4`, { type: out.blob.type || 'video/mp4' }));
    setBusy('send');
    await apiUploadForm(`/ai-video/projects/${id}/render`, form, token, undefined, undefined, 15 * 60_000);
    setMsg({ ok: true, text: L('Đã gửi video vào Duyệt việc. Duyệt xong, video vào thư viện cho Mây đăng.', 'The video is in your approvals. Once approved, it joins the library for Mây.') });
  });
  const remove = () => run('delete', async () => {
    if (!window.confirm(L('Xoá video này? Không khôi phục được.', 'Delete this video? This cannot be undone.'))) return;
    await apiFetch(`/ai-video/projects/${id}`, { method: 'DELETE', token });
    router.push('/salon/office/video');
  });

  const busyText = (() => {
    if (!busy) return null;
    if (busy.startsWith('upload:')) { const [, n, pct] = busy.split(':'); return L(`Đang tải clip ${n} lên… ${pct}%`, `Uploading clip ${n}… ${pct}%`); }
    if (busy.startsWith('export:')) return L(`Đang xuất MP4 trên máy này… ${busy.split(':')[1]}% (để nguyên tab này)`, `Exporting the MP4 on this computer… ${busy.split(':')[1]}% (keep this tab open)`);
    return ({ upload: L('Đang tải lên…', 'Uploading…'), send: L('Đang gửi vào Duyệt việc…', 'Sending for approval…'), chat: L('Ngọc đang sửa theo yêu cầu… (thường 20–90 giây)', 'Ngọc is making the change… (usually 20–90 s)'), review: L('Ngọc đang tự xem lại bản dựng…', 'Ngọc is reviewing the cut…'), start: L('Đang bắt đầu…', 'Starting…'), music: L('Đang đổi nhạc và đo nhịp…', 'Changing music and finding the beat…'), tweak: L('Đang lưu phiên bản mới…', 'Saving a new version…') } as Record<string, string>)[busy] ?? L('Đang xử lý…', 'Working…');
  })();

  const totalSec = Math.round(d.footage.reduce((n, f) => n + f.durationMs, 0) / 1000);

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <button type="button" onClick={() => router.push('/salon/office/video')} style={{ ...link, marginBottom: 8 }}>← {L('Tất cả video', 'All videos')}</button>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22, color: 'var(--ce2e8f0)', minWidth: 0, overflowWrap: 'anywhere' }}>{p.title || L('Video mới', 'New video')}</h1>
        <span style={{ fontSize: 13, fontWeight: 600, color: STATUS_TONE[p.status] }}>{statusLabel(p.status, vi)}</span>
        <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{d.templateName}{p.currentVersion ? ` · v${p.currentVersion}` : ''}</span>
      </div>

      {p.status === 'failed' && p.error && <div role="alert" style={{ ...note, color: 'var(--cfca5a5)' }}>{p.error}</div>}
      {p.status === 'in_review' && <div role="status" style={note}>{L('Video đang chờ anh/chị duyệt.', 'This video is waiting for your approval.')} <a href="/salon/office/approvals" style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>{L('Mở Duyệt việc', 'Open approvals')} →</a></div>}
      {p.status === 'done' && <div role="status" style={{ ...note, color: 'var(--c86efac)' }}>{L('Đã duyệt — video đã vào thư viện cho Mây dùng khi đăng bài.', 'Approved — the video is in the library for Mây’s posts.')}</div>}
      {busyText && <div role="status" style={note}>{busyText}</div>}
      {msg && <div role="status" style={{ ...note, color: msg.ok ? 'var(--c86efac)' : 'var(--cfca5a5)' }}>{msg.text}</div>}

      {draft && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}>
          <div style={{ ...card, display: 'grid', gap: 10, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>{L(`Clip và ảnh (${d.footage.length}) · ${totalSec} giây`, `Clips and photos (${d.footage.length}) · ${totalSec}s`)}</strong>
              <label style={{ fontSize: 14, color: 'var(--ca5b4fc)', fontWeight: 600, cursor: busy ? 'default' : 'pointer' }}>
                + {L('Tải lên', 'Upload')}
                <input type="file" accept="video/mp4,video/quicktime,video/webm,video/x-m4v,image/jpeg,image/png,image/webp" multiple disabled={!!busy} onChange={upload} style={{ display: 'none' }} />
              </label>
            </div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Clip người nói trước camera, clip không gian / quy trình, hoặc ảnh. Tối đa 120 MB mỗi file, tổng ', 'Talking clips, room / process clips, or photos. Up to 120 MB a file, ')}{d.settings.maxFootageMin}{L(' phút.', ' minutes in total.')}</div>
            {d.footage.length === 0 && <div style={{ fontSize: 14, color: 'var(--c94a3b8)', padding: '8px 0' }}>{L('Chưa có file nào.', 'No files yet.')}</div>}
            {d.footage.map((f) => (
              <div key={f.id} style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                <span aria-hidden style={{ fontSize: 18 }}>{f.mime.startsWith('image/') ? '🖼' : f.mime.startsWith('audio/') ? '🎙' : '🎬'}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.fileName}</span>
                <span style={{ fontSize: 13, color: 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>{f.mime.startsWith('image/') ? L('ảnh', 'photo') : `${Math.round(f.durationMs / 1000)}s`} · {Math.max(1, Math.round(f.sizeBytes / 1048576))} MB</span>
                <button type="button" disabled={!!busy} onClick={() => removeFootage(f)} aria-label={L('Bỏ file', 'Remove')} style={{ ...link, color: 'var(--cfca5a5)' }}>✕</button>
              </div>
            ))}
            <VoiceBox id={id} token={token} L={L} disabled={!!busy} onDone={(f, e) => { if (e) setMsg({ ok: false, text: e }); else { setMsg({ ok: true, text: L('Đã tạo giọng đọc. Thêm ảnh hoặc clip không lời làm hình, rồi bấm “Để Ngọc dựng”.', 'Voice-over ready. Add photos or silent clips, then press “Let Ngọc edit it”.') }); void load(); } }} />
          </div>

          <div style={{ ...card, display: 'grid', gap: 10, minWidth: 0 }}>
            <label style={lab}>{L('Kiểu video', 'Style')}
              <select value={p.templateId ?? ''} disabled={!!busy} onChange={(e) => saveSetup({ template: e.target.value })} style={field}>
                {d.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {AV_ASPECTS.map((a) => <button key={a} type="button" disabled={!!busy} onClick={() => saveSetup({ aspect: a })} aria-pressed={(p.brand.aspect ?? '9:16') === a} style={chip((p.brand.aspect ?? '9:16') === a)}>{vi ? AV_ASPECT_VI[a] : a}</button>)}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {([['talking_head', L('Dựng có ý đồ', 'Edited story')], ['clean_normal', L('Chỉ làm sạch (giữ đủ ý)', 'Clean only (keep everything)')], ['clean_tight', L('Làm sạch gọn', 'Clean, tight')]] as const).map(([m, t]) => (
                <button key={m} type="button" disabled={!!busy} onClick={() => saveSetup({ mode: m })} aria-pressed={p.mode === m} style={chip(p.mode === m)}>{t}</button>
              ))}
            </div>
            <label style={lab}>{L('Độ dài mong muốn', 'Target length')}
              <select value={p.targetSec} disabled={!!busy || p.mode !== 'talking_head'} onChange={(e) => saveSetup({ targetSec: Number(e.target.value) })} style={field}>
                {[15, 20, 30, 45, 60, 90].map((s) => <option key={s} value={s}>{s} {L('giây', 'seconds')}</option>)}
              </select>
            </label>
            <label style={lab}>{L('Phụ đề', 'Captions')}
              <select value={p.language} disabled={!!busy} onChange={(e) => saveSetup({ language: e.target.value })} style={field}>
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
              </select>
            </label>
            <label style={lab}>{L('Dặn Ngọc (không bắt buộc)', 'Notes for Ngọc (optional)')}
              <textarea value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={2000} rows={3} placeholder={L('Ví dụ: video khoe bộ móng Noel, nhấn ưu đãi giảm 10% đến 24/12.', 'e.g. show the Christmas nails, stress 10% off until Dec 24.')} style={{ ...field, resize: 'vertical' }} />
            </label>
            <label style={lab}>{L('Câu kêu gọi cuối video', 'End-card call to action')}
              <input value={cta} onChange={(e) => setCta(e.target.value)} maxLength={120} placeholder={L('Ví dụ: Đặt lịch ngay hôm nay', 'e.g. Book today')} style={field} />
            </label>
            {!d.ready.claude && <div style={{ fontSize: 13, color: 'var(--cfca5a5)' }}>{L('Máy chủ chưa có khoá AI — báo Lumio.', 'The server has no AI key — ask Lumio.')}</div>}
            {d.ready.claude && !d.ready.stt && d.footage.some((f) => !f.mime.startsWith('image/')) && <div style={{ fontSize: 13, color: 'var(--cfcd34d)' }}>{L('Máy chủ chưa bật tách lời — hiện chỉ dựng được video từ ảnh.', 'Speech-to-text is off — only photo videos for now.')}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={!!busy || d.footage.length === 0} onClick={start} style={primary}>{p.status === 'failed' ? L('Dựng lại', 'Try again') : L('Để Ngọc dựng', 'Let Ngọc edit it')}</button>
              {d.perms.remove && <button type="button" disabled={!!busy} onClick={remove} style={ghost}>{L('Xoá video', 'Delete')}</button>}
            </div>
          </div>
        </div>
      )}

      {p.status === 'processing' && (
        <div style={{ ...card, display: 'grid', gap: 10, maxWidth: 640 }}>
          <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>{L('Ngọc đang dựng — thường 2–5 phút. Có thể rời trang, xong sẽ hiện ở đây.', 'Ngọc is editing — usually 2–5 minutes. You can leave; it will be here when done.')}</strong>
          {d.steps.map((s) => (
            <div key={s.key} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
              <span aria-hidden style={{ width: 20, textAlign: 'center', color: s.state === 'done' ? 'var(--c86efac)' : s.state === 'error' ? 'var(--cfca5a5)' : 'var(--ca5b4fc)' }}>{s.state === 'done' ? '✓' : s.state === 'run' ? '●' : s.state === 'error' ? '!' : '○'}</span>
              <span style={{ flex: 1, color: 'var(--ce2e8f0)' }}>{s.label}</span>
              <span style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{s.note}</span>
            </div>
          ))}
          {d.chat.filter((m) => m.role === 'assistant').slice(-1).map((m) => <div key={m.id} style={{ fontSize: 13, color: 'var(--c94a3b8)', whiteSpace: 'pre-wrap' }}>{m.content}</div>)}
        </div>
      )}

      {editable && d.script && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 10, justifyItems: 'center', minWidth: 0 }}>
            <AvPlayer script={d.script} assets={assets} showSafe={showSafe} playerRef={playerRef} />
            <label style={{ fontSize: 13, color: 'var(--c94a3b8)', display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={showSafe} onChange={(e) => setShowSafe(e.target.checked)} /> {L('Hiện vùng an toàn (chỗ nút TikTok / Reels che)', 'Show the safe area (where TikTok / Reels buttons sit)')}
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" disabled={!!busy || p.status === 'in_review'} onClick={exportSend} style={primary}>{L('Xuất MP4 và gửi duyệt', 'Export MP4 and send for approval')}</button>
              <button type="button" disabled={!!busy} onClick={selfReview} style={ghost}>{L('Ngọc tự xem lại', 'Ngọc self-review')}</button>
              {busy?.startsWith('export:') && <button type="button" onClick={() => abort.current?.abort()} style={ghost}>{L('Dừng xuất', 'Stop')}</button>}
            </div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', textAlign: 'center', maxWidth: 360 }}>{L('Xuất MP4 chạy ngay trên máy này — dùng Chrome hoặc Edge trên máy tính và để nguyên tab.', 'The MP4 is made on this computer — use Chrome or Edge on a computer and keep the tab open.')}</div>
            {d.renders.length > 0 && (
              <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>
                {L('Đã xuất: ', 'Exported: ')}{d.renders.map((r, i) => <a key={r.id} href={r.url} target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)', marginRight: 8 }}>{`v${r.version}`}{i === 0 ? L(' (mới nhất)', ' (latest)') : ''}</a>)}
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <div style={{ ...card, display: 'grid', gap: 8, minWidth: 0 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>{L('Nhắn Ngọc để sửa', 'Ask Ngọc for changes')}</strong>
              <div style={{ display: 'grid', gap: 8, maxHeight: 360, overflowY: 'auto', paddingRight: 4 }}>
                {d.chat.map((m) => (
                  <div key={m.id} style={{ justifySelf: m.role === 'user' ? 'end' : 'start', maxWidth: '92%', padding: '8px 10px', borderRadius: 12, fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: m.role === 'user' ? 'var(--c1e293b)' : 'transparent', border: m.role === 'user' ? 0 : '1px solid var(--line)', color: m.status === 'error' ? 'var(--cfca5a5)' : 'var(--ce2e8f0)' }}>
                    {m.content}{m.versionAfter ? <span style={{ display: 'block', fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>→ v{m.versionAfter}</span> : null}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(vi ? QUICK_VI : QUICK_EN).map((q) => <button key={q} type="button" disabled={!!busy} onClick={() => setAsk(q)} style={chip(false)}>{q}</button>)}
              </div>
              <div style={{ display: 'flex', gap: 8, minWidth: 0 }}>
                <textarea value={ask} onChange={(e) => setAsk(e.target.value)} rows={2} maxLength={2000} placeholder={L('Ví dụ: cắt từ giây 12 đến 15, đổi chữ ở giây 5 thành “GIẢM 10%”', 'e.g. cut 12s–15s, change the text at 5s to “10% OFF”')} style={{ ...field, flex: 1, resize: 'vertical' }} />
                <button type="button" disabled={!!busy || !ask.trim()} onClick={() => send(ask.trim())} style={{ ...primary, alignSelf: 'stretch' }}>{L('Gửi', 'Send')}</button>
              </div>
            </div>

            <EditPanel id={id} token={token} script={d.script} L={L} vi={vi} busy={!!busy} run={(label, fn) => void run(label, fn)} />

            {p.status === 'done' && <StatsBox id={id} token={token} L={L} stats={(p as unknown as { stats?: Record<string, unknown> | null }).stats ?? null} onSaved={(lessons) => { setMsg({ ok: true, text: lessons.length ? `${L('Đã lưu. Ngọc rút ra:', 'Saved. Ngọc learned:')} ${lessons.join(' · ')}` : L('Đã lưu số liệu.', 'Numbers saved.') }); void load(); }} />}

            <div style={{ ...card, display: 'grid', gap: 8, minWidth: 0 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>{L('Nhạc nền', 'Music')}</strong>
              {d.library.music.length === 0
                ? <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Thư viện nhạc đang trống.', 'The music library is empty.')} <a href="/salon/office/video?tab=library" style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>{L('Thêm nhạc →', 'Add music →')}</a></div>
                : <select value={d.script.audio.music?.assetId ?? ''} disabled={!!busy} onChange={(e) => setMusic(e.target.value || null)} style={field}>
                    <option value="">{L('— Không nhạc —', '— No music —')}</option>
                    {d.library.music.map((m) => <option key={m.id} value={m.id}>{m.title}{m.moods.length ? ` · ${m.moods.join(', ')}` : ''}</option>)}
                  </select>}
            </div>

            <div style={{ ...card, display: 'grid', gap: 6, minWidth: 0 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 15 }}>{L('Các phiên bản', 'Versions')}</strong>
              {d.versions.slice(0, 12).map((v) => (
                <div key={v.version} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, minWidth: 0 }}>
                  <span style={{ fontWeight: 700, color: v.version === p.currentVersion ? 'var(--ca5b4fc)' : 'var(--ce2e8f0)' }}>v{v.version}</span>
                  <span style={{ flex: 1, minWidth: 0, color: 'var(--c94a3b8)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.note}</span>
                  {v.version !== p.currentVersion && <button type="button" disabled={!!busy} onClick={() => restore(v.version)} style={link}>{L('Quay về', 'Restore')}</button>}
                </div>
              ))}
              {d.perms.remove && <div><button type="button" disabled={!!busy} onClick={remove} style={{ ...link, color: 'var(--cfca5a5)' }}>{L('Xoá video', 'Delete video')}</button></div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const card = { border: '1px solid var(--line)', borderRadius: 14, padding: 14, background: 'var(--c111827)' } as const;
const note = { border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', marginBottom: 12, fontSize: 14, color: 'var(--ce2e8f0)' } as const;
const field = { padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15, minWidth: 0, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } as const;
const lab = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--c94a3b8)' } as const;
const link = { border: 0, background: 'transparent', padding: 0, color: 'var(--ca5b4fc)', fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;
const chip = (on: boolean) => ({ padding: '7px 11px', borderRadius: 999, border: `1px solid ${on ? '#5B3FD9' : 'var(--line)'}`, background: on ? 'rgba(91,63,217,.18)' : 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const);
const primary = { minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' } as const;
const ghost = { minHeight: 44, padding: '0 16px', borderRadius: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 15, cursor: 'pointer' } as const;
