'use client';

/**
 * rt497 — "LỊCH CONTENT THÁNG NÀY" for the Lumio content team (never on the client's link).
 *
 * The month calendar the client reads (section B) is the brief; this is the
 * work behind it. Each posting day: who makes it, by when it must be ready so
 * the client can approve it (two days before), where it stands, and — for a
 * day that slipped — the day it moved to, which is what the client then reads
 * instead of "Chưa đăng". A day's status follows the real post first: sent for
 * approval, approved, posted. The team's mark covers the steps before that.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { D, docBox, serif } from './doc-style';
import { Brief, type CalDay } from './ClientReport';
import type { FocusView } from './ContentFocus';

const C = D;
const WORK: [NonNullable<CalDay['work']>['work'], string][] = [['todo', 'Chưa làm'], ['doing', 'Đang làm'], ['review', 'Chờ khách duyệt'], ['scheduled', 'Đã lên lịch'], ['done', 'Đã đăng']];
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const KIND: Record<string, string> = { video: 'Video', photo: 'Ảnh', carousel: 'Bộ ảnh' };
const dm = (d: string | null | undefined) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const inp: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 3, padding: '6px 8px', fontSize: 13, fontFamily: 'inherit', color: C.ink, background: '#fff', minWidth: 0 };
const th: CSSProperties = { fontSize: 12, fontWeight: 600, color: C.mute, padding: '8px 10px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 10px', borderBottom: `1px solid ${C.line}`, fontSize: 13, verticalAlign: 'top' };
const tone = (w: string) => (w === 'done' || w === 'scheduled' ? C.go : w === 'review' ? C.blue : w === 'doing' ? C.warn : C.faint);

type Filter = 'all' | 'mine' | 'late';

export function ContentWork({ days, today, phone, onSaved, focus = null }: { days: CalDay[]; today: string; phone: boolean; onSaved: () => void; focus?: FocusView | null }) {
  // rt498: which problem of the salon a day answers
  const answers = (key: string) => (focus?.rows ?? []).filter((r) => focus!.active.includes(r.key) && r.topics.includes(key)).map((r) => r.problem);
  const { token } = useAuth();
  const [me, setMe] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (token) apiFetch<{ me: string }>('/growth/tasks', { token, quiet: true } as never).then((r) => setMe(r.me)).catch(() => undefined); }, [token]);

  const owners = useMemo(() => [...new Set(days.map((d) => d.work?.owner).filter(Boolean) as string[])], [days]);
  const late = days.filter((d) => d.work?.late);
  const shown = days.filter((d) => filter === 'all' ? true : filter === 'late' ? d.work?.late : (d.work?.owner ?? '') === me);
  const count = (w: string) => days.filter((d) => d.work?.work === w).length;

  async function mark(date: string, body: Record<string, unknown>) {
    if (!token) return;
    setBusy(date); setErr('');
    try { await apiFetch(`/growth/content/${date}`, { method: 'PATCH', token, body }); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
    finally { setBusy(null); }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(5, minmax(0,1fr))', gap: 0, ...docBox }}>
        {([['Trễ hạn', late.length, late.length ? C.bad : C.faint], ['Chưa làm', count('todo'), C.ink], ['Đang làm', count('doing'), C.warn], ['Chờ khách duyệt', count('review'), C.blue], ['Đã lên lịch / đã đăng', count('scheduled') + count('done'), C.go]] as [string, number, string][]).map(([l, n, c], i) => (
          <div key={l} style={{ padding: '10px 14px', borderLeft: i && !(phone && i % 2 === 0) ? `1px solid ${C.line}` : 'none', borderTop: phone && i > 1 ? `1px solid ${C.line}` : 'none' }}>
            <div style={{ fontFamily: serif, fontSize: 24, fontWeight: 600, color: c, lineHeight: 1.1 }}>{n}</div>
            <div style={{ fontSize: 12, color: C.mute }}>{l}</div>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 13, color: C.mute, lineHeight: 1.6 }}>
        Quy trình một bài: <b style={{ color: C.ink }}>nhận bài</b> (ghi tên) → <b style={{ color: C.ink }}>làm</b> theo phần “Cần thể hiện” → <b style={{ color: C.ink }}>gửi khách duyệt trước hạn</b> (2 ngày trước ngày đăng) → khách duyệt thì tự chuyển <b style={{ color: C.ink }}>Đã lên lịch</b> → đăng xong tự chuyển <b style={{ color: C.ink }}>Đã đăng</b>. Ngày nào lỡ thì ghi ngày dời sang, khách sẽ thấy “Dời sang …” thay vì “Chưa đăng”.
      </div>

      <div role="tablist" aria-label="Lọc" style={{ display: 'flex', gap: 22, borderBottom: `1px solid ${C.line}` }}>
        {([['all', `Tất cả (${days.length})`], ['mine', `Của tôi (${days.filter((d) => me && d.work?.owner === me).length})`], ['late', `Trễ hạn (${late.length})`]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            style={{ border: 0, background: 'none', borderBottom: `2px solid ${filter === k ? C.ink : 'transparent'}`, marginBottom: -1, padding: '7px 0', fontFamily: 'inherit', fontSize: 14, fontWeight: filter === k ? 700 : 500, color: filter === k ? C.ink : C.mute, cursor: 'pointer' }}>{l}</button>
        ))}
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: C.bad }}>{err}</div>}

      <datalist id="content-owners">{[me, ...owners].filter((x, i, a) => x && a.indexOf(x) === i).map((o) => <option key={o} value={o} />)}</datalist>
      <div style={{ ...docBox, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 640 : 0 }}>
          <thead><tr><th style={th}>Ngày đăng</th><th style={th}>Bài</th><th style={th}>Người làm</th><th style={th}>Hạn xong</th><th style={th}>Trạng thái</th><th style={th}>Khách thấy</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} style={{ ...td, color: C.faint }}>{filter === 'late' ? 'Không có bài trễ hạn.' : filter === 'mine' ? 'Chưa có bài nào ghi tên bạn. Ghi tên ở cột “Người làm”.' : 'Tháng này chưa có ngày đăng.'}</td></tr>}
            {shown.map((d) => {
              const w = d.work;
              const auto = w?.work === 'done' || w?.work === 'scheduled' || w?.work === 'review';
              const passed = d.date < today;
              return [
                <tr key={d.date} style={{ background: w?.late ? '#fdf6f4' : 'none', opacity: busy === d.date ? 0.6 : 1 }}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}><b>{WD[d.wd]}</b> {dm(d.date)}</td>
                  <td style={{ ...td, minWidth: 220 }}>
                    <button type="button" onClick={() => setOpen(open === d.date ? null : d.date)} aria-expanded={open === d.date}
                      style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: C.ink }}>
                      <span style={{ display: 'block', fontSize: 12, color: C.faint }}>{KIND[d.kind] ?? d.kind} · {d.topic}</span>
                      <span style={{ fontWeight: 600 }}>{d.title}</span>
                      {answers(d.key).length > 0 && <span style={{ display: 'block', fontSize: 12, color: C.bad, marginTop: 2 }}>Trả lời vấn đề: {answers(d.key).join(' · ')}</span>}
                      <span style={{ display: 'block', fontSize: 12, color: C.blue, marginTop: 2 }}>{open === d.date ? 'Ẩn bản tóm tắt' : 'Xem cần làm gì'}</span>
                    </button>
                  </td>
                  <td style={td}>
                    <input list="content-owners" defaultValue={w?.owner ?? ''} placeholder={me ? `vd: ${me}` : 'Tên'} aria-label="Người làm" style={{ ...inp, width: 120 }}
                      onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== (w?.owner ?? '')) void mark(d.date, { owner: v }); }} />
                    {!w?.owner && me && <button type="button" onClick={() => void mark(d.date, { owner: me })} style={{ display: 'block', marginTop: 4, border: 0, background: 'none', padding: 0, fontFamily: 'inherit', fontSize: 12, color: C.blue, cursor: 'pointer' }}>Nhận bài này</button>}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: w?.late ? C.bad : C.ink, fontWeight: w?.late ? 700 : 400 }}>{dm(w?.due)}{w?.late ? ' · trễ' : ''}</td>
                  <td style={td}>
                    {auto ? <span style={{ fontWeight: 600, color: tone(w!.work) }}>{w!.workLabel}</span> : (
                      <select value={w?.work ?? 'todo'} aria-label="Trạng thái" style={inp} onChange={(e) => void mark(d.date, { status: e.currentTarget.value })}>
                        {WORK.filter(([k]) => k === 'todo' || k === 'doing' || k === 'done').map(([k, l]) => <option key={k} value={k}>{k === 'done' ? 'Đã đăng (ngoài hệ thống)' : l}</option>)}
                      </select>
                    )}
                    {passed && w?.work !== 'done' && (
                      <label style={{ display: 'block', marginTop: 6, fontSize: 12, color: C.mute }}>Dời sang
                        <input type="date" defaultValue={w?.movedTo ?? ''} min={today} style={{ ...inp, display: 'block', marginTop: 2 }} onChange={(e) => void mark(d.date, { movedTo: e.currentTarget.value })} />
                      </label>
                    )}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{w?.client ?? ''}</td>
                </tr>,
                open === d.date && (
                  <tr key={`${d.date}-b`}><td colSpan={6} style={{ ...td, background: '#faf8f3' }}>
                    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: phone ? '1fr' : 'minmax(0,2fr) minmax(0,1fr)' }}>
                      <Brief show={d.show} value={d.value} measure={d.measure} source={d.source} fallback={d.fallback} />
                      <label style={{ display: 'grid', gap: 4, fontSize: 12, color: C.mute, alignContent: 'start' }}>Ghi chú nội bộ (khách không thấy)
                        <textarea defaultValue={w?.note ?? ''} rows={4} style={{ ...inp, resize: 'vertical' }} onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== (w?.note ?? '')) void mark(d.date, { note: v }); }} />
                      </label>
                    </div>
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 12, color: C.faint }}>“Chờ khách duyệt”, “Đã lên lịch” và “Đã đăng” tự cập nhật theo bài thật trong Duyệt bài / Tự động đăng bài, không cần bấm tay.</div>
    </div>
  );
}
