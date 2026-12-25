'use client';

/**
 * rt497/rt499 — "LỊCH CONTENT THÁNG NÀY" (team only): a READ-ONLY summary.
 *
 * Nothing is typed here. The team plans a day in Bài đăng › Plan tháng and
 * makes the post in Bài đăng › Bảng việc; this reads both — the day's topic
 * from the plan, its state and the person on it from the post — so the team
 * sees in one place what is late, what waits for the client, and where to go
 * to fix it. The client's document (B · Lịch cả tháng) reads the same.
 */
import { useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { D, docBox, serif } from './doc-style';
import { Brief, type CalDay } from './ClientReport';
import type { FocusView } from './ContentFocus';

const C = D;
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const KIND: Record<string, string> = { video: 'Video', photo: 'Ảnh', carousel: 'Bộ ảnh' };
const dm = (d: string | null | undefined) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const th: CSSProperties = { fontSize: 12, fontWeight: 600, color: C.mute, padding: '8px 10px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 10px', borderBottom: `1px solid ${C.line}`, fontSize: 13, verticalAlign: 'top' };
const btn = (dark: boolean): CSSProperties => ({ display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '0 14px', borderRadius: 3, border: `1px solid ${dark ? C.ink : C.line}`, background: dark ? C.ink : '#fff', color: dark ? '#fff' : C.ink, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, textDecoration: 'none', cursor: 'pointer' });
const tone = (w?: string) => (w === 'done' || w === 'scheduled' ? C.go : w === 'review' ? C.blue : w === 'doing' ? C.warn : C.faint);

type Filter = 'all' | 'late' | 'review';

export function ContentWork({ days, today, phone, onSaved, focus = null, fromPlan = true, month }: {
  days: CalDay[]; today: string; phone: boolean; onSaved: () => void; focus?: FocusView | null; fromPlan?: boolean; month?: string;
}) {
  const { token } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const answers = (key: string) => (focus?.rows ?? []).filter((r) => focus!.active.includes(r.key) && r.topics.includes(key)).map((r) => r.problem);
  const late = days.filter((d) => d.work?.late);
  const count = (w: string) => days.filter((d) => d.work?.work === w).length;
  const shown = days.filter((d) => filter === 'all' ? true : filter === 'late' ? d.work?.late : d.work?.work === 'review');

  async function fill() {
    if (!token) return;
    setBusy(true); setMsg('');
    try {
      const r = await apiFetch<{ added: number; linked: number }>('/growth/plan-fill', { method: 'POST', token, body: { month } });
      setMsg(`Đã điền ${r.added} ngày gợi ý và nối ${r.linked} bài đã có vào Plan tháng. Vào Plan tháng để sửa cho đúng tiệm.`);
      onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Chưa điền được.'); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ ...docBox, padding: '12px 14px', display: 'grid', gap: 6, fontSize: 13, color: C.mute, lineHeight: 1.6 }}>
        <div><b style={{ color: C.ink }}>Làm ở đâu:</b> chỉ một chỗ là <b style={{ color: C.ink }}>Plan tháng</b>. Hệ thống tự điền chủ đề và mỗi sáng tự tạo bài nháp cho 14 ngày tới (caption + ảnh gợi ý từ kho). Bấm vào ngày → <b style={{ color: C.ink }}>Làm bài</b>: sửa caption, chọn ảnh, chuyển thiết kế, gửi khách duyệt và lên lịch. Bảng dưới và Bảng việc chỉ để xem; bấm “Làm bài” ở từng dòng để mở đúng ngày.</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a href="/salon/content?tab=week" style={btn(true)}>Mở Plan tháng</a>
          <a href="/salon/content?tab=queue" style={btn(false)}>Mở Bảng việc</a>
          <button type="button" disabled={busy} onClick={() => void fill()} style={btn(false)}>{busy ? 'Đang điền…' : 'Điền lộ trình tháng ngay'}</button>
        </div>
        {!fromPlan && <div style={{ color: C.warn }}>Plan tháng chưa được điền (hệ thống tự điền mỗi ngày lúc 8 giờ sáng giờ VN). Bấm “Điền lộ trình tháng ngay” nếu cần ngay.</div>}
        {msg && <div role="status" style={{ color: C.go }}>{msg}</div>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(5, minmax(0,1fr))', ...docBox }}>
        {([['Trễ hạn', late.length, late.length ? C.bad : C.faint], ['Chưa có bài', count('todo'), C.ink], ['Đang làm', count('doing'), C.warn], ['Chờ khách duyệt', count('review'), C.blue], ['Đã lên lịch / đã đăng', count('scheduled') + count('done'), C.go]] as [string, number, string][]).map(([l, n, c], i) => (
          <div key={l} style={{ padding: '10px 14px', borderLeft: i && !(phone && i % 2 === 0) ? `1px solid ${C.line}` : 'none', borderTop: phone && i > 1 ? `1px solid ${C.line}` : 'none' }}>
            <div style={{ fontFamily: serif, fontSize: 24, fontWeight: 600, color: c, lineHeight: 1.1 }}>{n}</div>
            <div style={{ fontSize: 12, color: C.mute }}>{l}</div>
          </div>
        ))}
      </div>

      <div role="tablist" aria-label="Lọc" style={{ display: 'flex', gap: 22, borderBottom: `1px solid ${C.line}` }}>
        {([['all', `Tất cả (${days.length})`], ['late', `Trễ hạn (${late.length})`], ['review', `Chờ khách duyệt (${count('review')})`]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            style={{ border: 0, background: 'none', borderBottom: `2px solid ${filter === k ? C.ink : 'transparent'}`, marginBottom: -1, padding: '7px 0', fontFamily: 'inherit', fontSize: 14, fontWeight: filter === k ? 700 : 500, color: filter === k ? C.ink : C.mute, cursor: 'pointer' }}>{l}</button>
        ))}
      </div>

      <div style={{ ...docBox, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 600 : 0 }}>
          <thead><tr><th style={th}>Ngày đăng</th><th style={th}>Bài</th><th style={th}>Người làm</th><th style={th}>Hạn xong</th><th style={th}>Trạng thái</th><th style={th}>Khách thấy</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} style={{ ...td, color: C.faint }}>{filter === 'late' ? 'Không có bài trễ hạn.' : filter === 'review' ? 'Không có bài nào đang chờ khách duyệt.' : 'Tháng này chưa có ngày đăng.'}</td></tr>}
            {shown.map((d) => {
              const w = d.work;
              return [
                <tr key={d.date} style={{ background: w?.late ? '#fdf6f4' : 'none' }}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}><b>{WD[d.wd]}</b> {dm(d.date)}</td>
                  <td style={{ ...td, minWidth: 220 }}>
                    <button type="button" onClick={() => setOpen(open === d.date ? null : d.date)} aria-expanded={open === d.date}
                      style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: C.ink }}>
                      <span style={{ display: 'block', fontSize: 12, color: C.faint }}>{KIND[d.kind] ?? d.kind} · {d.topic}</span>
                      <span style={{ fontWeight: 600 }}>{d.title}</span>
                      {answers(d.key).length > 0 && <span style={{ display: 'block', fontSize: 12, color: C.bad, marginTop: 2 }}>Trả lời vấn đề: {answers(d.key).join(' · ')}</span>}
                      <span style={{ display: 'block', fontSize: 12, color: C.blue, marginTop: 2 }}>{open === d.date ? 'Ẩn bản tóm tắt' : 'Xem cần làm gì'}</span>
                    </button>
                    {fromPlan && w?.work !== 'done' && <a href={`/salon/content?tab=week&day=${d.date}`} style={{ display: 'inline-block', marginTop: 4, fontSize: 12, fontWeight: 700, color: C.ink }}>Làm bài →</a>}
                  </td>
                  <td style={{ ...td, color: w?.owner ? C.ink : C.faint }}>{w?.owner ?? 'Chưa giao'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: w?.late ? C.bad : C.ink, fontWeight: w?.late ? 700 : 400 }}>{dm(w?.due)}{w?.late ? ' · trễ' : ''}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 600, color: tone(w?.work) }}>{w?.workLabel ?? ''}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{w?.client ?? ''}</td>
                </tr>,
                open === d.date && (
                  <tr key={`${d.date}-b`}><td colSpan={6} style={{ ...td, background: '#faf8f3' }}>
                    <Brief show={d.show} value={d.value} measure={d.measure} source={d.source} fallback={d.fallback} />
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 12, color: C.faint }}>Hạn xong = 2 ngày trước ngày đăng, để kịp gửi khách duyệt. Người làm lấy từ người viết / thiết kế của bài.</div>
    </div>
  );
}
