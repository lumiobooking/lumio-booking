'use client';

/**
 * rt430 / rt431 / rt440 — Báo cáo tăng trưởng (was Sổ tăng trưởng): the salon's numbers, counted each salon day
 * from Lumio's own records (appointments, check-in, tickets, AI calls, Google
 * reviews). Month by month, the running month live.
 *
 * rt431 lays it out like the approved mockup: a document read top to bottom,
 * a contents list on the side, four headline numbers, then the six stages a
 * client goes through. Each number appears once, in one place. A stage
 * Lumio cannot measure yet says so plainly instead of showing a 0. No-shows the
 * midnight sweep wrote because nobody checked the client in are kept apart
 * from real no-shows: they mean "nobody knows", not "the client stayed away".
 * Used inside the salon (/salon/office/growth) and in the client's plan link.
 */
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { describeAction } from './OfficeKit';
import { VisibilityPanel } from './VisibilityPanel';

type Delta = { cur: number | null; prev: number | null; pct: number | null };
type Day = {
  day: string; booked: number; visits: number; newClients: number; returning: number; unknownVisits: number;
  due?: number; showed?: number; noShow: number; autoNoShow?: number; cancelled?: number; unclosed: number;
  walkIns: number; walkInsNamed?: number; salesCents: number | null; tickets: number; tipsCents?: number;
  calls: number; callsBooked: number; reviews: number; reviewStars: number; reviewsLow?: number;
};
type Check = { key: string; state: 'ok' | 'warn' | 'off'; title: string; detail: string; fix: string; affects: string };
type KpiKey = 'newClients' | 'returning' | 'visits' | 'booked' | 'noShow' | 'sales' | 'calls' | 'reviews';
export type GrowthView = {
  month: string; state: 'live' | 'closed' | 'future'; tz: string; today: string; salon: string;
  nav: { prev: string | null; next: string | null };
  days: Day[]; totals: Day | null;
  compare: { label: string } | null;
  kpis?: Record<KpiKey, Delta>;
  channels: { key: string; label: string; n: number }[];
  todayLive?: Day | null; frozenBefore?: string; checks: Check[]; countedAt?: string;
  /** rt440: the month's work, from the salon's audit log */
  work?: { action: string; n: number; last: string | null }[];
};

