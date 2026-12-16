'use client';
/**
 * rt450 — the parts of the growth report that come from the specialist's work:
 * the channel assessment, Google Search results, the work log, keywords and
 * posts, the 6-month roadmap and what the salon still has to send. Read from
 * the SEO report (the same data as the Looker-style report) and the published
 * assessment; the owner's page reads its own, the client link passes its door.
 */
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { apiFetch } from '../../lib/api';
import { useIsMobile } from '../../lib/responsive';
import { type EvalData, LEVEL, PLAN, PREP } from './EvalView';

type Status = 'done' | 'running' | 'doing' | 'todo' | 'client';
type Group = 'tech' | 'onpage' | 'offpage';
interface LogItem { month: string; group: Group; item: string; detail: string; status: Status; date: string | null }
export interface ReportData {
  site: string | null;
  totals: { keywords: number; keywordsPublished: number; keywordsLeft: number; posts30: number; posts: number; lastPost: string | null };
  keywords: { n: number; keyword: string; title: string; status: 'published' | 'approved' | 'draft' | 'writing' | 'waiting'; date: string | null; url: string | null }[];
  posts: { date: string; title: string; url: string | null; words: number; keyword: string }[];
  log: LogItem[];
  google: { gsc: { clicks: number; impressions: number; ctr: number; position: number; queries: { query: string; clicks: number; impressions: number; position: number }[] } | null; ga4: { sessions: number; users: number; views: number } | null; gscSet: boolean; ga4Set: boolean; range: { from: string; to: string } | null };
  profile: { connected: boolean; rating: number | null; ratingCount: number | null };
}

const C = { ink: '#1c2333', mute: '#566075', faint: '#848c9d', line: '#e1e5eb', soft: '#f3f5f8', panel: '#fff', go: '#17723f', warn: '#975f0b', bad: '#b42318', blue: '#3d5bd9' };
const box: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12 };
const th: CSSProperties = { fontSize: 13, fontWeight: 600, color: C.mute, background: C.soft, padding: '9px 12px', borderBottom: `1px solid ${C.line}`, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '10px 12px', borderBottom: `1px solid ${C.line}`, fontSize: 14, verticalAlign: 'top' };
const ST: Record<Status, [string, string]> = { done: ['Hoàn thành', '#1f9d55'], running: ['Đang chạy', '#0e9aa7'], doing: ['Đang làm', '#2563eb'], todo: ['Chưa làm', '#9aa5bd'], client: ['Chờ tiệm', '#d9822b'] };
const GR: Record<Group, string> = { tech: 'Kỹ thuật & đo lường', onpage: 'Website (Onpage)', offpage: 'Ngoài website (Offpage)' };
const KW: Record<ReportData['keywords'][number]['status'], string> = { published: 'Đã đăng', approved: 'Đã duyệt', draft: 'Chờ duyệt', writing: 'Đang viết', waiting: 'Chờ đăng' };
const dm = (d: string | null) => (d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : '');
const monthShort = (m: string) => `T${Number(m.slice(5, 7))}/${m.slice(2, 4)}`;
const addMonth = (m: string, n: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const nf = (n: number) => n.toLocaleString('en-US');
const Dot = ({ c }: { c: string }) => <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 99, background: c, flex: 'none', marginTop: 6 }} />;
const empty = (t: string) => <div style={{ ...box, padding: 16, fontSize: 14, color: C.faint }}>{t}</div>;

