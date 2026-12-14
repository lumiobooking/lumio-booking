'use client';

/**
 * rt416 — THE SEO REPORT EVERY SALON GETS.
 *
 * The agency's own report (overview, Google Search, on-page / off-page work,
 * target keywords, keyword tracking, daily articles), for ONE salon, from
 * that salon's data. The same component serves the owner inside Lumio and the
 * no-login link (`publicToken`), which only reads.
 *
 * A number Lumio does not have is shown as "chưa nối", never as 0.
 */
import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';

type Status = 'done' | 'running' | 'doing' | 'todo' | 'client';
type Group = 'tech' | 'onpage' | 'offpage';
interface LogItem { id?: string; month: string; group: Group; item: string; detail: string; status: Status; date: string | null; auto?: boolean; std?: boolean; locked?: boolean }
interface Report {
  salon: string; site: string | null; today: string; updatedAt: string;
  totals: { sitePosts: number | null; existingPosts: number | null; siteWords: number | null; phrases: number | null; industry: number; posts: number; words: number; longPosts: number; keywords: number; keywordsPublished: number; keywordsLeft: number; posts30: number; words30: number; avgWords: number; lastPost: string | null; categories: { name: string; posts: number; words: number }[]; perWeek: { week: string; posts: number }[] };
  keywords: { n: number; keyword: string; title: string; category: string; status: 'published' | 'approved' | 'draft' | 'writing' | 'waiting'; date: string | null; url: string | null; phrases: number | null }[];
  industry: { count: number; clusters: { name: string; count: number }[]; items: { cluster: string; keyword: string }[] };
  posts: { date: string; title: string; category: string; url: string | null; words: number; long: boolean; keyword: string; kind?: 'lumio' | 'existing' }[];
  log: LogItem[]; logSummary: { month: string; group: Group; total: number; done: number }[]; logStatus: Record<Status, number>;
  posting: { on: boolean; perWeek: number; hour: string; auto: boolean };
  google: { range: { from: string; to: string } | null; gsc: { clicks: number; impressions: number; ctr: number; position: number; queries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[]; days: { date: string; clicks: number; impressions: number }[] } | null; gscError: string | null; ga4: { sessions: number; views: number; users: number; pages: { path: string; sessions: number; views: number }[]; days: { date: string; sessions: number; views: number }[] } | null; ga4Error: string | null; gscSet: boolean; ga4Set: boolean; readAt: string | null };
  profile: { connected: boolean; rating: number | null; ratingCount: number | null };
  canChange?: boolean; settings?: { gscSite: string | null; ga4Property: string | null; linkToken: string | null }; googleEmail?: string | null;
}

