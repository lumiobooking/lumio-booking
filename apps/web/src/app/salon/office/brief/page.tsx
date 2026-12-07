'use client';

/**
 * Văn phòng AI › Bản tin 8h (rt332: built to the mockup's "Bản tin 8h sáng").
 *
 * Thư's note in three blocks: a greeting with today's numbers, what needs a
 * decision today (each with its button), and what each desk did yesterday.
 * Every number is the salon's own; a desk with nothing yesterday is left out.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { formatPrice } from '../../../../lib/money';
import { AgentBadge, AgentKey, ApprovalItem, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface Brief {
  date: string; yesterday: string; salon: string; industry: 'salon' | 'restaurant'; timezone: string;
  today: { appointments: number; firstAt: string | null };
  yesterdayNumbers: { revenueCents: number; currency: string; payments: number; newCustomers: number; calls: number; callsBooked: number };
  waiting: { total: number; bySource: Record<string, number>; top: ApprovalItem[] };
  lowStock: { name: string; qty: number; unit: string }[];
  lowStockCount: number;
  yesterdayByAgent?: { agent: AgentKey; n: number; key: string; extra?: number; extra2?: number }[];
}

export default function OfficeBriefPage() {
  return <SalonShell><Inner /></SalonShell>;
}

const card = { border: '1px solid var(--line)', borderRadius: 16, padding: 16, background: 'var(--c111827)' } as const;

function Inner() {
  const { token } = useAuth();
  const { vi, L } = useVi();
  const { team } = useTeam();
  const [b, setB] = useState<Brief | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<Brief>('/ai-office/brief', { token, quiet: true }).then(setB).catch((e) => setError(e instanceof Error ? e.message : 'Failed'));
  }, [token]);

  const agentOf = (k: AgentKey) => team?.agents.find((a) => a.key === k);
  const thu = agentOf('thu');
  const R = b?.industry === 'restaurant';
  const dateText = b ? new Date(`${b.date}T12:00:00Z`).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' }) : '';
  const firstAt = b?.today.firstAt ? new Date(b.today.firstAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit', timeZone: b.timezone }) : null;

  const line = (r: NonNullable<Brief['yesterdayByAgent']>[number]): string => {
    switch (r.key) {
      case 'arrived': return L(`đón ${r.n} khách`, `checked in ${r.n} clients`);
      case 'calls': return L(`nghe ${r.n} cuộc gọi, đặt ${r.extra ?? 0} ${R ? 'bàn' : 'lịch'}${r.extra2 ? `, ${r.extra2} khách chờ gọi lại` : ''}`, `answered ${r.n} calls, booked ${r.extra ?? 0}${r.extra2 ? `, ${r.extra2} to call back` : ''}`);
      case 'chats': return L(`trả lời ${r.n} cuộc chat${r.extra ? `, đặt ${r.extra} ${R ? 'bàn' : 'lịch'}` : ''}${r.extra2 ? `, soạn ${r.extra2} trả lời đánh giá` : ''}`, `answered ${r.n} chats${r.extra ? `, booked ${r.extra}` : ''}${r.extra2 ? `, drafted ${r.extra2} review replies` : ''}`);
      case 'posted': return L(`đăng ${r.n} bài`, `posted ${r.n}`);
      case 'proposals': return L(`gửi ${r.n} đề xuất`, `sent ${r.n} proposals`);
      default: return String(r.n);
    }
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', display: 'grid', gap: 14 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 22, color: 'var(--ce2e8f0)' }}>{L('Bản tin 8h sáng', '8 a.m. brief')}</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--c94a3b8)', fontSize: 14 }}>{dateText}{thu ? ` · ${L('Thư gửi', 'from Thư')}` : ''}</p>
      </div>
      {error && <div style={{ color: 'var(--cfecaca)' }}>{error}</div>}
      {!b && !error && <div style={{ color: 'var(--c94a3b8)' }}>{L('Thư đang soạn bản tin…', 'Thư is writing the brief…')}</div>}

      {b && (
        <>
          <div style={{ ...card, background: 'var(--c151f38)', borderColor: '#c7d2fe', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            {thu && <AgentBadge agent={thu} size={44} />}
            <div style={{ color: 'var(--ce2e8f0)', fontSize: 16, lineHeight: 1.6, minWidth: 0 }}>
              {L('Chào buổi sáng. ', 'Good morning. ')}
              {L('Hôm qua tiệm có ', 'Yesterday: ')}<strong>{formatPrice(b.yesterdayNumbers.revenueCents, b.yesterdayNumbers.currency)}</strong>
              {L(` từ ${b.yesterdayNumbers.payments} lần thanh toán, `, ` from ${b.yesterdayNumbers.payments} payments, `)}
              <strong>{b.yesterdayNumbers.newCustomers}</strong>{L(' khách mới', ' new clients')}
              {b.yesterdayNumbers.calls > 0 && <>{L(', AI nghe ', ', AI answered ')}<strong>{b.yesterdayNumbers.calls}</strong>{L(' cuộc gọi', ' calls')}</>}.{' '}
              {L('Hôm nay có ', 'Today: ')}<strong>{b.today.appointments}</strong>{R ? L(' bàn đặt', ' reservations') : L(' lịch', ' bookings')}
              {firstAt ? L(`, sớm nhất ${firstAt}`, `, first at ${firstAt}`) : ''}
              {L(' và ', ' and ')}<strong>{b.waiting.total}</strong>{L(' việc cần anh/chị quyết.', ' things for you to decide.')}
            </div>
          </div>

          <div style={card}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Cần quyết hôm nay', 'To decide today')}</h2>
            {b.waiting.top.length === 0 && b.lowStock.length === 0 && <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Không có việc nào.', 'Nothing today.')}</div>}
            <div style={{ display: 'grid', gap: 8 }}>
              {b.waiting.top.map((i) => (
                <div key={i.ref} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B', flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0, color: 'var(--ce2e8f0)', fontSize: 15, overflowWrap: 'anywhere' }}>{i.title}</span>
                  <Link href="/salon/office/approvals" style={pill}>{L('Duyệt', 'Approve')}</Link>
                </div>
              ))}
              {b.lowStockCount > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: '#3B82F6', flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0, color: 'var(--ce2e8f0)', fontSize: 15 }}>
                    {L(`Kho sắp hết ${b.lowStockCount} món`, `${b.lowStockCount} supplies running low`)}: {b.lowStock.map((s) => s.name).join(', ')}
                  </span>
                  <Link href="/salon/inventory" style={pill}>{L('Xem', 'View')}</Link>
                </div>
              )}
            </div>
          </div>

          <div style={card}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, color: 'var(--ce2e8f0)' }}>{L('Hôm qua đội AI đã làm', 'What the team did yesterday')}</h2>
            {(b.yesterdayByAgent ?? []).length === 0 && <div style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{L('Hôm qua chưa có việc nào được ghi lại.', 'Nothing recorded yesterday.')}</div>}
            <div style={{ display: 'grid', gap: 10 }}>
              {(b.yesterdayByAgent ?? []).map((r) => {
                const a = agentOf(r.agent);
                return (
                  <div key={r.agent} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--ce2e8f0)' }}>
                    {a && <AgentBadge agent={a} size={26} />}
                    <span><strong>{a?.name}</strong> {line(r)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const pill = { padding: '6px 14px', borderRadius: 10, background: 'var(--c151f38)', color: 'var(--ca5b4fc)', fontWeight: 700, fontSize: 14, textDecoration: 'none', flex: 'none' } as const;
