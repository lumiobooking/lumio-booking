'use client';

/**
 * rt466 — one client, tidy. A header with the three things done most (book,
 * gift card, check out), four numbers, and four tabs instead of ten boxes in
 * a row: Tổng quan (what's next, the last visits, notes, the wallet at a
 * glance), Lịch sử (bookings and till sales in one list), Ví & quà (points,
 * gift cards, offers, invites — the one place to add or remove points), and
 * Hồ sơ (the trade record, birthday, forms, the old system). Points and gift
 * cards are the client's whole wallet: every profile with the same phone or
 * email, the same numbers the client sees on their phone.
 */
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { SalonShell } from '../../../../components/SalonShell';
import { useAuth } from '../../../../lib/auth';
import { apiFetch } from '../../../../lib/api';
import { ui, formatPrice } from '../../../../lib/ui';
import { usePaged, Pager } from '../../../../components/ListFilter';
import { useLang, tr } from '../../../../lib/i18n';
import { ind } from '../../../../lib/ui-industry';
import { IndustryRecordCard } from '../../../../components/IndustryRecordCard';
import { PastHistoryCard, type Past } from '../../../../components/PastHistoryCard';
import { ClientFormsPanel } from '../../../../components/forms/ClientFormsPanel';
import { uiLocale } from '../../../../lib/datetime';
import { CustomerWalletCard, type Wallet } from '../../../../components/CustomerWalletCard';
import { clientVisits, type Visit, type VisitAppt, type VisitOrder } from '../../../../lib/client-visits';
import { RebookSheet, type RebookService, type RebookStaff } from '../../../../components/RebookSheet';
import { MaybeSameClient } from '../../../../components/MaybeSameClient';

interface Pay { id: string; amountCents: number; currency: string; status: string; type: string; createdAt: string }
type Appt = Omit<VisitAppt, 'payments'> & { payments: Pay[] };
interface LoyaltyTxn { id: string; points: number; balanceAfter: number; reason: string; createdAt: string }
type OrderRow = VisitOrder & { orderNumber: number; currency: string; tipCents: number; items: { id?: string; name: string; quantity: number; lineTotalCents?: number; staffMemberId?: string | null }[] };
interface CustomerDetail {
  id: string; firstName: string; lastName: string | null; email: string | null; phone: string | null;
  notes: string | null; birthDate: string | null; createdAt: string;
  loyaltyPoints?: number;
  loyaltyPointsTotal?: number;
  loyaltyTransactions?: LoyaltyTxn[];
  appointments: Appt[];
  orders?: OrderRow[];
  stats: { bookings: number; completed: number; noShows?: number; visits?: number; walkInSales?: number; totalSpentCents: number; lastVisit: string | null };
  industryFields?: Record<string, string | number>;
  past?: Past;
  smsConsent?: boolean; neighborAt?: string | null; neighborZip?: string | null;
  profile?: { visits: number; favourites: { name: string; count: number }[]; preferredStaff: { name: string; count: number } | null; usualWeekday: number | null; usualPart: 'morning' | 'afternoon' | 'evening' | null; avgSpendCents: number | null; lastServices: string[]; lastStaff: string | null };
}
type Tab = 'tq' | 'ls' | 'vi' | 'hs';

export default function CustomerDetailPage() {
  return (
    <SalonShell>
      <Inner />
    </SalonShell>
  );
}

