'use client';

/**
 * rt762 — "CHỌN MẪU VIDEO": give this post's video one of the templates of the shop's trade.
 *
 * The machine picks by the post's day and subject on its own; this is for when the staff want another. The templates
 * this post can wear come first, as small pictures; the others are folded below with the reason (a post without steps
 * cannot wear the three-step one). Choosing one films the same clips again in it: the words and the day stay, and the
 * old video stays on the post until the new one is done.
 */
import { useState, type CSSProperties } from 'react';

export interface VideoPickItem { key: string; name: string; topic: string; group: 'subject' | 'day'; why: string | null; /** rt763: how many of this shop's lately made videos wear it */ used?: number }
export interface VideoPickView { now: string | null; trade: string; items: VideoPickItem[] }

const small: CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 };
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 10 };
/** rt763: what the shop has worn least comes first (the API sorts them); the rest is one press away */
const FIRST = 12;
const thumb = (trade: string, key: string) => `/video-templates/${trade.toLowerCase().replace('_', '-')}/${key}.jpg`;

export function VideoPick({ load, choose, disabled }: {
  load: () => Promise<VideoPickView>;
  /** null when the new video is done, else the reason it is not */
  choose: (key: string) => Promise<string | null>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<VideoPickView | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null);
  const [rest, setRest] = useState(false);
  const [all, setAll] = useState(false);

  const show = async () => {
    setOpen(true); setNote(null); setBusy('load');
    try { setView(await load()); } catch (e) { setNote({ good: false, text: e instanceof Error && e.message ? e.message : 'Chưa mở được danh sách mẫu, thử lại.' }); } finally { setBusy(''); }
  };
  const go = async (i: VideoPickItem) => {
    setNote(null); setBusy(i.key);
    const why = await choose(i.key).catch((e) => (e instanceof Error && e.message ? e.message : 'Chưa dựng được, thử lại.'));
    setNote(why ? { good: false, text: why } : { good: true, text: `Đã dựng lại video theo mẫu "${i.name}".` });
    if (!why) { setOpen(false); setView(null); }
    setBusy('');
  };

  const said = note && <div role={note.good ? 'status' : 'alert'} style={{ fontSize: 13, lineHeight: 1.5, color: note.good ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{note.text}</div>;
  if (!open) {
    return (
      <div style={{ display: 'grid', gap: 6 }}>
        <button type="button" disabled={disabled} onClick={() => void show()}
          style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid #6366f1', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1, textAlign: 'left' }}>
          Chọn mẫu video
        </button>
        {said}
      </div>
    );
  }
  const can = (view?.items ?? []).filter((i) => !i.why); const cannot = (view?.items ?? []).filter((i) => i.why); const working = busy !== '' && busy !== 'load';
  return (
    <div style={{ display: 'grid', gap: 10, padding: 12, borderRadius: 10, border: '1px solid #6366f1', background: 'rgba(99,102,241,.08)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <b style={{ fontSize: 14, color: 'var(--cf1f5f9)' }}>Chọn mẫu video</b>
        <button type="button" disabled={working} onClick={() => setOpen(false)} style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, fontFamily: 'inherit', cursor: 'pointer' }}>Đóng</button>
      </div>
      <span style={small}>{working ? 'Máy đang dựng video theo mẫu này, khoảng vài phút. Giữ cửa sổ này mở.' : 'Bấm một mẫu, máy dựng lại video từ đúng các clip của bài. Chữ và ngày đăng giữ nguyên; video cũ còn trên bài tới khi bản mới xong.'}</span>
      {busy === 'load' && <span style={small}>Đang mở danh sách mẫu…</span>}
      {view && !can.length && busy !== 'load' && <span style={small}>Bài này chưa dùng được mẫu nào. Xem lý do bên dưới.</span>}
      {view && can.length > 0 && (
        <div style={grid}>
          {(all ? can : can.slice(0, FIRST)).map((i) => {
            const on = view.now === i.key;
            return (
              <button key={i.key} type="button" disabled={disabled || working} aria-pressed={on} onClick={() => void go(i)}
                style={{ display: 'grid', gap: 6, alignContent: 'start', padding: 6, borderRadius: 10, border: on ? '2px solid #6366f1' : '1px solid var(--c334155)', background: 'var(--c0f172a)', textAlign: 'left', fontFamily: 'inherit', cursor: working ? 'default' : 'pointer', opacity: working && busy !== i.key ? 0.5 : 1 }}>
                <img src={thumb(view.trade, i.key)} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 7, display: 'block' }} />
                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.35, color: 'var(--cf1f5f9)' }}>{busy === i.key ? 'Đang dựng…' : i.name}</span>
                <span style={small}>{on ? 'Đang dùng' : i.topic}</span>
                {!on && <span style={small}>{i.used ? `Tiệm đã dùng ${i.used} lần gần đây` : 'Tiệm chưa dùng'}</span>}
              </button>
            );
          })}
        </div>
      )}
      {view && can.length > FIRST && !all && (
        <button type="button" onClick={() => setAll(true)} style={{ minHeight: 44, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ink-link)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>Xem thêm {can.length - FIRST} mẫu</button>
      )}
      {view && cannot.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <button type="button" aria-expanded={rest} onClick={() => setRest(!rest)} style={{ minHeight: 40, padding: 0, border: 0, background: 'transparent', color: 'var(--ink-link)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>{rest ? 'Ẩn' : 'Xem'} {cannot.length} mẫu chưa dùng được cho bài này</button>
          {rest && (
            <div style={grid}>
              {cannot.map((i) => (
                <div key={i.key} style={{ display: 'grid', gap: 6, alignContent: 'start', padding: 6, borderRadius: 10, border: '1px solid var(--c334155)' }}>
                  <img src={thumb(view.trade, i.key)} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 7, display: 'block', opacity: 0.45 }} />
                  <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.35, color: 'var(--cf1f5f9)' }}>{i.name}</span>
                  <span style={small}>{i.why}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {said}
    </div>
  );
}
