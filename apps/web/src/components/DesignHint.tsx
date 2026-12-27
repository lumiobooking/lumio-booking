'use client';

/**
 * rt688 — A HINT FOR THE MACHINE, given where the team asks for a design again.
 *
 * "Thiết kế lại" alone only turns to the next look. Here the staff say what they want — in words, with sample
 * pictures or a sample clip, or both — and the machine (1) learns it into THIS shop's own style memory (the same one
 * AI video › Ghi nhớ shows, so it can be read and removed there), then (2) designs the post again by it. Later posts
 * of the shop follow it too.
 *
 * What a hint can move is what the designers can draw: the composition of a photo post, the type, the accent colour,
 * effects, and for a reel its pace, transitions and caption style. It does not copy another design.
 */
import { useState, type CSSProperties } from 'react';
import { mediaToFrames } from './ai-video/av-brain';

export interface HintBody { kind?: 'photo' | 'text'; frames?: string[]; note: string; hint: true }

const field: CSSProperties = { boxSizing: 'border-box', minHeight: 44, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' };
const small: CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 };

/** The request the learn endpoint takes, from what the staff gave. Pure. */
export function hintBody(note: string, frames: string[], fromVideo: boolean): HintBody | null {
  const n = note.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (frames.length) return { ...(fromVideo ? {} : { kind: 'photo' as const }), frames, note: n, hint: true };
  return n.length >= 8 ? { kind: 'text', note: n, hint: true } : null;
}

export function DesignHint({ learn, redesign, disabled }: {
  /** teach the shop's style memory; answers the recipe the machine wrote down */
  learn: (body: HintBody) => Promise<{ recipe: string }>;
  /** design this post again; null when it went through, else the reason it did not */
  redesign: () => Promise<string | null>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState<'' | 'read' | 'learn' | 'draw'>('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');

  const busy = step !== '';
  const hasVideo = files.some((f) => f.type.startsWith('video/'));
  const ready = files.length > 0 || note.trim().length >= 8;

  const go = async () => {
    setErr(''); setDone('');
    try {
      setStep('read');
      let frames: string[] = [];
      if (hasVideo) frames = await mediaToFrames(files.find((f) => f.type.startsWith('video/'))!, 12);
      else for (const f of files.slice(0, 3)) frames.push(...(await mediaToFrames(f, 1)));
      if (files.length && !frames.length) throw new Error('Máy này không đọc được file mẫu. Thử ảnh JPG/PNG hoặc video MP4.');
      const body = hintBody(note, frames, hasVideo);
      if (!body) throw new Error('Ghi một câu gợi ý (ít nhất vài chữ) hoặc chọn ảnh/video mẫu.');
      setStep('learn');
      const { recipe } = await learn(body);
      setStep('draw');
      const why = await redesign();
      if (why) setErr(`Máy đã học gợi ý, nhưng chưa thiết kế lại được: ${why}`);
      else { setDone(recipe.slice(0, 260)); setNote(''); setFiles([]); }
    } catch (e) { setErr(e instanceof Error && e.message ? e.message : 'Chưa làm được, thử lại.'); }
    finally { setStep(''); }
  };

  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)}
        style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px dashed #6366f1', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1, textAlign: 'left' }}>
        Thiết kế lại toàn bộ theo gợi ý: ảnh mẫu hoặc lời dặn
      </button>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 10, border: '1px solid #6366f1', background: 'rgba(99,102,241,.08)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>Gợi ý cho máy</b>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}>Thu gọn</button>
      </div>
      <label style={{ display: 'grid', gap: 4, ...small }}>
        Muốn thiết kế thế nào (ghi bằng lời)
        <input type="text" value={note} maxLength={300} disabled={busy} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: chữ to đặt ở trên, nền sáng, ít chữ, màu hồng đất; video cắt nhanh hơn" style={{ ...field, width: '100%' }} />
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ ...field, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'default' : 'pointer', fontWeight: 700, borderStyle: 'dashed', opacity: busy ? 0.5 : 1 }}>
          ＋ Ảnh mẫu hoặc video mẫu
          <input type="file" accept="image/*,video/*" multiple hidden disabled={busy}
            onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) setFiles(fs.some((f) => f.type.startsWith('video/')) ? [fs.find((f) => f.type.startsWith('video/'))!] : fs.filter((f) => f.type.startsWith('image/')).slice(0, 3)); }} />
        </label>
        {files.length > 0 && (
          <span style={{ ...small, color: 'var(--cf1f5f9)', overflowWrap: 'anywhere' }}>
            {hasVideo ? `1 video: ${files[0].name}` : `${files.length} ảnh: ${files.map((f) => f.name).join(', ')}`}{' '}
            <button type="button" disabled={busy} onClick={() => setFiles([])} style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink-link)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}>bỏ</button>
          </span>
        )}
      </div>
      <button type="button" disabled={busy || !ready || disabled} onClick={() => void go()}
        style={{ minHeight: 48, borderRadius: 10, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: busy || !ready ? 'default' : 'pointer', opacity: busy || !ready || disabled ? 0.5 : 1 }}>
        {step === 'read' ? 'Đang đọc file mẫu…' : step === 'learn' ? 'Máy đang học gợi ý… (khoảng 30 giây)' : step === 'draw' ? 'Máy đang thiết kế lại…' : 'Máy học và thiết kế lại toàn bộ'}
      </button>
      {err && <div role="alert" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ink-bad)' }}>{err}</div>}
      {done && <div role="status" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ink-good)' }}><b>Máy đã học và thiết kế lại.</b> Máy ghi nhớ: {done}</div>}
      <span style={small}>Máy ghi nhớ gợi ý này cho riêng tiệm, các bài sau cũng theo. Xem hoặc xoá ở AI video › Ghi nhớ. Máy học bố cục, kiểu chữ, màu, nhịp và chuyển cảnh; không chép lại thiết kế của người khác.</span>
    </div>
  );
}
