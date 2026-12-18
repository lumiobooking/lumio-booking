'use client';

/**
 * THE RESTAURANT TILL — tables first.
 *
 * A salon rings up a visit when it ends; a restaurant runs a bill on a table
 * for an hour. So this till opens on the floor: tap a table, say how many
 * guests, add dishes (with their options), send the NEW ones to the kitchen
 * (each prep station gets its own ticket), print the guest check, take the
 * money. A dish the kitchen already has is locked — taking it back needs a
 * reason and, per the restaurant's rule, a manager — because that is where
 * food and money leak. To-go bills, sold-out dishes, merging two tables,
 * splitting a bill and servers who may only ask for payment live here too.
 *
 * Payment goes through the ordinary checkout on the server, so the shift,
 * tenders, the ledger and the reports see a restaurant sale exactly like any
 * other. Every call is tenant-scoped on the server; this screen only renders.
 */

import { cleanQty, QTY_MAX } from '../lib/qty';
import { BankFeedBox } from './settings/BankFeedBox';
import { shortTables, tableNum, tableTitle } from '../lib/table-label';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, ApiError } from '../lib/api';
import { useLiveTopics } from '../lib/useLiveEvents';
import { useAuth, useCan } from '../lib/auth';
import { useLang } from '../lib/i18n';
import { useIsMobile } from '../lib/responsive';
import { tillMethodsFrom, payLabel, type PayMethod } from '../lib/payment-methods';
import { buildReceiptText, receiptCopies, type ReceiptProfile } from '../lib/receipt';
import { controlBlock, discountNote, type SlipFacts } from '../lib/restaurant-slip';
import { GuestPayQr } from './GuestPayQr';
import { PayQrPanel } from './PayQrPanel';
import { MAP_COLORS, TillFloorMap } from './TillFloorMap';
import { SlipPreview } from './SlipPreview';
import { CashShiftPanel, useShiftState } from './CashShiftPanel';
import {
  byTableName, callText, cashQuickAmounts, combinedState, evenShares, lineGroups, manualDiscountCents, minutesOpen, optionsReady, pendingLines, priceWith, ruleState, tillError, timerTone, todayYmd, vietQr, VN_BANKS,
  type BankAccount, type PriceRule, type CheckLine, type CheckView, type FloorCheck, type InvoiceInfo, type OptionGroup, type TableState,
} from '../lib/restaurant-till';
import { floorStats, inFilter, mapBox, qtyByDish, spotTop, todoOrder, type FloorFilter, type Spot } from '../lib/till-floor';
import { tintFor } from '../lib/guest-order';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';

interface Station { key: string; name: string }
interface Settings {
  stations: Station[]; byCategory: Record<string, string>; defaultStation: string; printVoid: boolean; printMove: boolean;
  /** rt351: copies of each kitchen / bar ticket. */
  kitchenCopies?: 1 | 2;
  voidNeedsApproval: boolean; warnMinutes: number; lateMinutes: number; soldOutReset: boolean; cashierUserIds: string[];
  qrOrdering: 'off' | 'confirm' | 'auto'; serviceChargePercent: number; vatPercent: number; vatIncluded: boolean; bank: BankAccount | null;
  /** Event / opening discounts and holiday surcharges by date. */
  priceRules?: PriceRule[];
  /** The hour the business day starts (0–8): a 01:43 bill counts in the night it belongs to. */
  dayStartHour?: number;
}
interface Table { id: string; name: string; seats: number; area: string | null }
/** A table inside a bill that spans several tables (see joinOf on the floor). */
interface JoinInfo { count: number; number: number; primary: boolean; primaryName: string }
interface Floor { currency: string; settings: Settings; canPay: boolean; tables: Table[]; checks: FloorCheck[]; layout?: Record<string, Spot> }
/** The group key of dishes with no category ("Khác"); never a real category name. */
const NO_CAT = '\u0000khac';

interface Dish { id: string; name: string; category: string | null; priceCents: number; /** The price before a sale (Giá gạch); priceCents is what is charged. */ origPriceCents?: number; imageUrl: string | null; station: string; options: OptionGroup[]; soldOut: boolean }
interface FailedJob { id: string; title: string | null; station: string | null; error: string | null; createdAt: string }