/** The SEO report's data and the published assessment, for the salon page or the client link. */
export function useReportSources(loadReport?: () => Promise<unknown>, loadEval?: () => Promise<unknown>, isLink = false, tick = 0) {
  const { token } = useAuth();
  const [report, setReport] = useState<ReportData | null>(null);
  const [ev, setEv] = useState<EvalData | null>(null);
  useEffect(() => {
    if (isLink) {
      loadReport?.().then((x) => setReport(x as ReportData)).catch(() => undefined);
      loadEval?.().then((x) => setEv(((x as { eval?: { eval?: EvalData } })?.eval?.eval) ?? null)).catch(() => undefined);
      return;
    }
    if (!token) return;
    apiFetch<ReportData>('/ai-office/seo-report', { token, quiet: true } as never).then(setReport).catch(() => undefined);
    apiFetch<{ published?: EvalData | null }>('/ai-office/client-eval', { token, quiet: true } as never).then((x) => setEv(x?.published ?? null)).catch(() => undefined);
  }, [token, loadReport, loadEval, isLink, tick]);
  return { report, ev };
}

/** The specialist's words at the top of the report. */
export function SpecialistNote({ ev }: { ev: EvalData | null }) {
  if (!ev?.summary) return null;
  return (
    <div style={{ ...box, padding: '16px 18px', borderLeft: `4px solid ${C.ink}` }}>
      <div style={{ fontSize: 13, color: C.faint, marginBottom: 4 }}>Nhận xét của chuyên viên phụ trách</div>
      <div style={{ fontSize: 15, lineHeight: 1.7, whiteSpace: 'pre-line' }}>{ev.summary}</div>
    </div>
  );
}

