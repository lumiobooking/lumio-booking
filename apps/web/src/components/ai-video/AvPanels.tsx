'use client';

/**
 * Video AI side screens (rt340): the music & sound library and what Ngọc
 * remembers about this salon. Ported from the agency tool's Thư viện and
 * Bộ não; everything here is the salon's own (plus Lumio's shared music,
 * read-only to the salon).
 */

import { ChangeEvent, DragEvent, useCallback, useEffect, useState } from 'react';
import { apiFetch, apiUploadForm } from '../../lib/api';
import type { AvBrain, AvLibItem, AvLibrary } from '../../lib/ai-video/types';
import { mediaToFrames } from './av-brain';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
export const absUrl = (u: string | null | undefined) => (u ? (u.startsWith('/') ? `${API}${u}` : u) : null);

type L = (vi: string, en: string) => string;

async function audioMs(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    const a = document.createElement('audio');
    a.preload = 'metadata';
    await new Promise<void>((res) => { a.onloadedmetadata = () => res(); a.onerror = () => res(); a.src = url; setTimeout(res, 8000); });
    return Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ------------------------------------------------------------------ library

export function LibraryPanel({ token, L }: { token: string | null; L: L }) {
  const [lib, setLib] = useState<AvLibrary | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'music' | 'sfx'>('music');
  const [moods, setMoods] = useState('');
  const [license, setLicense] = useState('');
  const [rights, setRights] = useState(false);
  const [shared, setShared] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    apiFetch<AvLibrary>('/ai-video/library', { token, quiet: true }).then(setLib).catch((e) => setMsg({ ok: false, text: e?.message || 'error' }));
  }, [token]);
  useEffect(load, [load]);

  const add = async () => {
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const form = new FormData();
      form.append('kind', kind);
      form.append('title', title.trim() || file.name.replace(/\.[a-z0-9]+$/i, ''));
      form.append('moods', moods);
      form.append('licenseSource', license);
      form.append('rights', String(rights));
      form.append('shared', String(shared));
      form.append('durationMs', String(await audioMs(file)));
      form.append('file', file);
      await apiUploadForm('/ai-video/library', form, token, undefined, undefined, 5 * 60_000);
      setTitle(''); setMoods(''); setFile(null); setRights(false);
      setMsg({ ok: true, text: L('Đã thêm vào thư viện. Ngọc sẽ chọn nhạc theo tâm trạng của video.', 'Added. Ngọc picks music by the mood of each video.') });
      load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error)?.message || 'error' });
    } finally { setBusy(false); }
  };

  const toggle = async (a: AvLibItem) => {
    try { await apiFetch(`/ai-video/library/${a.id}`, { method: 'PATCH', token, body: { active: !a.active } }); load(); } catch (e) { setMsg({ ok: false, text: (e as Error)?.message || 'error' }); }
  };
  const remove = async (a: AvLibItem) => {
    if (!window.confirm(L(`Xoá “${a.title}” khỏi thư viện?`, `Remove “${a.title}”?`))) return;
    try { await apiFetch(`/ai-video/library/${a.id}`, { method: 'DELETE', token }); load(); } catch (e) { setMsg({ ok: false, text: (e as Error)?.message || 'error' }); }
  };

  const canTouch = (a: AvLibItem) => !!lib?.canEdit && (!a.shared || lib.canShare);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {msg && <div role="status" style={{ ...note, color: msg.ok ? 'var(--c86efac)' : 'var(--cfca5a5)' }}>{msg.text}</div>}
      {lib?.canEdit && (
        <div style={{ ...card, display: 'grid', gap: 10 }}>
          <strong style={h}>{L('Thêm nhạc hoặc hiệu ứng âm thanh', 'Add music or a sound effect')}</strong>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Chỉ thêm bài tiệm có quyền dùng trong video quảng cáo (nhạc đã mua bản quyền, nhạc tự làm, nhạc miễn phí bản quyền). Nhạc phổ biến trên TikTok thường KHÔNG được dùng cho quảng cáo.', 'Only add tracks the salon may use in ads (licensed, own, or royalty-free). Popular TikTok songs usually may NOT be used in ads.')}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setKind('music')} aria-pressed={kind === 'music'} style={chip(kind === 'music')}>{L('Nhạc nền', 'Music')}</button>
            <button type="button" onClick={() => setKind('sfx')} aria-pressed={kind === 'sfx'} style={chip(kind === 'sfx')}>{L('Hiệu ứng âm thanh', 'Sound effect')}</button>
          </div>
          <input type="file" accept="audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg" onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] ?? null)} style={{ fontSize: 14, color: 'var(--ce2e8f0)' }} />
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={L('Tên bài', 'Title')} style={field} />
          <input value={moods} onChange={(e) => setMoods(e.target.value)} maxLength={200} placeholder={L('Tâm trạng, cách nhau bằng dấu phẩy: vui, sôi động, sang, thư giãn', 'Moods, comma-separated: upbeat, chill, luxury')} style={field} />
          <input value={license} onChange={(e) => setLicense(e.target.value)} maxLength={120} placeholder={L('Nguồn bản quyền (vd: Epidemic Sound, tự sản xuất)', 'Licence source (e.g. Epidemic Sound, own)')} style={field} />
          <label style={check}><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> {L('Tiệm có quyền dùng bài này trong video quảng cáo', 'The salon may use this track in ads')}</label>
          {lib.canShare && <label style={check}><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> {L('Thư viện chung của Lumio (mọi tiệm dùng được)', 'Lumio shared library (every salon)')}</label>}
          <div><button type="button" disabled={busy || !file || !license.trim() || !rights} onClick={add} style={primary}>{busy ? L('Đang tải lên…', 'Uploading…') : L('Thêm vào thư viện', 'Add to library')}</button></div>
        </div>
      )}
      <div style={{ ...card, padding: 0 }}>
        {!lib ? <div style={{ padding: 14, fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Đang tải…', 'Loading…')}</div>
          : lib.items.length === 0 ? <div style={{ padding: 14, fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Thư viện đang trống — video chỉ có hiệu ứng âm thanh sẵn có, chưa có nhạc nền.', 'The library is empty — videos have the built-in sound effects only, no music yet.')}</div>
            : lib.items.map((a, i) => (
              <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px', borderTop: i ? '1px solid var(--line)' : 0, opacity: a.active ? 1 : 0.55 }}>
                <span aria-hidden style={{ fontSize: 18 }}>{a.kind === 'music' ? '🎵' : '🔔'}</span>
                <span style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{a.title}{a.shared ? <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ca5b4fc)', marginLeft: 6 }}>Lumio</span> : null}</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--c94a3b8)' }}>{[a.durationMs ? `${Math.round(a.durationMs / 1000)}s` : '', a.moods.join(', '), a.licenseSource].filter(Boolean).join(' · ')}</span>
                </span>
                {a.url && <audio controls preload="none" src={absUrl(a.url) ?? undefined} style={{ height: 32, maxWidth: '100%' }} />}
                {canTouch(a) && <button type="button" onClick={() => toggle(a)} style={link}>{a.active ? L('Tắt', 'Turn off') : L('Bật', 'Turn on')}</button>}
                {canTouch(a) && <button type="button" onClick={() => remove(a)} style={{ ...link, color: 'var(--cfca5a5)' }}>{L('Xoá', 'Delete')}</button>}
              </div>
            ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ memory

/** ~12 evenly spaced small JPEG frames of a sample video — read on this device, the video itself is never uploaded. */
async function grabFrames(file: File, count: number): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise<void>((resolve, reject) => { v.onloadeddata = () => resolve(); v.onerror = () => reject(new Error('read')); });
    if (!Number.isFinite(v.duration) || v.duration <= 0 || !v.videoWidth) throw new Error('duration');
    const w = 360;
    const hgt = Math.max(1, Math.round((w * v.videoHeight) / v.videoWidth));
    const c = document.createElement('canvas');
    c.width = w; c.height = hgt;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const frames: string[] = [];
    for (let i = 0; i < count; i++) {
      v.currentTime = (v.duration * (i + 0.5)) / count;
      await new Promise<void>((resolve) => { const t = window.setTimeout(resolve, 4000); v.onseeked = () => { window.clearTimeout(t); resolve(); }; });
      ctx.drawImage(v, 0, 0, w, hgt);
      frames.push(c.toDataURL('image/jpeg', 0.72).split(',')[1] ?? '');
    }
    return frames.filter((f) => f.length > 200);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toLines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export function MemoryPanel({ token, L }: { token: string | null; L: L }) {
  const [b, setB] = useState<AvBrain | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sampleTitle, setSampleTitle] = useState('');
  const [sampleLink, setSampleLink] = useState('');

  const take = (r: { brain: AvBrain; canEdit: boolean }) => {
    setB(r.brain); setCanEdit(r.canEdit);
    setTerms(r.brain.terms.join('\n')); setNotes(r.brain.notes.join('\n')); setSignature(r.brain.signature);
  };
  useEffect(() => {
    if (!token) return;
    apiFetch<{ brain: AvBrain; canEdit: boolean }>('/ai-video/brain', { token, quiet: true }).then(take).catch((e) => setMsg({ ok: false, text: e?.message || 'error' }));
  }, [token]);

  const save = async (body: Record<string, unknown>, ok: string) => {
    setBusy('save'); setMsg(null);
    try { take(await apiFetch<{ brain: AvBrain; canEdit: boolean }>('/ai-video/brain', { method: 'PATCH', token, body })); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error)?.message || 'error' }); } finally { setBusy(null); }
  };

  // rt520: one way in for every kind of sample — dropped, picked or pasted.
  // Files are copied out of the live FileList straight away.
  const learnVideo = async (f: File) => {
    const frames = await grabFrames(f, 24).catch(() => { throw new Error(L('Máy này không đọc được video mẫu — thử file MP4.', 'This device cannot read the sample — try an MP4.')); });
    take(await apiFetch<{ brain: AvBrain; canEdit: boolean }>('/ai-video/brain/learn', { method: 'POST', token, body: { title: sampleTitle || f.name, frames } }));
  };
  // rt518: sample pictures (designed posts) and links — learned into this salon's own memory only.
  const learnPictures = async (fs: File[]) => {
    const frames: string[] = [];
    for (const f of fs.slice(0, 6)) frames.push(...(await mediaToFrames(f, 1)));
    if (!frames.length) throw new Error(L('Không đọc được ảnh mẫu.', 'Could not read the pictures.'));
    take(await apiFetch<{ brain: AvBrain; canEdit: boolean }>('/ai-video/brain/learn', { method: 'POST', token, body: { kind: 'photo', title: sampleTitle || fs[0].name, frames } }));
  };
  const learnFiles = async (files: File[]) => {
    const videos = files.filter((f) => f.type.startsWith('video/'));
    const pictures = files.filter((f) => f.type.startsWith('image/'));
    if (!videos.length && !pictures.length) { setMsg({ ok: false, text: L('Chỉ nhận video hoặc ảnh.', 'Videos or pictures only.') }); return; }
    setBusy('learn'); setMsg(null);
    try {
      if (videos.length) await learnVideo(videos[0]);
      if (pictures.length) await learnPictures(pictures);
      setSampleTitle('');
      setMsg({ ok: true, text: videos.length ? L('Ngọc đã học phong cách của video mẫu.', 'Ngọc learned the sample’s style.') : L('Đã học phong cách của ảnh mẫu.', 'Learned the pictures’ style.') });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error)?.message || 'error' });
    } finally { setBusy(null); }
  };
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) void learnFiles(files);
  };
  const learnLink = async (raw?: string) => {
    const url = (raw ?? sampleLink).trim();
    if (!url) return;
    setBusy('learn'); setMsg(null);
    try {
      take(await apiFetch<{ brain: AvBrain; canEdit: boolean }>('/ai-video/brain/learn', { method: 'POST', token, body: { link: url, title: sampleTitle } }));
      setSampleTitle(''); setSampleLink('');
      setMsg({ ok: true, text: L('Đã học phong cách từ link mẫu.', 'Learned the style from the link.') });
    } catch (err) { setMsg({ ok: false, text: (err as Error)?.message || 'error' }); } finally { setBusy(null); }
  };
  const [over, setOver] = useState(false);
  const room = !!b && canEdit && b.samples.length < 8;
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault(); setOver(false);
    if (!room || busy) return;
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) { void learnFiles(files); return; }
    const text = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n').map((x) => x.trim()).find((x) => /^https?:\/\//i.test(x));
    if (text) { setSampleLink(text); void learnLink(text); }
  };

  if (!b) return <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{msg?.text ?? L('Đang tải…', 'Loading…')}</div>;
  const kindIcon = (k?: string) => (k === 'photo' ? '🖼' : k === 'link' ? '🔗' : k === 'text' ? '✎' : '🎬');
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {msg && <div role="status" style={{ ...note, color: msg.ok ? 'var(--c86efac)' : 'var(--cfca5a5)' }}>{msg.text}</div>}

      {/* 1 — teach by example: the drop zone first, the learned samples under it. */}
      <div style={{ ...card, display: 'grid', gap: 12, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <strong style={h}>{L('Dạy Ngọc bằng mẫu', 'Teach Ngọc by example')}</strong>
          <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L(`${b.samples.length}/8 mẫu · chỉ tiệm này dùng`, `${b.samples.length}/8 · this salon only`)}</span>
        </div>
        {room && (
          <div
            onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            style={{ border: `2px dashed ${over ? '#5B3FD9' : 'var(--c334155)'}`, background: over ? 'rgba(91,63,217,.10)' : 'var(--c0f172a)', borderRadius: 14, padding: '22px 16px', display: 'grid', justifyItems: 'center', gap: 10, textAlign: 'center', transition: 'background .15s, border-color .15s' }}
          >
            <div style={{ fontSize: 28, lineHeight: 1 }} aria-hidden>{busy === 'learn' ? '⏳' : '⬇'}</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
              {busy === 'learn' ? L('Ngọc đang xem mẫu…', 'Ngọc is studying the sample…') : L('Kéo thả video, ảnh hoặc link mẫu vào đây', 'Drop a sample video, pictures or a link here')}
            </div>
            <div style={{ fontSize: 13, color: 'var(--c94a3b8)', maxWidth: 520 }}>
              {L('Video: học nhịp dựng, chuyển cảnh, chữ. Ảnh (tối đa 6): học bố cục, màu, kiểu chữ. Link TikTok, Instagram, YouTube, Pinterest…: học từ ảnh bìa. Video không bị tải lên máy chủ.', 'Video: pacing, transitions, text. Pictures (up to 6): layout, colour, type. Links: from the cover. The video itself is not uploaded.')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <label style={{ ...primary, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
                {L('Chọn file trên máy', 'Choose files')}
                <input type="file" accept="video/*,image/*" multiple disabled={!!busy} onChange={pick} style={{ display: 'none' }} />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', maxWidth: 560 }}>
              <input value={sampleLink} onChange={(e) => setSampleLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void learnLink(); }} inputMode="url" placeholder={L('Hoặc dán link mẫu rồi bấm Enter', 'Or paste a link and press Enter')} aria-label={L('Link mẫu', 'Sample link')} style={{ ...field, flex: '1 1 240px', width: 'auto' }} />
              <button type="button" disabled={!!busy || !sampleLink.trim()} onClick={() => void learnLink()} style={{ ...primary, background: 'transparent', border: '1px solid #5B3FD9', color: 'var(--ce2e8f0)', opacity: busy || !sampleLink.trim() ? 0.5 : 1 }}>{L('Học link', 'Learn link')}</button>
            </div>
            <input value={sampleTitle} onChange={(e) => setSampleTitle(e.target.value)} maxLength={120} placeholder={L('Đặt tên cho mẫu (không bắt buộc)', 'Name this sample (optional)')} style={{ ...field, maxWidth: 560, fontSize: 14 }} />
          </div>
        )}
        {canEdit && b.samples.length >= 8 && <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Đã đủ 8 mẫu — bỏ bớt một mẫu để thêm mẫu mới.', '8 samples — remove one to add another.')}</div>}
        {b.samples.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Chưa có mẫu nào. Video và bài đăng tự động đang theo phong cách chung của ngành.', 'No samples yet — videos and auto posts follow the trade’s default style.')}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
            {b.samples.map((s) => (
              <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, display: 'grid', gap: 6, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span aria-hidden style={{ fontSize: 18 }}>{kindIcon(s.kind)}</span>
                  <strong style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title || L('Mẫu', 'Sample')}</strong>
                  {canEdit && <button type="button" disabled={!!busy} onClick={() => void save({ removeSampleId: s.id }, L('Đã bỏ mẫu.', 'Removed.'))} aria-label={L('Bỏ mẫu', 'Remove sample')} style={{ ...link, color: 'var(--cfca5a5)', fontSize: 13 }}>{L('Bỏ', 'Remove')}</button>}
                </div>
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--ca5b4fc)' }}>{L('Ngọc rút ra được gì', 'What Ngọc took from it')}</summary>
                  <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 4, whiteSpace: 'pre-wrap' }}>{s.recipe}</div>
                </details>
                {s.knobs?.voice && <div style={{ fontSize: 13, color: 'var(--c86efac)' }}>{L('Giọng viết: ', 'Caption voice: ')}{s.knobs.voice}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2 — the salon's own words and rules, and what Ngọc noted by itself. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 14, alignItems: 'start' }}>
        <div style={{ ...card, display: 'grid', gap: 10, minWidth: 0 }}>
          <strong style={h}>{L('Tiệm dặn Ngọc', 'The salon’s instructions')}</strong>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Ngọc đọc những điều này mỗi lần dựng và sửa video của tiệm.', 'Ngọc reads this every time it edits a video for this salon.')}</div>
          <label style={lab}>{L('Phong cách riêng của tiệm', 'House style')}
            <textarea value={signature} readOnly={!canEdit} onChange={(e) => setSignature(e.target.value)} rows={3} maxLength={400} style={{ ...field, resize: 'vertical' }} />
          </label>
          <label style={lab}>{L('Từ điển — tên viết đúng (mỗi dòng một tên)', 'Spelling — one name per line')}
            <textarea value={terms} readOnly={!canEdit} onChange={(e) => setTerms(e.target.value)} rows={4} placeholder={L('Ví dụ:\nLumio Nails\nGel X\nDipping powder', 'e.g.\nLumio Nails\nGel X')} style={{ ...field, resize: 'vertical' }} />
          </label>
          <label style={lab}>{L('Quy định của tiệm (mỗi dòng một điều)', 'Rules — one per line')}
            <textarea value={notes} readOnly={!canEdit} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder={L('Ví dụ:\nKhông dùng chữ màu đỏ\nLuôn kết bằng số điện thoại', 'e.g.\nNo red text\nAlways end with the phone number')} style={{ ...field, resize: 'vertical' }} />
          </label>
          {canEdit && <div><button type="button" disabled={!!busy} onClick={() => save({ signature, terms: toLines(terms), notes: toLines(notes) }, L('Đã lưu.', 'Saved.'))} style={primary}>{L('Lưu', 'Save')}</button></div>}
        </div>
        <div style={{ ...card, display: 'grid', gap: 8, minWidth: 0 }}>
          <strong style={h}>{L('Ngọc tự ghi nhận', 'What Ngọc learned')}</strong>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Từ lời dặn “lần sau…”, “luôn…” trong chat và từ các video đã duyệt.', 'From “next time…/always…” in chat and from approved videos.')}</div>
          {b.learned.length === 0 && <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Chưa có.', 'Nothing yet.')}</div>}
          {b.learned.map((t) => (
            <div key={t} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, color: 'var(--ce2e8f0)' }}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>• {t}</span>
              {canEdit && <button type="button" disabled={!!busy} onClick={() => save({ learned: b.learned.filter((x) => x !== t) }, L('Đã bỏ.', 'Removed.'))} aria-label={L('Bỏ', 'Remove')} style={{ ...link, color: 'var(--cfca5a5)' }}>✕</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const card = { border: '1px solid var(--line)', borderRadius: 14, padding: 14, background: 'var(--c111827)' } as const;
const note = { border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px', fontSize: 14, color: 'var(--ce2e8f0)' } as const;
const h = { color: 'var(--ce2e8f0)', fontSize: 15 } as const;
const field = { padding: '10px 12px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 15, minWidth: 0, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' } as const;
const lab = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--c94a3b8)' } as const;
const check = { display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--ce2e8f0)' } as const;
const link = { border: 0, background: 'transparent', padding: 0, color: 'var(--ca5b4fc)', fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;
const chip = (on: boolean) => ({ padding: '7px 11px', borderRadius: 999, border: `1px solid ${on ? '#5B3FD9' : 'var(--line)'}`, background: on ? 'rgba(91,63,217,.18)' : 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const);
const primary = { minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#5B3FD9', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' } as const;