const MONEY_LOCALE: Record<string, string> = { USD: 'en-US', CAD: 'en-CA', VND: 'vi-VN', AUD: 'en-AU', GBP: 'en-GB', EUR: 'de-DE' };
function money(cents: number, currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  try {
    const nf = new Intl.NumberFormat(MONEY_LOCALE[code] ?? 'en-US', { style: 'currency', currency: code });
    const zero = nf.resolvedOptions().maximumFractionDigits === 0;
    return nf.format(zero ? cents : cents / 100);
  } catch { return String(cents); }
}
function parseMoney(text: string, currency: string): number {
  const vnd = (currency || '').toUpperCase() === 'VND';
  if (vnd) return Math.max(0, Math.round(Number(String(text).replace(/[^\d]/g, '')) || 0));
  const n = Number(String(text).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
}
const toInput = (cents: number, currency: string) => String((currency || '').toUpperCase() === 'VND' ? cents : cents / 100);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// ---- look --------------------------------------------------------------------
const C = {
  page: 'var(--c0b1120)', panel: 'var(--c0f172a)', raised: 'var(--c1e293b)', line: 'var(--line)', border: 'var(--c334155)',
  text: 'var(--ce2e8f0)', strong: 'var(--cf1f5f9)', muted: 'var(--c94a3b8)',
};
const btn: CSSProperties = { minHeight: 44, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.border}`, background: C.panel, color: C.text, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };
const primary: CSSProperties = { ...btn, border: 'none', background: '#4f46e5', color: '#fff' };
const card: CSSProperties = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 16 };
const field: CSSProperties = { minHeight: 46, borderRadius: 12, border: `1px solid ${C.border}`, padding: '0 12px', background: C.panel, color: C.text, fontSize: 15, fontFamily: 'inherit' };
const chip = (on: boolean): CSSProperties => (on
  ? { minHeight: 40, padding: '0 14px', borderRadius: 999, border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
  : { minHeight: 40, padding: '0 14px', borderRadius: 999, border: `1px solid ${C.border}`, background: C.panel, color: C.text, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' });
const picked = (on: boolean): CSSProperties => (on ? { borderColor: '#4f46e5', borderWidth: 2, background: 'var(--c1e1b4b)', color: 'var(--ce0e7ff)' } : {});

const TILE: Record<TableState, CSSProperties> = {
  free: { background: C.panel, border: `1.5px solid ${C.border}`, color: C.text },
  seated: { background: 'var(--c1e1b4b)', border: '1.5px solid var(--c818cf8)', color: 'var(--ce0e7ff)' },
  ordered: { background: '#4f46e5', border: '1.5px solid #4f46e5', color: '#fff' },
  unsent: { background: 'var(--c451a03)', border: '2px solid #ea580c', color: 'var(--cfde68a)' },
  prebilled: { background: '#0f766e', border: '1.5px solid #0f766e', color: '#fff' },
  askpay: { background: '#be185d', border: '1.5px solid #be185d', color: '#fff' },
  paying: { background: '#0f766e', border: '1.5px dashed #0f766e', color: '#fff' },
  call: { background: '#b45309', border: '2.5px solid #fbbf24', color: '#fff' },
};

function Modal({ title, vi, onClose, children, width = 460 }: { title: string; vi: boolean; onClose: () => void; children: ReactNode; width?: number }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.6)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} style={{ ...card, width: `min(${width}px, 96vw)`, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: `1px solid ${C.line}` }}>
          <b style={{ flex: 1, fontSize: 16, color: C.strong }}>{title}</b>
          <button type="button" aria-label={vi ? 'Đóng' : 'Close'} onClick={onClose} style={{ ...btn, width: 44, padding: 0, fontSize: 18 }}>×</button>
        </div>
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>{children}</div>
      </div>
    </div>, document.body);
}

export function RestaurantTill({ onQuickSale }: { onQuickSale: () => void }) {
  const { token, user } = useAuth();
  const can = useCan();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const L = (v: string, e: string) => (vi ? v : e);
  const mobile = useIsMobile(900);
  // Menu and bill side by side from tablet width up (an iPad held upright is
  // 768–834 px — it used to get the phone's two tabs and lose the bill every
  // time a dish was tapped). Only a phone switches between them.
  const phone = useIsMobile(767);
  const [moreOpen, setMoreOpen] = useState(false);
  // The floor as the room really is (the owner's layout from Tables › Floor map),
  // or the compact grid. Remembered per device; a phone always gets the grid.
  // Tiles by area are the default (calmer, same everywhere); the drawn map stays one tap away.
  const [floorView, setFloorView] = useState<'map' | 'grid'>(() => {
    try { return window.localStorage.getItem('lumio_till_floor_view3') === 'grid' ? 'grid' : 'map'; } catch { return 'map'; }
  });
  const pickView = (v: 'map' | 'grid') => { setFloorView(v); try { window.localStorage.setItem('lumio_till_floor_view3', v); } catch { /* private mode */ } };
  const [floorFilter, setFloorFilter] = useState<FloorFilter>('all');
  // The drawn plan: the table tapped, and its bill for the panel beside the plan.
  const [selId, setSelId] = useState<string | null>(null);
  const [selBill, setSelBill] = useState<CheckView | null>(null);
  // "Thanh toán" from the panel opens the bill, then the pay screen once it has loaded.
  const payAfterOpen = useRef<string | null>(null);
  // The guest check just printed, shown on screen as it came out (and to print again).
  const [slip, setSlip] = useState<{ text: string; checkId: string } | null>(null);
  // A wide screen gets the categories as a side list (many categories wrapped badly as chips).
  const wide = !useIsMobile(1280);
  const billRef = useRef<HTMLElement | null>(null);
  useFitBelow(billRef, !phone);
  const isOwner = user?.role === 'SALON_ADMIN';
  const canVoid = can('pos.void');

  const [floor, setFloor] = useState<Floor | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [check, setCheck] = useState<CheckView | null>(null);
  const [area, setArea] = useState<string>('');
  const [cat, setCat] = useState<string>('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'menu' | 'bill'>('menu');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [taxRate, setTaxRate] = useState(0);
  const [methods, setMethods] = useState<PayMethod[]>(['CASH', 'CARD']);
  const [payInfo, setPayInfo] = useState<Record<string, { instructions?: string; qrUrl?: string }>>({});
  const [profile, setProfile] = useState<ReceiptProfile | null>(null);
  const [failed, setFailed] = useState<FailedJob[]>([]);
  const [openFor, setOpenFor] = useState<Table | null>(null);
  const [choose, setChoose] = useState<FloorCheck[] | null>(null);
  const [optionsFor, setOptionsFor] = useState<Dish | null>(null);
  const [voidLine, setVoidLine] = useState<CheckLine | null>(null);
  const [cutAsk, setCutAsk] = useState<{ line: CheckLine; to: number } | null>(null);
  const [noteLine, setNoteLine] = useState<CheckLine | null>(null);
  const [padLine, setPadLine] = useState<CheckLine | null>(null);
  const [showMove, setShowMove] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  // Joining tables: pick free tables on the floor ("Ghép bàn"), add tables to a
  // bill, or join two tables already eating (button or drag one onto the other).
  const [joinMode, setJoinMode] = useState(false);
  const [joinIds, setJoinIds] = useState<string[]>([]);
  const [joinAsk, setJoinAsk] = useState(false);
  const [showAddTables, setShowAddTables] = useState(false);
  const [mergePick, setMergePick] = useState<{ intoId: string; into: { tables: string; itemCount: number; subtotalCents: number }; from: FloorCheck } | null>(null);
  const [showSplit, setShowSplit] = useState(false);
  const [showVoidCheck, setShowVoidCheck] = useState(false);
  const [showGuests, setShowGuests] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [showPrints, setShowPrints] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSoldOut, setShowSoldOut] = useState(false);
  const [showShift, setShowShift] = useState(false);
  const [unsentAsk, setUnsentAsk] = useState(false);
  const shiftCtl = useShiftState(token);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currency = floor?.currency ?? 'USD';
  const fmt = useCallback((c: number) => money(c, currency), [currency]);
  const say = useCallback((ok: boolean, text: string) => {
    setMsg({ ok, text });
    if (flash.current) clearTimeout(flash.current);
    flash.current = setTimeout(() => setMsg(null), ok ? 2500 : 5000);
  }, []);
  const fail = useCallback((e: unknown) => say(false, tillError(e instanceof ApiError || e instanceof Error ? e.message : String(e), vi)), [say, vi]);

  const loadFloor = useCallback(async () => {
    if (!token) return;
    try {
      const [f, bad] = await Promise.all([
        apiFetch<Floor>('/restaurant/floor', { token }),
        apiFetch<FailedJob[]>('/restaurant/prints/failed', { token }).catch(() => [] as FailedJob[]),
      ]);
      setFloor(f); setFailed(bad);
    } catch (e) { fail(e); }
  }, [token, fail]);
  const loadMenu = useCallback(async () => {
    if (!token) return;
    try { setMenu(await apiFetch<Dish[]>('/restaurant/menu', { token })); } catch (e) { fail(e); }
  }, [token, fail]);
  const loadCheck = useCallback(async (id: string) => {
    if (!token) return;
    try { setCheck(await apiFetch<CheckView>(`/restaurant/checks/${encodeURIComponent(id)}`, { token })); } catch (e) { fail(e); setCheck(null); }
  }, [token, fail]);
  useEffect(() => {
    if (check && payAfterOpen.current === check.id) { payAfterOpen.current = null; startPay(); }
  }, [check]); // eslint-disable-line react-hooks/exhaustive-deps
  // A quiet re-read (the pay screen watching for the bank transfer): a blip never closes the bill.
  const refreshCheck = useCallback(async (id: string) => {
    if (!token) return;
    try { setCheck(await apiFetch<CheckView>(`/restaurant/checks/${encodeURIComponent(id)}`, { token })); } catch { /* keep what is on screen */ }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    void loadFloor();
    void loadMenu();
    apiFetch<{ pos?: { taxRatePercent?: number; resolvedPaymentMethods?: string[]; paymentDetails?: Record<string, { instructions?: string; qrUrl?: string }> } }>('/settings', { token })
      .then((s) => { setTaxRate(Math.max(0, s.pos?.taxRatePercent ?? 0)); setMethods(tillMethodsFrom(s.pos?.resolvedPaymentMethods)); setPayInfo(s.pos?.paymentDetails ?? {}); })
      .catch(() => undefined);
    apiFetch<ReceiptProfile>('/pos/receipt-profile', { token }).then(setProfile).catch(() => undefined);
  }, [token, loadFloor, loadMenu]);

  // Orders › ✏ Sửa bill lands here with ?check=<id>: open that bill straight away, once.
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (!token || openedFromLink.current || typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get('check');
    if (!id) return;
    openedFromLink.current = true;
    void loadCheck(id);
    setTab(phone ? 'bill' : 'menu');
    say(true, sp.get('takeaway') ? L('Bàn cũ đã có khách mới — bill mở lại thành bill mang về. Sửa món rồi bấm Thanh toán.', 'The table has new guests — the bill reopened as takeaway. Fix it, then Pay.') : L('Bill đã mở lại với đủ món. Sửa món rồi bấm Thanh toán.', 'The bill is open again with its dishes. Fix it, then Pay.'));
    try { window.history.replaceState(null, '', window.location.pathname); } catch { /* old browser */ }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // The floor, the open bill and sold-out dishes follow what the other devices do.
  useEffect(() => {
    const t = setInterval(() => {
      setNow(new Date());
      if (check) void loadCheck(check.id); else void loadFloor();
      void loadMenu();
    }, 10000);
    return () => clearInterval(t);
  }, [check, loadCheck, loadFloor, loadMenu]);
  // …and at once when another phone, iPad or the kitchen changes a table or a bill.
  const liveTill = useRef(() => {});
  liveTill.current = () => { if (check) void loadCheck(check.id); else void loadFloor(); };
  useLiveTopics(['restaurant', 'orders', 'payments'], token, () => liveTill.current());

  const checksByTable = useMemo(() => {
    const m = new Map<string, FloorCheck[]>();
    for (const c of floor?.checks ?? []) for (const id of c.tableIds) m.set(id, [...(m.get(id) ?? []), c]);
    return m;
  }, [floor]);
  const takeaways = useMemo(() => (floor?.checks ?? []).filter((c) => c.tableIds.length === 0), [floor]);
  const tablesSorted = useMemo(() => [...(floor?.tables ?? [])].sort(byTableName), [floor]);
  const areas = useMemo(() => [...new Set(tablesSorted.map((t) => t.area || ''))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [tablesSorted]);
  // Dishes with no category are their own group, "Khác". Its key used to be '' — the
  // same as "Tất cả" — so tapping "Khác" showed the whole menu.
  const catOf = (m: { category: string | null }) => m.category?.trim() || NO_CAT;
  const categories = useMemo(() => [...new Set(menu.map(catOf))], [menu]);
  const shownDishes = useMemo(() => {
    const f = fold(q.trim());
    return menu.filter((m) => (!cat || catOf(m) === cat) && (!f || fold(m.name).includes(f)));
  }, [menu, cat, q]);
  const stationName = useCallback((k: string) => floor?.settings.stations.find((s) => s.key === k)?.name ?? k, [floor]);
  // Dishes + the restaurant's service charge; the till's own tax (if any) goes on top, as at checkout.
  const billCents = check?.billCents ?? check?.subtotalCents ?? 0;
  // The till's tax is on the bill before the day's discount, as the server's checkout counts it.
  const promoCents = check?.promo?.cents ?? 0;
  const taxCents = useMemo(() => Math.round(((billCents + promoCents) * taxRate) / 100), [billCents, promoCents, taxRate]);
  const dueCents = billCents + taxCents;
  const canPay = floor?.canPay !== false;

  async function call<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T | null> {
    if (!token) return null;
    setBusy(true);
    try { return await apiFetch<T>(path, { method, token, body }); } catch (e) { fail(e); return null; } finally { setBusy(false); }
  }

  async function openTable(t: Table | null, guests: number) {
    const c = await call<CheckView>('/restaurant/checks', 'POST', t ? { tableIds: [t.id], guests } : { takeaway: true, guests });
    setOpenFor(null);
    if (c) { setCheck(c); setTab('menu'); setQ(''); }
    else void loadFloor();
  }
  function openBill(c: FloorCheck) { setChoose(null); setMoreOpen(false); void loadCheck(c.id); setTab(phone ? 'bill' : 'menu'); setQ(''); }
  async function openTables(ids: string[], guests: number) {
    const c = await call<CheckView>('/restaurant/checks', 'POST', { tableIds: ids, guests });
    setJoinAsk(false); setJoinMode(false); setJoinIds([]);
    if (c) { setCheck(c); setTab('menu'); setQ(''); say(true, L(`Đã mở bàn ghép ${c.tables} — một bill chung.`, `Opened joined tables ${c.tables} — one bill.`)); }
    else void loadFloor();
  }
  async function mergeChecks(intoId: string, from: FloorCheck) {
    const v = await call<CheckView>(`/restaurant/checks/${intoId}/merge`, 'POST', { fromCheckId: from.id });
    setMergePick(null); setShowMerge(false);
    if (v) { setCheck(v); setTab(phone ? 'bill' : 'menu'); say(true, L(`Đã gộp ${from.tables} vào — giờ là bàn ${v.tables}, một bill chung.`, `Joined ${from.tables} — now ${v.tables}, one bill.`)); void loadFloor(); }
  }
  function toggleJoin(t: Table) {
    if (checksByTable.has(t.id)) {
      say(false, L(`Bàn ${t.name} đang có khách. Muốn gộp bàn đang ăn: mở bàn đó → "Gộp bàn đang ăn", hoặc kéo bàn này thả lên bàn kia.`, `${t.name} has guests. To join tables that are eating: open it → "Join a table", or drag it onto the other table.`));
      return;
    }
    if (!joinIds.includes(t.id) && joinIds.length >= 6) { say(false, L('Ghép tối đa 6 bàn.', 'Up to 6 tables.')); return; }
    setJoinIds((ids) => (ids.includes(t.id) ? ids.filter((x) => x !== t.id) : [...ids, t.id]));
  }
  function dropTable(fromId: string, toId: string) {
    const a = checksByTable.get(fromId) ?? [];
    const b = checksByTable.get(toId) ?? [];
    if (a.length !== 1 || b.length !== 1 || a[0].id === b[0].id) return;
    setMergePick({ intoId: b[0].id, into: b[0], from: a[0] });
  }
  function tapTable(t: Table) {
    const cs = checksByTable.get(t.id) ?? [];
    if (cs.length === 1) openBill(cs[0]);
    else if (cs.length > 1) setChoose(cs);
    else setOpenFor(t);
  }
  function backToFloor() { setCheck(null); setMoreOpen(false); void loadFloor(); }

  async function addDish(d: Dish, options?: { groupId: string; choiceIds: string[] }[]) {
    if (!check) return;
    if (d.soldOut) { say(false, L('Món này đã hết.', 'That dish is sold out.')); return; }
    if (!options && d.options.length) { setOptionsFor(d); return; }
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/lines`, 'POST', { menuItemId: d.id, quantity: 1, ...(options ? { options } : {}) });
    if (c) setCheck(c);
  }
  async function setQty(l: CheckLine, n: number, guard?: { reason: string; approvalPin: string }) {
    if (!check) return;
    // rt234: after the guest check was printed, taking a dish off asks why (and a manager's PIN where turned on).
    if (!guard && check.preBilledAt && Math.max(0, n) < l.quantity) { setCutAsk({ line: l, to: Math.max(0, n) }); return; }
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/lines/${l.id}`, 'PATCH', { quantity: Math.max(0, n), ...(guard ? { reason: guard.reason, ...(guard.approvalPin ? { approvalPin: guard.approvalPin } : {}) } : {}) });
    if (c) { setCheck(c); setCutAsk(null); }
  }
  async function saveNote(l: CheckLine, note: string) {
    if (!check) return;
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/lines/${l.id}`, 'PATCH', { note });
    setNoteLine(null);
    if (c) setCheck(c);
  }
  async function send() {
    if (!check) return;
    const r = await call<{ sent: number; stations: string[]; check: CheckView }>(`/restaurant/checks/${check.id}/send`, 'POST');
    if (!r) return;
    setCheck(r.check);
    say(true, r.sent ? L(`Đã báo bếp ${r.sent} món · ${r.stations.map(stationName).join(', ')}`, `Sent ${r.sent} to ${r.stations.map(stationName).join(', ')}`) : L('Không có món mới để báo.', 'Nothing new to send.'));
  }
  async function prebill() {
    if (!check) return;
    const r = await call<{ check: CheckView; text: string }>(`/restaurant/checks/${check.id}/prebill`, 'POST', {});
    if (r) { setCheck(r.check); setSlip({ text: r.text, checkId: r.check.id }); }
  }
  async function reprintSlip(id: string) {
    const r = await call<{ check: CheckView; text: string }>(`/restaurant/checks/${encodeURIComponent(id)}/prebill`, 'POST', {});
    if (r) { setSlip({ text: r.text, checkId: id }); if (check?.id === id) setCheck(r.check); }
  }
  async function askPay() {
    if (!check) return;
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/request-pay`, 'POST');
    if (c) { setCheck(c); say(true, L('Đã báo thu ngân: bàn muốn thanh toán.', 'The cashier has been told this table wants to pay.')); }
  }
  async function fire() {
    if (!check) return;
    const r = await call<{ sent: number; stations: string[]; check: CheckView }>(`/restaurant/checks/${check.id}/send`, 'POST', { held: true });
    if (!r) return;
    setCheck(r.check);
    say(true, r.sent ? L(`Đã gọi ${r.sent} món đang giữ · ${r.stations.map(stationName).join(', ')}`, `Fired ${r.sent} held · ${r.stations.map(stationName).join(', ')}`) : L('Không có món đang giữ.', 'Nothing held.'));
  }
  async function toggleHold(l: CheckLine) {
    if (!check) return;
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/lines/${l.id}/hold`, 'PATCH', { held: !l.held });
    if (c) setCheck(c);
  }
  async function acceptQr(sendNow: boolean) {
    if (!check) return;
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/accept-qr`, 'POST', { send: sendNow });
    if (c) { setCheck(c); say(true, sendNow ? L('Đã nhận món khách gọi và báo bếp.', 'Accepted and sent to the kitchen.') : L('Đã nhận món khách gọi vào bill.', 'Accepted onto the bill.')); }
  }
  async function rejectQr() {
    if (!check) return;
    const c = await call<CheckView>(`/restaurant/checks/${check.id}/reject-qr`, 'POST');
    if (c) { setCheck(c); say(true, L('Đã bỏ các món khách gọi qua QR.', 'QR dishes rejected.')); }
  }
  async function clearCall(id: string) {
    const c = await call<CheckView>(`/restaurant/checks/${id}/clear-call`, 'POST');
    if (c && check?.id === id) setCheck(c);
    if (!check) void loadFloor();
  }
  async function openDrawer() {
    const r = await call<{ ok: boolean }>('/print-jobs/drawer', 'POST', { reason: 'manual' });
    if (r) say(true, L('Đã mở két (được ghi lại người mở).', 'Drawer opened (logged).'));
  }
  function startPay() {
    if (!check) return;
    if ((check.pendingCount ?? 0) > 0) { say(false, tillError('QR_PENDING', vi)); return; }
    if (check.unsentCount + (check.heldCount ?? 0) > 0) { setUnsentAsk(true); return; }
    setShowPay(true);
  }
  async function toggleSoldOut(d: Dish) {
    const m = await call<Dish[]>(`/restaurant/menu/${d.id}/sold-out`, 'POST', { soldOut: !d.soldOut });
    if (m) setMenu(m);
  }

  const shiftPanel = showShift && typeof document !== 'undefined' && createPortal(
    <CashShiftPanel token={token} vi={vi} currency={currency} fmt={fmt} salonName={profile?.shop.name} cashierName={user?.firstName || undefined}
      onState={shiftCtl.setState} onClose={() => setShowShift(false)} onHistory={() => { window.location.href = '/salon/pos/shifts'; }} />, document.body);

  const calls = (floor?.checks ?? []).filter((c) => (c.pendingCount ?? 0) > 0 || c.callReason);

  // ---------------------------------------------------------------- floor ----
  if (!check) {
    const tables = tablesSorted.filter((t) => !area || (t.area || '') === area);
    const groups = areas.filter((g) => tables.some((t) => (t.area || '') === g));
    const SOLID = new Set<TableState>(['ordered', 'prebilled', 'askpay', 'paying', 'call']);
    const stateText = (st: TableState, cs: FloorCheck[]) => {
      const caller = cs.find((c) => (c.pendingCount ?? 0) > 0 || c.callReason);
      const unsent = cs.reduce((n, c) => n + c.unsentCount, 0);
      return st === 'free' ? L('Trống', 'Free')
        : st === 'call' && caller ? ((caller.pendingCount ?? 0) > 0 ? L(`${caller.pendingCount} món QR chờ nhận`, `${caller.pendingCount} QR dishes waiting`) : callText(caller.callReason, vi))
          : st === 'unsent' ? L(`${unsent} món chưa báo bếp`, `${unsent} not sent`)
            : st === 'askpay' ? L('Gọi thanh toán', 'Wants the bill')
              : st === 'seated' ? L('Chưa gọi món', 'No order yet')
                : st === 'prebilled' ? L('Đã in tạm tính', 'Check printed')
                  : st === 'paying' ? L('Đang thanh toán', 'Paying')
                    : L('Đang phục vụ', 'Served');
    };
    // A bill on several tables: the first table (in floor order) carries the bill, the others point to it.
    const joinOf = (tableId: string, cs: FloorCheck[]): JoinInfo | null => {
      if (cs.length !== 1 || cs[0].tableIds.length < 2) return null;
      const mine = tablesSorted.filter((x) => cs[0].tableIds.includes(x.id));
      const primary = mine[0];
      if (!primary) return null;
      return { count: cs[0].tableIds.length, number: cs[0].number, primary: primary.id === tableId, primaryName: primary.name };
    };
    const tile = (key: string, label: string, cs: FloorCheck[], onClick: () => void, seats?: number, place?: CSSProperties, join?: JoinInfo | null) => {
      const st = combinedState(cs);
      // A table that only belongs to another table's joined bill: its own name, "same bill as …", no money.
      if (join && !join.primary) {
        return (
          <button key={key} type="button" onClick={onClick} aria-label={`${label} · ${L(`cùng bill với ${join.primaryName}`, `same bill as ${join.primaryName}`)}`}
            style={{ ...TILE[st], minWidth: 0, overflow: 'hidden', opacity: 0.72, minHeight: phone ? 100 : 114, borderRadius: 16, padding: '11px 13px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'stretch', gap: 6, boxSizing: 'border-box', boxShadow: 'none', ...place }}>
            <b style={{ fontSize: phone ? 18 : 20, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</b>
            <span style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 800, padding: '3px 9px', borderRadius: 999, background: 'rgba(127,127,127,.16)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>🔗 {L(`Ghép ${join.count} bàn`, `${join.count} tables`)} · #{join.number}</span>
            <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>← {L(`cùng bill với ${join.primaryName}`, `same bill as ${join.primaryName}`)}</span>
          </button>
        );
      }
      const first = cs[0];
      const mins = first ? minutesOpen(first.openedAt, now) : 0;
      const tone = first ? timerTone(mins, floor?.settings.warnMinutes, floor?.settings.lateMinutes) : 'ok';
      const total = cs.reduce((n, c) => n + c.subtotalCents, 0);
      const guests = cs.reduce((n, c) => n + c.guests, 0);
      const solid = SOLID.has(st);
      const sub = !first ? L(`${seats ?? 0} ghế`, `${seats ?? 0} seats`)
        : `${guests} ${L('khách', 'guests')}${first.serverName ? ` · ${first.serverName}` : ''}${cs.length > 1 ? ` · ${cs.length} bill` : ''}`;
      const joinChip = join ? `🔗 ${L(`Ghép ${join.count} bàn`, `${join.count} tables`)} · #${join.number}` : null;
      return (
        <button key={key} type="button" onClick={onClick} aria-label={`${label} · ${stateText(st, cs)}`}
          style={{ ...TILE[st], minWidth: 0, overflow: 'hidden', minHeight: phone ? 100 : 114, borderRadius: 16, padding: '11px 13px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'stretch', gap: 6, boxSizing: 'border-box', ...(st === 'free' ? { boxShadow: 'none' } : { boxShadow: '0 2px 8px rgba(15,23,42,.06)' }), ...place }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <b style={{ fontSize: phone ? 18 : 20, lineHeight: 1.1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</b>
            {first && <span style={{ fontSize: 12, fontWeight: 800, padding: '2px 8px', borderRadius: 999, ...(tone === 'late' ? { background: '#b91c1c', color: '#fff' } : tone === 'warn' ? { background: '#f59e0b', color: '#1c1917' } : { background: solid ? 'rgba(255,255,255,.2)' : 'rgba(127,127,127,.14)' }) }}>{mins}′</span>}
          </span>
          <span style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: solid ? 'rgba(255,255,255,.22)' : st === 'free' ? 'rgba(127,127,127,.12)' : 'rgba(127,127,127,.16)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stateText(st, cs)}</span>
          {joinChip && <span style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{joinChip}</span>}
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ opacity: 0.85, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
            {total > 0 && <b style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{fmt(total)}</b>}
          </span>
        </button>
      );
    };
    // What each table needs, for the filters and the "needs you" list.
    const stateOf = (t: { id: string }) => combinedState(checksByTable.get(t.id) ?? []);
    const shownTables = tables.filter((t) => inFilter(stateOf(t), floorFilter));
    const shownGroups = groups.filter((g) => shownTables.some((t) => (t.area || '') === g));
    const counts = {
      all: tables.length,
      busy: tables.filter((t) => inFilter(stateOf(t), 'busy')).length,
      todo: tables.filter((t) => inFilter(stateOf(t), 'todo')).length + takeaways.filter((c) => inFilter(combinedState([c]), 'todo')).length,
      free: tables.filter((t) => inFilter(stateOf(t), 'free')).length,
    };
    const todo = todoOrder((floor?.checks ?? []).map((c) => ({ c, state: combinedState([c]), since: Date.parse(c.callAt ?? c.payRequestedAt ?? c.openedAt) || 0 })));
    const sidePanel = !mobile;
    // The drawn plan: the table tapped, and what to do with it (beside the plan; a sheet on a phone).
    const selTable = selId ? tablesSorted.find((t) => t.id === selId) ?? null : null;
    const selectTable = (id: string) => {
      setSelId(id);
      setSelBill(null);
      const cs = checksByTable.get(id) ?? [];
      if (cs.length === 1 && token) apiFetch<CheckView>(`/restaurant/checks/${encodeURIComponent(cs[0].id)}`, { token }).then(setSelBill).catch(() => undefined);
    };
    const printCheck = async (id: string) => {
      const r = await call<{ check: CheckView; text: string }>(`/restaurant/checks/${encodeURIComponent(id)}/prebill`, 'POST', {});
      if (r) { setSlip({ text: r.text, checkId: id }); void loadFloor(); }
    };
    const tablePanel = (t: Table, sheet = false) => {
      const cs = checksByTable.get(t.id) ?? [];
      const st = combinedState(cs);
      const c0 = cs[0];
      const mins = c0 ? minutesOpen(c0.openedAt, now) : 0;
      const tone = c0 ? timerTone(mins, floor?.settings.warnMinutes, floor?.settings.lateMinutes) : 'ok';
      const col = MAP_COLORS[st];
      const bill = selBill && c0 && selBill.id === c0.id ? selBill : null;
      const lines = (bill?.lines ?? []).filter((l) => l.state !== 'VOID' && l.state !== 'PENDING');
      const soft: CSSProperties = { minHeight: 46, border: 'none', borderRadius: 13, background: C.raised, color: C.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' };
      return (
        <aside aria-label={`${L('Bàn', 'Table')} ${t.name}`} style={{ ...(sheet ? { background: C.panel, borderRadius: '24px 24px 0 0', padding: '10px 18px 24px' } : { flex: '0 0 320px', ...card, padding: 0, position: 'sticky', top: 80, alignSelf: 'flex-start', overflow: 'hidden' }), display: 'flex', flexDirection: 'column', color: C.text }}>
          {sheet && <span aria-hidden style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, background: C.border, marginBottom: 8 }} />}
          <div style={{ padding: sheet ? '0 0 12px' : '16px 16px 12px', borderBottom: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 22, color: C.strong, flex: 1 }}>{tableTitle(cs.length === 1 && c0.tableIds.length > 1 ? c0.tables : t.name, vi)}</b>
              {c0 && <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: '3px 9px', ...(tone === 'late' ? { background: '#dc2626', color: '#fff' } : tone === 'warn' ? { background: '#fef3c7', color: '#92400e' } : { background: C.raised, color: C.muted }) }}>{mins}′</span>}
              <button type="button" aria-label={L('Đóng', 'Close')} onClick={() => setSelId(null)} style={{ ...btn, width: 40, minHeight: 40, padding: 0, fontSize: 18 }}>×</button>
            </div>
            <span style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 800, borderRadius: 999, padding: '3px 10px', background: col.fill, color: col.text, border: `1.5px solid ${col.line}` }}>{stateText(st, cs)}</span>
            <span style={{ fontSize: 13, color: C.muted }}>
              {[t.area || null, c0 ? `${cs.reduce((n, c) => n + c.guests, 0)} ${L('khách', 'guests')}` : L(`${t.seats} ghế`, `${t.seats} seats`), c0?.serverName ?? null, c0 ? `Bill #${c0.number}` : null].filter(Boolean).join(' · ')}
            </span>
          </div>
          {!c0 && (
            <div style={{ padding: sheet ? '14px 0 0' : 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{L('Mở bàn — bao nhiêu khách?', 'Open the table — how many guests?')}</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
                {Array.from({ length: Math.max(8, Math.min(12, t.seats + 2)) }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" disabled={busy} onClick={() => { setSelId(null); void openTable(t, n); }} style={{ ...btn, minHeight: 50, fontSize: 16, ...(n === t.seats ? { borderColor: '#4f46e5', color: '#4f46e5' } : {}) }}>{n}</button>
                ))}
              </div>
            </div>
          )}
          {cs.length > 1 && (
            <div style={{ padding: sheet ? '12px 0 0' : 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {cs.map((c) => (
                <button key={c.id} type="button" onClick={() => { setSelId(null); openBill(c); }} style={{ ...btn, minHeight: 52, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Bill #{c.number} · {c.itemCount} {L('món', 'items')}</span><b>{fmt(c.subtotalCents)}</b>
                </button>
              ))}
            </div>
          )}
          {cs.length === 1 && (
            <>
              <div style={{ padding: sheet ? '8px 0' : '6px 16px', fontVariantNumeric: 'tabular-nums' }}>
                {!bill && <span style={{ display: 'block', padding: '10px 0', fontSize: 13, color: C.muted }}>{L('Đang tải món…', 'Loading…')}</span>}
                {bill && lines.length === 0 && <span style={{ display: 'block', padding: '10px 0', fontSize: 13, color: C.muted }}>{L('Chưa gọi món nào.', 'Nothing ordered yet.')}</span>}
                {lines.slice(0, 6).map((l) => (
                  <div key={l.id} style={{ display: 'flex', gap: 8, padding: '9px 0', borderBottom: `1px solid ${C.line}`, fontSize: 14 }}>
                    <b style={{ width: 24, color: C.muted }}>{l.quantity}</b>
                    <span style={{ flex: 1, minWidth: 0 }}>{l.name}{l.state === 'UNSENT' && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 800, color: '#ea580c' }}>{L('chưa báo', 'new')}</span>}</span>
                    <b>{fmt(l.quantity * l.unitPriceCents)}</b>
                  </div>
                ))}
                {lines.length > 6 && <span style={{ display: 'block', padding: '8px 0', fontSize: 13, color: C.muted }}>{L(`+ ${lines.length - 6} món nữa`, `+ ${lines.length - 6} more`)}</span>}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 10 }}>
                  <span style={{ color: C.muted }}>{L('Tổng', 'Total')}</span>
                  <b style={{ fontSize: 22, color: C.strong }}>{fmt(c0.subtotalCents)}</b>
                </div>
              </div>
              <div style={{ padding: sheet ? '10px 0 0' : '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 8, borderTop: sheet ? 'none' : `1px solid ${C.line}` }}>
                {c0.callReason && <button type="button" disabled={busy} onClick={() => void clearCall(c0.id)} style={{ ...btn, minHeight: 44 }}>{L('Đã xem lời gọi', 'Seen the call')}</button>}
                {canPay && c0.itemCount > 0 && (
                  <button type="button" disabled={busy} onClick={() => { payAfterOpen.current = c0.id; setSelId(null); openBill(c0); }} style={{ ...primary, minHeight: 52, fontSize: 16 }}>{L('Thanh toán', 'Take payment')} · {fmt(c0.subtotalCents)}</button>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
                  <button type="button" onClick={() => { setSelId(null); openBill(c0); }} style={soft}>{c0.unsentCount > 0 ? L('Mở bill · báo bếp', 'Open · send') : L('Gọi thêm món', 'Add dishes')}</button>
                  <button type="button" disabled={busy || c0.itemCount === 0} onClick={() => void printCheck(c0.id)} style={soft}>{L('In tạm tính', 'Print check')}</button>
                </div>
              </div>
            </>
          )}
        </aside>
      );
    };
    const stats = floor ? floorStats(floor.tables.length, floor.checks) : null;
    const todoPanel = (
      <aside aria-label={L('Cần xử lý', 'Needs you')} style={{ flex: '0 0 280px', ...card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, position: 'sticky', top: 80, alignSelf: 'flex-start', maxHeight: 'calc(100vh - 100px)', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <b style={{ fontSize: 15, color: C.strong }}>{L('Cần xử lý', 'Needs you')}</b>
          {todo.length > 0 && <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', background: '#be185d', borderRadius: 999, padding: '2px 9px' }}>{todo.length}</span>}
        </div>
        {todo.length === 0 && <span style={{ fontSize: 13, color: C.muted }}>{L('Không có bàn nào cần làm gì lúc này.', 'Nothing waiting right now.')}</span>}
        {todo.map(({ c, state }) => (
          <div key={c.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 14, border: `1px solid ${C.line}` }}>
            <button type="button" onClick={() => openBill(c)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 0, border: 'none', background: 'transparent', color: C.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              <span title={c.tables} style={{ ...TILE[state], minWidth: 42, maxWidth: 110, height: 42, padding: '0 8px', boxSizing: 'border-box', borderRadius: 12, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.takeaway ? L('MV', 'TG') : c.tableIds.length > 1 ? `🔗 ${tableNum(tablesSorted.find((x) => c.tableIds.includes(x.id))?.name ?? '')} +${c.tableIds.length - 1}` : shortTables(c.tables)}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <b style={{ fontSize: 14 }}>{stateText(state, [c])}</b>
                <span style={{ fontSize: 12, color: C.muted }}>{fmt(c.subtotalCents)}{c.callAt || c.payRequestedAt ? ` · ${minutesOpen(c.callAt ?? c.payRequestedAt ?? c.openedAt, now)}′` : ''}</span>
              </span>
              <span aria-hidden style={{ color: C.muted, fontSize: 18 }}>›</span>
            </button>
            {c.callReason && <button type="button" disabled={busy} onClick={() => void clearCall(c.id)} style={{ ...btn, minHeight: 36 }}>{L('Đã xem', 'Seen')}</button>}
          </div>
        ))}
      </aside>
    );
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, color: C.text }}>
        <TillHeader vi={vi} cashier={user?.firstName ?? ''} shiftOpen={!!shiftCtl.state?.shift} failed={failed.length} canPay={canPay} compact={phone}
          busyTables={(floor?.checks ?? []).length}
          onShift={() => setShowShift(true)} onPrints={() => setShowPrints(true)} onTakeaway={() => void openTable(null, 1)} onRetail={onQuickSale}
          onSoldOut={() => setShowSoldOut(true)} onSettings={isOwner ? () => setShowSettings(true) : undefined} onDrawer={() => void openDrawer()} />
        {msg && <Toast {...msg} />}
        {slip && <SlipPreview text={slip.text} vi={vi} onClose={() => setSlip(null)} onReprint={() => void reprintSlip(slip.checkId)} />}
        {calls.length > 0 && !sidePanel && (
          <div role="alert" style={{ ...card, padding: 10, border: '2px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {calls.map((c) => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ flex: '1 1 220px', minWidth: 0, color: C.strong }}>
                  {c.takeaway ? c.tables : tableTitle(c.tables, vi)} · {(c.pendingCount ?? 0) > 0 ? L(`${c.pendingCount} món khách gọi qua QR, chờ xác nhận`, `${c.pendingCount} dishes ordered by QR, waiting`) : callText(c.callReason, vi)}
                  {c.callAt ? <span style={{ color: C.muted, fontWeight: 600 }}> · {minutesOpen(c.callAt, now)}′</span> : null}
                </b>
                {c.callReason && <button type="button" disabled={busy} onClick={() => void clearCall(c.id)} style={btn}>{L('Đã xem', 'Seen')}</button>}
                <button type="button" onClick={() => openBill(c)} style={primary}>{L('Mở bill', 'Open bill')}</button>
              </div>
            ))}
          </div>
        )}
        {floor && floor.tables.length > 0 && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: phone ? 'nowrap' : 'wrap', overflowX: phone ? 'auto' : undefined, scrollbarWidth: 'none' }}>
            {([['all', L('Tất cả', 'All')], ['busy', L('Có khách', 'Seated')], ['todo', L('Cần xử lý', 'Needs you')], ['free', L('Trống', 'Free')]] as [FloorFilter, string][]).map(([k, label]) => {
              const on = floorFilter === k;
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => setFloorFilter(k)}
                  style={{ minHeight: 38, padding: '0 12px', flexShrink: 0, borderRadius: 999, border: `1px solid ${on ? C.strong : C.border}`, background: on ? C.strong : C.panel, color: on ? C.panel : C.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  {label}
                  <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: '1px 7px', background: k === 'todo' && counts.todo > 0 ? '#be185d' : on ? 'rgba(127,127,127,.35)' : C.raised, color: k === 'todo' && counts.todo > 0 ? '#fff' : on ? C.panel : C.muted }}>{counts[k]}</span>
                </button>
              );
            })}
            {/* Areas: one compact picker instead of a second row of chips (the tables are already grouped by area). */}
            {areas.filter(Boolean).length > 1 && (
              <select value={area} onChange={(e) => setArea(e.target.value)} aria-label={L('Khu vực', 'Area')}
                style={{ minHeight: 38, flexShrink: 0, padding: '0 10px', borderRadius: 999, border: `1px solid ${area ? '#4f46e5' : C.border}`, background: C.panel, color: area ? '#4f46e5' : C.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 700 }}>
                <option value="">{L('Mọi khu', 'All areas')}</option>
                {areas.filter(Boolean).map((a0) => <option key={a0} value={a0}>{a0}</option>)}
              </select>
            )}
            {!phone && stats && (
              <span style={{ marginLeft: 'auto', fontSize: 13, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>
                <b style={{ color: C.strong }}>{stats.busyTables}/{stats.tables}</b> {L('bàn', 'tables')} · <b style={{ color: C.strong }}>{stats.guests}</b> {L('khách', 'guests')} · <b style={{ color: C.strong }}>{fmt(stats.openCents)}</b> {L('đang mở', 'open')}
              </span>
            )}
            <button type="button" aria-pressed={joinMode} onClick={() => { setJoinMode((v) => !v); setJoinIds([]); setSelId(null); }}
              style={{ minHeight: 38, padding: '0 13px', flexShrink: 0, borderRadius: 999, border: `1.5px solid ${joinMode ? '#4f46e5' : C.border}`, background: joinMode ? '#4f46e5' : C.panel, color: joinMode ? '#fff' : C.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
              🔗 {joinMode ? L('Đang chọn bàn ghép…', 'Picking tables…') : L('Ghép bàn', 'Join tables')}
            </button>
            {floor && (
              <div role="group" aria-label={L('Kiểu xem', 'View')} style={{ display: 'flex', flexShrink: 0, gap: 2, padding: 3, borderRadius: 11, border: `1px solid ${C.border}`, background: C.panel, marginLeft: stats ? 0 : 'auto' }}>
                {(['map', 'grid'] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={floorView === v} onClick={() => pickView(v)}
                    style={{ minHeight: 32, padding: '0 11px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0, background: floorView === v ? '#4f46e5' : 'transparent', color: floorView === v ? '#fff' : C.text }}>
                    {v === 'map' ? L('Sơ đồ', 'Map') : L('Theo khu', 'By area')}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {phone && stats && stats.busyTables > 0 && (
          <span style={{ fontSize: 13, color: C.muted, fontVariantNumeric: 'tabular-nums' }}>{stats.busyTables}/{stats.tables} {L('bàn', 'tables')} · {stats.guests} {L('khách', 'guests')} · {fmt(stats.openCents)}</span>
        )}
        {!floor && <p style={{ color: C.muted }}>{L('Đang tải sơ đồ bàn…', 'Loading tables…')}</p>}
        {floor && floor.tables.length === 0 && (
          <div style={{ ...card, padding: 20 }}>
            <b>{L('Chưa có bàn nào.', 'No tables yet.')}</b>
            <p style={{ margin: '6px 0 0', color: C.muted }}>{L('Thêm bàn ở mục Bàn, rồi quay lại đây để gọi món.', 'Add tables under Tables, then come back to take orders.')} <a href="/salon/tables">{L('Mở mục Bàn', 'Open Tables')}</a></p>
          </div>
        )}
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {takeaways.filter((c) => inFilter(combinedState([c]), floorFilter)).length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', color: C.muted }}>{L('MANG VỀ', 'TO GO')}</div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 150 : 172}px, 1fr))`, gap: 10 }}>
                  {takeaways.filter((c) => inFilter(combinedState([c]), floorFilter)).map((c) => tile(c.id, c.tables, [c], () => openBill(c)))}
                </div>
              </section>
            )}
            {floorView === 'map' && floor && floor.tables.length > 0 && (
              <TillFloorMap tables={tablesSorted} layout={floor.layout} selectedId={selId} phone={phone} vi={vi}
                onSelect={(t) => (joinMode ? toggleJoin(t) : selectTable(t.id))}
                canDrag={(t) => !joinMode && (checksByTable.get(t.id) ?? []).length === 1}
                onDropOn={dropTable}
                view={(t) => {
                  const cs = checksByTable.get(t.id) ?? [];
                  const st = combinedState(cs);
                  const mins = cs[0] ? minutesOpen(cs[0].openedAt, now) : 0;
                  const unsent = cs.reduce((n, c) => n + c.unsentCount, 0);
                  return {
                    state: st,
                    label: t.name,
                    sub: (() => { const j = joinOf(t.id, cs); return j && !j.primary ? `🔗 ${L('cùng', 'with')} ${tableNum(j.primaryName)}` : null; })() ?? (!cs.length ? L(`${t.seats} ghế`, `${t.seats} seats`) : st === 'unsent' ? L(`${unsent} món · ${mins}′`, `${unsent} new · ${mins}′`) : `${mins}′`),
                    dim: !inFilter(st, floorFilter) || (!!area && (t.area || '') !== area),
                    picked: joinIds.includes(t.id),
                    joined: cs.length === 1 && cs[0].tableIds.length > 1,
                  };
                }}
                footer={isOwner ? <a href="/salon/tables?view=map" style={{ position: 'absolute', right: 16, bottom: 10, fontSize: 12, fontWeight: 700, color: '#64748b' }}>{L('Sắp xếp sơ đồ bàn ›', 'Arrange the floor ›')}</a> : null} />
            )}
            {floorView === 'grid' && shownGroups.map((g) => (
              <section key={g || '_'} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {groups.length > 1 && <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.08em', color: C.muted }}>{(g || L('Khác', 'Other')).toUpperCase()}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 150 : 172}px, 1fr))`, gap: 10 }}>
                  {shownTables.filter((t) => (t.area || '') === g).map((t) => {
                    const cs = checksByTable.get(t.id) ?? [];
                    const label = t.name;
                    const join = joinOf(t.id, cs);
                    const picked = joinIds.includes(t.id);
                    const drag = !joinMode && cs.length === 1;
                    return (
                      <div key={t.id} draggable={drag}
                        onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }}
                        onDragOver={(e) => { if (cs.length === 1) e.preventDefault(); }}
                        onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (from && from !== t.id) dropTable(from, t.id); }}
                        style={{ position: 'relative', display: 'grid', minWidth: 0, borderRadius: 16, ...(picked ? { outline: '3px solid #4f46e5', outlineOffset: 2 } : {}) }}>
                        {tile(t.id, label, cs, () => (joinMode ? toggleJoin(t) : tapTable(t)), t.seats, undefined, join)}
                        {picked && <span aria-hidden style={{ position: 'absolute', top: -9, right: -9, width: 26, height: 26, borderRadius: '50%', background: '#4f46e5', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, boxShadow: '0 0 0 3px #fff' }}>✓</span>}
                        {cs.length === 1 && cs[0].tableIds.length > 1 && <span aria-hidden title={L('Bàn ghép', 'Joined tables')} style={{ position: 'absolute', top: -9, left: -9, width: 24, height: 24, borderRadius: 12, background: '#0f766e', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13, boxShadow: '0 0 0 3px #fff' }}>🔗</span>}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {floor && floor.tables.length > 0 && shownTables.length === 0 && floorFilter !== 'all' && (
              <div style={{ ...card, padding: 16, color: C.muted }}>{L('Không có bàn nào ở mục này.', 'No tables here.')}</div>
            )}
          </div>
          {sidePanel && floor && floor.tables.length > 0 && (floorView === 'map' && selTable ? tablePanel(selTable) : todoPanel)}
        {phone && floorView === 'map' && selTable && typeof document !== 'undefined' && createPortal(
          <div onClick={() => setSelId(null)} style={{ position: 'fixed', inset: 0, zIndex: 250, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'flex-end' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxHeight: '86vh', overflowY: 'auto' }}>{tablePanel(selTable, true)}</div>
          </div>, document.body)}
        </div>
        {joinMode && (() => {
          const picked = joinIds.map((id) => tablesSorted.find((t) => t.id === id)).filter((t): t is Table => !!t);
          const seats = picked.reduce((n, t) => n + t.seats, 0);
          return (
            <div role="region" aria-label={L('Ghép bàn', 'Join tables')} style={{ position: 'sticky', bottom: 10, zIndex: 30, ...card, padding: '12px 14px', border: '2px solid #4f46e5', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b style={{ fontSize: 16, color: C.strong }}>{picked.length ? `🔗 ${L('Bàn', 'Tables')} ${picked.map((t) => t.name.replace(/^(Bàn|Table)\s*/i, '')).join(' + ')}` : L('Chạm vào các bàn TRỐNG muốn ghép', 'Tap the FREE tables to join')}</b>
                <span style={{ fontSize: 12, color: C.muted }}>{picked.length ? L(`${picked.length} bàn · ${seats} ghế · một bill chung`, `${picked.length} tables · ${seats} seats · one bill`) : L('Chọn 2–6 bàn. Bàn đang có khách: kéo thả lên bàn kia để gộp.', 'Pick 2–6 tables. Tables with guests: drag one onto the other to join.')}</span>
              </span>
              <button type="button" onClick={() => { setJoinMode(false); setJoinIds([]); }} style={{ ...btn, minHeight: 48 }}>{L('Thôi', 'Cancel')}</button>
              <button type="button" disabled={picked.length < 2 || busy} onClick={() => setJoinAsk(true)} style={{ ...primary, minHeight: 48, fontSize: 15, opacity: picked.length < 2 ? 0.5 : 1 }}>{L('Mở bàn ghép', 'Open joined tables')}{picked.length >= 2 ? ` (${picked.length})` : ''}</button>
            </div>
          );
        })()}
        {joinAsk && (() => {
          const seats = joinIds.reduce((n, id) => n + (tablesSorted.find((t) => t.id === id)?.seats ?? 0), 0);
          return (
            <Modal vi={vi} title={L('Bàn ghép — bao nhiêu khách?', 'Joined tables — how many guests?')} onClose={() => setJoinAsk(false)}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0,1fr))', gap: 8 }}>
                {Array.from({ length: Math.min(40, Math.max(10, seats + 4)) }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" disabled={busy} onClick={() => void openTables(joinIds, n)} style={{ ...btn, minHeight: 50, fontSize: 16, ...(n === seats ? { borderColor: '#4f46e5', color: '#4f46e5' } : {}) }}>{n}</button>
                ))}
              </div>
            </Modal>
          );
        })()}
        {mergePick && <MergeConfirm vi={vi} fmt={fmt} busy={busy} into={mergePick.into} from={mergePick.from} onClose={() => setMergePick(null)} onConfirm={() => void mergeChecks(mergePick.intoId, mergePick.from)} />}
        {openFor && (
          <Modal vi={vi} title={L(`Mở bàn ${openFor.name}`, `Open ${openFor.name}`)} onClose={() => setOpenFor(null)}>
            <span style={{ color: C.muted }}>{L('Bao nhiêu khách?', 'How many guests?')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
              {Array.from({ length: Math.max(8, Math.min(16, openFor.seats + 2)) }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" disabled={busy} onClick={() => void openTable(openFor, n)} style={{ ...btn, minHeight: 52, fontSize: 16, ...(n === openFor.seats ? { borderColor: '#4f46e5' } : {}) }}>{n}</button>
              ))}
            </div>
          </Modal>
        )}
        {choose && (
          <Modal vi={vi} title={L('Bàn này có nhiều bill', 'This table has several bills')} onClose={() => setChoose(null)}>
            {choose.map((c) => (
              <button key={c.id} type="button" onClick={() => openBill(c)} style={{ ...btn, minHeight: 56, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Bill #{c.number} · {c.itemCount} {L('món', 'items')}</span><b>{fmt(c.subtotalCents)}</b>
              </button>
            ))}
          </Modal>
        )}
        {showSoldOut && <SoldOutModal vi={vi} menu={menu} busy={busy} onToggle={(d) => void toggleSoldOut(d)} onClose={() => setShowSoldOut(false)} />}
        {showPrints && <PrintsModal vi={vi} jobs={failed} onClose={() => setShowPrints(false)} onRetry={async (id) => { await call(`/restaurant/prints/${id}/retry`, 'POST'); void loadFloor(); }} />}
        {showSettings && floor && <SettingsModal vi={vi} token={token} settings={floor.settings} categories={categories} onClose={() => setShowSettings(false)} onSaved={() => { setShowSettings(false); void loadFloor(); void loadMenu(); }} />}
        {shiftPanel}
      </div>
    );
  }

  // ---------------------------------------------------------------- order ----
  const groups = lineGroups(check.lines);
  const unsent = check.unsentCount;
  const held = check.heldCount ?? 0;
  const pending = pendingLines(check.lines);
  const bankPaid = check.bankPaidCents ?? 0;
  const row = (label: ReactNode, value: string, style?: CSSProperties) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', color: C.muted, ...style }}><span>{label}</span><span>{value}</span></div>
  );
  const otherBills = (floor?.checks ?? []).filter((c) => c.id !== check.id && c.status === 'OPEN');
  const lineText = (l: CheckLine) => [...(l.options ?? []), ...(l.note ? [l.note] : [])].join(' · ');
  // How many of each dish this bill already has: the dish card says "×2".
  const billQty = qtyByDish(check.lines);
  // Photos on the dish cards once the menu has any (a menu with none keeps the compact cards).
  const showPhotos = menu.some((m) => !!m.imageUrl);
  // Prices in the list without the currency sign for the đồng (the total keeps it): less to read.
  const priceText = (c: number) => (currency === 'VND' ? fmt(c).replace(/\s*[₫đ]\s*/g, '').trim() : fmt(c));
  // "All" with no search: one block per category in the menu's order; otherwise one block.
  const menuSections = !cat && !q.trim() && categories.length > 1
    ? categories.map((c0) => ({ key: c0, title: c0 === NO_CAT ? L('Khác', 'Other') : c0, items: shownDishes.filter((m) => catOf(m) === c0) })).filter((x) => x.items.length)
    : [{ key: 'one', title: '', items: shownDishes }];
  const menuPane = (
    <section aria-label={L('Thực đơn', 'Menu')} style={{ flex: phone ? '1 1 100%' : '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 14px', ...card, borderRadius: 14 }}>
        <span style={{ position: 'absolute', left: -9999 }}>{L('Tìm món', 'Search dishes')}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Tìm món (gõ “pho”, “bia”…)', 'Search dishes')} style={{ flex: 1, border: 0, outline: 0, background: 'transparent', color: C.text, fontSize: 15, fontFamily: 'inherit' }} />
      </label>
      {!wide && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          <button type="button" onClick={() => setCat('')} style={chip(!cat)}>{L('Tất cả', 'All')}</button>
          {categories.map((c0) => <button key={c0} type="button" onClick={() => setCat(c0)} style={chip(cat === c0)}>{c0 === NO_CAT ? L('Khác', 'Other') : c0}</button>)}
        </div>
      )}
      {menu.length === 0 && <div style={{ ...card, padding: 16 }}>{L('Chưa có món nào trong thực đơn.', 'The menu is empty.')} <a href="/salon/menu">{L('Thêm món', 'Add dishes')}</a></div>}
      {showPhotos ? (
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${mobile ? 140 : 160}px, 1fr))`, gap: 8 }}>
          {shownDishes.map((d) => {
            const inBill = billQty.get(d.id) ?? 0;
            const tint = tintFor(d.name);
            return (
            <button key={d.id} type="button" disabled={busy || d.soldOut} onClick={() => void addDish(d)} aria-label={`${d.name}${inBill ? ` · ${inBill}` : ''}`}
              style={{ minHeight: 92, borderRadius: 16, border: inBill ? '2px solid #4f46e5' : d.soldOut ? `1px dashed ${C.border}` : `1px solid ${C.line}`, background: d.soldOut ? C.raised : C.panel, color: d.soldOut ? C.muted : C.text, textAlign: 'left', padding: 0, overflow: 'hidden', cursor: d.soldOut ? 'not-allowed' : 'pointer', fontFamily: 'inherit', display: 'flex', flexDirection: 'column', gap: 0, position: 'relative' }}>
              {showPhotos && (d.imageUrl
                ? <img src={d.imageUrl} alt="" loading="lazy" style={{ width: '100%', height: 78, objectFit: 'cover', display: 'block', opacity: d.soldOut ? 0.5 : 1 }} />
                : <span aria-hidden style={{ width: '100%', height: 78, background: tint.bg, color: tint.fg, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 26, opacity: d.soldOut ? 0.5 : 1 }}>{(d.name.trim()[0] ?? '·').toUpperCase()}</span>)}
              {inBill > 0 && <span style={{ position: 'absolute', top: 6, right: 6, minWidth: 26, height: 26, padding: '0 7px', boxSizing: 'border-box', borderRadius: 999, background: '#4f46e5', color: '#fff', fontWeight: 800, fontSize: 13, display: 'grid', placeItems: 'center', boxShadow: '0 2px 6px rgba(15,23,42,.25)' }}>×{inBill}</span>}
              <span style={{ padding: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 6, flex: 1, width: '100%', boxSizing: 'border-box' }}>
              <b style={{ fontSize: 14, lineHeight: 1.3, textDecoration: d.soldOut ? 'line-through' : undefined }}>{d.name}</b>
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                {d.soldOut
                  ? <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-bad)' }}>{L('HẾT MÓN', 'SOLD OUT')}</span>
                  : <span style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>{d.options.length ? L('Tuỳ chọn', 'Options') : ''}</span>}
                <b style={{ fontSize: 14 }}>{d.origPriceCents ? <s style={{ color: C.muted, fontWeight: 500, marginRight: 4 }}>{fmt(d.origPriceCents)}</s> : null}{fmt(d.priceCents)}</b>
              </span>
              </span>
            </button>
            );
          })}
        </div>
      ) : (
        // No photos: a calm list, like a printed menu — name left, price right,
        // one white block per category, no boxes around every dish.
        menuSections.map((sec) => (
          <div key={sec.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sec.title && (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '6px 4px 0' }}>
                <b style={{ fontSize: 16, color: C.strong }}>{sec.title}</b>
                <span style={{ fontSize: 12, color: C.muted }}>{sec.items.length} {L('món', 'dishes')}</span>
              </div>
            )}
            <div style={{ ...card, borderRadius: 16, padding: '0 14px', display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${mobile ? 240 : 280}px, 1fr))`, columnGap: 28 }}>
              {sec.items.map((d) => {
                const inBill = billQty.get(d.id) ?? 0;
                return (
                  <button key={d.id} type="button" disabled={busy || d.soldOut} onClick={() => void addDish(d)} aria-label={`${d.name} · ${fmt(d.priceCents)}${inBill ? ` · ${L('đã gọi', 'in bill')} ${inBill}` : ''}`}
                    style={{ minHeight: 56, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 2px', border: 'none', borderBottom: `1px solid ${C.line}`, background: 'transparent', color: d.soldOut ? C.muted : C.text, textAlign: 'left', fontFamily: 'inherit', cursor: d.soldOut ? 'not-allowed' : 'pointer', fontVariantNumeric: 'tabular-nums' }}>
                    {inBill > 0 && <span style={{ minWidth: 24, height: 24, padding: '0 6px', boxSizing: 'border-box', borderRadius: 999, background: '#4f46e5', color: '#fff', fontSize: 12, fontWeight: 800, display: 'grid', placeItems: 'center', flexShrink: 0 }}>{inBill}</span>}
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 15, fontWeight: inBill ? 700 : 600, lineHeight: 1.35, textDecoration: d.soldOut ? 'line-through' : undefined }}>{d.name}</span>
                      {(d.soldOut || d.options.length > 0) && <span style={{ fontSize: 12, fontWeight: 700, color: d.soldOut ? 'var(--ink-bad)' : C.muted }}>{d.soldOut ? L('Hết món', 'Sold out') : L('Có tuỳ chọn', 'Has options')}</span>}
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', color: d.soldOut ? C.muted : C.strong }}>{d.origPriceCents ? <s style={{ fontSize: 12, color: C.muted, fontWeight: 500, marginRight: 4 }}>{priceText(d.origPriceCents)}</s> : null}{priceText(d.priceCents)}</span>
                    {mobile && !d.soldOut && <span aria-hidden style={{ width: 32, height: 32, borderRadius: '50%', background: inBill ? '#4f46e5' : 'var(--c1e1b4b)', color: inBill ? '#fff' : '#818cf8', display: 'grid', placeItems: 'center', fontSize: 18, fontWeight: 700, flexShrink: 0 }}>+</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))
      )}
    </section>
  );
  // The categories as a side list on a wide screen, the dishes beside them.
  const catNav = wide && categories.length > 1 ? (
    <nav aria-label={L('Danh mục', 'Categories')} style={{ flex: '0 0 190px', ...card, padding: 6, display: 'flex', flexDirection: 'column', gap: 2, position: 'sticky', top: 80, alignSelf: 'flex-start', maxHeight: 'calc(100vh - 100px)', overflowY: 'auto' }}>
      {[{ k: '', name: L('Tất cả', 'All'), n: menu.length }, ...categories.map((c0) => ({ k: c0, name: c0 === NO_CAT ? L('Khác', 'Other') : c0, n: menu.filter((m) => catOf(m) === c0).length }))].map((x) => (
        <button key={x.k || '_all'} type="button" onClick={() => setCat(x.k)} aria-pressed={cat === x.k}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '0 10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', fontSize: 14, fontWeight: cat === x.k ? 800 : 600, background: cat === x.k ? 'var(--c1e1b4b)' : 'transparent', color: cat === x.k ? 'var(--ce0e7ff)' : C.text }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
          <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: '1px 8px', background: cat === x.k ? '#4f46e5' : C.raised, color: cat === x.k ? '#fff' : C.muted }}>{x.n}</span>
        </button>
      ))}
    </nav>
  ) : null;

  const billPane = (
    <aside ref={billRef} aria-label="Bill" style={{
      flex: phone ? '1 1 100%' : `0 0 ${mobile ? 340 : 380}px`, minWidth: 0, ...card, display: 'flex', flexDirection: 'column',
      // Tablet and desktop: a long order scrolls inside the bill and the total
      // and buttons stay on screen — the height is fitted to what is left of the
      // window below the bill (useFitBelow), so on an iPad the Pay button is no
      // longer cut off at the bottom edge.
      ...(phone ? {} : { position: 'sticky', top: 80, alignSelf: 'flex-start' }),
    }}>
      <div style={{ padding: '12px 14px', borderBottom: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 12, letterSpacing: '.06em', color: C.muted }}>BILL #{check.number} · {check.itemCount} {L('MÓN', 'ITEMS')}</b>
        {check.changedAfterPrebill && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-warn)' }}>{L('Sửa sau tạm tính', 'Changed after check printed')}</span>}
        {check.payRequestedAt && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-bad)' }}>{L('Khách gọi thanh toán', 'Wants to pay')}</span>}
      </div>
      <div style={{ flex: 1, overflowY: phone ? 'visible' : 'auto', overscrollBehavior: 'contain', padding: 12, display: 'flex', flexDirection: 'column', gap: 12, minHeight: phone ? 120 : 160 }}>
        {check.callReason && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, border: '2px solid #f59e0b' }}>
            <b style={{ flex: 1, color: 'var(--ink-warn)' }}>{callText(check.callReason, vi)}{check.callAt ? ` · ${minutesOpen(check.callAt, now)}′` : ''}</b>
            <button type="button" disabled={busy} onClick={() => void clearCall(check.id)} style={btn}>{L('Đã xem', 'Seen')}</button>
          </div>
        )}
        {pending.length > 0 && (
          <section aria-label={L('Món khách gọi qua QR', 'QR order')} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, borderRadius: 14, border: '2px solid #f59e0b' }}>
            <b style={{ fontSize: 12, letterSpacing: '.04em', color: 'var(--ink-warn)' }}>{L('KHÁCH GỌI QUA QR · CHỜ XÁC NHẬN', 'ORDERED BY QR · WAITING FOR YOU')}</b>
            {pending.map((l) => (
              <div key={l.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <b style={{ minWidth: 26 }}>{l.quantity}×</b>
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ color: C.strong }}>{l.name}</b>{lineText(l) && <><br /><span style={{ fontSize: 12, color: C.muted }}>{lineText(l)}</span></>}</span>
                <span style={{ fontWeight: 700 }}>{fmt(l.quantity * l.unitPriceCents)}</span>
              </div>
            ))}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 6 }}>
              <button type="button" disabled={busy} onClick={() => void acceptQr(true)} style={{ ...btn, border: 'none', background: '#ea580c', color: '#fff', minHeight: 46 }}>{L('Nhận & báo bếp', 'Accept & send')}</button>
              <button type="button" disabled={busy} onClick={() => void acceptQr(false)} style={{ ...btn, minHeight: 46 }}>{L('Nhận, chưa báo', 'Accept only')}</button>
              <button type="button" disabled={busy} onClick={() => void rejectQr()} style={{ ...btn, minHeight: 46, color: 'var(--ink-bad)' }}>{L('Từ chối', 'Reject')}</button>
            </div>
          </section>
        )}
        {check.lines.length === 0 && <p style={{ color: C.muted, textAlign: 'center', margin: '30px 0' }}>{L('Chạm món để thêm vào bill.', 'Tap a dish to add it.')}</p>}
        {groups.map((g) => g.key === 'unsent' ? (
          <section key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, borderRadius: 14, border: '2px solid #ea580c', background: 'var(--c451a03)' }}>
            <b style={{ fontSize: 12, letterSpacing: '.04em', color: 'var(--cfde68a)' }}>{L('CHƯA BÁO BẾP · SỬA THOẢI MÁI', 'NOT SENT YET · EDIT FREELY')}</b>
            {g.lines.map((l, i) => (
              // Two compact rows per dish: name + amount, then the links and the − n + stepper — the
              // name gets the full width instead of wrapping word by word next to the stepper.
              <div key={l.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: i ? 8 : 0, borderTop: i ? '1px dashed rgba(234,88,12,.35)' : 'none', ...(l.held ? { opacity: 0.72 } : {}) }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ color: C.strong }}>{l.name}</b>
                    {l.source === 'QR' && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, padding: '1px 6px', borderRadius: 6, border: `1px solid ${C.border}` }}>QR</span>}
                    {(l.options ?? []).length > 0 && <span style={{ display: 'block', fontSize: 12, color: C.text }}>{(l.options ?? []).join(' · ')}</span>}
                  </span>
                  <b style={{ whiteSpace: 'nowrap' }}>{fmt(l.quantity * l.unitPriceCents)}</b>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => setNoteLine(l)} style={{ border: 0, background: 'none', padding: 0, color: 'var(--ink-link)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>{l.note ? `“${l.note}”` : L('+ Ghi chú', '+ Note')}</button>
                    <button type="button" aria-pressed={!!l.held} disabled={busy} onClick={() => void toggleHold(l)} style={{ border: 0, background: 'none', padding: 0, color: l.held ? 'var(--ink-warn)' : 'var(--ink-link)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{l.held ? L('⏸ Đang giữ · bỏ giữ', '⏸ Held · release') : L('Giữ, gọi sau', 'Hold')}</button>
                  </span>
                  {l.quantity > 1 && <span style={{ fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>{fmt(l.unitPriceCents)}</span>}
                  <span style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 10, border: `1px solid ${C.border}`, background: C.panel }}>
                    <button type="button" aria-label={L('Bớt', 'Less')} disabled={busy} onClick={() => void setQty(l, l.quantity - 1)} style={{ width: 38, height: 36, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>−</button>
                    <QtyField line={l} busy={busy} vi={vi} onPad={() => setPadLine(l)} onSet={(n) => void setQty(l, n)} />
                    <button type="button" aria-label={L('Thêm', 'More')} disabled={busy} onClick={() => void setQty(l, l.quantity + 1)} style={{ width: 38, height: 36, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800, cursor: 'pointer' }}>+</button>
                  </span>
                </div>
              </div>
            ))}
          </section>
        ) : (
          <section key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.04em', color: C.muted }}>
              {L('ĐÃ BÁO BẾP', 'SENT')}{g.batch ? ` · ${L('LẦN', 'ROUND')} ${g.batch}` : ''}{g.sentAt ? ` · ${new Date(g.sentAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}` : ''}{g.by ? ` · ${g.by}` : ''}
            </div>
            {g.lines.map((l) => (
              <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 12, background: C.raised, ...(l.state === 'VOID' ? { opacity: 0.6 } : {}) }}>
                <b style={{ minWidth: 26, textDecoration: l.state === 'VOID' ? 'line-through' : undefined }}>{l.quantity}×</b>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ textDecoration: l.state === 'VOID' ? 'line-through' : undefined }}>{l.name}</b>
                  {lineText(l) && <><br /><span style={{ fontSize: 12, color: C.muted }}>{lineText(l)}</span></>}
                  {l.state === 'VOID' && <><br /><span style={{ fontSize: 12, color: 'var(--ink-bad)', fontWeight: 600 }}>{L('Đã huỷ', 'Cancelled')}{l.voidReason ? ` · ${l.voidReason}` : ''}</span></>}
                </span>
                {l.state === 'SENT' && l.readyAt && <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-good)' }}>✓ {L('Bếp xong', 'Ready')}</span>}
                <span style={{ fontWeight: 700, textDecoration: l.state === 'VOID' ? 'line-through' : undefined }}>{fmt(l.quantity * l.unitPriceCents)}</span>
                {l.state === 'SENT' && <button type="button" aria-label={L('Huỷ món', 'Cancel dish')} onClick={() => setVoidLine(l)} style={{ ...btn, width: 40, minHeight: 40, padding: 0 }}>⋯</button>}
              </div>
            ))}
          </section>
        ))}
      </div>
      {/* Phone: total + send + pay stick to the bottom (above the tab bar) while the order scrolls. */}
      <div style={{ padding: 12, borderTop: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', gap: 8,
        ...(phone ? { position: 'sticky', bottom: STICKY_BOTTOM, zIndex: 5, background: C.panel, borderRadius: '0 0 16px 16px', boxShadow: '0 -8px 24px rgba(0,0,0,.25)' } : {}) }}>
        {((check.serviceCents ?? 0) > 0 || check.surcharge || check.promo) && row(L('Tiền món', 'Dishes'), fmt(check.subtotalCents))}
        {(check.serviceCents ?? 0) > 0 && row(`${L('Phí phục vụ', 'Service charge')} ${check.serviceChargePercent ?? 0}%`, fmt(check.serviceCents ?? 0))}
        {check.surcharge && row(`${check.surcharge.name} +${check.surcharge.percent}%`, fmt(check.surcharge.cents), { color: 'var(--ink-warn)' })}
        {check.promo && row(`${check.promo.name} −${check.promo.percent}%`, `−${fmt(check.promo.cents)}`, { color: 'var(--ink-good)' })}
        {(check.discountCents ?? 0) > 0 && row(`${L('Giảm giá', 'Discount')}${check.discountNote ? ` (${check.discountNote})` : ''}`, `−${fmt(check.discountCents ?? 0)}`, { color: 'var(--ink-good)' })}
        {taxCents > 0 && row(`${L('Thuế', 'Tax')} ${taxRate}%`, fmt(taxCents))}
        {(check.vatCents ?? 0) > 0 && row(`${L('Đã gồm VAT', 'Incl. VAT')} ${check.vatPercent ?? 0}%`, fmt(check.vatCents ?? 0), { fontSize: 12 })}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><b style={{ fontSize: 16 }}>{L('Tổng', 'Total')}</b><b style={{ fontSize: 26, color: C.strong }}>{fmt(dueCents)}</b></div>
        {bankPaid > 0 && row(L('Đã nhận chuyển khoản', 'Bank transfer received'), fmt(bankPaid), { color: 'var(--ink-good)', fontWeight: 800 })}
        <button type="button" disabled={busy || unsent === 0} onClick={() => void send()}
          style={{ ...btn, minHeight: 52, border: 'none', fontSize: 16, ...(unsent > 0 ? { background: '#ea580c', color: '#fff' } : { opacity: 0.55 }) }}>
          {unsent > 0 ? L(`Báo bếp · ${unsent} món mới`, `Send to kitchen · ${unsent} new`) : L('Không có món mới', 'Nothing new to send')}
        </button>
        {held > 0 && (
          <button type="button" disabled={busy} onClick={() => void fire()} style={{ ...btn, minHeight: 50, border: 'none', background: '#7c3aed', color: '#fff' }}>
            {L(`Gọi món đang giữ · ${held} món`, `Fire held dishes · ${held}`)}
          </button>
        )}
        {/* rt298: a discount goes on the bill BEFORE the guest check, so the check and its QR show it. */}
        {can('pos.discount') && check.itemCount > 0 && (
          <BillDiscount vi={vi} token={token} check={check} currency={currency} fmt={fmt} onSaved={(c) => setCheck(c)} />
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
          <button type="button" disabled={busy || check.itemCount === 0} onClick={() => void prebill()} style={{ ...btn, minHeight: 50 }}>{L('In tạm tính', 'Print check')}{check.preBillCount ? ` (${check.preBillCount})` : ''}</button>
          {canPay
            ? <button type="button" disabled={busy || check.itemCount === 0} onClick={startPay} style={{ ...primary, minHeight: 50, opacity: check.itemCount === 0 ? 0.55 : 1 }}>{L('Thanh toán', 'Pay')}</button>
            : <button type="button" disabled={busy || check.itemCount === 0} onClick={() => void askPay()} style={{ ...btn, minHeight: 50, border: 'none', background: '#be185d', color: '#fff' }}>{check.payRequestedAt ? L('Đã báo thu ngân', 'Cashier told') : L('Yêu cầu thanh toán', 'Ask to pay')}</button>}
        </div>
        {!phone && <span style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>{L('Món đã báo bếp bị khoá. Bỏ món đó = huỷ món, cần lý do.', 'Sent dishes are locked. Removing one means cancelling it, with a reason.')}</span>}
      </div>
    </aside>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, color: C.text }}>
      <div style={{ ...card, padding: phone ? '8px 10px' : '10px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button type="button" onClick={backToFloor} aria-label={L('Về sơ đồ bàn', 'Back to tables')} style={phone ? { ...btn, width: 44, padding: 0, fontSize: 20 } : btn}>‹{phone ? '' : ` ${L('Sơ đồ bàn', 'Tables')}`}</button>
        <div style={{ flex: phone ? '1 1 0' : '1 1 160px', minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: C.strong }}>{check.takeaway ? check.tables : tableTitle(check.tables, vi)}</div>
          <div style={{ fontSize: 12, color: C.muted }}>{L('Mở', 'Opened')} {new Date(check.openedAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })} · {minutesOpen(check.openedAt, now)}′{check.serverName ? ` · ${check.serverName}` : ''}</div>
        </div>
        {/* On a phone the five table actions fold behind one button — they
            took two rows above the order. */}
        {phone && (
          <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)} style={btn}>{check.guests} {L('khách', 'guests')} · {L('Thêm', 'More')} ▾</button>
        )}
        {(!phone || moreOpen) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, ...(phone ? { flexBasis: '100%' } : {}) }}>
            <button type="button" onClick={() => setShowGuests(true)} style={btn}>{check.guests} {L('khách', 'guests')} ▾</button>
            {!check.takeaway && <button type="button" onClick={() => setShowMove(true)} style={btn}>{L('Chuyển bàn', 'Move')}</button>}
            {!check.takeaway && <button type="button" onClick={() => setShowAddTables(true)} style={btn}>{L('+ Thêm bàn', '+ Add table')}</button>}
            <button type="button" onClick={() => setShowMerge(true)} style={btn}>🔗 {L('Gộp bàn đang ăn', 'Join a table')}</button>
            <button type="button" onClick={() => setShowSplit(true)} disabled={check.itemCount < 2} style={{ ...btn, opacity: check.itemCount < 2 ? 0.5 : 1 }}>{L('Tách bill', 'Split')}</button>
            <button type="button" onClick={() => setShowVoidCheck(true)} style={{ ...btn, color: 'var(--ink-bad)' }}>{L('Huỷ bill', 'Void')}</button>
          </div>
        )}
      </div>
      {msg && <Toast {...msg} />}
        {slip && <SlipPreview text={slip.text} vi={vi} onClose={() => setSlip(null)} onReprint={() => void reprintSlip(slip.checkId)} />}
      {phone && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 6 }}>
          <button type="button" onClick={() => setTab('menu')} style={chip(tab === 'menu')}>{L('Thực đơn', 'Menu')}</button>
          <button type="button" onClick={() => setTab('bill')} style={chip(tab === 'bill')}>Bill · {check.itemCount}{check.unsentCount ? ` (${check.unsentCount} ${L('mới', 'new')})` : ''}</button>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: phone ? 'wrap' : 'nowrap', gap: 12, alignItems: 'stretch' }}>
        {!phone && catNav}
        {(!phone || tab === 'menu') && menuPane}
        {(!phone || tab === 'bill') && billPane}
      </div>
      {/* Phone, menu tab: the total and the two things a server does next stay
          on screen above the tab bar — "send to kitchen" and "to the bill". */}
      {phone && tab === 'menu' && (
        <div style={{ position: 'sticky', bottom: STICKY_BOTTOM, zIndex: 5, ...card, padding: 10, display: 'flex', flexDirection: 'column', gap: 8, boxShadow: '0 -8px 24px rgba(0,0,0,.25)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 13, color: C.muted }}>{check.itemCount} {L('món', 'items')}{check.unsentCount ? <> · <b style={{ color: 'var(--ink-warn)' }}>{check.unsentCount} {L('chưa báo bếp', 'not sent')}</b></> : null}</span>
            <b style={{ fontSize: 18, color: C.strong }}>{fmt(dueCents)}</b>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: check.unsentCount > 0 ? '2fr 1fr' : '1fr', gap: 8 }}>
            {check.unsentCount > 0 && (
              <button type="button" disabled={busy} onClick={() => void send()} style={{ ...btn, minHeight: 50, border: 'none', background: '#c2410c', color: '#fff', fontSize: 15 }}>
                {L(`Báo bếp · ${check.unsentCount} món`, `Send · ${check.unsentCount} new`)}
              </button>
            )}
            <button type="button" onClick={() => setTab('bill')} style={{ ...primary, minHeight: 50 }}>{L('Xem bill', 'View bill')}</button>
          </div>
        </div>
      )}

      {optionsFor && <OptionsModal vi={vi} dish={optionsFor} fmt={fmt} busy={busy} onClose={() => setOptionsFor(null)}
        onAdd={async (opts) => { const d = optionsFor; setOptionsFor(null); await addDish(d, opts); }} />}
      {padLine && <QtyPad vi={vi} line={padLine} onClose={() => setPadLine(null)} onSave={(n) => { const l = padLine; setPadLine(null); if (n !== l.quantity) void setQty(l, n); }} />}
      {noteLine && <NoteModal vi={vi} line={noteLine} onClose={() => setNoteLine(null)} onSave={(n) => void saveNote(noteLine, n)} />}
      {voidLine && <VoidModal vi={vi} line={voidLine} needPin={!!floor?.settings.voidNeedsApproval && !canVoid} busy={busy} fmt={fmt}
        onClose={() => setVoidLine(null)}
        onConfirm={async (quantity, reason, approvalPin) => {
          const c = await call<CheckView>(`/restaurant/checks/${check.id}/lines/${voidLine.id}/void`, 'POST', { quantity, reason, ...(approvalPin ? { approvalPin } : {}) });
          if (c) { setCheck(c); setVoidLine(null); say(true, L('Đã huỷ món, bếp nhận phiếu huỷ.', 'Cancelled; the kitchen got a cancel ticket.')); }
        }} />}
      {cutAsk && <PrebillCutModal vi={vi} line={cutAsk.line} to={cutAsk.to} count={check.preBillCount ?? 1} needPin={!!floor?.settings.voidNeedsApproval && !canVoid} busy={busy} fmt={fmt}
        onClose={() => setCutAsk(null)}
        onConfirm={(reason, approvalPin) => void setQty(cutAsk.line, cutAsk.to, { reason, approvalPin })} />}
      {showGuests && (
        <Modal vi={vi} title={L('Số khách', 'Guests')} onClose={() => setShowGuests(false)}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
            {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" onClick={async () => { const c = await call<CheckView>(`/restaurant/checks/${check.id}`, 'PATCH', { guests: n }); setShowGuests(false); if (c) setCheck(c); }} style={{ ...btn, minHeight: 52, ...(n === check.guests ? { borderColor: '#4f46e5' } : {}) }}>{n}</button>
            ))}
          </div>
        </Modal>
      )}
      {showMove && floor && (
        <Modal vi={vi} title={L(`Chuyển ${check.tables} sang bàn…`, `Move ${check.tables} to…`)} onClose={() => setShowMove(false)}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: 8 }}>
            {tablesSorted.filter((t) => !checksByTable.has(t.id)).map((t) => (
              <button key={t.id} type="button" disabled={busy} onClick={async () => { const c = await call<CheckView>(`/restaurant/checks/${check.id}/move`, 'POST', { tableIds: [t.id] }); setShowMove(false); if (c) { setCheck(c); say(true, L(`Đã chuyển sang ${t.name}.`, `Moved to ${t.name}.`)); void loadFloor(); } }} style={{ ...btn, minHeight: 56 }}>{t.name}<br /><span style={{ fontSize: 12, color: C.muted }}>{t.seats} {L('ghế', 'seats')}</span></button>
            ))}
          </div>
          {tablesSorted.every((t) => checksByTable.has(t.id)) && <p style={{ color: C.muted }}>{L('Không còn bàn trống.', 'No free table.')}</p>}
        </Modal>
      )}
      {showMerge && (
        <Modal vi={vi} title={L(`Gộp bàn đang ăn vào ${check.tables}`, `Join a table into ${check.tables}`)} onClose={() => setShowMerge(false)}>
          <span style={{ color: C.muted }}>{L('Chọn bàn đang ăn muốn gộp. Món, bàn và số khách chuyển sang bill này — thành một bill chung.', 'Pick the table to join. Its dishes, tables and guests come over to this bill — one bill.')}</span>
          {otherBills.length === 0 && <span style={{ color: C.muted }}>{L('Không có bill nào khác đang mở.', 'No other open bill.')}</span>}
          {otherBills.map((c) => (
            <button key={c.id} type="button" disabled={busy} onClick={() => { setShowMerge(false); setMergePick({ intoId: check.id, into: check, from: c }); }}
              style={{ ...btn, minHeight: 56, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{c.tables} · #{c.number} · {c.guests} {L('khách', 'guests')}</span><b>{fmt(c.subtotalCents)}</b>
            </button>
          ))}
        </Modal>
      )}
      {showAddTables && floor && (
        <AddTablesModal vi={vi} busy={busy} current={check.tables} max={6 - check.tableIds.length}
          free={tablesSorted.filter((t) => !checksByTable.has(t.id))}
          onClose={() => setShowAddTables(false)}
          onConfirm={async (ids) => {
            const c = await call<CheckView>(`/restaurant/checks/${check.id}/move`, 'POST', { tableIds: [...check.tableIds, ...ids] });
            setShowAddTables(false);
            if (c) { setCheck(c); say(true, L(`Đã thêm bàn — giờ là bàn ${c.tables}, một bill chung.`, `Table added — now ${c.tables}, one bill.`)); void loadFloor(); }
          }} />
      )}
      {mergePick && <MergeConfirm vi={vi} fmt={fmt} busy={busy} into={mergePick.into} from={mergePick.from} onClose={() => setMergePick(null)} onConfirm={() => void mergeChecks(mergePick.intoId, mergePick.from)} />}
      {showSplit && <SplitModal vi={vi} check={check} fmt={fmt} busy={busy} onClose={() => setShowSplit(false)}
        onSplit={async (lines) => {
          const r = await call<{ from: CheckView; to: CheckView }>(`/restaurant/checks/${check.id}/split`, 'POST', { lines });
          if (r) { setShowSplit(false); setCheck(r.from); void loadFloor(); say(true, L(`Đã tách sang bill #${r.to.number} (${fmt(r.to.subtotalCents)}).`, `Split onto bill #${r.to.number} (${fmt(r.to.subtotalCents)}).`)); }
        }} />}
      {showVoidCheck && <VoidCheckModal vi={vi} hasSent={check.sentCount > 0} printed={!!check.preBilledAt} needPin={!!floor?.settings.voidNeedsApproval && (check.sentCount > 0 || !!check.preBilledAt)} busy={busy}
        onClose={() => setShowVoidCheck(false)}
        onConfirm={async (reason, approvalPin) => {
          const c = await call<CheckView>(`/restaurant/checks/${check.id}/void`, 'POST', { ...(reason ? { reason } : {}), ...(approvalPin ? { approvalPin } : {}) });
          if (c) { setShowVoidCheck(false); say(true, L('Đã huỷ bill.', 'Bill voided.')); backToFloor(); }
        }} />}
      {unsentAsk && (
        <Modal vi={vi} title={L('Còn món chưa báo bếp', 'Dishes not sent yet')} onClose={() => setUnsentAsk(false)}>
          <span>{L(`${check.unsentCount + (check.heldCount ?? 0)} món chưa gửi bếp. Báo bếp trước, hay thu tiền luôn (ví dụ nước lấy tại quầy)?`, `${check.unsentCount + (check.heldCount ?? 0)} dishes were never sent. Send them first, or take payment as is?`)}</span>
          <button type="button" onClick={async () => { setUnsentAsk(false); if (check.unsentCount > 0) await send(); if ((check.heldCount ?? 0) > 0) await fire(); setShowPay(true); }} style={{ ...btn, minHeight: 50, border: 'none', background: '#ea580c', color: '#fff' }}>{L('Báo bếp rồi thu tiền', 'Send, then pay')}</button>
          <button type="button" onClick={() => { setUnsentAsk(false); setShowPay(true); }} style={{ ...btn, minHeight: 50 }}>{L('Thu tiền luôn, không báo bếp', 'Pay without sending')}</button>
        </Modal>
      )}
      {showPay && <PayModal vi={vi} token={token} check={check} dueCents={dueCents} taxCents={taxCents} currency={currency} fmt={fmt} methods={methods} payInfo={payInfo} profile={profile}
        bank={floor?.settings.bank ?? null} onRefresh={() => refreshCheck(check.id)}
        shiftRequired={!!shiftCtl.mustOpen} onOpenShift={() => setShowShift(true)}
        onPrebill={() => void reprintSlip(check.id)}
        onClose={() => setShowPay(false)}
        onPaid={() => { setShowPay(false); say(true, L('Đã thu tiền, bàn đã trống.', 'Paid; the table is free.')); backToFloor(); }} />}
      {shiftPanel}
    </div>
  );
}