/** Each channel: how it stands and what is being done. Then the problems found. */
export function ChannelAssessment({ ev, editor }: { ev: EvalData | null; editor?: ReactNode }) {
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  const none = !ev || (!ev.channels.length && !ev.problems.length);
  // rt456: the specialist writes the assessment right here, inside the report.
  const edit = editor && (
    <div style={{ display: 'grid', gap: 10 }}>
      <button type="button" onClick={() => setOpen((x) => !x)}
        style={{ justifySelf: 'start', border: `1px solid ${open ? C.line : C.ink}`, background: open ? C.panel : C.ink, color: open ? C.ink : '#fff', borderRadius: 999, padding: '8px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        {open ? 'Đóng khung soạn' : none ? 'Viết đánh giá & kế hoạch' : 'Sửa đánh giá & kế hoạch'}
      </button>
      {open && <div style={{ ...box, padding: 14, background: C.soft }}>{editor}</div>}
    </div>
  );
  if (none) {
    if (!editor) return empty('Chuyên viên chưa gửi bản đánh giá kênh.');
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        {!open && <div style={{ ...box, padding: 16, fontSize: 14, color: C.mute }}>Chưa có bản đánh giá. Chuyên viên ghi nhận xét thô (kênh nào ổn, kênh nào cần đẩy, giá so với khu vực…), AI viết lại cho khách dễ đọc, chuyên viên sửa rồi bấm “Gửi lên link khách”. Bản đã gửi hiện ở mục này, ở phần Tóm tắt, Lộ trình và Tiệm cần chuẩn bị.</div>}
        {edit}
      </div>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {edit}
      {ev && ev.channels.length > 0 && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: phone ? 560 : 0 }}>
            <thead><tr><th style={th}>Kênh</th><th style={th}>Đánh giá</th><th style={th}>Nhận xét</th><th style={th}>Lumio làm</th></tr></thead>
            <tbody>{ev.channels.map((c) => (
              <tr key={c.name}>
                <td style={{ ...td, fontWeight: 600 }}>{c.name}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Dot c={LEVEL[c.level][2]} />{LEVEL[c.level][0]}</span></td>
                <td style={{ ...td, color: C.mute }}>{c.note}</td>
                <td style={td}>{c.action}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {ev && ev.problems.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          {ev.problems.map((p, i) => (
            <div key={i} style={{ ...box, padding: '12px 16px', display: 'grid', gridTemplateColumns: '28px minmax(0,1fr)', gap: 10 }}>
              <span style={{ width: 26, height: 26, borderRadius: 8, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13 }}>{i + 1}</span>
              <div><b style={{ fontSize: 15 }}>{p.title}</b><div style={{ fontSize: 14, color: C.mute }}>{p.detail}</div></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Google Search Console + GA4, as the Looker report's "Hiệu quả Google Search". */
export function SearchResults({ r }: { r: ReportData | null }) {
  const phone = useIsMobile();
  if (!r) return empty('Đang tải…');
  const g = r.google;
  if (!g.gsc && !g.ga4) return empty(g.gscSet || g.ga4Set ? 'Google chưa trả số cho khoảng thời gian này.' : 'Website chưa nối Google Search Console / Google Analytics. Lumio nối giúp khi tiệm cấp quyền.');
  const cards: [string, string][] = [];
  if (g.gsc) cards.push(['Lượt bấm từ Google', nf(g.gsc.clicks)], ['Lượt hiển thị', nf(g.gsc.impressions)], ['Vị trí trung bình', g.gsc.position.toFixed(1)]);
  if (g.ga4) cards.push(['Lượt vào website', nf(g.ga4.sessions)]);
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {g.range && <div style={{ fontSize: 13, color: C.faint }}>{dm(g.range.from)} – {dm(g.range.to)} · nguồn: Google Search Console{g.ga4 ? ', Google Analytics 4' : ''}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : `repeat(${cards.length}, minmax(0,1fr))`, gap: 10 }}>
        {cards.map(([l, v]) => <div key={l} style={{ ...box, padding: '12px 14px' }}><div style={{ fontSize: 13, color: C.mute }}>{l}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{v}</div></div>)}
      </div>
      {g.gsc && g.gsc.queries.length > 0 && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 460 }}>
            <thead><tr><th style={th}>Khách tìm gì rồi thấy website</th><th style={{ ...th, textAlign: 'right' }}>Bấm</th><th style={{ ...th, textAlign: 'right' }}>Hiển thị</th><th style={{ ...th, textAlign: 'right' }}>Vị trí</th></tr></thead>
            <tbody>{g.gsc.queries.slice(0, 8).map((q) => (
              <tr key={q.query}><td style={td}>{q.query}</td><td style={{ ...td, textAlign: 'right' }}>{nf(q.clicks)}</td><td style={{ ...td, textAlign: 'right' }}>{nf(q.impressions)}</td><td style={{ ...td, textAlign: 'right' }}>{q.position.toFixed(1)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** What was done this month, day by day (the specialist's log + what the machines did). */
export function WorkLog({ r, month, work }: { r: ReportData | null; month: string; work: { label: string; n: number; last: string | null }[] }) {
  const rows = (r?.log ?? []).filter((x) => x.month === month && x.status !== 'todo')
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {rows.length > 0 ? (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
            <thead><tr><th style={th}>Ngày</th><th style={th}>Hạng mục</th><th style={th}>Việc</th><th style={th}>Trạng thái</th></tr></thead>
            <tbody>{rows.map((x, i) => (
              <tr key={i}>
                <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{dm(x.date) || '—'}</td>
                <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{GR[x.group]}</td>
                <td style={td}><b style={{ fontWeight: 600 }}>{x.item}</b>{x.detail && <div style={{ fontSize: 13, color: C.mute }}>{x.detail}</div>}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-flex', gap: 6 }}><Dot c={ST[x.status][1]} />{ST[x.status][0]}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : empty('Chuyên viên chưa ghi việc nào trong tháng này.')}
      {work.length > 0 && (
        <div style={{ ...box, padding: '4px 16px' }}>
          <div style={{ fontSize: 13, color: C.faint, padding: '8px 0 2px' }}>Việc máy tự làm cho tiệm trong tháng</div>
          {work.map((w, i) => (
            <div key={w.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, padding: '9px 0', borderTop: i ? `1px solid ${C.line}` : 0, fontSize: 14 }}>
              <span>{w.label}</span><span style={{ color: C.mute, whiteSpace: 'nowrap' }}><b style={{ color: C.ink }}>{w.n}</b> lần{w.last ? ` · gần nhất ${dm(w.last)}` : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Target keywords and the articles written for them. */
export function KeywordsAndPosts({ r }: { r: ReportData | null }) {
  const phone = useIsMobile();
  if (!r) return empty('Đang tải…');
  if (!r.keywords.length && !r.posts.length) return empty('Chưa có kế hoạch từ khoá cho website của tiệm.');
  const t = r.totals;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
        {([['Từ khoá mục tiêu', t.keywords], ['Từ khoá đã có trang trả lời', t.keywordsPublished], ['Từ khoá còn lại', t.keywordsLeft], ['Lượt bấm từ Google', r.google.gsc ? r.google.gsc.clicks : '—']] as [string, number | string][]).map(([l, n]) => (
          <div key={l} style={{ ...box, padding: '12px 14px' }}><div style={{ fontSize: 13, color: C.mute }}>{l}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{typeof n === 'number' ? nf(n) : n}</div></div>
        ))}
      </div>
      {r.posts.length > 0 && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
            <thead><tr><th style={th}>Ngày</th><th style={th}>Bài mới nhất</th><th style={th}>Từ khoá</th><th style={{ ...th, textAlign: 'right' }}>Số chữ</th></tr></thead>
            <tbody>{r.posts.slice(0, 6).map((p, i) => (
              <tr key={i}>
                <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{dm(p.date)}</td>
                <td style={td}>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" style={{ color: C.blue }}>{p.title}</a> : p.title}</td>
                <td style={{ ...td, color: C.mute }}>{p.keyword}</td>
                <td style={{ ...td, textAlign: 'right' }}>{nf(p.words)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {r.keywords.some((k) => k.status !== 'published') && (
        <div style={{ fontSize: 14, color: C.mute }}>
          Sắp viết: {r.keywords.filter((k) => k.status !== 'published').slice(0, 5).map((k) => `“${k.keyword}” (${KW[k.status]})`).join(', ')}.
        </div>
      )}
    </div>
  );
}

/**
 * The 6-month roadmap: one column a month, the work in each area with its
 * status, the current month marked. Months before work began are not shown.
 */
/**
 * rt451: work not started yet and not dated sits in the current month on the
 * working sheet; the roadmap spreads it over the months ahead in the order the
 * agency works — measuring first, then the website, then off-site — so the
 * plan reads as a plan. Done, running, in-progress and "waiting on the salon"
 * stay where they are.
 */
export function planMonths(log: LogItem[], month: string): (LogItem & { planned?: boolean })[] {
  const start: Record<Group, number> = { tech: 1, onpage: 1, offpage: 2 };
  const per: Record<Group, number> = { tech: 4, onpage: 3, offpage: 3 };
  const seen: Record<Group, number> = { tech: 0, onpage: 0, offpage: 0 };
  return log.map((x) => {
    if (x.status !== 'todo' || x.date || x.month !== month) return x;
    const k = seen[x.group]++;
    return { ...x, month: addMonth(month, Math.min(5, start[x.group] + Math.floor(k / per[x.group]))), planned: true };
  });
}

export function Roadmap({ r, ev, month }: { r: ReportData | null; ev: EvalData | null; month: string }) {
  const phone = useIsMobile();
  const log = planMonths(r?.log ?? [], month);
  const months = [...new Set(log.map((x) => x.month))].sort();
  let start = months[0] ?? month;
  if (months.length && addMonth(start, 5) < month) start = addMonth(month, -2);
  const cols = Array.from({ length: 6 }, (_, i) => addMonth(start, i));
  const groups: Group[] = ['tech', 'onpage', 'offpage'];
  if (!log.length && !ev?.plan.length) return empty('Chuyên viên chưa lập lộ trình cho tiệm.');
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {log.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(6, minmax(0,1fr))', gap: 8 }}>
          {cols.map((m) => {
            const items = log.filter((x) => x.month === m);
            const done = items.filter((x) => x.status === 'done' || x.status === 'running').length;
            const now = m === month;
            return (
              <div key={m} style={{ ...box, padding: 12, display: 'grid', gap: 8, alignContent: 'start', borderColor: now ? C.ink : C.line, boxShadow: now ? `inset 0 3px 0 ${C.ink}` : undefined }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                  <b style={{ fontSize: 15 }}>{monthShort(m)}{now ? <span style={{ fontSize: 12, fontWeight: 600, color: C.mute }}> · tháng này</span> : ''}</b>
                  {items.length > 0 && <span style={{ fontSize: 13, color: C.mute }}>{done}/{items.length}</span>}
                </div>
                {items.length > 0 && <div style={{ height: 6, borderRadius: 3, background: C.soft, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${(done / items.length) * 100}%`, background: C.go }} /></div>}
                {items.length === 0 && <div style={{ fontSize: 13, color: C.faint }}>Duy trì việc hằng tháng</div>}
                {groups.map((g) => {
                  const gi = items.filter((x) => x.group === g);
                  if (!gi.length) return null;
                  return (
                    <div key={g} style={{ display: 'grid', gap: 4 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: C.faint, textTransform: 'uppercase', letterSpacing: '.04em' }}>{GR[g]}</div>
                      {gi.map((x, i) => (
                        <div key={i} title={`${ST[x.status][0]}${x.detail ? ` · ${x.detail}` : ''}`} style={{ display: 'flex', gap: 6, fontSize: 13, lineHeight: 1.45, color: x.status === 'todo' ? C.mute : C.ink }}>
                          <Dot c={ST[x.status][1]} /><span>{x.item}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
      {log.length > 0 && (
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: C.mute }}>
          <span>Việc “Chưa làm” ở các tháng sau là dự kiến; chuyên viên dời ngày trong bảng làm việc.</span>
          {(Object.keys(ST) as Status[]).map((k) => <span key={k} style={{ display: 'inline-flex', gap: 6 }}><Dot c={ST[k][1]} />{ST[k][0]}</span>)}
        </div>
      )}
      {ev && ev.plan.length > 0 && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
            <thead><tr><th style={th}>Khi nào</th><th style={th}>Việc chuyên viên đã thống nhất với tiệm</th><th style={th}>Để làm gì</th><th style={th}>Trạng thái</th></tr></thead>
            <tbody>{ev.plan.map((p, i) => (
              <tr key={i}>
                <td style={{ ...td, whiteSpace: 'nowrap', color: C.mute }}>{p.when}</td>
                <td style={{ ...td, fontWeight: 600 }}>{p.task}</td>
                <td style={{ ...td, color: C.mute }}>{p.effect}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-flex', gap: 6 }}><Dot c={PLAN[p.status][2]} />{PLAN[p.status][0]}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** What the salon still has to send or decide, so the work is not stuck. */
export function SalonToDo({ r, ev }: { r: ReportData | null; ev: EvalData | null }) {
  const waiting = (r?.log ?? []).filter((x) => x.status === 'client');
  const prep = ev?.prepare ?? [];
  if (!waiting.length && !prep.length) return empty('Hiện không có việc nào đang chờ tiệm.');
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {prep.length > 0 && (
        <div style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
            <thead><tr><th style={th}>Tiệm chuẩn bị</th><th style={th}>Để làm gì</th><th style={th}>Tình trạng</th></tr></thead>
            <tbody>{prep.map((p, i) => (
              <tr key={i}>
                <td style={{ ...td, fontWeight: 600 }}>{p.item}</td>
                <td style={{ ...td, color: C.mute }}>{p.purpose}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}><span style={{ display: 'inline-flex', gap: 6 }}><Dot c={PREP[p.status][2]} />{PREP[p.status][0]}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {waiting.map((x, i) => (
        <div key={i} style={{ ...box, padding: '12px 16px', borderLeft: `4px solid ${ST.client[1]}` }}>
          <b style={{ fontSize: 15 }}>{x.item}</b>{x.detail && <div style={{ fontSize: 14, color: C.mute }}>{x.detail}</div>}
        </div>
      ))}
    </div>
  );
}
