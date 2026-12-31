'use client';

import { onClientLink } from '../lib/client-drawer';
import type { CSSProperties, ReactNode } from 'react';
import { fmtInTz } from '../lib/datetime';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NeighborLine } from './NeighborLine';
import { apiFetch } from '../lib/api';
import { srcMetaOf } from '../lib/booking-sources';
import { useIsMobile } from '../lib/responsive';
import { uiLocale } from '../lib/datetime';

const STATUS_COLOR: Record<string, string> = {
  PENDING: '#eab308', ASSIGNED: '#3b82f6', ACCEPTED: '#22c55e', CONFIRMED: '#22c55e',
  ARRIVED: '#14b8a6', COMPLETED: '#a855f7', REJECTED: '#ef4444', CANCELLED: 'var(--c94a3b8)', NO_SHOW: '#ef4444',
};

interface Detail {
  id: string;
  status: string;
  startTime: string;
  endTime: string;
  notes: string | null;
  partySize?: number | null;
  preferredStaff?: { id: string; firstName: string; lastName: string | null } | null;
  source?: string | null;
  utmSource?: string | null;
  attrReferrer?: string | null;
  attrLandingUrl?: string | null;
  customer: { id: string; firstName: string; lastName: string | null; email: string | null; phone: string | null } | null;
  service: { id: string; name: string; durationMinutes: number } | null;
  assignedStaff: { id: string; firstName: string; lastName: string | null } | null;
  table?: { id: string; name: string; seats: number } | null;
  payments?: { status: string; amountCents: number }[];
}

/**
 * Read-only detail sheet for a single booking/reservation. Fetches GET
 * /bookings/:id and renders customer, service, staff, table, timing, payment
 * and quick call / profile actions. Used by the Notifications feed and the
 * top-bar notification bell. Bottom-sheet on phones, centered modal on desktop.
 */
