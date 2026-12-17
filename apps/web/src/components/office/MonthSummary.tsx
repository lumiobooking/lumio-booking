'use client';

/**
 * rt474 — "TÓM TẮT THÁNG", the first screen of the report.
 *
 * Three answers an owner wants before anything else, side by side:
 *   · Lumio đã làm gì   — the specialist's log and the machine's work, newest first
 *   · Kết quả ra sao     — new bookings, new clients, returning, visits, vs last month
 *   · Tháng tới làm gì   — the next steps of the rollout, and what the salon owes
 * Everything else in the report is the detail behind one of these.
 */
import type { CSSProperties } from 'react';
import type { ClientWorkRow } from '../../lib/client-work';

const C = { ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff', go: '#17723f', goBg: '#e9f5ee', warn: '#975f0b', warnBg: '#fdf5e6', bad: '#b42318', blue: '#3d5bd9', blueBg: '#edf0fc' };
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14 };
const dm = (d: string | null) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const link: CSSProperties = { border: 0, background: 'none', padding: 0, color: C.blue, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' };

export type SummaryDelta = { cur: number | null; prev: number | null; pct: number | null };
export type SummaryLog = { item: string; detail: string; status: string; date: string | null; who?: string };
export type SummaryStep = { no: number; name: string; work: string; when: string; status: string };

function Head({ n, t, s }: { n: string; t: string; s: string }) {
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint }}>{n}</span>
      <b style={{ fontSize: 18 }}>{t}</b>
      <span style={{ fontSize: 13, color: C.mute }}>{s}</span>
    </div>
  );
}

function Stat({ label, d }: { label: string; d?: SummaryDelta }) {
  const cur = d?.cur ?? null; const prev = d?.prev ?? null;
  const diff = cur != null && prev != null ? cur - prev : null;
  const col = diff == null || diff === 0 ? C.faint : diff > 0 ? C.go : C.bad;
  return (
    <div style={{ display: 'grid', gap: 0, padding: '10px 12px', borderRadius: 10, background: C.soft }}>
      <span style={{ fontSize: 13, color: C.mute }}>{label}</span>
      <span style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>{cur == null ? '—' : cur.toLocaleString('en-US')}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: col }}>
        {diff == null ? 'chưa có số tháng trước' : diff === 0 ? `bằng tháng trước (${prev})` : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)} so với tháng trước`}
      </span>
    </div>
  );
}

export function MonthSummary({ phone, period, log, work, kpis, steps, owe, go }: {
  phone: boolean; period: string;
  log: SummaryLog[]; work: ClientWorkRow[];
  kpis?: Partial<Record<'booked' | 'newClients' | 'returning' | 'visits', SummaryDelta>>;
  steps: SummaryStep[]; owe: number;
  go: (id: string) => void;
}) {
  // The specialist's work first (it has names and dates), then the machine's.
  const done = [
    ...log.map((x) => ({ t: x.item, d: x.date, who: x.who ?? (x.status === 'running' ? 'Đang chạy' : 'Chuyên viên') })),
    ...work.map((w) => ({ t: `${w.label}${w.n > 1 ? ` · ${w.n} lần` : ''}`, d: w.last, who: 'Tự động' })),
  ].sort((a, b) => (b.d ?? '').localeCompare(a.d ?? ''));
  const total = done.length;
  const next = steps.filter((s) => s.status !== 'done').sort((a, b) => a.no - b.no).slice(0, 3);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 12, alignItems: 'stretch' }}>
      {/* 1 — what Lumio did */}
      <div style={{ ...box, padding: 16, display: 'grid', gap: 12, alignContent: 'start' }}>
        <Head n="Lumio đã làm" t={total ? `${total} việc trong tháng` : 'Chưa ghi việc nào'} s={period} />
        {done.length ? (
          <div style={{ display: 'grid' }}>
            {done.slice(0, 6).map((x, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '42px minmax(0,1fr)', gap: 8, padding: '7px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                <span style={{ fontSize: 13, color: C.faint, fontVariantNumeric: 'tabular-nums' }}>{dm(x.d) || '—'}</span>
                <span style={{ fontSize: 14, minWidth: 0 }}>
                  {x.t}
                  <span style={{ display: 'block', fontSize: 12, color: x.who === 'Tự động' ? C.blue : C.faint }}>{x.who}</span>
                </span>
              </div>
            ))}
          </div>
        ) : <span style={{ fontSize: 14, color: C.faint }}>Chuyên viên sẽ ghi mỗi việc làm cho tiệm ở đây.</span>}
        {done.length > 6 && <button type="button" style={link} onClick={() => go('da-lam')}>Xem đủ {done.length} việc ›</button>}
      </div>

      {/* 2 — what it brought */}
      <div style={{ ...box, padding: 16, display: 'grid', gap: 12, alignContent: 'start' }}>
        <Head n="Kết quả" t="Khách của tiệm" s="Lumio đếm từ lịch hẹn, quầy và tính tiền" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Stat label="Lịch hẹn mới" d={kpis?.booked} />
          <Stat label="Khách mới" d={kpis?.newClients} />
          <Stat label="Khách quay lại" d={kpis?.returning} />
          <Stat label="Lượt khách đến" d={kpis?.visits} />
        </div>
        <button type="button" style={link} onClick={() => go('mat-khach')}>Khách đang mất ở bước nào ›</button>
      </div>

      {/* 3 — what comes next */}
      <div style={{ ...box, padding: 16, display: 'grid', gap: 12, alignContent: 'start' }}>
        <Head n="Tháng tới" t="Lumio sẽ làm" s="Theo lộ trình triển khai của tiệm" />
        {next.length ? (
          <div style={{ display: 'grid' }}>
            {next.map((s, i) => (
              <div key={s.no} style={{ display: 'grid', gridTemplateColumns: '26px minmax(0,1fr)', gap: 8, padding: '7px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                <span style={{ width: 22, height: 22, borderRadius: 99, background: C.ink, color: '#fff', fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{s.no}</span>
                <span style={{ fontSize: 14, minWidth: 0 }}>
                  <b style={{ fontWeight: 600 }}>{s.name}</b> · {s.work}
                  <span style={{ display: 'block', fontSize: 12, color: s.status === 'client' ? C.warn : C.faint }}>{s.status === 'client' ? 'Đang chờ tiệm' : s.when}</span>
                </span>
              </div>
            ))}
          </div>
        ) : <span style={{ fontSize: 14, color: C.faint }}>Các bước triển khai đã xong. Lumio giữ nhịp theo dõi hằng tuần.</span>}
        {owe > 0 && (
          <button type="button" onClick={() => go('tiem-can')}
            style={{ ...link, color: C.warn, background: C.warnBg, borderRadius: 10, padding: '9px 12px' }}>
            Tiệm cần làm {owe} việc để Lumio làm tiếp ›
          </button>
        )}
      </div>
    </div>
  );
}
