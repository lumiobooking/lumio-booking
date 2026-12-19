'use client';

/**
 * rt527 — "Chế độ sửa" on the client's report. The team sees the page the
 * client sees; a section the team writes has "✎ Sửa", a section the machine
 * counts has "＋ Lời chuyên viên" and "Ẩn". The client never sees these tools,
 * only the result: a note under a section, a section left out, a summary in
 * the team's own words, and a small "Mới cập nhật" on what changed this week.
 */
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { D, serif } from './doc-style';

export const EDIT = '#6d28d9';
export const EDIT_BG = '#f4effe';

export interface TextMark { text: string; at: string; by: string }
export interface StepEdit { name?: string; when?: string; internal?: string; at?: string; by?: string }
export interface CustomStep { id: string; name: string; work: string; when: string; status: 'done' | 'doing' | 'todo' | 'client'; note: string; internal: string; at: string; by: string }
export interface Overrides { headline: TextMark | null; notes: Record<string, TextMark>; hidden: string[]; steps: Record<string, StepEdit>; custom: CustomStep[] }
export const NO_OVERRIDES: Overrides = { headline: null, notes: {}, hidden: [], steps: {}, custom: [] };
export const WHEN_CHOICES = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Hằng tuần', 'Hằng tháng'];
/** Number sections the team may hide while they are not ready. */
export const HIDEABLE = new Set(['tren-google', 'roi-o-dau', 'kenh', 'tien-do', 'viec-ket-qua', 'giu-khach-kq', 'tong-ket', 'hien-trang']);

/** Changed in the last 7 days → "Mới cập nhật". */
export function recent(at?: string | null, now = Date.now()): boolean {
  if (!at) return false;
  const t = Date.parse(at);
  return Number.isFinite(t) && now - t < 7 * 86_400_000 && now >= t - 60_000;
}

export function NewTag() {
  return <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', color: D.warn, background: D.warnBg, borderRadius: 2, padding: '2px 7px', whiteSpace: 'nowrap' }}>MỚI CẬP NHẬT</span>;
}

const toolBtn = (on = false): CSSProperties => ({
  border: `1px solid ${on ? EDIT : D.line}`, background: on ? EDIT_BG : D.panel, color: on ? EDIT : D.mute,
  borderRadius: 3, padding: '5px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
});
const area: CSSProperties = { width: '100%', boxSizing: 'border-box', border: `1px solid ${D.line}`, borderRadius: 3, padding: '8px 10px', fontSize: 14, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.5 };
const solid: CSSProperties = { border: 0, background: EDIT, color: '#fff', borderRadius: 3, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
const plain: CSSProperties = { border: 0, background: 'none', color: D.mute, padding: '7px 4px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' };

/** The specialist's words under a section (everyone sees it). */
export function NoteBox({ note }: { note: TextMark }) {
  return (
    <div style={{ borderLeft: `3px solid ${D.ink}`, background: D.soft, padding: '10px 14px', borderRadius: '0 3px 3px 0', display: 'grid', gap: 3, maxWidth: 760 }}>
      <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: D.faint }}>Lời chuyên viên</span>
        {recent(note.at) && <NewTag />}
      </span>
      <span style={{ fontSize: 15, lineHeight: 1.55 }}>{note.text}</span>
    </div>
  );
}

/**
 * One section of the report, with the team's tools around it in edit mode.
 * Hidden sections are gone for the client and faded for the team.
 */
