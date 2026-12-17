'use client';
/**
 * rt480 — "Đánh giá & Kế hoạch marketing": the parts that make it a plan and
 * not a report. Where the salon stands; what the 90 days aim for and where new
 * clients will come from (the owner says yes to it); the four stages with what
 * the salon owes; each piece of work beside what it brought; the bookings in
 * money; and at the end, each goal reached or not.
 */
import { type CSSProperties, type ReactNode, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const C = {
  ink: '#101828', mute: '#475467', faint: '#667085', line: '#eaecf0', soft: '#f5f7fa', panel: '#fff',
  go: '#067647', goBg: '#ecfdf3', warn: '#b54708', warnBg: '#fffaeb', bad: '#b42318', badBg: '#fef3f2', blue: '#2d4fa8', blueBg: '#eef2fb',
};
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 };
const eyebrow: CSSProperties = { fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint };
const dmy = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}/${d.slice(0, 4)}`;
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
const money = (c: number) => '$' + Math.round(c / 100).toLocaleString('en-US');

export type Point = { title: string; detail: string };
export type Goal = { key: string; label: string; base: number | null; target: number | null; now: number | null; set: boolean; note: string };
export type Source = { key: string; name: string; how: string; state: 'on' | 'off' | 'blocked'; brought: string; need: string | null };
export type Stage = { no: number; name: string; days: string; from: string; to: string; state: 'done' | 'now' | 'next'; aim: string; tasks: { t: string; state: 'done' | 'doing' | 'todo' | 'client' }[]; need: string[]; without?: string; measure: string };
export type Outcome = { key: string; work: string; result: string; state: 'good' | 'none' | 'unknown' };
export type StrategyView = {
  start: string; day: number; startSet: boolean; note: string; endsOn: string; wrapOn: string;
  approved: { at: string; by: string } | null;
  strengths: Point[]; problems: Point[]; priorities: Point[];
  goals: Goal[]; sources: Source[]; stages: Stage[]; outcomes: Outcome[];
  value: { bookings: number; avgTicketCents: number | null; estCents: number | null; baseBooked: number | null; baseLabel: string | null; note: string };
  wrap: { label: string; target: number | null; now: number | null; verdict: 'reached' | 'short' | 'unknown' }[] | null;
};

/* ── 1. Đánh giá hiện trạng ───────────────────────────────────── */

function PointList({ title, tone, items, empty }: { title: string; tone: 'go' | 'bad'; items: Point[]; empty: string }) {
  const col = tone === 'go' ? C.go : C.bad;
  return (
    <div style={{ ...box, padding: 18, display: 'grid', gap: 12, alignContent: 'start', borderTop: `3px solid ${col}` }}>
      <b style={{ fontSize: 16 }}>{title}</b>
      {items.length ? items.map((p, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '24px minmax(0,1fr)', gap: 10 }}>
          <span style={{ width: 22, height: 22, borderRadius: 99, background: tone === 'go' ? C.goBg : C.badBg, color: col, fontSize: 12, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{i + 1}</span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{p.title}</span>
            <span style={{ display: 'block', fontSize: 14, color: C.mute }}>{p.detail}</span>
          </span>
        </div>
      )) : <span style={{ fontSize: 14, color: C.faint }}>{empty}</span>}
    </div>
  );
}

export function Assessment({ s, phone }: { s: StrategyView; phone: boolean }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 12 }}>
      <PointList title="Điểm mạnh của tiệm" tone="go" items={s.strengths} empty="Chưa đủ số liệu để nêu điểm mạnh. Phần đo lường ở chặng 1 sẽ làm rõ." />
      <PointList title="Vấn đề cần giải quyết" tone="bad" items={s.problems} empty="Chưa thấy vấn đề lớn trong số liệu tháng này." />
    </div>
  );
}

/* ── 2. Chiến lược 90 ngày ────────────────────────────────────── */

const SRC: Record<Source['state'], [string, string, string]> = { on: ['Đang chạy', C.go, C.goBg], off: ['Chưa bật', C.faint, C.soft], blocked: ['Đang chờ tiệm', C.warn, C.warnBg] };

export function Strategy({ s, phone, onApprove }: { s: StrategyView; phone: boolean; onApprove?: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [just, setJust] = useState<string | null>(null);
  const approved = just ? { by: just, at: new Date().toISOString() } : s.approved;
  const anySuggested = s.goals.some((g) => !g.set && g.target !== null);
  const approve = async () => {
    if (!onApprove) return;
    setBusy(true); setErr('');
    try { await onApprove(name.trim()); setJust(name.trim()); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được. Anh/chị thử lại giúp.'); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ fontSize: 14, color: C.mute }}>Kế hoạch 90 ngày: từ <b style={{ color: C.ink }}>{dmy(s.start)}</b> đến <b style={{ color: C.ink }}>{dmy(s.endsOn)}</b>{s.day >= 1 && s.day <= 90 ? <> · hôm nay là ngày <b style={{ color: C.ink }}>{s.day}</b></> : null}.</div>

      {/* goals */}
      <div style={{ ...box, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px 10px', display: 'grid', gap: 2 }}>
          <b style={{ fontSize: 16 }}>Mục tiêu 90 ngày</b>
          <span style={{ fontSize: 13, color: C.mute }}>Mục tiêu phấn đấu để hai bên cùng theo dõi, không phải cam kết.{anySuggested ? ' Con số có chữ "đề xuất" do Lumio tính từ tháng trước khi bắt đầu; chuyên viên và tiệm sẽ chốt.' : ''}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : `repeat(${s.goals.length}, minmax(0,1fr))`, borderTop: `1px solid ${C.line}` }}>
          {s.goals.map((g, i) => (
            <div key={g.key} style={{ padding: '14px 18px', borderLeft: !phone && i ? `1px solid ${C.line}` : 0, borderTop: phone && i ? `1px solid ${C.line}` : 0, display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 13, color: C.mute }}>{g.label}</span>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{g.target === null ? '—' : g.target.toLocaleString('en-US')}</span>
                {g.target !== null && !g.set && <span style={{ fontSize: 12, fontWeight: 600, color: C.warn, background: C.warnBg, borderRadius: 999, padding: '2px 8px' }}>đề xuất</span>}
              </span>
              <span style={{ fontSize: 13, color: C.faint }}>
                {g.base !== null ? `Trước khi bắt đầu: ${g.base}` : g.target === null ? g.note : 'Chưa có số trước khi bắt đầu'}
                {g.now !== null ? ` · tháng này đến nay: ${g.now}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* priorities */}
      <div style={{ ...box, padding: 18, display: 'grid', gap: 12 }}>
        <b style={{ fontSize: 16 }}>3 ưu tiên</b>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 12 }}>
          {s.priorities.map((p, i) => (
            <div key={i} style={{ background: C.soft, borderRadius: 10, padding: '12px 14px', display: 'grid', gap: 4, alignContent: 'start' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.blue, letterSpacing: '.08em' }}>ƯU TIÊN {i + 1}</span>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{p.title}</span>
              <span style={{ fontSize: 13, color: C.mute }}>{p.detail}</span>
            </div>
          ))}
        </div>
        {s.note && <div style={{ fontSize: 14, color: C.ink, borderLeft: `3px solid ${C.blue}`, paddingLeft: 12 }}><span style={{ ...eyebrow, display: 'block' }}>Ghi chú của chuyên viên</span>{s.note}</div>}
      </div>

      {/* where new clients come from */}
      <div style={{ ...box, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px 10px', display: 'grid', gap: 2 }}>
          <b style={{ fontSize: 16 }}>Khách mới đến từ đâu</b>
          <span style={{ fontSize: 13, color: C.mute }}>Ba nguồn mang lại lịch hẹn. Nguồn nào chưa chạy thì ghi rõ đang chờ điều gì.</span>
        </div>
        {s.sources.map((x) => (
          <div key={x.key} style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '240px minmax(0,1fr) auto', gap: phone ? 6 : 16, padding: '14px 18px', borderTop: `1px solid ${C.line}`, alignItems: 'start' }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{x.name}</span>
              <span style={{ display: 'block', fontSize: 13, color: C.mute }}>{x.how}</span>
            </span>
            <span style={{ minWidth: 0, display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 14 }}><span style={{ color: C.faint }}>Tháng này: </span>{x.brought}</span>
              {x.need && <span style={{ fontSize: 14, color: C.warn }}><b>Cần:</b> {x.need}</span>}
            </span>
            <span style={{ justifySelf: phone ? 'start' : 'end', fontSize: 12, fontWeight: 700, color: SRC[x.state][1], background: SRC[x.state][2], borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{SRC[x.state][0]}</span>
          </div>
        ))}
      </div>

      {/* the owner's yes */}
      {approved ? (
        <div style={{ ...box, padding: '14px 18px', background: C.goBg, borderColor: '#abefc6', color: '#05603a', fontSize: 15 }}>
          <b>{approved.by || 'Chủ tiệm'}</b> đã đồng ý kế hoạch này ngày {dmy(approved.at.slice(0, 10))}. Lumio làm theo đúng kế hoạch và cập nhật tiến độ ở phần 5.
        </div>
      ) : onApprove ? (
        <div style={{ ...box, padding: 18, display: 'grid', gap: 10, borderColor: C.blue }}>
          <b style={{ fontSize: 16 }}>Anh/chị đồng ý với kế hoạch này?</b>
          <span style={{ fontSize: 14, color: C.mute }}>Khi anh/chị đồng ý, Lumio bắt đầu làm theo đúng 3 ưu tiên trên. Cần đổi điều gì, anh/chị nhắn chuyên viên trước khi bấm.</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên anh/chị" aria-label="Tên anh/chị"
              style={{ flex: '1 1 180px', minWidth: 0, border: `1px solid ${C.line}`, borderRadius: 10, padding: '10px 12px', fontSize: 15, fontFamily: 'inherit', color: C.ink, background: '#fff' }} />
            <button type="button" disabled={busy || name.trim().length < 2} onClick={() => void approve()}
              style={{ border: 0, borderRadius: 10, padding: '10px 18px', fontSize: 15, fontWeight: 700, fontFamily: 'inherit', cursor: busy || name.trim().length < 2 ? 'default' : 'pointer', background: C.blue, color: '#fff', opacity: busy || name.trim().length < 2 ? 0.5 : 1 }}>
              {busy ? 'Đang lưu…' : 'Đồng ý kế hoạch'}
            </button>
          </div>
          {err && <span style={{ fontSize: 14, color: C.bad }}>{err}</span>}
        </div>
      ) : (
        <div style={{ ...box, padding: '12px 18px', background: C.warnBg, borderColor: '#fedf89', color: C.warn, fontSize: 14 }}>Chủ tiệm chưa bấm “Đồng ý kế hoạch”. Gửi link cho chủ tiệm và nhắc ở cuộc gọi tới.</div>
      )}
    </div>
  );
}

/* ── 3. Lộ trình 90 ngày ──────────────────────────────────────── */

const TS: Record<Stage['tasks'][number]['state'], [string, string, string]> = {
  done: ['✓', C.go, 'Đã xong'], doing: ['●', C.blue, 'Đang làm'], todo: ['○', C.faint, 'Chưa làm'], client: ['!', C.warn, 'Chờ tiệm'],
};

export function Stages({ s, phone }: { s: StrategyView; phone: boolean }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* the 90 days as one bar */}
      <div style={{ display: 'grid', gridTemplateColumns: '14fr 16fr 30fr 30fr', gap: 4 }}>
        {s.stages.map((st) => (
          <div key={st.no} style={{ display: 'grid', gap: 4, minWidth: 0 }}>
            <span style={{ height: 6, borderRadius: 3, background: st.state === 'done' ? C.go : st.state === 'now' ? C.blue : C.line }} />
            <span style={{ fontSize: 12, color: st.state === 'now' ? C.blue : C.faint, fontWeight: st.state === 'now' ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{phone ? `Chặng ${st.no}` : `${st.no}. ${st.name}`}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 12 }}>
        {s.stages.map((st) => {
          const done = st.tasks.filter((t) => t.state === 'done').length;
          const waiting = st.tasks.some((t) => t.state === 'client');
          return (
            <div key={st.no} style={{ ...box, padding: 18, display: 'grid', gap: 10, alignContent: 'start', borderColor: st.state === 'now' ? C.blue : C.line }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <span style={{ ...eyebrow, color: st.state === 'now' ? C.blue : C.faint }}>Chặng {st.no} · {st.days} · {dm(st.from)}–{dm(st.to)}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: st.state === 'done' ? C.go : st.state === 'now' ? C.blue : C.faint }}>{st.state === 'done' ? 'Đã qua' : st.state === 'now' ? 'Đang ở chặng này' : 'Sắp tới'}</span>
              </div>
              <b style={{ fontSize: 18 }}>{st.name}</b>
              <span style={{ fontSize: 14, color: C.mute }}>{st.aim}</span>
              <div style={{ display: 'grid', borderTop: `1px solid ${C.line}` }}>
                {st.tasks.map((t, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '20px minmax(0,1fr) auto', gap: 8, padding: '8px 0', borderTop: i ? `1px solid ${C.line}` : 0, alignItems: 'start', fontSize: 14 }}>
                    <span style={{ color: TS[t.state][1], fontWeight: 700, textAlign: 'center' }}>{TS[t.state][0]}</span>
                    <span style={{ minWidth: 0, color: t.state === 'done' ? C.mute : C.ink }}>{t.t}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: TS[t.state][1], whiteSpace: 'nowrap' }}>{TS[t.state][2]}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13, color: C.mute }}><b style={{ color: C.ink }}>Đã xong {done}/{st.tasks.length}.</b> Đo bằng: {st.measure}.</div>
              <div style={{ fontSize: 13, background: waiting ? C.warnBg : C.soft, color: waiting ? C.warn : C.mute, borderRadius: 10, padding: '8px 10px', display: 'grid', gap: 2 }}>
                <span><b>Việc của tiệm:</b> {st.need.join(' · ')}</span>
                {st.without && <span style={{ color: C.mute }}>Tiệm chưa làm kịp: {st.without}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── 5. Việc → Kết quả, giá trị ───────────────────────────────── */

export function Outcomes({ rows, phone }: { rows: Outcome[]; phone: boolean }) {
  if (!rows.length) return <div style={{ ...box, padding: 16, fontSize: 14, color: C.faint }}>Tháng này chưa có việc nào đo được kết quả. Khi Lumio đăng bài, chăm Google Maps hay nhắn khách cũ, kết quả hiện ở đây.</div>;
  const tone = (o: Outcome) => (o.state === 'good' ? C.go : o.state === 'unknown' ? C.warn : C.faint);
  return (
    <div style={{ ...box, overflow: 'hidden' }}>
      {!phone && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 28px minmax(0,1fr)', gap: 12, padding: '10px 18px', background: C.soft, fontSize: 13, fontWeight: 600, color: C.mute }}>
          <span>Việc Lumio đã làm</span><span /><span>Mang lại</span>
        </div>
      )}
      {rows.map((o, i) => (
        <div key={o.key} style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'minmax(0,1fr) 28px minmax(0,1fr)', gap: phone ? 2 : 12, padding: '12px 18px', borderTop: i || !phone ? `1px solid ${C.line}` : 0, alignItems: 'center' }}>
          <span style={{ fontSize: 15 }}>{o.work}</span>
          <span style={{ color: C.faint, fontSize: 16, textAlign: phone ? 'left' : 'center' }}>{phone ? '↓' : '→'}</span>
          <span style={{ fontSize: 15, fontWeight: 600, color: tone(o) }}>{o.result}</span>
        </div>
      ))}
    </div>
  );
}

export function ValueCard({ v, phone }: { v: StrategyView['value']; phone: boolean }) {
  const diff = v.baseBooked !== null ? v.bookings - v.baseBooked : null;
  return (
    <div style={{ ...box, display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr 1fr', overflow: 'hidden' }}>
      {([
        ['Lịch hẹn tháng này', v.bookings.toLocaleString('en-US'), diff === null ? 'chưa có số trước khi bắt đầu để so' : `${diff >= 0 ? '+' : ''}${diff} so với ${v.baseLabel} (${v.baseBooked}), trước khi bắt đầu`, diff !== null && diff > 0 ? C.go : C.faint],
        ['Hoá đơn trung bình của tiệm', v.avgTicketCents !== null ? money(v.avgTicketCents) : '—', v.avgTicketCents !== null ? 'từ hoá đơn tính tiền trên Lumio' : 'tiệm chưa tính tiền trên Lumio', C.faint],
        ['Giá trị ước tính', v.estCents !== null ? money(v.estCents) : 'Chưa tính được', v.estCents !== null ? 'số lịch hẹn × hoá đơn trung bình' : 'cần hoá đơn trung bình của tiệm', C.faint],
      ] as [string, string, string, string][]).map(([label, big, sub, col], i) => (
        <div key={label} style={{ padding: '16px 18px', borderLeft: !phone && i ? `1px solid ${C.line}` : 0, borderTop: phone && i ? `1px solid ${C.line}` : 0, display: 'grid', gap: 2 }}>
          <span style={{ fontSize: 13, color: C.mute }}>{label}</span>
          <span style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{big}</span>
          <span style={{ fontSize: 13, color: col }}>{sub}</span>
        </div>
      ))}
      <div style={{ gridColumn: '1 / -1', padding: '10px 18px', borderTop: `1px solid ${C.line}`, fontSize: 13, color: C.faint, background: C.soft }}>{v.note}</div>
    </div>
  );
}

/* ── 6. Tổng kết 90 ngày ──────────────────────────────────────── */

export function Wrap({ s, phone }: { s: StrategyView; phone: boolean }) {
  if (!s.wrap) {
    const left = Math.max(0, 75 - s.day);
    return (
      <div style={{ ...box, padding: 18, display: 'grid', gap: 6 }}>
        <b style={{ fontSize: 16 }}>Tổng kết mở vào ngày {dmy(s.wrapOn)}{left ? ` (còn ${left} ngày)` : ''}</b>
        <span style={{ fontSize: 14, color: C.mute }}>Khi đó phần này so từng mục tiêu với kết quả thật: đạt hay chưa, vì sao, và kế hoạch 90 ngày tiếp theo. Lumio và anh/chị cùng xem trong 15 phút.</span>
      </div>
    );
  }
  const V: Record<string, [string, string, string]> = { reached: ['Đạt', C.go, C.goBg], short: ['Chưa đạt', C.bad, C.badBg], unknown: ['Chưa đo được', C.warn, C.warnBg] };
  return (
    <div style={{ ...box, overflow: 'hidden' }}>
      {s.wrap.map((r, i) => (
        <div key={r.label} style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr) auto' : 'minmax(0,2fr) 1fr 1fr auto', gap: 12, padding: '14px 18px', borderTop: i ? `1px solid ${C.line}` : 0, alignItems: 'center' }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{r.label}{phone && <span style={{ display: 'block', fontSize: 13, fontWeight: 400, color: C.mute }}>Mục tiêu {r.target ?? '—'} · thực tế {r.now ?? '—'}</span>}</span>
          {!phone && <span style={{ fontSize: 14, color: C.mute }}>Mục tiêu: <b style={{ color: C.ink }}>{r.target ?? '—'}</b></span>}
          {!phone && <span style={{ fontSize: 14, color: C.mute }}>Thực tế: <b style={{ color: C.ink }}>{r.now ?? '—'}</b></span>}
          <span style={{ fontSize: 12, fontWeight: 700, color: V[r.verdict][1], background: V[r.verdict][2], borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{V[r.verdict][0]}</span>
        </div>
      ))}
      <div style={{ padding: '10px 18px', borderTop: `1px solid ${C.line}`, fontSize: 13, color: C.faint, background: C.soft }}>Thực tế là số của tháng đang xem. Mục tiêu chưa đạt: chuyên viên ghi lý do và cách sửa trong kế hoạch 90 ngày tiếp theo.</div>
    </div>
  );
}

/* ── staff: start day, goals, note ────────────────────────────── */

export function PlanEditor({ s, onSaved }: { s: StrategyView; onSaved: () => void }) {
  const { token } = useAuth();
  const g = (k: string) => { const x = s.goals.find((y) => y.key === k); return x?.set && x.target !== null ? String(x.target) : ''; };
  const [start, setStart] = useState(s.startSet ? s.start : '');
  const [booked, setBooked] = useState(g('booked'));
  const [reviews, setReviews] = useState(g('reviews'));
  const [returning, setReturning] = useState(g('returning'));
  const [note, setNote] = useState(s.note);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const inp: CSSProperties = { border: `1px solid ${C.line}`, borderRadius: 10, padding: '9px 10px', fontSize: 14, fontFamily: 'inherit', color: C.ink, background: '#fff', minWidth: 0, width: '100%' };
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await apiFetch('/growth/plan', { method: 'PATCH', token, body: { ...(start ? { start } : {}), goals: { booked, reviews, returning }, note } } as never);
      setMsg({ ok: true, t: 'Đã lưu. Nếu đổi ngày bắt đầu hoặc mục tiêu, chủ tiệm cần bấm đồng ý lại.' }); onSaved();
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : 'Chưa lưu được.' }); }
    finally { setBusy(false); }
  };
  const F = ({ label, children }: { label: string; children: ReactNode }) => <label style={{ display: 'grid', gap: 4, fontSize: 13, color: C.mute, minWidth: 0 }}>{label}{children}</label>;
  return (
    <div style={{ ...box, padding: 18, display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        {F({ label: `Ngày bắt đầu kế hoạch${s.startSet ? '' : ` (đang tạm tính ${dmy(s.start)})`}`, children: <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={inp} /> })}
        {F({ label: 'Mục tiêu lịch hẹn mỗi tháng', children: <input inputMode="numeric" value={booked} onChange={(e) => setBooked(e.target.value)} placeholder="để trống = đề xuất" style={inp} /> })}
        {F({ label: 'Mục tiêu đánh giá Google mỗi tháng', children: <input inputMode="numeric" value={reviews} onChange={(e) => setReviews(e.target.value)} placeholder="để trống = đề xuất" style={inp} /> })}
        {F({ label: 'Mục tiêu khách cũ quay lại mỗi tháng', children: <input inputMode="numeric" value={returning} onChange={(e) => setReturning(e.target.value)} placeholder="chốt khi đo được" style={inp} /> })}
      </div>
      {F({ label: 'Ghi chú chiến lược cho chủ tiệm (dịch vụ mũi nhọn, ưu đãi, điều cần lưu ý)', children: <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={600} style={{ ...inp, resize: 'vertical' }} /> })}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={busy} onClick={() => void save()} style={{ border: 0, borderRadius: 10, padding: '10px 18px', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', background: C.ink, color: '#fff', opacity: busy ? 0.6 : 1 }}>{busy ? 'Đang lưu…' : 'Lưu kế hoạch'}</button>
        {msg && <span style={{ fontSize: 14, color: msg.ok ? C.go : C.bad }}>{msg.t}</span>}
        <span style={{ fontSize: 13, color: C.faint }}>{s.approved ? `Chủ tiệm đã đồng ý: ${s.approved.by}, ${dmy(s.approved.at.slice(0, 10))}` : 'Chủ tiệm chưa đồng ý'}</span>
      </div>
    </div>
  );
}
