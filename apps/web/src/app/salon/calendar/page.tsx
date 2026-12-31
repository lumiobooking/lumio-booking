'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UnassignedBanner, UnassignedHelp } from '../../../components/UnassignedHelp';
import { SourceChip, SourceDot } from '../../../components/SourceChip';
import { srcKey, srcMetaOf, sourceCounts } from '../../../lib/booking-sources';
import { SalonShell } from '../../../components/SalonShell';
import { FloorView } from '../../../components/FloorView';
import { useAuth } from '../../../lib/auth';
import { apiFetch } from '../../../lib/api';
import { ui, formatPrice } from '../../../lib/ui';
import { fmtPhone } from '../../../lib/cal-card';
import { useLang, tr, DAY_LABEL } from '../../../lib/i18n';
import { missedMinutes } from '../../../lib/missed';
import { useLiveRefresh } from '../../../lib/useLiveRefresh';
import { useLiveTopics } from '../../../lib/useLiveEvents';
import { useIsMobile } from '../../../lib/responsive';
import { StaffDayView } from './StaffDayView';
import { CallbackStrip } from './CallbackStrip';
import { wallToInstantISO, instantToWall } from '../../../lib/datetime';
import { todayInZone } from '../../../lib/salon-clock';
import { TableDayView } from './TableDayView';
import { uiLocale } from '../../../lib/datetime';
import { DateTimeField } from '../../../components/DateTimeField';
import { ind } from '../../../lib/ui-industry';
import { clockText, withHoursOverride } from '../../../lib/desk-hours';
import { ListView, type ShiftStaffFull } from './ListView';
import { C, Seg, IconBtn, Icon, btn, onIndigo, TodayBtn, NavArrow, Popover, Sheet, DayStrip, MonthPicker, FilterBody, FilterFooter, ActiveChips, type DayInfo } from './CalParts';
import { applyFilters, facetCounts, activeFilterCount, NO_FILTERS, stripDays, suggestStart, isClosedDay, capacityMinutes, loadOf, bookedMinutes, addDays, type CalFilters, type HoursDay } from '../../../lib/cal-day';
import { minutesInZone } from '../../../lib/salon-card';
import { NewBookingModal, type NewBookingPrefill } from '../../../components/NewBookingModal';
import { BlockTimeSheet } from './BlockTimeSheet';
import { loadDesignMarks } from '../../../lib/design-marks';
import { DesignRow } from '../../../components/DesignRow';
import { blockLabel, onDay, type CalBlock } from '../../../lib/cal-blocks';
import type { OpenHours } from '../../../lib/cal-range';
import { ClientFormsPanel } from '../../../components/forms/ClientFormsPanel';
import { VisitContactEditor } from '../../../components/VisitContactEditor';
import { madeText, NoContactLine, NoContactStrip, useMade } from '../../../components/BookingContact';
import { NeighborLine } from '../../../components/NeighborLine';
import { CustomerNoteBox, SwitchCustomer } from '../../../components/BookingCustomerTools';
import { notify } from '../../../lib/feedback';
import { pickerStaff } from '../../../lib/bookable-staff';
import { partyIndex, staffPickDesk, staffPickView } from '../../../lib/booking-party';

interface Addon { id: string; name: string; priceCents: number; durationMinutes?: number; kind?: string; staffMemberId?: string }
/** Pill/label text: primary service plus a +N badge for the extra lines. */
function svcLabel(b: Booking): string {
  const n = (b.addons ?? []).filter((a) => a.kind === 'service').length;
  return b.service?.name ? `${b.service.name}${n > 0 ? ` +${n}` : ''}` : '';
}

interface Booking {
  id: string;
  status: string;
  /** Set by "Adjust visit" when a visit that already started now overlaps the technician's next booking. */
  stretchWarning?: string | null;
  startTime: string;
  endTime: string;
  priceCents: number;
  currency: string;
  notes: string | null;
  /** Where it happens when not at the business (a property to view, a client's home). */
  location?: string | null;
  preferredStaff?: { id: string; firstName: string; lastName: string | null } | null;
  preferredStaffId?: string | null;
  staffPick?: string | null;
  createdAt?: string;
  source?: string | null;
  utmSource?: string | null;
  attrReferrer?: string | null;
  /**
   * The URL the customer landed on. Carried because it is the ONLY evidence
   * left when a Google Maps arrival has no utm (the salon has not pasted the
   * /gbp link yet) and no referrer (the Maps app opens links in an in-app
   * browser, which has none). See fromLanding in lib/booking-sources.
   */
  attrLandingUrl?: string | null;
  cancelledBy?: string | null;
  cancelledByName?: string | null;
  device?: string | null;
  partySize?: number;
  // Shared by everyone booked together, so four rows at 2 PM can be drawn as
  // one table instead of four strangers who happen to collide.
  groupId?: string | null;
  addons?: Addon[];
  payments?: { status: string; amountCents: number; type?: string; createdAt?: string }[];
  customer: { id: string; firstName: string; lastName: string | null; email: string | null; phone: string | null } | null;
  service: { id: string; name: string; durationMinutes: number } | null;
  assignedStaff: { id: string; firstName: string; lastName: string | null } | null;
  tableId?: string | null;
  table?: { id: string; name: string; seats: number } | null;
}

/**
 * "👥 2/3": this booking is the second of three made together, so the desk
 * can see at a glance which rows of the day belong to one party and whether
 * the whole party is on the page. A lone booking shows nothing.
 */
function partyLabel(b: { id: string; groupId?: string | null }, all: { id: string; groupId?: string | null; startTime: string; createdAt?: string }[]): string {
  if (!b.groupId) return '';
  const mates = all.filter((x) => x.groupId === b.groupId).sort((x, y) => +new Date(x.startTime) - +new Date(y.startTime) || x.id.localeCompare(y.id));
  const i = mates.findIndex((x) => x.id === b.id);
  return mates.length > 1 && i >= 0 ? ` 👥 ${i + 1}/${mates.length}` : ' 👥';
}

// Six operational buckets the front desk actually tracks. The 8 raw enum values
// fold into these so the calendar reads at a glance (key → bilingual label via
// `cal.st<Key>`; color → dot/stripe).
const STATUS_BUCKETS: { key: string; color: string }[] = [
  { key: 'Pending', color: 'var(--ink-warn)' },
  { key: 'Confirmed', color: '#3b82f6' },
  { key: 'Arrived', color: '#10b981' },
  { key: 'Completed', color: '#8b5cf6' },
  { key: 'NoShow', color: 'var(--ink-bad)' },
  { key: 'Cancelled', color: 'var(--c64748b)' },
  // A still-open booking an hour past its start: nobody came (yet).
  { key: 'Missed', color: '#f97316' },
];
function statusBucket(status: string, startTime?: string): { key: string; color: string } {
  if (startTime && missedMinutes({ status, startTime }) !== null) return STATUS_BUCKETS[6];
  switch (status) {
    case 'PENDING': case 'ASSIGNED': case 'REJECTED': return STATUS_BUCKETS[0];
    case 'ACCEPTED': case 'CONFIRMED': return STATUS_BUCKETS[1];
    case 'ARRIVED': return STATUS_BUCKETS[2];
    case 'COMPLETED': return STATUS_BUCKETS[3];
    case 'NO_SHOW': return STATUS_BUCKETS[4];
    case 'CANCELLED': return STATUS_BUCKETS[5];
    default: return STATUS_BUCKETS[0];
  }
}

export default function CalendarPage() {
  return <SalonShell><Inner /></SalonShell>;
}

