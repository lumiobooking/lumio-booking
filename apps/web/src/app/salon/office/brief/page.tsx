'use client';

/**
 * Văn phòng AI › Báo cáo 8h (rt329, unannounced).
 *
 * Thư's morning note: today's bookings, yesterday's money and new clients,
 * what the phones did, what is waiting, what is running low. Every number is
 * read from the salon's own records; a zero is shown as a zero, never padded.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { formatPrice } from '../../../../lib/money';
import { AgentBadge, ApprovalItem, Card, PageTitle, PreviewNote, useTeam, useVi } from '../../../../components/office/OfficeKit';

interface Brief {
  date: string; yesterday: string; salon: string; industry: 'salon' | 'restaurant'; timezone: string;
  today: { appointments: number; firstAt: string | null };
  yesterdayNumbers: { revenueCents: number; currency: string; payments: number; newCustomers: number; calls: number; callsBooked: number };
  waiting: { total: number; bySource: Record<string, number>; top: ApprovalItem[] };
  lowStock: { name: string; qty: number; unit: string }[];
  lowStockCount: number;
}

export default function OfficeBriefPage() {
  return <SalonShell><Inner /></SalonShell>;
}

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

  const thu = team?.agents.find((a) => a.key === 'thu');
  const restaurant = b?.industry === 'restaurant';
  const dateText = b ? new Date(`${b.date}T12:00:00Z`).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
  const firstAt = b?.today.firstAt ? new Date(b.today.firstAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit', timeZone: b.timezone }) : null;

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <PreviewNote />
      <PageTitle title={L('Báo cáo 8h sáng', '8 a.m. brief')} sub={dateText} />
      {error && <Card style={{ color: 'var(--cfecaca)' }}>{error}</Card>}
      {!b && !error && <Card style={{ color: 'var(--c94a3b8)' }}>{L('Thư đang soạn báo cáo…', 'Thư is writing the brief…')}</Card>}
      {b && (
        <div style={{ display: 'grid', gap: 12 }}>
          <Card style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            {thu && <AgentBadge agent={thu} size={40} />}
            <div style={{ minWidth: 0, color: 'var(--ce2e8f0)', lineHeight: 1.6 }}>
              <div style={{ fontWeight: 600 }}>{L(`Chào buổi sáng${b.salon ? `, ${b.salon}` : ''}.`, `Good morning${b.salon ? `, ${b.salon}` : ''}.`)}</div>
              <div style={{ color: 'var(--ccbd5e1)' }}>
                {b.today.appointments > 0
                  ? L(`Hôm nay có ${b.today.appointments} ${restaurant ? 'bàn đặt trước' : 'lịch hẹn'}${firstAt ? `, sớm nhất lúc ${firstAt}` : ''}.`,
                    `${b.today.appointments} ${restaurant ? 'reservations' : 'appointments'} today${firstAt ? `, first at ${firstAt}` : ''}.`)
                  : L(`Hôm nay chưa có ${restaurant ? 'bàn đặt trước' : 'lịch hẹn'} nào.`, `No ${restaurant ? 'reservations' : 'appointments'} yet today.`)}
                {' '}
                {b.waiting.total > 0
                  ? L(`Có ${b.waiting.total} việc chờ anh/chị duyệt.`, `${b.waiting.total} things wait for you.`)
                  : L('Không có việc nào chờ duyệt.', 'Nothing waits for you.')}
              </div>
            </div>
          </Card>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <Stat label={L('Doanh thu hôm qua', 'Yesterday’s sales')} value={formatPrice(b.yesterdayNumbers.revenueCents, b.yesterdayNumbers.currency)} sub={L(`${b.yesterdayNumbers.payments} lần thanh toán`, `${b.yesterdayNumbers.payments} payments`)} />
            <Stat label={L('Khách mới hôm qua', 'New clients yesterday')} value={String(b.yesterdayNumbers.newCustomers)} />
            <Stat label={L('Cuộc gọi hôm qua', 'Calls yesterday')} value={String(b.yesterdayNumbers.calls)} sub={L(`${b.yesterdayNumbers.callsBooked} cuộc đặt được ${restaurant ? 'bàn' : 'lịch'}`, `${b.yesterdayNumbers.callsBooked} booked`)} />
            <Stat label={L('Sắp hết hàng', 'Running low')} value={String(b.lowStockCount)} warn={b.lowStockCount > 0} />
          </div>

          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Việc chờ duyệt', 'Waiting for you')}</strong>
              <Link href="/salon/office/approvals" style={{ color: '#818cf8', fontSize: 14 }}>{L('Xem tất cả', 'See all')}</Link>
            </div>
            {b.waiting.top.length === 0
              ? <div style={{ color: 'var(--c94a3b8)', marginTop: 8, fontSize: 14 }}>{L('Không có.', 'None.')}</div>
              : (
                <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.7 }}>
                  {b.waiting.top.map((i) => <li key={i.ref} style={{ overflowWrap: 'anywhere' }}>{i.title}</li>)}
                </ul>
              )}
          </Card>

          {b.lowStock.length > 0 && (
            <Card>
              <strong style={{ color: 'var(--ce2e8f0)' }}>{L('Kim báo sắp hết', 'Kim: running low')}</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--ccbd5e1)', fontSize: 14, lineHeight: 1.7 }}>
                {b.lowStock.map((s) => <li key={s.name}>{s.name} — {L('còn', 'left')} {s.qty} {s.unit}</li>)}
              </ul>
              <Link href="/salon/inventory" style={{ color: '#818cf8', fontSize: 14, display: 'inline-block', marginTop: 6 }}>{L('Mở kho', 'Open stock')}</Link>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <Card style={{ padding: 14 }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: warn ? 'var(--cfde68a)' : 'var(--ce2e8f0)', marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{sub}</div>}
    </Card>
  );
}
