'use client';

/**
 * rt416 — THE SEO REPORT EVERY SALON GETS.
 *
 * The agency's own report (overview, Google Search, on-page / off-page work,
 * target keywords, daily articles) plus a 90-day roadmap, for ONE salon, from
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

type Status = 'done' | 'doing' | 'todo' | 'client';
type Group = 'tech' | 'onpage' | 'offpage';
interface LogItem { id?: string; month: string; group: Group; item: string; detail: string; status: Status; date: string | null; auto?: boolean }
interface Report {
  salon: string; site: string | null; today: string; updatedAt: string;
  totals: { posts: number; words: number; longPosts: number; keywords: number; keywordsPublished: number; keywordsLeft: number; posts30: number; words30: number; avgWords: number; lastPost: string | null; categories: { name: string; posts: number; words: number }[]; perWeek: { week: string; posts: number }[] };
  roadmap: { n: number; name: string; when: string; goal: string; done: number; steps: { title: string; detail: string; status: Status; who: string }[] }[];
  keywords: { n: number; keyword: string; title: string; category: string; status: 'published' | 'approved' | 'draft' | 'writing' | 'waiting'; date: string | null; url: string | null }[];
  posts: { date: string; title: string; category: string; url: string | null; words: number; long: boolean; keyword: string }[];
  log: LogItem[]; logSummary: { month: string; group: Group; total: number; done: number }[];
  google: { range: { from: string; to: string } | null; gsc: { clicks: number; impressions: number; ctr: number; position: number; queries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[]; days: { date: string; clicks: number; impressions: number }[] } | null; gscError: string | null; ga4: { sessions: number; views: number; users: number; pages: { path: string; sessions: number; views: number }[] } | null; ga4Error: string | null; gscSet: boolean; ga4Set: boolean; readAt: string | null };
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
const monthName = (m: string) => `Tháng ${Number(m.slice(5, 7))}/${m.slice(0, 4)}`;
const ST: Record<Status, [string, string]> = { done: ['Hoàn thành', '#1f9d55'], doing: ['Đang làm', '#2563eb'], todo: ['Chưa làm', '#9aa5bd'], client: ['Chờ tiệm', '#d9822b'] };
const GR: Record<Group, string> = { tech: 'Kỹ thuật & đo lường', onpage: 'Onpage', offpage: 'Offpage' };
const KW: Record<Report['keywords'][number]['status'], [string, string]> = { published: ['Đã đăng', '#1f9d55'], approved: ['Đã duyệt, chờ đăng', '#2563eb'], draft: ['Chờ duyệt', '#d9822b'], writing: ['Đã lên lịch', '#6b7791'], waiting: ['Chờ đăng', '#9aa5bd'] };
const TABS = [['overview', 'Tổng quan'], ['roadmap', 'Lộ trình'], ['google', 'Google Search'], ['work', 'Công việc'], ['keywords', 'Từ khoá'], ['posts', 'Bài viết']] as const;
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
/** Clicks and impressions by day: two lines on their own scales, labelled, no library. */
function Lines({ days }: { days: { date: string; clicks: number; impressions: number }[] }) {
  if (days.length < 2) return <div style={{ fontSize: 13, color: MUTE }}>Chưa đủ ngày có số liệu để vẽ biểu đồ.</div>;
  const W = 640, H = 150, P = 6;
  const path = (k: 'clicks' | 'impressions') => { const max = Math.max(1, ...days.map((d) => d[k])); return days.map((d, i) => `${i ? 'L' : 'M'}${(P + (i / (days.length - 1)) * (W - 2 * P)).toFixed(1)},${(H - P - (d[k] / max) * (H - 2 * P)).toFixed(1)}`).join(' '); };
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Lượt nhấp và lượt hiển thị theo ngày" preserveAspectRatio="none" style={{ width: '100%', height: 170, display: 'block' }}>
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="#dde3ee" />
        <path d={path('impressions')} fill="none" stroke="#d9822b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={path('clicks')} fill="none" stroke={PRI} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, color: MUTE, marginTop: 4, flexWrap: 'wrap' }}>
        <span>{dm(days[0].date)} – {dm(days[days.length - 1].date)}</span>
        <span style={{ display: 'inline-flex', gap: 12 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Dot c={PRI} />Lượt nhấp (cao nhất {nf(Math.max(...days.map((d) => d.clicks)))}/ngày)</span><span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Dot c="#d9822b" />Lượt hiển thị (cao nhất {nf(Math.max(...days.map((d) => d.impressions)))}/ngày)</span></span>
      </div>
    </div>
  );
}

export function SeoReport({ publicToken }: { publicToken?: string }) {
  const { token } = useAuth();
  const phone = useIsMobile();
  const [r, setR] = useState<Report | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [gsc, setGsc] = useState(''); const [ga4, setGa4] = useState('');
  const [add, setAdd] = useState<{ item: string; detail: string; group: Group; status: Status } | null>(null);
  const [allKw, setAllKw] = useState(false);
  const isPublic = publicToken !== undefined;

  const take = useCallback((x: Report) => { setR(x); setGsc(x.settings?.gscSite ?? ''); setGa4(x.settings?.ga4Property ?? ''); }, []);
  useEffect(() => {
    if (isPublic) { apiFetch<Report>(`/public/seo-report/${encodeURIComponent(publicToken ?? '')}`, { quiet: true } as never).then(take).catch(() => setMsg({ ok: false, text: 'Link báo cáo này không còn dùng được. Anh/chị hỏi lại tiệm hoặc Lumio để lấy link mới.' })); return; }
    if (!token) return;
    apiFetch<Report>('/ai-office/seo-report', { token, quiet: true } as never).then(take).catch((e) => setMsg({ ok: false, text: e instanceof Error ? e.message : 'Không tải được báo cáo.' }));
  }, [isPublic, publicToken, token, take]);

  const act = async (key: string, path: string, body: unknown, done?: string) => {
    setBusy(key); setMsg(null);
    try { const x = await apiFetch<Report | { linkToken: string | null }>(`/ai-office/seo-report${path}`, { token, method: 'POST', body: body ?? {} }); if (done) setMsg({ ok: true, text: done }); return x; }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Có lỗi, thử lại.' }); return null; }
    finally { setBusy(null); }
  };

  const wrap: CSSProperties = { background: '#eef2f8', color: INK, borderRadius: 10, padding: isPublic ? 0 : phone ? '16px max(12px, env(safe-area-inset-right, 0px)) 20px max(12px, env(safe-area-inset-left, 0px))' : 24, display: 'grid', gap: 14, minWidth: 0, fontSize: 14 };
  if (!r) return <div style={{ ...panel, padding: 20, color: msg ? '#991b1b' : INK }}>{msg?.text ?? 'Đang tải báo cáo…'}</div>;
  const t = r.totals, g = r.google, can = !!r.canChange && !isPublic;
  const linkUrl = r.settings?.linkToken && typeof window !== 'undefined' ? `${window.location.origin}/seo-report/${r.settings.linkToken}` : null;
  const steps = r.roadmap.flatMap((p) => p.steps), stepsDone = steps.filter((s) => s.status === 'done').length;
  const next = steps.filter((s) => s.status !== 'done').slice(0, 3);
  const kwShown = allKw ? r.keywords : r.keywords.slice(0, 15);
  const noNum = (set: boolean) => (set ? 'Chưa đọc được' : 'Chưa nối');

  return (
    <div style={wrap}>
      <div style={{ background: INK, color: '#fff', borderRadius: 8, padding: phone ? '14px 16px' : '16px 20px', display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ marginRight: 'auto', minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase', color: '#b9c2d8' }}>Báo cáo SEO & Website</div>
          <h1 style={{ margin: '2px 0 0', fontSize: phone ? 20 : 22, fontWeight: 700, letterSpacing: -0.2, color: '#fff' }}>{r.salon}</h1>
          <div style={{ fontSize: 13, color: '#c8d0e3', marginTop: 4, lineHeight: 1.5 }}>{r.site ?? 'Chưa nối website'} · Thực hiện bởi Lumio · Cập nhật {dmy(r.today)}</div>
        </div>
        {can && <Link href="/salon/office/site-articles" style={{ ...sec, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Lịch từ khoá và bài viết</Link>}
      </div>

      {msg && <div role="status" style={{ ...panel, padding: '10px 14px', borderColor: msg.ok ? '#a7f3d0' : '#fecaca', background: msg.ok ? '#f0fdf4' : '#fef2f2', color: msg.ok ? '#065f46' : '#991b1b' }}>{msg.text}</div>}

      <div role="tablist" aria-label="Các phần của báo cáo" style={{ ...panel, display: 'flex', overflowX: 'auto', padding: 4, gap: 2 }}>
        {TABS.map(([k, name], i) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ minHeight: 36, padding: '0 14px', border: 0, borderRadius: 6, background: tab === k ? '#eceafd' : 'transparent', color: tab === k ? '#3a30b8' : SOFT, fontSize: 13, fontWeight: tab === k ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>{i + 1}. {name}</button>
        ))}
      </div>

      {tab === 'overview' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
          <Stat label="Lượt nhấp từ Google" value={g.gsc ? nf(g.gsc.clicks) : <span style={{ fontSize: 16, color: MUTE }}>{noNum(g.gscSet)}</span>} note={g.gsc && g.range ? `${dm(g.range.from)} – ${dm(g.range.to)}` : 'Search Console'} />
          <Stat label="Lượt hiển thị" value={g.gsc ? nf(g.gsc.impressions) : <span style={{ fontSize: 16, color: MUTE }}>{noNum(g.gscSet)}</span>} note={g.gsc ? `CTR ${(g.gsc.ctr * 100).toFixed(1)}% · vị trí TB ${g.gsc.position}` : 'Search Console'} />
          <Stat label="Lượt xem trang" value={g.ga4 ? nf(g.ga4.views) : <span style={{ fontSize: 16, color: MUTE }}>{noNum(g.ga4Set)}</span>} note={g.ga4 ? `${nf(g.ga4.sessions)} phiên` : 'Google Analytics 4'} />
          <Stat label="Người dùng" value={g.ga4 ? nf(g.ga4.users) : <span style={{ fontSize: 16, color: MUTE }}>{noNum(g.ga4Set)}</span>} note="Google Analytics 4" />
          <Stat label="Bài đã đăng" value={nf(t.posts)} note={`${nf(t.posts30)} bài trong 30 ngày qua`} />
          <Stat label="Tổng số từ" value={nf(t.words)} note={t.avgWords ? `Trung bình ${nf(t.avgWords)} từ mỗi bài` : 'Bài do Lumio viết'} />
          <Stat label="Từ khoá mục tiêu" value={t.keywords ? `${t.keywordsPublished}/${t.keywords}` : '0'} note={t.keywords ? 'đã có bài trên website' : 'Chưa lập lịch từ khoá'} />
          <Stat label="Lộ trình 90 ngày" value={`${stepsDone}/${steps.length}`} note="hạng mục đã hoàn thành" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ ...panel, padding: '14px 16px' }}>
            <div style={{ ...lab, marginBottom: 10 }}>Bài đăng mỗi tuần (8 tuần gần nhất)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0,1fr))', gap: 6, alignItems: 'end', height: 110 }}>
              {t.perWeek.map((w) => { const max = Math.max(1, ...t.perWeek.map((x) => x.posts)); return (
                <div key={w.week} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%', gap: 3, textAlign: 'center' }}>
                  <span style={{ fontSize: 12, color: SOFT, fontVariantNumeric: 'tabular-nums' }}>{w.posts}</span>
                  <span style={{ height: `${Math.max(3, (w.posts / max) * 70)}%`, background: w.posts ? PRI : '#e3e8f1', borderRadius: 3 }} />
                </div>); })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0,1fr))', gap: 6, marginTop: 5 }}>{t.perWeek.map((w) => <span key={w.week} style={{ fontSize: 11, color: MUTE, textAlign: 'center' }}>{dm(w.week)}</span>)}</div>
          </div>
          <div style={{ ...panel, padding: '14px 16px' }}>
            <div style={{ ...lab, marginBottom: 10 }}>Việc kế tiếp trong lộ trình</div>
            {next.length ? next.map((s) => (
              <div key={s.title} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: `1px solid #eef1f6`, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 14 }}>{s.title}</div><div style={{ fontSize: 13, color: SOFT, lineHeight: 1.45 }}>{s.detail}</div></div>
                <div style={{ textAlign: 'right' }}><Pill s={s.status} /><div style={{ fontSize: 12, color: MUTE }}>{s.who}</div></div>
              </div>)) : <div style={{ fontSize: 13, color: SOFT }}>Mọi hạng mục trong lộ trình 90 ngày đã hoàn thành.</div>}
            <button type="button" style={{ ...lnk, marginTop: 6 }} onClick={() => setTab('roadmap')}>Xem cả lộ trình</button>
          </div>
        </div>
        {t.categories.length > 0 && <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Số từ theo chuyên mục</div><Bars rows={t.categories.map((c) => ({ name: c.name, value: c.words || c.posts }))} unit={t.categories.some((c) => c.words) ? 'từ' : 'bài'} /></div>}
      </>)}

      {tab === 'roadmap' && (<>
        <div style={{ ...panel, padding: '12px 16px', fontSize: 13, color: '#3d4863', lineHeight: 1.55 }}>Lộ trình 90 ngày gồm 3 giai đoạn. Trạng thái của từng hạng mục lấy từ dữ liệu thật của tiệm trên Lumio, nên một hạng mục chỉ ghi “Hoàn thành” khi việc đó đã xong. Kết quả trên Google thường bắt đầu thấy sau 2–3 tháng đăng bài đều.</div>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : 'repeat(3, minmax(0,1fr))', gap: 14, alignItems: 'start' }}>
          {r.roadmap.map((p) => (
            <div key={p.n} style={{ ...panel, overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', borderBottom: `1px solid ${HAIR}`, background: '#f8fafd' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}><b style={{ fontSize: 15, fontWeight: 700 }}>Giai đoạn {p.n}: {p.name}</b><span style={{ fontSize: 12, color: MUTE, whiteSpace: 'nowrap' }}>{p.when}</span></div>
                <div style={{ fontSize: 13, color: SOFT, marginTop: 4, lineHeight: 1.45 }}>{p.goal}</div>
                <div style={{ height: 6, background: '#e3e8f1', borderRadius: 3, marginTop: 10, overflow: 'hidden' }}><div style={{ height: '100%', width: `${(p.done / p.steps.length) * 100}%`, background: '#1f9d55' }} /></div>
                <div style={{ fontSize: 12, color: MUTE, marginTop: 4 }}>{p.done}/{p.steps.length} hạng mục xong</div>
              </div>
              {p.steps.map((s, i) => (
                <div key={s.title} style={{ padding: '10px 16px', borderBottom: i < p.steps.length - 1 ? '1px solid #eef1f6' : 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}><span style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.35 }}>{s.title}</span><Pill s={s.status} /></div>
                  <div style={{ fontSize: 13, color: SOFT, lineHeight: 1.45, marginTop: 2 }}>{s.detail}</div>
                  <div style={{ fontSize: 12, color: MUTE, marginTop: 3 }}>Phụ trách: {s.who}</div>
                </div>))}
            </div>))}
        </div>
      </>)}

      {tab === 'google' && (<>
        {!g.gsc && !g.ga4 && <div style={{ ...panel, padding: '12px 16px', borderColor: '#f5d9a8', background: '#fffaf0', fontSize: 13, lineHeight: 1.55, color: '#3d4863' }}>{g.gscError ?? g.ga4Error ?? 'Phần này lấy số liệu thẳng từ Google Search Console và Google Analytics 4 của website. Hiện website chưa chia sẻ hai nguồn này với Lumio nên chưa có số để hiển thị.'}</div>}
        {g.gsc && (<>
          <div style={{ ...panel, padding: '14px 16px' }}><div style={{ ...lab, marginBottom: 10 }}>Google Search: lượt nhấp và lượt hiển thị theo ngày{g.range ? ` (${dm(g.range.from)} – ${dm(g.range.to)})` : ''}</div><Lines days={g.gsc.days} /></div>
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
        {can && (
          <div style={{ ...panel, padding: '14px 16px', display: 'grid', gap: 10 }}>
            <b style={{ fontSize: 14, fontWeight: 600 }}>Nối số liệu Google (làm một lần)</b>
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
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'minmax(0,1fr)' : '320px minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Tháng', 'Nhóm', 'Tổng', 'Xong'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>{r.logSummary.map((x) => <tr key={x.month + x.group}><td style={td}>{x.month.slice(5)}/{x.month.slice(0, 4)}</td><td style={td}>{GR[x.group]}</td><td style={td}>{x.total}</td><td style={td}>{x.done}</td></tr>)}</tbody>
            </table>
          </div>
          <div style={{ ...panel, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: `1px solid ${HAIR}` }}>
              <b style={{ fontSize: 14, fontWeight: 600, marginRight: 'auto' }}>Nhật ký công việc SEO</b>
              {can && <button type="button" style={sec} onClick={() => setAdd({ item: '', detail: '', group: 'onpage', status: 'done' })}>Ghi thêm công việc</button>}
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
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
                <thead><tr>{['Tháng', 'Nhóm', 'Hạng mục', 'Chi tiết', 'Trạng thái', 'Ngày', ...(can ? [''] : [])].map((h, i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
                <tbody>{r.log.map((x, i) => (
                  <tr key={(x.id ?? '') + i}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{x.month.slice(5)}/{x.month.slice(0, 4)}</td><td style={{ ...td, whiteSpace: 'nowrap' }}>{GR[x.group]}</td>
                    <td style={{ ...td, fontWeight: 500 }}>{x.item}</td><td style={{ ...td, color: '#3d4863' }}>{x.detail}</td><td style={td}><Pill s={x.status} /></td><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(x.date)}</td>
                    {can && <td style={{ ...td, whiteSpace: 'nowrap' }}>{!x.auto && x.id && (<span style={{ display: 'inline-flex', gap: 12 }}>
                      {x.status !== 'done' && <button type="button" style={lnk} disabled={!!busy} onClick={() => void act('log', `/log/${x.id}`, { status: 'done' }).then((y) => { if (y && 'totals' in y) take(y); })}>Xong</button>}
                      <button type="button" style={{ ...lnk, color: '#b42318' }} disabled={!!busy} onClick={() => void act('log', `/log/${x.id}`, { remove: true }).then((y) => { if (y && 'totals' in y) take(y); })}>Xoá</button></span>)}</td>}
                  </tr>))}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: MUTE }}>Các dòng do hệ thống tự ghi lấy trạng thái từ dữ liệu của tiệm. Dòng ghi tay là do tiệm hoặc Lumio thêm vào.</div>
      </>)}

      {tab === 'keywords' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
          <Stat label="Từ khoá mục tiêu" value={nf(t.keywords)} />
          <Stat label="Đã đăng" value={nf(t.keywordsPublished)} note={t.keywords ? `${Math.round((t.keywordsPublished / t.keywords) * 100)}% lịch` : undefined} />
          <Stat label="Đang viết / chờ duyệt" value={nf(t.keywords - t.keywordsPublished - t.keywordsLeft)} />
          <Stat label="Chờ đăng" value={nf(t.keywordsLeft)} />
        </div>
        <div style={{ ...panel, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead><tr>{['#', 'Từ khoá chính', 'Tiêu đề bài', 'Chuyên mục', 'Ngày đăng', 'Trạng thái', 'Link'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{kwShown.map((k) => (
              <tr key={k.n}><td style={{ ...td, color: MUTE }}>{k.n}</td><td style={{ ...td, fontWeight: 500 }}>{k.keyword}</td><td style={td}>{k.title}</td><td style={td}>{k.category}</td><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(k.date)}</td>
                <td style={td}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}><Dot c={KW[k.status][1]} />{KW[k.status][0]}</span></td>
                <td style={td}>{k.url ? <a href={k.url} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>Mở bài</a> : '–'}</td></tr>))}
              {!r.keywords.length && <tr><td colSpan={7} style={{ ...td, color: MUTE }}>Chưa có lịch từ khoá.{can ? ' Lập lịch ở mục “Lịch từ khoá và bài viết”.' : ''}</td></tr>}</tbody>
          </table>
          {r.keywords.length > 15 && <div style={{ padding: '8px 14px' }}><button type="button" style={lnk} onClick={() => setAllKw(!allKw)}>{allKw ? 'Thu gọn' : `Xem cả ${r.keywords.length} từ khoá`}</button></div>}
        </div>
      </>)}

      {tab === 'posts' && (<>
        <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
          <Stat label="Bài đã đăng" value={nf(t.posts)} /><Stat label="Bài dài chuẩn SEO" value={nf(t.longPosts)} /><Stat label="Tổng số từ" value={nf(t.words)} /><Stat label="Bài gần nhất" value={<span style={{ fontSize: 18 }}>{t.lastPost ? dmy(t.lastPost) : 'Chưa có'}</span>} />
        </div>
        <div style={{ ...panel, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead><tr>{['Ngày đăng', 'Tiêu đề', 'Chuyên mục', 'Số từ', 'Link'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{r.posts.map((p, i) => (
              <tr key={p.date + p.title + i}><td style={{ ...td, whiteSpace: 'nowrap' }}>{dmy(p.date)}</td><td style={{ ...td, fontWeight: 500 }}>{p.title}</td><td style={td}>{p.category}</td><td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{p.words ? nf(p.words) : '–'}</td>
                <td style={{ ...td, overflowWrap: 'anywhere' }}>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" style={{ color: '#4a3fd0' }}>{p.url.replace(/^https?:\/\//, '')}</a> : '–'}</td></tr>))}
              {!r.posts.length && <tr><td colSpan={5} style={{ ...td, color: MUTE }}>Chưa có bài nào đăng lên website qua Lumio.</td></tr>}</tbody>
          </table>
        </div>
        <div style={{ fontSize: 12, color: MUTE }}>Danh sách gồm các bài Lumio đã đăng lên website. Bài có sẵn trên website từ trước không nằm trong danh sách này.</div>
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