function Inner() {
  const { token, user } = useAuth();
  // Only the owner may put a booking outside opening hours on purpose.
  const isOwner = user?.role === 'SALON_ADMIN' || user?.role === 'SUPER_ADMIN';
  const { lang } = useLang();
  const isMobile = useIsMobile();
  const t = (k: string) => tr(k, lang);
  const locale = uiLocale(); // dates always render US month/day/year
  const [bookings, setBookings] = useState<Booking[]>([]);
  /** The booking pop-up, with the time / technician the clicked link carried. */
  const [newBook, setNewBook] = useState<NewBookingPrefill | null>(null);
  // Just booked from the phone sheet: the toast, and the card ringed on the calendar (canvas board 5).
  const [justBooked, setJustBooked] = useState<{ id: string | null; text: string } | null>(null);
  useEffect(() => {
    if (!justBooked) return;
    const h = window.setTimeout(() => setJustBooked(null), 7000);
    return () => window.clearTimeout(h);
  }, [justBooked]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Booking | null>(null);
  // Right-click context menu on a booking chip: { screen position, booking }.
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; b: Booking } | null>(null);
  const [search, setSearch] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  // "Today" is the SALON's calendar day, not the viewer's — from Vietnam the
  // browser is already on tomorrow while the Austin salon is still serving.
  const today = useMemo(() => todayInZone(typeof window !== 'undefined' ? window.localStorage.getItem('lumio_tz') : null), []);
  const [view, setView] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  // Month grid vs. detailed single-day timeline.
  const [mode, setMode] = useState<'month' | 'day' | 'staff' | 'floor'>('month');
  // The view is remembered per device. With no memory yet, the new layout
  // opens on the day by technician (what the front desk works from); the
  // classic layout keeps the month it always opened on.
  useEffect(() => {
    try {
      const v = window.localStorage.getItem('lumio_cal_mode');
      if (v === 'month' || v === 'day' || v === 'staff') setMode(v);
      else if (window.localStorage.getItem('lumio_ui2') === '1') setMode('staff');
    } catch { /* ignore */ }
  }, []);
  const modeSeen = useRef(false);
  const weekSwipe = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    // Not the first render: that is the default, not a choice.
    if (!modeSeen.current) { modeSeen.current = true; return; }
    if (mode === 'floor') return;
    try { window.localStorage.setItem('lumio_cal_mode', mode); } catch { /* ignore */ }
  }, [mode]);
  // Day view: a scannable card grid (best for busy days) or a time-axis timeline.
  const [dayLayout, setDayLayout] = useState<'grid' | 'timeline'>(() => {
    if (typeof window === 'undefined') return 'grid';
    return window.localStorage.getItem('lumio_day_layout') === 'timeline' ? 'timeline' : 'grid';
  });
  // Phone header state: the search box folds behind its icon; the month list
  // can start from a tapped day and folds the past away.
  const [searchOpen, setSearchOpen] = useState(false);
  const [monthFocus, setMonthFocus] = useState<Date | null>(null);
  const [showPast, setShowPast] = useState(false);
  const pickDayLayout = (v: 'grid' | 'timeline') => { setDayLayout(v); try { window.localStorage.setItem('lumio_day_layout', v); } catch { /* ignore */ } };
  const [dayDate, setDayDate] = useState<Date>(today);
  const goDay = useCallback((d: Date) => {
    const dd = new Date(d); dd.setHours(0, 0, 0, 0);
    setDayDate(dd);
    setView(new Date(dd.getFullYear(), dd.getMonth(), 1)); // keep the month fetch covering this day
    setMode((m) => (m === 'staff' ? 'staff' : 'day')); // keep staff mode when just stepping days
  }, []);
  // ?day=YYYY-MM-DD (from the Staff page's "Mở Lịch ngày này"): open that day by technician.
  useEffect(() => {
    try {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(new URLSearchParams(window.location.search).get('day') || '');
      if (!m) return;
      goDay(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      setMode('staff');
    } catch { /* ignore */ }
  }, [goDay]);
  // Native month / date pickers (jump to a specific month or day).
  const monthInputRef = useRef<HTMLInputElement>(null);
  const dayInputRef = useRef<HTMLInputElement>(null);
  // The phone's day strip swipes through the whole month; whenever the chosen
  // day changes (tap, arrows, "Today", the picker) it is scrolled into view.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = stripRef.current; if (!box) return;
    const el = box.querySelector<HTMLElement>('[data-on="1"]'); if (!el) return;
    box.scrollTo({ left: Math.max(0, el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' });
  }, [mode, monthFocus, dayDate, view, isMobile]);
  const openMonthPicker = () => { const el = monthInputRef.current; if (!el) return; const anyEl = el as unknown as { showPicker?: () => void }; try { anyEl.showPicker ? anyEl.showPicker() : el.focus(); } catch { el.focus(); } };
  const openDayPicker = () => { const el = dayInputRef.current; if (!el) return; const anyEl = el as unknown as { showPicker?: () => void }; try { anyEl.showPicker ? anyEl.showPicker() : el.focus(); } catch { el.focus(); } };
  const onMonthPick = (e: React.ChangeEvent<HTMLInputElement>) => { const [y, m] = e.target.value.split('-').map(Number); if (y && m) setView(new Date(y, m - 1, 1)); };
  const onDayPick = (e: React.ChangeEvent<HTMLInputElement>) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y && m && d) goDay(new Date(y, m - 1, d)); };
  const dayJumpMonth = (delta: number) => goDay(new Date(dayDate.getFullYear(), dayDate.getMonth() + delta, dayDate.getDate()));
  // Salon timezone so every appointment renders in the SALON's local time, never
  // the admin device's timezone (owners often manage US salons from abroad).
  // Seed from cache so times + the staff/tables label don't reflow (flicker) when
  // the /settings and /me/tenant fetches land a moment after mount.
  const [tz, setTz] = useState<string | undefined>(() => (typeof window !== 'undefined' ? (window.localStorage.getItem('lumio_tz') || undefined) : undefined));
  // Opening hours + days off (closed days in the date strip) and the techs with
  // their shifts (how full each day is; the Staff-today card; the filters).
  const [hours, setHours] = useState<{ week: HoursDay[] | null; daysOff: string[] }>({ week: null, daysOff: [] });
  const [staffList, setStaffList] = useState<ShiftStaffFull[]>([]);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ id: string; firstName: string; isActive?: boolean; takesAppointments?: boolean; workingHours?: ShiftStaffFull['workingHours'] }[]>('/staff', { token })
      .then((rows) => setStaffList((rows ?? []).map((r) => ({ id: r.id, name: r.firstName, isActive: r.isActive, takesAppointments: r.takesAppointments, workingHours: r.workingHours }))
        .sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => undefined);
  }, [token]);
  const [isRestaurant, setIsRestaurant] = useState<boolean>(() => (typeof window !== 'undefined' && window.localStorage.getItem('lumio_is_restaurant') === '1'));
  useEffect(() => {
    if (!token) return;
    apiFetch<{ company?: { timezone?: string }; booking?: { businessHours?: HoursDay[]; daysOff?: string[] } }>('/settings', { token })
      .then((s) => {
        // rt241: never drop back to the DEVICE's zone because this answer lacked one.
        const z = s.company?.timezone || undefined; if (z) { setTz(z); try { window.localStorage.setItem('lumio_tz', z); } catch { /* ignore */ } }
        setHours({ week: s.booking?.businessHours ?? null, daysOff: s.booking?.daysOff ?? [] });
      })
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ businessType?: string; timezone?: string }>('/me/tenant', { token })
      .then((r) => {
        const on = r?.businessType === 'RESTAURANT'; setIsRestaurant(on); try { window.localStorage.setItem('lumio_is_restaurant', on ? '1' : '0'); } catch { /* ignore */ }
        // rt241: the salon's own zone (every role can read this) — so a phone set
        // to another zone, or a desk account, still sees salon time.
        if (r?.timezone) { setTz((cur) => cur || r.timezone); try { if (!window.localStorage.getItem('lumio_tz')) window.localStorage.setItem('lumio_tz', r.timezone); } catch { /* ignore */ } }
      })
      .catch(() => undefined);
  }, [token]);
  const fmtT = useCallback(
    (iso: string) => new Date(iso).toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) }),
    [tz],
  );

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    // Fetch the visible month range (+/- to catch spillover days).
    const from = new Date(view.getFullYear(), view.getMonth() - 1, 1).toISOString();
    const to = new Date(view.getFullYear(), view.getMonth() + 2, 0).toISOString();
    try {
      const params = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      setBookings(await apiFetch<Booking[]>(`/bookings${params}`, { token }));
      void loadDesignMarks(token, from, to);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load calendar');
    }
  }, [token, view]);

  useEffect(() => { load(); }, [load]);

  // Block tạm thời: hours/days blocked for a technician or the whole salon
  // (approved time off included) — painted on the day, refused by the server.
  const [blocks, setBlocks] = useState<CalBlock[]>([]);
  // Extra hours opened by dragging over a technician's off time (lib/cal-range).
  const [openHours, setOpenHours] = useState<OpenHours[]>([]);
  const [blockSheet, setBlockSheet] = useState<{ staffId: string | null; from?: string } | null>(null);
  const loadBlocks = useCallback(async () => {
    if (!token) return;
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const from = key(new Date(view.getFullYear(), view.getMonth() - 1, 1));
    const to = key(new Date(view.getFullYear(), view.getMonth() + 1, 0));
    try {
      const r = await apiFetch<{ blocks: CalBlock[]; open?: OpenHours[] }>(`/calendar-blocks?from=${from}&to=${to}`, { token });
      setBlocks(r?.blocks ?? []);
      setOpenHours(r?.open ?? []);
    } catch { /* no calendar right, or an older server: nothing painted */ }
  }, [token, view]);
  useEffect(() => { void loadBlocks(); }, [loadBlocks]);

  // Walk-ins live outside the appointment list; surface a live count so the
  // calendar's "today" line reflects them too (managed in the Floor view).
  useEffect(() => {
    if (!token) return;
    let alive = true;
    const tick = () => apiFetch<{ serving?: unknown[]; waiting?: unknown[] }>('/walkins/board', { token })
      .then((b) => { if (alive) setWalkinNow((b.serving?.length ?? 0) + (b.waiting?.length ?? 0)); })
      .catch(() => {});
    tick();
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') tick(); }, 30000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [token]);
  useLiveRefresh(load, 15000); // new bookings appear within ~15s, no reload needed
  useLiveRefresh(loadBlocks, 60000);
  // …and at once when another device books, checks in or takes a payment.
  useLiveTopics(['bookings', 'walkins', 'payments'], token, load);

  const toggleFull = useCallback(() => {
    setFullscreen((f) => {
      const next = !f;
      try {
        if (next) { document.documentElement.requestFullscreen?.().catch(() => undefined); }
        else if (document.fullscreenElement) { document.exitFullscreen?.().catch(() => undefined); }
      } catch { /* ignore */ }
      return next;
    });
  }, []);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setFullscreen(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const days = useMemo(() => buildMonth(view), [view]);
  /** The Filters panel (source · technician · status · quick presets). It
   *  applies to every view; the counts in it are for what is on screen. */
  const [filters, setFilters] = useState<CalFilters>(NO_FILTERS);
  // "Not arrived", the Now line and the attention list follow the clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const iv = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(iv); }, []);
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookings;
    const qd = q.replace(/\D/g, '');
    return bookings.filter((b) => {
      const c = b.customer;
      const nm = c ? (c.firstName + ' ' + (c.lastName ?? '')).toLowerCase() : '';
      const ph = (c?.phone ?? '').replace(/\D/g, '');
      const em = (c?.email ?? '').toLowerCase();
      return nm.includes(q) || em.includes(q) || (!!qd && ph.includes(qd));
    });
  }, [bookings, search]);
  const filtered = useMemo(() => applyFilters(searched, filters, now), [searched, filters, now]);
  // The legend counts what is ON SCREEN — the month being shown, or the one
  // day in the day / staff views — not the three-month window fetched to
  // catch spill-over days. It ignores the source filter itself, so every
  // chip keeps its number while one of them is selected.
  const scopeRows = useMemo(() => {
    const keys = mode === 'month'
      ? new Set(days.filter((d): d is Date => !!d).map(cellKey))
      : new Set([cellKey(dayDate)]);
    return searched.filter((b) => keys.has(dayKeyTz(new Date(b.startTime), tz)));
  }, [searched, mode, days, dayDate, tz]);
  const showsCancelled = filters.statuses.includes('cancelled');
  const counts = useMemo(() => facetCounts(scopeRows, filters, now, { hideCancelled: !showsCancelled }), [scopeRows, filters, now, showsCancelled]);
  const groupByDay = (rows: Booking[]) => {
    const map = new Map<string, Booking[]>();
    for (const b of rows) { const k = dayKeyTz(new Date(b.startTime), tz); const a = map.get(k) ?? []; a.push(b); map.set(k, a); }
    return map;
  };
  /** Search applied, filters not: the day's numbers in the List and its rail. */
  const searchedByDay = useMemo(() => groupByDay(searched), [searched, tz]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Everything, for the strip: how many bookings and how full each day is. */
  const allByDay = useMemo(() => groupByDay(bookings), [bookings, tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayInfo = useCallback((d: Date): DayInfo => {
    const list = allByDay.get(cellKey(d)) ?? [];
    const closed = isClosedDay({ date: d, week: hours.week, daysOff: hours.daysOff });
    const cap = capacityMinutes({ date: d, staff: staffList, week: hours.week, daysOff: hours.daysOff });
    return { count: list.filter((b) => b.status !== 'CANCELLED').length, load: loadOf(bookedMinutes(list), cap), closed: closed && list.length === 0 };
  }, [allByDay, hours, staffList]);
  const monthSearched = useMemo(() => {
    const keys = new Set(days.filter((d): d is Date => !!d).map(cellKey));
    return searched.filter((b) => keys.has(dayKeyTz(new Date(b.startTime), tz)));
  }, [searched, days, tz]);
  // Screen widths: the 14-day strip, and the right-hand rail of the List.
  const [wideStrip, setWideStrip] = useState(false);
  const [railScreen, setRailScreen] = useState(false);
  useEffect(() => {
    const a = window.matchMedia('(min-width: 1100px)');
    const b = window.matchMedia('(min-width: 1360px)');
    const on = () => { setWideStrip(a.matches); setRailScreen(b.matches); };
    on();
    a.addEventListener?.('change', on); b.addEventListener?.('change', on);
    return () => { a.removeEventListener?.('change', on); b.removeEventListener?.('change', on); };
  }, []);
  const [dateOpen, setDateOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [pickMonth, setPickMonth] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of filtered) {
      const key = dayKeyTz(new Date(b.startTime), tz);
      const arr = map.get(key) ?? [];
      arr.push(b);
      map.set(key, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime));
    return map;
  }, [filtered, tz]);

  // Mobile agenda: nearest day to today on top (upcoming ascending, then past
  // descending), paginated so a busy month never becomes an endless scroll.
  const [monthPage, setMonthPage] = useState(0);
  useEffect(() => { setMonthPage(0); }, [view, search, mode]);
  const orderedMonthDays = useMemo(() => {
    const withItems = days.filter((d): d is Date => !!d && (byDay.get(cellKey(d))?.length ?? 0) > 0);
    const anchor = monthFocus ?? today;
    const upcoming = withItems.filter((d) => d.getTime() >= anchor.getTime()).sort((a, b) => a.getTime() - b.getTime());
    const past = withItems.filter((d) => d.getTime() < anchor.getTime()).sort((a, b) => b.getTime() - a.getTime());
    return [...upcoming, ...past];
  }, [days, byDay, today, monthFocus]);
  const monthUpcomingCount = useMemo(() => orderedMonthDays.filter((d) => d.getTime() >= (monthFocus ?? today).getTime()).length, [orderedMonthDays, monthFocus, today]);
  const MONTH_PAGE_SIZE = 6;
  const monthPageCount = Math.max(1, Math.ceil(orderedMonthDays.length / MONTH_PAGE_SIZE));
  const monthSafePage = Math.min(monthPage, monthPageCount - 1);
  const monthPageDays = orderedMonthDays.slice(monthSafePage * MONTH_PAGE_SIZE, monthSafePage * MONTH_PAGE_SIZE + MONTH_PAGE_SIZE);

  const [walkinNow, setWalkinNow] = useState(0);
  const todayStats = useMemo(() => {
    const list = byDay.get(cellKey(today)) ?? [];
    const count = (k: string) => list.filter((b) => statusBucket(b.status).key === k).length;
    return { total: list.length, pending: count('Pending'), arrived: count('Arrived') };
  }, [byDay, today]);

  const monthLabel = view.toLocaleString(locale, { month: 'long', year: 'numeric' });
  const name = (c: { firstName: string; lastName?: string | null } | null) => (c ? c.firstName : '');

  async function action(id: string, path: string, body?: unknown) {
    // Cancelling asks once, and says what the cancellation triggers: the
    // customer and the technician are told, and money already taken is not
    // sent back by itself — that is a deliberate step at Thanh toán.
    if (path === 'cancel') {
      const b = bookings.find((x) => x.id === id);
      const paid = (b?.payments ?? []).filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.amountCents, 0);
      const vi = lang === 'vi';
      const lines = [
        vi ? `Huỷ lịch của ${b ? name(b.customer) : 'khách'}?` : `Cancel ${b ? name(b.customer) : 'this customer'}'s booking?`,
        vi ? 'Khách và thợ sẽ được báo theo mẫu thông báo của tiệm.' : 'The customer and the technician are notified with the salon\'s templates.',
      ];
      if (!window.confirm(lines.join('\n'))) return;
      // Money already taken: the owner decides for THIS booking. OK sends it
      // back to the customer's card through the provider that took it; Cancel
      // keeps it (a late cancellation, a no-show deposit).
      if (paid > 0) {
        const refund = window.confirm(vi
          ? `Khách đã trả ${formatPrice(paid, b?.currency)}.\n\nOK = HOÀN tiền về thẻ của khách\nHuỷ = TIỆM GIỮ tiền cọc`
          : `${formatPrice(paid, b?.currency)} was paid.\n\nOK = REFUND it to the customer's card\nCancel = the salon KEEPS the deposit`);
        body = { money: refund ? 'refund' : 'keep' };
      }
    }
    try {
      // A move outside opening hours: the owner is asked once and may go ahead.
      const timed = path === 'reschedule' || path === 'move';
      const updated = await withHoursOverride(
        (o) => apiFetch<Booking>(`/bookings/${id}/${path}`, { method: path === 'notes' ? 'PATCH' : 'POST', token, body: o && timed ? { ...(body as object), outsideHours: true } : body }),
        { owner: isOwner && timed, vi: lang === 'vi' },
      );
      // Status changes and visit edits keep the drawer open showing the new
      // state; the one-shot actions (arrive/complete/cancel) close it as before.
      const failed = (updated as { cancelMoney?: { failed?: { provider: string; error: string }[] } } | null)?.cancelMoney?.failed ?? [];
      if (path === 'cancel' && failed.length) {
        setError(lang === 'vi'
          ? `Đã huỷ lịch nhưng hoàn tiền KHÔNG thành công (${failed.map((f) => `${f.provider}: ${f.error}`).join('; ')}). Hãy hoàn tay trong tài khoản thanh toán của tiệm.`
          : `Cancelled, but the refund FAILED (${failed.map((f) => `${f.provider}: ${f.error}`).join('; ')}). Refund it by hand in the salon's payment account.`);
      }
      // Every edit keeps the drawer open on the booking, so the desk can change the next thing too.
      const keepOpen = ['status', 'lines', 'line-staff', 'assign', 'notes', 'reschedule'].includes(path) || (path === 'move' && selected?.id === id);
      if (keepOpen && updated && typeof updated === 'object' && 'id' in updated && 'startTime' in updated) setSelected(updated);
      else setSelected(null);
      await load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Action failed';
      // The API speaks English; the one message staff hit often gets translated.
      setError(/in the past/i.test(raw) ? t('cal.pastTime') : raw);
    }
  }

  // Right-click on any booking chip → delete (with confirm). Cancel keeps
  // history; delete removes the row for cluttered test/mistake bookings.
  async function removeBooking(id: string) {
    const msg = lang === 'vi'
      ? 'Xóa vĩnh viễn booking này? Không thể hoàn tác. (Muốn giữ lịch sử thì dùng Cancel.)'
      : 'Delete this booking permanently? This cannot be undone. (Use Cancel to keep history.)';
    if (!window.confirm(msg)) return;
    try {
      await apiFetch(`/bookings/${id}`, { method: 'DELETE', token });
      setSelected(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  // ── the header of every view (approved mockup "Lịch hẹn — thiết kế lại") ──
  const vi = lang === 'vi';
  const L = (a: string, b: string) => ind(vi ? a : b);
  const nF = activeFilterCount(filters);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  // Never outside opening hours: at 4:30 in the morning this used to offer
  // 4:30 AM. See suggestStart (lib/cal-day) for the rule.
  const newHref = (() => {
    const sug = suggestStart({ date: dayDate, today, nowMin: minutesInZone(tz), week: hours.week, daysOff: hours.daysOff });
    const m = sug.minutes;
    return `/salon/bookings?new=1&at=${encodeURIComponent(`${cellKey(sug.date)}T${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`)}`;
  })();
  /**
   * "Đặt lịch" opens as a pop-up over the calendar instead of a page change.
   * Every booking link in this view (header, empty day, "+ Đặt cho <thợ>",
   * a free gap in a technician's column) still points at
   * /salon/bookings?new=1…, so ctrl/⌘-click or a middle click still opens
   * the full page in a new tab; a plain click is caught here, its time and
   * technician read from the link, and the form opens in place.
   */
  const interceptBook = (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    let u: URL;
    try { u = new URL(a.getAttribute('href') ?? '', window.location.href); } catch { return; }
    if (u.pathname !== '/salon/bookings' || u.searchParams.get('new') !== '1') return;
    e.preventDefault();
    const at = u.searchParams.get('at') ?? '';
    const txt = (k: string) => (u.searchParams.get(k) ?? '').slice(0, 80) || undefined;
    setNewBook({
      startLocal: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) ? at : undefined,
      staffId: u.searchParams.get('staff') ?? undefined,
      firstName: txt('first'), lastName: txt('last'), phone: txt('phone'),
    });
  };
  // The day's blocks, one line each — tap to manage them.
  const dayBlocks = mode === 'month' ? [] : blocks.filter((b) => onDay(b, cellKey(dayDate)));
  // rt241: when this device's clock is in another zone than the salon, say so —
  // the times shown are the SALON's, which is what the customer booked.
  const tzNote = (() => {
    if (!tz) return null;
    try {
      const now = new Date();
      const hm = (zone?: string) => now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) });
      if (hm(tz) === hm()) return null;
      const city = tz.split('/').pop()?.replace(/_/g, ' ') ?? tz;
      return (
        <div role="note" style={{ fontSize: 12, color: C.sub, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 10, padding: '6px 12px', marginBottom: 10 }}>
          🕐 {L(`Giờ trên lịch là giờ của tiệm (${city}, bây giờ ${hm(tz)}). Máy này đang để múi giờ khác (${hm()}).`, `Times are the salon's (${city}, now ${hm(tz)}). This device is set to another zone (${hm()}).`)}
        </div>
      );
    } catch { return null; }
  })();
  const blocksBar = dayBlocks.length > 0 && (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
      {dayBlocks.map((b) => (
        <button key={b.id} type="button" onClick={() => setBlockSheet({ staffId: b.staffId })} title={L('Bấm để xem / gỡ khoá', 'Tap to view / remove')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 11px', borderRadius: 999, border: '1px solid var(--line)', background: 'var(--wash-amber)', color: 'var(--ink-warn)', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
          🔒 {blockLabel(b, vi)}
        </button>
      ))}
    </div>
  );
  const blockModal = (
    <BlockTimeSheet open={!!blockSheet} onClose={() => setBlockSheet(null)} day={cellKey(mode === 'month' ? (monthFocus ?? today) : dayDate)}
      staff={staffList.filter((s) => s.isActive !== false && s.takesAppointments !== false).map((s) => ({ id: s.id, name: s.name }))}
      blocks={blocks} onChanged={() => { void loadBlocks(); }} isMobile={isMobile} vi={vi} preset={blockSheet} />
  );
  const bookModal = newBook && (
    <NewBookingModal
      initial={newBook}
      bookings={bookings}
      onClose={() => setNewBook(null)}
      onCreated={(b) => {
        setNewBook(null);
        void load();
        if (b) {
          const at = clockText(Number(b.startLocal.slice(11, 13)) * 60 + Number(b.startLocal.slice(14, 16)), lang === 'vi');
          setJustBooked({ id: b.id, text: lang === 'vi' ? `Đã đặt ${b.name} · ${at}${b.staffName ? ` với ${b.staffName}` : ''}.` : `Booked ${b.name} · ${at}${b.staffName ? ` with ${b.staffName}` : ''}.` });
        }
      }}
    />
  );
  const fresh = justBooked?.id ? bookings.find((x) => x.id === justBooked.id) ?? null : null;
  const bookedToast = justBooked && (
    <div role="status" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(var(--tabbar-h, 0px) + 12px)', zIndex: 65, minHeight: 52, boxSizing: 'border-box', padding: '8px 8px 8px 14px', borderRadius: 14, background: '#101f36', color: '#fff', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 12px 28px -10px rgba(2,6,23,.5)', maxWidth: 560, margin: '0 auto' }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-11" /></svg>
      <span style={{ flex: 1, fontSize: 14, lineHeight: 1.35 }}>{justBooked.text}</span>
      {fresh && <button type="button" onClick={() => { setSelected(fresh); setJustBooked(null); }} style={{ height: 36, padding: '0 12px', borderRadius: 9, border: '1px solid #475569', background: 'transparent', color: '#fff', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{lang === 'vi' ? 'Mở' : 'Open'}</button>}
    </div>
  );
  const rel = (d: Date) => (d.getTime() === today.getTime() ? L('Hôm nay', 'Today')
    : d.getTime() === addDays(today, 1).getTime() ? L('Ngày mai', 'Tomorrow')
    : d.getTime() === addDays(today, -1).getTime() ? L('Hôm qua', 'Yesterday')
    : (() => { const n = Math.round((d.getTime() - today.getTime()) / 86_400_000); return n > 0 ? L(`${n} ngày nữa`, `in ${n} days`) : L(`${-n} ngày trước`, `${-n} days ago`); })());
  const monthAnchor = monthFocus ?? (view.getMonth() === today.getMonth() && view.getFullYear() === today.getFullYear() ? today : new Date(view.getFullYear(), view.getMonth(), 1));
  const stripAnchor = mode === 'month' ? monthAnchor : dayDate;
  const stripSelected = mode === 'month' ? (monthFocus ?? (monthAnchor.getTime() === today.getTime() ? today : new Date(-1))) : dayDate;
  const step = (delta: number) => {
    if (mode === 'month') { setView(new Date(view.getFullYear(), view.getMonth() + delta, 1)); setMonthFocus(null); setMonthPage(0); }
    else goDay(addDays(dayDate, delta));
  };
  // Phone week strip: a week back / forward keeps the same weekday selected.
  const weekStep = (delta: number) => pickStrip(addDays(mode === 'month' ? (monthFocus ?? stripAnchor) : dayDate, delta * 7));
  const stripMonth = (mode === 'month' ? (monthFocus ?? view) : dayDate).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const onToday = stripSelected.getTime() === today.getTime();
  const goToday = () => { setMonthFocus(null); setMonthPage(0); if (mode === 'month') setView(new Date(today.getFullYear(), today.getMonth(), 1)); else goDay(today); };
  const pickStrip = (d: Date) => {
    if (mode === 'month') { setMonthFocus(d); setMonthPage(0); setShowPast(false); if (d.getMonth() !== view.getMonth()) setView(new Date(d.getFullYear(), d.getMonth(), 1)); }
    else goDay(d);
  };
  const openPicker = () => { setPickMonth(new Date((mode === 'month' ? view : dayDate).getFullYear(), (mode === 'month' ? view : dayDate).getMonth(), 1)); setDateOpen((o) => !o); };
  const pickFromPicker = (d: Date) => {
    setDateOpen(false);
    if (mode === 'month') { setView(new Date(d.getFullYear(), d.getMonth(), 1)); setMonthFocus(d); setMonthPage(0); setShowPast(false); }
    else goDay(d);
  };
  const resultCount = (mode === 'month' ? days.flatMap((d) => (d ? byDay.get(cellKey(d)) ?? [] : [])) : byDay.get(cellKey(dayDate)) ?? []).filter((b) => showsCancelled || b.status !== 'CANCELLED').length;
  const viewItems = ([
    { key: 'staff', label: isRestaurant ? t('cal.viewTables') : (isMobile ? L('Thợ', 'Staff') : t('cal.viewStaff')) },
    { key: 'day', label: L('Danh sách', 'List') },
    { key: 'month', label: t('cal.viewMonth') },
    ...(isRestaurant ? [] : [{ key: 'floor', label: isMobile ? L('Sơ đồ', 'Floor') : L('Sơ đồ ghế', 'Floor') }]),
  ] as { key: 'staff' | 'day' | 'month' | 'floor'; label: string }[]);
  const dateTitle = mode === 'month' ? monthLabel : dayDate.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
  const monthCount = days.flatMap((d) => (d ? byDay.get(cellKey(d)) ?? [] : [])).filter((b) => b.status !== 'CANCELLED').length;
  async function autoAssignOpen() {
    try { await apiFetch('/bookings/auto-assign-open', { method: 'POST', token }); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    await load();
  }
  const staffOpts = staffList.filter((s) => s.isActive !== false && s.takesAppointments !== false);
  const filterTitle = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
      <span style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>{L('Bộ lọc', 'Filters')}</span>
      <span style={{ fontSize: 12, color: C.muted }}>{mode === 'month' ? monthLabel : dateTitle} · {L('số đếm cập nhật khi bạn chọn', 'counts update as you pick')}</span>
      <button type="button" onClick={() => setFilterOpen(false)} aria-label="Close" style={{ marginLeft: 'auto', border: 0, background: 'transparent', color: C.muted, cursor: 'pointer', padding: 4 }}><Icon name="x" size={18} /></button>
    </div>
  );
  const picker = (
    <MonthPicker month={pickMonth} selected={mode === 'month' ? (monthFocus ?? today) : dayDate} today={today} info={dayInfo} vi={vi}
      onPick={pickFromPicker} onMonth={(dl) => setPickMonth(new Date(pickMonth.getFullYear(), pickMonth.getMonth() + dl, 1))} />
  );
  const searchBox = (w: number | string, h: number) => (
    <div style={{ position: 'relative', width: w, flexShrink: 1, minWidth: 0 }}>
      <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: C.muted, pointerEvents: 'none' }}><Icon name="search" size={16} /></span>
      <input value={search} onChange={(e) => setSearch(e.target.value)} autoFocus={isMobile}
        placeholder={L('Tìm tên hoặc số điện thoại', 'Search name or phone')} aria-label={L('Tìm khách', 'Search customers')}
        style={{ width: '100%', boxSizing: 'border-box', height: h, padding: '0 34px 0 36px', borderRadius: 10, border: `1px solid ${C.border}`, background: C.panel, color: C.ink2, fontSize: isMobile ? 16 : 14, fontFamily: 'inherit' }} />
      {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 28, height: 28, border: 0, background: 'transparent', color: C.muted, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={15} /></button>}
    </div>
  );

  const header = isMobile ? (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <h1 style={{ fontSize: 22, margin: 0, flex: 1, minWidth: 0, letterSpacing: -0.3, color: C.ink }}>{t('cal.title')}</h1>
        {mode !== 'floor' && <IconBtn name="search" size={40} label={L('Tìm khách', 'Search')} active={searchOpen} onClick={() => { setSearchOpen((o) => !o); if (searchOpen) setSearch(''); }} />}
        {mode !== 'floor' && <IconBtn name="filter" size={40} label={L('Bộ lọc', 'Filters')} badge={nF} active={nF > 0} onClick={() => setFilterOpen(true)} />}
        {mode !== 'floor' && <IconBtn name="lock" size={40} label={L('Khoá giờ', 'Block time')} onClick={() => setBlockSheet({ staffId: null })} />}
        <a href={newHref} aria-label={L('Đặt lịch', 'New booking')} title={L('Đặt lịch', 'New booking')} style={{ width: 40, height: 40, borderRadius: 10, ...onIndigo, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="plus" size={20} sw={2.4} /></a>
      </div>
      <Seg full h={40} items={viewItems} value={mode} onChange={(v) => setMode(v)} />
      {searchOpen && mode !== 'floor' && <div style={{ marginTop: 10 }}>{searchBox('100%', 44)}</div>}
      {mode !== 'floor' && (
        <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: '4px 6px 6px', margin: '10px 0' }}>
          {/* Phone: the month on the left, "Today" on the right, and a week
              strip you can swipe (or step with the arrows at its sides). */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 4px 0 0' }}>
            <button type="button" onClick={() => { setPickMonth(new Date((mode === 'month' ? view : dayDate).getFullYear(), (mode === 'month' ? view : dayDate).getMonth(), 1)); setDateOpen(true); }}
              style={{ flex: 1, minWidth: 0, height: 48, padding: '0 6px', border: 0, background: 'transparent', color: C.ink, fontFamily: 'inherit', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 1, textAlign: 'left' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', fontSize: 16, fontWeight: 800, textTransform: 'capitalize' }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{mode === 'month' ? stripMonth : dayDate.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric' })}</span><Icon name="down" size={15} color="var(--c94a3b8)" />
              </span>
              {mode !== 'month' && rel(dayDate) && <span style={{ fontSize: 12, fontWeight: 700, color: onToday ? C.indigoText : C.sub }}>{rel(dayDate)}</span>}
            </button>
            <TodayBtn round onToday={onToday} label={t('cal.today')} backLabel={L('Về hôm nay', 'Back to today')} onClick={goToday} />
          </div>
          <div style={{ position: 'relative', padding: '0 40px', marginTop: 4 }}
            onTouchStart={(e) => { const p = e.touches[0]; weekSwipe.current = { x: p.clientX, y: p.clientY }; }}
            onTouchEnd={(e) => {
              const st = weekSwipe.current; weekSwipe.current = null; if (!st) return;
              const p = e.changedTouches[0]; const dx = p.clientX - st.x, dy = p.clientY - st.y;
              if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) weekStep(dx < 0 ? 1 : -1);
            }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'stretch' }}><NavArrow dir="left" w={36} h="100%" label={L('Tuần trước', 'Previous week')} onClick={() => weekStep(-1)} /></div>
            <DayStrip compact solid days={stripDays(stripAnchor, 7)} selected={stripSelected} today={today} info={dayInfo} vi={vi} onPick={pickStrip} />
            <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'stretch' }}><NavArrow dir="right" w={36} h="100%" label={L('Tuần sau', 'Next week')} onClick={() => weekStep(1)} /></div>
          </div>
        </div>
      )}
      {mode !== 'floor' && mode !== 'day' && nF > 0 && <div style={{ marginBottom: 10 }}><ActiveChips f={filters} set={setFilters} staff={staffList} vi={vi} pad="8px 12px" rounded /></div>}
      {mode === 'month' && (
        <div style={{ fontSize: 14, color: C.sub, marginBottom: 10 }}>
          <strong style={{ color: C.ink }}>{monthCount} {t('cal.apptWord')}</strong> {L('trong tháng', 'this month')}
        </div>
      )}
      {error && <div style={ui.banner}>{error}</div>}
      {tzNote}
      {!isRestaurant && <CallbackStrip token={token} vi={vi} isMobile={isMobile} />}
      <NoContactStrip token={token} vi={lang === 'vi'} tz={tz} stamp={bookings} onOpen={(id) => { void (async () => { const have = bookings.find((x) => x.id === id); if (have) { setSelected(have); return; } try { const u = await apiFetch<Booking>(`/bookings/${id}`, { token }); if (u && typeof u === 'object' && 'id' in u) setSelected(u); } catch { /* the list stays */ } })(); }} />
      {mode !== 'day' && mode !== 'floor' && <UnassignedBanner bookings={bookings} vi={vi} onDone={load} />}
      {blocksBar}
      <Sheet open={dateOpen} onClose={() => setDateOpen(false)} title={L('Chọn ngày', 'Pick a day')}>{picker}</Sheet>
      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} tall title={L('Bộ lọc', 'Filters')} sub={mode === 'month' ? monthLabel : dateTitle}
        footer={<FilterFooter f={filters} set={setFilters} result={resultCount} vi={vi} onDone={() => setFilterOpen(false)} />}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <ActiveChips f={filters} set={setFilters} staff={staffList} vi={vi} pad="8px 12px" rounded />
          <FilterBody f={filters} set={setFilters} counts={counts} staff={staffOpts} vi={vi} columns={false} />
        </div>
      </Sheet>
    </>
  ) : (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: C.ink, letterSpacing: -0.3 }}>{t('cal.title')}</h1>
        <Seg items={viewItems} value={mode} onChange={(v) => setMode(v)} />
        <span style={{ flex: 1 }} />
        {mode !== 'floor' && searchBox(railScreen ? 260 : 220, 36)}
        {mode !== 'floor' && (
          <div style={{ position: 'relative' }}>
            <button type="button" data-pop-trigger onClick={() => setFilterOpen((o) => !o)} aria-expanded={filterOpen}
              style={{ ...btn(false), ...(nF ? { background: C.indigoSoft, borderColor: C.indigoLine, color: C.indigoText } : {}) }}>
              <Icon name="filter" size={16} />{L('Bộ lọc', 'Filters')}
              {nF > 0 && <span style={{ minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box', borderRadius: 999, ...onIndigo, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{nF}</span>}
            </button>
            <Popover open={filterOpen} onClose={() => setFilterOpen(false)} align="right" width={wideStrip ? 720 : 560}>
              {filterTitle}
              <FilterBody f={filters} set={setFilters} counts={counts} staff={staffOpts} vi={vi} columns={wideStrip} />
              <div style={{ marginTop: 14 }}><FilterFooter f={filters} set={setFilters} result={resultCount} vi={vi} onDone={() => setFilterOpen(false)} /></div>
            </Popover>
          </div>
        )}
        <IconBtn name={fullscreen ? 'shrink' : 'expand'} label={fullscreen ? L('Thoát toàn màn hình', 'Exit full screen') : L('Toàn màn hình', 'Full screen')} onClick={toggleFull} />
        {mode !== 'floor' && <button type="button" onClick={() => setBlockSheet({ staffId: null })} style={btn(false)} title={L('Khoá vài giờ hoặc vài ngày — cho một thợ hoặc cả tiệm', 'Block hours or days — one technician or the whole salon')}><Icon name="lock" size={16} />{L('Khoá giờ', 'Block time')}</button>}
        <a href={newHref} style={btn(true)}><Icon name="plus" size={16} />{L('Đặt lịch', 'New booking')}</a>
      </div>
      {mode !== 'floor' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: '8px 10px 8px 12px', marginBottom: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <TodayBtn onToday={onToday} label={t('cal.today')} backLabel={L('Về hôm nay', 'Back to today')} onClick={goToday} />
              <NavArrow dir="left" label={mode === 'month' ? L('Tháng trước', 'Previous month') : L('Ngày trước', 'Previous day')} onClick={() => step(-1)} />
              <NavArrow dir="right" label={mode === 'month' ? L('Tháng sau', 'Next month') : L('Ngày sau', 'Next day')} onClick={() => step(1)} />
            </div>
            <div style={{ position: 'relative' }}>
              <button type="button" data-pop-trigger onClick={openPicker} aria-expanded={dateOpen}
                style={{ display: 'flex', alignItems: 'center', gap: 6, border: 0, background: 'transparent', padding: '0 2px', cursor: 'pointer', fontFamily: 'inherit', color: C.ink }}>
                <span style={{ fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', textTransform: 'capitalize', letterSpacing: -0.2 }}>{dateTitle}</span>
                <Icon name="down" size={16} color="var(--c94a3b8)" />
                {mode !== 'month' && rel(dayDate) && <span style={{ fontSize: 12, fontWeight: 700, color: onToday ? C.indigoText : C.sub, marginLeft: 2 }}>{rel(dayDate)}</span>}
              </button>
              <Popover open={dateOpen} onClose={() => setDateOpen(false)} width={360}>{picker}</Popover>
            </div>
          </div>
          {mode !== 'month' ? (
            <>
              <span style={{ width: 1, alignSelf: 'stretch', background: C.line }} />
              <DayStrip days={stripDays(dayDate, wideStrip ? 14 : 7)} selected={dayDate} today={today} info={dayInfo} vi={vi} onPick={goDay} short={!railScreen && !wideStrip} />
            </>
          ) : (
            <span style={{ marginLeft: 'auto', fontSize: 14, color: C.sub, paddingRight: 6 }}>
              <strong style={{ color: C.ink }}>{monthCount}</strong> {t('cal.apptWord')} {L('trong tháng', 'this month')}
              {todayStats.total > 0 && <> · {t('cal.todayLabel')} <strong style={{ color: C.ink }}>{todayStats.total}</strong></>}
            </span>
          )}
        </div>
      )}
      {mode !== 'floor' && mode !== 'day' && nF > 0 && <div style={{ marginBottom: 12 }}><ActiveChips f={filters} set={setFilters} staff={staffList} vi={vi} pad="8px 12px" rounded /></div>}
      {error && <div style={ui.banner}>{error}</div>}
      {tzNote}
      {!isRestaurant && <CallbackStrip token={token} vi={vi} isMobile={isMobile} />}
      {mode !== 'day' && mode !== 'floor' && <UnassignedBanner bookings={bookings} vi={vi} onDone={load} />}
      {blocksBar}
    </>
  );

  const sectionStyle: React.CSSProperties | undefined = fullscreen ? { position: 'fixed', inset: 0, zIndex: 100, background: 'var(--c0b1120)', padding: '14px 18px', paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))', overflow: 'auto' } : undefined;

  if (mode === 'floor') {
    return (
      <section style={sectionStyle} onClickCapture={interceptBook}>
        {header}
        <FloorView token={token} lang={lang} />
        {bookModal}
        {blockModal}
        {bookedToast}
      </section>
    );
  }

  return (
    <section style={sectionStyle} onClickCapture={interceptBook}>
      {header}

      {mode === 'staff' ? (
        isRestaurant ? (
          <TableDayView date={dayDate} items={byDay.get(cellKey(dayDate)) ?? []} tz={tz} isMobile={isMobile} onOpen={setSelected} today={today} onChanged={load} />
        ) : (
          <StaffDayView date={dayDate} items={byDay.get(cellKey(dayDate)) ?? []} tz={tz} isMobile={isMobile} onOpen={setSelected} today={today} onChanged={load} onBook={(staffId, at) => setNewBook({ staffId: staffId ?? undefined, startLocal: at })} onCtx={(b, x, y) => setCtxMenu({ x, y, b })} freshId={justBooked?.id ?? null} blocks={blocks} onBlock={(staffId, from) => setBlockSheet({ staffId, from })} openHours={openHours} onBlocksChanged={() => { void loadBlocks(); }} />
        )
      ) : mode === 'day' ? (
        <ListView
          all={searchedByDay.get(cellKey(dayDate)) ?? []} rows={byDay.get(cellKey(dayDate)) ?? []} monthRows={monthSearched}
          date={dayDate} today={today} now={now} tz={tz} vi={vi} isMobile={isMobile} wide={railScreen} staff={staffList}
          f={filters} setF={setFilters} counts={counts} fmtT={fmtT}
          onOpen={(b) => setSelected(b as Booking)} onAction={action} onCtx={(b, x, y) => setCtxMenu({ x, y, b: b as Booking })}
          onAutoAssign={autoAssignOpen} onStaffView={() => setMode('staff')} newHref={newHref} searching={!!search.trim()}
        />
      ) : isMobile ? (
        /* Phones: the month as a list of days — the day you are on (today, or
           the day tapped on the strip) first and forward from there; the days
           before it fold away behind one button. */
        orderedMonthDays.length === 0 ? (
          <p style={{ color: 'var(--c64748b)', fontSize: 14, padding: '20px 0', textAlign: 'center' }}>{t('cal.noneThisMonth')}</p>
        ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(showPast ? orderedMonthDays : orderedMonthDays.slice(0, Math.max(1, monthUpcomingCount))).map((d) => {
            const items = byDay.get(cellKey(d)) ?? [];
            const isToday = d.getTime() === today.getTime();
            const isPast = d.getTime() < today.getTime();
            const isAnchor = d.getTime() === (monthFocus ?? today).getTime();
            return (
              <div key={d.toDateString()} style={{ ...ui.card, padding: '12px 14px', border: `1px solid ${isAnchor ? '#4f46e5' : 'var(--line)'}`, opacity: isPast ? 0.72 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: isToday ? 'var(--c818cf8)' : 'var(--ce2e8f0)' }}>
                    {d.toLocaleDateString(locale, { weekday: 'long', month: 'short', day: 'numeric' })}{isToday ? ' · ' + t('cal.todayLabel') : ''}
                  </span>
                  {isPast && <span style={{ fontSize: 11, color: 'var(--c64748b)', border: '1px solid var(--c334155)', borderRadius: 999, padding: '1px 7px' }}>{lang === 'vi' ? 'đã qua' : 'past'}</span>}
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--c64748b)' }}>{items.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {items.map((b) => {
                    const m = statusBucket(b.status, b.startTime);
                    const struck = b.status === 'CANCELLED';
                    return (
                      <div key={b.id} onClick={() => setSelected(b)}
                        onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, b }); }}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, padding: '8px 10px', borderRadius: 9, background: 'var(--c1e293b)', borderLeft: `3px solid ${m.color}`, cursor: 'pointer', opacity: struck ? 0.75 : 1 }}>
                        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25, flexShrink: 0 }}>
                          <span style={{ fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--cf1f5f9)', fontSize: 14 }}>{fmtT(b.startTime)}</span>
                          <span style={{ whiteSpace: 'nowrap', color: 'var(--c94a3b8)', fontSize: 12 }}>– {fmtT(b.endTime)}</span>
                        </span>
                        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--cf1f5f9)', fontWeight: 600, fontSize: 14, textDecoration: struck ? 'line-through' : 'none' }}>{name(b.customer)}</span>
                            <SourceDot b={b} vi={lang === 'vi'} />
                          </span>
                          {svcLabel(b) && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--c94a3b8)', fontSize: 12 }}>{svcLabel(b)}</span>}
                          {b.customer?.phone && <span style={{ whiteSpace: 'nowrap', color: 'var(--c94a3b8)', fontSize: 12 }}>{fmtPhone(b.customer.phone)}</span>}
                        </span>
                        <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 600, color: m.color, whiteSpace: 'nowrap' }}>{t('cal.st' + m.key)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {orderedMonthDays.length > monthUpcomingCount && (
            <button type="button" onClick={() => setShowPast((v) => !v)} style={{ height: 40, borderRadius: 10, border: '1px dashed var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              {showPast ? (lang === 'vi' ? 'Ẩn ngày đã qua ▴' : 'Hide past days ▴') : (lang === 'vi' ? `Xem ${orderedMonthDays.length - monthUpcomingCount} ngày đã qua ▾` : `Show ${orderedMonthDays.length - monthUpcomingCount} past days ▾`)}
            </button>
          )}
        </div>
        )
      ) : (
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', borderRadius: 12 }}>
      <style dangerouslySetInnerHTML={{ __html: `.cal-ev{transition:filter .12s ease}.cal-ev:hover{filter:brightness(1.2)}` }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 1, minWidth: 680, background: 'var(--c243044)', border: '1px solid var(--c243044)', borderRadius: 12, overflow: 'hidden' }}>
        {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
          const weekend = dow === 0 || dow === 6;
          const todayCol = today.getDay() === dow;
          return (
            <div key={dow} style={{ background: 'var(--c1e293b)', textAlign: 'center', padding: '9px 0', fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: todayCol ? 'var(--ca5b4fc)' : weekend ? 'var(--c8ea2c4)' : 'var(--c94a3b8)', fontWeight: 600 }}>{DAY_LABEL[lang][dow]}</div>
          );
        })}
        {days.map((d, i) => {
          const items = d ? byDay.get(cellKey(d)) ?? [] : [];
          const isToday = !!d && d.getTime() === today.getTime();
          const dow = d ? d.getDay() : -1;
          const weekend = dow === 0 || dow === 6;
          const cellBg = !d ? 'var(--c0b1322)' : isToday ? 'var(--c151f38)' : weekend ? 'var(--c0d1526)' : 'var(--c0f172a)';
          return (
            <div key={i} style={{ background: cellBg, minHeight: 116, minWidth: 0, overflow: 'hidden', padding: 7, opacity: d ? 1 : 0.5, boxShadow: isToday ? 'inset 0 0 0 1.5px #4f46e5' : undefined }}>
              {d && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                    <span onClick={() => goDay(d)} title={t('cal.viewDay')}
                      style={{ display: 'inline-grid', placeItems: 'center', minWidth: 22, height: 22, padding: '0 6px', borderRadius: 999, fontSize: 12, fontWeight: isToday ? 800 : 600, color: isToday ? '#fff' : 'var(--ccbd5e1)', background: isToday ? '#6366f1' : 'transparent', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                      {d.getDate()}
                    </span>
                    {items.length > 0 && <span style={{ fontSize: 11, color: 'var(--c64748b)', fontWeight: 600 }}>{items.length}</span>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {items.slice(0, 4).map((b) => {
                      const m = statusBucket(b.status, b.startTime);
                      const dim = m.key === 'Cancelled' || m.key === 'NoShow';
                      const strike = m.key === 'Cancelled' ? 'line-through' : 'none';
                      return (
                        <div key={b.id} className="cal-ev" title={`${t('cal.st' + m.key)} · ${svcLabel(b)} · ${name(b.customer)}`}
                          onClick={() => setSelected(b)}
                          onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, b }); }}
                          style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, fontSize: 11, padding: '3px 7px', borderRadius: 5, background: `${m.color}1f`, borderLeft: `3px solid ${m.color}`, cursor: 'pointer', opacity: dim ? 0.55 : 1, overflow: 'hidden' }}>
                          <SourceDot b={b} vi={lang === 'vi'} />
                          <span style={{ fontWeight: 600, whiteSpace: 'nowrap', color: m.color, textDecoration: strike, flexShrink: 0 }}>{fmtT(b.startTime)}</span>
                          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--cdbe2ea)', textDecoration: strike }}>{name(b.customer)}{svcLabel(b) ? ` · ${svcLabel(b)}` : ''}</span>
                        </div>
                      );
                    })}
                    {items.length > 4 && <div onClick={() => goDay(d)} style={{ fontSize: 11, color: 'var(--c818cf8)', cursor: 'pointer', fontWeight: 600, padding: '2px 4px 0' }}>{t('cal.more').replace('{n}', String(items.length - 4))}</div>}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
      </div>
      )}

      {ctxMenu && (() => {
        const b = ctxMenu.b;
        const canArrive = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED'].includes(b.status);
        const isActive = canArrive || b.status === 'ARRIVED';
        const top = Math.max(8, Math.min(ctxMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 250));
        const left = Math.max(8, Math.min(ctxMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 210));
        const close = () => setCtxMenu(null);
        return (
          <>
            {/* click-away backdrop (right-click also closes) */}
            <div onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }} style={{ position: 'fixed', inset: 0, zIndex: 60 }} />
            <div style={{ position: 'fixed', top, left, zIndex: 61, background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 10, minWidth: 190, boxShadow: '0 14px 34px rgba(0,0,0,0.55)', padding: 4 }}>
              <div style={{ padding: '7px 12px 6px', fontSize: 12, color: 'var(--c94a3b8)', borderBottom: '1px solid var(--c273449)', marginBottom: 3, maxWidth: 230, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {fmtT(b.startTime)} · {name(b.customer)}{svcLabel(b) ? ` · ${svcLabel(b)}` : ''}
              </div>
              <CtxItem label={`👁 ${lang === 'vi' ? 'Xem chi tiết' : 'View details'}`} onClick={() => { setSelected(b); close(); }} />
              {canArrive && <CtxItem label={`🙋 ${t('cal.arrive')}`} onClick={() => { close(); action(b.id, 'arrive'); }} />}
              {isActive && <CtxItem label={`✅ ${t('cal.complete')}`} onClick={() => { close(); action(b.id, 'complete'); }} />}
              {isActive && <CtxItem color="#f59e0b" label={`✖ ${t('cal.cancel')}`} onClick={() => { close(); action(b.id, 'cancel'); }} />}
              <div style={{ borderTop: '1px solid var(--c273449)', margin: '3px 0' }} />
              <CtxItem color="var(--cf87171)" label={`🗑 ${lang === 'vi' ? 'Xóa booking' : 'Delete booking'}`} onClick={() => { close(); removeBooking(b.id); }} />
            </div>
          </>
        );
      })()}

      {selected && (
        <BookingDetail booking={selected} all={bookings} tz={tz} onClose={() => setSelected(null)} onAction={action} onReload={() => { setSelected(null); void load(); }}
          onRefresh={async (id) => { try { const u = await apiFetch<Booking>(`/bookings/${id}`, { token }); if (u && typeof u === 'object' && 'id' in u) setSelected(u); } catch { /* keep what is shown */ } void load(); }} />
      )}
      {bookModal}
      {blockModal}
      {bookedToast}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Day view: a detailed single-day timeline. Appointments are placed by time,