export function BookingDetailSheet({ token, apptId, onClose, lang, L }: { token?: string | null; apptId: string; onClose: () => void; lang: string; L: (vi: string, en: string) => string }) {
  const isMobile = useIsMobile();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const [tz, setTz] = useState<string | undefined>(() => (typeof window !== 'undefined' ? (window.localStorage.getItem('lumio_tz') || undefined) : undefined));

  useEffect(() => {
    let alive = true;
    setD(null); setErr(false);
    (async () => {
      try { const r = await apiFetch<Detail>(`/bookings/${apptId}`, { token }); if (alive) setD(r); }
      catch { if (alive) setErr(true); }
    })();
    return () => { alive = false; };
  }, [apptId, token]);

  useEffect(() => {
    apiFetch<{ timezone?: string }>('/me/tenant', { token })
      .then((r) => { if (r?.timezone) { setTz(r.timezone); try { window.localStorage.setItem('lumio_tz', r.timezone); } catch { /* ignore */ } } })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const fullName = (o?: { firstName: string; lastName: string | null } | null, fb = L('Khách', 'Guest')) =>
    o ? ([o.firstName, o.lastName].filter(Boolean).join(' ').trim() || fb) : fb;
  const fmtWhen = (iso: string) => fmtInTz(iso, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
  const fmtTime = (iso: string) => fmtInTz(iso, { hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
  const money = (cents: number) => { try { return new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100); } catch { return '$' + Math.round(cents / 100); } };
  // Same resolver as the calendar, legend and reports: the door (`hosted`,
  // `plugin`…) refined by utm / referrer / landing page, so a Google Maps
  // customer reads "Google Maps" here too, not the raw channel code.
  const sourceLabel = (d: { source?: string | null; utmSource?: string | null; attrReferrer?: string | null; attrLandingUrl?: string | null }) => {
    const m = srcMetaOf(d);
    return L(m.labelVi, m.labelEn);
  };

  const paid = d?.payments?.find((p) => p.status === 'PAID');
  const status = d?.status ?? '';
  const statusColor = STATUS_COLOR[status] ?? 'var(--c94a3b8)';

  const overlay: CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', zIndex: 200 };
  const card: CSSProperties = { width: '100%', maxWidth: 460, background: 'var(--c0f172a)', border: '1px solid var(--c223047)', borderRadius: isMobile ? '18px 18px 0 0' : 16, padding: '16px 18px 20px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 -8px 40px rgba(0,0,0,0.5)' };

  const Row = ({ label, children }: { label: string; children: ReactNode }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <span style={{ color: 'var(--c94a3b8)', fontSize: 13, flexShrink: 0 }}>{label}</span>
      <span style={{ color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, textAlign: 'right', wordBreak: 'break-word' }}>{children}</span>
    </div>
  );

  const content = (
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--cf8fafc)' }}>{d ? fullName(d.customer) : L('Đang tải…', 'Loading…')}</div>
            {d && <span style={{ display: 'inline-block', marginTop: 6, color: statusColor, border: `1px solid ${statusColor}`, borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 600 }}>{status}</span>}
          </div>
          <button onClick={onClose} aria-label={L('Đóng', 'Close')} style={{ background: 'var(--c1e293b)', border: '1px solid var(--c334155)', color: 'var(--ccbd5e1)', width: 34, height: 34, borderRadius: 9, cursor: 'pointer', fontSize: 18, lineHeight: 1, flexShrink: 0 }}>×</button>
        </div>

        {err ? (
          <p style={{ color: 'var(--cf87171)', fontSize: 14, marginTop: 14 }}>{L('Không tải được chi tiết. Có thể lịch hẹn đã bị xoá.', 'Could not load details — the booking may have been removed.')}</p>
        ) : !d ? (
          <p style={{ color: 'var(--c64748b)', fontSize: 14, marginTop: 14 }}>{L('Đang tải chi tiết…', 'Loading details…')}</p>
        ) : (
          <>
            <div style={{ marginTop: 8 }}>
              <Row label={L('Thời gian', 'When')}>{fmtWhen(d.startTime)}{d.endTime ? ` – ${fmtTime(d.endTime)}` : ''}</Row>
              <Row label={L('Dịch vụ', 'Service')}>{d.service?.name ?? '—'}{d.service?.durationMinutes ? ` · ${d.service.durationMinutes} min` : ''}</Row>
              <Row label={L('Nhân viên', 'Staff')}>{d.assignedStaff ? fullName(d.assignedStaff, '—') : L('Chưa phân công', 'Unassigned')}</Row>
              {d.preferredStaff && d.preferredStaff.id !== d.assignedStaff?.id && <Row label={L('Thợ khách yêu cầu', 'Asked for')}><span style={{ color: 'var(--cfcd34d)', fontWeight: 600 }}>★ {fullName(d.preferredStaff, '—')}</span></Row>}
              {d.table && <Row label={L('Bàn', 'Table')}>{d.table.name}{d.table.seats ? ` · ${d.table.seats} ${L('chỗ', 'seats')}` : ''}</Row>}
              {d.partySize ? <Row label={L('Số người', 'Party')}>{d.partySize}</Row> : null}
              <Row label={L('Nguồn', 'Source')}>{sourceLabel(d)}</Row>
              <Row label={L('Thanh toán', 'Payment')}>
                {paid ? <span style={{ color: '#34d399' }}>{L('Đã thu', 'Paid')} {money(paid.amountCents)}</span> : <span style={{ color: 'var(--c94a3b8)' }}>{L('Chưa thu · thu tại quầy', 'Unpaid · at checkout')}</span>}
              </Row>
              {d.customer?.phone && <Row label={L('Điện thoại', 'Phone')}><a href={`tel:${d.customer.phone}`} style={{ color: 'var(--c818cf8)', textDecoration: 'none' }}>{d.customer.phone}</a></Row>}
              {d.customer?.email && <Row label="Email"><a href={`mailto:${d.customer.email}`} style={{ color: 'var(--c818cf8)', textDecoration: 'none' }}>{d.customer.email}</a></Row>}
              {d.customer?.id && <NeighborLine token={token ?? null} customerId={d.customer.id} vi={L('vi', 'en') === 'vi'} />}
              {d.notes && <Row label={L('Ghi chú', 'Notes')}><span style={{ whiteSpace: 'pre-wrap' }}>{d.notes}</span></Row>}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
              {d.customer?.phone && (
                <a href={`tel:${d.customer.phone}`} style={{ flex: 1, minWidth: 130, textAlign: 'center', padding: '11px 14px', borderRadius: 10, background: '#6366f1', color: '#fff', fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>{L('Gọi khách', 'Call guest')}</a>
              )}
              {d.customer?.id && (
                <a href={`/salon/customers/${d.customer.id}`} onClick={(e) => onClientLink(e, d.customer?.id)} style={{ flex: 1, minWidth: 130, textAlign: 'center', padding: '11px 14px', borderRadius: 10, background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--ce2e8f0)', fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>{L('Hồ sơ khách', 'Customer')}</a>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(content, document.body);
}