const INK = '#1b2540', SOFT = '#5b6783', MUTE = '#6b7791', LINE = '#dde3ee', HAIR = '#e6eaf2', PRI = '#5548e0';
const panel: CSSProperties = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 8, minWidth: 0 };
const lab: CSSProperties = { fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5 };
const pri: CSSProperties = { minHeight: 36, padding: '0 14px', borderRadius: 7, border: '1px solid #4a3fd0', background: PRI, color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const sec: CSSProperties = { minHeight: 36, padding: '0 12px', borderRadius: 7, border: '1px solid #cfd6e4', background: '#fff', color: INK, fontSize: 13, fontWeight: 500, cursor: 'pointer' };
const lnk: CSSProperties = { background: 'none', border: 0, padding: 0, color: '#4a3fd0', fontSize: 13, fontWeight: 500, textDecoration: 'underline', textUnderlineOffset: 2, cursor: 'pointer', minHeight: 32 };
const th: CSSProperties = { fontSize: 11, fontWeight: 600, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'left', padding: '9px 14px', borderBottom: `1px solid ${HAIR}`, background: '#f8fafd', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 14px', borderBottom: '1px solid #eef1f6', fontSize: 13, verticalAlign: 'top' };
const input: CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 38, padding: '6px 10px', border: '1px solid #cfd6e4', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', color: INK, background: '#fff' };
const nf = (n: number) => n.toLocaleString('en-US');
const dmy = (d: string | null) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}/${d.slice(0, 4)}` : '');
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
const ST: Record<Status, [string, string]> = { done: ['Hoàn thành', '#1f9d55'], running: ['Đang chạy', '#0e9aa7'], doing: ['Đang làm', '#2563eb'], todo: ['Chưa làm', '#9aa5bd'], client: ['Chờ khách', '#d9822b'] };
const GR: Record<Group, string> = { tech: 'Kỹ thuật & đo lường', onpage: 'Onpage', offpage: 'Offpage' };
const KW: Record<Report['keywords'][number]['status'], [string, string]> = { published: ['Đã đăng', '#1f9d55'], approved: ['Đã duyệt, chờ đăng', '#2563eb'], draft: ['Đã viết, chờ duyệt', '#d9822b'], writing: ['Chờ đăng', '#9aa5bd'], waiting: ['Chờ đăng', '#9aa5bd'] };
const TABS = [['overview', 'Tổng quan'], ['google', 'Hiệu quả Google Search'], ['work', 'Công việc Onpage & Offpage'], ['keywords', 'Từ khóa mục tiêu'], ['track', 'Theo dõi từ khóa & bài viết'], ['posts', 'Bài viết cập nhật hằng ngày']] as const;
type Tab = (typeof TABS)[number][0];

const Dot = ({ c }: { c: string }) => <span style={{ width: 8, height: 8, borderRadius: '50%', background: c, flex: 'none', display: 'inline-block' }} />;
const Pill = ({ s }: { s: Status }) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: 13 }}><Dot c={ST[s][1]} />{ST[s][0]}</span>;
function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return <div style={{ ...panel, padding: '12px 14px' }}><div style={lab}>{label}</div><div style={{ fontSize: 24, fontWeight: 700, color: INK, marginTop: 4, fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>{value}</div>{note && <div style={{ fontSize: 12, color: MUTE, marginTop: 3 }}>{note}</div>}</div>;
}
function Bars({ rows, unit }: { rows: { name: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <div style={{ display: 'grid', gap: 8 }}>{rows.map((r) => (
    <div key={r.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 34%) minmax(0,1fr) auto', gap: 10, alignItems: 'center', fontSize: 13 }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
      <span style={{ height: 10, background: '#eef1f6', borderRadius: 3, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${Math.max(2, (r.value / max) * 100)}%`, background: PRI }} /></span>
      <span style={{ color: SOFT, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{nf(r.value)} {unit}</span>
    </div>))}</div>;
}
/** Two series by day, each on its own scale, labelled; no library. */
function Lines({ days, a, b }: { days: { date: string; a: number; b: number }[]; a: string; b: string }) {
  if (days.length < 2) return <div style={{ fontSize: 13, color: MUTE }}>Chưa đủ ngày có số liệu để vẽ biểu đồ.</div>;
  const W = 640, H = 150, P = 6;
  const path = (k: 'a' | 'b') => { const max = Math.max(1, ...days.map((d) => d[k])); return days.map((d, i) => `${i ? 'L' : 'M'}${(P + (i / (days.length - 1)) * (W - 2 * P)).toFixed(1)},${(H - P - (d[k] / max) * (H - 2 * P)).toFixed(1)}`).join(' '); };
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${a} và ${b} theo ngày`} preserveAspectRatio="none" style={{ width: '100%', height: 150, display: 'block' }}>
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="#dde3ee" />
        <path d={path('b')} fill="none" stroke="#d9822b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={path('a')} fill="none" stroke={PRI} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, color: MUTE, marginTop: 4, flexWrap: 'wrap' }}>
        <span>{dm(days[0].date)} – {dm(days[days.length - 1].date)}</span>
        <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Dot c={PRI} />{a} (cao nhất {nf(Math.max(...days.map((d) => d.a)))}/ngày)</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Dot c="#d9822b" />{b} (cao nhất {nf(Math.max(...days.map((d) => d.b)))}/ngày)</span></span>
      </div>
    </div>
  );
}
/** Share of a whole as one bar with its legend (the report's donuts, readable on a phone). */
function Share({ parts }: { parts: { name: string; value: number; color: string }[] }) {
  const total = Math.max(1, parts.reduce((n, p) => n + p.value, 0));
  return (
    <div>
      <div style={{ display: 'flex', height: 14, borderRadius: 4, overflow: 'hidden', background: '#eef1f6' }}>{parts.filter((p) => p.value > 0).map((p) => <span key={p.name} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}</div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, fontSize: 13 }}>{parts.map((p) => <span key={p.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot c={p.color} />{p.name}: <b style={{ fontWeight: 600 }}>{nf(p.value)}</b> ({Math.round((p.value / total) * 100)}%)</span>)}</div>
    </div>
  );
}

/** rt423 — Google, connected by Lumio through the WordPress plugin. */
interface GoogleView { step: string; site: string | null; pluginVersion: string | null; email: string | null; lastError: string | null; lastTryAt: string | null; ga4Mode: 'matched' | 'created' | null; sitemap: string | null; steps: { key: string; label: string; status: 'done' | 'doing' | 'todo' }[] }
function GoogleAuto({ token, phone, onDone }: { token: string | null; phone: boolean; onDone: () => void }) {
  const [v, setV] = useState<GoogleView | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (token) apiFetch<GoogleView>('/ai-office/seo-report/google', { token, quiet: true } as never).then(setV).catch(() => undefined); }, [token]);
  if (!v) return null;
  const run = async () => {
    setBusy(true); setErr(null);
    try { const x = await apiFetch<GoogleView>('/ai-office/seo-report/google/run', { token, method: 'POST', body: {} }); setV(x); if (x.step === 'done') onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Có lỗi, thử lại.'); } finally { setBusy(false); }
  };
  const mark = { done: 'Xong', doing: 'Đang làm', todo: 'Chưa' } as const;
  const color = { done: '#15803d', doing: '#8a5a12', todo: MUTE } as const;
  const head = v.step === 'site' ? 'Website chưa nối plugin Lumio.' : v.step === 'plugin' ? `Website đang dùng plugin ${v.pluginVersion ?? 'cũ'}. Cần bản 1.8.2 trở lên.` : v.step === 'done' ? 'Đã nối xong. Google cần vài ngày để có số liệu đầu tiên.' : 'Lumio đang tự nối. Mỗi bước tự chạy lại khoảng mỗi giờ.';
  return (
    <div style={{ ...panel, padding: '14px 16px', display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <b style={{ fontSize: 14, fontWeight: 600 }}>Nối Google tự động</b>
        <span style={{ fontSize: 12, color: MUTE, overflowWrap: 'anywhere' }}>{v.site ?? 'Chưa có website'}</span>
      </div>
      <div style={{ fontSize: 13, color: '#3d4863' }}>{head}</div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'repeat(2, minmax(0,1fr))', gap: '4px 18px' }}>
        {v.steps.map((x) => <div key={x.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '5px 0', borderBottom: `1px solid ${HAIR}` }}><span>{x.label}</span><span style={{ color: color[x.status], fontWeight: 500, whiteSpace: 'nowrap' }}>{mark[x.status]}</span></div>)}
      </div>
      {v.ga4Mode === 'matched' && <div style={{ fontSize: 12, color: MUTE }}>Website đã có GA4 riêng, Lumio dùng luôn GA4 đó và không gắn thêm mã.</div>}
      {v.lastError && <div style={{ fontSize: 13, color: '#8a5a12', background: '#fffaf0', border: '1px solid #f5d9a8', borderRadius: 6, padding: '8px 10px' }}>{v.lastError}</div>}
      {err && <div style={{ fontSize: 13, color: '#991b1b' }}>{err}</div>}
      {(v.step === 'site' || v.step === 'plugin') && <div style={{ fontSize: 13, color: '#3d4863' }}>Cài plugin Lumio bản thử 1.8.2 trên website (mục Bài viết website có file tải về), dán khoá của tiệm, rồi quay lại đây.</div>}
      {v.step !== 'site' && v.step !== 'plugin' && v.step !== 'done' && <div><button type="button" style={sec} disabled={busy} onClick={() => void run()}>{busy ? 'Đang hỏi Google…' : 'Chạy bước tiếp theo ngay'}</button></div>}
    </div>
  );
}

export function SeoReport({ publicToken, load, bare }: { publicToken?: string; /** rt421: inside the client's plan link — the link's own door fetches the report */ load?: () => Promise<unknown>; /** no title band: the page around it already names the salon */ bare?: boolean }) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [r, setR] = useState<Report | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [gsc, setGsc] = useState(''); const [ga4, setGa4] = useState('');
  const [add, setAdd] = useState<{ item: string; detail: string; group: Group; status: Status } | null>(null);
  const [allKw, setAllKw] = useState(false);
  const [allInd, setAllInd] = useState(false);
  const [month, setMonth] = useState('');
  const isPublic = publicToken !== undefined || !!load;

  const take = useCallback((x: Report) => { setR(x); setGsc(x.settings?.gscSite ?? ''); setGa4(x.settings?.ga4Property ?? ''); }, []);
  useEffect(() => {
    if (load) { load().then((x) => take(x as Report)).catch(() => setMsg({ ok: false, text: 'Chưa tải được báo cáo. Anh/chị thử lại sau ít phút.' })); return; }
    if (isPublic) { apiFetch<Report>(`/public/seo-report/${encodeURIComponent(publicToken ?? '')}`, { quiet: true } as never).then(take).catch(() => setMsg({ ok: false, text: 'Link báo cáo này không còn dùng được. Anh/chị hỏi lại tiệm hoặc Lumio để lấy link mới.' })); return; }
    if (!token) return;
    apiFetch<Report>('/ai-office/seo-report', { token, quiet: true } as never).then(take).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Không tải được báo cáo.' }));
  }, [isPublic, publicToken, token, take, load]);

  const act = async (key: string, path: string, body: unknown, done?: string) => {
    setBusy(key); setMsg(null);
    try { const x = await apiFetch<Report | { linkToken: string | null }>(`/ai-office/seo-report${path}`, { token, method: 'POST', body: body ?? {} }); if (done) setMsg({ ok: true, text: done }); return x; }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Có lỗi, thử lại.' }); return null; }
    finally { setBusy(null); }
  };

  const wrap: CSSProperties = { background: '#eef2f8', color: INK, borderRadius: 10, padding: isPublic ? 0 : phone ? '16px max(12px, env(safe-area-inset-right, 0px)) 20px max(12px, env(safe-area-inset-left, 0px))' : 24, display: 'grid', gap: 14, minWidth: 0, fontSize: 14 };
  if (!r) return <div style={{ ...panel, padding: 20, color: msg ? '#991b1b' : INK }}>{msg?.text ?? 'Đang tải báo cáo…'}</div>;
  const t = r.totals, g = r.google, can = !!r.canChange && !isPublic;
  const linkUrl = r.settings?.linkToken && typeof window !== 'undefined' ? `${window.location.origin}/report/${r.settings.linkToken}` : null;
  const open = r.log.filter((x) => x.status !== 'done' && x.status !== 'running').slice(0, 4);
  const workDone = r.logStatus.done + r.logStatus.running;
  const kwShown = allKw ? r.keywords : r.keywords.slice(0, 15);
  const noNum = (set: boolean) => (set ? 'Chưa đọc được' : 'Chưa nối');
  const none = (set: boolean) => <span style={{ fontSize: 16, color: MUTE }}>{noNum(set)}</span>;
  const pending = r.keywords.filter((k) => k.status !== 'published'), live = r.keywords.filter((k) => k.status === 'published');
  const mark = (id: string, status: Status) => void act('std', `/checklist/${id}`, { status }).then((y) => { if (y && 'totals' in y) take(y); });

  return (
    <div style={wrap}>
      {!bare && <div style={{ background: INK, color: '#fff', borderRadius: 8, padding: phone ? '14px 16px' : '16px 20px', display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase', color: '#b9c2d8' }}>Báo cáo & Lộ trình</div>
          <h1 style={{ margin: '2px 0 0', fontSize: phone ? 20 : 22, fontWeight: 700, letterSpacing: -0.2, color: '#fff' }}>{r.salon}</h1>
          <div style={{ fontSize: 13, color: '#c8d0e3', marginTop: 4, lineHeight: 1.5 }}>{r.site ?? 'Chưa nối website'} · Thực hiện bởi Lumio · Dữ liệu tự động cập nhật từ Google Search Console, GA4 và website · {dmy(r.today)}</div>
        </div>
        {can && <Link href="/salon/office/eval" style={{ ...sec, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Đánh giá & kế hoạch cho khách</Link>}
        {can && <Link href="/salon/office/site-articles" style={{ ...sec, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Lịch từ khoá và bài viết</Link>}
      </div>}

      {msg && <div role="status" style={{ ...panel, padding: '10px 14px', borderColor: msg.ok ? '#a7f3d0' : '#fecaca', background: msg.ok ? '#f0fdf4' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b' }}>{msg.text}</div>}

      <div role="tablist" aria-label="Các phần của báo cáo" style={{ ...panel, display: 'flex', overflowX: 'auto', padding: 4, gap: 2 }}>
        {TABS.map(([k, name], i) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ minHeight: 36, padding: '0 14px', border: 0, borderRadius: 6, background: tab === k ? '#eceafd' : 'transparent', color: tab === k ? '#3a30b8' : SOFT, fontSize: 13, fontWeight: tab === k ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>{i + 1}. {name}</button>
        ))}
      </div>

      {tab === 'overview' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(6, minmax(0,1fr))', gap: 10 }}>
          <Stat label="Lượt nhấp" value={g.gsc ? nf(g.gsc.clicks) : none(g.gscSet)} note="Google Search" />
          <Stat label="Lượt hiển thị" value={g.gsc ? nf(g.gsc.impressions) : none(g.gscSet)} note="Google Search" />
          <Stat label="CTR" value={g.gsc ? `${(g.gsc.ctr * 100).toFixed(2)}%` : none(g.gscSet)} note="Google Search" />
          <Stat label="Vị trí trung bình" value={g.gsc ? g.gsc.position.toFixed(2) : none(g.gscSet)} note="Google Search" />
          <Stat label="Số lượt xem" value={g.ga4 ? nf(g.ga4.views) : none(g.ga4Set)} note="GA4" />
          <Stat label="Tổng số người dùng" value={g.ga4 ? nf(g.ga4.users) : none(g.ga4Set)} note="GA4" />
          <Stat label="Tổng bài viết trên website" value={nf(t.sitePosts ?? t.posts)} note={t.sitePosts === null ? 'bài Lumio đã đăng' : `${nf(t.existingPosts ?? 0)} bài có sẵn`} />
          <Stat label="Tổng số từ nội dung" value={nf(t.siteWords ?? t.words)} note={t.avgWords ? `bài mới TB ${nf(t.avgWords)} từ` : undefined} />
          <Stat label="Từ khóa mục tiêu" value={nf(t.keywords)} note={t.keywords ? `${nf(t.keywordsPublished)} đã có bài` : undefined} />
          <Stat label="Cụm từ khóa phụ đã phủ" value={t.phrases === null ? <span style={{ fontSize: 16, color: MUTE }}>Chưa có</span> : nf(t.phrases)} note={t.industry ? `trên ${nf(t.industry)} từ khóa ngành` : 'cần danh sách từ khóa ngành'} />
          <Stat label="Hạng mục đã triển khai" value={nf(workDone)} note={`trên ${r.log.length} hạng mục`} />
          <Stat label="Bài mới đã đăng" value={nf(t.posts)} note={r.posting.on ? (r.posting.perWeek === 7 ? `1 bài/ngày lúc ${r.posting.hour.replace(/^0/, '')}` : `${r.posting.perWeek} bài/tuần`) : 'lịch đăng đang tắt'} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Google Search: lượt nhấp & lượt hiển thị theo ngày</div>{g.gsc ? <Lines days={g.gsc.days.map((d) => ({ date: d.date, a: d.clicks, b: d.impressions }))} a="Lượt nhấp" b="Lượt hiển thị" /> : <div style={{ fontSize: 13, color: MUTE, lineHeight: 1.5 }}>{g.gscError ?? 'Chưa nối Google Search Console của website nên chưa có số liệu.'}</div>}</div>
          <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Website (GA4): phiên truy cập & lượt xem theo ngày</div>{g.ga4 ? <Lines days={g.ga4.days.map((d) => ({ date: d.date, a: d.sessions, b: d.views }))} a="Phiên" b="Lượt xem" /> : <div style={{ fontSize: 13, color: MUTE, lineHeight: 1.5 }}>{g.ga4Error ?? 'Chưa nối Google Analytics 4 của website nên chưa có số liệu.'}</div>}</div>
        </div>
        <div style={{ ...panel, padding: '14px 16px' }}>
          <div style={{ ...lab, marginBottom: 6 }}>Việc kế tiếp</div>
          {open.length ? open.map((x, i) => (
            <div key={(x.id ?? x.item) + i} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: i < open.length - 1 ? '1px solid #eef1f6' : 0, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 14 }}>{x.item}</div><div style={{ fontSize: 13, color: SOFT, lineHeight: 1.45 }}>{GR[x.group]} · {x.detail}</div></div><Pill s={x.status} />
            </div>)) : <div style={{ fontSize: 13, color: SOFT }}>Mọi hạng mục trong kế hoạch đã hoàn thành.</div>}
          <button type="button" style={{ ...lnk, marginTop: 6 }} onClick={() => setTab('work')}>Xem cả kế hoạch công việc</button>
        </div>
      </>)}

      {tab === 'google' && (<>
        {!g.gsc && !g.ga4 && <div style={{ ...panel, padding: '12px 16px', borderColor: '#f5d9a8', background: '#fffaf0', fontSize: 13, lineHeight: 1.55, color: '#3d4863' }}>{g.gscError ?? g.ga4Error ?? 'Phần này lấy số liệu thẳng từ Google Search Console và Google Analytics 4 của website. Hiện website chưa chia sẻ hai nguồn này với Lumio nên chưa có số để hiển thị.'}</div>}
        {g.gsc && (<>
          <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Google Search: lượt nhấp và lượt hiển thị theo ngày{g.range ? ` (${dm(g.range.from)} – ${dm(g.range.to)})` : ''}</div><Lines days={g.gsc.days.map((d) => ({ date: d.date, a: d.clicks, b: d.impressions }))} a="Lượt nhấp" b="Lượt hiển thị" /></div>
          <div style={{ ...panel, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
              <thead><tr>{['Từ khoá khách tìm thấy website trên Google', 'Lượt nhấp', 'Hiển thị', 'CTR', 'Vị trí TB'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>{g.gsc.queries.map((q) => <tr key={q.query}><td style={{ ...td, fontWeight: 500 }}>{q.query}</td><td style={td}>{nf(q.clicks)}</td><td style={td}>{nf(q.impressions)}</td><td style={td}>{(q.ctr * 100).toFixed(1)}%</td><td style={td}>{q.position.toFixed(1)}</td></tr>)}
                {!g.gsc.queries.length && <tr><td colSpan={5} style={{ ...td, color: MUTE }}>Google chưa ghi nhận từ khoá nào trong khoảng thời gian này.</td></tr>}</tbody>
            </table>
          </div>
        </>)}
        {g.gsc === null && g.gscError && (g.ga4 !== null) && <div style={{ ...panel, padding: '12px 16px', fontSize: 13, color: '#8a5a12', background: '#fffaf0', borderColor: '#f5d9a8' }}>{g.gscError}</div>}
        {g.ga4 && (
          <div style={{ ...panel, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 420 }}>
              <thead><tr>{['Trang được truy cập nhiều nhất (GA4)', 'Phiên', 'Lượt xem'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>{g.ga4.pages.map((p) => <tr key={p.path}><td style={{ ...td, fontWeight: 500, overflowWrap: 'anywhere' }}>{p.path}</td><td style={td}>{nf(p.sessions)}</td><td style={td}>{nf(p.views)}</td></tr>)}
                {!g.ga4.pages.length && <tr><td colSpan={3} style={{ ...td, color: MUTE }}>Chưa có lượt truy cập trong khoảng thời gian này.</td></tr>}</tbody>
            </table>
          </div>)}
        {g.ga4 === null && g.ga4Error && g.gsc !== null && <div style={{ ...panel, padding: '12px 16px', fontSize: 13, color: '#8a5a12', background: '#fffaf0', borderColor: '#f5d9a8' }}>{g.ga4Error}</div>}
        {can && <GoogleAuto token={token} phone={phone} onDone={() => void act('ref', '/refresh', {}).then((x) => { if (x && 'totals' in x) take(x); })} />}
        {can && (
          <div style={{ ...panel, padding: '14px 16px', display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 14, fontWeight: 600 }}>Nối tay (khi website không dùng plugin Lumio)</b>
            <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7, fontSize: 13, color: '#3d4863' }}>
              <li>Thêm email này làm người dùng (chỉ xem) trong Search Console và GA4 của website: {r.googleEmail ? <b style={{ userSelect: 'all', overflowWrap: 'anywhere', color: INK }}>{r.googleEmail}</b> : <span style={{ color: '#991b1b' }}>máy chủ Lumio chưa cài tài khoản Google</span>}</li>
              <li>Nhập địa chỉ website đúng như trong Search Console, và mã tài sản GA4 (chỉ gồm chữ số).</li>
              <li>Bấm Lưu. Lumio chỉ đọc số liệu, không sửa được gì trên Google của tiệm.</li>
            </ol>
            <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1.3fr) minmax(0,1fr) auto auto', gap: 8, alignItems: 'end' }}>
              <label style={lab}>Search Console<input value={gsc} onChange={(e) => setGsc(e.target.value)} placeholder="sc-domain:tenmien.com" style={{ ...input, marginTop: 4, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
              <label style={lab}>Mã tài sản GA4<input value={ga4} onChange={(e) => setGa4(e.target.value)} placeholder="566282442" inputMode="numeric" style={{ ...input, marginTop: 4, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
              <button type="button" style={pri} disabled={busy === 'set'} onClick={() => void act('set', '/settings', { gscSite: gsc, ga4Property: ga4 }, 'Đã lưu và đọc lại số liệu Google.').then((x) => { if (x && 'totals' in x) take(x); })}>{busy === 'set' ? 'Đang đọc Google…' : 'Lưu'}</button>
              <button type="button" style={sec} disabled={busy === 'ref'} onClick={() => void act('ref', '/refresh', {}, 'Đã đọc lại số liệu Google.').then((x) => { if (x && 'totals' in x) take(x); })}>Đọc lại</button>
            </div>
            {g.readAt && <div style={{ fontSize: 12, color: MUTE }}>Đọc Google lần cuối: {new Date(g.readAt).toLocaleString('vi-VN')}. Lumio tự đọc lại mỗi 6 giờ.</div>}
          </div>)}
      </>)}

      {tab === 'work' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : '340px minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            <div style={{ ...panel, overflowX: 'auto' }}>
              <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>Tổng hợp công việc theo tháng</div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['Tháng', 'Nhóm', 'Tổng', 'Xong'].map((h) => <th key={h} style={{ ...th, padding: '9px 10px' }}>{h}</th>)}</tr></thead>
                <tbody>{r.logSummary.map((x) => <tr key={x.month + x.group}><td style={{ ...td, whiteSpace: 'nowrap' }}>{x.month.slice(5)}/{x.month.slice(0, 4)}</td><td style={td}>{GR[x.group]}</td><td style={td}>{x.total}</td><td style={td}>{x.done}</td></tr>)}</tbody>
              </table>
            </div>
            <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Tiến độ triển khai theo trạng thái</div><Share parts={(Object.keys(ST) as Status[]).map((k) => ({ name: ST[k][0], value: r.logStatus[k], color: ST[k][1] }))} /></div>
          </div>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14, fontWeight: 600, marginRight: 'auto' }}>Nhật ký công việc Onpage & Offpage</b>
              <select aria-label="Lọc theo tháng" value={month} onChange={(e) => setMonth(e.target.value)} style={{ minHeight: 36, border: '1px solid #cfd6e4', borderRadius: 7, background: '#fff', color: INK, fontSize: 13, fontFamily: 'inherit', padding: '0 8px' }}><option value="">Mọi tháng</option>{[...new Set(r.log.map((x) => x.month))].map((m) => <option key={m} value={m}>Tháng {m.slice(5)}/{m.slice(0, 4)}</option>)}</select>
              {can && <button type="button" style={sec} onClick={() => setAdd({ item: '', detail: '', group: 'onpage', status: 'done' })}>Ghi thêm hạng mục</button>}
            </div>
            {add && (
              <div style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1.4fr) 150px 130px auto', gap: 8, alignItems: 'end', borderBottom: `1px solid ${HAIR}`, background: '#fbfcfe' }}>
                <label style={lab}>Hạng mục<input value={add.item} maxLength={80} onChange={(e) => setAdd({ ...add, item: e.target.value })} style={{ ...input, marginTop: 4, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
                <label style={lab}>Chi tiết<input value={add.detail} maxLength={240} onChange={(e) => setAdd({ ...add, detail: e.target.value })} style={{ ...input, marginTop: 4, textTransform: 'none', letterSpacing: 0, fontWeight: 400 }} /></label>
                <label style={lab}>Nhóm<select value={add.group} onChange={(e) => setAdd({ ...add, group: e.target.value as Group })} style={{ ...input, marginTop: 4 }}>{(Object.keys(GR) as Group[]).map((k) => <option key={k} value={k}>{GR[k]}</option>)}</select></label>
                <label style={lab}>Trạng thái<select value={add.status} onChange={(e) => setAdd({ ...add, status: e.target.value as Status })} style={{ ...input, marginTop: 4 }}>{(Object.keys(ST) as Status[]).map((k) => <option key={k} value={k}>{ST[k][0]}</option>)}</select></label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" style={pri} disabled={busy === 'log' || !add.item.trim()} onClick={() => void act('log', '/log', add).then((x) => { if (x && 'totals' in x) { take(x); setAdd(null); } })}>Ghi</button>
                  <button type="button" style={sec} onClick={() => setAdd(null)}>Thôi</button>
                </div>
              </div>)}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
                <thead><tr>{['Tháng', 'Nhóm', 'Hạng mục', 'Chi tiết', 'Trạng thái', 'Ngày'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{r.log.filter((x) => !month || x.month === month).map((x, i) => (
                  <tr key={(x.id ?? '') + i}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{x.month.slice(5)}/{x.month.slice(0, 4)}</td><td style={{ ...td, whiteSpace: 'nowrap' }}>{GR[x.group]}</td>
                    <td style={{ ...td, fontWeight: 500 }}>{x.item}</td><td style={{ ...td, color: '#3d4863' }}>{x.detail}</td>
                    <td style={td}>{can && x.id && !x.locked ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}><Dot c={ST[x.status][1]} />
                        <select aria-label={`Trạng thái: ${x.item}`} value={x.status} disabled={!!busy} onChange={(e) => (x.std ? mark(x.id!, e.target.value as Status) : void act('log', `/log/${x.id}`, { status: e.target.value }).then((y) => { if (y && 'totals' in y) take(y); }))} style={{ minHeight: 32, border: '1px solid #cfd6e4', borderRadius: 6, background: '#fff', color: INK, fontSize: 13, fontFamily: 'inherit', padding: '0 6px' }}>{(Object.keys(ST) as Status[]).map((k) => <option key={k} value={k}>{ST[k][0]}</option>)}</select>
                        {!x.std && <button type="button" style={{ ...lnk, color: '#b42318' }} disabled={!!busy} onClick={() => void act('log', `/log/${x.id}`, { remove: true }).then((y) => { if (y && 'totals' in y) take(y); })}>Xoá</button>}
                      </span>) : <Pill s={x.status} />}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(x.date) || '–'}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: MUTE, lineHeight: 1.5 }}>Kế hoạch gồm các hạng mục chuẩn, giống nhau cho mọi website. Hạng mục nào Lumio kiểm tra được từ dữ liệu thì tự ghi trạng thái{can ? '; các hạng mục còn lại anh/chị chọn trạng thái ngay trong bảng' : ''}.</div>
      </>)}

      {tab === 'keywords' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : '340px minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ ...panel, padding: '14px 16px' }}>
            <div style={{ ...lab, marginBottom: 10 }}>Tiến độ đăng bài theo từ khóa</div>
            {r.keywords.length ? <Share parts={[{ name: 'Đã đăng', value: live.length, color: '#1f9d55' }, { name: 'Chờ đăng', value: pending.length, color: '#d9822b' }]} /> : <div style={{ fontSize: 13, color: MUTE }}>Chưa có kế hoạch từ khóa.</div>}
            <div style={{ fontSize: 13, color: SOFT, marginTop: 12, lineHeight: 1.5 }}>{r.posting.on ? `Lịch đăng: ${r.posting.perWeek === 7 ? '1 bài mỗi ngày' : `${r.posting.perWeek} bài mỗi tuần`}, lúc ${r.posting.hour.replace(/^0/, '')}. Ngày đăng dự kiến tính theo lịch này.` : 'Lịch đăng bài đang tắt nên chưa có ngày đăng dự kiến.'}</div>
          </div>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>Kế hoạch {r.keywords.length || ''} từ khóa mục tiêu & trạng thái đăng bài</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
                <thead><tr>{['Ngày đăng dự kiến', 'Từ khóa chính', 'Tiêu đề bài', 'Trạng thái', 'Link', 'Số cụm từ khóa phụ'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{kwShown.map((k) => (
                  <tr key={k.n}><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(k.date) || '–'}</td><td style={{ ...td, fontWeight: 500 }}>{k.keyword}</td><td style={td}>{k.title}</td>
                    <td style={td}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}><Dot c={KW[k.status][1]} />{KW[k.status][0]}</span></td>
                    <td style={{ ...td, overflowWrap: 'anywhere' }}>{k.url ? <a href={k.url} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>{k.url.replace(/^https?:\/\//, '')}</a> : '–'}</td><td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{k.phrases ?? '–'}</td></tr>))}
                  {!r.keywords.length && <tr><td colSpan={6} style={{ ...td, color: MUTE }}>Chưa có kế hoạch từ khóa.{can ? ' Lập ở mục “Lịch từ khoá và bài viết”.' : ''}</td></tr>}</tbody>
              </table>
            </div>
            {r.keywords.length > 15 && <div style={{ padding: '8px 14px' }}><button type="button" style={lnk} onClick={() => setAllKw(!allKw)}>{allKw ? 'Thu gọn' : `Xem cả ${r.keywords.length} từ khóa`}</button></div>}
          </div>
        </div>
        <div style={{ ...panel, overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>{r.industry.count ? `${nf(r.industry.count)} từ khóa ngành khách tìm trên Google` : 'Từ khóa ngành khách tìm trên Google'}</div>
          {r.industry.count ? (<>
            <div style={{ padding: '10px 14px', fontSize: 13, color: '#3d4863', lineHeight: 1.6, borderBottom: `1px solid ${HAIR}` }}>{r.industry.clusters.map((c) => `${c.name} (${c.count})`).join(' · ')}</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 420 }}>
                <thead><tr>{['#', 'Cụm chủ đề', 'Từ khóa ngành'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{(allInd ? r.industry.items : r.industry.items.slice(0, 12)).map((x, i) => <tr key={x.keyword}><td style={{ ...td, color: MUTE }}>{i + 1}</td><td style={td}>{x.cluster}</td><td style={{ ...td, fontWeight: 500 }}>{x.keyword}</td></tr>)}</tbody>
              </table>
            </div>
            {r.industry.items.length > 12 && <div style={{ padding: '8px 14px' }}><button type="button" style={lnk} onClick={() => setAllInd(!allInd)}>{allInd ? 'Thu gọn' : `Xem ${nf(r.industry.items.length)} từ khóa`}</button></div>}
          </>) : <div style={{ padding: '12px 14px', fontSize: 13, color: MUTE, lineHeight: 1.5 }}>Chưa có danh sách từ khóa ngành.{can ? ' Dán danh sách ở mục “Lịch từ khoá và bài viết”.' : ''}</div>}
        </div>
      </>)}

      {tab === 'track' && (<>
        <div style={{ ...panel, overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>Từ khóa đang viết (chưa đăng) · {pending.length}</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
              <thead><tr>{['Ngày đăng dự kiến', 'Từ khóa chính', 'Tiêu đề bài', 'Trạng thái'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>{pending.map((k) => <tr key={k.n}><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(k.date) || '–'}</td><td style={{ ...td, fontWeight: 500 }}>{k.keyword}</td><td style={td}>{k.title}</td><td style={td}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}><Dot c={KW[k.status][1]} />{KW[k.status][0]}</span></td></tr>)}
                {!pending.length && <tr><td colSpan={4} style={{ ...td, color: MUTE }}>{r.keywords.length ? 'Mọi từ khóa trong kế hoạch đã có bài.' : 'Chưa có kế hoạch từ khóa.'}</td></tr>}</tbody>
            </table>
          </div>
        </div>
        <div style={{ ...panel, overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>Bài viết đã viết & đăng lên website · {live.length}</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
              <thead><tr>{['Ngày đăng', 'Từ khóa chính', 'Tiêu đề bài', 'Link', 'Số cụm từ khóa phụ'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>{live.map((k) => <tr key={k.n}><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(k.date)}</td><td style={{ ...td, fontWeight: 500 }}>{k.keyword}</td><td style={td}>{k.title}</td><td style={{ ...td, overflowWrap: 'anywhere' }}>{k.url ? <a href={k.url} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>{k.url.replace(/^https?:\/\//, '')}</a> : '–'}</td><td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{k.phrases ?? '–'}</td></tr>)}
                {!live.length && <tr><td colSpan={5} style={{ ...td, color: MUTE }}>Chưa có bài nào trong kế hoạch được đăng.</td></tr>}</tbody>
            </table>
          </div>
        </div>
      </>)}

      {tab === 'posts' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : '340px minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Loại bài theo số bài</div><Share parts={[{ name: 'Bài SEO mới (Lumio)', value: t.posts, color: PRI }, { name: 'Bài có sẵn', value: t.existingPosts ?? 0, color: '#d9822b' }]} /></div>
            <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Số từ theo chuyên mục</div>{t.categories.length ? <Bars rows={t.categories.map((c) => ({ name: c.name, value: c.words || c.posts }))} unit={t.categories.some((c) => c.words) ? 'từ' : 'bài'} /> : <div style={{ fontSize: 13, color: MUTE }}>Chưa có bài.</div>}</div>
          </div>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', borderBottom: `1px solid ${HAIR}`, fontSize: 14, fontWeight: 600 }}>Danh sách bài viết trên website (mới nhất trước)</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
                <thead><tr>{['Ngày đăng', 'Tiêu đề', 'Chuyên mục', 'Link', 'Số từ', 'Loại bài'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{r.posts.map((p, i) => (
                  <tr key={p.date + p.title + i}><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(p.date)}</td><td style={{ ...td, fontWeight: 500 }}>{p.title}</td><td style={td}>{p.category}</td>
                    <td style={{ ...td, overflowWrap: 'anywhere' }}>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>{p.url.replace(/^https?:\/\//, '')}</a> : '–'}</td><td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{p.words ? nf(p.words) : '–'}</td><td style={{ ...td, whiteSpace: 'nowrap' }}>{p.kind === 'existing' ? 'Bài có sẵn' : 'Bài SEO mới (Lumio)'}</td></tr>))}
                  {!r.posts.length && <tr><td colSpan={6} style={{ ...td, color: MUTE }}>Chưa có bài nào trên website.</td></tr>}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: MUTE }}>{t.sitePosts === null ? 'Website chưa trả danh sách bài (WordPress cần mở /wp-json/wp/v2/posts công khai), nên danh sách hiện chỉ gồm bài Lumio đã đăng.' : 'Danh sách đọc từ chính website (WordPress), cập nhật mỗi 3 giờ.'}</div>
      </>)}

      {can && (
        <div style={{ ...panel, padding: '12px 16px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ marginRight: 'auto', minWidth: 0 }}>
            <b style={{ fontSize: 14, fontWeight: 600 }}>Link báo cáo gửi khách</b>
            <div style={{ fontSize: 13, color: SOFT, overflowWrap: 'anywhere', userSelect: 'all' }}>{linkUrl ?? 'Chưa tạo. Ai có link sẽ xem được báo cáo này mà không cần đăng nhập, và không xem được gì khác của tiệm.'}</div>
          </div>
          {linkUrl && <button type="button" style={pri} onClick={() => { navigator.clipboard.writeText(linkUrl).then(() => setMsg({ ok: true, text: 'Đã chép link báo cáo.' })).catch(() => setMsg({ ok: false, text: 'Không chép được. Anh/chị bôi đen link rồi chép tay.' })); }}>Chép link</button>}
          <button type="button" style={sec} disabled={busy === 'link'} onClick={() => void act('link', '/link', { on: true }, linkUrl ? 'Đã tạo link mới. Link cũ không còn dùng được.' : 'Đã tạo link báo cáo.').then((x) => { if (x && 'linkToken' in x) setR({ ...r, settings: { ...r.settings!, linkToken: x.linkToken } }); })}>{linkUrl ? 'Tạo link mới' : 'Tạo link'}</button>
          {linkUrl && <button type="button" style={{ ...lnk, color: '#b42318' }} disabled={busy === 'link'} onClick={() => void act('link', '/link', { on: false }, 'Đã tắt link báo cáo.').then((x) => { if (x && 'linkToken' in x) setR({ ...r, settings: { ...r.settings!, linkToken: null } }); })}>Tắt link</button>}
        </div>)}
      <div style={{ fontSize: 12, color: MUTE, textAlign: 'center' }}>Số liệu bài viết và từ khoá lấy từ Lumio; số liệu tìm kiếm và truy cập lấy từ Google Search Console và GA4 của website.</div>
    </div>
  );
}
