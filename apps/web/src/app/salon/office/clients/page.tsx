'use client';

/**
 * Văn phòng AI › Nhóm khách (rt329, unannounced).
 *
 * The salon's clients in five plain groups by their own visit dates, each
 * with the one thing worth doing about it and where in Lumio that is done
 * today. Plus the two asks that bring new clients for free: photos and
 * reviews from happy clients, and a story they can share.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { AgentBadge, AgentKey, Card, PageTitle, PreviewNote, btn, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface Segments { total: number; groups: { key: string; count: number; agent: AgentKey; href: string }[] }

const GROUP: Record<string, { vi: [string, string, string]; en: [string, string, string]; tone: string }> = {
  new: { vi: ['Khách mới', 'Tới trong 30 ngày qua', 'Gửi lời cảm ơn, mời đặt lần hai'], en: ['New', 'Joined in the last 30 days', 'Say thanks, invite a second visit'], tone: 'var(--c86efac)' },
  regular: { vi: ['Khách quen', 'Ghé trong 45 ngày', 'Giữ chân: nhắc lịch, ưu đãi thành viên'], en: ['Regulars', 'Visited in 45 days', 'Keep them: reminders, member offers'], tone: 'var(--c93c5fd)' },
  at_risk: { vi: ['Sắp mất', '45–90 ngày chưa quay lại', 'Vy nhắn mời quay lại kèm ưu đãi nhỏ'], en: ['Slipping', '45–90 days away', 'Vy invites them back with a small offer'], tone: 'var(--cfde68a)' },
  lost: { vi: ['Đã lâu không quay lại', 'Hơn 90 ngày', 'Chiến dịch gọi khách cũ quay lại'], en: ['Lapsed', 'Over 90 days', 'Win-back campaign'], tone: 'var(--cfecaca)' },
  never: { vi: ['Chưa từng ghé', 'Có số nhưng chưa có lượt nào', 'Hà gọi lại những khách hỏi mà chưa đặt'], en: ['Never visited', 'Contact only, no visit', 'Hà calls back the ones who asked'], tone: 'var(--c94a3b8)' },
};

export default function OfficeClientsPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [seg, setSeg] = useState<Segments | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<Segments>('/ai-office/segments', { token, quiet: true }).then(setSeg).catch((e) => setError(e instanceof Error ? e.message : 'Failed'));
  }, [token]);

  const agent = (k: AgentKey) => team?.agents.find((a) => a.key === k);

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Nhóm khách', 'Client groups')} sub={seg ? L(`${seg.total} khách, chia theo lần ghé gần nhất.`, `${seg.total} clients, grouped by their last visit.`) : undefined} />
      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!seg && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Đang chia nhóm…', 'Grouping…')}</Card>}
      {seg && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
            {seg.groups.map((g) => {
              const t = GROUP[g.key];
              if (!t) return null;
              const [name, rule, act] = vi ? t.vi : t.en;
              const a = agent(g.agent);
              return (
                <Card key={g.key}>
                  <div style={{ color: t.tone, fontSize: 13, fontWeight: 700 }}>{name}</div>
                  <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--ce2e8f0)', marginTop: 2 }}>{g.count}</div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{rule}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontSize: 13, color: 'var(--ccbd5e1)' }}>
                    {a && <AgentBadge agent={a} size={22} />}
                    <span style={{ minWidth: 0 }}>{act}</span>
                  </div>
                  <Link href={g.href} style={{ ...btn(), display: 'inline-block', textDecoration: 'none', marginTop: 10, fontSize: 13 }}>{L('Mở', 'Open')}</Link>
                </Card>
              );
            })}
          </div>

          <ClientPhotos />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            <Card>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Xin ảnh & đánh giá từ khách vui', 'Ask happy clients for photos & reviews')}</strong>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: '6px 0 10px' }}>
                {L('Khách quét QR ở quầy để để lại đánh giá Google. Càng nhiều đánh giá thật, tiệm càng dễ được tìm thấy.', 'Clients scan the QR at the desk to leave a Google review. More real reviews make you easier to find.')}
              </p>
              <Link href="/salon/reviews" style={{ ...btn(), display: 'inline-block', textDecoration: 'none' }}>{L('Mở QR & thưởng', 'Open QR & rewards')}</Link>
            </Card>
            <Card>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Chia sẻ story', 'Share a story')}</strong>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: '6px 0 10px' }}>
                {L('Một khung story 9:16 của văn phòng AI kèm tên tiệm và link đặt lịch — không lộ số liệu hay tên khách. Quay 15 giây rồi đăng.', 'A 9:16 story of your AI office with your name and booking link — no numbers or client names. Record 15 seconds and post.')}
              </p>
              <Link href="/salon/office/story" style={{ ...btn(), display: 'inline-block', textDecoration: 'none' }}>{L('Làm story', 'Make a story')}</Link>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

interface Photo { id: string; url: string; rating: number; comment: string; name: string | null; at: string; used: boolean }

/** rt336: photos clients sent with their after-visit feedback — handed to Mây only with the owner's word. */
function ClientPhotos() {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const [items, setItems] = useState<Photo[] | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ items: Photo[] }>('/ai-office/client-photos', { token, quiet: true }).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [token]);
  const use = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch('/ai-office/client-photos/use', { method: 'POST', token, body: { feedbackId: id, consent: true } });
      setItems((xs) => (xs ?? []).map((x) => (x.id === id ? { ...x, used: true } : x)));
      setAsk(null); setAgreed(false);
    } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Ảnh khách gửi', 'Photos from clients')}</strong>
        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{L('Khách gửi kèm góp ý sau lượt · 90 ngày', 'Sent with after-visit feedback · 90 days')}</span>
      </div>
      {items === null && <div style={{ color: 'var(--c94a3b8)', fontSize: 14, marginTop: 8 }}>{L('Đang tải…', 'Loading…')}</div>}
      {items && items.length === 0 && <div style={{ color: 'var(--c94a3b8)', fontSize: 14, marginTop: 8 }}>{L('Chưa có khách nào gửi ảnh. Khách gửi ảnh khi trả lời góp ý sau lượt.', 'No photos yet. Clients add one when they answer the after-visit feedback.')}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, marginTop: 10 }}>
        {(items ?? []).map((p) => (
          <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: 'var(--c0f172a)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" style={{ display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'cover' }} />
            <div style={{ padding: 8, fontSize: 12, color: 'var(--ccbd5e1)' }}>
              <div>{'★'.repeat(Math.max(0, Math.min(5, p.rating)))} {p.name ?? ''}</div>
              <div style={{ color: 'var(--c94a3b8)' }}>{new Date(p.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}</div>
              {p.used ? (
                <div style={{ marginTop: 6, color: 'var(--c86efac)', fontWeight: 600 }}>{L('Đã đưa cho Mây', 'Given to Mây')}</div>
              ) : ask === p.id ? (
                <div style={{ marginTop: 6, display: 'grid', gap: 6 }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                    <span>{L('Khách đã đồng ý cho tiệm đăng ảnh này', 'The client agreed to have this posted')}</span>
                  </label>
                  <button type="button" disabled={!agreed || busy} onClick={() => use(p.id)} style={{ ...btn('primary'), padding: '6px 8px', minHeight: 30, fontSize: 12 }}>{L('Đưa cho Mây', 'Give to Mây')}</button>
                </div>
              ) : (
                <button type="button" onClick={() => { setAsk(p.id); setAgreed(false); }} style={{ ...btn(), marginTop: 6, padding: '6px 8px', minHeight: 30, fontSize: 12, width: '100%' }}>{L('Dùng cho bài đăng', 'Use in a post')}</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

