'use client';

/**
 * Văn phòng AI › Ảnh, video — Ngọc's desk (rt337).
 *
 * The salon picks its own photos (from its photo library or the phone), Ngọc
 * lays the words over them: a 4:5 post picture, or a 9:16 clip with a slow
 * zoom and an end card. Made in the browser; sent to the owner's approval
 * tray like any other piece of work, and once approved it joins the post
 * team's library for Mây. "Tải về" hands the file to CapCut (or anything
 * else) for more editing — Lumio does not pretend to be CapCut.
 */

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiBlob, apiFetch, apiUploadForm } from '../../../../lib/api';
import { useVi } from '../../../../components/office/OfficeKit';
import { Look, Words, clipFormat, drawCover, drawWords, loadImage, recordClip } from '../../../../components/office/studio-render';

interface Pic { id: string; url: string; title?: string; local?: boolean }

export default function StudioPage() {
  return <SalonShell><Inner /></SalonShell>;
}

const ACCENTS = ['#5B3FD9', '#D9467A', '#0E7490', '#B7791F', '#1F2430'];

function Inner() {
  const { token, user } = useAuth();
  const { L } = useVi();
  const [mode, setMode] = useState<'image' | 'video'>('image');
  const [lib, setLib] = useState<Pic[]>([]);
  const [picked, setPicked] = useState<Pic[]>([]);
  const [look, setLook] = useState<Look>('clean');
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [headline, setHeadline] = useState('');
  const [sub, setSub] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [clip, setClip] = useState<{ url: string; blob: Blob; ext: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const salon = user?.tenantName || '';
  const words: Words = useMemo(() => ({ headline, sub, salon, link, accent }), [headline, sub, salon, link, accent]);
  const fmt = typeof window !== 'undefined' ? clipFormat() : null;

  useEffect(() => {
    if (!token) return;
    apiFetch<{ items?: Pic[] } | Pic[]>('/messenger/photo-library', { token, quiet: true })
      .then((r) => setLib((Array.isArray(r) ? r : r?.items ?? []).filter((p) => p?.url).slice(0, 60)))
      .catch(() => setLib([]));
    apiFetch<{ slug?: string } | null>('/me/tenant', { token, quiet: true })
      .then((t) => { if (t?.slug) setLink(`${window.location.host}/${t.slug}`); }).catch(() => undefined);
  }, [token]);

  // rt410: a library picture whose host does not allow canvas use (no CORS) is fetched through Lumio instead.
  const viaLumio = useRef(new Map<string, string>());
  const openPic = useCallback(async (p: Pic): Promise<HTMLImageElement> => {
    const known = viaLumio.current.get(p.id);
    if (known) return loadImage(known);
    try { return await loadImage(p.url); }
    catch (e) {
      if ((p as { local?: boolean }).local || !token) throw e;
      const blob = await apiBlob(`/messenger/photo-library/${encodeURIComponent(p.id)}/file`, token, 30_000);
      const url = URL.createObjectURL(blob);
      viaLumio.current.set(p.id, url);
      return loadImage(url);
    }
  }, [token]);

  // Live preview of the picture (and the first frame of the clip).
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = 1080; c.height = mode === 'image' ? 1350 : 1920;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#E5E7EB'; ctx.fillRect(0, 0, c.width, c.height);
    const first = picked[0];
    if (!first) { drawWords(ctx, c.width, c.height, look, words); return; }
    let off = false;
    openPic(first).then((img) => { if (off) return; drawCover(ctx, img, c.width, c.height); drawWords(ctx, c.width, c.height, look, mode === 'image' ? words : { ...words, link: '' }); })
      .catch(() => setMsg({ ok: false, text: L('Không mở được ảnh này để dựng. Thử tải ảnh từ máy.', 'This photo cannot be used here. Try one from your device.') }));
    return () => { off = true; };
  }, [picked, look, words, mode, L, openPic]);

  const toggle = (p: Pic) => {
    setClip(null); setMsg(null);
    setPicked((xs) => {
      if (mode === 'image') return [p];
      if (xs.some((x) => x.id === p.id)) return xs.filter((x) => x.id !== p.id);
      return xs.length >= 8 ? xs : [...xs, p];
    });
  };
  const fromDevice = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 8);
    const pics = files.map((f, i) => ({ id: `local-${Date.now()}-${i}`, url: URL.createObjectURL(f), title: f.name, local: true }));
    setLib((xs) => [...pics, ...xs]);
    setPicked((xs) => (mode === 'image' ? pics.slice(0, 1) : [...xs, ...pics].slice(0, 8)));
    e.target.value = '';
  };

  const exportImage = (): Promise<Blob> => new Promise((resolve, reject) => {
    try { canvas.current!.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'); } catch (e) { reject(e); }
  });

  const makeClip = async () => {
    if (picked.length < 2) { setMsg({ ok: false, text: L('Chọn ít nhất 2 ảnh để dựng video.', 'Pick at least 2 photos.') }); return; }
    setBusy(L('Ngọc đang dựng video… 0%', 'Ngọc is making the clip… 0%')); setMsg(null); setClip(null);
    try {
      const imgs = await Promise.all(picked.map((p) => openPic(p)));
      const c = canvas.current!; c.width = 1080; c.height = 1920;
      const out = await recordClip(c, imgs, look, words, (p) => setBusy(L(`Ngọc đang dựng video… ${Math.round(p * 100)}%`, `Making the clip… ${Math.round(p * 100)}%`)));
      setClip({ url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext });
    } catch {
      setMsg({ ok: false, text: L('Trình duyệt này không dựng được video, hoặc có ảnh không dùng được. Thử Chrome hoặc ảnh tải từ máy.', 'This browser cannot record, or a photo cannot be used. Try Chrome or photos from your device.') });
    } finally { setBusy(null); }
  };

  const download = async () => {
    try {
      const blob = mode === 'image' ? await exportImage() : clip?.blob;
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ngoc-${Date.now()}.${mode === 'image' ? 'png' : clip?.ext ?? 'webm'}`;
      a.click();
    } catch { setMsg({ ok: false, text: L('Không xuất được file từ ảnh này. Thử ảnh tải từ máy.', 'Cannot export this photo. Try one from your device.') }); }
  };

  const send = async () => {
    setBusy(L('Đang gửi duyệt…', 'Sending for approval…')); setMsg(null);
    try {
      const blob = mode === 'image' ? await exportImage() : clip?.blob;
      if (!blob) throw new Error('nothing');
      const form = new FormData();
      const ext = mode === 'image' ? 'png' : clip?.ext ?? 'webm';
      form.append('file', new File([blob], `ngoc-${Date.now()}.${ext}`, { type: blob.type || (mode === 'image' ? 'image/png' : 'video/webm') }));
      const up = await apiUploadForm<{ url: string }>(mode === 'image' ? '/uploads/post-image' : '/uploads/post-video', form, token);
      if (!up?.url) throw new Error('upload');
      await apiFetch('/ai-office/proposals', { method: 'POST', token, body: { kind: 'media', title: headline || L('Ảnh, video mới của Ngọc', 'New visual from Ngọc'), detail: sub, media: [up.url] } });
      setMsg({ ok: true, text: L('Đã gửi vào Duyệt việc. Duyệt xong, Mây sẽ dùng cho bài đăng.', 'Sent to your approvals. Once approved, Mây can use it in posts.') });
    } catch {
      setMsg({ ok: false, text: L('Chưa gửi được. Nếu ảnh lấy từ thư viện, thử ảnh tải từ máy.', 'Could not send. If the photo came from the library, try one from your device.') });
    } finally { setBusy(null); }
  };

  const field = { padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15, minWidth: 0 } as const;
  const seg = (on: boolean) => ({ flex: 1, padding: '8px 10px', borderRadius: 9, border: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600, background: on ? 'var(--c111827)' : 'transparent', color: on ? 'var(--ce2e8f0)' : 'var(--c94a3b8)' } as const);

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto' }}>
      <h1 style={{ margin: '0 0 4px', fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Ảnh, video — bàn của Ngọc', 'Pictures & clips — Ngọc’s desk')}</h1>
      <p style={{ margin: '0 0 14px', color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Chọn ảnh thật của tiệm, Ngọc ghép chữ thành ảnh bài đăng hoặc video dọc. Làm xong gửi anh/chị duyệt.', 'Pick your own photos; Ngọc adds the words for a post picture or a vertical clip, then sends it for your approval.')}
        {' '}<a href="/salon/office/video" style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>{L('Có clip quay bằng điện thoại? Để Ngọc dựng bằng AI →', 'Have phone clips? Let Ngọc edit them with AI →')}</a></p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 18, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', padding: 4, borderRadius: 12, background: 'var(--c1e293b)' }}>
            <button type="button" style={seg(mode === 'image')} onClick={() => { setMode('image'); setPicked((x) => x.slice(0, 1)); setClip(null); }}>{L('Ảnh bài đăng 4:5', 'Post picture 4:5')}</button>
            <button type="button" style={seg(mode === 'video')} onClick={() => { setMode('video'); setClip(null); }}>{L('Video dọc 9:16', 'Vertical clip 9:16')}</button>
          </div>

          <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, background: 'var(--c111827)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <strong style={{ color: 'var(--ce2e8f0)', fontSize: 14 }}>{mode === 'image' ? L('Chọn 1 ảnh', 'Pick 1 photo') : L(`Chọn 2–8 ảnh (đã chọn ${picked.length})`, `Pick 2–8 photos (${picked.length})`)}</strong>
              <label style={{ fontSize: 13, color: 'var(--ca5b4fc)', fontWeight: 600, cursor: 'pointer' }}>
                + {L('Ảnh từ máy', 'From device')}
                <input type="file" accept="image/*" multiple={mode === 'video'} onChange={fromDevice} style={{ display: 'none' }} />
              </label>
            </div>
            {lib.length === 0 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Thư viện ảnh của tiệm đang trống — tải ảnh từ máy.', 'The photo library is empty — add photos from your device.')}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6, maxHeight: 250, overflowY: 'auto' }}>
              {lib.map((p) => {
                const i = picked.findIndex((x) => x.id === p.id);
                return (
                  <button key={p.id} type="button" onClick={() => toggle(p)} aria-pressed={i >= 0} style={{ position: 'relative', padding: 0, border: `3px solid ${i >= 0 ? '#5B3FD9' : 'transparent'}`, borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: 'var(--c1e293b)' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={p.title ?? ''} style={{ display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'cover' }} />
                    {i >= 0 && mode === 'video' && <span style={NUM}>{i + 1}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 12, background: 'var(--c111827)', display: 'grid', gap: 10 }}>
            <input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={60} placeholder={L('Dòng chính, ví dụ: Móng đỏ nhung đón Noel', 'Headline')} style={field} />
            <input value={sub} onChange={(e) => setSub(e.target.value)} maxLength={90} placeholder={L('Dòng phụ, ví dụ: Đặt trước 20/12 nhận quà', 'Second line')} style={field} />
            <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={80} placeholder={L('Link đặt lịch', 'Booking link')} style={field} />
            <div style={{ display: 'flex', gap: 6 }}>
              {(['clean', 'bold', 'dark'] as Look[]).map((k) => (
                <button key={k} type="button" onClick={() => setLook(k)} aria-pressed={look === k} style={{ ...seg(look === k), border: '1px solid var(--line)' }}>
                  {k === 'clean' ? L('Sáng', 'Light') : k === 'bold' ? L('Nổi bật', 'Bold') : L('Tối', 'Dark')}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {ACCENTS.map((c) => (
                <button key={c} type="button" onClick={() => setAccent(c)} aria-label={c} aria-pressed={accent === c} style={{ width: 30, height: 30, borderRadius: '50%', background: c, border: accent === c ? '3px solid var(--ce2e8f0)' : '3px solid transparent', cursor: 'pointer' }} />
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 12, justifyItems: 'center', minWidth: 0 }}>
          <div style={{ width: mode === 'image' ? 'min(100%, 360px)' : 'min(100%, 300px)', borderRadius: 16, overflow: 'hidden', boxShadow: '0 8px 30px rgba(16,24,40,.18)', background: '#E5E7EB' }}>
            {clip ? <video src={clip.url} controls autoPlay loop playsInline style={{ display: 'block', width: '100%' }} /> : <canvas ref={canvas} style={{ display: 'block', width: '100%', height: 'auto' }} />}
            {clip && <canvas ref={canvas} style={{ display: 'none' }} />}
          </div>
          {busy && <div role="status" style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>{busy}</div>}
          {msg && <div role="status" style={{ fontSize: 14, color: msg.ok ? 'var(--c86efac)' : 'var(--cfecaca)', textAlign: 'center' }}>{msg.text}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {mode === 'video' && !clip && (
              <button type="button" disabled={!!busy || !fmt} onClick={makeClip} style={primary}>{fmt ? L('Dựng video', 'Make the clip') : L('Trình duyệt không hỗ trợ dựng video', 'Browser cannot record')}</button>
            )}
            {(mode === 'image' ? picked.length > 0 : !!clip) && <>
              <button type="button" disabled={!!busy} onClick={send} style={primary}>{L('Gửi duyệt', 'Send for approval')}</button>
              <button type="button" disabled={!!busy} onClick={download} style={ghost}>{L('Tải về', 'Download')}</button>
              {clip && <button type="button" onClick={() => setClip(null)} style={ghost}>{L('Dựng lại', 'Remake')}</button>}
            </>}
          </div>
          {mode === 'video' && clip && (
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', textAlign: 'center', maxWidth: 360 }}>
              {clip.ext === 'webm'
                ? L('Video dạng WebM. Muốn thêm nhạc, hiệu ứng hoặc đổi sang MP4: tải về rồi mở bằng CapCut.', 'This clip is WebM. For music, effects or MP4: download and open it in CapCut.')
                : L('Muốn thêm nhạc, hiệu ứng: tải về rồi mở bằng CapCut.', 'For music or effects: download and open it in CapCut.')}
              {' '}<a href="https://www.capcut.com/" target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>CapCut ↗</a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const primary = { minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' } as const;
const ghost = { minHeight: 44, padding: '0 16px', borderRadius: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 15, cursor: 'pointer' } as const;
/** The order of a picked photo, on the indigo selection colour (does not flip with the theme). */
const NUM = { position: 'absolute', top: 4, left: 4, width: 20, height: 20, borderRadius: '50%', background: '#5B3FD9', color: '#fff', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' } as const;