function Toast({ ok, text }: { ok: boolean; text: string }) {
  return (
    <div role="status" style={{ padding: '10px 14px', borderRadius: 12, fontWeight: 700, fontSize: 14, ...(ok ? { background: 'var(--c052e16)', color: 'var(--c86efac)' } : { background: 'var(--c450a0a)', color: 'var(--cfca5a5)' }) }}>{text}</div>
  );
}

function TillHeader({ vi, cashier, shiftOpen, failed, canPay, compact, busyTables, onShift, onPrints, onTakeaway, onRetail, onSoldOut, onSettings, onDrawer }: {
  vi: boolean; cashier: string; shiftOpen: boolean; failed: number; canPay: boolean; compact?: boolean; busyTables?: number; onDrawer: () => void; onShift: () => void; onPrints: () => void; onTakeaway: () => void; onRetail: () => void; onSoldOut: () => void; onSettings?: () => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [open, setOpen] = useState(false);
  const shiftBtn = canPay && <button type="button" onClick={onShift} style={{ ...btn, ...(shiftOpen ? { color: 'var(--ink-good)' } : { color: 'var(--ink-warn)' }) }}>{shiftOpen ? L('Ca đang mở', 'Shift open') : L('Chưa mở ca', 'No shift')}</button>;
  const failedBtn = failed > 0 && <button type="button" onClick={onPrints} style={{ ...btn, color: 'var(--ink-bad)' }}>⚠ {L(`${failed} phiếu in lỗi`, `${failed} print failed`)}</button>;
  const rest = (
    <>
      {canPay && <button type="button" onClick={onDrawer} style={btn}>💵 {L('Mở két', 'Open drawer')}</button>}
      <button type="button" onClick={onSoldOut} style={btn}>{L('Hết món', 'Sold out')}</button>
      {canPay && <button type="button" onClick={onRetail} style={btn}>{L('Bán lẻ', 'Retail')}</button>}
      <a href="/kitchen" style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{L('Màn hình bếp', 'Kitchen screen')}</a>
      {onSettings && <button type="button" onClick={onSettings} style={btn}>{L('Cài đặt nhà hàng', 'Restaurant settings')}</button>}
    </>
  );
  if (compact) {
    // Phone: one line — title, To go, More. Seven buttons used to wrap onto
    // four rows and push every table below the fold.
    return (
      <div style={{ ...card, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: C.strong }}>{L('Sơ đồ bàn', 'Tables')}</div>
            <div style={{ fontSize: 12, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {cashier || (canPay ? L('Quầy thu ngân', 'Checkout') : L('Phục vụ', 'Server'))}{busyTables ? ` · ${L(`${busyTables} bill đang mở`, `${busyTables} open`)}` : ''}
              {canPay && !shiftOpen ? <b style={{ color: 'var(--ink-warn)' }}> · {L('chưa mở ca', 'no shift')}</b> : null}
            </div>
          </div>
          <button type="button" onClick={onTakeaway} style={primary}>+ {L('Mang về', 'To go')}</button>
          <button type="button" aria-expanded={open} aria-label={L('Thêm: mở két, hết món, bán lẻ, bếp, cài đặt', 'More: drawer, sold out, retail, kitchen, settings')} onClick={() => setOpen((v) => !v)}
            style={{ ...btn, width: 44, padding: 0, fontSize: 18 }}>⋯</button>
        </div>
        {failedBtn}
        {open && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{shiftBtn}{rest}</div>}
      </div>
    );
  }
  return (
    <div style={{ ...card, padding: '10px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: C.strong }}>{L('Sơ đồ bàn', 'Tables')}</div>
        <div style={{ fontSize: 12, color: C.muted }}>{canPay ? L('Quầy thu ngân', 'Checkout') : L('Phục vụ', 'Server')}{cashier ? ` · ${cashier}` : ''}</div>
      </div>
      {shiftBtn}
      {failedBtn}
      <button type="button" onClick={onTakeaway} style={primary}>+ {L('Mang về', 'To go')}</button>
      {rest}
    </div>
  );
}


/** Space the phone tab bar takes at the bottom (MobileTabBar sets --tabbar-h). */
const STICKY_BOTTOM = 'calc(var(--tabbar-h, 0px) + 8px)';

/**
 * Keeps a sticky panel no taller than the window below its top edge, so its
 * last row (the bill's Pay button) is never under the bottom of the screen.
 */
function useFitBelow(ref: { current: HTMLElement | null }, on: boolean) {
  useEffect(() => {
    if (!on || typeof window === 'undefined') return;
    let raf = 0;
    const fit = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const top = Math.max(el.getBoundingClientRect().top, 0);
      el.style.maxHeight = `${Math.max(320, window.innerHeight - top - 12)}px`;
    };
    const ask = () => { if (!raf) raf = window.requestAnimationFrame(fit); };
    fit();
    const iv = window.setInterval(ask, 1000); // the bill mounts after the first paint
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      window.clearInterval(iv);
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      if (ref.current) ref.current.style.maxHeight = '';
    };
  }, [ref, on]);
}


function OptionsModal({ vi, dish, fmt, busy, onClose, onAdd }: { vi: boolean; dish: Dish; fmt: (c: number) => string; busy: boolean; onClose: () => void; onAdd: (o: { groupId: string; choiceIds: string[] }[]) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [pick, setPick] = useState<Record<string, string[]>>(() => {
    const p: Record<string, string[]> = {};
    for (const g of dish.options) if (g.required && g.max === 1 && g.choices.length) p[g.id] = [g.choices[0].id];
    return p;
  });
  const ready = optionsReady(dish.options, pick);
  function tap(groupId: string, choiceId: string, max: number) {
    setPick((p) => {
      const cur = p[groupId] ?? [];
      if (cur.includes(choiceId)) return { ...p, [groupId]: cur.filter((x) => x !== choiceId) };
      if (max === 1) return { ...p, [groupId]: [choiceId] };
      return cur.length >= max ? p : { ...p, [groupId]: [...cur, choiceId] };
    });
  }
  return (
    <Modal vi={vi} title={`${dish.name} · ${fmt(dish.priceCents)}`} onClose={onClose} width={520}>
      {dish.options.map((g) => (
        <fieldset key={g.id} style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <legend style={{ display: 'flex', justifyContent: 'space-between', width: '100%', padding: 0, marginBottom: 8 }}>
            <b>{g.name}</b>
            <span style={{ fontSize: 12, fontWeight: 800, color: g.required ? 'var(--ink-bad)' : C.muted }}>{g.required ? L('BẮT BUỘC', 'REQUIRED') : L('TUỲ CHỌN', 'OPTIONAL')} · {g.max === 1 ? L('CHỌN 1', 'PICK 1') : L(`TỐI ĐA ${g.max}`, `UP TO ${g.max}`)}</span>
          </legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
            {g.choices.map((c) => {
              const on = (pick[g.id] ?? []).includes(c.id);
              return <button key={c.id} type="button" aria-pressed={on} onClick={() => tap(g.id, c.id, g.max)} style={{ ...btn, minHeight: 52, ...picked(on) }}>{c.name}{c.priceCents ? ` · +${fmt(c.priceCents)}` : ''}</button>;
            })}
          </div>
        </fieldset>
      ))}
      <button type="button" disabled={!ready || busy} onClick={() => onAdd(Object.entries(pick).map(([groupId, choiceIds]) => ({ groupId, choiceIds })))} style={{ ...primary, minHeight: 52, opacity: ready ? 1 : 0.5 }}>
        {L('Thêm vào bill', 'Add to bill')} · {fmt(priceWith(dish.priceCents, dish.options, pick))}
      </button>
    </Modal>
  );
}

function SoldOutModal({ vi, menu, busy, onToggle, onClose }: { vi: boolean; menu: Dish[]; busy: boolean; onToggle: (d: Dish) => void; onClose: () => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [q, setQ] = useState('');
  const f = fold(q.trim());
  const list = menu.filter((m) => !f || fold(m.name).includes(f));
  return (
    <Modal vi={vi} title={L('Báo hết món', 'Sold out')} onClose={onClose} width={520}>
      <span style={{ color: C.muted, fontSize: 13 }}>{L('Món hết bị khoá trên mọi máy. Mặc định tự có lại sáng hôm sau.', 'Sold-out dishes are locked on every device. By default they come back the next morning.')}</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Tìm món', 'Search dishes')} aria-label={L('Tìm món', 'Search dishes')} style={field} />
      {list.map((d) => (
        <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: `1px solid ${C.line}` }}>
          <span style={{ flex: 1, fontWeight: 600, textDecoration: d.soldOut ? 'line-through' : undefined }}>{d.name}</span>
          <span style={{ fontSize: 12, fontWeight: 700, color: d.soldOut ? 'var(--ink-bad)' : 'var(--ink-good)' }}>{d.soldOut ? L('Hết', 'Sold out') : L('Còn', 'Available')}</span>
          <input type="checkbox" checked={d.soldOut} disabled={busy} onChange={() => onToggle(d)} style={{ width: 22, height: 22 }} />
        </label>
      ))}
    </Modal>
  );
}

function SplitModal({ vi, check, fmt, busy, onClose, onSplit }: { vi: boolean; check: CheckView; fmt: (c: number) => string; busy: boolean; onClose: () => void; onSplit: (lines: { lineId: string; quantity: number }[]) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const lines = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING');
  const [take, setTake] = useState<Record<string, number>>({});
  const moving = lines.reduce((s, l) => s + (take[l.id] ?? 0) * l.unitPriceCents, 0);
  const picks = Object.entries(take).filter(([, n]) => n > 0).map(([lineId, quantity]) => ({ lineId, quantity }));
  const leaves = lines.reduce((s, l) => s + l.quantity - (take[l.id] ?? 0), 0);
  return (
    <Modal vi={vi} title={L('Tách bill: chọn món sang bill mới', 'Split: pick dishes for a new bill')} onClose={onClose} width={520}>
      {lines.map((l) => (
        <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{l.name}</b>{(l.options ?? []).length ? <span style={{ color: C.muted }}> · {(l.options ?? []).join(', ')}</span> : null}<br /><span style={{ fontSize: 12, color: C.muted }}>{l.quantity} × {fmt(l.unitPriceCents)}</span></span>
          <span style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 10, border: `1px solid ${C.border}` }}>
            <button type="button" aria-label={L('Bớt', 'Less')} onClick={() => setTake((t) => ({ ...t, [l.id]: Math.max(0, (t[l.id] ?? 0) - 1) }))} style={{ width: 40, height: 40, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800 }}>−</button>
            <b style={{ minWidth: 24, textAlign: 'center' }}>{take[l.id] ?? 0}</b>
            <button type="button" aria-label={L('Thêm', 'More')} onClick={() => setTake((t) => ({ ...t, [l.id]: Math.min(l.quantity, (t[l.id] ?? 0) + 1) }))} style={{ width: 40, height: 40, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800 }}>+</button>
          </span>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}><span>{L('Bill mới', 'New bill')}</span><span>{fmt(moving)}</span></div>
      <button type="button" disabled={busy || picks.length === 0 || leaves === 0} onClick={() => onSplit(picks)} style={{ ...primary, minHeight: 52, opacity: picks.length && leaves ? 1 : 0.5 }}>{L('Tách sang bill mới', 'Move to a new bill')}</button>
      {leaves === 0 && <span style={{ color: 'var(--ink-bad)', fontSize: 13 }}>{L('Phải để lại ít nhất một món trên bill này.', 'Leave at least one dish on this bill.')}</span>}
      <span style={{ fontSize: 12, color: C.muted }}>{L('Muốn chia đều tiền? Dùng “Chia đều” khi thanh toán.', 'Splitting the money evenly? Use “Split evenly” when paying.')}</span>
    </Modal>
  );
}

/** Touch screens (POS tablets) get the big number pad; a mouse + keyboard types straight in. */
function coarse(): boolean {
  try { return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

/**
 * The number between − and + on a not-yet-sent dish: type a new amount and press
 * Enter (or click away) to save it; Esc puts it back. On a touch screen a tap
 * opens the number pad instead of the phone keyboard.
 */
function QtyField({ line, busy, vi, onPad, onSet }: { line: CheckLine; busy: boolean; vi: boolean; onPad: () => void; onSet: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const touch = coarse();
  const commit = () => {
    if (draft === null) return;
    const n = cleanQty(draft);
    setDraft(null);
    if (n !== null && n !== line.quantity) onSet(n);
  };
  return (
    <input
      value={draft ?? String(line.quantity)}
      inputMode="numeric"
      readOnly={touch}
      disabled={busy}
      aria-label={vi ? `Số lượng ${line.name}` : `Quantity of ${line.name}`}
      onClick={touch ? onPad : undefined}
      onFocus={(e) => { if (!touch) { setDraft(String(line.quantity)); e.currentTarget.select(); } }}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); }
      }}
      onBlur={commit}
      style={{ width: 52, height: 36, border: 0, borderLeft: `1px solid ${C.border}`, borderRight: `1px solid ${C.border}`, background: 'none', color: C.strong, textAlign: 'center', fontWeight: 800, fontSize: 16, fontFamily: 'inherit', padding: 0, cursor: touch ? 'pointer' : 'text' }}
    />
  );
}

/** Big on-screen number pad for the quantity, with quick +6 / +12 / +24 for crates of drinks. */
function QtyPad({ vi, line, onClose, onSave }: { vi: boolean; line: CheckLine; onClose: () => void; onSave: (n: number) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  // The first key replaces the shown amount; later keys add digits.
  const [txt, setTxt] = useState(String(line.quantity));
  const [fresh, setFresh] = useState(true);
  const n = cleanQty(txt) ?? 0;
  const key = (d: string) => { setTxt((t) => (fresh ? d : (t + d).replace(/^0+(?=\d)/, '')).slice(0, 3)); setFresh(false); };
  const add = (k: number) => { setTxt(String(Math.min(QTY_MAX, n + k))); setFresh(false); };
  const big: CSSProperties = { ...btn, minHeight: 58, fontSize: 22, fontWeight: 800 };
  return (
    <Modal vi={vi} title={`${L('Số lượng', 'Quantity')} · ${line.name}`} onClose={onClose} width={340}>
      <div style={{ textAlign: 'center', fontSize: 40, fontWeight: 800, color: C.strong, lineHeight: 1.1 }}>{n}</div>
      {n === 0 && <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--ink-bad)' }}>{L('0 = bỏ món này khỏi bill', '0 = remove this dish')}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => <button key={d} type="button" onClick={() => key(d)} style={big}>{d}</button>)}
        <button type="button" aria-label={L('Xoá số', 'Backspace')} onClick={() => { setTxt((t) => t.slice(0, -1) || '0'); setFresh(false); }} style={big}>⌫</button>
        <button type="button" onClick={() => key('0')} style={big}>0</button>
        <button type="button" onClick={() => onSave(n)} style={{ ...big, border: 'none', background: '#4f46e5', color: '#fff' }}>OK</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {[6, 12, 24].map((k) => <button key={k} type="button" onClick={() => add(k)} style={{ ...btn, minHeight: 46 }}>+{k}</button>)}
      </div>
      <div style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>{L(`Tối đa ${QTY_MAX} cho một dòng — nhiều hơn thì bấm món thêm lần nữa.`, `Up to ${QTY_MAX} per line — tap the dish again for more.`)}</div>
    </Modal>
  );
}

/** "Gộp Bàn 6 vào Bàn 5?" — both bills and what they become, before anything moves. */
function MergeConfirm({ vi, fmt, busy, into, from, onClose, onConfirm }: {
  vi: boolean; fmt: (c: number) => string; busy: boolean;
  into: { tables: string; itemCount: number; subtotalCents: number };
  from: { tables: string; itemCount: number; subtotalCents: number };
  onClose: () => void; onConfirm: () => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  const row = (label: string, items: number, cents: number, strong = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '10px 12px', borderRadius: 12, background: strong ? 'rgba(79,70,229,.10)' : C.raised }}>
      <span style={{ fontWeight: strong ? 800 : 600 }}>{label} · {items} {L('món', 'items')}</span>
      <b style={{ fontSize: strong ? 18 : 15, fontVariantNumeric: 'tabular-nums' }}>{fmt(cents)}</b>
    </div>
  );
  return (
    <Modal vi={vi} title={L(`Gộp ${from.tables} vào ${into.tables}?`, `Join ${from.tables} into ${into.tables}?`)} onClose={onClose} width={420}>
      {row(from.tables, from.itemCount, from.subtotalCents)}
      {row(into.tables, into.itemCount, into.subtotalCents)}
      <div style={{ textAlign: 'center', color: C.muted, fontSize: 18 }}>↓</div>
      {row(L('Bill chung', 'One bill'), from.itemCount + into.itemCount, from.subtotalCents + into.subtotalCents, true)}
      <span style={{ fontSize: 12, color: C.muted }}>{L('Món đã báo bếp giữ nguyên, bếp không làm lại. Muốn trả riêng sau này: mở bill → Tách bill.', 'Dishes already sent stay as they are. To pay separately later: open the bill → Split.')}</span>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" onClick={onClose} style={{ ...btn, minHeight: 48 }}>{L('Thôi', 'Cancel')}</button>
        <button type="button" disabled={busy} onClick={onConfirm} style={{ ...primary, minHeight: 48, fontSize: 15 }}>🔗 {L('Gộp bàn', 'Join tables')}</button>
      </div>
    </Modal>
  );
}

/** "+ Thêm bàn": more guests arrived — tick free tables, they join this bill. */
function AddTablesModal({ vi, busy, current, max, free, onClose, onConfirm }: {
  vi: boolean; busy: boolean; current: string; max: number; free: Table[];
  onClose: () => void; onConfirm: (ids: string[]) => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [ids, setIds] = useState<string[]>([]);
  return (
    <Modal vi={vi} title={L(`Thêm bàn cho ${current}`, `Add tables to ${current}`)} onClose={onClose}>
      <span style={{ color: C.muted }}>{L('Chạm chọn bàn trống ghép thêm — vẫn một bill chung.', 'Tap the free tables to add — still one bill.')}</span>
      {free.length === 0 && <span style={{ color: C.muted }}>{L('Không còn bàn trống.', 'No free table.')}</span>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: 8 }}>
        {free.map((t) => {
          const on = ids.includes(t.id);
          return (
            <button key={t.id} type="button" aria-pressed={on} disabled={!on && ids.length >= max}
              onClick={() => setIds((x) => (on ? x.filter((y) => y !== t.id) : [...x, t.id]))}
              style={{ ...btn, minHeight: 58, ...(on ? { border: '2px solid #4f46e5', background: 'rgba(79,70,229,.10)', color: '#4f46e5' } : {}) }}>
              {on ? '✓ ' : ''}{t.name}<br /><span style={{ fontSize: 12, color: C.muted }}>{t.seats} {L('ghế', 'seats')}</span>
            </button>
          );
        })}
      </div>
      {max <= 0 && <span style={{ color: 'var(--ink-warn)' }}>{L('Bill đã ghép tối đa 6 bàn.', 'This bill already has 6 tables.')}</span>}
      <button type="button" disabled={!ids.length || busy} onClick={() => onConfirm(ids)} style={{ ...primary, minHeight: 50, opacity: ids.length ? 1 : 0.5 }}>{L('Thêm vào bill', 'Add to the bill')}{ids.length ? ` (${ids.length})` : ''}</button>
    </Modal>
  );
}

function NoteModal({ vi, line, onClose, onSave }: { vi: boolean; line: CheckLine; onClose: () => void; onSave: (note: string) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [note, setNote] = useState(line.note ?? '');
  const quick = vi ? ['Ít hành', 'Không hành', 'Không cay', 'Cay', 'Ít đá', 'Mang về'] : ['No onion', 'Mild', 'Spicy', 'Less ice', 'To go', 'No sauce'];
  return (
    <Modal vi={vi} title={`${L('Ghi chú', 'Note')} · ${line.name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {quick.map((x) => <button key={x} type="button" onClick={() => setNote((n) => (n ? `${n}, ${x}` : x))} style={chip(false)}>{x}</button>)}
      </div>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{L('Ghi chú cho bếp (không tính tiền)', 'Note for the kitchen (free)')}</span>
        <input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} style={field} />
      </label>
      <button type="button" onClick={() => onSave(note)} style={{ ...primary, minHeight: 50 }}>{L('Lưu', 'Save')}</button>
    </Modal>
  );
}

function VoidModal({ vi, line, needPin, busy, fmt, onClose, onConfirm }: { vi: boolean; line: CheckLine; needPin: boolean; busy: boolean; fmt: (c: number) => string; onClose: () => void; onConfirm: (qty: number, reason: string, pin: string) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const reasons = vi ? ['Khách đổi ý', 'Nhập nhầm món', 'Ra món quá lâu', 'Hết nguyên liệu'] : ['Guest changed mind', 'Wrong dish entered', 'Took too long', 'Out of stock'];
  const [n, setN] = useState(line.quantity);
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const ok = reason.trim().length >= 2 && (!needPin || pin.trim().length >= 4);
  return (
    <Modal vi={vi} title={L('Huỷ món đã báo bếp', 'Cancel a sent dish')} onClose={onClose}>
      <b style={{ fontSize: 16 }}>{line.quantity}× {line.name}</b>
      {line.quantity > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span>{L('Huỷ', 'Cancel')}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 12, border: `1px solid ${C.border}` }}>
            <button type="button" aria-label={L('Bớt', 'Less')} onClick={() => setN((x) => Math.max(1, x - 1))} style={{ width: 44, height: 46, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800 }}>−</button>
            <b style={{ minWidth: 24, textAlign: 'center' }}>{n}</b>
            <button type="button" aria-label={L('Thêm', 'More')} onClick={() => setN((x) => Math.min(line.quantity, x + 1))} style={{ width: 44, height: 46, border: 0, background: 'none', color: C.text, fontSize: 18, fontWeight: 800 }}>+</button>
          </span>
          <span style={{ color: C.muted }}>{L(`trên ${line.quantity}`, `of ${line.quantity}`)}</span>
        </div>
      )}
      <span style={{ fontWeight: 700 }}>{L('Lý do (bắt buộc)', 'Reason (required)')}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
        {reasons.map((r) => <button key={r} type="button" onClick={() => setReason(r)} style={{ ...btn, minHeight: 48, ...picked(reason === r) }}>{r}</button>)}
      </div>
      <input value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} placeholder={L('Hoặc gõ lý do khác', 'Or type another reason')} aria-label={L('Lý do', 'Reason')} style={field} />
      {needPin && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontWeight: 700 }}>{L('PIN quản lý', 'Manager PIN')}</span>
          <span style={{ fontSize: 12, color: C.muted }}>{L('Bạn không có quyền huỷ món. Quản lý nhập PIN tại đây.', 'You cannot cancel dishes yourself. A manager types their PIN here.')}</span>
          <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} style={{ ...field, minHeight: 48, fontSize: 18, letterSpacing: '.3em' }} />
        </label>
      )}
      <button type="button" disabled={!ok || busy} onClick={() => onConfirm(n, reason.trim(), pin.trim())} style={{ ...btn, minHeight: 52, border: 'none', background: '#b91c1c', color: '#fff', opacity: ok ? 1 : 0.5 }}>
        {L(`Huỷ ${n} món · −${fmt(n * line.unitPriceCents)}`, `Cancel ${n} · −${fmt(n * line.unitPriceCents)}`)}
      </button>
      <span style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>{L('Bếp nhận phiếu HUỶ. Người huỷ, người duyệt và lý do được ghi lại.', 'The kitchen gets a CANCEL ticket. Who, approver and reason are logged.')}</span>
    </Modal>
  );
}

function VoidCheckModal({ vi, hasSent, printed, needPin, busy, onClose, onConfirm }: { vi: boolean; hasSent: boolean; printed?: boolean; needPin: boolean; busy: boolean; onClose: () => void; onConfirm: (reason: string, pin: string) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const guarded = hasSent || !!printed;
  const ok = (!guarded || reason.trim().length >= 2) && (!needPin || pin.trim().length >= 4);
  return (
    <Modal vi={vi} title={L('Huỷ cả bill', 'Void the whole bill')} onClose={onClose}>
      <span>{printed
        ? L('Bill đã in tạm tính cho khách. Huỷ cần lý do và được báo cho chủ tiệm.', 'The guest check was printed. Voiding needs a reason and the owner is told.')
        : hasSent ? L('Bill có món đã báo bếp. Cần lý do; bếp nhận phiếu huỷ.', 'Dishes were sent. A reason is required; the kitchen gets cancel tickets.') : L('Bill chưa báo bếp món nào. Huỷ để trả bàn trống.', 'Nothing was sent. Voiding frees the table.')}</span>
      <input value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} placeholder={L('Lý do (VD: khách bỏ về, mở nhầm bàn)', 'Reason (guests left, wrong table)')} aria-label={L('Lý do', 'Reason')} style={field} />
      {needPin && <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder={L('PIN quản lý', 'Manager PIN')} aria-label={L('PIN quản lý', 'Manager PIN')} style={{ ...field, minHeight: 48, fontSize: 18 }} />}
      <button type="button" disabled={!ok || busy} onClick={() => onConfirm(reason.trim(), pin.trim())} style={{ ...btn, minHeight: 52, border: 'none', background: '#b91c1c', color: '#fff', opacity: ok ? 1 : 0.5 }}>{L('Huỷ bill', 'Void bill')}</button>
    </Modal>
  );
}

/** rt234: taking a dish off (or fewer of it) after the guest check was printed. */
function PrebillCutModal({ vi, line, to, count, needPin, busy, fmt, onClose, onConfirm }: { vi: boolean; line: CheckLine; to: number; count: number; needPin: boolean; busy: boolean; fmt: (c: number) => string; onClose: () => void; onConfirm: (reason: string, pin: string) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const reasons = vi ? ['Khách đổi ý', 'Nhập nhầm món', 'Hết món', 'Gọi trùng'] : ['Guest changed mind', 'Wrong dish entered', 'Sold out', 'Entered twice'];
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const off = line.quantity - to;
  const ok = reason.trim().length >= 2 && (!needPin || pin.trim().length >= 4);
  return (
    <Modal vi={vi} title={L('Bớt món sau khi in tạm tính', 'Take a dish off after the guest check')} onClose={onClose}>
      <span>{L(`Khách đã cầm phiếu tạm tính (in ${count} lần). Bớt ${off} × ${line.name} (−${fmt(off * line.unitPriceCents)}) cần lý do, và được ghi vào nhật ký.`, `The guest has the check (printed ${count}×). Taking off ${off} × ${line.name} (−${fmt(off * line.unitPriceCents)}) needs a reason and goes in the log.`)}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
        {reasons.map((r) => <button key={r} type="button" onClick={() => setReason(r)} style={{ ...btn, minHeight: 48, ...picked(reason === r) }}>{r}</button>)}
      </div>
      <input value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} placeholder={L('Hoặc gõ lý do khác', 'Or type another reason')} aria-label={L('Lý do', 'Reason')} style={field} />
      {needPin && <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder={L('PIN quản lý', 'Manager PIN')} aria-label={L('PIN quản lý', 'Manager PIN')} style={{ ...field, minHeight: 48, fontSize: 18 }} />}
      <button type="button" disabled={!ok || busy} onClick={() => onConfirm(reason.trim(), pin.trim())} style={{ ...btn, minHeight: 52, border: 'none', background: '#b45309', color: '#fff', opacity: ok ? 1 : 0.5 }}>{L('Bớt món', 'Take off')}</button>
      <span style={{ fontSize: 12, color: C.muted }}>{L('Nhớ in lại tạm tính cho khách sau khi bớt.', 'Reprint the guest check after this.')}</span>
    </Modal>
  );
}

function PrintsModal({ vi, jobs, onClose, onRetry }: { vi: boolean; jobs: FailedJob[]; onClose: () => void; onRetry: (id: string) => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  return (
    <Modal vi={vi} title={L('Phiếu in lỗi', 'Failed prints')} onClose={onClose}>
      {jobs.length === 0 && <span style={{ color: C.muted }}>{L('Không có phiếu lỗi.', 'Nothing failed.')}</span>}
      {jobs.map((j) => (
        <div key={j.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, background: C.raised }}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{j.title || j.id}</b><br /><span style={{ fontSize: 12, color: C.muted }}>{j.error || ''}</span></span>
          <button type="button" onClick={() => onRetry(j.id)} style={btn}>{L('In lại', 'Retry')}</button>
        </div>
      ))}
      <span style={{ fontSize: 12, color: C.muted }}>{L('Kiểm tra máy in còn giấy và máy tính in đang bật.', 'Check the printer has paper and the printing computer is on.')} <a href="/salon/settings?tab=receipt">{L('Xem máy in', 'Printers')}</a></span>
    </Modal>
  );
}

/**
 * Event / grand-opening discounts and holiday surcharges by date (10/11/2026,
 * Nẩu Chill). Each is a % of the dishes, on the guest check and the receipt as
 * its own line; when two of a kind overlap, the larger one applies.
 */
export function PriceRulesEditor({ vi, rules, onChange, sel }: { vi: boolean; rules: PriceRule[]; onChange: (r: PriceRule[]) => void; sel: CSSProperties }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const today = todayYmd();
  const set = (i: number, p: Partial<PriceRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const add = (kind: PriceRule['kind']) => onChange([...rules, {
    id: `r${Date.now().toString(36)}`, kind, on: true, from: today, to: today,
    name: kind === 'discount' ? L('Khai trương', 'Grand opening') : L('Phụ thu ngày lễ', 'Holiday surcharge'),
    percent: kind === 'discount' ? 10 : 10,
  }]);
  const STATE: Record<ReturnType<typeof ruleState>, { vi: string; en: string; color: string }> = {
    on: { vi: 'Đang áp dụng', en: 'Running', color: 'var(--ink-good)' },
    soon: { vi: 'Sắp tới', en: 'Coming', color: 'var(--ink-link)' },
    over: { vi: 'Đã hết', en: 'Over', color: C.muted },
    off: { vi: 'Đang tắt', en: 'Off', color: C.muted },
  };
  return (
    <>
      <b>{L('Giảm giá sự kiện & phụ thu ngày lễ', 'Event discounts & holiday surcharges')}</b>
      <span style={{ fontSize: 12, color: C.muted }}>
        {L('Tự áp dụng theo ngày, tính % trên tiền món, in thành dòng riêng trên tạm tính và hoá đơn. Trùng ngày thì lấy mức lớn nhất (không cộng dồn). Giảm thêm cho từng bill: nhập ở màn Thanh toán.',
          'Applied by date as a % of the dishes, printed as its own line on the guest check and receipt. Overlapping rules of a kind do not stack — the larger applies. Extra discount for one bill: type it at payment.')}
      </span>
      {rules.map((r, i) => {
        const st = STATE[ruleState(r, today)];
        return (
          <div key={r.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: 10, borderRadius: 12, background: C.raised, borderLeft: `4px solid ${r.kind === 'discount' ? 'var(--ink-good)' : 'var(--ink-warn)'}` }}>
            <select value={r.kind} onChange={(e) => set(i, { kind: e.target.value as PriceRule['kind'] })} style={sel} aria-label={L('Loại', 'Type')}>
              <option value="discount">{L('Giảm giá', 'Discount')}</option>
              <option value="surcharge">{L('Phụ thu', 'Surcharge')}</option>
            </select>
            <input value={r.name} maxLength={40} onChange={(e) => set(i, { name: e.target.value })} placeholder={L('Tên in trên bill', 'Name on the bill')} aria-label={L('Tên', 'Name')} style={{ ...sel, flex: '1 1 140px' }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="number" min={0.5} max={r.kind === 'discount' ? 100 : 50} step={0.5} value={r.percent} onChange={(e) => set(i, { percent: Number(e.target.value) || 0 })} aria-label="%" style={{ ...sel, width: 70, textAlign: 'center' }} />%
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <input type="date" value={r.from} onChange={(e) => set(i, { from: e.target.value, ...(e.target.value > r.to ? { to: e.target.value } : {}) })} aria-label={L('Từ ngày', 'From')} style={sel} />
              →
              <input type="date" value={r.to} min={r.from} onChange={(e) => set(i, { to: e.target.value })} aria-label={L('Đến ngày', 'To')} style={sel} />
            </span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
              <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} style={{ width: 20, height: 20 }} />{L('Bật', 'On')}
            </label>
            <span style={{ fontSize: 12, fontWeight: 700, color: st.color }}>{vi ? st.vi : st.en}</span>
            <button type="button" onClick={() => onChange(rules.filter((_, j) => j !== i))} style={{ ...btn, width: 40, padding: 0, marginLeft: 'auto' }} aria-label={L('Xoá', 'Remove')}>×</button>
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => add('discount')} style={btn}>+ {L('Giảm giá khai trương / sự kiện', 'Opening / event discount')}</button>
        <button type="button" onClick={() => add('surcharge')} style={btn}>+ {L('Phụ thu ngày lễ', 'Holiday surcharge')}</button>
      </div>
    </>
  );
}

function SettingsModal({ vi, token, settings, categories, onClose, onSaved }: { vi: boolean; token: string | null; settings: Settings; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [s, setS] = useState<Settings>(settings);
  const [newName, setNewName] = useState('');
  const [err, setErr] = useState('');
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { if (token) apiFetch<{ id: string; name: string }[]>('/restaurant/people', { token }).then(setPeople).catch(() => undefined); }, [token]);
  const catKey = (c: string) => c.trim().toLowerCase().replace(/\s+/g, ' ');
  async function save() {
    try {
      // The bank account is edited once, in Settings › Payments; it is carried as it is.
      await apiFetch('/restaurant/settings', { method: 'PATCH', token, body: { settings: s } });
      onSaved();
    } catch (e) { setErr(tillError(e instanceof Error ? e.message : String(e), vi)); }
  }
  function addStation() {
    const name = newName.trim();
    if (!name) return;
    const key = (name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'ST').slice(0, 16);
    const unique = s.stations.some((x) => x.key === key) ? `${key.slice(0, 13)}_${s.stations.length + 1}` : key.length < 2 ? `${key}_X` : key;
    setS({ ...s, stations: [...s.stations, { key: unique, name }] });
    setNewName('');
  }
  const bankQr = settings.bank ? vietQr(settings.bank, 0, '', 'VND') : null;
  const toggle = (k: 'printVoid' | 'printMove' | 'voidNeedsApproval' | 'soldOutReset' | 'vatIncluded', label: string) => (
    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <span>{label}</span>
      <input type="checkbox" checked={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} style={{ width: 22, height: 22 }} />
    </label>
  );
  const sel: CSSProperties = { minHeight: 40, borderRadius: 10, border: `1px solid ${C.border}`, background: C.panel, color: C.text, padding: '0 8px', fontFamily: 'inherit' };
  return (
    <Modal vi={vi} title={L('Cài đặt nhà hàng', 'Restaurant settings')} onClose={onClose} width={560}>
      <b>{L('Khu chế biến', 'Prep stations')}</b>
      {s.stations.map((st, i) => (
        <div key={st.key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input value={st.name} aria-label={st.key} onChange={(e) => setS({ ...s, stations: s.stations.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} style={{ ...field, flex: 1, minHeight: 44 }} />
          <code style={{ fontSize: 12, color: C.muted }}>{st.key}</code>
          {s.stations.length > 1 && <button type="button" onClick={() => setS({ ...s, stations: s.stations.filter((_, j) => j !== i) })} style={{ ...btn, width: 44, padding: 0 }} aria-label={L('Xoá', 'Remove')}>×</button>}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={L('Thêm khu (VD: Bếp nướng)', 'Add a station (e.g. Grill)')} aria-label={L('Tên khu mới', 'New station')} style={{ ...field, flex: 1, minHeight: 44 }} />
        <button type="button" onClick={addStation} style={btn}>{L('Thêm', 'Add')}</button>
      </div>
      <b>{L('Nhóm món → khu', 'Menu group → station')}</b>
      {categories.filter((c0) => c0 && c0 !== NO_CAT).map((c0) => (
        <label key={c0} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{c0}</span>
          <select value={s.byCategory[catKey(c0)] ?? ''} onChange={(e) => { const next = { ...s.byCategory }; if (e.target.value) next[catKey(c0)] = e.target.value; else delete next[catKey(c0)]; setS({ ...s, byCategory: next }); }} style={sel}>
            <option value="">{L('Tự động', 'Automatic')}</option>
            {s.stations.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
            <option value="NONE">{L('Không in (lấy tại quầy)', 'No ticket (from the counter)')}</option>
          </select>
        </label>
      ))}
      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        {L('Nhóm "Không in": vẫn tính tiền trên bill, nhưng không in phiếu và không hiện trên màn hình bếp. Dùng cho khăn lạnh, nước, bia lấy từ tủ, thuốc lá… Khăn lạnh, khăn giấy, thuốc lá tự nhận ra theo tên dù chưa chọn.', '"No ticket" groups stay on the bill but never print or show on the kitchen screen — towels, canned drinks, beer from the fridge, cigarettes. Towels and cigarettes are recognised by name even when not set.')}
      </div>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Món chưa có nhóm in ở', 'Dishes with no group go to')}</span>
        <select value={s.defaultStation} onChange={(e) => setS({ ...s, defaultStation: e.target.value })} style={sel}>
          {s.stations.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
        </select>
      </label>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Phiếu bếp / bar in', 'Kitchen / bar tickets print')}</span>
        <select value={String(s.kitchenCopies ?? 1)} onChange={(e) => setS({ ...s, kitchenCopies: e.target.value === '2' ? 2 : 1 })} style={sel}>
          <option value="1">{L('1 liên', '1 copy')}</option>
          <option value="2">{L('2 liên (bếp + chạy món)', '2 copies (cook + runner)')}</option>
        </select>
      </label>
      <b>{L('Quy tắc', 'Rules')}</b>
      {toggle('printVoid', L('In phiếu HUỶ MÓN cho bếp', 'Print a CANCEL ticket'))}
      {toggle('printMove', L('In phiếu CHUYỂN BÀN cho bếp', 'Print a TABLE MOVED ticket'))}
      {toggle('voidNeedsApproval', L('Huỷ món đã báo bếp cần quản lý duyệt', 'Cancelling a sent dish needs a manager'))}
      {toggle('soldOutReset', L('Món báo hết tự có lại sáng hôm sau', 'Sold-out dishes come back the next morning'))}
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Bàn đổi vàng / đỏ sau (phút)', 'Table turns yellow / red after (min)')}</span>
        <span style={{ display: 'flex', gap: 6 }}>
          <input type="number" value={s.warnMinutes} aria-label={L('Vàng sau', 'Yellow after')} onChange={(e) => setS({ ...s, warnMinutes: Number(e.target.value) })} style={{ ...sel, width: 70, textAlign: 'center' }} />
          <input type="number" value={s.lateMinutes} aria-label={L('Đỏ sau', 'Red after')} onChange={(e) => setS({ ...s, lateMinutes: Number(e.target.value) })} style={{ ...sel, width: 70, textAlign: 'center' }} />
        </span>
      </label>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Ngày kinh doanh bắt đầu lúc (bill sau nửa đêm tính cho đêm trước)', 'Business day starts at (after-midnight bills count in the night before)')}</span>
        <select value={s.dayStartHour ?? 4} onChange={(e) => setS({ ...s, dayStartHour: Number(e.target.value) })} style={sel} aria-label={L('Giờ bắt đầu ngày kinh doanh', 'Business day start')}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((h) => <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>)}
        </select>
      </label>
      <b>{L('Ai được thu tiền', 'Who may take payment')}</b>
      <span style={{ fontSize: 12, color: C.muted }}>{L('Không chọn ai = mọi người có quyền Thu ngân đều thu được. Chọn người thì những người khác (phục vụ) chỉ gọi món và bấm “Yêu cầu thanh toán”.', 'Pick nobody = everyone with checkout access can take payment. Pick people and everyone else (servers) can only order and “Ask to pay”.')}</span>
      {people.length === 0 && <span style={{ fontSize: 12, color: C.muted }}>{L('Chưa có nhân viên có tài khoản đăng nhập.', 'No staff logins yet.')}</span>}
      {people.map((p) => (
        <label key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{p.name}</span>
          <input type="checkbox" checked={s.cashierUserIds.includes(p.id)} onChange={(e) => setS({ ...s, cashierUserIds: e.target.checked ? [...s.cashierUserIds, p.id] : s.cashierUserIds.filter((x) => x !== p.id) })} style={{ width: 22, height: 22 }} />
        </label>
      ))}
      <b>{L('Khách gọi món bằng QR tại bàn', 'Guests order from a QR on the table')}</b>
      <select value={s.qrOrdering ?? 'off'} aria-label={L('Gọi món QR', 'QR ordering')} onChange={(e) => setS({ ...s, qrOrdering: e.target.value as Settings['qrOrdering'] })} style={{ ...sel, minHeight: 46 }}>
        <option value="off">{L('Tắt', 'Off')}</option>
        <option value="confirm">{L('Bật · nhân viên xác nhận rồi mới báo bếp (khuyên dùng)', 'On · staff accept before the kitchen sees it (recommended)')}</option>
        <option value="auto">{L('Bật · món khách gọi vào bếp ngay', 'On · straight to the kitchen')}</option>
      </select>
      <span style={{ fontSize: 12, color: C.muted }}>{L('In mã QR cho từng bàn ở mục Bàn › Mã QR gọi món. Khách còn bấm được “Gọi nhân viên” và “Xin thanh toán”.', 'Print each table’s QR under Tables › QR codes. Guests can also tap “Call staff” and “The bill”.')} <a href="/salon/tables?view=qr">{L('Mở Mã QR', 'Open QR codes')}</a></span>

      <b>{L('Phí phục vụ & VAT', 'Service charge & VAT')}</b>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Phí phục vụ (% tiền món, 0 = không thu)', 'Service charge (% of dishes, 0 = none)')}</span>
        <input type="number" min={0} max={20} value={s.serviceChargePercent ?? 0} aria-label={L('Phí phục vụ', 'Service charge')} onChange={(e) => setS({ ...s, serviceChargePercent: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} style={{ ...sel, width: 80, textAlign: 'center' }} />
      </label>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>{L('Thuế suất VAT in trên bill', 'VAT rate on the bill')}</span>
        <select value={s.vatPercent ?? 0} onChange={(e) => setS({ ...s, vatPercent: Number(e.target.value) })} style={sel}>
          {[0, 5, 8, 10].map((v) => <option key={v} value={v}>{v === 0 ? L('Không in', 'None') : `${v}%`}</option>)}
        </select>
      </label>
      {toggle('vatIncluded', L('Giá món đã gồm VAT', 'Menu prices include VAT'))}
      <span style={{ fontSize: 12, color: C.muted }}>{L('Giá đã gồm VAT: bill in dòng “Đã gồm VAT”. Giá chưa gồm VAT: thuế cộng thêm theo thuế suất ở Cài đặt › Thu ngân.', 'Prices include VAT: the bill prints “Incl. VAT”. Prices without VAT: tax is added at the rate set under Settings › Checkout.')}</span>

      <b>{L('Giảm giá sự kiện & phụ thu ngày lễ', 'Event discounts & holiday surcharges')}</b>
      <span style={{ fontSize: 12, color: C.muted }}>
        {L(`${(s.priceRules ?? []).length} mục đang cài.`, `${(s.priceRules ?? []).length} set up.`)} <a href="/salon/promotions">{L('Mở mục Giảm giá & phụ thu ›', 'Open Discounts & surcharges ›')}</a>
      </span>

      <b>{L('Tài khoản nhận chuyển khoản (VietQR)', 'Bank account for transfers (VietQR)')}</b>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, borderRadius: 14, background: C.raised, flexWrap: 'wrap' }}>
        {bankQr && <img src={bankQr} alt="VietQR" style={{ width: 84, height: 84, background: '#fff', borderRadius: 10, padding: 4 }} />}
        <span style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 3, fontSize: 14 }}>
          {settings.bank ? (
            <>
              <b style={{ color: C.strong }}>{VN_BANKS.find((b) => b.bin === settings.bank?.bin)?.name ?? `BIN ${settings.bank.bin}`} · {settings.bank.accountNo}</b>
              {settings.bank.accountName && <span>{settings.bank.accountName}</span>}
              <span style={{ color: C.muted, fontSize: 12 }}>{L('Phiếu tạm tính và màn hình thu ngân tự tạo mã VietQR đúng số tiền, nội dung là mã bill (VD: LM57).', 'The guest check and the till make a VietQR for the exact amount, with the bill code (e.g. LM57) as the note.')}</span>
            </>
          ) : (
            <span style={{ color: C.muted }}>{L('Chưa có tài khoản. Nhập ngân hàng và số tài khoản một lần, hệ thống tự tạo mã QR cho từng bill.', 'No account yet. Enter the bank and account number once; every bill gets its own QR.')}</span>
          )}
        </span>
        <a href="/salon/settings?tab=payments" style={{ fontWeight: 700 }}>{settings.bank ? L('Sửa', 'Edit') : L('Thêm tài khoản', 'Add account')} ›</a>
      </div>
      <BankFeedBox vi={vi} token={token} />

      <div style={{ fontSize: 12, color: C.muted }}>{L('Máy in: kết nối và chọn máy in cho Quầy / Bếp / Bar ở', 'Printers: connect them and pick one for the counter / kitchen / bar under')} <a href="/salon/settings?tab=receipt">{L('Cài đặt › Hoá đơn in › Máy in', 'Settings › Printed receipt › Printers')}</a>.</div>
      {err && <span style={{ color: 'var(--ink-bad)' }}>{err}</span>}
      <button type="button" onClick={() => void save()} style={{ ...primary, minHeight: 50 }}>{L('Lưu', 'Save')}</button>
    </Modal>
  );
}

interface Part { method: PayMethod; amount: string }

const EMPTY_INVOICE: InvoiceInfo = { company: '', taxCode: '', address: '', email: '' };

/**
 * rt298 — a discount on the open bill, BEFORE the guest check is printed, so
 * the check and its bank QR already show it. An amount or a %, a short reason
 * (printed on the bill), taken off again with ×. The server checks pos.discount.
 */
function BillDiscount({ vi, token, check, currency, fmt, onSaved }: {
  vi: boolean; token: string | null; check: CheckView; currency: string; fmt: (c: number) => string; onSaved: (c: CheckView) => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [mode, setMode] = useState<'amount' | 'percent'>('percent');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const has = (check.discountCents ?? 0) > 0;
  // What the discount is taken from: the bill before its own discount.
  const base = (check.billCents ?? 0) + (check.discountCents ?? 0);
  const cents = manualDiscountCents(raw, mode, base, (t) => parseMoney(t, currency));
  async function save(c: number) {
    if (!token) return;
    setBusy(true); setErr('');
    try {
      const next = await apiFetch<CheckView>(`/restaurant/checks/${check.id}/discount`, { method: 'POST', token, body: { cents: c, note: c > 0 ? note.trim() || null : null } });
      onSaved(next); setOpen(false); setRaw(''); setNote('');
    } catch (e) { setErr(tillError(e instanceof Error ? e.message : String(e), vi)); } finally { setBusy(false); }
  }
  if (!open) return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <button type="button" onClick={() => setOpen(true)} style={{ ...btn, minHeight: 42, flex: 1 }}>{has ? L('Sửa giảm giá', 'Change discount') : L('Giảm giá trên bill', 'Discount this bill')}</button>
      {has && <button type="button" disabled={busy} onClick={() => void save(0)} aria-label={L('Bỏ giảm giá', 'Remove discount')} style={{ ...btn, minHeight: 42, width: 46, padding: 0 }}>×</button>}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 12, background: C.raised }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <input value={raw} inputMode="decimal" onChange={(e) => setRaw(e.target.value)} placeholder={mode === 'percent' ? '10' : (currency || '').toUpperCase() === 'VND' ? '50.000' : '5.00'}
          aria-label={L('Số giảm', 'Discount amount')} style={{ ...field, width: 100, minHeight: 40 }} />
        <div role="group" aria-label={L('Kiểu giảm', 'Discount type')} style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          {(['percent', 'amount'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
              style={{ minHeight: 40, minWidth: 44, border: 'none', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: mode === m ? C.strong : 'transparent', color: mode === m ? C.panel : C.text }}>
              {m === 'percent' ? '%' : (currency || '').toUpperCase() === 'VND' ? 'đ' : '$'}
            </button>
          ))}
        </div>
        {[5, 10, 20].map((p) => (
          <button key={p} type="button" onClick={() => { setMode('percent'); setRaw(String(p)); }} style={{ ...btn, minHeight: 40, padding: '0 10px' }}>{p}%</button>
        ))}
      </div>
      <input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder={L('Lý do (in trên bill), vd: Khách quen', 'Reason (printed), e.g. Regular guest')} aria-label={L('Lý do giảm', 'Reason')} style={{ ...field, minHeight: 40 }} />
      {check.preBilledAt && <span style={{ fontSize: 12, color: 'var(--ink-warn)', fontWeight: 700 }}>{L('Đã in tạm tính: giảm xong nhớ in lại để mã QR đúng số tiền.', 'A guest check was printed: reprint it after this so the QR is right.')}</span>}
      {err && <span role="alert" style={{ fontSize: 13, color: 'var(--ink-bad)', fontWeight: 700 }}>{err}</span>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" disabled={busy || cents <= 0} onClick={() => void save(cents)} style={{ ...primary, minHeight: 42, flex: 1, opacity: cents > 0 ? 1 : 0.55 }}>
          {cents > 0 ? L(`Giảm ${fmt(cents)}`, `Take ${fmt(cents)} off`) : L('Nhập số giảm', 'Enter an amount')}
        </button>
        <button type="button" onClick={() => { setOpen(false); setErr(''); }} style={{ ...btn, minHeight: 42 }}>{L('Huỷ', 'Cancel')}</button>
      </div>
    </div>
  );
}

function PayModal({ vi, token, check, dueCents: dueFull, taxCents, currency, fmt, methods, payInfo, profile, bank, shiftRequired, onOpenShift, onRefresh, onClose, onPaid, onPrebill }: {
  vi: boolean; token: string | null; check: CheckView; dueCents: number; taxCents: number; currency: string; fmt: (c: number) => string;
  methods: PayMethod[]; payInfo: Record<string, { instructions?: string; qrUrl?: string }>; profile: ReceiptProfile | null; bank: BankAccount | null;
  shiftRequired: boolean; onOpenShift: () => void; onRefresh: () => Promise<void> | void; onClose: () => void; onPaid: () => void; onPrebill?: () => void;
}) {
  const L = (v: string, e: string) => (vi ? v : e);
  // A discount the cashier gives right here (đ or %), on top of the day's
  // discount already in the bill. The server checks the pos.discount right.
  const [discRaw, setDiscRaw] = useState('');
  const [discMode, setDiscMode] = useState<'amount' | 'percent'>('percent');
  const manual = manualDiscountCents(discRaw, discMode, dueFull, (t) => parseMoney(t, currency));
  const dueCents = Math.max(0, dueFull - manual);
  const first = methods[0] ?? 'CASH';
  const bankMethod: PayMethod | null = methods.includes('VIETQR') ? 'VIETQR' : methods.includes('TRANSFER') ? 'TRANSFER' : null;
  const [parts, setParts] = useState<Part[]>([{ method: first, amount: '' }]);
  const [print, setPrint] = useState(() => { try { return localStorage.getItem('lumio_rt_print') !== '0'; } catch { return true; } });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [inv, setInv] = useState<InvoiceInfo>(() => ({ ...EMPTY_INVOICE, ...(check.invoiceInfo ?? {}) }));
  const [showInv, setShowInv] = useState(() => !!check.invoiceInfo);
  const single = parts.length === 1;
  // rt235: what already came in by bank transfer is not asked for again, and never counted as cash.
  const bankPaid = check.bankPaidCents ?? 0;
  const owed = Math.max(0, dueCents - bankPaid);
  // One method: an empty amount means "exactly what is still owed"; cash can be more (change).
  const amounts = parts.map((p) => (p.amount.trim() ? parseMoney(p.amount, currency) : single ? owed : 0));
  const tendered = amounts.reduce((a, b) => a + b, 0);
  const cashIn = parts.reduce((s, p, i) => s + (p.method === 'CASH' ? amounts[i] : 0), 0);
  const nonCash = tendered - cashIn;
  const short = tendered < owed;
  const overNonCash = nonCash > owed;
  const change = !short && cashIn > 0 ? Math.min(cashIn, tendered - owed) : 0;
  const info = single ? (payInfo[parts[0].method] ?? {}) : {};
  const setPart = (i: number, p: Partial<Part>) => setParts((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const splitEven = (n: number) => setParts(evenShares(owed, n).map((c) => ({ method: first, amount: toInput(c, currency) })));

  // The bank QR asks for exactly what is still owed and carries the bill code;
  // with SePay / Casso connected the money shows up here by itself.
  // MoMo / ZaloPay scan a VietQR too: without their own QR image, the bank one is shown.
  const bankPick = single && (parts[0].method === 'VIETQR' || parts[0].method === 'TRANSFER'
    || ((parts[0].method === 'MOMO' || parts[0].method === 'ZALOPAY') && !payInfo[parts[0].method]?.qrUrl));
  const dynQr = bankPick && owed > 0 ? vietQr(bank, owed, check.payCode ?? '', currency) : null;
  const covered = bankPaid > 0 && bankPaid >= dueCents;
  // rt298: the bank already got MORE than the bill now asks for (the guest paid
  // the guest check's QR, then a discount was given). Closing it as "paid" lost
  // the difference; the cashier now gives it back in cash, or takes the discount off.
  const overCents = Math.max(0, bankPaid - dueCents);
  const [dropBusy, setDropBusy] = useState(false);
  async function dropDiscount() {
    if (!token) return;
    setDropBusy(true); setErr('');
    try {
      setDiscRaw('');
      if ((check.discountCents ?? 0) > 0) await apiFetch(`/restaurant/checks/${check.id}/discount`, { method: 'POST', token, body: { cents: 0 } });
      await onRefresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setDropBusy(false); }
  }
  // rt298: a discount typed here after the guest check was printed: put it on the
  // bill and print a new guest check, so the paper QR asks for the right amount.
  async function moveToBill() {
    if (!token || manual <= 0) return;
    setDropBusy(true); setErr('');
    try {
      await apiFetch(`/restaurant/checks/${check.id}/discount`, { method: 'POST', token, body: { cents: (check.discountCents ?? 0) + manual, note: check.discountNote ?? null } });
      setDiscRaw('');
      await onRefresh();
      onPrebill?.();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setDropBusy(false); }
  }
  // Full screen for the guest: the waiter turns the phone / iPad round.
  const [bigQr, setBigQr] = useState(false);
  const bigSrc = dynQr ?? (single && parts[0].method !== 'CASH' ? info.qrUrl ?? null : null);
  const bankLines = bank && dynQr ? [`${VN_BANKS.find((b) => b.bin === bank.bin)?.name ?? `BIN ${bank.bin}`} · ${bank.accountNo}`, ...(bank.accountName ? [bank.accountName] : [])] : (info.instructions ?? '').split('\n').filter(Boolean);
  const watch = !!vietQr(bank, 1, 'LM0', currency) && (bankPick || bankPaid > 0) && !covered;
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  useEffect(() => {
    if (!watch) return;
    const t = setInterval(() => { void refresh.current(); }, 4000);
    return () => clearInterval(t);
  }, [watch]);
  useEffect(() => {
    // The transfer landed: the bill is paid by bank, one tap closes it.
    if (covered && bankMethod) setParts([{ method: bankMethod, amount: '' }]);
  }, [covered, bankMethod]);

  async function pay() {
    if (!token || short || overNonCash) return;
    setBusy(true); setErr('');
    try {
      const tenders = parts.map((p, i) => ({ method: p.method, amountCents: amounts[i] })).filter((t) => t.amountCents > 0);
      // rt235: the transfer already received goes in as its own bank line.
      if (bankPaid > 0) tenders.push({ method: bankMethod ?? 'TRANSFER', amountCents: Math.min(bankPaid, dueCents) });
      const invoice = showInv && (inv.company.trim() || inv.taxCode.trim()) ? inv : undefined;
      const r = await apiFetch<{ order: { id: string; orderNumber?: number }; slip?: SlipFacts | null }>(`/restaurant/checks/${check.id}/pay`, {
        method: 'POST', token, body: { tenders, allowUnsent: true, ...(manual > 0 ? { manualDiscountCents: manual } : {}), ...(overCents > 0 ? { overpay: 'refund_cash' } : {}), ...(invoice ? { invoice } : {}) },
      });
      try { localStorage.setItem('lumio_rt_print', print ? '1' : '0'); } catch { /* private mode */ }
      // rt306: the bill's design (1 or 2 liên…) as set NOW in Settings — the till may have been open for hours.
      const prof = print ? (await apiFetch<ReceiptProfile>('/pos/receipt-profile', { token }).catch(() => null)) ?? profile : profile;
      if (print && prof) {
        const live = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING');
        const service = check.serviceCents ?? 0;
        const lang: 'en' | 'vi' = prof.design?.language === 'vi' || (!prof.design?.language && vi) ? 'vi' : 'en';
        const text = buildReceiptText({
          orderNumber: r.order.orderNumber ?? check.number,
          when: new Date().toLocaleString(vi ? 'vi-VN' : 'en-US'),
          lines: [...live.map((l) => {
            const extra = [...(l.options ?? []), ...(l.note ? [l.note] : [])].join(', ');
            return { qty: l.quantity, name: extra ? `${l.name} (${extra})` : l.name, amountCents: l.quantity * l.unitPriceCents };
          }), ...(service > 0 ? [{ qty: 1, name: `${L('Phí phục vụ', 'Service charge')} ${check.serviceChargePercent ?? 0}%`, amountCents: service }] : []),
          ...(check.surcharge ? [{ qty: 1, name: `${check.surcharge.name} +${check.surcharge.percent}%`, amountCents: check.surcharge.cents }] : [])],
          subtotal: check.subtotalCents + service + (check.surcharge?.cents ?? 0),
          discount: (check.promo?.cents ?? 0) + (check.discountCents ?? 0) + manual || undefined,
          tax: taxCents || undefined, total: dueCents,
          paid: tenders.map((t) => ({ method: t.method, cents: t.amountCents })), change: change || undefined,
          // rt292: the table, area, guests, times, server and cashier; the discount's
          // reason and who gave it; the transfer's reference.
          table: { ...(r.slip?.table ?? { label: check.tables, checkNumber: check.number, guests: check.guests, server: check.serverName ?? null }), date: r.slip?.table.date ?? new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }), printedAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }) },
          discountNote: [check.discountNote, discountNote(check.promo ?? null, (check.discountCents ?? 0) + manual, r.slip?.table.cashier ?? null, lang, fmt)].filter(Boolean).join(' · ') || null,
          payCode: r.slip?.payCode ?? check.payCode ?? null,
        }, prof.shop, prof.design, fmt);
        const vat = (check.vatCents ?? 0) > 0 ? `\n${L('Đã gồm VAT', 'Incl. VAT')} ${check.vatPercent ?? 0}%: ${fmt(check.vatCents ?? 0)}` : '';
        const invText = invoice ? `\n${L('Xuất hoá đơn VAT cho', 'VAT invoice for')}: ${invoice.company}${invoice.taxCode ? ` · MST ${invoice.taxCode}` : ''}` : '';
        // 1 or 2 copies (liên 1 khách, liên 2 lưu) as set in Settings › Printed receipt; only the first opens the drawer.
        // rt292: liên 2 (kept at the counter) also prints the CONTROL block.
        const width = prof.design.paper === '58' ? 32 : 48;
        const control = r.slip ? controlBlock(r.slip.control, lang, width, fmt, r.slip.table.cashier ?? null) : null;
        const copies = receiptCopies(text + vat + invText, prof.design, control);
        for (let i = 0; i < copies.length; i++) {
          await apiFetch('/print-jobs', { method: 'POST', token, body: { title: `${L('Hoá đơn', 'Receipt')} #${r.order.orderNumber ?? ''} · ${check.tables}${copies.length > 1 ? ` · ${L('liên', 'copy')} ${i + 1}` : ''}`, text: copies[i], drawer: i === 0 && (cashIn > 0 || overCents > 0) } }).catch(() => undefined);
        }
      }
      // Cash taken but no receipt printed: the drawer still has to open for the change.
      if ((cashIn > 0 || overCents > 0) && !(print && prof)) await apiFetch('/print-jobs/drawer', { method: 'POST', token, body: { reason: 'cash' } }).catch(() => undefined);
      onPaid();
    } catch (e) {
      setErr(tillError(e instanceof Error ? e.message : String(e), vi));
    } finally { setBusy(false); }
  }

  const invField = (k: keyof InvoiceInfo, label: string, mode?: 'numeric' | 'email') => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{label}</span>
      <input value={inv[k]} inputMode={mode} maxLength={k === 'taxCode' ? 20 : 200} onChange={(e) => setInv({ ...inv, [k]: e.target.value })} style={field} />
    </label>
  );

  return (
    <Modal vi={vi} title={L(`Thanh toán · ${check.tables}`, `Pay · ${check.tables}`)} onClose={onClose} width={600}>
      {bigQr && bigSrc && (
        <GuestPayQr vi={vi} method={parts[0].method} exact={!!dynQr} src={bigSrc} amount={fmt(dynQr ? owed : dueCents)} lines={bankLines} note={dynQr ? check.payCode : null}
          shop={profile?.shop.name ?? null} paid={covered} onClose={() => setBigQr(false)} />
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ color: C.muted, fontWeight: 700 }}>{L('Phải thu', 'Amount due')}</span>
        <b style={{ fontSize: 30, color: C.strong }}>{fmt(dueCents)}</b>
      </div>
      {(check.surcharge || check.promo) && (
        <span style={{ fontSize: 12, color: C.muted }}>
          {[check.surcharge ? `${check.surcharge.name} +${check.surcharge.percent}% ${fmt(check.surcharge.cents)}` : '', check.promo ? `${check.promo.name} −${check.promo.percent}% −${fmt(check.promo.cents)}` : ''].filter(Boolean).join(' · ')}
        </span>
      )}
      {/* Discount typed at the till: an amount or a %, with quick picks. */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: 10, borderRadius: 12, background: C.raised }}>
        <b style={{ fontSize: 14, marginRight: 4 }}>{L('Giảm giá', 'Discount')}</b>
        <input value={discRaw} inputMode="decimal" onChange={(e) => setDiscRaw(e.target.value)} placeholder={discMode === 'percent' ? '10' : (currency || '').toUpperCase() === 'VND' ? '50.000' : '5.00'}
          aria-label={L('Số giảm', 'Discount amount')} style={{ ...field, width: 110, minHeight: 40 }} />
        <div role="group" aria-label={L('Kiểu giảm', 'Discount type')} style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.border}` }}>
          {(['percent', 'amount'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setDiscMode(m)} aria-pressed={discMode === m}
              style={{ minHeight: 40, minWidth: 44, border: 'none', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: discMode === m ? C.strong : 'transparent', color: discMode === m ? C.panel : C.text }}>
              {m === 'percent' ? '%' : (currency || '').toUpperCase() === 'VND' ? 'đ' : '$'}
            </button>
          ))}
        </div>
        {[5, 10, 15, 20].map((p) => (
          <button key={p} type="button" onClick={() => { setDiscMode('percent'); setDiscRaw(String(p)); }} style={{ ...btn, minHeight: 40, padding: "0 10px" }}>{p}%</button>
        ))}
        {manual > 0 && (
          <>
            <span style={{ fontWeight: 800, color: 'var(--ink-good)' }}>−{fmt(manual)}</span>
            <button type="button" onClick={() => setDiscRaw('')} style={{ ...btn, minHeight: 40, padding: "0 10px" }} aria-label={L('Bỏ giảm giá', 'Remove discount')}>×</button>
          </>
        )}
      </div>
      {((check.serviceCents ?? 0) > 0 || taxCents > 0 || (check.vatCents ?? 0) > 0) && (
        <span style={{ fontSize: 12, color: C.muted }}>
          {[
            (check.serviceCents ?? 0) > 0 ? `${L('Phí phục vụ', 'Service')} ${check.serviceChargePercent ?? 0}% ${fmt(check.serviceCents ?? 0)}` : '',
            taxCents > 0 ? `${L('Thuế', 'Tax')} ${fmt(taxCents)}` : '',
            (check.vatCents ?? 0) > 0 ? `${L('Đã gồm VAT', 'Incl. VAT')} ${check.vatPercent ?? 0}% ${fmt(check.vatCents ?? 0)}` : '',
          ].filter(Boolean).join(' · ')}
        </span>
      )}
      {shiftRequired && (
        <div style={{ padding: 10, borderRadius: 12, background: 'var(--c451a03)', color: 'var(--cfde68a)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1 }}>{L('Chưa mở ca thu ngân.', 'No cashier shift open.')}</span>
          <button type="button" onClick={onOpenShift} style={btn}>{L('Mở ca', 'Open shift')}</button>
        </div>
      )}
      {check.changedAfterPrebill && !!check.preBilledAt && bankPaid === 0 && (
        <div role="alert" style={{ padding: 12, borderRadius: 12, background: '#fff7ed', border: '1.5px solid #f59e0b', color: '#92400e', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 220px', fontSize: 14, fontWeight: 700 }}>{L('Bill đã đổi sau khi in tạm tính: mã QR trên phiếu cũ sai số tiền. In phiếu mới trước khi khách quét.', 'The bill changed after the guest check was printed: the QR on the old slip has the wrong amount. Print a new one first.')}</span>
          {onPrebill && <button type="button" onClick={onPrebill} style={{ ...btn, minHeight: 40 }}>{L('In lại tạm tính', 'Reprint check')}</button>}
        </div>
      )}
      {overCents > 0 && (
        <div role="alert" style={{ padding: 12, borderRadius: 12, background: '#fff1f2', border: '2px solid #e11d48', color: '#9f1239', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b style={{ fontSize: 15 }}>{L(`Khách đã chuyển dư ${fmt(overCents)}`, `The guest transferred ${fmt(overCents)} too much`)}</b>
          <span style={{ fontSize: 14 }}>{L(`Ngân hàng đã nhận ${fmt(bankPaid)}, bill sau giảm giá còn ${fmt(dueCents)}. Chọn một cách:`, `The bank got ${fmt(bankPaid)}; after the discount the bill is ${fmt(dueCents)}. Choose:`)}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy || dropBusy || shiftRequired} onClick={() => void pay()} style={{ ...btn, minHeight: 46, border: 'none', background: '#e11d48', color: '#fff' }}>
              {L(`Trả lại tiền mặt ${fmt(overCents)} & đóng bill`, `Give ${fmt(overCents)} back in cash & close`)}
            </button>
            <button type="button" disabled={busy || dropBusy} onClick={() => void dropDiscount()} style={{ ...btn, minHeight: 46 }}>{L('Bỏ giảm giá', 'Take the discount off')}</button>
          </div>
        </div>
      )}
      {manual > 0 && !!check.preBilledAt && bankPaid === 0 && (
        <div role="alert" style={{ padding: 12, borderRadius: 12, background: '#fff7ed', border: '1.5px solid #f59e0b', color: '#92400e', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 220px', fontSize: 14, fontWeight: 700 }}>{L(`Phiếu tạm tính khách đang cầm chưa có giảm giá này. Nếu khách chuyển khoản, đưa vào bill và in lại tạm tính để mã QR đúng số tiền.`, 'The guest check the guest holds does not have this discount. If the guest pays by transfer, put it on the bill and reprint so the QR asks for the right amount.')}</span>
          <button type="button" disabled={dropBusy} onClick={() => void moveToBill()} style={{ ...btn, minHeight: 40 }}>{L('Đưa vào bill & in lại', 'Put on bill & reprint')}</button>
        </div>
      )}
      {bankPaid > 0 && (
        <div role="status" style={{ padding: 12, borderRadius: 12, border: '2px solid #16a34a', fontWeight: 800, color: 'var(--ink-good)' }}>
          {covered
            ? L(`Đã nhận đủ ${fmt(bankPaid)} qua chuyển khoản. Bấm nút dưới để đóng bill.`, `${fmt(bankPaid)} received by bank transfer. Tap below to close the bill.`)
            : L(`Đã nhận ${fmt(bankPaid)} qua chuyển khoản · còn ${fmt(owed)}`, `${fmt(bankPaid)} received by transfer · ${fmt(owed)} to go`)}
        </div>
      )}
      {single ? (
        <>
          <div role="radiogroup" aria-label={L('Cách trả', 'Payment method')} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(5, methods.length)}, minmax(0,1fr))`, gap: 6, padding: 4, borderRadius: 14, background: C.raised }}>
            {methods.map((m) => {
              const on = m === parts[0].method;
              return (
                <button key={m} type="button" role="radio" aria-checked={on} onClick={() => setPart(0, { method: m })}
                  style={{ minHeight: 46, padding: '0 6px', border: 'none', borderRadius: 11, background: on ? '#ffffff' : 'transparent', boxShadow: on ? '0 1px 3px rgba(15,23,42,.12)' : 'none', color: on ? '#4338ca' : C.muted, fontFamily: 'inherit', fontSize: 14, fontWeight: on ? 800 : 700, whiteSpace: 'nowrap', cursor: 'pointer' }}>
                  {payLabel(m, vi ? 'vi' : 'en')}
                </button>
              );
            })}
          </div>
          {parts[0].method === 'CASH' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>{L('Khách đưa', 'Cash given')}</span>
                <input inputMode="decimal" value={parts[0].amount} onChange={(e) => setPart(0, { amount: e.target.value })} placeholder={fmt(owed)} style={{ ...field, minHeight: 50, fontSize: 20, fontWeight: 700 }} />
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {cashQuickAmounts(owed, currency).map((a) => <button key={a} type="button" onClick={() => setPart(0, { amount: toInput(a, currency) })} style={chip(parts[0].amount !== '' && amounts[0] === a)}>{fmt(a)}</button>)}
              </div>
            </>
          )}
          {bigSrc && (
            <PayQrPanel vi={vi} method={parts[0].method} src={bigSrc} exact={!!dynQr} amount={fmt(dynQr ? owed : dueCents)}
              lines={bankLines} note={dynQr ? check.payCode : null} waiting={watch} onBig={() => setBigQr(true)} />
          )}
          {!bigSrc && parts[0].method !== 'CASH' && parts[0].method !== 'CARD' && (
            <div style={{ padding: 12, borderRadius: 14, background: C.raised, fontSize: 14, color: C.muted }}>
              {info.instructions
                ? <span style={{ whiteSpace: 'pre-line', color: C.strong }}>{info.instructions}</span>
                : <>{L('Chưa có mã QR. Thêm tài khoản ngân hàng ở', 'No QR yet. Add the bank account under')} <a href="/salon/settings?tab=payments">{L('Cài đặt › Thanh toán', 'Settings › Payments')}</a>.</>}
            </div>
          )}
        </>
      ) : (
        parts.map((p, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select value={p.method} onChange={(e) => setPart(i, { method: e.target.value as PayMethod })} aria-label={L('Cách trả', 'Method')} style={{ ...field, flex: '0 0 150px' }}>
              {methods.map((m) => <option key={m} value={m}>{payLabel(m, vi ? 'vi' : 'en')}</option>)}
            </select>
            <input inputMode="decimal" value={p.amount} onChange={(e) => setPart(i, { amount: e.target.value })} aria-label={L('Số tiền', 'Amount')} style={{ ...field, flex: 1, fontWeight: 700 }} />
            <button type="button" aria-label={L('Bỏ dòng', 'Remove')} onClick={() => setParts((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : xs))} style={{ ...btn, width: 44, padding: 0 }}>×</button>
          </div>
        ))
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <button type="button" onClick={() => setParts((xs) => [...xs, { method: first, amount: '' }])} style={chip(false)}>+ {L('Trả nhiều cách', 'Split tender')}</button>
        <span style={{ fontSize: 12, color: C.muted }}>{L('Chia đều:', 'Split evenly:')}</span>
        {[2, 3, 4, 5, 6].map((n) => <button key={n} type="button" onClick={() => splitEven(n)} style={chip(!single && parts.length === n)}>{n}</button>)}
        {!single && <button type="button" onClick={() => setParts([{ method: first, amount: '' }])} style={chip(false)}>{L('Một lần', 'One payment')}</button>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 16 }}>
        <span>{short ? L('Còn thiếu', 'Still due') : L('Tiền thối', 'Change')}</span>
        <span style={{ color: short ? 'var(--ink-bad)' : 'var(--ink-good)' }}>{short ? fmt(owed - tendered) : fmt(change)}</span>
      </div>
      {overNonCash && <span style={{ color: 'var(--ink-bad)', fontSize: 13 }}>{L('Thẻ / chuyển khoản không được vượt số phải thu.', 'Card / transfer cannot exceed the amount due.')}</span>}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={showInv} onChange={(e) => setShowInv(e.target.checked)} style={{ width: 20, height: 20 }} />
        <span>{L('Khách lấy hoá đơn VAT (hoá đơn đỏ)', 'Guest wants a VAT invoice')}</span>
      </label>
      {showInv && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 14, background: C.raised }}>
          {invField('company', L('Tên công ty', 'Company name'))}
          {invField('taxCode', L('Mã số thuế', 'Tax code'), 'numeric')}
          {invField('address', L('Địa chỉ', 'Address'))}
          {invField('email', L('Email nhận hoá đơn', 'Email for the invoice'), 'email')}
          <span style={{ fontSize: 12, color: C.muted }}>{L('Lưu theo bill và in trên hoá đơn để kế toán xuất hoá đơn điện tử.', 'Kept with the bill and printed on the receipt so the accountant can issue the e-invoice.')}</span>
        </div>
      )}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} style={{ width: 20, height: 20 }} />
        <span>{L('In hoá đơn ra máy quầy', 'Print the receipt at the counter')}{profile?.design.copies === '2' ? L(' · 2 liên', ' · 2 copies') : ''}</span>
      </label>
      {err && <span style={{ color: 'var(--ink-bad)', fontWeight: 700 }}>{err}</span>}
      <button type="button" disabled={busy || short || overNonCash || overCents > 0} onClick={() => void pay()} style={{ ...primary, minHeight: 56, fontSize: 16, opacity: busy || short || overNonCash || overCents > 0 ? 0.6 : 1 }}>
        {busy ? L('Đang thu…', 'Taking payment…') : covered ? L('Đã nhận chuyển khoản · đóng bill', 'Paid by transfer · close bill') : L(`Thu ${fmt(dueCents)} · đóng bill`, `Take ${fmt(dueCents)} · close bill`)}
      </button>
    </Modal>
  );
}
