'use client';

/**
 * rt489 — "Giữ khách và tăng hoá đơn" in the client document.
 *
 * Two blocks, one in each part, so the owner reads one thread:
 *   B · the programs Lumio runs for THIS trade, and where each one stands;
 *   C · what each running program did this month and what it brought back.
 * A program that is not running never shows a row of zeros in C: it sits in B
 * with its date or what it waits on. Every number says how it was counted.
 */
import { useState, type CSSProperties } from 'react';
import { D, docH3, docLabel, docNum, Mark } from './doc-style';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';

const C = D;
export type ProgramState = 'on' | 'scheduled' | 'waiting' | 'off';
export interface RetentionProgram {
  key: string;
  name: string;
  /** what the client receives, in the trade's words */
  gets: string;
  /** when it goes out */
  when: string;
  state: ProgramState;
  /** "Lumio bật ngày 22/12", "Chờ tiệm duyệt ưu đãi" */
  note?: string | null;
  /** this month, only when running */
  did?: string | null;
  result?: string | null;
  cents?: number | null;
  /** "+" for money added, "−" for money given back to clients */
  sign?: '+' | '−' | null;
  /** clients behind the result: first name and the day, nothing else */
  proof?: { name: string; at: string }[];
}
export interface RetentionView {
  tradeLabel: string;
  programs: RetentionProgram[];
  totals: { returned: number; extraCents: number | null; giftCents: number | null; totalCents: number | null };
  counted: string;
  currency: string;
}

const STATE: Record<ProgramState, [string, string]> = {
  on: ['Đang chạy', D.go], scheduled: ['Lumio sắp bật', D.blue], waiting: ['Chờ tiệm duyệt', D.warn], off: ['Chưa bật', D.faint],
};
const money = (c: number, cur: string) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 0 });
const dm = (iso: string) => { const d = new Date(iso); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };

/** B · the programs for this trade, and where each one stands. */
export function RetentionPlan({ r, phone }: { r: RetentionView; phone: boolean }) {
  const cols = phone ? 'minmax(0,1fr) auto' : 'minmax(0,1.1fr) minmax(0,1.6fr) minmax(0,0.9fr) 170px';
  const on = r.programs.filter((p) => p.state === 'on').length;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gap: 2 }}>
        <h3 style={docH3}>Giữ khách và tăng hoá đơn</h3>
        <span style={{ fontSize: 14, color: C.mute, maxWidth: 720 }}>
          Vế thứ hai của chiến lược: khách đã đến thì quay lại đúng hẹn, mỗi lần đến chi thêm một chút. Các chương trình dưới đây chọn riêng cho {r.tradeLabel.toLowerCase()}. Đang chạy {on}/{r.programs.length}.
        </span>
      </div>
      <div style={{ borderTop: `2px solid ${C.ink}`, borderBottom: `1px solid ${C.line}` }}>
        {!phone && (
          <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '8px 0', ...docLabel }}>
            <span>Chương trình</span><span>Khách nhận được gì</span><span>Khi nào</span><span>Trạng thái</span>
          </div>
        )}
        {r.programs.map((p, i) => (
          <div key={p.key} style={{ display: 'grid', gridTemplateColumns: cols, gap: phone ? 4 : 16, padding: '12px 0', borderTop: i || !phone ? `1px solid ${C.line}` : 0, alignItems: 'baseline' }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
            {phone && <span style={{ justifySelf: 'end' }}><Mark t={STATE[p.state][0]} c={STATE[p.state][1]} /></span>}
            <span style={{ fontSize: 14, color: phone ? C.mute : C.ink, gridColumn: phone ? '1 / -1' : undefined }}>{p.gets}{phone ? ` · ${p.when}` : ''}</span>
            {!phone && <span style={{ fontSize: 14, color: C.mute }}>{p.when}</span>}
            {!phone && (
              <span style={{ display: 'grid', gap: 2 }}>
                <Mark t={STATE[p.state][0]} c={STATE[p.state][1]} />
                {p.note && <span style={{ fontSize: 13, color: C.mute }}>{p.note}</span>}
              </span>
            )}
            {phone && p.note && <span style={{ fontSize: 13, color: C.mute, gridColumn: '1 / -1' }}>{p.note}</span>}
          </div>
        ))}
      </div>
      <span style={{ fontSize: 13, color: C.faint }}>Lumio bật và viết lời nhắn cho từng chương trình. Ưu đãi (giảm bao nhiêu, quà gì) do tiệm duyệt trước khi gửi.</span>
    </div>
  );
}

