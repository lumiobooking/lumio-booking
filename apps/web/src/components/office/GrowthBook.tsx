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
import { gMoney, setGrowthMarket } from '../../lib/growth-money';
import { ClientAsks } from './TodayBoard';
import { TradeWords } from './TradeWords';
import { BusinessBriefCard, type Brief } from './BusinessBrief';
import { PostScorecard } from './PostScorecard';
import { TeamTasks } from './TeamTasks';
import { ContentWork } from './ContentWork';
import { ContentFocus, type FocusView } from './ContentFocus';
import { PhotoDropCard } from './PhotoDropCard';
import { Assessment, NeedData, Outcomes, PlanEditor, Scorecard, Stages, Strategy, Summary, ValueCard, Wrap, type StrategyView } from './StrategyParts';
import { BigBars, ContentPlan, Fold, Overview, WorkDone, type ContentPlanView, type TrendMonth, type WorkGroup } from './ClientReport';
import { AdPlan, Leaks, Situations, TradeChannels, type AdPlanView, type LeakView, type SituationRow, type TradeView } from './Playbook';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { D, docBox, Mark, serif } from './doc-style';
import { RetentionMarks, RetentionPlan, RetentionReport, type RetentionView } from './RetentionParts';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { ClientEval } from './ClientEval';
import { AiMentions, RivalsRating, SeeOnGoogle, useVisibility, VisBar, VisGrid } from './VisibilityPanel';
import { ChannelAssessment, KeywordsAndPosts, SearchResults, SpecialistNote, useReportSources } from './ReportParts';
import { Drawer, EDIT, EDIT_BG, EditWrap, HeadlineEditor, NewTag, NO_OVERRIDES, recent, WHEN_CHOICES, type Overrides } from './ReportEdit';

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
  /** rt535: the trade's words for a garden or a shop — [pattern, flags, replacement] */
  tradeWords?: [string, string, string][]; tradeKeep?: string[];
  /** rt536: the team's business brief (never on the client's link) */
  brief?: Brief;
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
  /** rt476: the month's work counted from what the system did; six months of numbers; one line on top */
  done?: WorkGroup[]; doneTotal?: number; trend?: TrendMonth[]; headline?: string;
  /** rt477: the month's content plan, week by week */
  plan?: ContentPlanView;
  /** rt480: the assessment and the 90-day plan */
  strategy?: StrategyView;
  /** rt489: the programs that bring clients back and raise the ticket */
  retention?: RetentionView;
  /** rt498: team only */
  focus?: FocusView | null;
  /** rt527: the team's hand edits; headlineAuto = the machine's line when the team rewrote it (client link) */
  overrides?: Overrides; headlineAuto?: string;
  /** rt528: booking on Lumio, or measured by contacts */
  mode?: { mode: 'booking' | 'walkin'; choice: 'auto' | 'booking' | 'walkin'; reason: string };
};

const C = D;
const box: CSSProperties = docBox;
const money = (c: number | null | undefined) => gMoney(c);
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
  return <Mark t={w.t} c={w.c} />;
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
// rt476: five parts, read top to bottom. Everything behind them is folded in "Chi tiết".
type PartKey = 's' | 'a' | 'b' | 'c' | 'x';
const PARTS: { key: PartKey; tag: string; t: string; d: string }[] = [
  { key: 's', tag: '', t: 'Tóm tắt', d: 'Đọc trong 30 giây' },
  { key: 'a', tag: 'A', t: 'Đánh giá', d: 'Tiệm đang ở đâu' },
  { key: 'b', tag: 'B', t: 'Chiến lược & kế hoạch', d: 'Mục tiêu, lộ trình, lịch tháng' },
  { key: 'c', tag: 'C', t: 'Báo cáo', d: 'Việc đã làm, kết quả' },
  { key: 'x', tag: '', t: 'Phụ lục', d: 'Số liệu chi tiết' },
];
/** Which tab a section lives in. */
const PART_OF: Record<string, PartKey> = { 'viec-tiem': 's', 'tren-google': 'a', 'roi-o-dau': 'a', kenh: 'a', 'viec-ket-qua': 'c', 'cau-hoi-phu-luc': 'c', 'hien-trang': 'a', 'chien-luoc': 'b', 'giu-khach': 'b', 'lo-trinh-90': 'b', 'giu-khach-kq': 'c', 'ke-hoach': 'b', 'tien-do': 'c', 'tong-ket': 'c', 'chi-tiet': 'x', 'cam-ket': 'x' };
const SECTIONS = [
  { id: 'hien-trang', no: '1', t: 'Đánh giá hiện trạng', s: 'Đánh giá' },
  { id: 'chien-luoc', no: '2', t: 'Chiến lược 90 ngày', s: 'Chiến lược' },
  { id: 'lo-trinh-90', no: '3', t: 'Lộ trình triển khai', s: 'Lộ trình' },
  { id: 'ke-hoach', no: '4', t: 'Kế hoạch tháng này', s: 'Kế hoạch tháng' },
  { id: 'tien-do', no: '5', t: 'Tiến độ và kết quả', s: 'Kết quả' },
  { id: 'tong-ket', no: '6', t: 'Tổng kết 90 ngày', s: 'Tổng kết' },
  { id: 'chi-tiet', no: '7', t: 'Số liệu chi tiết', s: 'Chi tiết' },
];
/** Old links inside the document (a question's "Xem chi tiết", a rollout step's "Xem") → where that now lives. */
const MOVED: Record<string, string> = {
  // rt527: one place per subject — the old duplicates point to the one that stays.
  'cau-hoi': 'cau-hoi-phu-luc', 'ket-qua': 'tien-do', 'da-lam': 'viec-ket-qua', 'da-lam-chi-tiet': 'viec-ket-qua', 'tong-quan': 'tien-do', 'mat-khach': 'hien-trang', 'tom-tat': 'hien-trang',
  'tiem-can': 'viec-tiem', 'f-tiem-can': 'viec-tiem', 'thang-toi': 'lo-trinh-90',
  'thay-gi': 'tren-google', 'khu-vuc': 'tren-google', 'danh-gia': 'f-google', ai: 'tren-google',
  'giu-khach': 'giu-khach-kq', 'he-thong': 'f-he-thong', 'kenh-nganh': 'f-he-thong',
  khach: 'f-khach', 'noi-dung': 'f-noi-dung', 'quang-cao': 'f-noi-dung', search: 'f-web', 'tu-khoa': 'f-web',
  'lo-trinh': 'lo-trinh-90', 'quy-trinh': 'lo-trinh-90', 'f-lo-trinh': 'lo-trinh-90', 'f-nhat-ky': 'viec-ket-qua', 'du-lieu': 'tien-do', 'f-so-lieu': 'tien-do',
};

function Section({ id, no, title, lead, status, children }: { id: string; no?: string; title: string; lead?: string; status?: 'full' | 'part' | 'none'; children: ReactNode }) {
  const st = status === 'full' ? { t: 'Đang đo', c: C.go } : status === 'part' ? { t: 'Đo một phần', c: C.warn } : status === 'none' ? { t: 'Chưa đo', c: C.faint } : null;
  // rt485: a chapter opening — the number set small in the serif, the title, one line of lead.
  return (
    <section id={id} style={{ scrollMarginTop: 72, paddingTop: 28, display: 'grid', gap: 18 }}>
      <header style={{ display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          {no && <span style={{ fontFamily: serif, fontStyle: 'italic', fontSize: 18, color: C.faint, fontVariantNumeric: 'tabular-nums' }}>{no.padStart(2, '0')}</span>}
          <h2 style={{ fontFamily: serif, fontSize: 28, fontWeight: 600, margin: 0, letterSpacing: '-0.01em', lineHeight: 1.2 }}>{title}</h2>
          {st && <Mark t={st.t} c={st.c} />}
        </div>
        {lead && <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: C.mute, maxWidth: 680 }}>{lead}</p>}
      </header>
      {children}
    </section>
  );
}

function Stat({ label, value, sub, who, change }: { label: string; value: string; sub?: string; who?: Who; change?: ReactNode }) {
  return (
    <div style={{ ...box, padding: '14px 16px', display: 'grid', gap: 3, alignContent: 'start' }}>
      <span style={{ fontSize: 13, color: C.mute }}>{label}</span>
      <div style={{ fontSize: 28, fontWeight: 600, fontFamily: serif, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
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
          <span style={{ fontSize: 12, fontWeight: 600, color: C.faint, border: `1px solid ${C.line}`, background: C.panel, borderRadius: 2, padding: '2px 9px', whiteSpace: 'nowrap' }}>Sắp có</span>
        </div>
      ))}
    </div>
  );
}

