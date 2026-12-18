'use client';

/**
 * rt498 — "VẤN ĐỀ CỦA TIỆM → CONTENT CẦN TẬP TRUNG" (team only).
 *
 * Content is not posting every other day: it answers the salon's problem. The
 * eight rules of the agency's playbook, each read from the salon's own month
 * with the number behind it. Where the data cannot tell, the account marks it
 * from what the owner said. The month's calendar below tags the days that
 * answer one of these problems.
 */
import { useState, type CSSProperties } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { D, docBox, serif } from './doc-style';

const C = D;
export type FocusRow = { key: string; problem: string; content: string; topics: string[]; state: 'yes' | 'no' | 'unknown'; sign: string; marked: boolean };
export type FocusView = { rows: FocusRow[]; active: string[]; topics: string[] };

const th: CSSProperties = { fontSize: 12, fontWeight: 600, color: C.mute, padding: '8px 10px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left' };
const td: CSSProperties = { padding: '9px 10px', borderBottom: `1px solid ${C.line}`, fontSize: 13, verticalAlign: 'top' };
const STATE: Record<FocusRow['state'], [string, string]> = { yes: ['Có', C.bad], no: ['Không', C.go], unknown: ['Chưa đo được', C.faint] };

export function ContentFocus({ focus, phone, onSaved }: { focus: FocusView; phone: boolean; onSaved: () => void }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const active = focus.rows.filter((r) => focus.active.includes(r.key));

  async function mark(key: string, on: boolean) {
    if (!token) return;
    setBusy(key); setErr('');
    try { await apiFetch('/growth/content-focus', { method: 'PATCH', token, body: { key, on } }); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
    finally { setBusy(null); }
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {active.length ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 14, color: C.ink }}><b>Tháng này tiệm đang gặp {active.length} vấn đề.</b> Bài nào làm cũng phải trả lời được ít nhất một vấn đề dưới đây.</div>
          <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(2, minmax(0,1fr))', gap: 8 }}>
            {active.map((r) => (
              <div key={r.key} style={{ ...docBox, padding: '12px 14px', borderLeft: `3px solid ${C.bad}`, display: 'grid', gap: 4 }}>
                <b style={{ fontFamily: serif, fontSize: 18, fontWeight: 600 }}>{r.problem}</b>
                <span style={{ fontSize: 13, color: C.mute }}>{r.state === 'yes' ? r.sign : 'Chủ tiệm nói tiệm đang gặp (team đánh dấu)'}</span>
                <span style={{ fontSize: 14 }}><b>Content tập trung:</b> {r.content}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ ...docBox, padding: '12px 14px', fontSize: 14, color: C.mute }}>Số liệu tháng này chưa thấy vấn đề nào rõ. Hỏi chủ tiệm và đánh dấu ở bảng dưới nếu tiệm đang gặp; nếu không, làm đều theo lịch chủ đề.</div>
      )}

      <div style={{ ...docBox, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 620 : 0 }}>
          <thead><tr><th style={th}>Vấn đề của khách hàng</th><th style={th}>Content cần tập trung</th><th style={th}>Tiệm này</th><th style={th}>Căn cứ</th><th style={{ ...th, whiteSpace: 'nowrap' }}>Chủ tiệm nói có</th></tr></thead>
          <tbody>{focus.rows.map((r) => (
            <tr key={r.key} style={{ background: focus.active.includes(r.key) ? '#fdf6f4' : 'none', opacity: busy === r.key ? 0.6 : 1 }}>
              <td style={{ ...td, fontWeight: 600 }}>{r.problem}</td>
              <td style={td}>{r.content}</td>
              <td style={{ ...td, whiteSpace: 'nowrap', fontWeight: 600, color: STATE[r.state][1] }}>{STATE[r.state][0]}</td>
              <td style={{ ...td, color: C.mute }}>{r.sign}</td>
              <td style={{ ...td, textAlign: 'center' }}>
                <input type="checkbox" checked={r.marked} disabled={busy === r.key} aria-label={`Chủ tiệm nói: ${r.problem}`} onChange={(e) => void mark(r.key, e.currentTarget.checked)} />
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {err && <div role="alert" style={{ fontSize: 13, color: C.bad }}>{err}</div>}
      <div style={{ fontSize: 12, color: C.faint }}>Căn cứ lấy từ số liệu tháng này của tiệm trên Lumio. “Chưa đo được” là thiếu dữ liệu (chưa nối Google, quầy chưa bấm “Đã đến”, chưa tính tiền trên Lumio): hỏi chủ tiệm rồi đánh dấu. Bảng này chỉ team thấy.</div>
    </div>
  );
}