// sized by duration, and split into side-by-side columns when they overlap.
// ---------------------------------------------------------------------------
// Distinct, stable avatar color per staff member (hash of id -> palette).
const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f43f5e'];
function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function CtxItem({ label, onClick, color }: { label: string; onClick: () => void; color?: string }) {
  return (
    <div
      onClick={onClick}
      style={{ padding: '8px 12px', fontSize: 13, fontWeight: 600, color: color ?? 'var(--ce2e8f0)', cursor: 'pointer', borderRadius: 6, whiteSpace: 'nowrap' }}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--c273449)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
    >
      {label}
    </div>
  );
}

/** The phone's view switcher: a full-width segmented control, 36px tall. */
function segBtnPhone(active: boolean): React.CSSProperties {
  return { flex: 1, height: 36, border: 'none', cursor: 'pointer', padding: 0, borderRadius: 8, fontSize: 14, fontWeight: 600, background: active ? '#4f46e5' : 'transparent', color: active ? '#fff' : 'var(--ccbd5e1)', whiteSpace: 'nowrap' };
}
function segBtn(active: boolean): React.CSSProperties {
  return { border: 'none', cursor: 'pointer', padding: '6px 14px', borderRadius: 6, fontSize: 13, fontWeight: 600, background: active ? '#6366f1' : 'transparent', color: active ? '#fff' : 'var(--c94a3b8)' };
}

