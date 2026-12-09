'use client';

/**
 * Văn phòng AI › Phòng Marketing (rt332: built to the mockup's "Phòng
 * Marketing của …").
 *
 * The answer to "what is the team I pay doing for me this week": the five
 * marketing desks with what each is on now, every post on one board through
 * its six steps (plan → write → design → waiting for you → scheduled →
 * posted), this month's results and today's log. All of it from the salon's
 * own records; an empty column says so rather than showing an example.
 *
 * The Lumio team, in a support session, files proposals from here. The owner
 * sees them in "Duyệt việc"; nothing is spent or posted by approving alone.
 */

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { formatPrice } from '../../../../lib/money';
import { useIsMobile } from '../../../../lib/responsive';
import { Agent, AgentBadge, AgentKey, Card, btn, roleLabel, describeAction, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface PostCard { id: string; title: string; at: string | null; writer: string | null; designer: string | null; media: number; held?: boolean; channels?: string[] }
type ColKey = 'plan' | 'writing' | 'design' | 'approve' | 'scheduled' | 'posted' | 'failed';
interface Board {
  month: string;
  columns: Record<ColKey, PostCard[]>;
  proposals: { id: string; agentKey: AgentKey; kind: string; title: string; status: string; payload: Record<string, unknown>; createdAt: string }[];
  spend: { totalCents: number; currency: string; leads: number; byChannel: { channel: string; amountCents: number; leads: number | null }[] };
  results?: { posts: number; views: number; chats: number; bookings: number };
  today?: { id: string; action: string; agent: AgentKey; at: string }[];
}
interface Ads {
  connected: boolean; account: string | null; error: string | null; currency: string;
  approved: { dailyCents: number; until: string; title: string } | null;
  campaigns: { id: string; name: string; status: string; spend7dCents: number; spendYesterdayCents: number; clicks7d: number; results7d: number }[];
  findings: { kind: string; campaign: string | null; text: string }[];
}
interface Sources { days: number; total: number; newClients: number; bySource: { key: string; bookings: number; newClients: number }[]; byCampaign: { key: string; bookings: number }[] }

const COLS: { key: ColKey; agent: AgentKey; c: string; vi: [string, string]; en: [string, string] }[] = [
  { key: 'plan', agent: 'may', c: '#94A3B8', vi: ['Kế hoạch', 'Mây chọn chủ đề theo mùa, lễ và lịch trống của tiệm'], en: ['Plan', 'Mây picks topics by season, holidays and open slots'] },
  { key: 'writing', agent: 'may', c: '#D9467A', vi: ['Viết bài', 'Mây viết lời, đúng giá và ưu đãi đang chạy'], en: ['Writing', 'Mây writes, with real prices and offers'] },
  { key: 'design', agent: 'ngoc', c: '#0EA5E9', vi: ['Thiết kế', 'Ngọc làm ảnh, dựng video từ ảnh thật của tiệm'], en: ['Design', 'Ngọc makes pictures and video from your photos'] },
  { key: 'approve', agent: 'thu', c: '#F59E0B', vi: ['Chờ tiệm duyệt', 'Tiệm duyệt trên điện thoại'], en: ['Waiting for you', 'You approve on your phone'] },
  { key: 'scheduled', agent: 'may', c: '#7A5AF8', vi: ['Đã lên lịch', 'Tự đăng đúng giờ khách hay xem'], en: ['Scheduled', 'Posts itself at the best hour'] },
  { key: 'posted', agent: 'tu', c: '#10A37F', vi: ['Đã đăng', 'Bài đăng trong 7 ngày qua'], en: ['Posted', 'Posted in the last 7 days'] },
];
const CHANNEL: Record<string, [string, string, string]> = {
  facebook: ['Facebook', 'var(--c172554)', 'var(--c93c5fd)'], instagram: ['Instagram', 'var(--c450a0a)', 'var(--cfca5a5)'],
  google: ['Google', 'var(--c14532d)', 'var(--c86efac)'], tiktok: ['TikTok', 'var(--c1e293b)', 'var(--ce2e8f0)'],
};
const SOURCE_TEXT: Record<string, [string, string]> = {
  website: ['Website', 'Website'], booking_link: ['Link đặt lịch', 'Booking link'], hotline: ['Tổng đài AI', 'AI hotline'],
  messenger: ['Messenger', 'Messenger'], instagram: ['Instagram', 'Instagram'], zalo: ['Zalo', 'Zalo'], google: ['Google', 'Google'],
  admin: ['Tiệm tự nhập', 'Entered by the salon'], walkin: ['Khách vãng lai', 'Walk-in'], other: ['Khác', 'Other'], unknown: ['Không rõ', 'Unknown'],
};

export default function OfficeMarketingPage() {
  return <SalonShell><Inner /></SalonShell>;
}

const panel = { border: '1px solid var(--line)', borderRadius: 16, background: 'var(--c111827)' } as const;

function Inner() {
  const { token, user } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const narrow = useIsMobile(1500);
  const [board, setBoard] = useState<Board | null>(null);
  const [src, setSrc] = useState<Sources | null>(null);
  const [ads, setAds] = useState<Ads | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [b, s] = await Promise.all([
        apiFetch<Board>('/ai-office/marketing', { token, quiet: true }),
        apiFetch<Sources>('/ai-office/sources?days=30', { token, quiet: true }).catch(() => null),
      ]);
      setBoard(b); setSrc(s); setError(null);
      apiFetch<Ads>('/ai-office/ads', { token, quiet: true }).then(setAds).catch(() => setAds(null));
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const agent = (k: AgentKey) => team?.agents.find((a) => a.key === k);
  const isSupport = !!user?.supportSession;
  const salon = user?.tenantName || '';

  if (error) return <div style={{ color: 'var(--cfecaca)' }}>{error}</div>;
  if (!board) return <div style={{ color: 'var(--c94a3b8)' }}>{L('Đang mở phòng…', 'Opening…')}</div>;

  const waiting = board.columns.approve.length;
  const working = board.columns.writing.length + board.columns.design.length;
  const desks: { a: AgentKey; now: string; week: string }[] = [
    { a: 'may', now: board.columns.writing[0] ? L(`Đang viết bài “${board.columns.writing[0].title}”`, `Writing “${board.columns.writing[0].title}”`) : L('Chờ chủ đề mới', 'Waiting for a topic'), week: L(`Tuần này: ${board.columns.posted.length} bài đã đăng, ${board.columns.plan.length} ý tưởng`, `This week: ${board.columns.posted.length} posted, ${board.columns.plan.length} ideas`) },
    { a: 'ngoc', now: board.columns.design[0] ? L(`Đang làm hình “${board.columns.design[0].title}”`, `Designing “${board.columns.design[0].title}”`) : L('Chờ ảnh của tiệm', 'Waiting for your photos'), week: L(`Đang làm: ${board.columns.design.length} bài`, `In design: ${board.columns.design.length}`) },
    { a: 'khoa', now: (() => { const p = board.proposals.find((x) => x.agentKey === 'khoa'); return p ? `${p.title}` : L('Chưa có đề xuất quảng cáo', 'No ad proposal yet'); })(), week: L(`Tháng này đã chi ${formatPrice(board.spend.totalCents, board.spend.currency)}`, `Spent this month: ${formatPrice(board.spend.totalCents, board.spend.currency)}`) },
    { a: 'vy', now: L(`${agent('vy')?.today?.n ?? 0} cuộc chat hôm nay`, `${agent('vy')?.today?.n ?? 0} chats today`), week: L('Trả lời bình luận, đánh giá Google', 'Answers comments and Google reviews') },
    { a: 'tu', now: src && src.total ? L(`${src.total} lịch trong 30 ngày, ${src.newClients} khách mới`, `${src.total} bookings in 30 days, ${src.newClients} new`) : L('Chờ cuối tuần để chốt số', 'Closing numbers at week end'), week: L('Báo cáo nguồn khách', 'Where clients come from') },
  ];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, background: '#D9467A', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z" /><path d="M16 8a5 5 0 0 1 0 8" /></svg>
        </span>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Phòng Marketing', 'Marketing room')}{salon ? ` ${L('của', '·')} ${salon}` : ''}</h1>
          <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Đội 5 nhân viên AI đang làm cho tiệm · chuyên viên Lumio kiểm tra hình, video và quảng cáo', 'A team of 5 AI staff working for you · Lumio specialists check visuals and ads')}</div>
        </div>
        {working > 0 && <span style={{ padding: '8px 14px', borderRadius: 999, background: 'var(--c14532d)', color: 'var(--c86efac)', fontWeight: 600, fontSize: 14 }}>● {L(`${working} việc đang làm ngay lúc này`, `${working} in progress now`)}</span>}
        {waiting > 0 && <Link href="/salon/office/approvals" style={{ padding: '10px 16px', borderRadius: 12, border: '1px solid #F59E0B', background: 'var(--c451a03)', color: 'var(--cfbbf24)', fontWeight: 700, fontSize: 15, textDecoration: 'none' }}>{L(`${waiting} bài chờ tiệm duyệt`, `${waiting} posts waiting for you`)} ›</Link>}
      </div>

      {/* the five desks */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 210px), 1fr))', gap: 12 }}>
        {desks.map((d) => {
          const a = agent(d.a);
          if (!a) return null;
          return (
            <div key={d.a} style={{ ...panel, padding: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ padding: 2, borderRadius: '50%', border: `2px solid ${a.color}`, display: 'inline-flex' }}><AgentBadge agent={a} size={36} dim={a.status !== 'live'} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)', whiteSpace: 'nowrap' }}>{a.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{roleLabel(a, vi)}</div>
                </div>
                <span style={{ flex: 'none', whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: 'var(--c151f38)', color: 'var(--ca5b4fc)' }}>{a.status === 'soon' ? L('AI + Lumio', 'AI + Lumio') : 'AI'}</span>
              </div>
              <div style={{ marginTop: 10, padding: '6px 8px', borderRadius: 8, background: 'var(--c1e293b)', fontSize: 13, color: 'var(--ce2e8f0)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <span style={{ color: (a.today?.n ?? 0) > 0 ? '#10A37F' : 'var(--c94a3b8)' }}>● </span>{d.now}
              </div>
              <div style={{ marginTop: 6, fontSize: 12, color: 'var(--c94a3b8)' }}>{d.week}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 360px', gap: 16, alignItems: 'start' }}>
        {/* the six steps */}
        <div style={{ ...panel, padding: 14, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18, color: 'var(--ce2e8f0)' }}>{L('Quy trình làm bài tuần này', 'This week’s posts')}</h2>
            <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{L('Mỗi bài đi qua 6 bước. Không bài nào được đăng khi tiệm chưa duyệt.', 'Each post goes through 6 steps. Nothing posts before you approve.')}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(150px, 1fr))', gap: 10, minWidth: 940 }}>
              {COLS.map((c, i) => {
                const list = board.columns[c.key] ?? [];
                const [t, d] = vi ? c.vi : c.en;
                const owner = agent(c.agent);
                return (
                  <div key={c.key} style={{ borderRadius: 12, background: 'var(--c0f172a)', borderTop: `3px solid ${c.c}`, padding: 10, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ ...STEP_DOT, background: c.c }}>{i + 1}</span>
                      <strong style={{ flex: 1, fontSize: 14, color: 'var(--ce2e8f0)' }}>{t}</strong>
                      <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{list.length}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--c94a3b8)', margin: '4px 0 8px', minHeight: 32 }}>{d}</div>
                    <div style={{ display: 'grid', gap: 8 }}>
                      {list.length === 0 && <div style={{ fontSize: 12, color: 'var(--c64748b)', textAlign: 'center', padding: '10px 0' }}>{L('Chưa có bài', 'Empty')}</div>}
                      {list.slice(0, 5).map((p) => (
                        <Link key={p.id} href={c.key === 'plan' ? '/salon/approve-posts' : `/salon/approve-posts?post=${encodeURIComponent(p.id)}`} style={{
                          display: 'block', padding: 10, borderRadius: 10, textDecoration: 'none', background: 'var(--c111827)',
                          border: `1px solid ${c.key === 'approve' ? '#F59E0B' : c.key === 'design' ? '#7dd3fc' : c.key === 'writing' ? '#f9a8d4' : 'var(--line)'}`,
                        }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ce2e8f0)', overflowWrap: 'anywhere' }}>{p.title}</div>
                          {(p.channels ?? []).length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                              {(p.channels ?? []).map((ch) => { const m = CHANNEL[ch]; return <span key={ch} style={{ fontSize: 11, fontWeight: 600, padding: '1px 6px', borderRadius: 5, background: m?.[1] ?? 'var(--c1e293b)', color: m?.[2] ?? 'var(--ce2e8f0)' }}>{m?.[0] ?? ch}</span>; })}
                            </div>
                          )}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, color: 'var(--c94a3b8)' }}>
                            {owner && <AgentBadge agent={owner} size={16} />}
                            <span>{p.held ? L('Tiệm có góp ý', 'You left a note') : p.at ? whenText(p.at, vi, c.key === 'plan') : ''}</span>
                          </div>
                        </Link>
                      ))}
                      {list.length > 5 && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', textAlign: 'center' }}>+{list.length - 5}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {board.columns.failed.length > 0 && <div style={{ marginTop: 10, fontSize: 14, color: 'var(--cfecaca)' }}>{L(`${board.columns.failed.length} bài đăng không thành công — đội Lumio đang xử lý.`, `${board.columns.failed.length} posts failed — the Lumio team is on it.`)}</div>}
        </div>

        {/* results + today */}
        <div style={{ display: 'grid', gap: 16, minWidth: 0, gridTemplateColumns: narrow ? 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' : 'minmax(0, 1fr)', alignItems: 'start' }}>
          <div style={{ ...panel, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--ce2e8f0)' }}>{L(`Kết quả tháng ${Number(board.month.slice(5))}`, `Results for ${board.month}`)}</h2>
              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L('tính đến hôm nay', 'to date')}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
              {[
                [L('Bài đã đăng', 'Posts published'), board.results?.posts ?? 0, '#10A37F'],
                [L('Lượt xem', 'Views'), board.results?.views ?? 0, '#3B82F6'],
                [L('Tin nhắn mới', 'New chats'), board.results?.chats ?? 0, '#D9467A'],
                [L('Lịch hẹn từ marketing', 'Bookings from marketing'), board.results?.bookings ?? 0, '#7A5AF8'],
              ].map(([label, n, c]) => (
                <div key={String(label)} style={{ borderRadius: 12, padding: '10px 12px', background: 'var(--c1e293b)' }}>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{label}</div>
                  <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{Number(n).toLocaleString(vi ? 'vi-VN' : 'en-US')}</div>
                  <div style={{ height: 4, borderRadius: 2, background: 'var(--line)', marginTop: 4 }}><div style={{ height: 4, borderRadius: 2, width: Number(n) > 0 ? '55%' : 0, background: String(c) }} /></div>
                </div>
              ))}
            </div>
            {src && src.bySource.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ce2e8f0)', marginBottom: 6 }}>{L('Nguồn khách 30 ngày (Tú)', 'Where bookings came from (Tú)')}</div>
                <div style={{ display: 'grid', gap: 5 }}>
                  {src.bySource.slice(0, 6).map((r) => (
                    <div key={r.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 110px) 1fr auto', gap: 8, alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: 'var(--ccbd5e1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{SOURCE_TEXT[r.key]?.[vi ? 0 : 1] ?? r.key}</span>
                      <span style={{ height: 8, borderRadius: 4, background: 'var(--line)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${Math.round((r.bookings / src.total) * 100)}%`, background: '#8B5CF6' }} /></span>
                      <span style={{ color: 'var(--ce2e8f0)' }}>{r.bookings}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={{ ...panel, padding: 14 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--ce2e8f0)' }}>{L('Nhật ký làm việc hôm nay', 'Today’s log')}</h2>
            {(board.today ?? []).length === 0 && <div style={{ fontSize: 14, color: 'var(--c94a3b8)' }}>{L('Hôm nay chưa có việc nào được ghi.', 'Nothing logged yet today.')}</div>}
            <div style={{ display: 'grid', gap: 4 }}>
              {(board.today ?? []).map((e, i) => {
                const a = agent(e.agent);
                return (
                  <div key={e.id} style={{ display: 'grid', gridTemplateColumns: '44px 22px 1fr', gap: 8, alignItems: 'start', padding: '8px 6px', borderRadius: 10, background: i === 0 ? 'var(--c151f38)' : 'transparent', fontSize: 14 }}>
                    <span style={{ color: 'var(--c94a3b8)' }}>{new Date(e.at).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                    {a ? <AgentBadge agent={a} size={20} /> : <span />}
                    <span style={{ color: 'var(--ce2e8f0)' }}>{a?.name} {describeAction(e.action, vi).toLowerCase()}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <AdsPanel ads={ads} khoa={agent('khoa')} />

      {isSupport && <ProposeForm currency={board.spend.currency} onDone={load} />}
    </div>
  );
}

function whenText(at: string, vi: boolean, dayOnly: boolean): string {
  const d = dayOnly ? new Date(`${at}T12:00:00Z`) : new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return dayOnly
    ? d.toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', timeZone: 'UTC' })
    : d.toLocaleString(vi ? 'vi-VN' : 'en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Lumio team only (support session): put a proposal in front of the owner. */
function ProposeForm({ currency, onDone }: { currency: string; onDone: () => void }) {
  const { token } = useAuth();
  const { L } = useVi();
  const [kind, setKind] = useState<'ad_budget' | 'media' | 'post' | 'note'>('ad_budget');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [daily, setDaily] = useState('');
  const [days, setDays] = useState('7');
  const [channel, setChannel] = useState('facebook');
  const [media, setMedia] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const field = { padding: '8px 10px', borderRadius: 10, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', border: '1px solid var(--c334155)', minWidth: 0 } as const;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setDone(null);
    try {
      await apiFetch('/ai-office/proposals', {
        method: 'POST', token,
        body: {
          kind, title, detail,
          ...(kind === 'ad_budget' ? { dailyCents: Math.round(Number(daily.replace(',', '.')) * 100), days: Number(days), channel, currency } : {}),
          ...(kind === 'media' ? { media: media.split(/\s+/).filter(Boolean) } : {}),
        },
      });
      setDone(L('Đã gửi tiệm duyệt.', 'Sent to the salon.')); setTitle(''); setDetail(''); setMedia(''); onDone();
    } catch { /* toast */ } finally { setBusy(false); }
  };

  return (
    <Card style={{ borderColor: '#6366f1' }}>
      <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Đội Lumio: gửi đề xuất cho tiệm duyệt', 'Lumio team: send a proposal for approval')}</strong>
      <form onSubmit={submit} style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} style={field} aria-label={L('Loại', 'Kind')}>
            <option value="ad_budget">{L('Khoa · Ngân sách quảng cáo', 'Khoa · Ad budget')}</option>
            <option value="media">{L('Ngọc · Ảnh / video', 'Ngọc · Picture / video')}</option>
            <option value="post">{L('Mây · Ý tưởng bài', 'Mây · Post idea')}</option>
            <option value="note">{L('Thư · Ghi chú', 'Thư · Note')}</option>
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={140} placeholder={L('Tiêu đề', 'Title')} style={{ ...field, flex: '1 1 240px' }} />
        </div>
        {kind === 'ad_budget' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={daily} onChange={(e) => setDaily(e.target.value)} inputMode="decimal" required placeholder={L(`Mỗi ngày (${currency})`, `Per day (${currency})`)} style={{ ...field, width: 160 }} />
            <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" required placeholder={L('Số ngày', 'Days')} style={{ ...field, width: 100 }} />
            <select value={channel} onChange={(e) => setChannel(e.target.value)} style={field} aria-label={L('Kênh', 'Channel')}>
              {['facebook', 'instagram', 'google_ads', 'tiktok'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
        {kind === 'media' && (
          <textarea value={media} onChange={(e) => setMedia(e.target.value)} rows={2} placeholder={L('Link ảnh/video (https), mỗi link một dòng', 'Picture/video links (https), one per line')} style={field} />
        )}
        <textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={3} maxLength={2000} placeholder={L('Giải thích ngắn cho chủ tiệm', 'A short note for the owner')} style={field} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="submit" disabled={busy || !title.trim()} style={btn('primary')}>{L('Gửi tiệm duyệt', 'Send for approval')}</button>
          {done && <span role="status" style={{ color: 'var(--c86efac)', fontSize: 13 }}>{done}</span>}
        </div>
      </form>
    </Card>
  );
}

/** A step's number on its own colour (which does not flip with the theme). */
const STEP_DOT = { width: 18, height: 18, borderRadius: '50%', color: '#fff', fontSize: 11, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const;

/** rt338: Khoa's desk — the salon's own Meta ad account, read-only, against the approved budget. */
function AdsPanel({ ads, khoa }: { ads: Ads | null; khoa?: Agent }) {
  const { vi, L } = useVi();
  if (!ads) return null;
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 16, background: 'var(--c111827)', padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {khoa && <AgentBadge agent={khoa} size={26} />}
        <h2 style={{ margin: 0, fontSize: 18, color: 'var(--ce2e8f0)', flex: 1 }}>{L('Quảng cáo — Khoa theo dõi', 'Ads — watched by Khoa')}</h2>
        {ads.account && <span style={{ fontSize: 13, color: 'var(--c94a3b8)' }}>{ads.account}</span>}
      </div>
      <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 4 }}>
        {ads.approved
          ? L(`Ngân sách đã duyệt: ${formatPrice(ads.approved.dailyCents, ads.currency)}/ngày đến ${new Date(ads.approved.until + 'T12:00:00Z').toLocaleDateString('vi-VN', { timeZone: 'UTC' })}`, `Approved: ${formatPrice(ads.approved.dailyCents, ads.currency)}/day until ${ads.approved.until}`)
          : L('Chưa có ngân sách nào được duyệt.', 'No approved budget yet.')}
        {' · '}{L('Khoa chỉ đọc số, không tự chi tiền hay sửa quảng cáo.', 'Khoa only reads — never spends or edits ads.')}
      </div>
      {!ads.connected && <div style={{ marginTop: 10, fontSize: 14, color: 'var(--ccbd5e1)' }}>{L('Chưa kết nối tài khoản quảng cáo Meta. Đội Lumio kết nối trong Marketing › Kênh để Khoa đọc được số.', 'No Meta ad account connected yet. The Lumio team connects it under Marketing › Channels.')}</div>}
      {ads.error && <div style={{ marginTop: 10, fontSize: 14, color: 'var(--cfecaca)' }}>{L('Không đọc được tài khoản quảng cáo', 'Could not read the ad account')}: {ads.error}</div>}
      {ads.findings.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
          {ads.findings.map((f, i) => (
            <div key={i} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--c451a03)', color: 'var(--cfde68a)', fontSize: 14 }}>⚠ {f.text}</div>
          ))}
        </div>
      )}
      {ads.campaigns.length > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 560 }}>
            <thead>
              <tr style={{ color: 'var(--c94a3b8)', textAlign: 'left' }}>
                <th style={{ padding: '6px 8px', fontWeight: 600 }}>{L('Chiến dịch', 'Campaign')}</th>
                <th style={{ padding: '6px 8px', fontWeight: 600 }}>{L('Trạng thái', 'Status')}</th>
                <th style={{ padding: '6px 8px', fontWeight: 600, textAlign: 'right' }}>{L('Chi 7 ngày', '7-day spend')}</th>
                <th style={{ padding: '6px 8px', fontWeight: 600, textAlign: 'right' }}>{L('Hôm qua', 'Yesterday')}</th>
                <th style={{ padding: '6px 8px', fontWeight: 600, textAlign: 'right' }}>{L('Lượt bấm', 'Clicks')}</th>
                <th style={{ padding: '6px 8px', fontWeight: 600, textAlign: 'right' }}>{L('Tin nhắn / khách', 'Messages / leads')}</th>
              </tr>
            </thead>
            <tbody>
              {ads.campaigns.map((c) => (
                <tr key={c.id} style={{ borderTop: '1px solid var(--line)', color: 'var(--ce2e8f0)' }}>
                  <td style={{ padding: '8px', overflowWrap: 'anywhere' }}>{c.name}</td>
                  <td style={{ padding: '8px', color: c.status === 'ACTIVE' ? 'var(--c86efac)' : 'var(--c94a3b8)' }}>{c.status === 'ACTIVE' ? L('Đang chạy', 'Running') : c.status === 'PAUSED' ? L('Tạm dừng', 'Paused') : c.status}</td>
                  <td style={{ padding: '8px', textAlign: 'right' }}>{formatPrice(c.spend7dCents, ads.currency)}</td>
                  <td style={{ padding: '8px', textAlign: 'right' }}>{formatPrice(c.spendYesterdayCents, ads.currency)}</td>
                  <td style={{ padding: '8px', textAlign: 'right' }}>{c.clicks7d.toLocaleString(vi ? 'vi-VN' : 'en-US')}</td>
                  <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700 }}>{c.results7d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ads.connected && !ads.error && ads.campaigns.length === 0 && <div style={{ marginTop: 10, fontSize: 14, color: 'var(--c94a3b8)' }}>{L('7 ngày qua chưa có chiến dịch nào chạy.', 'No campaigns ran in the last 7 days.')}</div>}
    </div>
  );
}

