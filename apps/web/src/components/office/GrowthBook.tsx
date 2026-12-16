'use client';

/**
 * rt430 — Sổ tăng trưởng: the salon's numbers, counted each salon day from
 * Lumio's own records (appointments, check-in, tickets, AI calls, Google
 * reviews). Month by month, the running month live; each number says what it
 * is compared with, and the input checks say what the desk must do for the
 * numbers to be right. Used inside the salon (/salon/office/growth) and in the
 * client's plan link (read-only).
 */
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';

type Delta = { cur: number | null; prev: number | null; pct: number | null };
type Day = { day: string; booked: number; visits: number; newClients: number; returning: number; unknownVisits: number; noShow: number; unclosed: number; walkIns: number; salesCents: number | null; tickets: number; calls: number; callsBooked: number; reviews: number; reviewStars: number };
type Check = { key: string; state: 'ok' | 'warn' | 'off'; title: string; detail: string; fix: string; affects: string };
export type GrowthView = {
  month: string; state: 'live' | 'closed' | 'future'; tz: string; today: string; salon: string;
  nav: { prev: string | null; next: string | null };
  days: Day[]; totals: (Day & { tipsCents: number; reviewsLow: number }) | null;
  compare: { label: string } | null;
  kpis?: Record<'newClients' | 'returning' | 'visits' | 'booked' | 'noShow' | 'sales' | 'calls' | 'reviews', Delta>;
  channels: { key: string; label: string; n: number }[];
  todayLive?: Day | null; frozenBefore?: string; checks: Check[]; countedAt?: string;
};

