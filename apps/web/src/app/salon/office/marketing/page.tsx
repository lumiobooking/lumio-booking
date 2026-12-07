'use client';

/**
 * Văn phòng AI › Phòng Marketing (rt329, unannounced).
 *
 * The answer to "what is the team I pay actually doing for me this week":
 * every post on one board by stage (Mây writing → Ngọc making the picture →
 * waiting for the salon → scheduled → posted), what Khoa and Ngọc have put in
 * front of the owner, this month's ad money, and where bookings came from
 * (Tú). All of it read from the salon's own records.
 *
 * The Lumio team, in a support session, files proposals from here (an ad
 * budget, a picture or video for approval, a note). The owner sees them in
 * "Duyệt việc"; nothing is spent or posted by approving alone.
 */

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { formatPrice } from '../../../../lib/money';
import { AgentBadge, AgentKey, Card, PageTitle, PreviewNote, btn, timeAgo, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface PostCard { id: string; title: string; at: string | null; writer: string | null; designer: string | null; media: number; held?: boolean }
interface Board {
  month: string;
  columns: Record<'writing' | 'design' | 'approve' | 'scheduled' | 'posted' | 'failed', PostCard[]>;
  proposals: { id: string; agentKey: AgentKey; kind: string; title: string; status: string; payload: Record<string, unknown>; createdAt: string }[];
  spend: { totalCents: number; currency: string; leads: number; byChannel: { channel: string; amountCents: number; leads: number | null }[] };
}
interface Sources { days: number; total: number; newClients: number; bySource: { key: string; bookings: number; newClients: number }[]; byCampaign: { key: string; bookings: number }[] }

const COLS: { key: keyof Board['columns']; agent: AgentKey; vi: string; en: string }[] = [
  { key: 'writing', agent: 'may', vi: 'Mây đang viết', en: 'Mây writing' },
  { key: 'design', agent: 'ngoc', vi: 'Ngọc làm hình', en: 'Ngọc on visuals' },
  { key: 'approve', agent: 'thu', vi: 'Chờ tiệm duyệt', en: 'Waiting for you' },
  { key: 'scheduled', agent: 'may', vi: 'Đã lên lịch', en: 'Scheduled' },
  { key: 'posted', agent: 'tu', vi: 'Đã đăng (7 ngày)', en: 'Posted (7 days)' },
];

const SOURCE_TEXT: Record<string, [string, string]> = {
  website: ['Website', 'Website'], booking_link: ['Link đặt lịch', 'Booking link'], hotline: ['Tổng đài AI', 'AI hotline'],
  messenger: ['Messenger', 'Messenger'], instagram: ['Instagram', 'Instagram'], zalo: ['Zalo', 'Zalo'], google: ['Google', 'Google'],
  admin: ['Tiệm tự nhập', 'Entered by the salon'], walkin: ['Khách vãng lai', 'Walk-in'], other: ['Khác', 'Other'], unknown: ['Không rõ', 'Unknown'],
};

export default function OfficeMarketingPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token, user } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [board, setBoard] = useState<Board | null>(null);
  const [src, setSrc] = useState<Sources | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [b, s] = await Promise.all([
        apiFetch<Board>('/ai-office/marketing', { token, quiet: true }),
        apiFetch<Sources>('/ai-office/sources?days=30', { token, quiet: true }).catch(() => null),
      ]);
      setBoard(b); setSrc(s); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const agent = (k: AgentKey) => team?.agents.find((a) => a.key === k);
  const isSupport = !!user?.supportSession;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Phòng Marketing', 'Marketing room')} sub={L('Đội marketing đang làm gì cho tiệm tuần này.', 'What your marketing team is doing for you this week.')} />
      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!board && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang mở phòng…', 'Opening…')}</Card>}

      {board && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(200px, 1fr))', gap: 10, minWidth: 1020 }}>
              {COLS.map((c) => {
                const a = agent(c.agent);
                const list = board.columns[c.key] ?? [];
                return (
                  <Card key={c.key} style={{ padding: 10, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      {a && <AgentBadge agent={a} size={24} />}
                      <strong style={{ color: 'var(--ce2e8f0)', fontSize: 14, flex: 1 }}>{vi ? c.vi : c.en}</strong>
                      <span style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{list.length}</span>
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {list.length === 0 && <div style={{ color: 'var(--c64748b)', fontSize: 13 }}>—</div>}
                      {list.slice(0, 8).map((p) => (
                        <Link key={p.id} href={c.key === 'approve' ? `/salon/approve-posts?post=${encodeURIComponent(p.id)}` : '/salon/approve-posts'}
                          style={{ display: 'block', padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', textDecoration: 'none', color: 'var(--ce2e8f0)', fontSize: 13 }}>
                          <div style={{ overflowWrap: 'anywhere' }}>{p.title}</div>
                          <div style={{ color: 'var(--c94a3b8)', fontSize: 12, marginTop: 2 }}>
                            {p.at ? new Date(p.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'numeric' }) : ''}
                            {p.media ? ` · ${p.media} ${L('ảnh/video', 'media')}` : ''}
                            {p.held ? ` · ${L('tiệm có góp ý', 'salon left a note')}` : ''}
                          </div>
                        </Link>
                      ))}
                      {list.length > 8 && <div style={{ color: 'var(--c94a3b8)', fontSize: 12 }}>+{list.length - 8}</div>}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
          {board.columns.failed.length > 0 && (
            <Card style={{ color: 'var(--cfecaca)', fontSize: 14 }}>
              {L(`${board.columns.failed.length} bài đăng không thành công — đội Lumio đang xử lý.`, `${board.columns.failed.length} posts failed — the Lumio team is on it.`)}
            </Card>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {agent('khoa') && <AgentBadge agent={agent('khoa')!} size={28} />}
                <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Quảng cáo tháng này', 'Ads this month')}</strong>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--ce2e8f0)', marginTop: 8 }}>{formatPrice(board.spend.totalCents, board.spend.currency)}</div>
              <div style={{ color: 'var(--c94a3b8)', fontSize: 13 }}>{board.spend.leads ? L(`${board.spend.leads} khách quan tâm`, `${board.spend.leads} leads`) : L('Chưa có số liệu khách quan tâm.', 'No lead figures yet.')}</div>
              {board.spend.byChannel.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 13, lineHeight: 1.7 }}>
                  {board.spend.byChannel.map((c) => <li key={c.channel}>{c.channel}: {formatPrice(c.amountCents, board.spend.currency)}{c.leads ? ` · ${c.leads} ${L('khách', 'leads')}` : ''}</li>)}
                </ul>
              )}
            </Card>

            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {agent('tu') && <AgentBadge agent={agent('tu')!} size={28} />}
                <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Nguồn khách 30 ngày', 'Where bookings came from (30 days)')}</strong>
              </div>
              {!src || src.total === 0
                ? <div style={{ color: 'var(--c94a3b8)', fontSize: 14, marginTop: 8 }}>{L('Chưa có lịch hẹn nào trong 30 ngày.', 'No bookings in 30 days.')}</div>
                : (
                  <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                    {src.bySource.map((r) => (
                      <div key={r.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 120px) 1fr auto', gap: 8, alignItems: 'center', fontSize: 13 }}>
                        <span style={{ color: 'var(--ccbd5e1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{SOURCE_TEXT[r.key]?.[vi ? 0 : 1] ?? r.key}</span>
                        <span style={{ height: 8, borderRadius: 4, background: 'var(--line)', overflow: 'hidden' }}>
                          <span style={{ display: 'block', height: '100%', width: `${Math.round((r.bookings / src.total) * 100)}%`, background: '#8B5CF6' }} />
                        </span>
                        <span style={{ color: 'var(--ce2e8f0)', minWidth: 64, textAlign: 'right' }}>{r.bookings}{r.newClients ? ` · ${r.newClients} ${L('mới', 'new')}` : ''}</span>
                      </div>
                    ))}
                    {src.byCampaign.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4 }}>
                        {L('Theo chiến dịch', 'By campaign')}: {src.byCampaign.map((c) => `${c.key} (${c.bookings})`).join(', ')}
                      </div>
                    )}
                  </div>
                )}
            </Card>
          </div>

          <Card>
            <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Đề xuất của đội', 'Team proposals')}</strong>
            {board.proposals.length === 0
              ? <div style={{ color: 'var(--c94a3b8)', fontSize: 14, marginTop: 6 }}>{L('Chưa có đề xuất nào.', 'No proposals yet.')}</div>
              : (
                <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 6 }}>
                  {board.proposals.map((p) => {
                    const a = agent(p.agentKey);
                    return (
                      <li key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                        {a && <AgentBadge agent={a} size={22} />}
                        <span style={{ flex: 1, minWidth: 0, color: 'var(--ce2e8f0)', overflowWrap: 'anywhere' }}>{p.title}</span>
                        <span style={{ fontSize: 12, color: p.status === 'approved' ? 'var(--c86efac)' : p.status === 'rejected' ? 'var(--cfecaca)' : 'var(--cfde68a)' }}>
                          {p.status === 'approved' ? L('Đã duyệt', 'Approved') : p.status === 'rejected' ? L('Không duyệt', 'Declined') : p.status === 'pending' ? L('Chờ duyệt', 'Waiting') : p.status}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{timeAgo(p.createdAt, vi)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
          </Card>

          {isSupport && <ProposeForm currency={board.spend.currency} onDone={load} />}
        </div>
      )}
    </div>
  );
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
