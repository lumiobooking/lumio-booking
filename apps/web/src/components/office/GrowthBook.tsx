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
import { TeamTasks } from './TeamTasks';
import { MonthSummary } from './MonthSummary';
import { clientWork } from '../../lib/client-work';
import { AdPlan, Leaks, Situations, TradeChannels, type AdPlanView, type LeakView, type SituationRow, type TradeView } from './Playbook';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { describeAction } from './OfficeKit';
import { ClientEval } from './ClientEval';
import { AiMentions, RivalsRating, SeeOnGoogle, useVisibility, VisBar, VisGrid } from './VisibilityPanel';
import { ChannelAssessment, KeywordsAndPosts, Roadmap, SalonToDo, SearchResults, SpecialistNote, useReportSources, WorkLog } from './ReportParts';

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
  /** rt460: the six owner questions, answered */
  questions?: OwnerQ[];
  adSpend?: { meta?: number; google?: number; by?: string; at?: string } | null;
  /** rt459: the agency's 8 rollout steps */
  rollout?: RolloutStep[];
  contentMix?: { trade: string; pillars: { label: string; detail: string; pct: number; color: string }[]; swaps: { generic: string; better: string }[]; note: string };
  /** rt457: the systems Lumio runs for the salon and what each brought this month */
  systems?: { key: string; name: string; value: string; state: 'on' | 'off' | 'partial'; result: string; who: 'lumio' | 'none' }[];
  /** rt470: the agency playbook read against the salon's numbers */
  leaks?: LeakView; situations?: SituationRow[]; tradeChannels?: TradeView; adPlan?: AdPlanView;
  /** rt475: tasks the team ticked done this month (client-visible ones) */
  teamDone?: { title: string; detail: string; owner: string; at: string }[];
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
// rt450: the order of the agency's audit (what a new customer sees) then the
// Looker report (what Lumio did, the plan). `p` = the part it belongs to.
const SECTIONS = [
  { id: 'tom-tat', no: '', t: 'Tóm tắt tháng', s: 'Tóm tắt' },
  { id: 'cau-hoi', no: '', t: '6 câu anh/chị hỏi', s: 'Kết quả' },
  { id: 'mat-khach', no: '', t: 'Khách đang mất ở bước nào', s: 'Mất khách' },
  { id: 'giu-khach', no: '', t: 'Không để mất khách đã có nhu cầu', s: 'Giữ khách' },
  { id: 'kenh-nganh', no: '', t: 'Kênh ưu tiên cho ngành của tiệm', s: 'Ngành' },
  { id: 'quy-trinh', no: '', t: 'Quy trình triển khai', s: 'Quy trình' },
  { id: 'noi-dung', no: '', t: 'Cơ cấu nội dung marketing', s: 'Nội dung' },
  { id: 'quang-cao', no: '', t: 'Ngân sách & mẫu quảng cáo', s: 'Quảng cáo' },
  { id: 'thay-gi', no: '', t: 'Khách mới nhìn thấy gì trên Google', s: 'Google' },
  { id: 'khu-vuc', no: '', t: 'Thứ hạng theo từng khu vực', s: 'Khu vực' },
  { id: 'danh-gia', no: '', t: 'Đánh giá so với tiệm xung quanh', s: 'Đánh giá' },
  { id: 'ai', no: '', t: 'AI có giới thiệu tiệm không', s: 'AI' },
  { id: 'kenh', no: '', t: 'Đánh giá từng kênh', s: 'Kênh' },
  { id: 'khach', no: '', t: 'Khách đặt lịch, đến tiệm, quay lại', s: 'Khách' },
  { id: 'search', no: '', t: 'Hiệu quả Google Search', s: 'Search' },
  { id: 'da-lam', no: '', t: 'Lumio đã làm gì', s: 'Đã làm' },
  { id: 'tu-khoa', no: '', t: 'Từ khoá & bài viết', s: 'Từ khoá' },
  { id: 'lo-trinh', no: '', t: 'Lộ trình 6 tháng', s: 'Lộ trình' },
  { id: 'tiem-can', no: '', t: 'Tiệm cần chuẩn bị', s: 'Tiệm chuẩn bị' },
  { id: 'du-lieu', no: '', t: 'Để số liệu chính xác', s: 'Số liệu' },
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

export function GrowthBook({ load, bare, loadVisibility, loadReport, loadEval }: {
  /** the client's plan link passes its own door; inside the salon this is left out */
  load?: (month?: string) => Promise<unknown>; bare?: boolean;
  /** rt447: Maps position / area grid / AI mentions — the client link's reader (the salon page reads its own) */
  loadVisibility?: () => Promise<unknown>;
  /** rt450: the SEO report (log, keywords, Search Console) and the published assessment — the link's readers */
  loadReport?: () => Promise<unknown>;
  loadEval?: () => Promise<unknown>;
}) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [v, setV] = useState<GrowthView | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDays, setShowDays] = useState(false);
  const [showOk, setShowOk] = useState(false);
  const [showSys, setShowSys] = useState(false);
  const isLink = !!load;
  const vis = useVisibility(loadVisibility, !isLink || !!loadVisibility);
  const [evTick, setEvTick] = useState(0);
  const { report, ev } = useReportSources(loadReport, loadEval, isLink, evTick);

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
  const [active, setActive] = useState('cau-hoi');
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

  // rt451: no visit recorded but bookings whose outcome nobody marked — the desk does not
  // check clients in on Lumio. "0 khách" would be false; say it is not counted yet.
  const blind = t ? t.visits === 0 && unknownShow > 0 : false;
  const blindNote = `chưa đếm được: ${unknownShow} lịch hẹn quầy chưa bấm "Đã đến"`;
  // rt474: the machine's work in plain words — never an audit code, no housekeeping.
  const work = clientWork(v.work ?? [], (a) => describeAction(a, true));
  const monthLog = [
    ...(v.teamDone ?? []).map((x) => ({ item: x.title, detail: x.detail, status: 'done', date: x.at, who: x.owner || 'Chuyên viên' })),
    ...(report?.log ?? []).filter((x) => x.month === v.month && (x.status === 'done' || x.status === 'running')),
  ];
  const oweN = (v.rollout ?? []).filter((x) => x.status === 'client').length
    + (report?.log ?? []).filter((x) => x.month === v.month && x.status === 'client').length;

  // rt443: the contents run across the top (one row, scrolls sideways on a phone) —
  // a side column left an empty strip down the left of the page.
  // rt475: on the client's link, a section with nothing measured yet is not shown; it is listed once instead.
  const visReady = !!vis.v || !!vis.err;
  const unmeasured = isLink ? [
    ...(!visReady || vis.v?.latest?.grid ? [] : [{ id: 'khu-vuc', t: 'Thứ hạng theo từng khu vực', why: 'cần tiệm nối Google Business Profile' }]),
    ...(!visReady || vis.v?.latest?.ai ? [] : [{ id: 'ai', t: 'AI có giới thiệu tiệm không', why: 'Lumio sẽ hỏi các trợ lý AI trong tuần' }]),
    ...(ev && ev.channels.length + ev.problems.length > 0 ? [] : [{ id: 'kenh', t: 'Đánh giá từng kênh', why: 'chuyên viên đang viết' }]),
  ] : [];
  const hidden = new Set(unmeasured.map((u) => u.id));
  const items = SECTIONS.filter((x) => !hidden.has(x.id));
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

        {v.state === 'future' && <div style={{ ...box, padding: 16, background: C.blueBg, color: C.blue }}>{monthVi(v.month)} chưa bắt đầu. Số thật sẽ hiện từ ngày đầu tháng; việc sẽ làm nằm ở mục Lộ trình 6 tháng.</div>}

        {t && k && (
          <>
            <div style={{ ...partHead, marginTop: 0, borderTop: 0, paddingTop: 0 }}><span style={partNo}>Phần 1</span>Tóm tắt tháng</div>
            {!isLink && v.state !== 'future' && <TeamTasks today={v.today} phone={phone} onDone={() => void fetchIt(month)} />}
            <Section id="tom-tat" title="Lumio đã làm gì, kết quả ra sao, tháng tới làm gì" lead={`Báo cáo đo khách và tiền của tiệm, không đếm số bài đăng. ${period}.`}>
              <MonthSummary phone={phone} period={period} log={monthLog} work={work} kpis={k}
                steps={(v.rollout ?? []).map((x) => ({ no: x.no, name: x.name, work: x.work, when: x.when, status: x.status }))}
                owe={oweN} go={go} />
              <SpecialistNote ev={ev} />
            </Section>

            <div style={partHead}><span style={partNo}>Phần 2</span>Kết quả và chỗ khách đang mất</div>
            <Section id="cau-hoi" title="6 câu anh/chị hỏi" lead="Mỗi câu trả lời bằng số thật, so với cùng kỳ tháng trước, và ghi rõ số lấy từ đâu.">
              <Questions qs={v.questions ?? []} phone={phone} canEdit={!isLink} month={v.month} spend={v.adSpend ?? null} go={go} onSaved={() => void fetchIt(month)} />
            </Section>

            {v.leaks && (
              <Section id="mat-khach" title="Khách đang mất ở bước nào" lead="Đường đi của khách từ lúc thấy tiệm đến lúc quay lại. Bước nào rơi nhiều là chỗ cần sửa trước khi tăng ngân sách.">
                <Leaks v={v.leaks} phone={phone} />
              </Section>
            )}

            <div style={partHead}><span style={partNo}>Phần 3</span>Lumio đang vận hành gì cho tiệm</div>

            {(v.situations ?? []).length > 0 && (
              <Section id="giu-khach" title="Không để mất khách đã có nhu cầu" lead={`Lumio không bán số bài đăng. Lumio vận hành ${(v.systems ?? []).length || 17} hệ thống để khách đã muốn đến không bị mất vì không liên lạc được, quên lịch hay hết chỗ. Mỗi tình huống có kết quả thật trong tháng.`}>
                <Situations rows={v.situations ?? []} phone={phone} />
                {(v.systems ?? []).length > 0 && (
                  <>
                    <button type="button" onClick={() => setShowSys((x) => !x)} style={linkBtn}>{showSys ? 'Ẩn danh sách hệ thống' : `Xem đủ ${(v.systems ?? []).length} hệ thống Lumio đang chạy cho tiệm`}</button>
                    {showSys && <Systems rows={v.systems ?? []} phone={phone} />}
                  </>
                )}
              </Section>
            )}

            {v.tradeChannels && (
              <Section id="kenh-nganh" title="Kênh ưu tiên cho ngành của tiệm" lead={`Mỗi ngành cần một công thức riêng. Đây là mức quan trọng của từng kênh với ${v.tradeChannels.group}, và tiệm đã có kênh đó chưa.`}>
                <TradeChannels v={v.tradeChannels} phone={phone} />
              </Section>
            )}

            {(v.rollout ?? []).length > 0 && (
              <Section id="quy-trinh" title="Quy trình triển khai" lead="8 bước Lumio làm cho mỗi tiệm, theo thứ tự. Mỗi bước gắn với tháng trong lộ trình, với số liệu hệ thống thấy, và ghi chú của chuyên viên. Không dùng một danh sách từ khoá chung cho tất cả các tiệm.">
                <Rollout steps={v.rollout ?? []} phone={phone} canEdit={!isLink} go={go} onSaved={() => void fetchIt(month)} />
              </Section>
            )}

            {v.contentMix && (
              <Section id="noi-dung" title="Cơ cấu nội dung marketing" lead={`Nội dung làm ra để khách đặt lịch, không làm cho đủ số bài. Đây là tỷ trọng cho ${v.contentMix.trade}, viết theo đúng ngành.`}>
                <ContentMix mix={v.contentMix} phone={phone} />
              </Section>
            )}

            {v.adPlan && (
              <Section id="quang-cao" title="Ngân sách & mẫu quảng cáo" lead="Tiền quảng cáo tháng này ra bao nhiêu lịch hẹn, tiệm đang ở mức ngân sách nào, và mẫu quảng cáo nên chạy.">
                <AdPlan v={v.adPlan} phone={phone} />
              </Section>
            )}

            <div style={partHead}><span style={partNo}>Phần 4</span>Tiệm đang ở đâu trong mắt khách mới</div>
            <VisBar vis={vis} />
            {isLink && unmeasured.length > 0 && (
              <div style={{ ...box, padding: '10px 14px', fontSize: 14, color: C.mute }}>
                <b style={{ color: C.ink }}>Chưa đo được:</b> {unmeasured.map((u) => `${u.t} (${u.why})`).join(' · ')}.
              </div>
            )}

            <Section id="thay-gi" title="Khách mới nhìn thấy gì trên Google" lead="Khách gõ tìm trên điện thoại ngay tại tiệm: 3 tiệm hiện ra đầu tiên, và tiệm mình đứng thứ mấy.">
              <SeeOnGoogle vis={vis} />
            </Section>

            {!hidden.has('khu-vuc') && <Section id="khu-vuc" title="Thứ hạng theo từng khu vực" lead="Cùng một từ khoá, tìm ở 25 điểm quanh tiệm. Khách ở xa hơn vài con đường có thể thấy kết quả khác.">
              <VisGrid vis={vis} />
            </Section>}

            <Section id="danh-gia" title="Đánh giá so với tiệm xung quanh" lead="Khách so sao và số đánh giá trước khi chọn. Đây là các tiệm khách thấy cùng lúc với tiệm mình.">
              <RivalsRating vis={vis} ours={report?.profile ? { rating: report.profile.rating, count: report.profile.ratingCount } : null} />
              <div style={grid3(phone)}>
                <Stat label="Đánh giá Google mới trong tháng" value={String(t.reviews)} who="lumio" change={<Change d={k.reviews} />} />
                <Stat label="Điểm trung bình đánh giá mới" value={avgStars ? `${avgStars}★` : '—'} who={avgStars ? 'lumio' : 'none'} sub={avgStars ? undefined : 'chưa có đánh giá mới'} />
                <Stat label="Đánh giá 1–3 sao" value={String(n0(t.reviewsLow))} who="lumio" sub={n0(t.reviewsLow) ? 'cần trả lời và gọi lại khách' : 'không có'} />
              </div>
            </Section>

            {!hidden.has('ai') && <Section id="ai" title="AI có giới thiệu tiệm không" lead="Hỏi ChatGPT, Gemini và Claude như một khách đang tìm tiệm trong thành phố.">
              <AiMentions vis={vis} />
            </Section>}

            {!hidden.has('kenh') && <Section id="kenh" title="Đánh giá từng kênh" lead="Chuyên viên xem từng kênh của tiệm: kênh nào ổn, kênh nào cần đẩy, và những vấn đề tìm thấy.">
              <ChannelAssessment ev={ev} editor={isLink ? undefined : <ClientEval onChange={() => setEvTick((x) => x + 1)} />} />
            </Section>}

            <div style={partHead}><span style={partNo}>Phần 5</span>Khách thật của tiệm</div>

            <Section id="khach" title="Khách đặt lịch, đến tiệm, quay lại" status={unknownShow ? 'part' : 'full'} lead="Số khách thật trong phần mềm Lumio của tiệm.">
              <h3 style={subHead}>Đặt lịch</h3>
              {t.calls > 0 && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Stat label="Cuộc gọi AI nghe" value={String(t.calls)} who="lumio" change={<Change d={k.calls} />} />
                <Stat label="Cuộc gọi thành lịch hẹn" value={String(t.callsBooked)} who="lumio" sub={t.calls ? `${Math.round((t.callsBooked / t.calls) * 100)}% cuộc gọi` : 'tiệm chưa bật tổng đài AI hoặc chưa có cuộc gọi'} />
              </div>}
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
              <h3 style={subHead}>Khách đến tiệm</h3>
              {!blind && <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
                <Stat label="Lượt khách" value={String(t.visits)} who="lumio" change={<Change d={k.visits} />} sub="lịch hẹn đã đến + khách vào thẳng" />
                <Stat label="Khách vào thẳng" value={String(t.walkIns)} who="tiem" sub={t.walkIns ? `${n0(t.walkInsNamed)} có tên hoặc số điện thoại` : 'check-in tại quầy'} />
                <Stat label="Khách bỏ hẹn" value={String(t.noShow)} who="tiem" change={<Change d={k.noShow} lowerIsBetter />} sub="quầy xác nhận không đến" />
                <Stat label="Chưa biết có đến không" value={String(unknownShow)} who={unknownShow ? 'none' : 'lumio'} sub={unknownShow ? `${n0(t.autoNoShow)} máy tự ghi lúc nửa đêm, ${t.unclosed} chưa ai đánh dấu` : 'mọi lịch hẹn đã được đánh dấu'} />
              </div>}

              {blind && <div style={{ ...box, padding: '14px 16px', background: C.warnBg, color: C.warn, fontSize: 15 }}>Tiệm chưa đánh dấu khách đến trên Lumio, nên chưa đếm được lượt khách, khách mới và khách quay lại. Cách sửa ở mục “Để số liệu chính xác”.</div>}
              {!blind && v.days.length > 0 && (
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
              {!blind && <h3 style={subHead}>Khách quay lại</h3>}
              {!blind && <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: 10 }}>
                <Stat label="Tỉ lệ khách quay lại" value={retShare === null ? '—' : `${retShare}%`} who={retShare === null ? 'none' : 'lumio'} sub="trong số lượt khách biết là ai" />
              </div>}
              {t.salesCents !== null && <h3 style={subHead}>Hoá đơn</h3>}
              {t.salesCents !== null && (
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

            <div style={partHead}><span style={partNo}>Phần 6</span>Việc đã làm và lộ trình sắp tới</div>

            <Section id="search" title="Hiệu quả Google Search" lead="Website của tiệm trên Google tìm kiếm: bao nhiêu người thấy, bao nhiêu người bấm vào.">
              <SearchResults r={report} />
            </Section>

            <Section id="da-lam" title="Lumio đã làm gì" lead={`${period}. Việc chuyên viên ghi trong nhật ký, và việc các trợ lý AI tự làm cho tiệm.`}>
              <WorkLog r={report} month={v.month} work={work} />
            </Section>

            <Section id="tu-khoa" title="Từ khoá & bài viết" lead="Từ khoá khách hay tìm, và bài viết trên website để Google và AI hiểu tiệm.">
              <KeywordsAndPosts r={report} />
            </Section>

            <Section id="lo-trinh" title="Lộ trình 6 tháng" lead="Mỗi tháng một nhóm việc, theo thứ tự: sửa nền tảng trước, rồi đưa tiệm lên Google, rồi giữ khách quay lại. 8 bước triển khai nằm ở mục Quy trình triển khai, mỗi bước ghi tháng của nó.">
              <Roadmap r={report} ev={ev} month={v.month} />
            </Section>

            <Section id="tiem-can" title="Tiệm cần chuẩn bị" lead="Những thứ Lumio cần từ tiệm để việc không bị chậm.">
              <SalonToDo r={report} ev={ev} />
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

const partHead: CSSProperties = { marginTop: 18, paddingTop: 18, borderTop: `2px solid ${C.ink}`, fontSize: 20, fontWeight: 700, display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' };
const partNo: CSSProperties = { fontSize: 13, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint };
const subHead: CSSProperties = { margin: '8px 0 0', fontSize: 16, fontWeight: 700 };
const todayN: CSSProperties = { color: C.ink, fontSize: 16, fontVariantNumeric: 'tabular-nums' };
const grid3 = (phone: boolean): CSSProperties => ({ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 10 });
const navBtn = (off: boolean): CSSProperties => ({ minHeight: 38, padding: '0 12px', border: `1px solid ${C.line}`, background: C.panel, borderRadius: 8, fontSize: 14, color: off ? C.faint : C.ink, cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1 });
const linkBtn: CSSProperties = { border: 0, background: 'none', color: C.blue, padding: '10px 0', fontSize: 14, textDecoration: 'underline', cursor: 'pointer', textAlign: 'left' };
const dot = (c: string): CSSProperties => ({ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: c, marginRight: 6, verticalAlign: -1 });
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, background: C.soft, padding: '8px 12px', borderBottom: `1px solid ${C.line}`, whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 12px', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums' };

/** rt457: one row per system — what it is for, on or off, what it brought. */
function Systems({ rows, phone }: { rows: NonNullable<GrowthView['systems']>; phone: boolean }) {
  const on = rows.filter((r) => r.state === 'on').length;
  const chip = (st: 'on' | 'off' | 'partial') => {
    const [t, c, bg] = st === 'on' ? ['Đang chạy', C.go, C.goBg] : st === 'partial' ? ['Một phần', C.warn, C.warnBg] : ['Chưa bật', C.faint, C.soft];
    return <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{t}</span>;
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ fontSize: 15 }}><b style={{ fontSize: 20 }}>{on}/{rows.length}</b> hệ thống đang chạy cho tiệm. Hệ thống “Chưa bật” là phần tiệm còn được thêm khách khi bật.</div>
      {phone ? (
        <div style={{ display: 'grid', gap: 8 }}>
          {rows.map((r) => (
            <div key={r.key} style={{ ...box, padding: '12px 14px', display: 'grid', gap: 4, opacity: r.state === 'off' ? 0.85 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><b style={{ fontSize: 15 }}>{r.name}</b>{chip(r.state)}</div>
              <div style={{ fontSize: 13, color: C.mute }}>{r.value}</div>
              <div style={{ fontSize: 14, color: r.state === 'off' ? C.faint : C.ink }}>{r.result}</div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>Hệ thống</th><th style={{ ...th, textAlign: 'left' }}>Giá trị đối với chủ tiệm</th><th style={{ ...th, textAlign: 'left' }}>Tình trạng</th><th style={{ ...th, textAlign: 'left' }}>Kết quả tháng này</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.key}>
                <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{r.name}</td>
                <td style={{ ...td, color: C.mute }}>{r.value}</td>
                <td style={td}>{chip(r.state)}</td>
                <td style={{ ...td, color: r.state === 'off' ? C.faint : C.ink }}>{r.result}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type RolloutStep = { key: string; no: number; name: string; work: string; when: string; see: string | null; status: 'done' | 'doing' | 'todo' | 'client'; auto: boolean; evidence: string; note: string; markedAt: string | null; markedBy: string | null };
const STEP_ST: Record<RolloutStep['status'], [string, string, string]> = { done: ['Hoàn thành', C.go, C.goBg], doing: ['Đang làm', C.blue, C.blueBg], todo: ['Chưa làm', C.faint, C.soft], client: ['Chờ tiệm', C.warn, C.warnBg] };
const SEE_NAME: Record<string, string> = { 'khu-vuc': 'Thứ hạng theo khu vực', 'thay-gi': 'Khách thấy gì trên Google', 'danh-gia': 'Đánh giá', khach: 'Khách đặt lịch, đến tiệm', 'he-thong': 'Hệ thống' };

/** rt459: the 8 steps — what each means, its month, what the system sees, the specialist's mark. */
function Rollout({ steps, phone, canEdit, go, onSaved }: { steps: RolloutStep[]; phone: boolean; canEdit: boolean; go: (id: string) => void; onSaved: () => void }) {
  const { token } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const [st, setSt] = useState<RolloutStep['status']>('doing');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const done = steps.filter((x) => x.status === 'done').length;
  const edit = (x: RolloutStep) => { setOpen(x.key); setSt(x.status); setNote(x.note); setErr(''); };
  const save = async (key: string) => {
    setBusy(true); setErr('');
    try { await apiFetch(`/growth/rollout/${key}`, { method: 'PATCH', token, body: { status: st, note } } as never); setOpen(null); onSaved(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 20 }}>{done}/{steps.length}</b><span style={{ fontSize: 15 }}>bước đã hoàn thành</span>
        <span style={{ flex: '1 1 160px', height: 8, background: C.soft, borderRadius: 4, overflow: 'hidden', maxWidth: 320 }}><i style={{ display: 'block', height: '100%', width: `${(done / Math.max(1, steps.length)) * 100}%`, background: C.go }} /></span>
      </div>
      <div style={{ ...box, padding: '0 16px' }}>
        {steps.map((x, i) => {
          const [t, c, bg] = STEP_ST[x.status];
          return (
            <div key={x.key} style={{ display: 'grid', gridTemplateColumns: phone ? '30px minmax(0,1fr)' : '30px 190px minmax(0,1fr) 130px', gap: phone ? 10 : 14, padding: '14px 0', borderTop: i ? `1px solid ${C.line}` : 0, alignItems: 'start' }}>
              <span style={{ width: 28, height: 28, borderRadius: 999, background: x.status === 'done' ? C.go : C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13 }}>{x.status === 'done' ? '✓' : x.no}</span>
              <div style={{ display: 'grid', gap: 2 }}>
                <b style={{ fontSize: 15 }}>{x.name}</b>
                <span style={{ fontSize: 13, color: C.faint }}>Lộ trình: {x.when}</span>
                {phone && <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 999, padding: '2px 9px', justifySelf: 'start', marginTop: 4 }}>{t}</span>}
              </div>
              <div style={{ display: 'grid', gap: 4, gridColumn: phone ? '2' : undefined }}>
                <div style={{ fontSize: 15 }}>{x.work}</div>
                {x.evidence && <div style={{ fontSize: 14, color: C.mute }}><span style={{ color: C.faint }}>Hệ thống thấy:</span> {x.evidence}</div>}
                {x.note && <div style={{ fontSize: 14 }}><span style={{ color: C.faint }}>Chuyên viên:</span> {x.note}{x.markedBy ? <span style={{ color: C.faint }}> · {x.markedBy}{x.markedAt ? `, ${dShort(x.markedAt.slice(0, 10))}` : ''}</span> : null}</div>}
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  {x.see && <button type="button" onClick={() => go(x.see!)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Xem: {SEE_NAME[x.see] ?? 'mục liên quan'}</button>}
                  {canEdit && open !== x.key && <button type="button" onClick={() => edit(x)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Cập nhật bước này</button>}
                </div>
                {canEdit && open === x.key && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 6, padding: 12, borderRadius: 10, background: C.soft }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(Object.keys(STEP_ST) as RolloutStep['status'][]).map((k) => (
                        <button key={k} type="button" onClick={() => setSt(k)} style={{ border: `1px solid ${st === k ? C.ink : C.line}`, background: st === k ? C.ink : C.panel, color: st === k ? '#fff' : C.ink, borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{STEP_ST[k][0]}</button>
                      ))}
                    </div>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="Ghi chú cho khách đọc, ví dụ: Đã sửa danh mục chính thành Nail salon, thêm 18 dịch vụ và giờ lễ."
                      style={{ width: '100%', boxSizing: 'border-box', border: `1px solid ${C.line}`, borderRadius: 8, padding: '8px 10px', fontSize: 14, fontFamily: 'inherit', resize: 'vertical' }} />
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <button type="button" disabled={busy} onClick={() => void save(x.key)} style={{ border: 0, background: C.ink, color: '#fff', borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
                      <button type="button" onClick={() => setOpen(null)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Huỷ</button>
                      {err && <span style={{ fontSize: 13, color: C.bad }}>{err}</span>}
                    </div>
                  </div>
                )}
              </div>
              {!phone && <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 999, padding: '4px 10px', justifySelf: 'end', whiteSpace: 'nowrap' }}>{t}{x.auto ? ' · tự động' : ''}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type OwnerQ = { key: string; q: string; answer: 'yes' | 'no' | 'same' | 'unknown' | 'none'; big: string; sub: string; source: string; fix?: string; see?: string };
const ANS: Record<OwnerQ['answer'], [string, string, string]> = { yes: ['Có', C.go, C.goBg], no: ['Chưa', C.bad, '#fdeceb'], same: ['Như tháng trước', C.mute, C.soft], unknown: ['Chưa đo được', C.warn, C.warnBg], none: ['Không áp dụng', C.faint, C.soft] };

/** rt460: the six questions an owner asks, each answered with one number and its source. */
function Questions({ qs, phone, canEdit, month, spend, go, onSaved }: { qs: OwnerQ[]; phone: boolean; canEdit: boolean; month: string; spend: { meta?: number; google?: number } | null; go: (id: string) => void; onSaved: () => void }) {
  const { token } = useAuth();
  const [open, setOpen] = useState(false);
  const [meta, setMeta] = useState(spend?.meta ? String(spend.meta / 100) : '');
  const [goog, setGoog] = useState(spend?.google ? String(spend.google / 100) : '');
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    try {
      await apiFetch('/growth/ad-spend', { method: 'PATCH', token, body: { month, meta: Math.round((Number(meta) || 0) * 100), google: Math.round((Number(goog) || 0) * 100) } } as never);
      setOpen(false); onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
  };
  if (!qs.length) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 10 }}>
      {qs.map((q) => {
        const [t, c, bg] = ANS[q.answer];
        return (
          <div key={q.key} style={{ ...box, padding: '14px 16px', display: 'grid', gap: 6, alignContent: 'start' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <b style={{ fontSize: 15 }}>{q.q}</b>
              <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{t}</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, color: q.answer === 'unknown' ? C.warn : C.ink }}>{q.big}</div>
            {q.sub && <div style={{ fontSize: 14, color: C.mute }}>{q.sub}</div>}
            {q.fix && <div style={{ fontSize: 14 }}><b>Cách đo được:</b> {q.fix}</div>}
            <div style={{ fontSize: 12, color: C.faint }}>Nguồn: {q.source}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {q.see && <button type="button" onClick={() => go(q.see!)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Xem chi tiết</button>}
              {canEdit && q.key === 'ads' && <button type="button" onClick={() => setOpen((x) => !x)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>{open ? 'Đóng' : 'Nhập tiền quảng cáo tháng này'}</button>}
            </div>
            {canEdit && q.key === 'ads' && open && (
              <div style={{ display: 'grid', gap: 8, padding: 10, borderRadius: 10, background: C.soft }}>
                <label style={{ display: 'grid', gap: 3, fontSize: 13 }}>Facebook / Instagram ($)<input inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: '7px 10px', fontSize: 14 }} /></label>
                <label style={{ display: 'grid', gap: 3, fontSize: 13 }}>Google Ads ($)<input inputMode="decimal" value={goog} onChange={(e) => setGoog(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: '7px 10px', fontSize: 14 }} /></label>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <button type="button" onClick={() => void save()} style={{ border: 0, background: C.ink, color: '#fff', borderRadius: 999, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Lưu</button>
                  {err && <span style={{ fontSize: 13, color: C.bad }}>{err}</span>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** rt461: what the posts are made of, in the trade's own words. */
function ContentMix({ mix, phone }: { mix: NonNullable<GrowthView['contentMix']>; phone: boolean }) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ ...box, padding: 16, display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden' }}>
          {mix.pillars.map((p) => <div key={p.label} title={`${p.label} ${p.pct}%`} style={{ width: `${p.pct}%`, background: p.color }} />)}
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {mix.pillars.map((p) => (
            <div key={p.label} style={{ display: 'grid', gridTemplateColumns: '48px minmax(0,1fr)', gap: 10, alignItems: 'start' }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: p.color, fontVariantNumeric: 'tabular-nums' }}>{p.pct}%</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>{p.label}</div>
                <div style={{ fontSize: 13, color: C.mute, lineHeight: 1.5 }}>{p.detail}</div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12, color: C.faint }}>{mix.note}</div>
      </div>
      <div style={{ ...box, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', fontSize: 15, fontWeight: 600, borderBottom: `1px solid ${C.line}` }}>Bài thông thường và bài Lumio viết</div>
        {!phone && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', padding: '8px 16px', fontSize: 12, color: C.faint, background: C.soft }}>
            <div>Bài đăng thông thường</div><div>Bài hướng khách đặt lịch</div>
          </div>
        )}
        {mix.swaps.map((x) => (
          <div key={x.generic} style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : '1fr 1fr', gap: phone ? 4 : 12, padding: '10px 16px', borderTop: `1px solid ${C.line}`, fontSize: 14 }}>
            <div style={{ color: C.faint, textDecoration: 'line-through' }}>{x.generic}</div>
            <div style={{ color: C.go, fontWeight: 600 }}>{phone ? '→ ' : ''}{x.better}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