/** C · what each running program did this month, and what it brought back. */
export function RetentionReport({ r, phone }: { r: RetentionView; phone: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = r.programs.filter((p) => p.state === 'on' && (p.did || p.result));
  const waiting = r.programs.filter((p) => p.state !== 'on');
  const idle = r.programs.filter((p) => p.state === 'on' && !p.did && !p.result);
  const big = [
    { n: String(r.totals.returned), label: 'khách quay lại nhờ chương trình' },
    ...(r.programs.some((p) => p.key === 'upsell') ? [{ n: r.totals.extraCents === null ? '—' : `+${money(r.totals.extraCents, r.currency)}`, label: 'bán thêm khi đặt lịch' }] : []),
    { n: r.totals.giftCents === null ? '—' : money(r.totals.giftCents, r.currency), label: 'thẻ quà bán được' },
  ];
  const cols = phone ? 'minmax(0,1fr) auto' : 'minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.3fr) 110px';
  const link: CSSProperties = { border: 0, background: 'none', padding: 0, color: C.blue, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3, justifySelf: 'start' };
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', borderTop: `2px solid ${C.ink}`, borderBottom: `1px solid ${C.line}` }}>
        {big.map((b, i) => (
          <div key={i} style={{ padding: phone ? '12px 0' : i ? '16px 20px' : '16px 20px 16px 0', borderLeft: !phone && i ? `1px solid ${C.line}` : 0, borderTop: phone && i ? `1px solid ${C.line}` : 0, display: 'grid', gap: 4 }}>
            <span style={{ ...docNum, fontSize: phone ? 30 : 36 }}>{b.n}</span>
            <span style={{ fontSize: 14, color: C.mute }}>{b.label}</span>
          </div>
        ))}
      </div>

      <div style={{ borderTop: `2px solid ${C.ink}` }}>
        {!phone && (
          <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 16, padding: '8px 0', ...docLabel }}>
            <span>Chương trình</span><span>Lumio đã làm</span><span>Kết quả</span><span style={{ textAlign: 'right' }}>Tiền</span>
          </div>
        )}
        {rows.map((p) => (
          <div key={p.key} style={{ borderTop: `1px solid ${C.line}`, padding: '12px 0', display: 'grid', gap: 6 }}>
            <div style={{ display: 'grid', gridTemplateColumns: cols, gap: phone ? 4 : 16, alignItems: 'baseline' }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
              {phone && <span style={{ ...docNum, fontSize: 18, color: p.sign === '−' ? C.mute : C.go, justifySelf: 'end' }}>{p.cents == null ? '—' : `${p.sign ?? ''}${money(p.cents, r.currency)}`}</span>}
              <span style={{ fontSize: 14, color: C.mute, gridColumn: phone ? '1 / -1' : undefined }}>{p.did}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: C.go, gridColumn: phone ? '1 / -1' : undefined }}>{p.result}</span>
              {!phone && <span style={{ ...docNum, fontSize: 18, textAlign: 'right', color: p.sign === '−' ? C.mute : C.go }}>{p.cents == null ? '—' : `${p.sign ?? ''}${money(p.cents, r.currency)}`}</span>}
            </div>
            {p.proof && p.proof.length > 0 && (
              <button type="button" className="lumio-doc-noprint" style={link} onClick={() => setOpen(open === p.key ? null : p.key)}>
                {open === p.key ? 'Ẩn danh sách' : `Xem ${p.proof.length} khách`}
              </button>
            )}
            {open === p.key && p.proof && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: 13, color: C.mute, paddingLeft: phone ? 0 : 2 }}>
                {p.proof.map((x, i) => <span key={i}>{x.name} · {dm(x.at)}</span>)}
              </div>
            )}
          </div>
        ))}
        <div style={{ borderTop: `2px solid ${C.ink}`, padding: '12px 0', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>Tổng tiền từ khách cũ quay lại và bán thêm</span>
          <span style={{ ...docNum, fontSize: 26 }}>{r.totals.totalCents == null ? 'Chưa tính được' : money(r.totals.totalCents, r.currency)}</span>
        </div>
      </div>

      {idle.length > 0 && (
        <div style={{ fontSize: 14, color: C.mute, borderLeft: `2px solid ${C.line}`, paddingLeft: 12 }}>
          <b style={{ color: C.ink }}>Đang chạy, tháng này chưa có lượt nào:</b> {idle.map((p) => p.name).join(' · ')}.
        </div>
      )}
      {waiting.length > 0 && (
        <div style={{ fontSize: 14, color: C.mute, borderLeft: `2px solid ${C.line}`, paddingLeft: 12 }}>
          <b style={{ color: C.ink }}>Chưa chạy tháng này:</b> {waiting.map((p) => `${p.name} (${p.note || STATE[p.state][0].toLowerCase()})`).join(' · ')}. Xem bảng tất cả chương trình bên dưới.
        </div>
      )}
      <span style={{ fontSize: 13, color: C.faint, maxWidth: 820 }}>{r.counted}</span>
    </div>
  );
}

