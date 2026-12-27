'use client';

/**
 * rt698 — "SỬA CHỖ SAI": correct one detail of a design, and keep the design.
 *
 * The staff write what is wrong (a misspelt word, a wrong line in the video, a clip that should not be there, the
 * colour, the music) and the machine corrects that part only: the same look is drawn again with the correction in
 * it. It is a different thing from "Thiết kế lại toàn bộ", which sits in its own box below and turns the post to
 * another look. When the machine cannot find what to correct, nothing is changed and it says so.
 */
import { useState, type CSSProperties } from 'react';
import { fixNote, fixPrompt, type FixResult } from '../lib/design-fix';

const small: CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 };

export function DesignFix({ fix, disabled, video, compact }: {
  /** correct this post's design by the sentence; `draw` is the reason the corrected design could not be drawn at once (null when it was) */
  fix: (prompt: string) => Promise<FixResult & { draw?: string | null }>;
  disabled?: boolean;
  /** the post is a video (the examples change) */
  video?: boolean;
  /** rt700: in a small window it starts as one line and opens when pressed */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(!compact);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<ReturnType<typeof fixNote> | null>(null);
  const prompt = fixPrompt(text);

  const go = async () => {
    if (!prompt) return;
    setBusy(true); setNote(null);
    try { const r = await fix(prompt); const n = fixNote(r, r.draw); setNote(n); if (n.good) setText(''); }
    catch (e) { setNote({ good: false, head: 'Máy chưa sửa gì. Bài và thiết kế được giữ nguyên.', lines: [], warn: [e instanceof Error && e.message ? e.message : 'Chưa làm được, thử lại.'] }); }
    finally { setBusy(false); }
  };

  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)}
        style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid #6366f1', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1, textAlign: 'left' }}>
        Sửa chỗ sai (giữ nguyên thiết kế)
      </button>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c1e293b)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>Sửa chỗ sai (giữ nguyên thiết kế)</b>
        {compact && <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}>Thu gọn</button>}
      </div>
      <label style={{ display: 'grid', gap: 4, ...small }}>
        Ghi chỗ nào sai và muốn sửa thành gì. Máy chỉ sửa đúng phần đó.
        <textarea value={text} maxLength={500} rows={3} disabled={busy || disabled} onChange={(e) => setText(e.target.value)}
          placeholder={video ? 'Ví dụ: đổi "Pedcure" thành "Pedicure" · bỏ clip thứ 2 · bỏ dòng chữ thứ 3 · tắt nhạc' : 'Ví dụ: đổi "Pedcure" thành "Pedicure" · lời mời đổi thành "Book today" · đổi màu nhấn sang xanh lá đậm'}
          style={{ boxSizing: 'border-box', width: '100%', minHeight: 88, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', padding: 10, fontSize: 14, lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }} />
      </label>
      <button type="button" disabled={busy || disabled || !prompt} onClick={() => void go()}
        style={{ minHeight: 48, borderRadius: 10, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: busy || !prompt ? 'default' : 'pointer', opacity: busy || disabled || !prompt ? 0.5 : 1 }}>
        {busy ? 'Máy đang sửa và dựng lại… (khoảng nửa phút)' : 'Máy sửa đúng chỗ này'}
      </button>
      {note && (
        <div role={note.good ? 'status' : 'alert'} style={{ display: 'grid', gap: 4, fontSize: 13, lineHeight: 1.5 }}>
          <b style={{ color: note.good ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{note.head}</b>
          {note.lines.map((l) => <span key={l} style={{ color: 'var(--cf1f5f9)', overflowWrap: 'anywhere' }}>• {l}</span>)}
          {note.warn.map((l) => <span key={l} style={{ color: 'var(--ink-warn)', overflowWrap: 'anywhere' }}>• {l}</span>)}
        </div>
      )}
      <span style={small}>Sửa được: chữ trên thiết kế, màu nhấn; với video thêm dòng chữ, nhạc, bỏ hoặc đổi thứ tự clip. Muốn đổi sang kiểu thiết kế khác thì dùng “Thiết kế lại toàn bộ” bên dưới.</span>
    </div>
  );
}