export function GrowthBook({ load, bare, loadVisibility, loadReport, loadEval, approvePlan }: {
  /** the client's plan link passes its own door; inside the salon this is left out */
  load?: (month?: string) => Promise<unknown>; bare?: boolean;
  /** rt447: Maps position / area grid / AI mentions — the client link's reader (the salon page reads its own) */
  loadVisibility?: () => Promise<unknown>;
  /** rt450: the SEO report (log, keywords, Search Console) and the published assessment — the link's readers */
  loadReport?: () => Promise<unknown>;
  loadEval?: () => Promise<unknown>;
  /** rt480: the owner's yes to the 90-day plan — only the client link has it */
  approvePlan?: (name: string) => Promise<unknown>;
}) {
  const { token } = useAuth();
  const isMobile = useIsMobile();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [v, setV] = useState<GrowthView | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDays, setShowDays] = useState(false);
  const [showOk, setShowOk] = useState(false);
  // rt476: the team's own tools live on their own page, apart from the report a client reads.
  const [view, setView] = useState<'report' | 'team'>('report');
  // rt530: "Hôm nay" links here with ?view=team.
  useEffect(() => { try { if (new URLSearchParams(window.location.search).get('view') === 'team') setView('team'); } catch { /* ignore */ } }, []);
  // rt483: the document is read in tabs — a summary first, then A · B · C, then the appendix.
  const [part, setPart] = useState<PartKey>('s');
  const [printing, setPrinting] = useState(false);
  // A printed page is narrow: the phone layout (one column) is the one that fits A4.
  const phone = isMobile || printing;
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 350);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  const [folds, setFolds] = useState<Set<string>>(() => new Set());
  const fold = (id: string) => setFolds((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const isLink = !!load;
  const vis = useVisibility(loadVisibility, !isLink || !!loadVisibility);
  const [evTick, setEvTick] = useState(0);
  const { report, ev } = useReportSources(loadReport, loadEval, isLink, evTick);

  const fetchIt = useCallback(async (m?: string) => {
    setBusy(true);
    try {
      const x = load ? await load(m) : await apiFetch<GrowthView>(`/growth${m ? `?month=${m}` : ''}`, { token, quiet: true } as never);
      setGrowthMarket((x as { market?: string | null }).market); setV(x as GrowthView); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa tải được báo cáo tăng trưởng.'); }
    finally { setBusy(false); }
  }, [load, token]);

  useEffect(() => { if (load || token) void fetchIt(month); }, [fetchIt, month, load, token]);
  // rt527: the team's hand edits — saved at once, the client's link follows.
  const [edit, setEdit] = useState(false);
  const [drawer, setDrawer] = useState<null | 'plan90' | 'road' | 'month' | 'tasks' | 'eval'>(null);
  const [editErr, setEditErr] = useState('');
  const patch = useCallback(async (body: Record<string, unknown>) => {
    try { await apiFetch('/growth/overrides', { method: 'PATCH', token, body } as never); setEditErr(''); await fetchIt(month); return true; }
    catch (e) { setEditErr(e instanceof Error ? e.message : 'Chưa lưu được.'); return false; }
  }, [token, fetchIt, month]);
  const undo = useCallback(async () => {
    try { await apiFetch('/growth/overrides/undo', { method: 'POST', token } as never); setEditErr(''); await fetchIt(month); }
    catch (e) { setEditErr(e instanceof Error ? e.message : 'Chưa hoàn tác được.'); }
  }, [token, fetchIt, month]);
  // The running month refreshes itself every minute; the client's link always does, so the team's edits reach it.
  useEffect(() => {
    if (v?.state !== 'live' && !load) return;
    const t = setInterval(() => void fetchIt(month), 60_000);
    return () => clearInterval(t);
  }, [v?.state, fetchIt, month]);

  const maxVisits = useMemo(() => Math.max(1, ...(v?.days ?? []).map((d) => d.visits + n0(d.autoNoShow) + d.unclosed)), [v]);
  // rt446: the contents bar marks the part being read.
  const [active, setActive] = useState('hien-trang');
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
  const go = (raw: string) => {
    const id = MOVED[raw] ?? raw;
    setView('report');
    if (id.startsWith('f-')) { setFolds((cur) => new Set(cur).add(id)); setPart('x'); }
    else if (PART_OF[id]) setPart(PART_OF[id]);
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const P = (k: PartKey) => printing || part === k;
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
  const checksBox = (

              <div style={{ ...box, padding: '0 16px' }}>
                {[...v.checks].sort((a, b) => ['warn', 'off', 'ok'].indexOf(a.state) - ['warn', 'off', 'ok'].indexOf(b.state))
                  .filter((c) => showOk || c.state !== 'ok').map((c, i) => (
                    <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '22px minmax(0,1fr)', gap: 10, padding: '12px 0', borderTop: i ? `1px solid ${C.line}` : 0 }}>
                      <span style={{ width: 20, height: 20, borderRadius: 3, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, color: '#fff', background: c.state === 'ok' ? C.go : c.state === 'warn' ? C.warn : '#b8bec9', marginTop: 2 }}>{c.state === 'ok' ? '✓' : c.state === 'warn' ? '!' : '–'}</span>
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
  );
  // rt476: the specialist's log lines join the "Chuyên viên Lumio" group the server counted from ticked tasks.
  const logDone = (report?.log ?? []).filter((x) => x.month === v.month && x.status === 'done')
    .map((x) => ({ text: x.item, sub: 'Chuyên viên', at: x.date }));
  const doneGroups: WorkGroup[] = (() => {
    const g = [...(v.done ?? [])];
    if (!logDone.length) return g;
    const i = g.findIndex((x) => x.key === 'team');
    if (i >= 0) g[i] = { ...g[i], n: g[i].n + logDone.length, samples: [...g[i].samples, ...logDone].sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? ''))) };
    else g.push({ key: 'team', title: 'Chuyên viên Lumio', why: 'Những việc cần người làm: sửa hồ sơ Google, lên kế hoạch, kiểm tra số liệu, làm việc với tiệm.', n: logDone.length, unit: 'việc chuyên viên làm', lines: [], samples: logDone });
    return g;
  })();
  // rt527: the team's edits, and whether the tools show (the team, on the client's page, in edit mode).
  const ov: Overrides = v.overrides ?? NO_OVERRIDES;
  const editing = edit && !isLink && view === 'report' && !printing;
  const walkin = v.mode?.mode === 'walkin';
  const owe = [
    ...(v.rollout ?? []).filter((x) => x.status === 'client').map((x) => ({ t: x.name, d: x.note || x.work })),
    ...(report?.log ?? []).filter((x) => x.status === 'client').map((x) => ({ t: x.item, d: x.detail })),
    ...(ev?.prepare ?? []).filter((p) => p.status === 'missing').map((p) => ({ t: p.item, d: p.purpose })),
  ];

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
        style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: C.ink, padding: '9px 12px', borderRadius: 3, border: `1px solid ${C.line}`, background: C.panel }}>
        {items.map((x) => <option key={x.id} value={x.id}>{x.no ? `${x.no.padStart(2, '0')} · ` : ''}{x.t}</option>)}
      </select>
    </label>
  ) : (
    <nav aria-label="Mục lục" style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--c0b1120, #f5f6f8)', borderBottom: `1px solid ${C.line}` }}>
      <div style={{ display: 'flex', gap: 28, overflowX: 'auto', overflowY: 'hidden' }}>
        {items.map((x) => {
          const on = x.id === cur.id;
          return (
            <button key={x.id} type="button" title={x.t} aria-current={on ? 'true' : undefined} onClick={() => go(x.id)}
              style={{ flex: 'none', border: 0, background: 'none', padding: '12px 0 10px', fontSize: 14, fontWeight: on ? 700 : 500, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit',
                color: on ? C.ink : C.mute, borderBottom: `2px solid ${on ? C.blue : 'transparent'}`, marginBottom: -1 }}>
              {x.no && <span style={{ color: on ? C.blue : C.faint, marginRight: 6, fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{x.no.padStart(2, '0')}</span>}{x.s}
            </button>
          );
        })}
      </div>
    </nav>
  );

  return (
    <TradeWords pairs={v.tradeWords} keep={v.tradeKeep}>
    <div id="lumio-doc" style={{ color: C.ink, fontSize: 15, lineHeight: 1.6, maxWidth: 1080, margin: '0 auto', background: C.panel, border: `1px solid ${C.line}`, borderRadius: 3, padding: phone ? '20px 16px 28px' : '44px 56px 56px', boxSizing: 'border-box' }}>
      {/* rt483: "Tải PDF" prints this document alone, every part in order. */}
      <style dangerouslySetInnerHTML={{ __html: `@media print { body * { visibility: hidden !important; } #lumio-doc, #lumio-doc * { visibility: visible !important; } #lumio-doc { position: absolute; left: 0; top: 0; width: 100%; max-width: none !important; border: 0 !important; padding: 0 !important; } .lumio-doc-noprint { display: none !important; } @page { margin: 14mm; } }` }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 24, minWidth: 0 }}>
        {/* rt479: the cover — what this is, for whom, by whom, how fresh. */}
        <header style={{ display: 'grid', gap: phone ? 16 : 22 }}>
          {/* the letterhead: who made this, for which month */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingBottom: 12, borderBottom: `2px solid ${C.ink}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo/lumio-mark.png" alt="" width={22} height={22} style={{ borderRadius: 3 }} />
              <span style={{ fontSize: 14, fontWeight: 700 }}>Lumio Agency</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <button type="button" className="lumio-doc-noprint" aria-label="Tháng trước" disabled={!v.nav.prev || busy} onClick={() => v.nav.prev && setMonth(v.nav.prev)} style={navBtn(!v.nav.prev)}>‹</button>
              <span style={{ fontSize: 14, fontWeight: 600, padding: '0 6px', fontVariantNumeric: 'tabular-nums' }}>{monthVi(v.month)}</span>
              <button type="button" className="lumio-doc-noprint" aria-label="Tháng sau" disabled={!v.nav.next || busy} onClick={() => v.nav.next && setMonth(v.nav.next)} style={navBtn(!v.nav.next)}>›</button>
              {v.state !== 'future' && <button type="button" className="lumio-doc-noprint" onClick={() => { setView('report'); setPrinting(true); }} style={{ ...navBtn(false), fontWeight: 600, marginLeft: 8, padding: '0 14px' }}>Tải PDF</button>}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
            <div style={{ fontSize: 14, color: C.mute }}>Đánh giá, chiến lược và báo cáo marketing</div>
            <h1 style={{ fontFamily: serif, fontSize: phone ? 32 : 44, fontWeight: 600, lineHeight: 1.12, margin: 0, letterSpacing: '-0.015em', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {v.strategy?.logo && <img src={v.strategy.logo} alt="" style={{ height: phone ? 36 : 48, width: 'auto', maxWidth: 140, objectFit: 'contain' }} />}
              {v.salon}
            </h1>
            <div style={{ fontSize: 14, color: C.mute, display: 'flex', gap: phone ? 2 : 0, flexDirection: phone ? 'column' : 'row', flexWrap: 'wrap' }}>
              <span>{v.strategy?.lead ? `Phụ trách: ${v.strategy.lead}` : 'Lumio Agency thực hiện'}</span>
              {!phone && <span style={{ padding: '0 10px', color: C.grey }}>·</span>}
              {v.state === 'live'
                ? <span>Số liệu cập nhật lúc {at} hôm nay</span>
                : <span>{v.state === 'closed' ? 'Đã chốt số tháng' : 'Tháng chưa bắt đầu'}</span>}
              {v.compare && v.state !== 'future' && <>{!phone && <span style={{ padding: '0 10px', color: C.grey }}>·</span>}<span>So với cùng kỳ {v.compare.label}</span></>}
            </div>
          </div>
        </header>
        {!isLink && v.state !== 'future' && (
          <div role="tablist" aria-label="Trang" className="lumio-doc-noprint" style={{ display: 'flex', gap: 0, border: `1px solid ${C.ink}`, borderRadius: 3, overflow: 'hidden', width: phone ? '100%' : 'fit-content' }}>
            {([['report', 'Bản gửi khách'], ['team', 'Việc của team']] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)}
                style={{ flex: phone ? 1 : 'none', border: 0, borderRadius: 0, padding: '8px 18px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  background: view === key ? C.ink : C.panel, color: view === key ? '#fff' : C.ink }}>
                {label}
              </button>
            ))}
          </div>
        )}
        {/* rt531: what the client asked for and is still waiting on — above everything else. */}
        {!isLink && !printing && <ClientAsks />}
        {!isLink && view === 'report' && !printing && v.state !== 'future' && (
          <div className="lumio-doc-noprint" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 3,
            border: `1px solid ${edit ? EDIT : C.line}`, background: edit ? EDIT_BG : C.soft, color: edit ? EDIT : C.mute, fontSize: 14 }}>
            <span style={{ fontWeight: 600 }}>{edit ? '✎ Đang ở Chế độ sửa · lưu là khách thấy ngay. Khung tím: bấm để sửa. Khung nét đứt xám: số máy tự tính.' : 'Khách đổi ý? Bật Chế độ sửa để sửa ngay trên bản này.'}</span>
            <span style={{ display: 'flex', gap: 8 }}>
              {edit && <button type="button" onClick={() => void undo()} style={{ ...navBtn(false), fontWeight: 600 }}>↺ Hoàn tác</button>}
              <button type="button" aria-pressed={edit} onClick={() => setEdit((x) => !x)}
                style={{ minHeight: 34, padding: '0 14px', border: 0, borderRadius: 3, background: edit ? C.ink : EDIT, color: '#fff', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                {edit ? 'Xong, xem như khách' : '✎ Chế độ sửa'}
              </button>
            </span>
            {edit && v.mode && <ModePicker mode={v.mode} onPick={async (m) => { try { await apiFetch('/growth/mode', { method: 'PATCH', token, body: { mode: m } } as never); await fetchIt(month); } catch (e) { setEditErr(e instanceof Error ? e.message : 'Chưa lưu được.'); } }} />}
            {editErr && <span role="alert" style={{ flexBasis: '100%', color: C.bad, fontWeight: 600 }}>{editErr}</span>}
          </div>
        )}
        {editing && drawer && (
          <Drawer onClose={() => setDrawer(null)}
            title={{ plan90: 'Sửa kế hoạch 90 ngày', road: 'Sửa lộ trình', month: 'Sửa lịch đăng bài tháng này', tasks: 'Việc đã làm của team', eval: 'Nhận xét của chuyên viên' }[drawer]}
            sub={{ plan90: 'Ngày bắt đầu, mục tiêu, ghi chú. Đổi kế hoạch thì khách phải đồng ý lại.', road: 'Đổi trạng thái, tên việc, tháng; thêm việc riêng cho tiệm.', month: 'Đổi chủ đề, ngày, trạng thái từng bài.', tasks: 'Việc đánh dấu xong sẽ hiện ở “Việc đã làm và kết quả”.', eval: 'AI viết lại văn phong trước khi khách đọc.' }[drawer]}>
            {drawer === 'plan90' && (v.strategy ? <PlanEditor s={v.strategy} onSaved={() => void fetchIt(month)} /> : <span style={{ color: C.mute }}>Chưa có kế hoạch.</span>)}
            {drawer === 'road' && <Rollout steps={v.rollout ?? []} phone canEdit go={go} onSaved={() => void fetchIt(month)} patch={patch} />}
            {drawer === 'month' && ((v.plan?.calendar?.days ?? []).length
              ? <ContentWork days={v.plan!.calendar!.days} today={v.today} phone focus={v.focus ?? null} fromPlan={v.plan!.calendar!.fromPlan !== false} month={v.month} onSaved={() => void fetchIt(month)} />
              : <span style={{ color: C.mute }}>Tháng này chưa có lịch đăng bài. Mở Plan trong mục Bài đăng để lên lịch.</span>)}
            {drawer === 'tasks' && <TeamTasks today={v.today} phone onDone={() => void fetchIt(month)} />}
            {drawer === 'eval' && <ClientEval onChange={() => setEvTick((x) => x + 1)} />}
          </Drawer>
        )}
        {(view === 'report' || isLink) && !printing && v.state !== 'future' && (
          <nav aria-label="Các phần" className="lumio-doc-noprint" style={{ position: 'sticky', top: 0, zIndex: 5, background: C.panel, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
            <div role="tablist" style={{ display: 'flex', gap: phone ? 20 : 36, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }}>
              {PARTS.map((x) => {
                const on = x.key === part;
                return (
                  <button key={x.key} type="button" role="tab" aria-selected={on} onClick={() => { setPart(x.key); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    style={{ flex: 'none', border: 0, background: 'none', padding: '12px 0 10px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: on ? C.ink : C.mute, borderBottom: `2px solid ${on ? C.ink : 'transparent'}`, marginBottom: -1, whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: on ? 700 : 500 }}>{x.tag && <span style={{ fontFamily: serif, fontStyle: 'italic', color: on ? C.ink : C.faint, marginRight: 7, fontWeight: 600 }}>{x.tag}.</span>}{x.t}</span>
                    {!phone && <span style={{ display: 'block', fontSize: 12, color: C.faint }}>{x.d}</span>}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {v.state === 'future' && <div style={{ ...box, padding: 16, background: C.blueBg, color: C.blue }}>{monthVi(v.month)} chưa bắt đầu. Số thật sẽ hiện từ ngày đầu tháng; việc sẽ làm nằm ở mục Lộ trình 6 tháng.</div>}

        {t && k && view === 'team' && !isLink && (() => {
          // rt502 — the team's page as a working order: what is urgent today, then the four
          // steps of a project in the order they are done. Every number on top jumps to its step.
          const cal = v.plan?.calendar?.days ?? [];
          const late = cal.filter((d) => d.work?.late).length;
          const review = cal.filter((d) => d.work?.work === 'review').length;
          const steps = v.rollout ?? [];
          const stepNow = steps.find((x) => x.status === 'doing') ?? steps.find((x) => x.status === 'client') ?? steps.find((x) => x.status === 'todo') ?? null;
          const stepsDone = steps.filter((x) => x.status === 'done').length;
          const problems = v.focus ? v.focus.rows.filter((r) => v.focus!.active.includes(r.key)) : [];
          const progOff = (v.retention?.programs ?? []).filter((p) => p.state !== 'on').length;
          const planOk = !!v.strategy?.approved;
          const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const today: [string, string, string, string][] = [
            [late ? `${late} bài trễ hạn` : 'Không có bài trễ', late ? C.bad : C.go, 'content-team', late ? 'Làm hoặc ghi ngày dời trong Bảng việc' : 'Lịch content đúng hạn'],
            [review ? `${review} bài chờ khách duyệt` : 'Không bài nào chờ duyệt', review ? C.blue : C.go, 'content-team', review ? 'Nhắc khách duyệt qua link' : 'Khách đã duyệt hết'],
            [stepNow ? `Triển khai ${stepNow.no}/8: ${stepNow.name}` : 'Đã xong 8 bước triển khai', stepNow ? (stepNow.status === 'client' ? C.warn : C.ink) : C.go, 'quy-trinh-team', stepNow ? (stepNow.status === 'client' ? 'Đang chờ tiệm' : `${stepsDone}/${steps.length} bước xong`) : 'Triển khai hoàn tất'],
            [warn.length ? `${warn.length} việc để số liệu đúng` : 'Số liệu đang đúng', warn.length ? C.warn : C.go, 'du-lieu-team', warn.length ? 'Nhắc quầy làm' : 'Quầy ghi đúng'],
          ];
          const Step = ({ no, title, when, children }: { no: number; title: string; when: string; children: ReactNode }) => (
            <div id={`buoc-${no}`} style={{ display: 'grid', gap: 0, marginTop: 36, scrollMarginTop: 72 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', background: C.ink, color: '#fff', borderRadius: 3, padding: '14px 18px' }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', opacity: 0.7 }}>Bước {no}/4</span>
                <span style={{ fontFamily: serif, fontSize: 26, fontWeight: 600, lineHeight: 1.2 }}>{title}</span>
                <span style={{ fontSize: 13, opacity: 0.8, flexBasis: phone ? '100%' : 'auto' }}>{when}</span>
              </div>
              {children}
            </div>
          );
          return (
          <>
            {/* rt536: what the business sells, to whom, how they buy — the plan is written from it. */}
            <BusinessBriefCard key={`${v.brief?.at ?? 'none'}`} brief={v.brief} onSaved={() => void fetchIt(month)} />
            {v.mode && <div style={{ ...box, padding: '10px 16px' }}><ModePicker mode={v.mode} onPick={async (m) => { try { await apiFetch('/growth/mode', { method: 'PATCH', token, body: { mode: m } } as never); await fetchIt(month); } catch (e) { setEditErr(e instanceof Error ? e.message : 'Chưa lưu được.'); } }} /></div>}
            <div style={{ ...box, padding: '12px 16px', background: C.blueBg, color: C.blue, fontSize: 14 }}>Trang này chỉ team Lumio thấy. Link gửi khách chỉ có “Bản gửi khách”. Làm theo thứ tự: xem <b>Hôm nay</b> trước, rồi đi lần lượt Bước 1 → 4.</div>

            <section id="hom-nay-team" style={{ display: 'grid', gap: 10, paddingTop: 18 }}>
              <span style={{ fontFamily: serif, fontSize: 26, fontWeight: 600 }}>Hôm nay cần làm gì</span>
              <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(4, minmax(0,1fr))', ...box }}>
                {today.map(([t1, c, id, sub], i) => (
                  <button key={i} type="button" onClick={() => jump(id)}
                    style={{ textAlign: 'left', border: 0, borderLeft: !phone && i ? `1px solid ${C.line}` : 'none', borderTop: phone && i ? `1px solid ${C.line}` : 'none', background: 'none', padding: '12px 14px', cursor: 'pointer', fontFamily: 'inherit', display: 'grid', gap: 3 }}>
                    <b style={{ fontSize: 15, color: c }}>{t1}</b>
                    <span style={{ fontSize: 12, color: C.mute }}>{sub} →</span>
                  </button>
                ))}
              </div>
              <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, color: C.mute, lineHeight: 1.7 }}>
                <li><button type="button" onClick={() => jump('buoc-1')} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 700, color: C.ink, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}>Bước 1 · Hiểu tiệm</button> — đầu dự án và đầu mỗi tháng: tiệm đang gặp {problems.length ? <b style={{ color: C.bad }}>{problems.length} vấn đề</b> : 'vấn đề gì'}, mất khách ở đâu, số liệu có đúng không.</li>
                <li><button type="button" onClick={() => jump('buoc-2')} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 700, color: C.ink, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}>Bước 2 · Chốt kế hoạch</button> — kế hoạch 90 ngày {planOk ? <span style={{ color: C.go }}>(khách đã đồng ý)</span> : <span style={{ color: C.warn }}>(chưa được khách đồng ý)</span>} và 8 bước triển khai.</li>
                <li><button type="button" onClick={() => jump('buoc-3')} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 700, color: C.ink, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}>Bước 3 · Làm hằng tuần</button> — việc tuần này, 15 bài content của tháng, tư liệu, {progOff ? <span style={{ color: C.warn }}>{progOff} chương trình giữ khách chưa chạy</span> : 'chương trình giữ khách'}.</li>
                <li><button type="button" onClick={() => jump('buoc-4')} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 700, color: C.ink, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}>Bước 4 · Báo cáo khách</button> — cuối tháng viết nhận xét, xem lại “Bản gửi khách” rồi gửi link.</li>
              </ol>
            </section>

            <Step no={1} title="Hiểu tiệm" when="Đầu dự án và đầu mỗi tháng · Account + Ads · đọc trước khi làm bất cứ việc gì">
              {v.focus && (
                <Section id="van-de-team" title="Vấn đề của tiệm → content cần tập trung" lead="Tiệm đang gặp vấn đề gì và bài phải tập trung vào đâu. Mọi bài ở Bước 3 phải trả lời được ít nhất một vấn đề ở đây.">
                  <ContentFocus focus={v.focus} phone={phone} onSaved={() => void fetchIt(month)} />
                </Section>
              )}
              {v.leaks && (
                <Section id="mat-khach-team" title="Khách đang rơi ở đâu" lead="Kiểm tra trước khi tăng ngân sách quảng cáo. Bản gửi khách chỉ có đường đi của khách và kết luận.">
                  <Leaks v={v.leaks} phone={phone} />
                </Section>
              )}
              <Section id="du-lieu-team" title="Để số liệu chính xác" lead={warn.length ? `${warn.length} việc quầy cần làm để số trong báo cáo đúng (30 ngày gần nhất). Số sai thì mọi đánh giá ở trên đều sai.` : 'Quầy đang ghi đúng (30 ngày gần nhất).'}>
                {checksBox}
              </Section>
            </Step>

            <Step no={2} title="Chốt kế hoạch" when="Tuần đầu dự án, xem lại mỗi tháng · Account · khách bấm “Đồng ý kế hoạch” trên link">
              {v.strategy && (
                <Section id="ke-hoach-team" title="Kế hoạch 90 ngày" lead="Ngày bắt đầu, mục tiêu và ghi chú chiến lược — viết dựa trên vấn đề ở Bước 1. Đổi kế hoạch thì khách phải đồng ý lại.">
                  <PlanEditor s={v.strategy} onSaved={() => void fetchIt(month)} />
                </Section>
              )}
              {(v.rollout ?? []).length > 0 && (
                <Section id="quy-trinh-team" title="8 bước triển khai" lead="Làm lần lượt từng bước. Đánh dấu đang làm, đã xong hay đang chờ tiệm; khách thấy ở phần “Tháng tới”.">
                  <Rollout steps={v.rollout ?? []} phone={phone} canEdit go={go} onSaved={() => void fetchIt(month)} patch={patch} />
                </Section>
              )}
            </Step>

            <Step no={3} title="Làm hằng tuần" when="Mỗi thứ Hai giao việc, làm trong tuần · Content + Thiết kế + Account">
              <section id="viec-tuan-team" style={{ scrollMarginTop: 72, paddingTop: 18 }}>
                <TeamTasks today={v.today} phone={phone} onDone={() => void fetchIt(month)} />
              </section>
              {cal.length > 0 && (
                <Section id="content-team" title="15 bài content của tháng" lead="Lộ trình tự điền vào Plan tháng. Content làm bài ở Bảng việc, gửi khách duyệt trước hạn; bảng này tự cập nhật. Khách đọc đúng lịch này ở phần B.">
                  <PostScorecard days={cal} today={v.today} phone={phone} />
                  <ContentWork days={cal} today={v.today} phone={phone} focus={v.focus ?? null} fromPlan={v.plan!.calendar!.fromPlan !== false} month={v.month} onSaved={() => void fetchIt(month)} />
                </Section>
              )}
              <Section id="anh-team" title="Tư liệu của tiệm" lead="Content thiếu ảnh thì xin ở đây: thợ quét mã gửi ảnh vừa làm xong, không cần nhờ chủ tiệm. Ảnh vào Kho ảnh, video.">
                <PhotoDropCard phone={phone} />
              </Section>
              {v.retention && (
                <Section id="giu-khach-team" title="Chương trình giữ khách chưa chạy" lead="Bật dần theo kế hoạch. Ghi ngày Lumio bật hoặc việc tiệm cần duyệt; khách thấy ở phần B.">
                  <RetentionMarks r={v.retention} onSaved={() => void fetchIt(month)} />
                </Section>
              )}
            </Step>

            <Step no={4} title="Báo cáo khách" when="Cuối mỗi tháng (ngày 28 → 2) · Account · sau đó mở “Bản gửi khách” xem lại và gửi link">
              <Section id="danh-gia-team" title="Nhận xét của chuyên viên" lead="Viết nhận xét tháng, đánh giá từng kênh và việc tiệm cần chuẩn bị tháng tới. Phần này hiện trong báo cáo khách.">
                <ChannelAssessment ev={ev} editor={<ClientEval onChange={() => setEvTick((x) => x + 1)} />} />
              </Section>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 16 }}>
                <button type="button" onClick={() => setView('report')} style={{ minHeight: 40, padding: '0 16px', border: 0, borderRadius: 3, background: C.ink, color: '#fff', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Xem “Bản gửi khách” →</button>
              </div>
            </Step>
          </>
          );
        })()}

        {t && k && (view === 'report' || isLink) && (
          <>
            {v.strategy && P('s') && (
              <>
                {printing && <div style={{ ...printHead, breakBefore: 'auto' }}>Tóm tắt</div>}
                {editing && <HeadlineEditor auto={v.headlineAuto ?? v.headline ?? ''} ov={ov} patch={patch} />}
                {ov.headline && recent(ov.headline.at) && <span style={{ justifySelf: 'start' }}><NewTag /></span>}
                <Summary s={v.strategy} headline={isLink ? (v.headline ?? '') : (ov.headline?.text ?? v.headline ?? '')} phone={phone} go={go} extra={owe} />
              </>
            )}
            {!v.strategy && P('s') && <div style={{ ...box, padding: 16, fontSize: 14, color: C.mute }}>Đang chuẩn bị phần tóm tắt. Mở tab Báo cáo để xem số liệu.</div>}

            {v.strategy && P('a') && (
              <>
                {printing && <div style={printHead}>A · Đánh giá</div>}
                <EditWrap id="hien-trang" edit={editing} ov={ov} kind="auto" patch={patch}>
                  <Section id="hien-trang" title="Tiệm đang ở đâu" lead="Năm mảng quyết định khách có tìm thấy, có đặt và có quay lại hay không. Mỗi mảng một nhận định, kèm con số của tiệm.">
                    <Scorecard s={v.strategy} phone={phone} />
                    <Assessment s={v.strategy} phone={phone} />
                  </Section>
                </EditWrap>
                <EditWrap id="tren-google" edit={editing} ov={ov} kind="auto" patch={patch}>
                  <Section id="tren-google" title="Tiệm trên Google so với tiệm xung quanh" lead="Khách tìm trên điện thoại ngay quanh tiệm: tiệm đứng thứ mấy, các tiệm khách thấy cùng lúc, và AI có giới thiệu tiệm không.">
                    <SeeOnGoogle vis={vis} />
                    {!hidden.has('khu-vuc') && <VisGrid vis={vis} />}
                    <RivalsRating vis={vis} ours={report?.profile ? { rating: report.profile.rating, count: report.profile.ratingCount } : null} />
                    {!hidden.has('ai') && <div><h3 style={subHead}>AI có giới thiệu tiệm không</h3><AiMentions vis={vis} /></div>}
                  </Section>
                </EditWrap>
                {v.leaks && (
                  <EditWrap id="roi-o-dau" edit={editing} ov={ov} kind="auto" patch={patch}>
                    <Section id="roi-o-dau" title="Khách đang rơi ở bước nào" lead="Đường đi của khách từ lúc thấy tiệm đến lúc quay lại. Bước rơi nhiều nhất là chỗ Lumio sửa trước.">
                      <Leaks v={v.leaks} phone={phone} brief />
                    </Section>
                  </EditWrap>
                )}
                {(!hidden.has('kenh') || editing) && (
                  <EditWrap id="kenh" edit={editing} ov={ov} kind="team" editLabel="Viết nhận xét" onEdit={() => setDrawer('eval')} patch={patch}>
                    <Section id="kenh" title="Nhận xét của chuyên viên" lead="Nhận định của người phụ trách tiệm: tháng này thế nào và từng kênh đang ra sao.">
                      <SpecialistNote ev={ev} />
                      <ChannelAssessment ev={ev} />
                    </Section>
                  </EditWrap>
                )}
              </>
            )}

            {v.strategy && P('b') && (
              <>
                {printing && <div style={printHead}>B · Chiến lược và kế hoạch</div>}
                <EditWrap id="chien-luoc" edit={editing} ov={ov} kind="team" editLabel="Sửa mục tiêu" onEdit={() => setDrawer('plan90')} patch={patch}>
                  <Section id="chien-luoc" title="Chiến lược 90 ngày" lead="Mục tiêu, ba ưu tiên, và khách mới sẽ đến từ đâu. Đây là kế hoạch hai bên cùng đồng ý trước khi làm.">
                    <Strategy s={v.strategy} phone={phone} onApprove={isLink ? approvePlan : undefined} />
                  </Section>
                </EditWrap>
                <EditWrap id="lo-trinh-90" edit={editing} ov={ov} kind="team" editLabel="Sửa lộ trình" onEdit={() => setDrawer('road')} patch={patch}>
                  <Section id="lo-trinh-90" title="Lộ trình triển khai" lead="90 ngày chia 4 chặng, và từng việc theo tháng: việc nào xong, đang làm, đang chờ tiệm.">
                    <Stages s={v.strategy} phone={phone} />
                    {(v.rollout ?? []).length > 0 && (
                      <Fold id="cac-buoc" title="Các bước Lumio đang làm, theo tháng" sub={`${(v.rollout ?? []).filter((x) => x.status === 'done').length}/${(v.rollout ?? []).length} bước xong · ghi chú của chuyên viên từng bước`} open={editing || folds.has('cac-buoc')} onToggle={() => fold('cac-buoc')}>
                        <Rollout steps={v.rollout ?? []} phone={phone} canEdit={false} go={go} onSaved={() => void fetchIt(month)} />
                      </Fold>
                    )}
                  </Section>
                </EditWrap>
                {v.plan && v.plan.weeks.length > 0 && (
                  <EditWrap id="ke-hoach" edit={editing} ov={ov} kind="team" editLabel="Sửa lịch tháng" onEdit={() => setDrawer('month')} patch={patch}>
                    <Section id="ke-hoach" title="Kế hoạch tháng này" lead="Mỗi bài đăng có chủ đề, mục tiêu và lý do. Đây là lịch Lumio làm theo, và anh/chị theo dõi được từng ngày.">
                      <PostScorecard days={v.plan?.calendar?.days ?? []} today={v.today} phone={phone} />
                      <ContentPlan plan={v.plan} today={v.today} phone={phone} />
                    </Section>
                  </EditWrap>
                )}
              </>
            )}

            {P('c') && (
              <>
                {printing && <div style={printHead}>C · Báo cáo</div>}
                <EditWrap id="tien-do" edit={editing} ov={ov} kind="auto" patch={patch}>
                  <Section id="tien-do" title="Kết quả tháng này" lead={`${period}. Số lấy thẳng từ phần mềm Lumio và Google Business Profile của tiệm.`}>
                    <Overview trend={v.trend ?? []} headline="" live={v.state === 'live'} compareLabel={v.compare?.label ?? null} phone={phone} walkin={walkin} />
                    <BigBars trend={v.trend ?? []} live={v.state === 'live'} phone={phone} walkin={walkin} />
                    {(v.questions ?? []).length > 0 && (
                      <Fold id="cau-hoi-phu-luc" title="6 câu anh/chị hay hỏi" sub="Mỗi câu trả lời bằng số thật, so với cùng kỳ tháng trước" open={folds.has('cau-hoi-phu-luc')} onToggle={() => fold('cau-hoi-phu-luc')}>
                        <Questions qs={v.questions ?? []} phone={phone} canEdit={!isLink} month={v.month} spend={v.adSpend ?? null} go={go} onSaved={() => void fetchIt(month)} />
                      </Fold>
                    )}
                  </Section>
                </EditWrap>
                <EditWrap id="viec-ket-qua" edit={editing} ov={ov} kind="team" editLabel="Thêm / sửa việc" onEdit={() => setDrawer('tasks')} patch={patch}>
                  <Section id="viec-ket-qua" title="Việc đã làm và kết quả" lead="Mỗi việc đặt cạnh thứ nó mang lại. Việc nào chưa ra kết quả, ghi rõ là chưa. Bấm mở để xem bài thật và ngày làm.">
                    {v.strategy && <Outcomes rows={v.strategy.outcomes} phone={phone} />}
                    {v.strategy && <ValueCard v={v.strategy.value} phone={phone} walkin={walkin} />}
                    <Fold id="da-lam-chi-tiet" title="Chi tiết từng việc" sub="Bài đã đăng, hồ sơ Google, việc chuyên viên ghi — theo ngày" open={folds.has('da-lam-chi-tiet')} onToggle={() => fold('da-lam-chi-tiet')}>
                      <WorkDone groups={doneGroups} phone={phone} period={period} />
                    </Fold>
                  </Section>
                </EditWrap>
                {v.retention && (
                  <EditWrap id="giu-khach-kq" edit={editing} ov={ov} kind="auto" patch={patch}>
                    <Section id="giu-khach-kq" title="Giữ khách và tăng hoá đơn" lead="Chương trình đang chạy và kết quả; chương trình sắp bật. Bấm “Xem khách” để thấy tên và ngày.">
                      {v.retention.programs.some((p) => p.state === 'on') && <RetentionReport r={v.retention} phone={phone} />}
                      {v.retention.programs.some((p) => p.state === 'on')
                        ? <Fold id="giu-khach" title={`Tất cả chương trình giữ khách (${v.retention.programs.length})`} sub="Khách nhận được gì, khi nào, chương trình nào đang chạy" open={folds.has('giu-khach')} onToggle={() => fold('giu-khach')}><RetentionPlan r={v.retention} phone={phone} /></Fold>
                        : <div id="giu-khach" style={{ scrollMarginTop: 72 }}><RetentionPlan r={v.retention} phone={phone} /></div>}
                    </Section>
                  </EditWrap>
                )}
                {v.strategy && (
                  <EditWrap id="tong-ket" edit={editing} ov={ov} kind="auto" patch={patch}>
                    <Section id="tong-ket" title="Tổng kết 90 ngày" lead="Từng mục tiêu: đạt hay chưa. Đây là lúc hai bên cùng quyết định 90 ngày tiếp theo.">
                      <Wrap s={v.strategy} phone={phone} />
                    </Section>
                  </EditWrap>
                )}
              </>
            )}

            {P('x') && (
            <Section id="chi-tiet" title="Số liệu chi tiết" lead="Phần dành cho anh/chị muốn xem sâu hơn. Bấm để mở từng mục.">
              <div style={{ display: 'grid', gap: 10 }}>
                <Fold id="f-google" title="Đánh giá Google của tiệm" sub="Đánh giá mới trong tháng, điểm trung bình, đánh giá thấp cần gọi lại" open={folds.has('f-google')} onToggle={() => fold('f-google')}>
                  <VisBar vis={vis} />
                  {isLink && unmeasured.length > 0 && (
                    <div style={{ ...box, padding: '10px 14px', fontSize: 14, color: C.mute, marginTop: 12 }}>
                      <b style={{ color: C.ink }}>Chưa đo được:</b> {unmeasured.map((u) => `${u.t} (${u.why})`).join(' · ')}.
                    </div>
                  )}
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div style={grid3(phone)}>
                      <Stat label="Đánh giá Google mới trong tháng" value={String(t.reviews)} who="lumio" change={<Change d={k.reviews} />} />
                      <Stat label="Điểm trung bình đánh giá mới" value={avgStars ? `${avgStars}★` : '—'} who={avgStars ? 'lumio' : 'none'} sub={avgStars ? undefined : 'chưa có đánh giá mới'} />
                      <Stat label="Đánh giá 1–3 sao" value={String(n0(t.reviewsLow))} who="lumio" sub={n0(t.reviewsLow) ? 'cần trả lời và gọi lại khách' : 'không có'} />
                    </div>
                  </div>
                </Fold>

                <Fold id="f-he-thong" title="Hệ thống Lumio đang chạy cho tiệm" sub="Tình huống khách hay bị mất và hệ thống nào giữ lại, kèm kết quả tháng này; kênh ưu tiên cho ngành của tiệm" open={folds.has('f-he-thong')} onToggle={() => fold('f-he-thong')}>
                  {(v.situations ?? []).length > 0 && <Situations rows={v.situations ?? []} phone={phone} />}
                  {(v.systems ?? []).length > 0 && <Systems rows={v.systems ?? []} phone={phone} />}
                  {v.tradeChannels && <div><h3 style={subHead}>Kênh ưu tiên cho {v.tradeChannels.group}</h3><TradeChannels v={v.tradeChannels} phone={phone} /></div>}
                </Fold>

                {!walkin && (
                <Fold id="f-khach" title="Khách đặt lịch, đến tiệm, quay lại" sub="Lịch hẹn đến từ đâu, lượt khách mỗi ngày, khách mới và khách quay lại, hoá đơn" open={folds.has('f-khach')} onToggle={() => fold('f-khach')}>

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
                </Fold>
                )}

                <Fold id="f-noi-dung" title="Nội dung & quảng cáo" sub={`Tỷ trọng nội dung cho ${v.contentMix?.trade ?? 'ngành của tiệm'}, ngân sách và mẫu quảng cáo nên chạy`} open={folds.has('f-noi-dung')} onToggle={() => fold('f-noi-dung')}>
                  {v.contentMix && <ContentMix mix={v.contentMix} phone={phone} />}
                  {v.adPlan && <div><h3 style={subHead}>Ngân sách & mẫu quảng cáo</h3><AdPlan v={v.adPlan} phone={phone} /></div>}
                </Fold>

                <Fold id="f-web" title="Website, từ khoá & Google Search" sub="Bao nhiêu người thấy và bấm vào website của tiệm; từ khoá và bài viết" open={folds.has('f-web')} onToggle={() => fold('f-web')}>
                  <SearchResults r={report} />
                  <KeywordsAndPosts r={report} />
                </Fold>




              </div>
            </Section>
            )}

            {P('x') && (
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
            )}
          </>
        )}

        <p style={{ fontSize: 13, color: C.faint, margin: 0, paddingTop: 16, borderTop: `1px solid ${C.line}` }}>Số không ghi nhãn là Lumio tự đếm. Đếm theo giờ của tiệm ({v.tz}); 7 ngày gần nhất còn được đếm lại mỗi giờ.</p>
      </div>
    </div>
    </TradeWords>
  );
}

const printHead: CSSProperties = { marginTop: 28, paddingTop: 18, borderTop: `2px solid ${C.ink}`, fontFamily: serif, fontSize: 26, fontWeight: 600, breakBefore: 'page' };
const partHead: CSSProperties = { marginTop: 18, paddingTop: 18, borderTop: `2px solid ${C.ink}`, fontFamily: serif, fontSize: 24, fontWeight: 600, display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' };
const partNo: CSSProperties = { fontSize: 13, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: C.faint };
const subHead: CSSProperties = { margin: '8px 0 0', fontSize: 16, fontWeight: 700 };
const todayN: CSSProperties = { color: C.ink, fontSize: 16, fontVariantNumeric: 'tabular-nums' };
const grid3 = (phone: boolean): CSSProperties => ({ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(3, minmax(0,1fr))', gap: 10 });
const navBtn = (off: boolean): CSSProperties => ({ minHeight: 34, padding: '0 11px', border: `1px solid ${C.line}`, background: C.panel, borderRadius: 3, fontFamily: 'inherit', fontSize: 14, color: off ? C.faint : C.ink, cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1 });
const linkBtn: CSSProperties = { border: 0, background: 'none', color: C.blue, padding: '10px 0', fontSize: 14, textDecoration: 'underline', cursor: 'pointer', textAlign: 'left' };
const dot = (c: string): CSSProperties => ({ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: c, marginRight: 6, verticalAlign: -1 });
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, padding: '8px 12px', borderBottom: `1px solid ${C.ink}`, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 12px', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums' };

/** rt457: one row per system — what it is for, on or off, what it brought. */
function Systems({ rows, phone }: { rows: NonNullable<GrowthView['systems']>; phone: boolean }) {
  const on = rows.filter((r) => r.state === 'on').length;
  const chip = (st: 'on' | 'off' | 'partial') => {
    const [t, c, bg] = st === 'on' ? ['Đang chạy', C.go, C.goBg] : st === 'partial' ? ['Một phần', C.warn, C.warnBg] : ['Chưa bật', C.faint, C.soft];
    return <span style={{ fontSize: 12, fontWeight: 600, color: c, background: bg, borderRadius: 2, padding: '2px 8px', whiteSpace: 'nowrap' }}>{t}</span>;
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

/** rt528: how the report measures this business — the team picks; "Tự động" follows the trade and the last 60 days. */
function ModePicker({ mode, onPick }: { mode: NonNullable<GrowthView['mode']>; onPick: (m: 'auto' | 'booking' | 'walkin') => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const opts: ['auto' | 'booking' | 'walkin', string][] = [['auto', 'Tự động'], ['booking', 'Có dùng đặt lịch Lumio'], ['walkin', 'Không dùng đặt lịch Lumio']];
  return (
    <div style={{ flexBasis: '100%', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', color: C.ink, fontWeight: 400 }}>
      <b style={{ fontSize: 14 }}>Cách đo:</b>
      <span role="radiogroup" aria-label="Cách đo" style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
        {opts.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={mode.choice === k} disabled={busy} onClick={async () => { setBusy(true); await onPick(k); setBusy(false); }}
            style={{ border: `1px solid ${mode.choice === k ? EDIT : C.line}`, background: mode.choice === k ? EDIT : C.panel, color: mode.choice === k ? '#fff' : C.ink, borderRadius: 3, padding: '5px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{label}</button>
        ))}
      </span>
      <span style={{ fontSize: 13, color: C.mute }}>{mode.mode === 'walkin' ? 'Đang đo theo khách liên hệ (gọi, chỉ đường, web, tin nhắn).' : 'Đang đo theo lịch hẹn trên Lumio.'} {mode.reason}</span>
    </div>
  );
}

type RolloutStep = { key: string; no: number; name: string; work: string; when: string; see: string | null; status: 'done' | 'doing' | 'todo' | 'client'; auto: boolean; evidence: string; note: string; markedAt: string | null; markedBy: string | null; custom?: boolean; internal?: string; editedAt?: string | null };
const STEP_ST: Record<RolloutStep['status'], [string, string, string]> = { done: ['Hoàn thành', C.go, C.goBg], doing: ['Đang làm', C.blue, C.blueBg], todo: ['Chưa làm', C.faint, C.soft], client: ['Chờ tiệm', C.warn, C.warnBg] };
const SEE_NAME: Record<string, string> = { 'khu-vuc': 'Thứ hạng theo khu vực', 'thay-gi': 'Khách thấy gì trên Google', 'danh-gia': 'Đánh giá', khach: 'Khách đặt lịch, đến tiệm', 'he-thong': 'Hệ thống' };
/** rt527: steps grouped by the month they belong to ("Tháng 1, rồi hằng tháng" → Tháng 1); weekly/monthly work last. */
const groupOf = (when: string): { key: number; label: string } => {
  const m = /Tháng\s*(\d+)/i.exec(when);
  return m ? { key: Number(m[1]), label: `Tháng thứ ${m[1]} của kế hoạch` } : { key: 99, label: 'Làm thường xuyên' };
};
const inputSt: CSSProperties = { width: '100%', boxSizing: 'border-box', border: `1px solid ${C.line}`, borderRadius: 3, padding: '8px 10px', fontSize: 14, fontFamily: 'inherit' };

/** rt459 + rt527: the steps — what each means, its month, what the system sees, the specialist's mark; the team edits them here. */
function Rollout({ steps, phone, canEdit, go, onSaved, patch }: { steps: RolloutStep[]; phone: boolean; canEdit: boolean; go: (id: string) => void; onSaved: () => void; patch?: (body: Record<string, unknown>) => Promise<boolean> }) {
  const { token } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const [st, setSt] = useState<RolloutStep['status']>('doing');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [when, setWhen] = useState('');
  const [internal, setInternal] = useState('');
  const [work, setWork] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const done = steps.filter((x) => x.status === 'done').length;
  const edit = (x: RolloutStep) => { setOpen(x.key); setSt(x.status); setNote(x.note); setName(x.name); setWhen(x.when); setInternal(x.internal ?? ''); setWork(x.work); setErr(''); };
  const addNew = () => { setOpen('new'); setSt('todo'); setNote(''); setName(''); setWhen('Tháng 1'); setInternal(''); setWork(''); setErr(''); };
  const save = async (x: RolloutStep | null) => {
    if (!name.trim()) { setErr('Nhập tên việc.'); return; }
    setBusy(true); setErr('');
    try {
      if (!x || x.custom) {
        const ok = await patch?.({ kind: 'custom', id: x ? x.key.slice(2) : undefined, name, work, when, status: st, note, internal });
        if (!ok) throw new Error('Chưa lưu được.');
      } else {
        await apiFetch(`/growth/rollout/${x.key}`, { method: 'PATCH', token, body: { status: st, note } } as never);
        if (patch && (name !== x.name || when !== x.when || internal !== (x.internal ?? ''))) await patch({ kind: 'step', key: x.key, name, when, internal });
      }
      setOpen(null); onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Chưa lưu được.'); }
    finally { setBusy(false); }
  };
  const remove = async (x: RolloutStep) => { setBusy(true); await patch?.({ kind: 'removeCustom', id: x.key.slice(2) }); setBusy(false); setOpen(null); };
  const form = (x: RolloutStep | null) => (
    <div style={{ display: 'grid', gap: 8, marginTop: 6, padding: 12, borderRadius: 3, background: EDIT_BG }}>
      {patch && <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Tên việc<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} style={inputSt} /></label>}
      {patch && (!x || x.custom) && <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Làm gì (một dòng)<input value={work} onChange={(e) => setWork(e.target.value)} maxLength={200} style={inputSt} /></label>}
      {patch && (
        <div style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Tháng
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[...(WHEN_CHOICES.includes(when) ? [] : [when]), ...WHEN_CHOICES].map((w) => (
              <button key={w} type="button" onClick={() => setWhen(w)} style={{ border: `1px solid ${when === w ? EDIT : C.line}`, background: when === w ? EDIT : C.panel, color: when === w ? '#fff' : C.ink, borderRadius: 2, padding: '5px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{w}</button>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Trạng thái
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(Object.keys(STEP_ST) as RolloutStep['status'][]).map((k) => (
            <button key={k} type="button" onClick={() => setSt(k)} style={{ border: `1px solid ${st === k ? C.ink : C.line}`, background: st === k ? C.ink : C.panel, color: st === k ? '#fff' : C.ink, borderRadius: 2, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{STEP_ST[k][0]}</button>
          ))}
        </div>
      </div>
      <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Ghi chú cho khách
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="Ví dụ: Đã sửa danh mục chính thành Nail salon, thêm 18 dịch vụ và giờ lễ." style={{ ...inputSt, resize: 'vertical' }} />
      </label>
      {patch && <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600 }}>Ghi chú nội bộ (khách không thấy)<input value={internal} onChange={(e) => setInternal(e.target.value)} maxLength={300} style={inputSt} /></label>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={busy} onClick={() => void save(x)} style={{ border: 0, background: EDIT, color: '#fff', borderRadius: 2, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        <button type="button" onClick={() => setOpen(null)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Huỷ</button>
        {x?.custom && <button type="button" disabled={busy} onClick={() => void remove(x)} style={{ ...linkBtn, padding: 0, fontSize: 13, color: C.bad }}>Xoá việc này</button>}
        {err && <span style={{ fontSize: 13, color: C.bad }}>{err}</span>}
      </div>
    </div>
  );
  // Grouped by month, in order; inside a month the steps keep their order.
  const groups = new Map<number, { label: string; rows: RolloutStep[] }>();
  for (const x of steps) { const g = groupOf(x.when); if (!groups.has(g.key)) groups.set(g.key, { label: g.label, rows: [] }); groups.get(g.key)!.rows.push(x); }
  const ordered = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 20 }}>{done}/{steps.length}</b><span style={{ fontSize: 15 }}>việc đã hoàn thành</span>
        <span style={{ flex: '1 1 160px', height: 8, background: C.soft, borderRadius: 4, overflow: 'hidden', maxWidth: 320 }}><i style={{ display: 'block', height: '100%', width: `${(done / Math.max(1, steps.length)) * 100}%`, background: C.go }} /></span>
      </div>
      <div style={{ ...box, padding: '0 16px' }}>
        {ordered.map((g, gi) => (
          <div key={g.label}>
            <div style={{ margin: '0 -16px', padding: '8px 16px', background: C.soft, borderTop: gi ? `1px solid ${C.line}` : 0, fontSize: 13, fontWeight: 700, color: C.mute, letterSpacing: '.03em' }}>{g.label}</div>
            {g.rows.map((x, i) => {
              const [t, c, bg] = STEP_ST[x.status];
              const fresh = recent(x.editedAt || x.markedAt);
              return (
                <div key={x.key} style={{ display: 'grid', gridTemplateColumns: phone ? '30px minmax(0,1fr)' : '30px 190px minmax(0,1fr) 130px', gap: phone ? 10 : 14, padding: '14px 0', borderTop: i ? `1px solid ${C.line}` : 0, alignItems: 'start' }}>
                  <span style={{ width: 28, height: 28, borderRadius: 2, background: x.status === 'done' ? C.go : x.custom ? C.mute : C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13 }}>{x.status === 'done' ? '✓' : x.no}</span>
                  <div style={{ display: 'grid', gap: 2 }}>
                    <b style={{ fontSize: 15 }}>{x.name}</b>
                    <span style={{ fontSize: 13, color: C.faint }}>Lộ trình: {x.when}</span>
                    {fresh && <span style={{ marginTop: 2 }}><NewTag /></span>}
                    {phone && <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 2, padding: '2px 9px', justifySelf: 'start', marginTop: 4 }}>{t}</span>}
                  </div>
                  <div style={{ display: 'grid', gap: 4, gridColumn: phone ? '2' : undefined }}>
                    {x.work && <div style={{ fontSize: 15 }}>{x.work}</div>}
                    {x.evidence && <div style={{ fontSize: 14, color: C.mute }}><span style={{ color: C.faint }}>Hệ thống thấy:</span> {x.evidence}</div>}
                    {x.note && <div style={{ fontSize: 14 }}><span style={{ color: C.faint }}>Chuyên viên:</span> {x.note}{x.markedBy ? <span style={{ color: C.faint }}> · {x.markedBy}{x.markedAt ? `, ${dShort(x.markedAt.slice(0, 10))}` : ''}</span> : null}</div>}
                    {canEdit && x.internal && <div style={{ fontSize: 13, color: EDIT }}>Nội bộ: {x.internal}</div>}
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                      {x.see && <button type="button" onClick={() => go(x.see!)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Xem: {SEE_NAME[x.see] ?? 'mục liên quan'}</button>}
                      {canEdit && open !== x.key && <button type="button" onClick={() => edit(x)} style={{ ...linkBtn, padding: 0, fontSize: 13, color: EDIT }}>✎ Sửa</button>}
                    </div>
                    {canEdit && open === x.key && form(x)}
                  </div>
                  {!phone && <span style={{ fontSize: 12, fontWeight: 700, color: c, background: bg, borderRadius: 2, padding: '4px 10px', justifySelf: 'end', whiteSpace: 'nowrap' }}>{t}{x.auto ? ' · tự động' : ''}</span>}
                </div>
              );
            })}
          </div>
        ))}
        {canEdit && patch && (
          <div style={{ padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
            {open === 'new' ? form(null) : <button type="button" onClick={addNew} style={{ ...linkBtn, padding: 0, fontSize: 14, fontWeight: 600, color: EDIT, textDecoration: 'none' }}>＋ Thêm việc riêng cho tiệm</button>}
          </div>
        )}
      </div>
    </div>
  );
}

type OwnerQ = { key: string; q: string; answer: 'yes' | 'no' | 'same' | 'unknown' | 'none'; big: string; sub: string; source: string; fix?: string; see?: string };
const ANS: Record<OwnerQ['answer'], [string, string, string]> = { yes: ['Có', C.go, C.goBg], no: ['Chưa', C.bad, '#fef3f2'], same: ['Như tháng trước', C.mute, C.soft], unknown: ['Chưa đo được', C.warn, C.warnBg], none: ['Không áp dụng', C.faint, C.soft] };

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
              <span style={{ fontSize: 12, fontWeight: 600, color: c, background: bg, borderRadius: 2, padding: '2px 8px', whiteSpace: 'nowrap' }}>{t}</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 600, fontFamily: serif, lineHeight: 1.2, color: q.answer === 'unknown' ? C.warn : C.ink }}>{q.big}</div>
            {q.sub && <div style={{ fontSize: 14, color: C.mute }}>{q.sub}</div>}
            {q.fix && <div style={{ fontSize: 14 }}><b>Cách đo được:</b> {q.fix}</div>}
            <div style={{ fontSize: 12, color: C.faint }}>Nguồn: {q.source}</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {q.see && <button type="button" onClick={() => go(q.see!)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>Xem chi tiết</button>}
              {canEdit && q.key === 'ads' && <button type="button" onClick={() => setOpen((x) => !x)} style={{ ...linkBtn, padding: 0, fontSize: 13 }}>{open ? 'Đóng' : 'Nhập tiền quảng cáo tháng này'}</button>}
            </div>
            {canEdit && q.key === 'ads' && open && (
              <div style={{ display: 'grid', gap: 8, padding: 10, borderRadius: 3, background: C.soft }}>
                <label style={{ display: 'grid', gap: 3, fontSize: 13 }}>Facebook / Instagram ($)<input inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 3, padding: '7px 10px', fontSize: 14 }} /></label>
                <label style={{ display: 'grid', gap: 3, fontSize: 13 }}>Google Ads ($)<input inputMode="decimal" value={goog} onChange={(e) => setGoog(e.target.value)} style={{ border: `1px solid ${C.line}`, borderRadius: 3, padding: '7px 10px', fontSize: 14 }} /></label>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <button type="button" onClick={() => void save()} style={{ border: 0, background: C.ink, color: '#fff', borderRadius: 2, padding: '7px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Lưu</button>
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
        <div style={{ display: 'flex', height: 14, borderRadius: 3, overflow: 'hidden' }}>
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