export function EditWrap({ id, edit, ov, kind, editLabel, onEdit, patch, children }: {
  id: string; edit: boolean; ov: Overrides;
  /** 'auto' = the machine's numbers (note + hide); 'team' = the team's words (✎ Sửa, + note) */
  kind: 'auto' | 'team';
  editLabel?: string; onEdit?: () => void;
  patch: (body: Record<string, unknown>) => Promise<boolean>;
  children: ReactNode;
}) {
  const hidden = ov.hidden.includes(id);
  const note = ov.notes[id];
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState(note?.text ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!writing) setText(note?.text ?? ''); }, [note?.text, writing]);
  if (hidden && !edit) return null;
  const save = async (t: string) => { setBusy(true); const ok = await patch({ kind: 'note', id, text: t }); setBusy(false); if (ok) setWriting(false); };
  return (
    <div data-edit-section={id} style={{ position: 'relative', display: 'grid', gap: 12, ...(edit ? { outline: `1px dashed ${hidden ? D.grey : EDIT}`, outlineOffset: 10, borderRadius: 2, marginTop: 14 } : null), opacity: hidden ? 0.5 : 1 }}>
      {edit && (
        <div className="lumio-doc-noprint" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', marginBottom: -18, position: 'relative', zIndex: 1 }}>
          {hidden && <span style={{ fontSize: 13, fontWeight: 700, color: D.bad, marginRight: 'auto' }}>Đang ẩn với khách</span>}
          {kind === 'auto' && <span style={{ fontSize: 12, color: D.faint, border: `1px dashed ${D.line}`, borderRadius: 3, padding: '4px 9px' }}>Tự động từ số liệu</span>}
          {kind === 'team' && onEdit && <button type="button" onClick={onEdit} style={toolBtn(true)}>✎ {editLabel ?? 'Sửa'}</button>}
          <button type="button" onClick={() => setWriting((x) => !x)} style={toolBtn(writing)}>{note ? '✎ Lời chuyên viên' : '＋ Lời chuyên viên'}</button>
          {HIDEABLE.has(id) && <button type="button" onClick={() => void patch({ kind: 'hide', id, hidden: !hidden })} style={toolBtn(false)}>{hidden ? 'Hiện lại' : 'Ẩn với khách'}</button>}
        </div>
      )}
      {children}
      {edit && writing && (
        <div className="lumio-doc-noprint" style={{ display: 'grid', gap: 8, padding: 12, background: EDIT_BG, borderRadius: 3 }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={600} autoFocus
            placeholder="Giải thích cho khách hiểu con số hoặc việc đang làm, ví dụ: Nút đặt lịch mới gắn ngày 15/12, tháng 1 sẽ có số đầu tiên." style={area} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" disabled={busy} onClick={() => void save(text)} style={solid}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
            {note && <button type="button" disabled={busy} onClick={() => void save('')} style={{ ...plain, color: D.bad }}>Xoá lời chuyên viên</button>}
            <button type="button" onClick={() => setWriting(false)} style={plain}>Huỷ</button>
          </div>
        </div>
      )}
      {note && !writing && <NoteBox note={note} />}
    </div>
  );
}

/** The summary line in the team's own words; the machine's line stays one tap away. */
export function HeadlineEditor({ auto, ov, patch }: { auto: string; ov: Overrides; patch: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [text, setText] = useState(ov.headline?.text ?? auto);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(ov.headline?.text ?? auto); }, [ov.headline?.text, auto]);
  const save = async (t: string | null) => { setBusy(true); await patch({ kind: 'headline', text: t }); setBusy(false); };
  return (
    <div className="lumio-doc-noprint" style={{ display: 'grid', gap: 8, padding: 14, border: `2px solid ${EDIT}`, borderRadius: 3, background: D.panel }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: EDIT }}>✎ Câu tóm tắt khách đọc đầu tiên</span>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={400} style={{ ...area, fontFamily: serif, fontSize: 18 }} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={busy || !text.trim()} onClick={() => void save(text)} style={solid}>{busy ? 'Đang lưu…' : 'Lưu câu này'}</button>
        {ov.headline && <button type="button" disabled={busy} onClick={() => void save(null)} style={plain}>Dùng lại câu máy viết</button>}
      </div>
      {ov.headline && auto && <span style={{ fontSize: 13, color: D.faint }}>Câu máy viết: <s>{auto}</s></span>}
    </div>
  );
}

/** "Việc anh/chị cần làm" — every place that waits on the salon, in one box. */
export function OweBox({ rows }: { rows: { t: string; d: string }[] }) {
  const seen = new Set<string>();
  const list = rows.filter((r) => { const k = r.t.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return null;
  return (
    <div id="viec-tiem" style={{ background: D.warnBg, border: `1px solid ${D.line}`, borderRadius: 3, padding: '14px 18px', display: 'grid', gap: 8, scrollMarginTop: 72 }}>
      <b style={{ color: D.warn, fontSize: 15 }}>Việc anh/chị cần làm ({list.length})</b>
      <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
        {list.map((r) => <li key={r.t} style={{ fontSize: 15 }}><b style={{ fontWeight: 600 }}>{r.t}</b>{r.d ? <span style={{ color: D.mute }}> — {r.d}</span> : null}</li>)}
      </ol>
    </div>
  );
}

/** The side panel where a section's own editor opens, without leaving the page. */
export function Drawer({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="lumio-doc-noprint" style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,.3)' }} />
      <div style={{ position: 'relative', width: 'min(560px, 100vw)', height: '100%', background: D.panel, display: 'flex', flexDirection: 'column', boxShadow: '-20px 0 40px -20px rgba(15,23,42,.45)', borderLeft: `3px solid ${EDIT}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: `1px solid ${D.line}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{title}</div>
            {sub && <div style={{ fontSize: 13, color: D.mute }}>{sub}</div>}
          </div>
          <button type="button" aria-label="Đóng" onClick={onClose} style={{ width: 38, height: 38, border: `1px solid ${D.line}`, background: D.panel, borderRadius: 3, cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'grid', gap: 14, alignContent: 'start' }}>{children}</div>
        <div style={{ padding: '10px 18px', borderTop: `1px solid ${D.line}`, fontSize: 13, color: D.mute }}>Lưu xong là link của khách đổi theo.</div>
      </div>
    </div>
  );
}