const C = { ink: '#1c2333', mute: '#5b6477', faint: '#8a92a3', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff', go: '#17723f', goBg: '#e9f5ee', warn: '#975f0b', warnBg: '#fdf5e6', bad: '#b42318', blue: '#3d5bd9', blueBg: '#edf0fc' };
const card: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 };
const h2: CSSProperties = { fontSize: 18, fontWeight: 700, margin: '0 0 4px', color: C.ink };
const note: CSSProperties = { fontSize: 14, color: C.mute };
const money = (c: number | null | undefined) => (c === null || c === undefined ? '—' : '$' + Math.round(c / 100).toLocaleString('en-US'));
const monthVi = (m: string) => `Tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
const dShort = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

function Change({ d, lowerIsBetter, isMoney }: { d?: Delta; lowerIsBetter?: boolean; isMoney?: boolean }) {
  if (!d || d.prev === null) return <span style={{ fontSize: 13, color: C.faint }}>chưa có số để so</span>;
  const prev = isMoney ? money(d.prev) : String(d.prev);
  if (d.cur === null) return <span style={{ fontSize: 13, color: C.faint }}>trước: {prev}</span>;
  const diff = d.cur - d.prev;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const color = diff === 0 ? C.mute : good ? C.go : C.bad;
  const txt = d.pct !== null ? `${diff >= 0 ? '+' : ''}${d.pct}%` : diff === 0 ? 'không đổi' : `${diff > 0 ? '+' : ''}${isMoney ? money(diff) : diff}`;
  return <span style={{ fontSize: 13, fontWeight: 600, color }}>{txt} <span style={{ fontWeight: 400, color: C.faint }}>· trước {prev}</span></span>;
}

export function GrowthBook({ load, bare }: { /** the client's plan link passes its own door; inside the salon this is left out */ load?: (month?: string) => Promise<unknown>; bare?: boolean }) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [v, setV] = useState<GrowthView | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDays, setShowDays] = useState(false);

  const fetchIt = useCallback(async (m?: string) => {
    setBusy(true);
    try {
      const x = load ? await load(m) : await apiFetch<GrowthView>(`/growth${m ? `?month=${m}` : ''}`, { token, quiet: true } as never);
      setV(x as GrowthView); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được sổ tăng trưởng.'); }
    finally { setBusy(false); }
  }, [load, token]);

  useEffect(() => { if (load || token) void fetchIt(month); }, [fetchIt, month, load, token]);
  // The running month refreshes itself every minute.
  useEffect(() => {
    if (v?.state !== 'live') return;
    const t = setInterval(() => void fetchIt(month), 60_000);
    return () => clearInterval(t);
  }, [v?.state, fetchIt, month]);

  const maxVisits = useMemo(() => Math.max(1, ...(v?.days ?? []).map((d) => d.visits)), [v]);
  if (err && !v) return <div style={{ ...card, padding: 18, color: C.bad }}>{err}</div>;
  if (!v) return <div style={{ ...card, padding: 18, ...note }}>Đang đếm số của tiệm…</div>;

  const t = v.totals;
  const k = v.kpis;
  const warn = v.checks.filter((c) => c.state === 'warn');
  const at = v.countedAt ? new Date(v.countedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
  const cards: { label: string; value: string; d?: Delta; low?: boolean; money?: boolean; sub?: string }[] = t && k ? [
    { label: 'Khách mới đã đến', value: String(t.newClients), d: k.newClients, sub: 'lần đầu đến tiệm' },
    { label: 'Khách cũ quay lại', value: String(t.returning), d: k.returning },
    { label: 'Lượt khách', value: String(t.visits), d: k.visits, sub: t.unknownVisits ? `${t.unknownVisits} lượt chưa biết là ai` : 'lịch hẹn đã đến + khách vào thẳng' },
    { label: 'Lịch hẹn mới', value: String(t.booked), d: k.booked, sub: 'đặt trong tháng, mọi kênh' },
    { label: 'Khách bỏ hẹn', value: String(t.noShow), d: k.noShow, low: true, sub: t.unclosed ? `${t.unclosed} lịch chưa đánh dấu` : undefined },
    { label: 'Doanh thu trên Lumio', value: money(t.salesCents), d: k.sales, money: true, sub: t.salesCents === null ? 'tiệm chưa tính tiền trên Lumio' : `${t.tickets} hoá đơn, chưa gồm tip` },
    { label: 'Cuộc gọi AI nghe', value: String(t.calls), d: k.calls, sub: `${t.callsBooked} thành lịch hẹn` },
    { label: 'Đánh giá Google mới', value: String(t.reviews), d: k.reviews, sub: t.reviews ? `trung bình ${(t.reviewStars / t.reviews).toFixed(1)} sao` : undefined },
  ] : [];

  return (
    <div style={{ display: 'grid', gap: 16, color: C.ink, fontSize: 15 }}>
      {/* month bar */}
      <div style={{ ...card, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          {!bare && <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: C.faint }}>Sổ tăng trưởng · {v.salon}</div>}
          <div style={{ fontSize: 20, fontWeight: 700 }}>{monthVi(v.month)}</div>
          <div style={{ fontSize: 13, color: v.state === 'live' ? C.go : C.mute }}>
            {v.state === 'live' ? `● Đang cập nhật · đếm lúc ${at}` : v.state === 'closed' ? 'Đã chốt sổ: số của tháng này không đổi nữa' : 'Tháng chưa bắt đầu'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" disabled={!v.nav.prev || busy} onClick={() => v.nav.prev && setMonth(v.nav.prev)} style={navBtn(!v.nav.prev)}>‹ {v.nav.prev ? monthVi(v.nav.prev).replace('Tháng ', 'T') : ''}</button>
          <button type="button" disabled={!v.nav.next || busy} onClick={() => v.nav.next && setMonth(v.nav.next)} style={navBtn(!v.nav.next)}>{v.nav.next ? monthVi(v.nav.next).replace('Tháng ', 'T') : ''} ›</button>
        </div>
      </div>

      {v.state === 'future' && <div style={{ ...card, padding: 16, background: C.blueBg, color: C.blue }}>{monthVi(v.month)} chưa bắt đầu. Số thật sẽ hiện từ ngày đầu tháng; mục tiêu và việc cần làm nằm ở tab Đánh giá & kế hoạch.</div>}

      {v.state === 'live' && v.todayLive && (
        <div style={{ ...card, padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: '6px 22px', alignItems: 'center', fontSize: 14, color: C.mute }}>
          <b style={{ color: C.go }}>Hôm nay {dShort(v.today)}</b>
          <span><b style={{ color: C.ink, fontSize: 16 }}>{v.todayLive.booked}</b> lịch hẹn mới</span>
          <span><b style={{ color: C.ink, fontSize: 16 }}>{v.todayLive.visits}</b> lượt khách</span>
          <span><b style={{ color: C.ink, fontSize: 16 }}>{v.todayLive.newClients}</b> khách mới</span>
          <span><b style={{ color: C.ink, fontSize: 16 }}>{v.todayLive.calls}</b> cuộc gọi</span>
          {v.todayLive.salesCents !== null && <span><b style={{ color: C.ink, fontSize: 16 }}>{money(v.todayLive.salesCents)}</b> doanh thu</span>}
        </div>
      )}

      {t && k && (
        <section>
          <h2 style={h2}>Kết quả {v.state === 'live' ? 'tháng này đến hôm nay' : 'cả tháng'}</h2>
          <div style={note}>{v.compare ? `So với ${v.compare.label}${v.state === 'live' ? ' (cùng số ngày của tháng trước)' : ''}.` : 'Chưa có tháng trước để so.'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 10, marginTop: 10 }}>
            {cards.map((c) => (
              <div key={c.label} style={{ ...card, padding: '14px 16px', display: 'grid', gap: 2, alignContent: 'start' }}>
                <div style={{ fontSize: 13, color: C.mute }}>{c.label}</div>
                <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{c.value}</div>
                <Change d={c.d} lowerIsBetter={c.low} isMoney={c.money} />
                {c.sub && <div style={{ fontSize: 13, color: C.faint }}>{c.sub}</div>}
              </div>
            ))}
          </div>
        </section>
      )}

      {t && v.days.length > 0 && (
        <section style={{ ...card, padding: '16px 18px' }}>
          <h2 style={h2}>Lượt khách mỗi ngày</h2>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: C.mute, margin: '4px 0 10px' }}>
            <span><i style={dot(C.go)} />Khách mới</span><span><i style={dot(C.blue)} />Khách quay lại</span><span><i style={dot('#c9ced8')} />Chưa biết là ai</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 140, borderBottom: `1px solid ${C.line}` }}>
            {v.days.map((d) => {
              const h = (n: number) => `${(n / maxVisits) * 128}px`;
              return (
                <div key={d.day} title={`${dShort(d.day)}: ${d.visits} lượt · ${d.newClients} mới · ${d.returning} quay lại · ${d.booked} lịch hẹn mới`} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column-reverse', outline: d.day === v.today ? `2px solid ${C.ink}` : undefined, borderRadius: 3 }}>
                  <div style={{ height: h(d.newClients), background: C.go }} />
                  <div style={{ height: h(d.returning), background: C.blue }} />
                  <div style={{ height: h(d.unknownVisits), background: '#c9ced8', borderRadius: '3px 3px 0 0' }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.faint, marginTop: 4 }}><span>{dShort(v.days[0].day)}</span><span>{dShort(v.days[v.days.length - 1].day)}</span></div>
          <button type="button" onClick={() => setShowDays((x) => !x)} style={{ marginTop: 10, border: 0, background: 'none', color: C.blue, padding: 0, fontSize: 14, textDecoration: 'underline', cursor: 'pointer' }}>{showDays ? 'Ẩn bảng từng ngày' : 'Xem bảng từng ngày'}</button>
          {showDays && (
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 560 }}>
                <thead><tr>{['Ngày', 'Lịch hẹn mới', 'Lượt khách', 'Mới', 'Quay lại', 'Bỏ hẹn', 'Doanh thu'].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                <tbody>{[...v.days].reverse().map((d) => (
                  <tr key={d.day}>
                    <td style={td}>{dShort(d.day)}{v.frozenBefore && d.day >= v.frozenBefore ? <span style={{ color: C.faint }}> · còn cập nhật</span> : null}</td>
                    {[d.booked, d.visits, d.newClients, d.returning, d.noShow].map((n, i) => <td key={i} style={{ ...td, textAlign: 'right' }}>{n}</td>)}
                    <td style={{ ...td, textAlign: 'right' }}>{money(d.salesCents)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {t && v.channels.length > 0 && (
        <section style={{ ...card, padding: '16px 18px' }}>
          <h2 style={h2}>Lịch hẹn mới đến từ đâu</h2>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {v.channels.map((c) => (
              <div key={c.key} style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 44px' : '220px 1fr 44px', gap: 10, alignItems: 'center', fontSize: 14 }}>
                <span>{c.label}</span>
                {!phone && <span style={{ height: 8, background: C.soft, borderRadius: 4, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${(c.n / Math.max(1, t.booked)) * 100}%`, background: c.key === 'online' ? '#c9ced8' : C.ink }} /></span>}
                <b style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{c.n}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      <section style={{ ...card, padding: '16px 18px' }}>
        <h2 style={h2}>Kiểm tra dữ liệu đầu vào</h2>
        <div style={note}>Số trong sổ chỉ đúng khi quầy ghi đúng. {warn.length ? `Có ${warn.length} việc cần sửa để số đúng từ hôm nay.` : 'Mọi phần đang ghi đúng.'} (30 ngày gần nhất)</div>
        <div style={{ display: 'grid', marginTop: 8 }}>
          {[...v.checks].sort((a, b) => ['warn', 'off', 'ok'].indexOf(a.state) - ['warn', 'off', 'ok'].indexOf(b.state)).map((c) => (
            <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr)', gap: 10, padding: '11px 0', borderTop: `1px solid ${C.line}` }}>
              <span style={{ width: 20, height: 20, borderRadius: 6, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, color: '#fff', background: c.state === 'ok' ? C.go : c.state === 'warn' ? C.warn : '#b8bec9', marginTop: 2 }}>{c.state === 'ok' ? '✓' : c.state === 'warn' ? '!' : '–'}</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{c.title} <span style={{ fontWeight: 400, fontSize: 13, color: C.faint }}>· ảnh hưởng: {c.affects}</span></div>
                <div style={{ fontSize: 14, color: c.state === 'warn' ? C.warn : C.mute }}>{c.detail}</div>
                {c.state !== 'ok' && <div style={{ fontSize: 14, color: C.ink, marginTop: 2 }}>Cách sửa: {c.fix}</div>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <p style={{ ...note, margin: 0 }}>
        Cách đếm: từ lịch hẹn, check-in tại quầy, hoá đơn, cuộc gọi tổng đài AI và đánh giá Google mà Lumio đang giữ, theo giờ của tiệm ({v.tz}).
        Khách mới là khách đến tiệm lần đầu tiên; khách đã có lịch sử từ phần mềm cũ không tính là khách mới.
        7 ngày gần nhất còn được đếm lại mỗi giờ (quầy hay đánh dấu muộn); các ngày cũ hơn giữ nguyên.
        Số Lumio chưa đo được ghi "—", không ghi 0.
      </p>
    </div>
  );
}

const navBtn = (off: boolean): CSSProperties => ({ minHeight: 38, padding: '0 12px', border: `1px solid ${C.line}`, background: C.panel, borderRadius: 8, fontSize: 14, color: off ? C.faint : C.ink, cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1 });
const dot = (c: string): CSSProperties => ({ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: c, marginRight: 6, verticalAlign: -1 });
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, background: C.soft, padding: '8px 10px', borderBottom: `1px solid ${C.line}`, whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '8px 10px', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums' };