function BookingDetail({ booking: b, all, tz, onClose, onAction, onReload, onRefresh }: {
  booking: Booking; all: Booking[]; tz?: string; onClose: () => void; onAction: (id: string, path: string, body?: unknown) => void;
  /** After the client's details were corrected: reload the calendar. */
  onReload?: () => void;
  /** rt517: re-read this booking in place (a design level changed its time, price and lines) */
  onRefresh?: (id: string) => void;
}) {
  const { lang } = useLang();
  const { token } = useAuth();
  const [editing, setEditing] = useState(false);
  // "Tìm khách": move this booking to another client on file, or to a new one.
  const [switching, setSwitching] = useState(false);
  const made = useMade(token, b.id); // rt750
  // rt519: the reschedule / length tools open on demand.
  const [visitOpen, setVisitOpen] = useState(false);
  useEffect(() => { setVisitOpen(false); }, [b.id]);
  const linkBtn: React.CSSProperties = { background: 'none', border: 'none', padding: 0, color: 'var(--ink-link)', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' };
  const t = (k: string) => tr(k, lang);
  const locale = uiLocale(); // dates always render US month/day/year
  const start = new Date(b.startTime);
  const end = new Date(b.endTime);
  const duration = Math.round((end.getTime() - start.getTime()) / 60000);
  const fullName = b.customer ? `${b.customer.firstName} ${b.customer.lastName ?? ''}`.trim() : '—';
  const canArrive = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED'].includes(b.status);
  const active = canArrive || b.status === 'ARRIVED';
  const paidCents = (b.payments ?? []).filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amountCents, 0);
  const posUrl = `/salon/pos?appointmentId=${b.id}&serviceId=${b.service?.id ?? ''}&staffId=${b.assignedStaff?.id ?? ''}&customerId=${b.customer?.id ?? ''}&customer=${encodeURIComponent(fullName)}`;
  // Everyone of this party still to be settled (cancelled / no-show / declined do not pay).
  const groupLive = b.groupId
    ? all.filter((x) => x.groupId === b.groupId && !['CANCELLED', 'NO_SHOW', 'REJECTED'].includes(String((x as { status?: string }).status ?? ''))).length
    : 0;

  return (
    <>
      {/* backdrop */}
      {/* Above the phone tab bar, not under it.
          The tab bar is position:fixed at zIndex 60. This drawer sat at 41 and
          its backdrop at 40, so on a phone the bar drew ON TOP of both — a
          bright strip across the bottom of a dimmed screen, covering the last
          64px of the drawer, which is exactly where the actions are. */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70 }} />
      {/* right drawer */}
      <div style={{ position: 'fixed', top: 0, right: 0, height: '100dvh', width: 380, maxWidth: '90vw', background: 'var(--c111827)', borderLeft: '1px solid var(--c1f2937)', zIndex: 71, padding: 24, paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', overflowY: 'auto', WebkitOverflowScrolling: 'touch', boxShadow: '-8px 0 30px rgba(0,0,0,0.4)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>{t('cal.detailsTitle')}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--c94a3b8)', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>

        {/* rt519: the drawer in the order the desk reads it — the client, the
            visit (time, technician; the edit tools open on demand), services
            and money, forms, notes, then the rest and the actions. Every
            section and button of the old drawer is still here and works as
            before; only the order and grouping changed. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: -4 }}>
          <StatusBadge status={b.status} startTime={b.startTime} />
          <SourceChip b={b} vi={lang === 'vi'} />
          {(() => { const dm = deviceMeta(b.device); return dm ? <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{dm.icon} {t(dm.key)}</span> : null; })()}
        </div>
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{fullName}</div>
            {(b.customer?.phone || b.customer?.email) && (
              <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 3, display: 'flex', flexWrap: 'wrap', columnGap: 12, rowGap: 2 }}>
                {b.customer?.phone && <span>{b.customer.phone}</span>}
                {b.customer?.email && <span style={{ overflowWrap: 'anywhere' }}>{b.customer.email}</span>}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 8 }}>
          <button type="button" onClick={() => { setSwitching((x) => !x); setEditing(false); }} aria-expanded={switching} style={linkBtn}>🔍 {lang === 'vi' ? 'Tìm / đổi khách' : 'Find / change'}</button>
          {b.customer && (
            <button type="button" onClick={() => { setEditing((x) => !x); setSwitching(false); }} style={linkBtn}>✎ {tr('wi.editInfo', lang)}</button>
          )}
        </div>
        {made?.contact === 'none' && made.remind !== false && active && !editing && !switching && <NoContactLine vi={lang === 'vi'} onAdd={() => setEditing(true)} />}
        {!editing && !switching && <NeighborLine token={token} customerId={b.customer?.id} vi={lang === 'vi'} onChanged={onReload} />}
        {switching && token && (
          <SwitchCustomer token={token} bookingId={b.id} vi={lang === 'vi'}
            onCancel={() => setSwitching(false)}
            onDone={(r) => {
              setSwitching(false);
              if (r.changed) window.setTimeout(() => notify('success', lang === 'vi' ? 'Đã chuyển lịch sang khách mới chọn.' : 'Booking moved to the chosen client.'), 0);
              onReload?.();
            }} />
        )}
        {editing && b.customer && (
          <VisitContactEditor kind="booking" id={b.id}
            initial={{ firstName: b.customer.firstName, lastName: b.customer.lastName, phone: b.customer.phone, email: b.customer.email }}
            onCancel={() => setEditing(false)}
            onSaved={(r) => {
              setEditing(false);
              if (r.switched) window.setTimeout(() => notify('info', tr('wi.contactSwitched', lang)), 0);
              else if (r.emailSkipped) window.setTimeout(() => notify('info', tr('wi.emailSkipped', lang)), 0);
              onReload?.();
            }} />
        )}

        <DetailSection title={lang === 'vi' ? 'Lịch hẹn' : 'Visit'} action={active ? (
          <button type="button" onClick={() => setVisitOpen((x) => !x)} aria-expanded={visitOpen} style={linkBtn}>
            {visitOpen ? (lang === 'vi' ? 'Đóng' : 'Close') : (lang === 'vi' ? 'Đổi giờ · thợ · thời lượng' : 'Change time · tech · length')}
          </button>
        ) : undefined}>
          <DetailRow label={t('cal.dDate')} value={start.toLocaleDateString(locale, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric', ...(tz ? { timeZone: tz } : {}) })} />
          <DetailRow label={t('cal.dTime')} value={`${fmtTime(start, tz)} – ${fmtTime(end, tz)}`} />
          <DetailRow label={t('cal.dDuration')} value={(() => {
          // Say where the minutes come from when they are not just the services
          // ("120 phút" on a "60 mins" massage reads like a bug otherwise).
          const planned = b.service ? (b.service.durationMinutes ?? 0) + (b.addons ?? []).reduce((s, a) => s + (a.durationMinutes ?? 0), 0) : 0;
          const diff = duration - planned;
          if (!b.service || !planned || diff === 0) return `${duration} ${t('cal.min')}`;
          const vi = lang === 'vi';
          const why = diff > 0 ? (vi ? `dịch vụ ${planned} + thêm ${diff}` : `services ${planned} + ${diff} added`) : (vi ? `dịch vụ ${planned}, bớt ${-diff}` : `services ${planned}, ${-diff} less`);
          return <span>{duration} {t('cal.min')} <span style={{ color: 'var(--c94a3b8)', fontWeight: 500 }}>({why})</span></span>;
        })()} />
          {(() => {
          // rt355: who picked the technician — the one thing the desk must know before moving a booking.
          const v = staffPickView(b);
          if (v === 'pending') return null;
          const vi = lang === 'vi';
          const text = staffPickDesk(v, vi, b.assignedStaff?.firstName ?? '', b.preferredStaff?.firstName);
          const hint = v === 'chosen' ? (vi ? ' — hỏi khách trước khi đổi thợ' : ' — ask before moving') : v === 'shop' ? (vi ? ' — đổi thợ được, khách được báo' : ' — free to move; the client is told') : '';
          return <DetailRow label={vi ? 'Thợ' : 'Technician'} value={<span style={{ color: v === 'shop' ? 'var(--ink-warn)' : 'var(--c60a5fa)', fontWeight: 600 }}>{text}<span style={{ color: 'var(--c94a3b8)', fontWeight: 500 }}>{hint}</span></span>} />;
        })()}
          {b.location && (
          <DetailRow label="📍" value={<a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.location)}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--c818cf8)', textDecoration: 'none', textAlign: 'right' }}>{b.location}</a>} />
        )}
          {String(b.status).toUpperCase() === 'CANCELLED' && (() => {
          // "Đã huỷ" must answer BY WHOM — an authorless cancellation starts
          // arguments at the front desk.
          const vi = lang === 'vi';
          const who = b.cancelledBy === 'customer' ? (vi ? 'Khách tự huỷ' : 'Customer (self-service)')
            : b.cancelledBy === 'ai' ? (vi ? 'Trợ lý AI' : 'AI assistant')
            : b.cancelledBy === 'staff' ? `${vi ? 'Nhân viên' : 'Staff'}${b.cancelledByName ? ` · ${b.cancelledByName}` : ''}`
            : b.cancelledBy === 'system' ? (vi ? 'Chưa cọc — hết giờ giữ chỗ, khách không huỷ' : 'Deposit not paid — hold ran out; the customer did not cancel')
            : (vi ? 'Không rõ (trước bản cập nhật)' : 'Unknown (pre-update)');
          return <DetailRow label={vi ? 'Huỷ bởi' : 'Cancelled by'} value={<span style={{ color: 'var(--cfca5a5)', fontWeight: 600 }}>{who}</span>} />;
        })()}
          {b.partySize != null && b.partySize > 1 && !b.groupId && <DetailRow label={t('cal.dParty')} value={String(b.partySize)} />}
          {active && !b.assignedStaff && <UnassignedHelp bookingId={b.id} vi={lang === 'vi'} onAssign={() => onAction(b.id, 'auto-assign')} />}
          {active && visitOpen && <QuickEdit b={b} onAction={onAction} />}
          {(visitOpen || !active || b.stretchWarning) && <VisitEditor b={b} onAction={onAction} />}
          {(() => {
          // rt355: everyone booked in the same party — who booked it, each
          // person's service and technician (picked by the customer or placed
          // by the salon), and the ONE source the whole party came from.
          if (!b.groupId) return null;
          const info = partyIndex(all as never).get(b.id);
          if (!info) return null;
          const vi = lang === 'vi';
          const members = info.memberIds.map((id) => all.find((x) => x.id === id)).filter((x): x is Booking => !!x);
          return (
            <div style={{ margin: '10px 0', border: '1px solid var(--c334155)', borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#ffffff', background: '#6d28d9', borderRadius: 999, padding: '2px 9px' }}>{vi ? `Nhóm đi chung · ${info.size} người` : `Party of ${info.size}`}</span>
                <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{vi ? `người đặt: ${info.leadName}` : `booked by ${info.leadName}`}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--c94a3b8)' }}>{vi ? 'Nguồn của cả nhóm:' : 'Source (whole party):'}</span>
                <SourceChip b={members[0] ?? b} vi={vi} />
              </div>
              {members.map((m) => {
                const v = staffPickView(m);
                const mine = m.id === b.id;
                return (
                  <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13, padding: '4px 0', borderTop: '1px solid var(--c1f2937)' }}>
                    <span style={{ minWidth: 0 }}>
                      <b style={{ color: mine ? 'var(--cf1f5f9)' : 'var(--ce2e8f0)' }}>{`${m.customer?.firstName ?? ''} ${m.customer?.lastName ?? ''}`.trim() || '—'}</b>
                      <span style={{ color: 'var(--c94a3b8)' }}>{m.service?.name ? ` · ${m.service.name}` : ''}</span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 600, color: v === 'shop' || v === 'pending' ? 'var(--ink-warn)' : 'var(--c60a5fa)' }}>
                      {staffPickDesk(v, vi, m.assignedStaff?.firstName ?? '', m.preferredStaff?.firstName)}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })()}
        </DetailSection>

        <DetailSection title={lang === 'vi' ? 'Dịch vụ & tiền' : 'Services & payment'}>
          <DesignRow appointmentId={b.id} vi={lang === 'vi'} onBookingChanged={() => onRefresh?.(b.id)} />
          <ServiceLines b={b} onAction={onAction} editable={active} />
          {!(b.addons ?? []).length && <DetailRow label={t('cal.dPrice')} value={formatPrice(b.priceCents, b.currency)} />}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', fontSize: 14 }}>
          <span style={{ color: 'var(--c94a3b8)' }}>{t('cal.dPaid')}</span>
          <span style={{ textAlign: 'right', fontWeight: 600, color: paidCents > 0 ? 'var(--ink-good)' : 'var(--ink-warn)' }}>
            {paidCents > 0 ? `✓ ${formatPrice(paidCents, b.currency)}` : (() => {
              // An online deposit the customer has not paid yet (the slot is held for her).
              const wait = (b.payments ?? []).find((p) => p.status === 'PENDING' && p.type === 'PAY_ONLINE');
              if (!wait || !active) return t('cal.unpaid');
              const since = wait.createdAt ? fmtTime(new Date(wait.createdAt), tz) : '';
              return lang === 'vi'
                ? `Chờ khách trả online ${formatPrice(wait.amountCents, b.currency)}${since ? ` (từ ${since})` : ''}`
                : `Waiting for online payment ${formatPrice(wait.amountCents, b.currency)}${since ? ` (since ${since})` : ''}`;
            })()}
          </span>
        </div>
        </DetailSection>

        <DetailSection title={lang === 'vi' ? 'Phiếu & cam kết' : 'Forms'}>
          <ClientFormsPanel appointmentId={b.id} />
        </DetailSection>

        <DetailSection title={lang === 'vi' ? 'Ghi chú' : 'Notes'}>
          {/* Her standing note (lash map, colour, allergies) — on her record, seen on every visit. */}
          {b.customer?.id && token && <CustomerNoteBox token={token} customerId={b.customer.id} vi={lang === 'vi'} />}
          <NoteEditor b={b} onAction={onAction} label={t('cal.dNote')} />
        </DetailSection>

        <DetailSection title={lang === 'vi' ? 'Khác' : 'More'}>
          {/* Status is editable in BOTH directions and at ANY status: pressing
              Complete by mistake used to leave the front desk with no way back. */}
          <StatusPicker b={b} onAction={onAction} />
          {made && <DetailRow label={lang === 'vi' ? 'Lịch tạo bởi' : 'Booked by'} value={madeText(made, tz, lang === 'vi')} />}
        </DetailSection>

        {active && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 20 }}>
            {/* A party that booked together pays together: one bill for everyone
                (the POS lays the people out one after another). Paying this one
                person alone stays right under it. */}
            {groupLive > 1 && b.groupId ? (
              <>
                <a href={`/salon/pos?appointmentId=${b.id}&groupId=${encodeURIComponent(b.groupId)}&customerId=${b.customer?.id ?? ''}`}
                  style={{ ...ui.primaryBtn, background: '#6366f1', width: '100%', padding: 12, textAlign: 'center', textDecoration: 'none', display: 'block', boxSizing: 'border-box' }}>
                  {t('bk.checkoutGroup').replace('{n}', String(groupLive))}
                </a>
                <a href={posUrl} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid #6366f1', color: 'var(--ink-link)', width: '100%', padding: 10, textAlign: 'center', textDecoration: 'none', display: 'block', boxSizing: 'border-box' }}>
                  {t('cal.checkoutOne').replace('{name}', b.customer?.firstName || fullName)}
                </a>
              </>
            ) : (
              <a href={posUrl} style={{ ...ui.primaryBtn, background: '#6366f1', width: '100%', padding: 12, textAlign: 'center', textDecoration: 'none', display: 'block', boxSizing: 'border-box' }}>{t('cal.checkout')}</a>
            )}
            {canArrive && (
              <button onClick={() => onAction(b.id, 'arrive')} style={{ ...ui.primaryBtn, background: '#10b981', width: '100%', padding: '11px' }}>{t('cal.arrive')}</button>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => onAction(b.id, 'complete')} style={{ ...ui.primaryBtn, background: '#22c55e', flex: 1 }}>{t('cal.complete')}</button>
              <button onClick={() => onAction(b.id, 'cancel')} style={{ ...ui.dangerBtn, flex: 1 }}>{t('cal.cancel')}</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// The four statuses the desk sets by hand. Checked-in and Complete have their own
// buttons below; Assigned / Accepted / Rejected are the technicians' answers,
// shown as the current state but never offered.
const DESK_STATUSES = ['PENDING', 'CONFIRMED', 'NO_SHOW', 'CANCELLED'] as const;

/**
 * Status change in either direction. A cancellation goes through Cancel (the
 * customer is told, and a paid deposit is refunded or kept on purpose).
 */
function StatusPicker({ b, onAction }: { b: Booking; onAction: (id: string, path: string, body?: unknown) => void }) {
  const { lang } = useLang();
  const t = (k: string) => tr(k, lang);
  const known = (DESK_STATUSES as readonly string[]).includes(b.status);
  const [next, setNext] = useState(known ? b.status : '');
  useEffect(() => { setNext((DESK_STATUSES as readonly string[]).includes(b.status) ? b.status : ''); }, [b.status, b.id]);
  const off = !next || next === b.status;
  return (
    <div style={{ border: '1px solid var(--c334155)', borderRadius: 10, padding: 10, marginTop: 12, background: 'var(--c0f172a)' }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', marginBottom: 7 }}>{t('cal.setStatus')}</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <select value={next} onChange={(e) => setNext(e.target.value)} style={{ ...ui.input, flex: 1, padding: '7px 8px', fontSize: 13 }}>
          {!known && <option value="" disabled>{t(`cal.st${b.status}`)} · {lang === 'vi' ? 'hiện tại' : 'now'}</option>}
          {DESK_STATUSES.map((sName) => <option key={sName} value={sName}>{t(`cal.st${sName}`)}</option>)}
        </select>
        <button
          disabled={off}
          onClick={() => (next === 'CANCELLED' ? onAction(b.id, 'cancel') : onAction(b.id, 'status', { status: next }))}
          style={{ ...ui.primaryBtn, padding: '7px 14px', fontSize: 13, opacity: off ? 0.5 : 1, cursor: off ? 'default' : 'pointer' }}
        >{t('cal.apply')}</button>
      </div>
      {b.status === 'COMPLETED' && (
        <div style={{ fontSize: 11, color: 'var(--c64748b)', marginTop: 6, lineHeight: 1.5 }}>{t('cal.statusHint')}</div>
      )}
    </div>
  );
}

/**
 * The note on the booking, editable: what the customer asked for, an allergy,
 * a change she phoned in. Empty clears it.
 */
function NoteEditor({ b, onAction, label }: { b: Booking; onAction: (id: string, path: string, body?: unknown) => void; label: string }) {
  const { lang } = useLang();
  const vi = lang === 'vi';
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(b.notes ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(b.notes ?? ''); setOpen(false); }, [b.id, b.notes]);
  const btn: React.CSSProperties = { background: 'transparent', border: '1px solid var(--line-strong)', borderRadius: 8, color: 'var(--ink-link)', fontSize: 12, fontWeight: 700, padding: '3px 8px', cursor: 'pointer' };
  if (open) {
    return (
      <div style={{ padding: '6px 0', fontSize: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ color: 'var(--c94a3b8)' }}>{label}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} autoFocus
          placeholder={vi ? 'vd. dị ứng acetone, muốn đổi màu…' : 'e.g. allergic to acetone, wants a different colour…'}
          style={{ ...ui.input, resize: 'vertical', minHeight: 72, fontFamily: 'inherit', fontSize: 14, lineHeight: 1.45 }} />
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => { setText(b.notes ?? ''); setOpen(false); }} style={{ ...btn, color: 'var(--c94a3b8)' }}>{vi ? 'Huỷ' : 'Cancel'}</button>
          <button type="button" disabled={busy || text.trim() === (b.notes ?? '').trim()}
            onClick={async () => { setBusy(true); try { await onAction(b.id, 'notes', { notes: text }); } finally { setBusy(false); } }}
            style={{ ...ui.primaryBtn, padding: '6px 14px', fontSize: 12, opacity: busy || text.trim() === (b.notes ?? '').trim() ? 0.5 : 1 }}>{vi ? 'Lưu ghi chú' : 'Save note'}</button>
        </div>
      </div>
    );
  }
  if (!b.notes) {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '6px 0', fontSize: 14 }}>
        <span style={{ color: 'var(--c94a3b8)' }}>{label}</span>
        <button type="button" onClick={() => setOpen(true)} style={btn}>+ {vi ? 'Thêm ghi chú' : 'Add a note'}</button>
      </div>
    );
  }
  return (
    <div style={{ position: 'relative' }}>
      <NoteBox label={label} text={b.notes} />
      <button type="button" onClick={() => setOpen(true)} style={{ ...btn, position: 'absolute', top: 4, right: 0 }}>✎ {vi ? 'Sửa' : 'Edit'}</button>
    </div>
  );
}