/**
 * Team tab: for each program that is not running, what the client sees in B —
 * "Lumio sắp bật" with a date, or "Chờ tiệm duyệt" with what to approve.
 */
export function RetentionMarks({ r, onSaved }: { r: RetentionView; onSaved: () => void }) {
  const { token } = useAuth();
  const off = r.programs.filter((p) => p.state !== 'on');
  const [marks, setMarks] = useState<Record<string, { state: 'off' | 'scheduled' | 'waiting'; note: string }>>(
    () => Object.fromEntries(off.map((p) => [p.key, { state: p.state === 'scheduled' || p.state === 'waiting' ? p.state : 'off', note: p.note ?? '' }])),
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!off.length) return <div style={{ fontSize: 14, color: C.mute }}>Mọi chương trình hợp với ngành của tiệm đều đang chạy.</div>;
  const inp: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 3, padding: '7px 9px', fontSize: 14, fontFamily: 'inherit', color: C.ink, background: '#fff', minWidth: 0 };
  async function save() {
    setBusy(true); setMsg(null);
    try {
      const programs = Object.fromEntries(Object.entries(marks).filter(([, v]) => v.state !== 'off').map(([k, v]) => [k, v]));
      await apiFetch('/growth/plan', { method: 'PATCH', token, body: { programs } });
      setMsg('Đã lưu. Khách thấy ở phần B.'); onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <span style={{ fontSize: 14, color: C.mute }}>Chương trình chưa chạy. Ghi để khách thấy kế hoạch thay vì “chưa bật”. Bật chương trình trong Cài đặt › Marketing của tiệm.</span>
      <div style={{ borderTop: `1px solid ${C.line}` }}>
        {off.map((p) => (
          <div key={p.key} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 8, padding: '10px 0', borderBottom: `1px solid ${C.line}`, alignItems: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{p.name}</span>
            <select style={inp} value={marks[p.key]?.state ?? 'off'} onChange={(e) => setMarks((m) => ({ ...m, [p.key]: { state: e.target.value as 'off' | 'scheduled' | 'waiting', note: m[p.key]?.note ?? '' } }))}>
              <option value="off">Chưa bật</option>
              <option value="scheduled">Lumio sắp bật</option>
              <option value="waiting">Chờ tiệm duyệt</option>
            </select>
            <input style={inp} maxLength={80} placeholder={marks[p.key]?.state === 'waiting' ? 'vd: Chờ tiệm duyệt ưu đãi sinh nhật' : 'vd: Lumio bật ngày 22/12'}
              value={marks[p.key]?.note ?? ''} disabled={(marks[p.key]?.state ?? 'off') === 'off'}
              onChange={(e) => setMarks((m) => ({ ...m, [p.key]: { state: m[p.key]?.state ?? 'off', note: e.target.value } }))} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={busy} onClick={() => void save()} style={{ minHeight: 36, padding: '0 16px', borderRadius: 3, border: 0, background: C.ink, color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        {msg && <span style={{ fontSize: 13, color: C.mute }}>{msg}</span>}
      </div>
    </div>
  );
}