function Inner() {
  const { token, user } = useAuth();
  const isOwner = user?.role === 'SALON_ADMIN' || user?.role === 'SUPER_ADMIN';
  const { lang } = useLang();
  const vi = lang === 'vi';
  const t = (k: string) => tr(k, lang);
  const L = (v: string, e: string) => ind(vi ? v : e);
  const params = useParams();
  const id = String(params?.id ?? '');
  const [c, setC] = useState<CustomerDetail | null>(null);
  const [salonTz, setSalonTz] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [services, setServices] = useState<RebookService[]>([]);
  const [staff, setStaff] = useState<RebookStaff[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTabState] = useState<Tab>('tq');
  const [walletMode, setWalletMode] = useState<'give' | undefined>(undefined);
  const [walletKey, setWalletKey] = useState(0);
  const [rebook, setRebook] = useState<Visit['rebook'] | null>(null);
  const [booked, setBooked] = useState<string | null>(null);
  const [bday, setBday] = useState('');
  const [bdaySaved, setBdaySaved] = useState(false);
  const [refLink, setRefLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const setTab = (x: Tab) => {
    setTabState(x);
    try { window.history.replaceState(null, '', `#${x}`); } catch { /* ignore */ }
  };
  useEffect(() => {
    const h = (typeof window !== 'undefined' ? window.location.hash.slice(1) : '') as Tab;
    if (['tq', 'ls', 'vi', 'hs'].includes(h)) setTabState(h);
    else if ((h as string) === 'give') { setWalletMode('give'); setTabState('vi'); }
  }, []);

  const loadWallet = useCallback(() => {
    if (!token || !id) return;
    apiFetch<Wallet>(`/customer-wallet/${id}`, { token }).then(setWallet).catch(() => setWallet(null));
  }, [token, id]);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    try {
      const data = await apiFetch<CustomerDetail>(`/customers/${id}`, { token });
      setC(data);
      setBday(data.birthDate ? data.birthDate.slice(0, 10) : '');
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to load customer'); }
    finally { setLoading(false); }
    loadWallet();
  }, [token, id, loadWallet]);

  useEffect(() => {
    void load();
    if (!token) return;
    apiFetch<{ company?: { timezone?: string }; booking?: { currency?: string } }>('/settings', { token })
      .then((st) => { if (st?.company?.timezone) setSalonTz(st.company.timezone); if (st?.booking?.currency) setCurrency(st.booking.currency); })
      .catch(() => undefined);
    apiFetch<RebookService[]>('/services', { token }).then(setServices).catch(() => undefined);
    apiFetch<RebookStaff[]>('/staff', { token }).then((s) => setStaff(s.filter((x) => x.isActive !== false))).catch(() => undefined);
    apiFetch<{ code: string; link: string }>(`/referral/customer/${id}`, { token }).then((r) => setRefLink(r.link)).catch(() => setRefLink(null));
  }, [load, token, id]);

  async function saveBirthday() {
    try {
      await apiFetch(`/customers/${id}`, { method: 'PATCH', token, body: { birthDate: bday || null } });
      setBdaySaved(true); setTimeout(() => setBdaySaved(false), 2500);
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed'); }
  }
  async function markPaid(paymentId: string) {
    try { await apiFetch(`/payments/${paymentId}/mark-paid`, { method: 'POST', token }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Action failed'); }
  }

  const visits = c ? clientVisits(c.appointments, c.orders ?? [], services, new Date(), salonTz || undefined) : [];
  const pgVisits = usePaged(visits, 15);
  const pgLoyalty = usePaged(c?.loyaltyTransactions ?? [], 10);

  if (loading) return <p style={{ color: 'var(--c94a3b8)' }}>{t('cu.loading')}</p>;
  if (error && !c) return <div style={ui.banner}>{error}</div>;
  if (!c) return <p style={{ color: 'var(--c94a3b8)' }}>{t('cu.notFound')}</p>;

  const name = `${c.firstName} ${c.lastName ?? ''}`.trim();
  const upcoming = visits.filter((v) => v.kind === 'upcoming').sort((a, b) => a.at.localeCompare(b.at));
  const done = visits.filter((v) => v.kind === 'done');
  const lastDone = done.find((v) => v.rebook.length);
  const visitCount = (c.stats.visits ?? c.stats.completed) + 0;
  const spent = c.stats.totalSpentCents;
  const points = wallet?.points.points ?? c.loyaltyPointsTotal ?? c.loyaltyPoints ?? 0;
  const cardTotal = (wallet?.giftCards ?? []).reduce((a, g) => a + g.balanceCents, 0);
  const regular = visitCount >= 2;
  const warn = Object.entries(c.industryFields ?? {}).filter(([k, v]) => /allerg|health|medical|contra/i.test(k) && String(v).trim());
  const fmtD = (s: string) => fmtDate(s, salonTz);
  const fmtWhen = (s: string) => {
    const d = new Date(s);
    try { return d.toLocaleString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit', ...(salonTz ? { timeZone: salonTz } : {}) }); }
    catch { return d.toLocaleString(uiLocale()); }
  };
  const posHref = `/salon/pos?customerId=${c.id}&customer=${encodeURIComponent(name)}`;
  const openGift = () => { setWalletMode('give'); setWalletKey((k) => k + 1); setTab('vi'); };

  const btn: CSSProperties = { minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, textDecoration: 'none', whiteSpace: 'nowrap' };
  const primary: CSSProperties = { ...btn, background: '#4f46e5', borderColor: '#4f46e5', color: '#fff' };
  const card: CSSProperties = { ...ui.card, marginBottom: 0 };
  const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 0', borderTop: '1px solid var(--c1f2937)', fontSize: 14 };
  const muted: CSSProperties = { color: 'var(--c94a3b8)' };
  const pill = (v: Visit) => v.kind === 'upcoming'
    ? { t: L('Sắp tới', 'Upcoming'), bg: 'rgba(79,70,229,.12)', fg: 'var(--ink-link)' }
    : v.kind === 'missed' ? { t: v.status === 'NO_SHOW' ? L('Vắng', 'No-show') : L('Đã huỷ', 'Cancelled'), bg: 'rgba(249,115,22,.14)', fg: 'var(--ink-warn)' }
      : { t: L('Đã làm', 'Done'), bg: 'rgba(34,197,94,.14)', fg: 'var(--ink-good)' };
  const Pill = ({ v }: { v: Visit }) => { const p = pill(v); return <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: p.bg, color: p.fg, whiteSpace: 'nowrap', alignSelf: 'flex-start' }}>{p.t}</span>; };
  const H = ({ children, link }: { children: ReactNode; link?: ReactNode }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
      <b style={{ fontSize: 15 }}>{children}</b>{link}
    </div>
  );
  const linkBtn: CSSProperties = { background: 'none', border: 'none', color: 'var(--c818cf8)', fontSize: 13, cursor: 'pointer', padding: 0, fontFamily: 'inherit' };
  const VisitRow = ({ v, withRebook }: { v: Visit; withRebook?: boolean }) => (
    <div style={{ ...row, alignItems: 'flex-start' }}>
      <div style={{ minWidth: 0 }}>
        <b>{v.kind === 'upcoming' ? fmtWhen(v.at) : fmtD(v.at)}</b>
        <div style={muted}>{v.lines.map((l) => `${l.name}${l.staff ? ` · ${l.staff}` : ''}`).join(', ') || '—'}</div>
        {withRebook && v.rebook.length > 0 && v.kind !== 'upcoming' && (
          <button type="button" onClick={() => { setBooked(null); setRebook(v.rebook); }} style={{ ...linkBtn, marginTop: 4 }}>↻ {L('Đặt lại', 'Book again')}</button>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
        <Pill v={v} />
        {v.paidCents > 0 && <span style={{ fontWeight: 600 }}>{formatPrice(v.paidCents, currency)}</span>}
      </div>
    </div>
  );

  return (
    <section>
      <a href="/salon/customers" style={{ color: 'var(--c818cf8)', fontSize: 13, textDecoration: 'none' }}>{t('cu.back')}</a>

      {/* Header: who, how to reach them, and the three things done most. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '12px 0 16px', flexWrap: 'wrap' }}>
        <span style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(79,70,229,.14)', color: 'var(--ink-link)', display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 700, flexShrink: 0 }}>
          {(c.firstName || '?').charAt(0).toUpperCase()}
        </span>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{name}</h1>
          <div style={{ ...muted, fontSize: 14, display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 2 }}>
            {c.phone ? <a href={`tel:${c.phone}`} style={{ color: 'inherit' }}>📞 {c.phone}</a> : <span>{t('cu.noPhone')}</span>}
            {c.email && <span style={{ overflowWrap: 'anywhere' }}>✉️ {c.email}</span>}
            {wallet?.otherContacts?.length ? <span style={{ overflowWrap: 'anywhere' }} title={L('Số và email của hồ sơ đã gộp. Khách đăng nhập bằng chúng vẫn vào hồ sơ này.', 'From a merged profile. Signing in with them opens this profile.')}>{L('Liên hệ khác', 'Other contacts')}: {wallet.otherContacts.join(' · ')}</span> : null}
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: regular ? 'rgba(34,197,94,.14)' : 'var(--c1e293b)', color: regular ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>
              {regular ? L('Khách quen', 'Regular') : L('Khách mới', 'New client')} · {L('từ', 'since')} {fmtD(c.createdAt)}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={btn} onClick={() => { setBooked(null); setRebook(lastDone?.rebook ?? []); }}>📅 {L('Đặt lịch', 'Book')}</button>
          <button type="button" style={btn} onClick={openGift}>🎁 {L('Thẻ quà', 'Gift card')}</button>
          <a href={posHref} style={primary}>💳 {L('Tính tiền', 'Check out')}</a>
        </div>
      </div>

      {booked && <div role="status" style={{ padding: 12, borderRadius: 12, background: 'rgba(34,197,94,.12)', color: 'var(--ink-good)', fontWeight: 600, fontSize: 14, marginBottom: 12 }}>✓ {booked}</div>}
      {error && <div style={{ ...ui.banner, marginBottom: 12 }}>{error}</div>}
      <MaybeSameClient token={token} id={id} vi={vi} onMerged={() => { void load(); setWalletKey((k) => k + 1); }} />

      {/* Four numbers. Points and gift cards are the client's whole wallet. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12, marginBottom: 16 }}>
        <Kpi label={L('Đã đến', 'Visits')} value={`${visitCount} ${L('lần', visitCount === 1 ? 'visit' : 'visits')}`}
          sub={upcoming.length ? L(`${upcoming.length} lịch hẹn sắp tới`, `${upcoming.length} upcoming`) : c.stats.lastVisit ? `${L('lần cuối', 'last')} ${fmtD(c.stats.lastVisit)}` : '—'} />
        <Kpi label={L('Đã chi', 'Spent')} value={formatPrice(spent, currency)}
          sub={visitCount > 0 ? `${L('trung bình', 'avg')} ${formatPrice(Math.round(spent / Math.max(1, visitCount)), currency)}` : '—'} />
        <Kpi label={L('Điểm', 'Points')} value={String(points)}
          sub={wallet?.points.toNext ? L(`còn ${wallet.points.toNext} điểm tới quà`, `${wallet.points.toNext} to next reward`) : (c.stats.noShows ? L(`${c.stats.noShows} lần vắng`, `${c.stats.noShows} no-shows`) : '')} />
        <Kpi label={L('Thẻ quà', 'Gift cards')} value={formatPrice(cardTotal, wallet?.giftCards[0]?.currency ?? currency)}
          sub={wallet?.giftCards.length ? L(`${wallet.giftCards.length} thẻ`, `${wallet.giftCards.length} card(s)`) : L('chưa có thẻ', 'none yet')} />
      </div>

      <div role="tablist" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--c334155)', marginBottom: 16, overflowX: 'auto' }}>
        {([['tq', L('Tổng quan', 'Overview')], ['ls', L('Lịch sử', 'History')], ['vi', L('Ví & quà', 'Wallet & gifts')], ['hs', L('Hồ sơ', 'Profile')]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
            style={{ padding: '10px 14px', background: 'none', border: 'none', borderBottom: `2px solid ${tab === k ? '#6366f1' : 'transparent'}`, color: tab === k ? 'var(--cf1f5f9)' : 'var(--c94a3b8)', fontFamily: 'inherit', fontSize: 14, fontWeight: tab === k ? 700 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'tq' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 16, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={card}>
              <H>{L('Lịch hẹn sắp tới', 'Coming up')}</H>
              {upcoming.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>{L('Chưa có lịch hẹn.', 'Nothing booked.')}</div> : upcoming.slice(0, 3).map((v) => <VisitRow key={v.key} v={v} />)}
            </div>
            <div style={card}>
              <H link={<button type="button" style={linkBtn} onClick={() => setTab('ls')}>{L('Xem tất cả', 'See all')}</button>}>{L('Lần gần đây', 'Recent visits')}</H>
              {done.length === 0 ? <div style={{ ...muted, fontSize: 14 }}>{L('Chưa có lần làm nào.', 'No visits yet.')}{c.past?.visits ? L(` Hệ thống cũ: ${c.past.visits} lần.`, ` Old system: ${c.past.visits} visits.`) : ''}</div>
                : done.slice(0, 3).map((v) => <VisitRow key={v.key} v={v} withRebook />)}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 16 }}>
            <div style={card}>
              <H link={<button type="button" style={linkBtn} onClick={() => setTab('hs')}>{L('Sửa', 'Edit')}</button>}>{L('Ghi chú nhanh', 'Quick notes')}</H>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {/* Her habits from finished visits — the same profile the chat bot reads. */}
                {c.profile && c.profile.visits >= 2 && (
                  <>
                    {c.profile.preferredStaff && <Chip k={L('Thợ quen', 'Usual tech')} v={c.profile.preferredStaff.name} />}
                    {c.profile.favourites[0] && <Chip k={L('Hay làm', 'Usually books')} v={c.profile.favourites.slice(0, 2).map((f) => f.name).join(', ')} />}
                    {(c.profile.usualWeekday != null || c.profile.usualPart) && <Chip k={L('Hay đến', 'Usually comes')} v={[c.profile.usualWeekday != null ? (vi ? ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])[c.profile.usualWeekday] : '', c.profile.usualPart ? (vi ? { morning: 'sáng', afternoon: 'chiều', evening: 'tối' } : { morning: 'morning', afternoon: 'afternoon', evening: 'evening' })[c.profile.usualPart] : ''].filter(Boolean).join(' ')} />}
                  </>
                )}
                {Object.entries(c.industryFields ?? {}).filter(([k, v]) => !/allerg|health|medical|contra/i.test(k) && String(v).trim()).slice(0, 3).map(([k, v]) => <Chip key={k} k={fieldLabel(k, vi)} v={String(v)} />)}
                <Chip k={L('Sinh nhật', 'Birthday')} v={c.birthDate ? fmtD(c.birthDate) : '—'} />
                {c.neighborAt && <Chip k={L('Hạng', 'Tier')} v={`${L('Khách hàng xóm', 'Neighbor')}${c.neighborZip ? ` · ${c.neighborZip}` : ''}`} />}
              </div>
              <button type="button" style={{ ...linkBtn, marginTop: 8, minHeight: 32 }} onClick={async () => { try { await apiFetch(`/customers/${id}`, { method: 'PATCH', token, body: { neighbor: !c.neighborAt } }); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); } }}>{c.neighborAt ? L('Bỏ khỏi khách hàng xóm', 'Remove from neighbors') : L('Thêm vào khách hàng xóm', 'Mark as a neighbor')}</button>
              {warn.length > 0
                ? warn.map(([k, v]) => <div key={k} style={{ marginTop: 10, padding: '8px 10px', borderRadius: 10, background: 'rgba(234,179,8,.12)', border: '1px solid rgba(234,179,8,.35)', fontSize: 13, color: 'var(--ink-warn)' }}>⚠ {fieldLabel(k, vi)}: {String(v)}</div>)
                : <div style={{ marginTop: 10, fontSize: 13, ...muted }}>⚠ {L('Dị ứng: chưa ghi', 'Allergies: not noted')}</div>}
              {c.notes && <div style={{ marginTop: 10, fontSize: 14, whiteSpace: 'pre-wrap' }}>{c.notes}</div>}
            </div>
            <div style={card}>
              <H link={<button type="button" style={linkBtn} onClick={() => setTab('vi')}>{L('Mở ví', 'Open wallet')}</button>}>{L('Ví của khách', "Client's wallet")}</H>
              <div style={{ ...row, borderTop: 0 }}><span style={muted}>{L('Điểm', 'Points')}</span><b>{points}</b></div>
              <div style={row}><span style={muted}>{L('Thẻ quà', 'Gift cards')}</span><b>{formatPrice(cardTotal, currency)}</b></div>
              <div style={row}><span style={muted}>{L('Ưu đãi đang giữ', 'Offers held')}</span><b>{wallet?.offers.length ?? 0}</b></div>
              <div style={row}><span style={muted}>{L('Icon tiệm trên điện thoại', 'Salon icon on phone')}</span><span style={{ fontSize: 13, ...(wallet?.app.has ? { color: 'var(--ink-good)' } : muted) }}>{wallet?.app.has ? L('Đã lưu', 'Yes') : L('Chưa lưu', 'Not yet')}</span></div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ls' && (
        <div style={card}>
          <H>{L('Lịch hẹn & lần làm', 'Bookings & visits')} <span style={{ ...muted, fontWeight: 500 }}>· {visits.length}</span></H>
          {visits.length === 0 && <div style={{ ...muted, fontSize: 14 }}>{t('cu.noBookingsYet')}</div>}
          {pgVisits.paged.map((v) => <VisitRow key={v.key} v={v} withRebook />)}
          <Pager paged={pgVisits} />
          {c.appointments.some((a) => a.payments?.some((p) => p.status === 'PENDING')) && (
            <div style={{ marginTop: 14 }}>
              <b style={{ fontSize: 14 }}>{L('Chưa ghi nhận thanh toán', 'Payments not recorded')}</b>
              {c.appointments.flatMap((a) => a.payments.filter((p) => p.status === 'PENDING').map((p) => (
                <div key={p.id} style={row}>
                  <span>{fmtD(a.startTime)} · {a.service?.name ?? '—'} · {formatPrice(p.amountCents, p.currency)}</span>
                  <button type="button" onClick={() => markPaid(p.id)} style={{ ...btn, minHeight: 30, padding: '0 10px', fontSize: 12 }}>{t('cu.markPaid')}</button>
                </div>
              )))}
            </div>
          )}
        </div>
      )}

      {tab === 'vi' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <CustomerWalletCard key={walletKey} token={token} customerId={c.id} name={name} currency={currency} isOwner={isOwner} vi={vi}
            startMode={walletMode} onLoaded={setWallet} onChanged={load} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 16, alignItems: 'start' }}>
            <div style={card}>
              <H>{t('cu.loyaltyHistory')}</H>
              {(c.loyaltyTransactions ?? []).length === 0 && <div style={{ ...muted, fontSize: 14 }}>{L('Chưa có.', 'None yet.')}</div>}
              {pgLoyalty.paged.map((tx) => (
                <div key={tx.id} style={row}>
                  <span style={muted}>{fmtD(tx.createdAt)} · {tx.reason}</span>
                  <b style={{ color: tx.points >= 0 ? 'var(--ink-good)' : 'var(--ink-warn)', whiteSpace: 'nowrap' }}>{tx.points >= 0 ? '+' : ''}{tx.points}</b>
                </div>
              ))}
              <Pager paged={pgLoyalty} />
            </div>
            {refLink && (
              <div style={card}>
                <H>🎁 {t('rf.linkTitle')}</H>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <code style={{ flex: 1, minWidth: 0, padding: '9px 10px', background: 'var(--c0f172a)', borderRadius: 8, wordBreak: 'break-all', fontSize: 12 }}>{refLink}</code>
                  <button type="button" onClick={() => { navigator.clipboard?.writeText(refLink).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2000); }} style={btn}>{copied ? t('rf.copied') : t('rf.copy')}</button>
                </div>
                <p style={{ ...muted, fontSize: 12, margin: '8px 0 0' }}>{t('rf.linkHint')}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'hs' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <IndustryRecordCard token={token} customerId={c.id} values={c.industryFields} vi={vi} onSaved={load} />
          <div style={{ ...card, display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
            <label>
              <span style={ui.label}>🎂 {t('cu.birthday')}</span>
              <input lang="en-US" type="date" value={bday} onChange={(e) => setBday(e.target.value)} style={{ ...ui.input, width: 190 }} />
            </label>
            <button type="button" onClick={saveBirthday} style={ui.primaryBtn}>{t('cu.bdSave')}</button>
            {bdaySaved && <span style={{ color: 'var(--ink-good)', fontSize: 13, paddingBottom: 8 }}>{t('cu.bdSaved')}</span>}
            <span style={{ color: 'var(--c64748b)', fontSize: 12, paddingBottom: 8 }}>{t('cu.birthdayHint')}</span>
          </div>
          <ClientFormsPanel customerId={c.id} />
          <PastHistoryCard token={token} customerId={c.id} past={c.past} smsConsent={c.smsConsent} currency={currency} vi={vi} isOwner={isOwner} onSaved={load} hidePoints />
        </div>
      )}

      {rebook && token && (
        <RebookSheet token={token} lang={lang} customerId={c.id} customerLabel={[name, c.phone].filter(Boolean).join(' · ')}
          lines={rebook} services={services} staff={staff}
          subtitle={rebook.length ? L('Dịch vụ và thợ lấy từ lần trước — đổi được, chỉ còn chọn ngày và giờ.', 'Services and technician from last time — change them if needed, then pick a day and time.') : undefined}
          onClose={() => setRebook(null)}
          onBooked={(r) => {
            setRebook(null);
            setBooked(`${L('Đã đặt', 'Booked')} ${r.serviceNames.join(', ')} · ${fmtWhen(r.startTime)}${r.staffName ? ` · ${r.staffName}` : ''}`);
            void load();
          }} />
      )}
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 14, padding: '12px 16px', minWidth: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
      {sub ? <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

function Chip({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '7px 10px', minWidth: 0, maxWidth: '100%' }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{k}</div>
      <div style={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{v}</div>
    </div>
  );
}

/** A readable name for a trade-record key (nail shape, allergies…). */
function fieldLabel(key: string, vi: boolean): string {
  const m: Record<string, [string, string]> = {
    allergies: ['Dị ứng', 'Allergies'], nailShape: ['Dáng móng', 'Nail shape'], shape: ['Dáng móng', 'Shape'],
    colours: ['Màu hay chọn', 'Colours'], colors: ['Màu hay chọn', 'Colours'], favouriteColours: ['Màu hay chọn', 'Colours'],
    health: ['Sức khoẻ', 'Health'], medical: ['Sức khoẻ', 'Medical'], lashMap: ['Kiểu mi', 'Lash map'], glue: ['Keo', 'Adhesive'], pressure: ['Lực massage', 'Pressure'], skinType: ['Loại da', 'Skin type'], hairType: ['Chất tóc', 'Hair type'], focus: ['Vùng tập trung', 'Focus'], colorFormula: ['Công thức màu', 'Colour formula'],
  };
  const hit = m[key];
  if (hit) return vi ? hit[0] : hit[1];
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase());
}

/** Dates on the salon's own clock — never the viewer's. */
function fmtDate(iso: string, tz: string): string {
  const d = new Date(iso);
  try { return d.toLocaleDateString(uiLocale(), tz ? { timeZone: tz } : undefined); }
  catch { return d.toLocaleDateString(uiLocale()); }
}
