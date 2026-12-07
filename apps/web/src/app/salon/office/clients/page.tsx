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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            <Card>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Xin ảnh & đánh giá từ khách vui', 'Ask happy clients for photos & reviews')}</strong>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: '6px 0 10px' }}>
                {L('Khách quét QR ở quầy để để lại đánh giá Google. Càng nhiều đánh giá thật, tiệm càng dễ được tìm thấy.', 'Clients scan the QR at the desk to leave a Google review. More real reviews make you easier to find.')}
              </p>
              <Link href="/salon/reviews" style={{ ...btn(), display: 'inline-block', textDecoration: 'none' }}>{L('Mở QR & thưởng', 'Open QR & rewards')}</Link>
            </Card>
            <Card>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Khách chia sẻ story', 'Client story shares')}</strong>
              <p style={{ color: 'var(--c94a3b8)', fontSize: 14, margin: '6px 0 10px' }}>
                {L('Khi đội Lumio làm mẫu story có tên tiệm và link đặt lịch cho khách đăng lại, mẫu sẽ nằm trong lịch đăng để anh/chị duyệt trước.', 'When the Lumio team makes a story template with your name and booking link for clients to repost, it appears in your post calendar for approval first.')}
              </p>
              <Link href="/salon/approve-posts" style={{ ...btn(), display: 'inline-block', textDecoration: 'none' }}>{L('Mở lịch đăng', 'Open the post calendar')}</Link>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