/**
 * Adjust a visit that is already running: the customer asks for one more
 * service, or the work is taking longer. Both change the price and the finish
 * time, and the server re-checks the technician's slot before saving.
 */
function VisitEditor({ b, onAction }: { b: Booking; onAction: (id: string, path: string, body?: unknown) => void }) {
  const { lang } = useLang();
  const { token, user } = useAuth();
  const t = (k: string) => tr(k, lang);
  const [minutes, setMinutes] = useState(0);
  const [busy, setBusy] = useState(false);
  // Gia hạn: what the extra time costs by the salon's policy ("+30 phút · +$50?").
  const [quote, setQuote] = useState<{ minutes: number; priceCents: number; mode: string } | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);
  useEffect(() => { setMinutes(0); setQuote(null); }, [b.id]);
  useEffect(() => {
    if (!minutes || !token) { setQuote(null); return; }
    let live = true;
    const tm = setTimeout(() => {
      apiFetch<{ priceCents: number; mode: string }>(`/bookings/${b.id}/extension-quote?minutes=${minutes}`, { token })
        .then((q) => { if (live) setQuote({ minutes, priceCents: q.priceCents, mode: q.mode }); })
        .catch(() => { if (live) setQuote(null); });
    }, 200);
    return () => { live = false; clearTimeout(tm); };
  }, [minutes, b.id, token]);
  const isOwner = user?.role === 'SALON_ADMIN' || user?.role === 'SUPER_ADMIN';
  const vi = lang === 'vi';
  const priced = quote && quote.minutes === minutes && quote.mode !== 'free' && quote.priceCents !== 0 ? quote.priceCents : 0;
  const save = async (charge: boolean) => {
    setBusy(true);
    try { await onAction(b.id, 'lines', { extraMinutes: minutes, chargeExtra: charge, lang: vi ? 'vi' : 'en' }); }
    finally { setBusy(false); setMinutes(0); setQuote(null); }
  };
  // The visit as booked now, and how far it may shrink (the API keeps at least 5 minutes).
  const curMin = Math.max(5, Math.round((new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) / 60000));
  const minDelta = -(curMin - 5);
  if (b.status === 'CANCELLED' || b.status === 'REJECTED') return null;

  return (
    <div style={{ border: '1px solid var(--c334155)', borderRadius: 10, padding: 10, marginTop: 8, background: 'var(--c0f172a)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)' }}>{vi ? 'Thời lượng lịch' : 'Length of the visit'}</div>
      {/* Shorter as well as longer; the new length is spelled out (75 → 90 min). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setMinutes((v) => Math.max(minDelta, v - 15))} disabled={minutes - 15 < minDelta} style={{ ...chipBtn, opacity: minutes - 15 < minDelta ? 0.4 : 1 }} aria-label={vi ? 'Bớt 15 phút' : 'Take off 15 minutes'}>−15m</button>
        {[15, 30, 60].map((m) => (
          <button key={m} type="button" onClick={() => setMinutes((v) => v + m)} style={chipBtn}>+{m}m</button>
        ))}
        <button type="button" onClick={() => setMinutes(0)} style={{ ...chipBtn, opacity: minutes === 0 ? 0.4 : 1 }} disabled={minutes === 0} title={vi ? 'Về như cũ' : 'Undo'}>↺</button>
      </div>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
        {curMin} {vi ? 'phút' : 'min'}
        {minutes !== 0 && <> → <b style={{ color: minutes > 0 ? 'var(--ink-good)' : 'var(--ink-warn)' }}>{curMin + minutes} {vi ? 'phút' : 'min'}</b> ({minutes > 0 ? '+' : '−'}{Math.abs(minutes)}m)</>}
      </div>
      {b.stretchWarning && (
        <div role="status" style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--ink-warn)', background: 'var(--wash-amber-3)', borderRadius: 8, padding: '7px 9px' }}>⚠ {b.stretchWarning}</div>
      )}
      {minutes !== 0 && priced !== 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ce2e8f0)' }}>
            {priced > 0
              ? (vi ? `Thêm ${minutes} phút · +${formatPrice(priced, b.currency)}?` : `${minutes} more min · +${formatPrice(priced, b.currency)}?`)
              : (vi ? `Bớt ${-minutes} phút · trừ lại ${formatPrice(-priced, b.currency)}?` : `${-minutes} min less · give back ${formatPrice(-priced, b.currency)}?`)}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => void save(true)}
              style={{ ...ui.primaryBtn, flex: '1 1 140px', padding: '9px', fontSize: 13, opacity: busy ? 0.5 : 1 }}>
              {busy ? t('cal.savingVisit') : priced > 0 ? (vi ? `Tính thêm ${formatPrice(priced, b.currency)}` : `Charge ${formatPrice(priced, b.currency)}`) : (vi ? `Trừ lại ${formatPrice(-priced, b.currency)}` : `Give back ${formatPrice(-priced, b.currency)}`)}
            </button>
            <button type="button" disabled={busy} onClick={() => void save(false)}
              style={{ ...chipBtn, flex: '1 1 120px', padding: '9px', fontSize: 13 }}>
              {priced > 0 ? (vi ? 'Không tính tiền' : 'No charge') : (vi ? 'Giữ nguyên giá' : 'Keep the price')}
            </button>
          </div>
        </>
      )}
      {minutes !== 0 && priced === 0 && (
        <button
          disabled={busy}
          onClick={() => void save(false)}
          style={{ ...ui.primaryBtn, padding: '9px', fontSize: 13, opacity: busy ? 0.5 : 1, cursor: busy ? 'default' : 'pointer' }}
        >{busy ? t('cal.savingVisit') : t('cal.saveVisit')}</button>
      )}
      {isOwner && (
        <button type="button" onClick={() => setShowPolicy((v) => !v)} style={{ ...chipBtn, alignSelf: 'flex-start', fontSize: 12, padding: '3px 8px' }}>
          ⚙ {vi ? 'Cách tính tiền gia hạn' : 'How extra time is charged'}
        </button>
      )}
      {isOwner && showPolicy && <ExtensionPolicyBox vi={vi} currency={b.currency} onSaved={() => { setShowPolicy(false); setQuote(null); }} />}
    </div>
  );
}

/**
 * The owner's choice for gia hạn (./bookings/extension-price on the API):
 * by the service's own rate (default), a fixed price for every 15 minutes, or free.
 */
function ExtensionPolicyBox({ vi, currency, onSaved }: { vi: boolean; currency: string; onSaved: () => void }) {
  const { token } = useAuth();
  const [mode, setMode] = useState<'prorate' | 'per15' | 'free'>('prorate');
  const [per15, setPer15] = useState('');
  const [msg, setMsg] = useState('');
  const zeroDecimals = ['VND', 'JPY', 'KRW'].includes(String(currency).toUpperCase());
  useEffect(() => {
    if (!token) return;
    apiFetch<{ mode: 'prorate' | 'per15' | 'free'; per15Cents: number }>('/bookings/extension-pricing', { token })
      .then((p) => { setMode(p.mode); setPer15(p.per15Cents ? String(zeroDecimals ? p.per15Cents : p.per15Cents / 100) : ''); })
      .catch(() => undefined);
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const n = Number(per15.replace(',', '.'));
    if (mode === 'per15' && !(n > 0)) { setMsg(vi ? 'Nhập giá cho mỗi 15 phút.' : 'Enter the price per 15 minutes.'); return; }
    try {
      await apiFetch('/bookings/extension-pricing', { method: 'POST', token, body: { mode, per15Cents: mode === 'per15' ? Math.round(zeroDecimals ? n : n * 100) : 0 } });
      onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  const opt = (k: 'prorate' | 'per15' | 'free', label: string, hint: string) => (
    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: 'var(--ccbd5e1)', cursor: 'pointer' }}>
      <input type="radio" name="ext-mode" checked={mode === k} onChange={() => setMode(k)} style={{ marginTop: 3 }} />
      <span><b>{label}</b><br /><span style={{ color: 'var(--c94a3b8)' }}>{hint}</span></span>
    </label>
  );
  return (
    <div style={{ border: '1px solid var(--c334155)', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {opt('prorate', vi ? 'Theo giá dịch vụ (khuyên dùng)' : 'By the service’s own rate (recommended)', vi ? 'VD: $100 cho 60 phút → thêm 30 phút = $50. Không cần cài gì.' : 'E.g. $100 for 60 min → 30 more min = $50. Nothing to set up.')}
      {opt('per15', vi ? 'Giá cố định mỗi 15 phút' : 'A fixed price per 15 minutes', vi ? 'Mọi dịch vụ cùng một giá cho mỗi 15 phút thêm.' : 'Every service, the same price per 15 extra minutes.')}
      {mode === 'per15' && (
        <input inputMode="decimal" value={per15} onChange={(e) => setPer15(e.target.value)} placeholder={zeroDecimals ? '50000' : '20'}
          aria-label={vi ? 'Giá mỗi 15 phút' : 'Price per 15 minutes'} style={{ ...ui.input, maxWidth: 160 }} />
      )}
      {opt('free', vi ? 'Không tính tiền' : 'Free', vi ? 'Chỉ kéo dài giờ trên lịch, như trước đây.' : 'Only the time on the calendar, as before.')}
      {msg && <span style={{ fontSize: 12, color: 'var(--ink-bad)' }}>{msg}</span>}
      <button type="button" onClick={() => void save()} style={{ ...ui.primaryBtn, padding: '7px', fontSize: 12 }}>{vi ? 'Lưu cách tính' : 'Save'}</button>
    </div>
  );
}

const chipBtn: React.CSSProperties = {
  border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ccbd5e1)',
  borderRadius: 7, padding: '4px 8px', fontSize: 12, cursor: 'pointer',
};

// Inline quick edit inside the details drawer: move the booking to a new
// date/time (duration kept, conflicts re-checked server-side) or hand it to a
// different technician — one click each, no extra screens.
function QuickEdit({ b, onAction }: { b: Booking; onAction: (id: string, path: string, body?: unknown) => void }) {
  const { lang } = useLang();
  const { token } = useAuth();
  const vi = lang === 'vi';
  // The picker speaks SALON wall time, both reading the instant out and
  // writing the edit back — otherwise rescheduling from another timezone
  // silently moves the appointment.
  const [when, setWhen] = useState(() => instantToWall(b.startTime));
  // Day AND technician in one step (Amy's Lash 16/11: the client wanted Thu
  // with Amy, but Jun is off Thu and Amy was busy Mon — moving first or
  // changing tech first were both refused). Sent together through /move, which
  // checks the new tech at the new time in one go.
  const [tech, setTech] = useState('');
  const [staff, setStaff] = useState<{ id: string; firstName: string; lastName: string | null; isActive: boolean; takesAppointments?: boolean; staffRole?: string | null }[]>([]);
  useEffect(() => {
    if (!token) return;
    apiFetch<typeof staff>('/staff', { token }).then((list) => setStaff(list.filter((x) => x.isActive))).catch(() => undefined);
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = tech && tech !== b.assignedStaff?.id ? tech : '';
  return (
    <div style={{ background: 'var(--c0f172a)', border: '1px solid var(--c1f2937)', borderRadius: 10, padding: 10, margin: '8px 0 4px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', fontWeight: 600 }}>{vi ? 'Đổi ngày & giờ' : 'Change date & time'}</div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <DateTimeField value={when} onChange={setWhen} style={{ padding: '6px 8px' }} />
        <button onClick={() => onAction(b.id, other ? 'move' : 'reschedule', other ? { startTime: wallToInstantISO(when), staffId: other } : { startTime: wallToInstantISO(when) })} style={{ ...ui.primaryBtn, padding: '7px 12px', fontSize: 12, whiteSpace: 'nowrap' }}>{tr('bk.move', lang)}</button>
      </div>
      {staff.length > 1 && (
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--c94a3b8)' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{vi ? 'Với thợ' : 'With'}</span>
          <select value={tech} onChange={(e) => setTech(e.target.value)} aria-label={vi ? 'Thợ cho ngày giờ mới' : 'Technician for the new time'} style={{ ...ui.input, padding: '5px 7px', fontSize: 12, flex: 1, minWidth: 0 }}>
            <option value="">{vi ? `Giữ ${b.assignedStaff?.firstName ?? 'thợ hiện tại'}` : `Keep ${b.assignedStaff?.firstName ?? 'the same tech'}`}</option>
            {pickerStaff(staff, [b.assignedStaff?.id]).filter((x) => x.id !== b.assignedStaff?.id).map((x) => <option key={x.id} value={x.id}>{x.firstName} {x.lastName ?? ''}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/**
 * Every service on the visit with ITS OWN technician. The primary keeps the
 * calendar slot (change it via "Change staff" above); each extra line gets a
 * picker that writes straight onto the line item — the same field auto-assign
 * fills and the POS checkout pays commission from. Empty = the main tech
 * carries that service too.
 */
function ServiceLines({ b, onAction, editable }: { b: Booking; onAction: (id: string, path: string, body?: unknown) => void; editable: boolean }) {
  const { token } = useAuth();
  const { lang } = useLang();
  const [staff, setStaff] = useState<{ id: string; firstName: string; lastName: string | null; isActive: boolean; takesAppointments?: boolean; staffRole?: string | null }[]>([]);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ id: string; firstName: string; lastName: string | null; isActive: boolean; takesAppointments?: boolean; staffRole?: string | null }[]>('/staff', { token })
      .then((list) => setStaff(list.filter((x) => x.isActive)))
      .catch(() => undefined);
  }, [token]);
  // The menu, for swapping the main service and adding one (grouped as the salon groups it).
  const [menu, setMenu] = useState<{ id: string; name: string; durationMinutes: number; priceCents: number; category?: { name: string } | null }[]>([]);
  useEffect(() => {
    if (!token || !editable) return;
    apiFetch<{ id: string; name: string; durationMinutes: number; priceCents: number; isActive: boolean; category?: { name: string } | null }[]>('/services', { token })
      .then((r) => setMenu(r.filter((x) => x.isActive)))
      .catch(() => undefined);
  }, [token, editable]);
  const vi = lang === 'vi';
  const svcLabel = (x: { name: string; durationMinutes: number; priceCents: number }) => `${x.name} · ${x.durationMinutes}′ · ${formatPrice(x.priceCents, b.currency).replace(/[.,]00(?=\D*$)/, '')}`;
  const groups = (() => {
    const m = new Map<string, typeof menu>();
    for (const x of menu) { const g = x.category?.name?.trim() || (vi ? 'Khác' : 'Other'); m.set(g, [...(m.get(g) ?? []), x]); }
    return [...m.entries()];
  })();
  const menuOptions = (skip?: string) => groups.map(([g, xs]) => (
    <optgroup key={g} label={g}>{xs.filter((x) => x.id !== skip).map((x) => <option key={x.id} value={x.id}>{svcLabel(x)}</option>)}</optgroup>
  ));
  const lang2 = vi ? 'vi' : 'en';
  const lineSel: React.CSSProperties = { ...ui.input, padding: '6px 8px', fontSize: 12 };
  const xBtn: React.CSSProperties = { width: 30, height: 30, flexShrink: 0, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: 0 };

  const lines = (b.addons ?? []).filter((a) => a.kind === 'service');
  const extras = (b.addons ?? []).filter((a) => a.kind !== 'service');
  // rt517c: every line shows what it adds — price and minutes — so the desk sees the bill, not just a total.
  const money = (c: number) => formatPrice(c, b.currency).replace(/[.,]00(?=\D*$)/, '');
  const allLines = (b.addons ?? []) as Array<{ priceCents?: number; durationMinutes?: number; rangeMinCents?: number; rangeMaxCents?: number; kind?: string; name?: string }>;
  const mainCents = Math.max(0, (b.priceCents ?? 0) - allLines.reduce((s0, x) => s0 + (x.priceCents ?? 0), 0));
  const lineMeta = (x: { priceCents?: number; durationMinutes?: number; rangeMinCents?: number; rangeMaxCents?: number }) => {
    const price = x.rangeMaxCents && x.rangeMaxCents > (x.rangeMinCents ?? 0) ? `${money(x.rangeMinCents ?? 0)}–${money(x.rangeMaxCents)}` : x.priceCents ? `+${money(x.priceCents)}` : '';
    return [price, x.durationMinutes ? `+${x.durationMinutes}′` : ''].filter(Boolean).join(' · ');
  };
  const metaStyle: React.CSSProperties = { fontSize: 12, color: 'var(--c94a3b8)', whiteSpace: 'nowrap', flexShrink: 0 };
  async function dropDesign() {
    if (!token) return;
    try { await apiFetch(`/appointment-designs/${encodeURIComponent(b.id)}/level`, { method: 'POST', token, body: { level: null } }); } catch { /* the line stays; nothing changed */ }
    onAction(b.id, 'lines', { lang: lang2 });
  }

  const nameOf = (id?: string) => {
    const st = staff.find((x) => x.id === id);
    return st ? `${st.firstName} ${st.lastName ?? ''}`.trim() : null;
  };
  const primaryTech = b.assignedStaff
    ? `${b.assignedStaff.firstName} ${b.assignedStaff.lastName ?? ''}`.trim()
    : tr('cal.unassigned', lang);

  return (
    // rt519: sits inside the drawer's "Dịch vụ & tiền" block, which carries the heading.
    <div style={{ margin: '2px 0 4px' }}>

      {/* primary service — changing it re-assigns the visit's main tech
          (overlap-checked server-side, keeps CONFIRMED/ARRIVED status). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 14 }}>
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {b.service?.name ?? '—'}
          <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: 'var(--c818cf8)', border: '1px solid var(--c3730a3)', borderRadius: 6, padding: '1px 5px', verticalAlign: 'middle' }}>
            {tr('cal.lineMain', lang)}
          </span>
        </span>
        {mainCents > 0 && <span style={metaStyle}>{money(mainCents)}</span>}
        {editable ? (
          <select
            value={b.assignedStaff?.id ?? ''}
            onChange={(e) => { if (e.target.value) onAction(b.id, 'assign', { staffId: e.target.value }); }}
            style={{ ...ui.input, padding: '5px 7px', fontSize: 12, width: 150, flexShrink: 0, ...(b.assignedStaff ? {} : { color: 'var(--ink-warn)', borderColor: 'var(--c7c5c22)' }) }}
          >
            <option value="" disabled>{tr('cal.linePick', lang)}</option>
            {/* Technicians only — never the front desk (lib/bookable-staff). */}
            {pickerStaff(staff, [b.assignedStaff?.id]).map((x) => <option key={x.id} value={x.id}>{x.firstName} {x.lastName ?? ''}</option>)}
          </select>
        ) : (
          <span style={{ color: b.assignedStaff ? 'var(--ce2e8f0)' : 'var(--ink-warn)', fontWeight: 600, whiteSpace: 'nowrap' }}>👤 {primaryTech}</span>
        )}
      </div>
      {editable && menu.length > 0 && (
        // Swap the main service ("a full set, not a fill"): price and end time follow.
        <select value="" aria-label={vi ? 'Đổi dịch vụ chính' : 'Change the main service'}
          onChange={(e) => { if (e.target.value) onAction(b.id, 'lines', { replaceMainServiceId: e.target.value, lang: lang2 }); }}
          style={{ ...lineSel, width: '100%', marginBottom: 4, color: 'var(--ink-link)', fontWeight: 600 }}>
          <option value="">{vi ? '⇄ Đổi dịch vụ chính…' : '⇄ Change this service…'}</option>
          {menuOptions(b.service?.id)}
        </select>
      )}

      {/* extra service lines — each with its own tech picker */}
      {lines.map((line) => (
        <div key={line.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 14, borderTop: '1px solid var(--c1f2937)' }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{line.name}</span>
          {lineMeta(line as never) && <span style={metaStyle}>{lineMeta(line as never)}</span>}
          {editable ? (
            <>
              <select
                value={line.staffMemberId ?? ''}
                onChange={(e) => onAction(b.id, 'line-staff', { serviceId: line.id, staffId: e.target.value || null })}
                style={{ ...ui.input, padding: '5px 7px', fontSize: 12, width: 120, flexShrink: 0 }}
              >
                <option value="">{tr('cal.lineWithMain', lang)}</option>
                {pickerStaff(staff, [line.staffMemberId]).map((x) => <option key={x.id} value={x.id}>{x.firstName} {x.lastName ?? ''}</option>)}
              </select>
              <button type="button" aria-label={vi ? `Bỏ ${line.name}` : `Remove ${line.name}`} title={vi ? 'Bỏ dịch vụ này' : 'Remove this service'}
                onClick={() => { const i = (b.addons ?? []).indexOf(line); if (i >= 0) onAction(b.id, 'lines', { removeIndexes: [i], lang: lang2 }); }}
                style={xBtn}>✕</button>
            </>
          ) : (
            <span style={{ color: 'var(--ce2e8f0)', whiteSpace: 'nowrap' }}>👤 {nameOf(line.staffMemberId) ?? primaryTech}</span>
          )}
        </div>
      ))}

      {editable && menu.length > 0 && (
        <select value="" aria-label={vi ? 'Thêm dịch vụ' : 'Add a service'}
          onChange={(e) => { if (e.target.value) onAction(b.id, 'lines', { addServiceIds: [e.target.value], lang: lang2 }); }}
          style={{ ...lineSel, width: '100%', marginTop: 6, color: 'var(--ink-link)', fontWeight: 600 }}>
          <option value="">{vi ? '+ Thêm dịch vụ…' : '+ Add a service…'}</option>
          {menuOptions()}
        </select>
      )}

      {/* rt517c: extras (design level, extensions, add-ons) as real lines with what each adds */}
      {extras.map((x, k) => {
        const isDesign = (x as { kind?: string }).kind === 'design';
        return (
          <div key={`x${k}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 14, borderTop: '1px solid var(--c1f2937)' }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {x.name}
              {isDesign && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: '#f472b6', border: '1px solid rgba(236,72,153,.4)', borderRadius: 6, padding: '1px 5px', verticalAlign: 'middle' }}>{vi ? 'mẫu' : 'design'}</span>}
            </span>
            {lineMeta(x as never) && <span style={metaStyle}>{lineMeta(x as never)}</span>}
            {editable && (
              <button type="button" aria-label={vi ? `Bỏ ${x.name}` : `Remove ${x.name}`} title={vi ? 'Bỏ dòng này' : 'Remove this line'}
                onClick={() => { if (isDesign) { void dropDesign(); return; } const i = (b.addons ?? []).indexOf(x); if (i >= 0) onAction(b.id, 'lines', { removeIndexes: [i], lang: lang2 }); }}
                style={xBtn}>✕</button>
            )}
          </div>
        );
      })}
      {(lines.length > 0 || extras.length > 0) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 0 0', marginTop: 4, borderTop: '1px solid var(--c1f2937)', fontSize: 13, fontWeight: 600 }}>
          <span>{vi ? 'Tổng lịch hẹn' : 'Visit total'}</span>
          <span>{money(b.priceCents ?? 0)}</span>
        </div>
      )}
      {extras.some((x) => (x as { kind?: string }).kind === 'design') && (
        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 4, lineHeight: 1.45 }}>
          {vi ? 'Phí mẫu đang tính ở giá thấp nhất; lúc tính tiền gõ số đã chốt với khách.' : 'The design fee is at the low end; type the agreed amount at checkout.'}
        </div>
      )}
    </div>
  );
}

/**
 * A note the way it was written — line breaks kept. An AI booking's note is
 * two lines (where it came from · phone · technician asked for · group, then
 * what the customer said) and used to be flattened into one grey run.
 */
function NoteBox({ label, text }: { label: string; text: string }) {
  const ai = /^[☎️💬]/u.test(text);
  return (
    <div style={{ padding: '6px 0', fontSize: 14 }}>
      <div style={{ color: 'var(--c94a3b8)', marginBottom: 4 }}>{label}</div>
      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45, padding: '8px 10px', borderRadius: 8, background: ai ? 'rgba(99,102,241,0.10)' : 'var(--c0f172a)', border: `1px solid ${ai ? 'rgba(99,102,241,0.35)' : 'var(--line)'}`, color: 'var(--ce2e8f0)' }}>{text}</div>
    </div>
  );
}

/** rt519: one block of the booking drawer — a small heading, then its rows. */
function DetailSection({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{ borderTop: '1px solid var(--c1f2937)', marginTop: 16, paddingTop: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--c94a3b8)' }}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', fontSize: 14 }}>
      {/* The label never breaks mid-word ("Duratio / n" on a phone); the value wraps instead. */}
      <span style={{ color: 'var(--c94a3b8)', flexShrink: 0, whiteSpace: 'nowrap' }}>{label}</span>
      <span style={{ textAlign: 'right', overflowWrap: 'anywhere', minWidth: 0 }}>{value}</span>
    </div>
  );
}

function StatusBadge({ status, startTime }: { status: string; startTime?: string }) {
  const { lang } = useLang();
  const m = statusBucket(status, startTime);
  return <span style={{ color: m.color, border: `1px solid ${m.color}`, borderRadius: 999, padding: '3px 12px', fontSize: 12, fontWeight: 600 }}>{tr('cal.st' + m.key, lang)}</span>;
}

function fmtTime(d: Date, tz?: string) {
  return d.toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
}

// Salon-timezone-aware day key (YYYY-MM-DD): a booking lands on the salon's
// Booking channel -> {icon, i18n key}. Legacy values (online/web/mobile) still map
// so old rows render sensibly. 'web'/'mobile' were once written into source by a
// bug that has since been fixed to store them in `device` instead.
const SOURCE_META: Record<string, { icon: string; key: string }> = {
  plugin:    { icon: '🌐', key: 'cal.srcPlugin' },
  hosted:    { icon: '🔗', key: 'cal.srcHosted' },
  hotline:   { icon: '📞', key: 'cal.srcHotline' },
  messenger: { icon: '💬', key: 'cal.srcMessenger' },
  admin:     { icon: '🏪', key: 'cal.srcAdmin' },
  walkin:    { icon: '🚶', key: 'cal.srcWalkin' },
  online:    { icon: '🌐', key: 'cal.srcOnline' },
  web:       { icon: '🌐', key: 'cal.srcOnline' },
  mobile:    { icon: '🌐', key: 'cal.srcOnline' },
};
function sourceMeta(src?: string | null) { return src ? (SOURCE_META[src] ?? { icon: '🌐', key: 'cal.srcOnline' }) : null; }
function deviceMeta(dev?: string | null) {
  if (dev === 'mobile') return { icon: '📱', key: 'cal.devMobile' };
  if (dev === 'web') return { icon: '💻', key: 'cal.devWeb' };
  return null;
}

// Compact origin chip for calendar cards. The SOURCE comes from the shared
// resolver (lib/booking-sources) — the same one the month grid, the legend,
// the filter and the detail sheet use. It used to read the raw door
// (`hosted` → "Lumio link") and so contradicted the month view for every
// Google customer who arrived through the Lumio link.
function OriginChip({ b }: { b: Booking; t?: (k: string) => string }) {
  const { lang } = useLang();
  const vi = lang === 'vi';
  const m = srcMetaOf(b);
  const dm = deviceMeta(b.device);
  const devLabel = dm ? (dm.key === 'cal.devMobile' ? (vi ? 'Điện thoại' : 'Phone') : (vi ? 'Máy tính' : 'Computer')) : '';
  return (
    <span title={[vi ? m.labelVi : m.labelEn, devLabel].filter(Boolean).join(' · ')}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 11, fontWeight: 600,
        color: 'var(--ccbd5e1)', background: 'var(--c1e293b)', border: '1px solid var(--c334155)', borderRadius: 999, padding: '1px 7px 1px 3px', whiteSpace: 'nowrap' }}>
      <SourceDot b={b} vi={vi} />
      <span>{vi ? m.labelVi : m.labelEn}</span>
      {dm && <span style={{ opacity: 0.85 }}>{dm.icon}</span>}
    </span>
  );
}

// calendar day regardless of the admin device timezone. Grid cells are built at
// local midnight, so cellKey keys them by their plain calendar Y-M-D to match.
function dayKeyTz(d: Date, tz?: string): string {
  return d.toLocaleDateString('en-CA', tz ? { timeZone: tz } : undefined);
}
function cellKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildMonth(view: Date): (Date | null)[] {
  const year = view.getFullYear(), month = view.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) { const dt = new Date(year, month, d); dt.setHours(0, 0, 0, 0); cells.push(dt); }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const navBtn: React.CSSProperties = {
  padding: '6px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 13, cursor: 'pointer',
};

const navIconBtn: React.CSSProperties = {
  width: 40, height: 40, flexShrink: 0, padding: 0, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 18, cursor: 'pointer',
};

const pickerBtn: React.CSSProperties = {
  padding: '6px 12px', borderRadius: 8, border: '1px solid #4f46e5', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer', minWidth: 128, textAlign: 'center', whiteSpace: 'nowrap',
};

// Zero-size but still rendered, so the browser's native month/date picker
// (input.showPicker()) can anchor to it without showing a visible field.
const hiddenInput: React.CSSProperties = {
  width: 0, height: 0, opacity: 0, pointerEvents: 'none', border: 0, padding: 0, margin: 0, overflow: 'hidden', flex: '0 0 0px',
};