const C = {
  ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff',
  go: '#17723f', goBg: '#e9f5ee', warn: '#975f0b', warnBg: '#fdf5e6', bad: '#b42318', badBg: '#fdeceb',
  blue: '#3d5bd9', blueBg: '#edf0fc', grey: '#c9ced8',
};
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 };
const money = (c: number | null | undefined) => (c === null || c === undefined ? '—' : '$' + Math.round(c / 100).toLocaleString('en-US'));
const monthVi = (m: string) => `Tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
const dShort = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const n0 = (x: number | undefined) => x ?? 0;

type Who = 'lumio' | 'tiem' | 'none';
const WHO: Record<Who, { t: string; c: string; bg: string }> = {
  lumio: { t: 'Lumio đếm', c: C.go, bg: C.goBg },
  tiem: { t: 'Quầy ghi', c: C.blue, bg: C.blueBg },
  none: { t: 'Chưa đo', c: C.faint, bg: C.soft },
};
function Tag({ who }: { who: Who }) {
  const w = WHO[who];
  return <span style={{ fontSize: 12, fontWeight: 600, color: w.c, background: w.bg, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{w.t}</span>;
}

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

// rt440: one report, in the order an owner asks: what did I get, where do I stand,
// what is being fixed, what was done, then the detail by stage.
// rt446: `s` is the short name the contents bar shows, so every item fits on
// one line on a laptop — nothing hides off the edge.
const SECTIONS = [
  { id: 'tom-tat', no: '', t: 'Tóm tắt tháng', s: 'Tóm tắt' },
  { id: 'danh-gia', no: '', t: 'Nhận xét & kế hoạch', s: 'Kế hoạch' },
  { id: 'o-dau', no: '01', t: 'Tiệm đang ở đâu', s: 'Vị trí' },
  { id: 'uu-tien', no: '02', t: 'Việc ưu tiên', s: 'Ưu tiên' },
  { id: 'da-lam', no: '03', t: 'Lumio đã làm gì', s: 'Đã làm' },
  { id: 'tim-thay', no: '04', t: 'Khách thấy tiệm trên Google', s: 'Google' },
  { id: 'tin-tuong', no: '05', t: 'Đánh giá của khách', s: 'Đánh giá' },
  { id: 'dat-lich', no: '06', t: 'Khách đặt lịch', s: 'Đặt lịch' },
  { id: 'den-tiem', no: '07', t: 'Khách đến tiệm', s: 'Đến tiệm' },
  { id: 'quay-lai', no: '08', t: 'Khách quay lại', s: 'Quay lại' },
  { id: 'tien', no: '09', t: 'Kết quả bằng tiền', s: 'Doanh thu' },
  { id: 'du-lieu', no: '', t: 'Để số liệu chính xác', s: 'Số liệu' },
  { id: 'cam-ket', no: '', t: 'Cam kết của Lumio', s: 'Cam kết' },
];

function Section({ id, no, title, lead, status, children }: { id: string; no?: string; title: string; lead?: string; status?: 'full' | 'part' | 'none'; children: ReactNode }) {
  const st = status === 'full' ? { t: 'Đang đo', c: C.go, bg: C.goBg } : status === 'part' ? { t: 'Đo một phần', c: C.warn, bg: C.warnBg } : status === 'none' ? { t: 'Chưa đo', c: C.faint, bg: C.soft } : null;
  return (
    <section id={id} style={{ scrollMarginTop: 72, paddingTop: 28, borderTop: `1px solid ${C.line}`, display: 'grid', gap: 12 }}>
      <header style={{ display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          {no && <span style={{ fontSize: 14, fontWeight: 700, color: C.faint, fontVariantNumeric: 'tabular-nums' }}>{no}</span>}
          <h2 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: '-0.01em' }}>{title}</h2>
          {st && <span style={{ fontSize: 12, fontWeight: 600, color: st.c, background: st.bg, borderRadius: 999, padding: '2px 9px' }}>{st.t}</span>}
        </div>
        {lead && <p style={{ margin: 0, fontSize: 15, color: C.mute, maxWidth: 640 }}>{lead}</p>}
      </header>
      {children}
    </section>
  );
}

function Stat({ label, value, sub, who, change }: { label: string; value: string; sub?: string; who?: Who; change?: ReactNode }) {
  return (
    <div style={{ ...box, padding: '14px 16px', display: 'grid', gap: 3, alignContent: 'start' }}>
      <span style={{ fontSize: 13, color: C.mute }}>{label}</span>
      <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {change}
      {sub && <div style={{ fontSize: 13, color: C.faint }}>{sub}</div>}
      {who === 'tiem' && <div style={{ marginTop: 4 }}><Tag who={who} /></div>}
    </div>
  );
}

function Soon({ items }: { items: [string, string][] }) {
  return (
    <div style={{ ...box, padding: '4px 16px', background: C.soft }}>
      {items.map(([a, b], i) => (
        <div key={a} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, padding: '10px 0', borderTop: i ? `1px solid ${C.line}` : 0, alignItems: 'center' }}>
          <div><div style={{ fontSize: 15, fontWeight: 600 }}>{a}</div><div style={{ fontSize: 13, color: C.mute }}>{b}</div></div>
          <span style={{ fontSize: 12, fontWeight: 600, color: C.faint, border: `1px solid ${C.line}`, background: C.panel, borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap' }}>Sắp có</span>
        </div>
      ))}
    </div>
  );
}

export function GrowthBook({ load, bare, evalSlot, googleSlot, loadVisibility }: {
  /** the client's plan link passes its own door; inside the salon this is left out */
  load?: (month?: string) => Promise<unknown>; bare?: boolean;
  /** rt440: the specialist's written assessment & plan (client link) */
  evalSlot?: ReactNode;
  /** rt440: the Google / SEO report, shown as section 04 */
  googleSlot?: ReactNode;
  /** rt447: Maps position / area grid / AI mentions — the client link's reader (the salon page reads its own) */
  loadVisibility?: () => Promise<unknown>;
}) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [v, setV] = useState<GrowthView | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDays, setShowDays] = useState(false);
  const [showOk, setShowOk] = useState(false);

  const fetchIt = useCallback(async (m?: string) => {
    setBusy(true);
    try {
      const x = load ? await load(m) : await apiFetch<GrowthView>(`/growth${m ? `?month=${m}` : ''}`, { token, quiet: true } as never);
      setV(x as GrowthView); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được báo cáo tăng trưởng.'); }
    finally { setBusy(false); }
  }, [load, token]);

  useEffect(() => { if (load || token) void fetchIt(month); }, [fetchIt, month, load, token]);
  // The running month refreshes itself every minute.
  useEffect(() => {
    if (v?.state !== 'live') return;
    const t = setInterval(() => void fetchIt(month), 60_000);
    return () => clearInterval(t);
  }, [v?.state, fetchIt, month]);

  const maxVisits = useMemo(() => Math.max(1, ...(v?.days ?? []).map((d) => d.visits + n0(d.autoNoShow) + d.unclosed)), [v]);
  // rt446: the contents bar marks the part being read.
  const [active, setActive] = useState('tom-tat');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const els = SECTIONS.map((x) => document.getElementById(x.id)).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (vis[0]) setActive(vis[0].target.id);
    }, { rootMargin: '-90px 0px -65% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [v]);
  if (err && !v) return <div style={{ ...box, padding: 18, color: C.bad }}>{err}</div>;
  if (!v) return <div style={{ ...box, padding: 18, fontSize: 14, color: C.mute }}>Đang đếm số của tiệm…</div>;

  const t = v.totals;
  const k = v.kpis;
  const warn = v.checks.filter((c) => c.state === 'warn');
  const at = v.countedAt ? new Date(v.countedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
  const go = (id: string) => { setActive(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const period = v.state === 'live' ? 'Tháng này, đến hôm nay' : 'Cả tháng';

  // What nobody knows: bookings whose time passed with no one saying whether the client came.
  const unknownShow = t ? n0(t.autoNoShow) + t.unclosed : 0;
  const avgStars = t && t.reviews ? (t.reviewStars / t.reviews).toFixed(1) : null;
  const retShare = t && t.newClients + t.returning ? Math.round((t.returning / (t.newClients + t.returning)) * 100) : null;
  const avgTicket = t && t.salesCents !== null && t.tickets ? t.salesCents / t.tickets : null;

  type St = { name: string; fact: string; state: 'good' | 'fix' | 'none' };
  const checksOk = v.checks.filter((c) => c.state === 'ok').length;
  const showRate = t && t.showed !== undefined && (n0(t.showed) + t.noShow) > 0 ? Math.round((n0(t.showed) / (n0(t.showed) + t.noShow)) * 100) : null;
  const stages: St[] = t ? [
    { name: 'Khách tìm thấy tiệm', fact: googleSlot ? 'Thứ hạng Google ở mục 04' : 'Chưa nối số liệu Google', state: 'none' },
    { name: 'Khách tin tưởng', fact: t.reviews ? `${t.reviews} đánh giá mới · trung bình ${avgStars}★${n0(t.reviewsLow) ? ` · ${n0(t.reviewsLow)} đánh giá thấp` : ''}` : 'Chưa có đánh giá Google mới trong tháng', state: t.reviews ? (n0(t.reviewsLow) ? 'fix' : 'good') : 'fix' },
    { name: 'Khách đặt lịch', fact: `${t.booked} lịch hẹn mới${k?.booked.pct !== null && k?.booked.pct !== undefined ? ` · ${k.booked.pct >= 0 ? '+' : ''}${k.booked.pct}% so với cùng kỳ` : ''}`, state: k?.booked.pct === null || k?.booked.pct === undefined ? 'none' : k.booked.pct >= 0 ? 'good' : 'fix' },
    { name: 'Khách đến tiệm', fact: unknownShow ? `${unknownShow} lịch hẹn chưa biết khách có đến không` : showRate !== null ? `${showRate}% lịch hẹn khách đã đến` : `${t.visits} lượt khách`, state: unknownShow ? 'fix' : showRate !== null && showRate < 85 ? 'fix' : 'good' },
    { name: 'Khách quay lại', fact: retShare === null ? 'Chưa đủ khách biết là ai để tính' : `${retShare}% lượt khách là khách cũ quay lại`, state: retShare === null ? 'none' : retShare >= 40 ? 'good' : 'fix' },
    { name: 'Đo lường được', fact: `${checksOk}/${v.checks.length} mục ghi số liệu đang đúng`, state: warn.length ? 'fix' : 'good' },
  ] : [];
  const priorities = warn.slice(0, 3).map((c) => ({ title: c.title, why: c.detail, fix: c.fix }));
  // A stage whose trouble an input check already names is not listed twice.
  const covered = new Set<string>(['Đo lường được', ...(warn.some((c) => c.key === 'closing') ? ['Khách đến tiệm'] : [])]);
  if (priorities.length < 3) for (const x of stages) if (x.state === 'fix' && priorities.length < 3 && !covered.has(x.name) && !priorities.some((p) => p.title === x.name)) {
    const fix = x.name === 'Khách tin tưởng' ? 'Xin đánh giá sau mỗi lượt làm (tin nhắn tự động), trả lời mọi đánh giá trong ngày.'
      : x.name === 'Khách quay lại' ? 'Bật nhắc làm lại sau 3 tuần và tin cho khách lâu chưa quay lại.'
      : x.name === 'Khách đặt lịch' ? 'Kiểm tra link đặt lịch đã gắn ở Google, Facebook, Instagram; quảng cáo cho giờ còn trống.'
      : x.name === 'Khách đến tiệm' ? 'Nhắc giờ hẹn trước 24 giờ và 2 giờ; đặt cọc cho dịch vụ dài.'
      : 'Chuyên viên kiểm tra và báo lại trong tuần.';
    priorities.push({ title: x.name, why: x.fact, fix });
  }

  // rt443: the contents run across the top (one row, scrolls sideways on a phone) —
  // a side column left an empty strip down the left of the page.
  const items = SECTIONS.filter((x) => x.id !== 'danh-gia' || evalSlot);
  const cur = items.find((x) => x.id === active) ?? items[0];
  const toc = phone ? (
    // Phone: one sticky line naming the part being read; tap to jump anywhere.
    <label style={{ position: 'sticky', top: 0, zIndex: 5, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', background: 'var(--c0b1120, #f5f6f8)' }}>
      <span style={{ fontSize: 13, color: C.faint, flex: 'none' }}>Mục</span>
      <select value={cur.id} onChange={(e) => go(e.target.value)}
        style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: C.ink, padding: '9px 12px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.panel }}>
        {items.map((x) => <option key={x.id} value={x.id}>{x.no ? `${x.no} · ` : ''}{x.t}</option>)}
      </select>
    </label>
  ) : (
    <nav aria-label="Mục lục" style={{ position: 'sticky', top: 0, zIndex: 5, padding: '8px 0', background: 'var(--c0b1120, #f5f6f8)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, padding: 4, borderRadius: 12, border: `1px solid ${C.line}`, background: C.panel }}>
        {items.map((x) => {
          const on = x.id === cur.id;
          return (
            <button key={x.id} type="button" title={x.t} aria-current={on ? 'true' : undefined} onClick={() => go(x.id)}
              style={{ flex: '1 1 auto', border: 0, borderRadius: 8, padding: '7px 6px', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                background: on ? C.ink : 'transparent', color: on ? '#fff' : C.mute }}>
              {x.no && <span style={{ opacity: on ? 0.7 : 1, color: on ? '#fff' : C.faint, marginRight: 4, fontVariantNumeric: 'tabular-nums' }}>{x.no}</span>}{x.s}
            </button>
          );
        })}
      </div>
    </nav>
  );

  return (
    <div style={{ color: C.ink, fontSize: 15, lineHeight: 1.55 }}>
      <div style={{ display: 'grid', gap: 22, minWidth: 0 }}>
        {/* Title and month */}
        <header style={{ display: 'flex', gap: 14, alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'grid', gap: 2 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint }}>Báo cáo tăng trưởng{bare ? '' : ` · ${v.salon}`}</div>
            <h1 style={{ fontSize: phone ? 26 : 32, lineHeight: 1.2, margin: 0, letterSpacing: '-0.01em' }}>{monthVi(v.month)}</h1>
            <div style={{ fontSize: 13, color: v.state === 'live' ? C.go : C.mute }}>
              {v.state === 'live' ? `● Đang cập nhật trực tiếp · đếm lúc ${at}` : v.state === 'closed' ? 'Đã chốt: số của tháng này không đổi nữa' : 'Tháng chưa bắt đầu'}
              {v.compare && v.state !== 'future' && <span style={{ color: C.faint }}> · so với {v.compare.label}</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" disabled={!v.nav.prev || busy} onClick={() => v.nav.prev && setMonth(v.nav.prev)} style={navBtn(!v.nav.prev)}>‹ {v.nav.prev ? monthVi(v.nav.prev).replace('Tháng ', 'T') : ''}</button>
            <button type="button" disabled={!v.nav.next || busy} onClick={() => v.nav.next && setMonth(v.nav.next)} style={navBtn(!v.nav.next)}>{v.nav.next ? monthVi(v.nav.next).replace('Tháng ', 'T') : ''} ›</button>
          </div>
        </header>
        {toc}

        {v.state === 'future' && <div style={{ ...box, padding: 16, background: C.blueBg, color: C.blue }}>{monthVi(v.month)} chưa bắt đầu. Số thật sẽ hiện từ ngày đầu tháng; mục tiêu và việc cần làm nằm ở phần Nhận xét & kế hoạch.</div>}

        {v.state === 'live' && v.todayLive && (
          <div style={{ ...box, padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: '6px 22px', alignItems: 'baseline', fontSize: 14, color: C.mute }}>
            <b style={{ color: C.go }}>Hôm nay {dShort(v.today)}</b>
            <span><b style={todayN}>{v.todayLive.booked}</b> lịch hẹn mới</span>
            <span><b style={todayN}>{v.todayLive.visits}</b> lượt khách</span>
            <span><b style={todayN}>{v.todayLive.newClients}</b> khách mới</span>
            <span><b style={todayN}>{v.todayLive.calls}</b> cuộc gọi AI</span>
            {v.todayLive.salesCents !== null && <span><b style={todayN}>{money(v.todayLive.salesCents)}</b> doanh thu</span>}
          </div>
        )}

        {t && k && (
          <>
            <Section id="tom-tat" title="Tóm tắt tháng" lead={period}>
              <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
                <Stat label="Khách mới đã đến" value={String(t.newClients)} who="lumio" change={<Change d={k.newClients} />} />
                <Stat label="Khách cũ quay lại" value={String(t.returning)} who="lumio" change={<Change d={k.returning} />} />
                <Stat label="Lịch hẹn mới" value={String(t.booked)} who="lumio" change={<Change d={k.booked} />} />
                <Stat label="Doanh thu trên Lumio" value={money(t.salesCents)} change={t.salesCents === null ? undefined : <Change d={k.sales} isMoney />} sub={t.salesCents === null ? 'tiệm chưa tính tiền trên Lumio' : undefined} />
              </div>
            </Section>

            {evalSlot && (
              <Section id="danh-gia" title="Nhận xét & kế hoạch" lead="Chuyên viên phụ trách đánh giá tiệm và kế hoạch đã thống nhất.">
                <div style={{ minWidth: 0 }}>{evalSlot}</div>
              </Section>
            )}

            <Section id="o-dau" no="01" title="Tiệm đang ở đâu" lead="Sáu chặng khách đi qua, từ lúc thấy tiệm đến lúc quay lại. Mỗi chặng một con số thật.">
              <div style={{ ...box, padding: '2px 16px' }}>
                {stages.map((x, i) => (
                  <div key={x.name} style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr) auto' : '200px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                    <div><b style={{ fontSize: 15 }}>{x.name}</b>{phone && <div style={{ fontSize: 13, color: C.mute }}>{x.fact}</div>}</div>
                    {!phone && <div style={{ fontSize: 14, color: C.mute }}>{x.fact}</div>}
                    <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap', color: x.state === 'good' ? C.go : x.state === 'fix' ? C.warn : C.faint, background: x.state === 'good' ? C.goBg : x.state === 'fix' ? C.warnBg : C.soft }}>
                      {x.state === 'good' ? 'Tốt' : x.state === 'fix' ? 'Cần cải thiện' : 'Chưa đo'}
                    </span>
                  </div>
                ))}
              </div>
            </Section>

            <Section id="uu-tien" no="02" title="Việc ưu tiên" lead="Những chỗ tiệm đang mất khách hoặc đang đếm thiếu, và cách sửa.">
              {priorities.length === 0 ? <div style={{ ...box, padding: 16, fontSize: 15, color: C.mute }}>Không có chỗ nào cần sửa gấp trong 30 ngày qua.</div> : priorities.map((p, i) => (
                <div key={p.title} style={{ ...box, padding: '14px 16px', display: 'grid', gridTemplateColumns: '32px minmax(0,1fr)', gap: 12 }}>
                  <span style={{ width: 30, height: 30, borderRadius: 9, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14 }}>{i + 1}</span>
                  <div style={{ display: 'grid', gap: 3 }}>
                    <b style={{ fontSize: 15 }}>{p.title}</b>
                    <div style={{ fontSize: 14, color: C.mute }}>{p.why}</div>
                    <div style={{ fontSize: 14 }}><b>Cách sửa:</b> {p.fix}</div>
                  </div>
                </div>
              ))}
            </Section>

            <Section id="da-lam" no="03" title="Lumio đã làm gì" lead={`${period}. Từng loại việc đội Lumio và các trợ lý AI đã làm cho tiệm, ghi từ nhật ký của tiệm.`}>
              {(v.work ?? []).length === 0 ? <div style={{ ...box, padding: 16, fontSize: 15, color: C.mute }}>Chưa có việc nào được ghi trong tháng này.</div> : (
                <div style={{ ...box, padding: '2px 16px' }}>
                  {(v.work ?? []).map((w, i) => (
                    <div key={w.action} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, alignItems: 'baseline', padding: '11px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                      <span style={{ fontSize: 15 }}>{describeAction(w.action, true)}</span>
                      <span style={{ fontSize: 13, color: C.mute, whiteSpace: 'nowrap' }}><b style={{ color: C.ink, fontSize: 15 }}>{w.n}</b> lần{w.last ? ` · gần nhất ${dShort(w.last.slice(0, 10))}` : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            <Section id="tim-thay" no="04" title="Khách thấy tiệm trên Google" status="part" lead="Vị trí trên Google Maps khi khách tìm, theo từng khu vực quanh tiệm, AI có giới thiệu tiệm không, và việc tối ưu Google đã làm.">
              {(!load || loadVisibility) && <VisibilityPanel load={loadVisibility} />}
              {googleSlot ? <div style={{ minWidth: 0 }}>{googleSlot}</div> : <Soon items={[
                ['Lượt xem hồ sơ Google Maps', 'Google Business Profile: tìm kiếm và Maps, theo ngày'],
                ['Cuộc gọi, chỉ đường, bấm website từ Google', 'Google Business Profile'],
              ]} />}
            </Section>

            <Section id="tin-tuong" no="05" title="Đánh giá của khách" status="part" lead="Đánh giá Google mới trong tháng.">
              <div style={grid3(phone)}>
                <Stat label="Đánh giá Google mới" value={String(t.reviews)} who="lumio" change={<Change d={k.reviews} />} />
                <Stat label="Điểm trung bình" value={avgStars ? `${avgStars}★` : '—'} who={avgStars ? 'lumio' : 'none'} sub={avgStars ? 'của đánh giá mới trong tháng' : 'chưa có đánh giá mới'} />
                <Stat label="Đánh giá 1–3 sao" value={String(n0(t.reviewsLow))} who="lumio" sub={n0(t.reviewsLow) ? 'cần trả lời và gọi lại khách' : 'không có'} />
              </div>
              <Soon items={[['So với 3 tiệm gần nhất', 'Số đánh giá, điểm sao, ảnh thật trên hồ sơ']]} />
            </Section>

            <Section id="dat-lich" no="06" title="Khách đặt lịch" status="full" lead="Lịch hẹn mới đến từ kênh nào, và tổng đài AI giữ được bao nhiêu cuộc gọi.">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Stat label="Cuộc gọi AI nghe" value={String(t.calls)} who="lumio" change={<Change d={k.calls} />} />
                <Stat label="Cuộc gọi thành lịch hẹn" value={String(t.callsBooked)} who="lumio" sub={t.calls ? `${Math.round((t.callsBooked / t.calls) * 100)}% cuộc gọi` : 'tiệm chưa bật tổng đài AI hoặc chưa có cuộc gọi'} />
              </div>
              {v.channels.length > 0 && (
                <div style={{ ...box, padding: '14px 18px' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Lịch hẹn mới đến từ đâu</div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {v.channels.map((c) => (
                      <div key={c.key} style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr) 44px' : '200px minmax(0,1fr) 44px', gap: 12, alignItems: 'center', fontSize: 14 }}>
                        <span style={{ color: c.key === 'online' ? C.faint : C.ink }}>{c.label}{c.key === 'online' ? ' (chưa rõ nguồn)' : ''}</span>
                        {!phone && <span style={{ height: 8, background: C.soft, borderRadius: 4, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${(c.n / Math.max(1, t.booked)) * 100}%`, background: c.key === 'online' ? C.grey : C.ink }} /></span>}
                        <b style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{c.n}</b>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Section>

            <Section id="den-tiem" no="07" title="Khách đến tiệm" status={unknownShow ? 'part' : 'full'} lead="Lịch hẹn đã thành khách đến tiệm hay chưa.">
              <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
                <Stat label="Lượt khách" value={String(t.visits)} who="lumio" change={<Change d={k.visits} />} sub="lịch hẹn đã đến + khách vào thẳng" />
                <Stat label="Khách vào thẳng" value={String(t.walkIns)} who="tiem" sub={t.walkIns ? `${n0(t.walkInsNamed)} có tên hoặc số điện thoại` : 'check-in tại quầy'} />
                <Stat label="Khách bỏ hẹn" value={String(t.noShow)} who="tiem" change={<Change d={k.noShow} lowerIsBetter />} sub="quầy xác nhận không đến" />
                <Stat label="Chưa biết có đến không" value={String(unknownShow)} who={unknownShow ? 'none' : 'lumio'} sub={unknownShow ? `${n0(t.autoNoShow)} máy tự ghi lúc nửa đêm, ${t.unclosed} chưa ai đánh dấu` : 'mọi lịch hẹn đã được đánh dấu'} />
              </div>

              {v.days.length > 0 && (
                <div style={{ ...box, padding: '14px 18px' }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>Lượt khách mỗi ngày</div>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: C.mute, margin: '4px 0 10px' }}>
                    <span><i style={dot(C.go)} />Khách mới</span><span><i style={dot(C.blue)} />Quay lại</span><span><i style={dot(C.grey)} />Chưa biết là ai</span><span><i style={dot('#f0d9a8')} />Chưa biết có đến không</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 140, borderBottom: `1px solid ${C.line}` }}>
                    {v.days.map((d) => {
                      const h = (x: number) => `${(x / maxVisits) * 128}px`;
                      const unk = n0(d.autoNoShow) + d.unclosed;
                      return (
                        <div key={d.day} title={`${dShort(d.day)}: ${d.visits} lượt · ${d.newClients} mới · ${d.returning} quay lại${unk ? ` · ${unk} chưa biết có đến không` : ''}`} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column-reverse', outline: d.day === v.today ? `2px solid ${C.ink}` : undefined, borderRadius: 3 }}>
                          <div style={{ height: h(d.newClients), background: C.go }} />
                          <div style={{ height: h(d.returning), background: C.blue }} />
                          <div style={{ height: h(d.unknownVisits), background: C.grey }} />
                          <div style={{ height: h(unk), background: '#f0d9a8', borderRadius: '3px 3px 0 0' }} />
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.faint, marginTop: 4 }}><span>{dShort(v.days[0].day)}</span><span>{dShort(v.days[v.days.length - 1].day)}</span></div>
                  <button type="button" onClick={() => setShowDays((x) => !x)} style={{ ...linkBtn, marginTop: 6 }}>{showDays ? 'Ẩn bảng từng ngày' : 'Xem bảng từng ngày'}</button>
                  {showDays && (
                    <div style={{ overflowX: 'auto', marginTop: 8 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 600 }}>
                        <thead><tr>{['Ngày', 'Lịch mới', 'Lượt khách', 'Mới', 'Quay lại', 'Bỏ hẹn', 'Chưa biết', 'Doanh thu'].map((x, i) => <th key={x} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{x}</th>)}</tr></thead>
                        <tbody>{[...v.days].reverse().map((d) => (
                          <tr key={d.day}>
                            <td style={td}>{dShort(d.day)}{v.frozenBefore && d.day >= v.frozenBefore ? <span style={{ color: C.faint }}> · còn cập nhật</span> : null}</td>
                            {[d.booked, d.visits, d.newClients, d.returning, d.noShow, n0(d.autoNoShow) + d.unclosed].map((x, i) => <td key={i} style={{ ...td, textAlign: 'right' }}>{x}</td>)}
                            <td style={{ ...td, textAlign: 'right' }}>{money(d.salesCents)}</td>
                          </tr>))}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </Section>

            <Section id="quay-lai" no="08" title="Khách quay lại" status="part" lead="Khách đã từng đến, kể cả lịch sử từ phần mềm cũ, không bị tính là khách mới.">
              <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 10 }}>
                <Stat label="Tỉ lệ khách quay lại" value={retShare === null ? '—' : `${retShare}%`} who={retShare === null ? 'none' : 'lumio'} sub="trong số lượt khách biết là ai" />
              </div>
              <Soon items={[['Tin nhắn chăm sóc khách và kết quả', 'Mỗi mốc nhắc: đã gửi bao nhiêu, bao nhiêu khách đặt lại']]} />
            </Section>

            <Section id="tien" no="09" title="Kết quả bằng tiền" status={t.salesCents === null ? 'none' : 'full'} lead="Hoá đơn đã thanh toán trên Lumio. Tổng doanh thu nằm ở phần Tóm tắt.">
              {t.salesCents === null ? <p style={{ margin: 0, fontSize: 14, color: C.faint }}>Chưa có số: tiệm chưa tính tiền trên Lumio (xem mục Để số liệu chính xác).</p> : (
              <div style={{ ...box, overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: phone ? 0 : 520 }}>
                  <thead><tr><th style={{ ...th, textAlign: 'left' }}>Chỉ số</th><th style={{ ...th, textAlign: 'right' }}>{v.state === 'live' ? 'Đến hôm nay' : 'Cả tháng'}</th>{!phone && <th style={{ ...th, textAlign: 'left' }}>So với {v.compare?.label ?? 'tháng trước'}</th>}<th style={{ ...th, textAlign: 'right' }}>Ai đếm</th></tr></thead>
                  <tbody>
                    {([
                      ['Số hoá đơn', t.salesCents === null ? '—' : String(t.tickets), undefined, false, t.salesCents === null ? 'none' : 'lumio'],
                      ['Trung bình mỗi hoá đơn', money(avgTicket), undefined, false, avgTicket === null ? 'none' : 'lumio'],
                      ['Tip', t.salesCents === null ? '—' : money(n0(t.tipsCents)), undefined, false, t.salesCents === null ? 'none' : 'lumio'],
                    ] as [string, string, Delta | undefined, boolean, Who][]).map(([label, val, d, isMoney, who]) => (
                      <tr key={label}>
                        <td style={td}>{label}</td>
                        <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{val}</td>
                        {!phone && <td style={td}>{d ? <Change d={d} isMoney={isMoney} /> : <span style={{ fontSize: 13, color: C.faint }}>—</span>}</td>}
                        <td style={{ ...td, textAlign: 'right' }}><Tag who={who} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </Section>

            <Section id="du-lieu" title="Để số liệu chính xác" lead={warn.length ? `${warn.length} việc quầy cần làm để số trong báo cáo đúng (30 ngày gần nhất).` : 'Quầy đang ghi đúng (30 ngày gần nhất).'}>
              <div style={{ ...box, padding: '0 16px' }}>
                {[...v.checks].sort((a, b) => ['warn', 'off', 'ok'].indexOf(a.state) - ['warn', 'off', 'ok'].indexOf(b.state))
                  .filter((c) => showOk || c.state !== 'ok').map((c, i) => (
                    <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr)', gap: 10, padding: '12px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                      <span style={{ width: 20, height: 20, borderRadius: 6, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, color: '#fff', background: c.state === 'ok' ? C.go : c.state === 'warn' ? C.warn : '#b8bec9', marginTop: 2 }}>{c.state === 'ok' ? '✓' : c.state === 'warn' ? '!' : '–'}</span>
                      <div style={{ display: 'grid', gap: 2 }}>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>{c.title}</div>
                        <div style={{ fontSize: 14, color: c.state === 'warn' ? C.warn : C.mute }}>{c.detail}</div>
                        {c.state !== 'ok' && <div style={{ fontSize: 14 }}><b>Cách sửa:</b> {c.fix}</div>}
                      </div>
                    </div>
                  ))}
                {v.checks.some((c) => c.state === 'ok') && (
                  <button type="button" onClick={() => setShowOk((x) => !x)} style={linkBtn}>{showOk ? 'Ẩn các mục đã đúng' : `Xem ${v.checks.filter((c) => c.state === 'ok').length} mục đã đúng`}</button>
                )}
              </div>
            </Section>

            <Section id="cam-ket" title="Cam kết của Lumio">
              <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 10 }}>
                {[['Đo bằng khách thật', 'Lịch hẹn, khách đến tiệm, tiền — không đo bằng lượt thích hay số bài đăng.'],
                  ['Mỗi việc có lý do', 'Làm vì chặng nào đang yếu, và báo lại kết quả của việc đó.'],
                  ['Một người phụ trách', 'Một chuyên viên theo tiệm từ đầu đến cuối, trả lời trong ngày.'],
                  ['Số liệu mở', 'Anh/chị xem được mọi lúc, đúng như đội Lumio đang xem.']].map(([a2, b2]) => (
                  <div key={a2} style={{ ...box, padding: '14px 16px' }}><b style={{ fontSize: 15 }}>{a2}</b><div style={{ fontSize: 14, color: C.mute }}>{b2}</div></div>
                ))}
              </div>
            </Section>
          </>
        )}

        <p style={{ fontSize: 13, color: C.faint, margin: 0, paddingTop: 16, borderTop: `1px solid ${C.line}` }}>Số không ghi nhãn là Lumio tự đếm. Đếm theo giờ của tiệm ({v.tz}); 7 ngày gần nhất còn được đếm lại mỗi giờ.</p>
      </div>
    </div>
  );
}

const todayN: CSSProperties = { color: C.ink, fontSize: 16, fontVariantNumeric: 'tabular-nums' };
const grid3 = (phone: boolean): CSSProperties => ({ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 10 });
const navBtn = (off: boolean): CSSProperties => ({ minHeight: 38, padding: '0 12px', border: `1px solid ${C.line}`, background: C.panel, borderRadius: 8, fontSize: 14, color: off ? C.faint : C.ink, cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1 });
const linkBtn: CSSProperties = { border: 0, background: 'none', color: C.blue, padding: '10px 0', fontSize: 14, textDecoration: 'underline', cursor: 'pointer', textAlign: 'left' };
const dot = (c: string): CSSProperties => ({ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: c, marginRight: 6, verticalAlign: -1 });
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, background: C.soft, padding: '8px 12px', borderBottom: `1px solid ${C.line}`, whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 12px', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums' };
