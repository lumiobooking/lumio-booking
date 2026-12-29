'use client';

// ===========================================================================
// Hosted online booking at /book/<slug>.
//
// Layout (rebuilt to the pattern every modern booking site converges on —
// Fresha / Booksy / Vagaro / atledpos):
//
//   Desktop:  [ left: pick services · tech · time · details ] [ right: sticky cart ]
//   Mobile:   one column + a floating action bar that is never hidden.
//
// Flow: Services (multi-select) -> Technician -> Date & time -> Confirm.
// Picking the service FIRST is what lets us show only the technicians who can
// do it, and only the times when they are actually free.
// ===========================================================================

import { DesignPhotoCard } from '@/components/DesignPhotoCard';
import { staffPickView, type StaffPickView } from '../../../lib/booking-party';
import { buttonVars, type SocialLink } from '../../../lib/booking-buttons';
import { salePrice, shownPercent } from '../../../lib/discount';
import { isNear, neighborPerks, type NeighborDeal } from '../../../lib/neighbor';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
// The restaurant form (57 KB of source) rode along with every nail salon's
// booking page. Loaded only when the salon is a restaurant.
const HouseCard = dynamic(() => import('../../../components/HouseCard').then((m) => m.HouseCard), { ssr: false, loading: () => null });
const RestaurantReserve = dynamic(() => import('./RestaurantReserve').then((m) => m.RestaurantReserve), { ssr: false, loading: () => null });
import { useIsMobile, subscribeViewport } from '../../../lib/responsive';
import { useHorizontalScroll } from '../../../lib/useHorizontalScroll';
import { InstallAppButton } from '../../../components/InstallAppButton';
import { uiLocale } from '../../../lib/datetime';
import { todayInZone } from '../../../lib/salon-clock';
import { choiceWords, givenWords, offerCard, openTries, pageChoices, totalWith, tryIds, visitOf, type NewOffers, type PageChoice, type PickKey, type VisitCtx } from '../../../lib/new-offers';
import { planOpeningBar } from '../../../lib/opening-bar';
import { bookLangForCountry, setBookLang, setBookIndustry, bt, btf, bookLocale, bookLang } from '../../../lib/i18n-book';
import { cartCopy, type ArtKind } from '../../../lib/cart-art';
import { CartArt } from '../../../components/CartArt';
import { VenmoButton, type VenmoConfig } from '../../../components/VenmoButton';
import { SalonCard } from '../../../components/SalonCard';
import { industryText, isIndustryKey, type IndustryKey } from '../../../lib/ui-industry';
import { afterPct, anyDealPct, dayKey, lineDeal, nextDeal, promoDeal, windowEnded, type Promos } from '../../../lib/booking-promos';
import { gbpAttribution, gbpSearch, isGbpPath } from '../../../lib/gbp-source';
import { readCookie, RWG_COOKIE, rwgConversion, rwgCookies, rwgRequest, rwgTokenFrom } from '../../../lib/rwg';
import { adsConfigFrom, conversionRoute, loadAdsTag, sendAdsConversion, type AdsConfig, type TagDocument, type TagWindow } from '../../../lib/ads-tag';
import { smartMode, smartVisible } from '../../../lib/smart-slots';
import { ProofPopup } from './ProofPopup';
import { seasonCountry, seasonFor, seasonLine } from '../../../lib/season';
import { SantaHat, SeasonCardTop, SeasonDecor, SeasonMark, SNOW_PATTERN } from '../../../components/SeasonDecor';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8005/api';
const INK = '#0f2a52';        // ink for text (headings, rows)
const SOFT = '#f4f6fb';

/** The salon's brand colour, softened — used for selected rows, chips, tints.
 *  Every accent in this page comes from the tenant's own branding, never a
 *  hard-coded palette, so a white-label salon keeps its identity. */
function tint(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(99,102,241,${alpha})`;
  return `rgba(${r},${g},${b},${alpha})`;
}
/** A darker shade of the accent for the header gradient. */
function shade(hex: string, amount = 0.28): string {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const f = (i: number) => {
    const v = parseInt(n.slice(i, i + 2), 16);
    return Number.isNaN(v) ? 0 : Math.max(0, Math.round(v * (1 - amount)));
  };
  return `rgb(${f(0)}, ${f(2)}, ${f(4)})`;
}

// rt432: the season (colour, decoration, band) lives in lib/season.ts.

interface DayHours { closed: boolean; openMinutes: number; closeMinutes: number; intervals?: { open: number; close: number }[] }
interface BookingRules {
  slotStepMinutes: number; minLeadHours: number; maxAdvanceDays: number;
  allowCustomerChooseStaff: boolean; showPricesOnBooking?: boolean; currency: string; currencySymbol: string;
  symbolPosition: 'before' | 'after'; priceDecimals: number; defaultPaymentMethod: 'online' | 'onsite';
  onlinePaymentEnabled: boolean; payLaterEnabled: boolean;
  /** rt282 booking-page popup; undefined = on. */
  proofPopup?: boolean;
  selfRescheduleEnabled?: boolean; selfRescheduleNoticeHours?: number;
  businessHours: DayHours[]; daysOff: string[];
  groupPolicy?: 'strict' | 'flexible'; // salon's choice: refuse or serve-in-turns when the party outnumbers the team
  /** What the badge at the top may claim — see lib/opening-bar.ts. */
  soonestBar?: 'hours' | 'soonest' | 'off';
}
const OPEN: DayHours = { closed: false, openMinutes: 540, closeMinutes: 1080 };
const DEFAULT_RULES: BookingRules = {
  slotStepMinutes: 30, minLeadHours: 1, maxAdvanceDays: 60,
  allowCustomerChooseStaff: true, currency: 'USD', currencySymbol: '', symbolPosition: 'before',
  priceDecimals: 2, defaultPaymentMethod: 'onsite', onlinePaymentEnabled: true, payLaterEnabled: true, groupPolicy: 'strict',
  businessHours: [{ closed: true, openMinutes: 540, closeMinutes: 1080 }, OPEN, OPEN, OPEN, OPEN, OPEN, OPEN],
  daysOff: [],
};
const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', CAD: '$', AUD: '$', VND: '₫', JPY: '¥', SGD: '$' };
/**
 * Amounts arrive in the currency's smallest unit. Dollars have cents so 12345
 * is $123.45; the đồng has no sub-unit, so 250000 IS 250,000₫ and dividing it
 * would quote the customer a hundredth of the price on the page they book from.
 * Zero decimals therefore means no division, and a thousands separator, because
 * 250000₫ is unreadable without one.
 */
function fmtMoney(minorUnits: number, r: BookingRules): string {
  const s = r.currencySymbol || SYMBOLS[r.currency] || r.currency + ' ';
  const dec = r.priceDecimals ?? 2;
  const n = dec === 0
    ? Math.round(minorUnits).toLocaleString(bookLocale())
    : (minorUnits / 10 ** dec).toFixed(dec);
  return r.symbolPosition === 'after' ? `${n}${s}` : `${s}${n}`;
}

interface WdRule { day: number; categoryId: string | null; percent: number }
/** Run dates (salon-local YYYY-MM-DD, inclusive) — empty = open-ended. */
interface PromoWindow { startDate?: string | null; endDate?: string | null }
interface WeekdayDiscounts extends PromoWindow { enabled: boolean; message: string; rules: WdRule[] }
interface DateRule { startDate: string; endDate: string | null; categoryId: string | null; percent: number; label?: string }
interface DateDiscounts { enabled: boolean; rules: DateRule[] }
interface DepositPolicy { enabled: boolean; type: 'percent' | 'fixed'; percent: number; fixedCents: number; scope: 'all' | 'new' | 'repeat_noshow'; noShowThreshold: number; refundHours?: number; holdMinutes?: number; allowPayInFull?: boolean; fullLateKeep?: 'deposit' | 'all' }
interface PromoGift { gift: string; categoryId: string | null; categoryName: string | null; startDate: string; endDate: string }
interface Salon {
  name: string; slug: string; businessType?: string; timezone: string; address?: string | null; contactPhone?: string | null;
  branding?: { accentColor: string; logoUrl: string; logoScale?: number; seasonalTheme?: string; seasonBanner?: string; seasonPickedAt?: string; cartArt?: string; cartTitle?: string; cartHint?: string; buttonColor?: string; buttonTextColor?: string; socialStyle?: string }; booking?: BookingRules;
  /** The salon's connected channels (api common/social-links) — follow buttons. */
  social?: SocialLink[];
  weekdayDiscounts?: WeekdayDiscounts; dateDiscounts?: DateDiscounts; deposit?: DepositPolicy; cardFee?: { enabled: boolean; percent: number }; tax?: { servicePercent: number };
  partyDeposit?: { enabled: boolean; fromParty: number; perPersonCents: number };
  firstVisit?: { enabled: boolean; percent: number; message: string; rules?: { visit: number; percent: number }[]; gift?: string; oneGift?: boolean } & PromoWindow;
  groupDiscount?: { enabled: boolean; message: string; tiers: { minSize: number; percent: number }[] } & PromoWindow;
  /** rt711: what the salon's running promotion gives with a visit in its days. */
  promoGift?: PromoGift | null;
  /** rt727: a broken nail is fixed free for this many days after a visit (0 = not offered). */
  freeFixDays?: number;
  /** rt728: people who live or work nearby join once and come first. */
  neighbor?: NeighborDeal | null;
  /** rt729: the offers for new clients; who is new is checked when they book. */
  newOffers?: NewOffers | null;
  /** rt732: offers the staff honour in person (clinic, office, restaurant) */
  houseOffers?: { title: string; sub: string }[];
  /** rt546: the salon sells gift cards online. */
  giftShop?: boolean;
  rating?: { value: number; count: number } | null;
  /** ISO country of the salon; decides the language this page speaks. */
  country?: string;
  /** Public front-end tag ids (never secrets). adsId/adsLabel: Google Ads conversion. */
  analytics?: { ga4Id?: string; gtmId?: string; mode?: string; adsId?: string; adsLabel?: string } | null;
  /** Line of business (NAIL, DENTAL, CAFE…): the words this page uses. */
  industry?: string;
}
interface Addon { id: string; name: string; durationMinutes: number; priceCents: number; askAtBooking?: boolean }
interface Service { id: string; name: string; description?: string | null; durationMinutes: number; priceCents: number; discountPercent?: number; discountCents?: number; categoryId?: string | null; isFeatured?: boolean; priceFrom?: boolean; isFree?: boolean; imageUrl?: string | null; addons: Addon[] }
interface Category { id: string; name: string; icon?: string | null }
interface Staff {
  id: string; firstName: string; lastName: string | null; avatarUrl: string | null;
  /** Services this tech is linked to (their skills). Empty/absent = not restricted. */
  staffServices?: { serviceId: string }[];
  /** Days this tech works (0=Sun..6=Sat). Empty/absent = no schedule configured. */
  workingHours?: { dayOfWeek: number }[];
}
interface ServiceAvail {
  eligibleStaffIds: string[];
  staffBusy: Record<string, { start: string; end: string }[]>;
  /** rt400: the real visits only (absent from an older API). */
  staffBooked?: Record<string, { start: string; end: string }[]>;
  /** Times the salon blocked for everyone (Calendar → Block): never offered. */
  salonBusy?: { start: string; end: string }[];
  noStaff?: boolean;
  /** Salon has techs, but none lists this service — bookable via "Any" only. */
  unstaffed?: boolean;
}
interface Availability {
  eligibleStaffIds: string[];   // union across services (for the specific-tech path)
  staffBusy: Record<string, { start: string; end: string }[]>; // merged per tech
  /** rt400: each tech's real visits; null when the API did not say (older API). */
  staffBooked: Record<string, { start: string; end: string }[]> | null;
  /** Whole-salon blocks for the day — no slot inside them, whoever the tech. */
  salonBusy: { start: string; end: string }[];
  /** The salon has no technician on file at all — every open slot is bookable and the
   *  shop assigns someone afterwards. */
  noStaff?: boolean;
  /** One entry per picked service. This is what makes a specialist salon work: with
   *  "Any tech", a time is offered when EACH service has at least one free specialist
   *  — not necessarily the same person. The front desk assigns the right tech to each
   *  service line at check-in (the POS/walk-in board already supports per-line techs). */
  perService: ServiceAvail[];
  /** Same entries keyed by serviceId — used by the group matching. */
  perServiceById?: Record<string, ServiceAvail>;
}
type Slot = { start: Date; end: Date };
type Step = 1 | 2 | 3 | 4 | 5; // 1 services · 2 tech · 3 time · 4 confirm · 5 done

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The salon's promotions, in the shape lib/booking-promos reads. */
function promosOf(salon: Salon | null | undefined): Promos {
  return { weekday: salon?.weekdayDiscounts, dates: salon?.dateDiscounts, group: salon?.groupDiscount };
}
function promoPctFor(salon: Salon | null | undefined, date: Date | null, categoryId: string | null | undefined): number {
  return promoDeal(promosOf(salon), date, categoryId).pct;
}
/** What the menu says about a service's promotion. */
interface MenuDeal { pct: number; label: string | null; upcoming: string | null }
/** The service's own sale, for the badge: a percent, or (amount off) its rounded share — see lib/discount. */
function svcDiscount(s: Service | null): number { return s ? shownPercent(s) : 0; }
/** What it costs before any promotion: a percent or an amount off. */
function svcNetCents(s: Service | null): number { return s ? salePrice(s) : 0; }

/**
 * Treats the wall-clock digits of `local` as a time IN `timeZone` (the salon's
 * zone) and returns the matching UTC instant — so 3:00 PM means 3 PM at the salon
 * no matter what timezone the customer's phone is set to.
 */
/** rt242: "Times are salon time (Calgary, now 1:20 PM there)." — only when this device is in another zone. */
function salonZoneHint(tz: string | null | undefined): string {
  if (!tz) return '';
  try {
    const now = new Date();
    const at = (zone?: string) => now.toLocaleTimeString(bookLocale(), { hour: 'numeric', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) });
    if (at(tz) === at()) return '';
    const city = (tz.split('/').pop() || tz).replace(/_/g, ' ');
    return btf('Times are the salon\'s local time ({city}, now {time} there).', { city, time: at(tz) });
  } catch { return ''; }
}

function wallTimeToISO(local: Date, timeZone: string): string {
  const y = local.getFullYear(), mo = local.getMonth(), d = local.getDate(), h = local.getHours(), mi = local.getMinutes();
  const naiveUTC = Date.UTC(y, mo, d, h, mi);
  const dtf = new Intl.DateTimeFormat(uiLocale(), { timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const parts = dtf.formatToParts(new Date(naiveUTC));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  let hh = g('hour'); if (hh === 24) hh = 0;
  const asTz = Date.UTC(g('year'), g('month') - 1, g('day'), hh, g('minute'), g('second'));
  const offset = asTz - naiveUTC;
  return new Date(naiveUTC - offset).toISOString();
}

/**
 * Fire the ONE conversion the salon's ads care about — exactly once per booking,
 * through exactly one pipe. The layout loads a single tracking method per salon
 * (GTM or GA4, never both), and this mirrors that at event level:
 *   GTM present  -> dataLayer 'booking_completed' only (the container maps it);
 *   GA4 present  -> gtag 'purchase' only;
 *   neither      -> nothing locally.
 * A postMessage always goes to the parent page so an EMBEDDED form can be
 * measured in the salon website's own tag setup/session. No customer PII is
 * ever included — only booking id, value, currency and service names.
 */
const firedBookings = new Set<string>();
/** Each salon's Google Ads conversion, keyed by its slug so a booking can only ever report into its own salon's account. */
const adsBySlug = new Map<string, AdsConfig>();
function fireConversion(data: { id: string; valueCents: number; currency: string; slug: string; items: { id?: string; name: string; priceCents: number }[] }) {
  if (typeof window === 'undefined') return;
  if (!data.id) return; // transaction_id must be the backend booking id — never empty
  if (firedBookings.has(data.id)) return; // idempotent: never double-fire one booking
  firedBookings.add(data.id);
  const value = Math.round(data.valueCents) / 100;
  const items = data.items.map((it) => ({ ...(it.id ? { item_id: it.id } : {}), item_name: it.name, price: Math.round(it.priceCents) / 100, quantity: 1 }));
  const payload = { transaction_id: data.id, value, currency: (data.currency || 'USD').toUpperCase(), items };
  // EMBEDDED (iframe on the salon's website): the parent page owns measurement —
  // hand the conversion up and fire nothing locally, so it lands exactly once,
  // inside the website's own ad session. TOP WINDOW (direct / Google Maps / ads
  // to the booking link): measure right here through the one loaded method.
  let inFrame = false;
  try { inFrame = window.self !== window.top; } catch { inFrame = true; }
  if (!inFrame) {
    try {
      const w = window as unknown as { dataLayer?: Record<string, unknown>[]; gtag?: (...a: unknown[]) => void; google_tag_manager?: unknown };
      const route = conversionRoute(w as unknown as TagWindow);
      if (route === 'gtm') {
        w.dataLayer = w.dataLayer || [];
        w.dataLayer.push({ event: 'booking_completed', ...payload });
      } else if (route === 'ga4' && typeof w.gtag === 'function') {
        w.gtag('event', 'purchase', payload);
      }
    } catch { /* ignore */ }
    // Google Ads straight from the booking page, when the salon pasted its
    // conversion ID + label in Lumio. Separate from GTM/GA4 above.
    try {
      sendAdsConversion(adsBySlug.get(data.slug), { transaction_id: payload.transaction_id, value: payload.value, currency: payload.currency }, window as unknown as TagWindow);
    } catch { /* ignore */ }
    // Reserve with Google: the visit came from Google's own "Book online"
    // button (rwg_token cookie) → tell Google the booking happened. Partner id
    // is a public identifier set at build time; no token, no ping.
    try {
      const body = rwgConversion(document.cookie, process.env.NEXT_PUBLIC_RWG_PARTNER_ID, data.slug);
      if (body) { const r = rwgRequest(body, process.env.NEXT_PUBLIC_RWG_SANDBOX === '1'); void fetch(r.url, r.init).catch(() => undefined); }
    } catch { /* ignore */ }
  }
  // Embedded only: hand the conversion to the PARENT site — to a verified
  // origin, never '*'. The plugin passes its own origin in ?po=; if absent we
  // fall back to the referrer's origin (the page that framed us). No valid
  // target -> nothing is sent.
  if (inFrame) {
    try {
      const q = new URLSearchParams(window.location.search);
      const po = q.get('po') || '';
      let target = '';
      if (/^https?:\/\/[^/]+$/i.test(po)) target = po;
      else if (document.referrer) { try { target = new URL(document.referrer).origin; } catch { /* ignore */ } }
      if (target) {
        window.parent.postMessage({ type: 'lumio:booking_completed', schema_version: 1, salon_slug: data.slug, ...payload }, target);
      }
    } catch { /* ignore */ }
  }
}

export default function PublicBookingPage() {
  const params = useParams();
  const slug = String(params?.slug ?? '');
  const base = `${API_URL}/public/salons/${encodeURIComponent(slug)}`;
  const isMobile = useIsMobile();
  const embedded = useEmbedded();
  // rt565: the salon bar's real height (a seasonal bar, a long name or a wrapped
  // line makes it taller than 64px) — the service tabs pin right under it, never beneath it.
  const [topBarH, setTopBarH] = useState(0);
  const topBarRo = useRef<ResizeObserver | null>(null);
  const topBarRef = useCallback((el: HTMLDivElement | null) => {
    topBarRo.current?.disconnect(); topBarRo.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setTopBarH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el); topBarRo.current = ro;
  }, []);

  const [salon, setSalon] = useState<Salon | null>(null);
  // The page speaks the salon's language, not the visitor's. A Vietnamese shop
  // serves Vietnamese customers on any browser; a US shop keeps its English.
  setBookLang(bookLangForCountry(salon?.country));
  // …and in its trade's words (a clinic says "dentist"); NAIL until it loads.
  setBookIndustry(salon?.industry, salon?.name);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // Lines the salon takes walk-in only (never an appointment): a note, not a choice.
  const [walkInOnly, setWalkInOnly] = useState<{ id: string; name: string }[]>([]);
  // "Would you like a design?" — the salon requires an answer (yes or no) before the booking goes on.
  const [askAnswers, setAskAnswers] = useState<Record<string, 'yes' | 'no'>>({});
  // rt432 — bán thêm: "clients who book X often add Y", from this salon's own bookings. Offered once.
  const [pairs, setPairs] = useState<Record<string, { with: string; n: number; share: number; alts?: string[] }>>({});
  const [, setPopular] = useState<string[]>([]);
  /** rt468: the better version of a service (classic → gel manicure, 60 → 90 min). */
  const [upgrades, setUpgrades] = useState<Record<string, string>>({});
  const [upsellDone, setUpsellDone] = useState(false);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  /**
   * Offer code the visitor arrived with (campaign email/SMS link → ?offer=CODE).
   *
   * Remembered for 7 days, because the link is not always the last thing that
   * happens: an installed PWA can re-launch on its start_url (no query string),
   * a customer can bounce to their calendar and come back, or share the page
   * with the params trimmed. Losing the code there would quietly cost the
   * customer their offer and cost us the attribution.
   */
  /**
   * Put the campaign on the URL of a /gbp visit.
   *
   * This is for the analytics tags, not for the booking — the booking now reads
   * the path directly and cannot be broken by a URL that fails to change. The
   * layout used to do this with an inline <script> that never executed, so a
   * page_view from Google Maps was reported with no campaign for months.
   *
   * An effect runs late, after hydration, so a tag that already fired keeps its
   * uncredited page_view. That is strictly better than today, where nothing
   * fires it at all, and it is the earliest point that is guaranteed to run.
   */
  /**
   * This salon's Google Ads tag (conversion ID pasted in Lumio). Loaded from
   * here rather than the layout: an effect always runs, and the values come
   * with the page's own data. Top window only — an embedded form leaves
   * measurement to the salon's website.
   */
  useEffect(() => {
    if (typeof window === 'undefined' || !salon) return;
    let top = true;
    try { top = window.self === window.top; } catch { top = false; }
    if (!top) return;
    const cfg = adsConfigFrom(salon.analytics);
    // Keyed by the URL slug — the same value every fireConversion call passes.
    if (!cfg.adsId) { adsBySlug.delete(slug); return; }
    adsBySlug.set(slug, cfg);
    try { loadAdsTag(cfg.adsId, window as unknown as TagWindow, document as unknown as TagDocument); } catch { /* ignore */ }
  }, [salon, slug]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isGbpPath(window.location.pathname)) return;
    const next = gbpSearch(window.location.search);
    if (next) window.history.replaceState(null, '', window.location.pathname + next + window.location.hash);
  }, []);

  // Reserve with Google referral: keep the token 30 days (see lib/rwg.ts).
  useEffect(() => {
    if (typeof window === 'undefined' || !slug) return;
    const token = rwgTokenFrom(window.location.search);
    if (!token) return;
    try { for (const c of rwgCookies(token, slug, window.location.hostname)) document.cookie = c; } catch { /* ignore */ }
  }, [slug]);

  // A link that names the service (Google's service-level button, the
  // server-rendered menu, a salon's own deep link): ?service=<id> or
  // ?services=a,b pre-selects it once, the moment the menu is known.
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || typeof window === 'undefined' || !services.length) return;
    preselected.current = true;
    const q = new URLSearchParams(window.location.search);
    const ids = [q.get('service') ?? '', ...(q.get('services') ?? '').split(',')].map((x) => x.trim()).filter(Boolean);
    const valid = [...new Set(ids)].filter((id) => services.some((sv) => sv.id === id));
    if (!valid.length) return;
    setServiceId(valid[0]); setExtraServiceIds(valid.slice(1)); setAddonIds([]);
    // rt462: "Đặt lại như lần trước" from the account app — straight to the times.
    if (q.get('go') === 'time') setStep(3);
  }, [services]);
  // …with the same technician, once the team is known.
  const pickedTech = useRef(false);
  useEffect(() => {
    if (pickedTech.current || typeof window === 'undefined' || !staff.length) return;
    pickedTech.current = true;
    const tech = new URLSearchParams(window.location.search).get('staff') ?? '';
    if (tech && staff.some((x) => x.id === tech)) setStaffId(tech);
  }, [staff]);

  const [offerCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const KEY = 'lumio_offer';
    const TTL = 7 * 24 * 60 * 60 * 1000;
    const fromUrl = (new URLSearchParams(window.location.search).get('offer') || '').toUpperCase().slice(0, 16);
    try {
      if (fromUrl) {
        window.localStorage.setItem(KEY, JSON.stringify({ code: fromUrl, at: Date.now() }));
        return fromUrl;
      }
      const raw = window.localStorage.getItem(KEY);
      if (!raw) return '';
      const saved = JSON.parse(raw) as { code?: string; at?: number };
      if (!saved?.code || !saved.at || Date.now() - saved.at > TTL) { window.localStorage.removeItem(KEY); return ''; }
      return saved.code.toUpperCase().slice(0, 16);
    } catch { return fromUrl; }
  });
  const [step, setStep] = useState<Step>(1);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [extraServiceIds, setExtraServiceIds] = useState<string[]>([]);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [staffId, setStaffId] = useState('');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [avail, setAvail] = useState<Availability | null>(null);
  const [nearZip, setNearZip] = useState(''); // rt728
  const [offerPick, setOfferPick] = useState<PickKey | null>(null); // rt729: null = the best one
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', birthDate: '', partySize: '1' });
  // Home services (industry SERVICE): where to come. Sent as the booking's location.
  const [address, setAddress] = useState('');
  const askAddress = salon?.industry === 'SERVICE';
  const [paymentType, setPaymentType] = useState<'PAY_ONLINE' | 'PAY_LATER'>('PAY_LATER');
  // Pay the whole visit instead of the deposit — only where the salon allows it.
  const [payFull, setPayFull] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** rt278: the server refused the TIME (taken meanwhile, tech off, outside hours) — offer to pick again. */
  const [timeError, setTimeError] = useState(false);
  const [result, setResult] = useState<{ paymentStatus: string | null; tech?: { name: string; view: StaffPickView } | null; manageToken?: string } | null>(null);
  // Money due online right after booking (deposit or "pay now"). Until the
  // provider confirms it, the result screen says so — with the reason when it
  // failed and a button to try again — never "Pay at the salon".
  const [onlineDue, setOnlineDue] = useState<{
    bookingId: string; cents: number; kind: 'deposit' | 'full';
    /** What is still paid at the salon after this online payment. */
    restCents: number;
    /** When the unpaid hold releases the time (ms), or null when nothing is held. */
    heldUntil: number | null;
    phase: 'ready' | 'starting' | 'open' | 'checking' | 'failed' | 'paid'; error?: string;
    /** The salon's online provider ('paypal' offers the Venmo button). */
    provider?: string;
  } | null>(null);
  /** Venmo through the salon's PayPal — set only when the salon can take it (US dollars, PayPal connected). */
  const [venmo, setVenmo] = useState<VenmoConfig | null>(null);
  const patchDue = (p: Partial<NonNullable<typeof onlineDue>>) => setOnlineDue((d) => (d ? { ...d, ...p } : d));
  // A one-second clock for the "time held" countdown — only while money is owed.
  const [nowTs, setNowTs] = useState(() => Date.now());
  const holdTicking = !!onlineDue?.heldUntil && onlineDue.phase !== 'paid';
  useEffect(() => {
    if (!holdTicking) return;
    setNowTs(Date.now());
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [holdTicking]);
  // The visit cart. A customer who wants two different times books TWO visits:
  // finish one, press "add another", pick again. Saved visits sit here as chips
  // until one final Book creates them all. Contact details are shared.
  interface CartVisit {
    serviceId: string; extraServiceIds: string[]; addonIds: string[];
    staffId: string; slot: Slot; totalCents: number; label: string;
  }
  const [visitCart, setVisitCart] = useState<CartVisit[]>([]);
  // Group booking: friends who come along. The booker keeps the existing
  // selection states; each extra guest carries only a name and their services.
  // Everyone shares ONE time slot — that is what "coming together" means.
  interface ExtraGuest { name: string; serviceIds: string[]; addonIds?: string[] }
  const [extraGuests, setExtraGuests] = useState<ExtraGuest[]>([]);
  const [activeGuest, setActiveGuest] = useState(0); // 0 = the booker
  const isGroup = extraGuests.length > 0;
  const MAX_GUESTS = 4; // booker + 3 — parallel-capacity maths stays sane
  // What actually got created, for the confirmation screen.
  const [bookedVisits, setBookedVisits] = useState<string[]>([]);

  const rules = salon?.booking ?? DEFAULT_RULES;
  HIDE_PRICES = (rules as { showPricesOnBooking?: boolean }).showPricesOnBooking === false;
  // rt580: the salon may let a customer book with a phone OR an email
  PHONE_OPTIONAL = (rules as { requirePhoneOnline?: boolean }).requirePhoneOnline === false;
  const hidePrices = HIDE_PRICES;
  const baseAccent = salon?.branding?.accentColor || '#6366f1';
  // Effective accent = the salon's colour, unless they turned on a seasonal theme.
  const season = useMemo(() => seasonFor(salon?.branding?.seasonalTheme, new Date(), { country: seasonCountry(salon?.country, salon?.timezone), pickedAt: salon?.branding?.seasonPickedAt }), [salon?.branding?.seasonalTheme, salon?.branding?.seasonPickedAt, salon?.country, salon?.timezone]);
  const accent = season?.accent ?? baseAccent;
  // The salon's own button colours (Settings → Branding); empty = the accent.
  const btnVars = buttonVars(salon?.branding, accent);
  // rt729: the free nail has its own button, it is not one more line of the menu
  const tries = useMemo(() => tryIds(salon?.newOffers), [salon?.newOffers]); const trying = tries.includes(serviceId);
  const listed = useMemo(() => (tries.length ? services.filter((s) => !tries.includes(s.id)) : services), [services, tries]);
  const service = services.find((s) => s.id === serviceId) ?? null;
  const employee = staff.find((s) => s.id === staffId) ?? null;
  // The "choose your tech" step only earns its place when there are at least two
  // people to pick between AND the salon allows choosing. A solo shop — or one with
  // no team on file — skips it entirely: one less tap, and nothing to decide.
  const chooseStaff = rules.allowCustomerChooseStaff && staff.length >= 2;
  useEffect(() => {
    // When the step is skipped, keep the (hidden) tech sensible: a one-person shop
    // books that person by name; an empty team leaves it to the shop ("Any").
    if (staff.length === 1) setStaffId((prev) => prev || staff[0].id);
    else if (staff.length === 0) setStaffId('');
  }, [staff]);
  // The add-ons offered on a set of services (each service's own, its
  // category's and the whole menu's arrive merged per service from the API),
  // once each. Used for the booker AND for every friend she brings.
  const addonsFor = (ids: string[]): Addon[] => {
    const seen = new Set<string>(); const out: Addon[] = [];
    for (const id of ids) for (const a of services.find((sv) => sv.id === id)?.addons ?? []) if (!seen.has(a.id)) { seen.add(a.id); out.push(a); }
    return out;
  };
  const serviceAddons = addonsFor(serviceId ? [serviceId, ...extraServiceIds.filter((x) => x !== serviceId)] : []);
  // Only add-ons of services still in the cart count — dropping a service drops its extras.
  const selectedAddons = serviceAddons.filter((a) => addonIds.includes(a.id));
  // The extras the salon insists on asking about, and whether each has been answered.
  const askAddons = serviceAddons.filter((a) => a.askAtBooking);
  // A friend's answers are kept apart from the booker's: "g<n>:<addonId>".
  const askKey = (who: number, id: string) => (who === 0 ? id : `g${who}:${id}`);
  const guestAddons = (g: ExtraGuest) => addonsFor(g.serviceIds);
  const guestPicked = (g: ExtraGuest) => guestAddons(g).filter((a) => (g.addonIds ?? []).includes(a.id));
  const askPending = [
    ...askAddons.filter((a) => !askAnswers[a.id] && !addonIds.includes(a.id)),
    ...extraGuests.flatMap((g, k) => guestAddons(g).filter((a) => a.askAtBooking && !askAnswers[askKey(k + 1, a.id)] && !(g.addonIds ?? []).includes(a.id))),
  ];
  // What the open tab shows: the booker's add-ons, or the friend's whose tab is open.
  const viewGuest = activeGuest > 0 ? extraGuests[activeGuest - 1] ?? null : null;
  const viewAddonIds = viewGuest ? (viewGuest.addonIds ?? []) : addonIds;
  const setViewAddonIds = (fn: (p: string[]) => string[]) => {
    if (!viewGuest) { setAddonIds(fn); return; }
    const k = activeGuest - 1;
    setExtraGuests((gs) => gs.map((g, i) => (i === k ? { ...g, addonIds: fn(g.addonIds ?? []) } : g)));
  };
  const fmt = useCallback((c: number) => fmtMoney(c, rules), [rules]);

  // ---- cart -----------------------------------------------------------------
  // The first service picked stays the "primary" one under the hood (add-ons and
  // staff eligibility hang off it); the visitor only ever sees one flat cart.
  const pickedServiceIds = serviceId ? [serviceId, ...extraServiceIds.filter((x) => x !== serviceId)] : [];
  const toggleService = (id: string) => {
    setStaffId(''); setSlot(null);
    if (id === serviceId) {
      const rest = extraServiceIds.filter((x) => x !== id);
      setServiceId(rest[0] ?? ''); setExtraServiceIds(rest.slice(1));
      return;
    }
    if (extraServiceIds.includes(id)) { setExtraServiceIds((p) => p.filter((x) => x !== id)); return; }
    if (!serviceId) { setServiceId(id); setAddonIds([]); return; }
    setExtraServiceIds((p) => [...p, id]);
  };

  // Group tier the customer already qualifies for (party size is known
  // client-side). Mirrors the server rule exactly: ONE best % per line —
  // max(weekday/date promo, group tier) — never stacked.
  const partyN = parseInt(form.partySize, 10) || 1;

  // The day prices are quoted for: the day picked, or — before one is picked —
  // the salon's today. Quoting nothing until step 3 hid a Grand Opening from
  // the menu it was meant to sell; the price follows the day once it changes.
  const promos = promosOf(salon);
  const priceDay = selectedDate ?? todayInZone(salon?.timezone);

  // Prices: each service keeps its own discount + the best promo for its line.
  const lineAt = (s: Service, size: number) => {
    const promo = lineDeal(promos, priceDay, s.categoryId ?? null, size).pct;
    // rt278: a service saved with no length (0 min — Allure, Top Nails, … had
    // whole menus like that) is booked by the server as DEFAULT_SERVICE_MINUTES
    // (30) when it is the main service. The page counted 0 (then 15), offered
    // times the server then refused ("outside opening hours", "tech is busy").
    const mins = s.durationMinutes > 0 ? s.durationMinutes : (s.id === serviceId ? UNSET_SERVICE_MINUTES : 0);
    return { id: s.id, name: s.name, durationMinutes: mins, fullCents: s.priceCents, priceCents: afterPct(svcNetCents(s), promo), imageUrl: s.imageUrl ?? null, noPrice: !(s.priceCents > 0) && !s.isFree };
  };
  const lineFor = (s: Service) => lineAt(s, partyN);

  // The menu's word on each service: the deal on the quoted day, or — while no
  // day is picked — the best one coming up ("−20% from Oct 10", "−10% on Tue").
  const menuDeal = (s: Service): MenuDeal => {
    const deal = lineDeal(promos, priceDay, s.categoryId ?? null, partyN);
    if (deal.pct > 0) {
      return { pct: deal.pct, label: deal.label ?? (deal.source === 'group' ? bt('group deal') : selectedDate ? null : bt('today')), upcoming: null };
    }
    if (selectedDate) return { pct: 0, label: null, upcoming: null };
    const n = nextDeal(promos, priceDay, Math.min(Math.max(rules.maxAdvanceDays || 30, 1), 60), s.categoryId ?? null);
    if (!n) return { pct: 0, label: null, upcoming: null };
    const when = n.source === 'weekday' && n.date.getTime() - priceDay.getTime() < 7 * 86400000
      ? btf('on {day}', { day: bt(DOW_SHORT[n.date.getDay()]) })
      : btf('from {date}', { date: n.date.toLocaleDateString(bookLocale(), { month: 'short', day: 'numeric' }) });
    return { pct: 0, label: null, upcoming: `${n.label ? `${n.label} · ` : ''}−${n.pct}% ${when}` };
  };
  // The calendar marks a day with the deal THIS cart would get on it.
  const cartServices = pickedServiceIds.map((id) => services.find((sv) => sv.id === id)).filter((sv): sv is Service => !!sv);
  const dealOn = (d: Date) => cartServices.length
    ? Math.max(0, ...cartServices.map((sv) => lineDeal(promos, d, sv.categoryId ?? null, partyN).pct))
    : anyDealPct(promos, d);
  const cartLines = pickedServiceIds
    .map((id) => services.find((s) => s.id === id))
    .filter((s): s is Service => !!s)
    .map(lineFor);
  const addonLines = selectedAddons.map((a) => ({ id: a.id, name: a.name, durationMinutes: a.durationMinutes, fullCents: a.priceCents, priceCents: a.priceCents, addon: true }));
  const allLines: Line[] = [...cartLines, ...addonLines];
  const totalCents = allLines.reduce((s, l) => s + l.priceCents, 0);
  // Services whose price the tech quotes at the salon (no price on the menu).
  const unpricedN = allLines.filter((l) => l.noPrice).length;
  const fullCents = allLines.reduce((s, l) => s + l.fullCents, 0);
  const totalDuration = allLines.reduce((s, l) => s + l.durationMinutes, 0);
  const savingsCents = Math.max(0, fullCents - totalCents);
  const anyDiscount = savingsCents > 0;

  const dep = salon?.deposit;
  const salonDepCents = dep?.enabled && dep.scope === 'all' && service && totalCents > 0
    ? Math.min(totalCents, dep.type === 'fixed' ? dep.fixedCents : Math.round((totalCents * dep.percent) / 100))
    : 0;
  // The per-guest party deposit (sent only when the salon takes payments online); the server asks the larger.
  const partyCount = isGroup ? extraGuests.length + 1 : partyN;
  const pd = salon?.partyDeposit;
  const depositCents = Math.max(salonDepCents, pd?.enabled && partyCount >= pd.fromParty ? partyCount * pd.perPersonCents : 0);
  // What the card is charged today: the deposit plus the salon's card fee
  // (the server adds the same surcharge when it starts the checkout).
  const depositOnlyDueCents = depositCents + (depositCents > 0 && salon?.cardFee?.enabled ? Math.round((depositCents * salon.cardFee.percent) / 100) : 0);
  // The salon lets the client pay everything now instead (one person, one
  // visit, every price known — the server checks the same and charges its own figure).
  // rt238b: VAT is worked out at the till, so "pay everything now" would not be everything — offered only when the salon charges no VAT on services.
  const canPayFull = Boolean(dep?.allowPayInFull) && depositCents > 0 && !isGroup && visitCart.length === 0 && unpricedN === 0 && totalCents > depositCents && !((salon?.tax?.servicePercent ?? 0) > 0);
  const fullDueCents = totalCents + (salon?.cardFee?.enabled ? Math.round((totalCents * salon.cardFee.percent) / 100) : 0);
  const depositDueCents = canPayFull && payFull ? fullDueCents : depositOnlyDueCents;

  const removeLine = (id: string) => {
    if (addonIds.includes(id)) { setAddonIds((p) => p.filter((x) => x !== id)); return; }
    toggleService(id);
  };

  // ---- data -----------------------------------------------------------------
  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      // ONE round-trip for everything the page needs (was 4 parallel requests,
      // each re-resolving the slug + its own DB hit). Falls back to the 4-call
      // path only if an older backend has no /bootstrap yet.
      const bRes = await fetch(`${base}/bootstrap`);
      if (bRes.ok) {
        const boot = await bRes.json();
        setSalon(boot.salon); setServices(boot.services ?? []); setStaff(boot.staff ?? []); setCategories(boot.categories ?? []); setWalkInOnly(Array.isArray(boot.walkInOnly) ? boot.walkInOnly : []);
      } else if (bRes.status === 404) {
        // Distinguish "no salon" from "old backend without /bootstrap".
        const sRes = await fetch(base);
        if (!sRes.ok) { setLoadError(bt(sRes.status === 404 ? 'This booking page was not found.' : 'Could not load the salon.')); return; }
        const [salonData, servicesData, staffData, catData] = await Promise.all([
          sRes.json(),
          fetch(`${base}/services`).then((r) => r.json()).catch(() => []),
          fetch(`${base}/staff`).then((r) => r.json()).catch(() => []),
          fetch(`${base}/categories`).then((r) => r.json()).catch(() => []),
        ]);
        setSalon(salonData); setServices(servicesData ?? []); setStaff(staffData ?? []); setCategories(catData ?? []);
      } else { setLoadError(bt('Could not load the salon.')); return; }
    } catch { setLoadError(bt('Could not reach the booking service. Please try again later.')); }
    finally { setLoading(false); }
  }, [base]);
  useEffect(() => { if (slug) load(); }, [slug, load]);
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/upsell`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.pairs && typeof d.pairs === 'object') setPairs(d.pairs); if (d && Array.isArray(d.popular)) setPopular(d.popular); if (d && d.upgrades && typeof d.upgrades === 'object') setUpgrades(d.upgrades); }).catch(() => undefined);
  }, [slug]);
  // rt472 — does this salon work from a client's design (nail, lash, hair only),
  // and what does a design cost? Said BEFORE booking, so a client with a picture
  // knows the salon does it and does not leave; the photo is sent after booking.
  const [designMenu, setDesignMenu] = useState<{ enabled: boolean; currency?: string; minCents?: number | null; maxCents?: number | null } | null>(null);
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_URL}/public/design/salon/${encodeURIComponent(slug)}`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.enabled === 'boolean') setDesignMenu(d); }).catch(() => undefined);
  }, [slug]);
  const designOn = !!designMenu?.enabled;
  const designFee = (() => {
    const d = designMenu;
    if (!d?.enabled || d.minCents == null || d.maxCents == null) return '';
    const m = (c: number) => { try { return new Intl.NumberFormat(d.currency === 'VND' ? 'vi-VN' : 'en-US', { style: 'currency', currency: d.currency || 'USD', maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100); } catch { return `$${Math.round(c / 100)}`; } };
    return d.minCents === d.maxCents ? `+${m(d.minCents)}` : `+${m(d.minCents)} – ${m(d.maxCents)}`;
  })();
  /** A service that IS design work (nail art, 3D, charms…): the hint sits right under it. */
  const designNote = <><span aria-hidden>📷</span><span><b style={{ color: INK }}>{bt('Next:')}</b> {bt('send your design photo · optional')}</span></>;
  const isDesignService = (name: string) => /\b(design|art|nail art|3d|charm|hand[- ]?paint|vẽ|ve mong|french|ombre|chrome)\b/i.test(name);
  // rt444 — a client signed in to "Tài khoản của tôi" books AS themselves: their
  // name, phone and email are filled in, so the visit lands on their profile and
  // shows in their account with its points. "Đặt cho bạn" empties the boxes for
  // the friend and sends the client's invite code, so the referral is credited.
  const [acct, setAcct] = useState<{ firstName: string; lastName: string; phone: string; email: string; referral: { code: string; youGet: number; friendGets: number } | null } | null>(null);
  const [forFriend, setForFriend] = useState(false);
  const acctKey = `lumio_cust_${slug}`;
  useEffect(() => {
    if (!slug) return;
    let tok = '';
    try { tok = window.localStorage.getItem(acctKey) || ''; } catch { /* storage blocked */ }
    if (!tok) return;
    fetch(`${API_URL}/public/account/${encodeURIComponent(slug)}/profile`, { headers: { 'x-lumio-customer': tok } })
      .then((r) => {
        if (r.status === 401) { try { window.localStorage.removeItem(acctKey); } catch { /* */ } return null; }
        return r.ok ? r.json() : null;
      })
      .then((d) => {
        if (!d || typeof d.firstName !== 'string') return;
        setAcct(d);
        setForm((f) => ({ ...f, firstName: f.firstName || d.firstName, lastName: f.lastName || d.lastName, phone: f.phone || d.phone, email: f.email || d.email }));
      })
      .catch(() => undefined);
  }, [slug, acctKey]);
  const pickWho = (friend: boolean) => {
    if (!acct || friend === forFriend) return;
    setForFriend(friend);
    setForm((f) => (friend
      ? { ...f, firstName: '', lastName: '', phone: '', email: '', birthDate: '' }
      : { ...f, firstName: acct.firstName, lastName: acct.lastName, phone: acct.phone, email: acct.email }));
  };
  const signOutAcct = () => {
    try { window.localStorage.removeItem(acctKey); } catch { /* */ }
    setAcct(null); setForFriend(false);
    setForm((f) => ({ ...f, firstName: '', lastName: '', phone: '', email: '' }));
  };

  useEffect(() => {
    if (!salon) return;
    const r = salon.booking ?? DEFAULT_RULES;
    setPaymentType(r.defaultPaymentMethod === 'online' && r.onlinePaymentEnabled ? 'PAY_ONLINE' : 'PAY_LATER');
  }, [salon]);

  // Availability for the chosen date. With several services a technician must be
  // able to do ALL of them, so intersect eligibility and merge busy times.
  useEffect(() => {
    if (!selectedDate || !serviceId) { setAvail(null); return; }
    const d = ymd(selectedDate);
    const guestServiceIds = extraGuests.flatMap((g) => g.serviceIds);
    const ids = [...new Set([serviceId, ...extraServiceIds.filter((x) => x !== serviceId), ...guestServiceIds])];
    Promise.all(ids.map((sid) =>
      fetch(`${base}/availability?serviceId=${encodeURIComponent(sid)}&date=${d}`).then((r) => r.json()).catch(() => null),
    )).then((results) => {
      const valid = results.filter(Boolean) as ServiceAvail[];
      if (valid.length === 0) { setAvail(null); return; }
      // Union of everyone who can do at least one of the services, plus each tech's
      // merged busy times (their calendar is the same across services).
      const unionIds = new Set<string>();
      const staffBusy: Record<string, { start: string; end: string }[]> = {};
      const staffBooked: Record<string, { start: string; end: string }[]> = {};
      for (const r of valid) {
        for (const id of r.eligibleStaffIds) unionIds.add(id);
        for (const [id, arr] of Object.entries(r.staffBusy)) (staffBusy[id] ||= []).push(...arr);
        for (const [id, arr] of Object.entries(r.staffBooked ?? {})) (staffBooked[id] ||= []).push(...arr);
      }
      const byId: Record<string, ServiceAvail> = {};
      valid.forEach((r, i) => { if (ids[i]) byId[ids[i]] = r; });
      setAvail({
        eligibleStaffIds: [...unionIds],
        staffBusy,
        staffBooked: valid.every((r) => r.staffBooked) ? staffBooked : null,
        salonBusy: valid.flatMap((r) => r.salonBusy ?? []),
        noStaff: valid.every((r) => r.noStaff),
        // The booker's own services drive the single-visit logic…
        perService: ids
          .map((sid, i) => ({ sid, r: valid[i] }))
          .filter((x) => x.r && (x.sid === serviceId || extraServiceIds.includes(x.sid)))
          .map((x) => x.r),
        // …while the by-id map serves the group matching.
        perServiceById: byId,
      });
    }).catch(() => setAvail(null));
  }, [base, selectedDate, serviceId, extraServiceIds, extraGuests]);

  // ---- Online deposit (hosted provider modal) ----
  // Only runs when the salon has connected a real online provider AND a deposit
  // is due. The browser NEVER decides the outcome: after the modal closes we ask
  // our own server, which verifies the payment directly with the provider.
  function loadHelcimPay(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined') return resolve();
      if ((window as any).appendHelcimPayIframe) return resolve();
      const el = document.createElement('script');
      el.src = 'https://secure.helcim.app/helcim-pay/services/start.js';
      el.onload = () => resolve();
      el.onerror = () => reject(new Error('helcimpay-load-failed'));
      document.head.appendChild(el);
    });
  }

  // Providers that return a HOSTED PAGE URL (Square Payment Links): open it in
  // a new tab, then poll our server which verifies the payment with the
  // provider. Poll every 6s (public confirm endpoint is rate-limited 12/min).
  async function payDepositViaUrl(bookingId: string, url: string) {
    const tab = window.open(url, '_blank', 'noopener');
    // Browsers return null for a noopener tab even when it opened, so this
    // cannot tell a blocked popup apart; the retry button covers both.
    void tab;
    patchDue({ phase: 'open' });
    for (let i = 0; i < 100; i++) {
      await new Promise((s2) => setTimeout(s2, 6000));
      try {
        const c = await fetch(`${base}/bookings/${bookingId}/online-confirm`, { method: 'POST' });
        const cj = await c.json().catch(() => null);
        if (cj?.ok) { setResult((r) => ({ ...(r ?? {}), paymentStatus: 'PAID' })); patchDue({ phase: 'paid', error: undefined }); return; }
      } catch { /* transient network error — keep polling */ }
    }
    patchDue({ phase: 'failed', error: bt('We have not received the payment yet.') });
  }

  async function payDepositOnline(bookingId: string) {
    const fail = (error: string) => patchDue({ phase: 'failed', error });
    patchDue({ phase: 'starting', error: undefined });
    try {
      const r = await fetch(`${base}/bookings/${bookingId}/online-checkout`, { method: 'POST' });
      const j = await r.json().catch(() => null);
      // Say WHY — a silent return here once left customers on "Booking
      // received · Pay at the salon" while the unpaid hold cancelled them.
      if (!r.ok) return fail(String((j && (Array.isArray(j.message) ? j.message.join(', ') : j.message)) || btf('The payment could not start (error {code}).', { code: r.status })));
      if (typeof j?.amountCents === 'number' && j.amountCents > 0) patchDue({ cents: j.amountCents });
      if (j?.url && !j?.checkoutToken) { await payDepositViaUrl(bookingId, String(j.url)); return; }
      if (!j?.checkoutToken) return fail(bt('The payment page did not open. Please try again.'));

      try { await loadHelcimPay(); } catch { return fail(bt('The secure payment window could not load. Check your connection or turn off ad blockers, then try again.')); }
      const w = window as any;
      if (typeof w.appendHelcimPayIframe !== 'function') return fail(bt('The secure payment window could not load. Check your connection or turn off ad blockers, then try again.'));

      patchDue({ phase: 'open' });
      // HelcimPay posts `helcim-pay-js-<token>` with SUCCESS (approved),
      // ABORTED (declined — the window stays open so she can try another card)
      // or HIDE (closed). Only SUCCESS or HIDE ends the wait.
      let declined = '';
      const outcome = await new Promise<'success' | 'closed' | 'timeout'>((resolve) => {
        let done = false;
        const finish = (o: 'success' | 'closed' | 'timeout') => { if (!done) { done = true; window.removeEventListener('message', onMsg); resolve(o); } };
        const onMsg = (ev: MessageEvent) => {
          const d: any = ev.data;
          if (!d || typeof d !== 'object' || String(d.eventName || '') !== `helcim-pay-js-${j.checkoutToken}`) return;
          const st = String(d.eventStatus || '').toUpperCase();
          if (st === 'SUCCESS') finish('success');
          else if (st === 'HIDE') finish('closed');
          else if (st === 'ABORTED') {
            const m = typeof d.eventMessage === 'string' && d.eventMessage.length < 140 && !d.eventMessage.trim().startsWith('{') ? d.eventMessage.trim() : '';
            declined = bt('The card was declined. Nothing was charged — try again or use another card.') + (m ? ` (${m})` : '');
            patchDue({ error: declined });
          }
        };
        window.addEventListener('message', onMsg);
        w.appendHelcimPayIframe(j.checkoutToken);
        setTimeout(() => finish('timeout'), 15 * 60_000);
      });
      try { document.getElementById('helcimPayIframe')?.remove(); } catch { /* already gone */ }

      // Server-side verification — never the browser's word. Settlement can lag
      // a moment after SUCCESS, so retry briefly; a closed window is checked once
      // (she may have paid and then closed the receipt).
      patchDue({ phase: 'checking' });
      const tries = outcome === 'success' ? 6 : 1;
      for (let i = 0; i < tries; i++) {
        const c = await fetch(`${base}/bookings/${bookingId}/online-confirm`, { method: 'POST' });
        const cj = await c.json().catch(() => null);
        if (cj?.ok) { setResult((r) => ({ ...(r ?? {}), paymentStatus: 'PAID' })); patchDue({ phase: 'paid', error: undefined }); return; }
        if (i < tries - 1) await new Promise((s2) => setTimeout(s2, 2000));
      }
      fail(declined || (outcome === 'closed' ? bt('The payment window was closed before paying.') : bt('The payment was not completed.')));
    } catch {
      fail(bt('Network error. Please try again.'));
    }
  }

  async function submit() {
    if (!slot) return;
    setSubmitting(true); setError(null); setTimeError(false);

    // Multi-visit: create the saved visits first, one by one. Each is its own
    // appointment (own reminder, own cancel link). If one fails we stop and say
    // exactly which — the ones already created stand.
    const done: string[] = [];
    for (let i = 0; i < visitCart.length; i++) {
      const v = visitCart[i];
      try {
        const r = await fetch(`${base}/bookings`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceId: v.serviceId,
            serviceIds: [v.serviceId, ...v.extraServiceIds.filter((x) => x !== v.serviceId)],
            addonIds: v.addonIds, preferredStaffId: v.staffId || undefined,
            startTime: salon?.timezone ? wallTimeToISO(v.slot.start, salon.timezone) : v.slot.start.toISOString(),
            customerFirstName: form.firstName, customerLastName: form.lastName || undefined,
            customerEmail: form.email || undefined, customerPhone: form.phone || undefined,
            customerBirthDate: form.birthDate || undefined,
          location: askAddress ? address.trim() || undefined : undefined,
            partySize: parseInt(form.partySize, 10) || 1,
            smsConsent, neighborZip: nearZip.trim() || undefined,
            paymentType: 'PAY_LATER',
          }),
        });
        const b = await r.json().catch(() => null);
        if (!r.ok) {
          setError(`Visit ${i + 1} (${v.label}) could not be booked: ${(b && b.message) || r.status}. ${done.length ? bt('Your earlier visits WERE booked.') : ''}`);
          setVisitCart((c) => c.slice(i)); // keep only the not-yet-created ones
          setBookedVisits(done); setSubmitting(false);
          return;
        }
        done.push(v.label);
        if (b?.booking?.id) {
          fireConversion({ id: String(b.booking.id), valueCents: typeof b?.booking?.priceCents === 'number' ? b.booking.priceCents : v.totalCents, currency: rules.currency, slug, items: [] });
        }
      } catch {
        setError(`Network error while booking visit ${i + 1}. ${done.length ? bt('Your earlier visits WERE booked.') : bt('Please try again.')}`);
        setVisitCart((c) => c.slice(i));
        setBookedVisits(done); setSubmitting(false);
        return;
      }
    }

    try {
      const res = await fetch(`${base}/bookings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId,
          serviceIds: [serviceId, ...extraServiceIds.filter((x) => x !== serviceId)],
          addonIds: selectedAddons.map((a) => a.id), preferredStaffId: staffId || undefined,
          startTime: salon?.timezone ? wallTimeToISO(slot.start, salon.timezone) : slot.start.toISOString(),
          customerFirstName: form.firstName, customerLastName: form.lastName || undefined,
          customerEmail: form.email || undefined, customerPhone: form.phone || undefined,
          customerBirthDate: form.birthDate || undefined,
          location: askAddress ? address.trim() || undefined : undefined,
          partySize: isGroup ? extraGuests.length + 1 : (parseInt(form.partySize, 10) || 1),
          ...(isGroup ? { notes: `Group booking (${extraGuests.length + 1} people)` } : {}),
          // The whole party in ONE request: the server books the guests on the
          // back of this validated booking (a guest has no phone of their own,
          // and a separate public booking without one is refused).
          ...(isGroup ? { guests: extraGuests.map((g, gi) => ({ firstName: g.name.trim() || `Guest ${gi + 2}`, serviceIds: g.serviceIds, ...(guestPicked(g).length ? { addonIds: guestPicked(g).map((a) => a.id) } : {}) })) } : {}),
          smsConsent, offerPick: chosen?.key,
          neighborZip: forFriend ? undefined : nearZip.trim() || undefined,
          referralCode: (forFriend && acct?.referral?.code) || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ref') : null) || undefined,
          // Campaign attribution: capture UTM from THIS page's URL. For plugin
          // embeds the plugin forwards the parent page's UTM into the iframe src,
          // so window.location.search has them in both flows.
          ...(() => {
            if (typeof window === 'undefined') return {};
            const q = new URLSearchParams(window.location.search);
            const g = (k: string) => q.get(k) || undefined;
            // Landing snapshot: the plugin forwards the WEBSITE's stored
            // first-party attribution as lumio_lu / lumio_rf / lumio_at; on the
            // hosted page this window IS the landing context.
            return {
              // Promo code from a campaign link — travels with the booking so the
              // till applies it without the customer reciting anything. Falls back
              // to the remembered code when the PWA re-launched without params.
              offerCode: offerCode || undefined,
              // The /gbp route names its own campaign, from the PATH.
              //
              // It used to name it from the URL, stamped by an inline script in
              // the layout that was in the page and never executed — React
              // inserts nested-layout markup, and an inserted <script> does not
              // run. So every customer arriving from Google Maps carried no utm
              // and was filed as an untagged hosted link. A path cannot be
              // stripped by a redirect or lost in a PWA relaunch; a query string
              // can, and was.
              ...gbpAttribution(window.location.pathname, {
                utmSource: g('utm_source'), utmMedium: g('utm_medium'),
                utmCampaign: g('utm_campaign'),
                // Google's own "Book online" button (Reserve with Google) leaves a
                // token cookie; the booking says so, apart from a pasted link.
                utmContent: g('utm_content') || (readCookie(document.cookie, RWG_COOKIE) ? 'rwg_button' : undefined),
              }),
              utmTerm: g('utm_term'), gclid: g('gclid'), gbraid: g('gbraid'), wbraid: g('wbraid'),
              attrLandingUrl: (g('lumio_lu') || window.location.href).slice(0, 900),
              attrReferrer: (g('lumio_rf') || document.referrer || '').slice(0, 900) || undefined,
              attrCapturedAt: g('lumio_at') || new Date().toISOString(),
            };
          })(),
          paymentType: (visitCart.length > 0 || isGroup) ? 'PAY_LATER' : paymentType,
          ...(canPayFull && payFull ? { payInFull: true } : {}),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = String((body && body.message) || `Booking failed (${res.status})`);
        // Internal reason codes ("BLOCKED:", "TIME_OFF:") are for the desk, not the customer.
        setError(msg.replace(/^[A-Z_]{4,}:\s*/, ''));
        setTimeError(res.status === 409 || /busy|booked|taken|off |opening hours|closed|another time|another day|no longer free/i.test(msg));
        return;
      }
      // rt355: who does it, and whether the customer picked them or the salon placed them.
      const techOf = (x: { assignedStaff?: { id?: string; firstName?: string } | null; assignedStaffId?: string | null; preferredStaffId?: string | null; staffPick?: string | null; source?: string | null } | null | undefined) => {
        if (!x) return null;
        const view = staffPickView(x as never);
        return { name: x.assignedStaff?.firstName ?? '', view };
      };
      const myTech = techOf(body?.booking);
      setResult({ paymentStatus: body?.payment?.status ?? null, tech: myTech, manageToken: typeof body?.manageToken === 'string' ? body.manageToken : undefined });
      const when = `${slot.start.toLocaleDateString(bookLocale(), { weekday: 'short', month: 'short', day: 'numeric' })} · ${fmtTime(slot.start)}`;
      const booked = [...done, `${when} · ${allLines.map((l) => l.name).join(', ')}${isGroup ? ` — ${form.firstName || 'You'}` : ''}${isGroup && myTech ? ` · ${techPhrase(myTech)}` : ''}${(() => { const g = givenWords(body?.booking?.newOffer, fmtShort, bookLang() === 'vi'); return g ? ` · ${g}, ${fmt(body.booking.priceCents)}` : ''; })()}`];

      // Group guests were booked by the server in the same request — read back
      // what happened to each one. Only a name was sent (no phone/email), so
      // the CRM never merges a friend into the booker's record.
      const guestOut = Array.isArray(body?.guests) ? (body.guests as { name: string; ok: boolean; id?: string; priceCents?: number; error?: string; staffName?: string | null; staffPick?: string | null }[]) : [];
      const failed: string[] = [];
      extraGuests.forEach((g, gi) => {
        const gName = g.name.trim() || `Guest ${gi + 2}`;
        const r = guestOut[gi];
        if (r?.ok) {
          const names = [...g.serviceIds.map((sid) => services.find((sv) => sv.id === sid)?.name), ...guestPicked(g).map((a) => a.name)].filter(Boolean).join(', ');
          booked.push(`${when} · ${names} — ${gName}${r.staffName ? ` · ${techPhrase({ name: r.staffName, view: staffPickView({ staffPick: r.staffPick, assignedStaffId: 'x', preferredStaffId: null, source: 'hosted' }) })}` : ` · ${bt('The salon is assigning a technician')}`}`);
          if (r.id) fireConversion({ id: String(r.id), valueCents: typeof r.priceCents === 'number' ? r.priceCents : 0, currency: rules.currency, slug, items: [] });
        } else {
          failed.push(gName);
        }
      });
      if (failed.length) {
        setError(`${failed.join(', ')}: ${bt('could not be added. Your own booking IS confirmed — please call the salon to add them.')}`);
      }

      setBookedVisits(booked);
      setVisitCart([]);
      if (body?.booking?.id) {
        fireConversion({
          id: String(body.booking.id),
          // Trust the server's figure for the booked value; the client total is
          // only a fallback for older API responses.
          valueCents: typeof body?.booking?.priceCents === 'number' ? body.booking.priceCents : totalCents,
          currency: rules.currency,
          slug,
          items: allLines.map((l) => ({ id: l.id, name: l.name, priceCents: l.priceCents })),
        });
      }
      setStep(5);
      // Salon has a real online provider + a deposit (or the whole visit, "pay
      // now") is due -> collect it now, in the provider's own page.
      if (body?.onlineProvider && ((body?.depositCents ?? 0) > 0 || (body?.payNowCents ?? 0) > 0) && body?.booking?.id) {
        const full = (body?.fullCents ?? 0) > 0;
        const dep = !full && (body?.depositCents ?? 0) > 0;
        const price = typeof body?.booking?.priceCents === 'number' ? body.booking.priceCents : totalCents;
        const holdMin = dep || full ? (salon?.deposit?.holdMinutes ?? 30) : 0;
        // PayPal salons: the customer CHOOSES — Venmo, or PayPal / card — on
        // our page first. (Opening PayPal's tab on its own after a network
        // call is also what popup blockers stop.) Others open as before.
        const viaPaypal = String(body.onlineProvider) === 'paypal';
        setOnlineDue({
          bookingId: String(body.booking.id), cents: full ? body.fullCents : dep ? body.depositCents : body.payNowCents, kind: dep ? 'deposit' : 'full',
          restCents: dep ? Math.max(0, price - body.depositCents) : 0,
          heldUntil: holdMin > 0 ? Date.now() + holdMin * 60_000 : null,
          phase: viaPaypal ? 'ready' : 'starting',
          provider: String(body.onlineProvider),
        });
        if (viaPaypal) {
          fetch(`${base}/pay-options`).then((r) => (r.ok ? r.json() : null)).then((o) => setVenmo(o?.venmo ?? null)).catch(() => setVenmo(null));
        } else {
          void payDepositOnline(String(body.booking.id));
        }
      } else {
        setOnlineDue(null);
      }
    } catch { setError(bt('Network error. Please try again.')); }
    finally { setSubmitting(false); }
  }

  /** Freeze the on-screen selection into the cart and start a fresh visit. */
  function addAnotherVisit() {
    if (!slot) return;
    const names = allLines.map((l) => l.name).join(', ');
    const when = `${slot.start.toLocaleDateString(bookLocale(), { weekday: 'short', month: 'short', day: 'numeric' })} · ${fmtTime(slot.start)}`;
    setVisitCart((c) => [...c, {
      serviceId, extraServiceIds, addonIds: selectedAddons.map((a) => a.id), staffId, slot,
      totalCents, label: `${when} · ${names}`,
    }]);
    // Clear only the visit itself — the customer's details carry over.
    setServiceId(''); setExtraServiceIds([]); setAddonIds([]); setStaffId('');
    setSlot(null); setAvail(null); setSelectedDate(null); setError(null);
    setStep(1);
    // Online deposit flows redirect to a payment page, which can only settle
    // ONE booking — multi-visit is therefore pay-at-salon.
    setPaymentType('PAY_LATER');
  }

  function removeCartVisit(i: number) {
    setVisitCart((c) => c.filter((_, k) => k !== i));
  }

  // Something is still owed online for the booking just made.
  const duePending = !!onlineDue && onlineDue.phase !== 'paid' && result?.paymentStatus !== 'PAID';

  function reset() {
    setStep(1); setSelectedDate(null); setServiceId(''); setExtraServiceIds([]); setAddonIds([]); setStaffId(''); setSlot(null);
    setAvail(null); setForm({ firstName: '', lastName: '', email: '', phone: '', birthDate: '', partySize: '1' }); setAddress('');
    setPaymentType('PAY_LATER'); setResult(null); setError(null); setOnlineDue(null);
    setVisitCart([]); setBookedVisits([]);
    setExtraGuests([]); setActiveGuest(0);
  }

  // Embedded: bring the widget back into view when the step changes.
  const prevStep = useRef(step);
  useEffect(() => {
    const changed = prevStep.current !== step;
    prevStep.current = step;
    if (!changed || !embedded) return;
    try { window.parent.postMessage({ type: 'lumio-embed-scroll-into-view' }, '*'); } catch { /* ignore */ }
    window.scrollTo({ top: 0 });
  }, [step, embedded]);
  useEffect(() => { if (!embedded) window.scrollTo({ top: 0, behavior: 'smooth' }); }, [step, embedded]);

  // ---- embed on a phone: a launcher card that opens the form full-screen -------
  // Inside a content-sized iframe there is no viewport, so sticky headers and fixed
  // action bars can only ever be faked — and on a phone the fake always loses: the
  // page fights the scroll and the Continue button hides at the end of the menu.
  // So on a phone the embed shows a card; tapping it makes the frame take over the
  // screen (still on the salon's site) and from that moment the form has a real
  // viewport and behaves exactly like the hosted booking page.
  const [expanded, setExpanded] = useState(false);
  const launcher = embedded && isMobile && !expanded;
  const fullscreen = embedded && isMobile && expanded;
  /** true when the form owns a real viewport: hosted page, or a full-screen embed. */
  const asPage = !embedded || fullscreen;

  const openFull = () => {
    try { window.parent.postMessage({ type: 'lumio-embed-expand' }, '*'); } catch { /* ignore */ }
    setExpanded(true);
  };
  const closeFull = () => {
    try { window.parent.postMessage({ type: 'lumio-embed-collapse' }, '*'); } catch { /* ignore */ }
    setExpanded(false);
  };
  useEffect(() => {
    if (!fullscreen) return;
    document.documentElement.style.height = 'auto';
    document.body.style.height = 'auto';
    document.body.style.overflow = 'auto';
    window.scrollTo(0, 0);
  }, [fullscreen]);

  // ---- where we are on the visitor's screen (desktop embed only) ---------------
  const { subscribe, enabled: pinning } = useHostViewport(embedded && !isMobile);
  // Desktop embed: the frame has no viewport of its own, so `sticky` does nothing.
  // We pin the header and the summary to the visitor's screen with a transform,
  // bounded by the block each of them belongs to.
  // The header is NOT pinned in an embed on purpose: it carries no controls the
  // visitor needs while scrolling a menu (the salon's own site header is right
  // above it anyway), and one more transformed layer per frame is one more thing
  // for the phone to composite. It scrolls away like any other block.
  const cartPin = usePin(subscribe, pinning, 'top', 14);

    // ---- validation -----------------------------------------------------------
  const emailOk = !form.email.trim() || isValidEmail(form.email);
  const phoneOk = isValidPhone(form.phone) || (PHONE_OPTIONAL && !form.phone.trim() && !!form.email.trim() && isValidEmail(form.email));
  const infoOk = form.firstName.trim().length > 0 && phoneOk && emailOk;

  if (loading) return <Shell accent="#6366f1" fullscreen={false}><BookingSkeleton /></Shell>;
  if (loadError) return <Shell accent="#6366f1" fullscreen={false}><Center>{loadError}</Center></Shell>;
  if (salon && salon.businessType === 'RESTAURANT') return <RestaurantReserve slug={slug} salon={salon} />;

  const canContinue =
    step === 1 ? (pickedServiceIds.length > 0 && extraGuests.every((g) => g.serviceIds.length > 0) && askPending.length === 0) :
    step === 2 ? true :
    step === 3 ? !!slot :
    step === 4 ? infoOk && !submitting : false;

  // What the customer will actually pay across EVERYTHING being booked today —
  // every visit in the cart plus the one on screen, or every guest in a group.
  // Without this the panel says "$33.30" while the salon will charge for three
  // visits. Guest services use catalog prices (any extra discount the salon
  // applies can only make the real bill smaller, never bigger).
  const cartCents = visitCart.reduce((s, v) => s + v.totalCents, 0);
  const guestCents = extraGuests.reduce(
    (s, g) => s + g.serviceIds.reduce((x, sid) => {
      const sv = services.find((v) => v.id === sid);
      return x + (sv ? lineAt(sv, 1).priceCents : 0);
    }, 0) + guestPicked(g).reduce((x, a) => x + a.priceCents, 0),
    0,
  );
  const grand =
    visitCart.length > 0 ? { count: visitCart.length + 1, cents: cartCents + totalCents, kind: 'visits' as const } :
    isGroup ? { count: extraGuests.length + 1, cents: guestCents + totalCents, kind: 'guests' as const } :
    null;
  // Group booking: the cart lists EVERY person with their own services and
  // subtotal, not just the person whose tab is open. One total at the bottom.
  const party: Party | null = isGroup
    ? [
        { name: bt('You'), lines: allLines, cents: totalCents, minutes: totalDuration },
        ...extraGuests.map((g, k) => {
          const ls: Line[] = g.serviceIds
            .map((id) => services.find((sv) => sv.id === id))
            .filter((sv): sv is Service => !!sv)
            .map((sv): Line => lineAt(sv, 1))
            .concat(guestPicked(g).map((a): Line => ({ id: a.id, name: a.name, durationMinutes: a.durationMinutes, fullCents: a.priceCents, priceCents: a.priceCents, addon: true })));
          return { name: g.name.trim() || btf('Guest {n}', { n: k + 2 }), lines: ls, cents: ls.reduce((x, l) => x + l.priceCents, 0), minutes: ls.reduce((x, l) => x + l.durationMinutes, 0) };
        }),
      ]
    : null;
  // rt729: what each person of this visit may choose from. The booker chooses; the group offer goes to everybody whose bill is large enough.
  const offerCtx = (svcs: Service[], extra: number, now: number): VisitCtx => {
    const ticket = svcs.reduce((a, s) => a + svcNetCents(s), 0) + extra; const at = slot ? new Date(salon?.timezone ? wallTimeToISO(slot.start, salon.timezone) : slot.start.toISOString()).getTime() : now;
    const pg = salon?.promoGift; const d = slot ? dayKey(slot.start) : ''; const event = pg && d >= pg.startDate && d <= pg.endDate && (!pg.categoryId || svcs.some((s) => s.categoryId === pg.categoryId)) ? pg.gift : '';
    return { sameDay: !!slot && d === dayKey(todayInZone(salon?.timezone)), lead: Math.max(0, (at - now) / 60_000), party: partyCount, ticket, pctCents: Math.max(0, ticket - svcs.reduce((a, s) => a + lineFor(s).priceCents, 0) - extra), eventGift: event, ...visitOf(svcs.map((s) => ({ name: s.name, cat: categories.find((c) => c.id === s.categoryId)?.name ?? null })), salon?.newOffers) };
  };
  const addonCents = selectedAddons.reduce((a, x) => a + x.priceCents, 0); const myCtx = offerCtx(cartServices, addonCents, Date.now());
  const offers: PageChoice[] = step === 4 && slot && !trying && visitCart.length === 0 && unpricedN === 0 ? pageChoices(salon?.newOffers, myCtx) : [];
  const chosen = offers.find((x) => x.key === offerPick) ?? offers[0] ?? null;
  // what the friends pay with the group offer, each on their own bill
  const friendsWith = isGroup && salon?.newOffers?.trio ? extraGuests.reduce((sum, g) => { const c = offerCtx(g.serviceIds.map((id) => services.find((s) => s.id === id)).filter((s): s is Service => !!s), guestPicked(g).reduce((a, x) => a + x.priceCents, 0), Date.now()); const t = pageChoices(salon.newOffers, c).find((x) => x.key === 'trio'); return sum + (t && t.cents > c.pctCents ? totalWith(t, c) : c.ticket - c.pctCents); }, 0) : guestCents;
  /** "$10", not "$10.00", in a line of words */
  const fmtShort = (c: number) => fmt(c).replace(/[.,]00(?=\D*$)/, (x) => ((rules.priceDecimals ?? 2) === 2 ? '' : x));
  const startTry = (tryId: string) => { setServiceId(tryId); setExtraServiceIds([]); setAddonIds([]); setStaffId(''); setSlot(null); setSelectedDate(todayInZone(salon?.timezone)); setStep(3); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const removeFor = (who: number, id: string) => {
    if (who === 0) { removeLine(id); return; }
    setExtraGuests((gs) => gs.map((g, k) => (k === who - 1 ? { ...g, serviceIds: g.serviceIds.filter((x) => x !== id), addonIds: (g.addonIds ?? []).filter((x) => x !== id) } : g)));
    setSlot(null);
  };

  // The add-ons of ONE picked service, shown right under its card (it used to
  // sit below the whole menu, where nobody scrolled to it): the salon's
  // "ask first" questions, then the extras to tick — the same blocks as
  // before. A shared extra appears once, under the first picked service.
  const addonOwner = new Map<string, string>();
  for (const id of (viewGuest ? viewGuest.serviceIds : pickedServiceIds)) {
    for (const a of services.find((sv) => sv.id === id)?.addons ?? []) if (!addonOwner.has(a.id)) addonOwner.set(a.id, id);
  }
  const addonBlockFor = (sv: Service) => {
    const mine = (sv.addons ?? []).filter((a) => addonOwner.get(a.id) === sv.id);
    if (!mine.length) return null;
    const asks = mine.filter((a) => a.askAtBooking);
    const opts = mine.filter((a) => !a.askAtBooking);
    return (
      <div style={{ margin: '0 0 6px' }}>
                  {asks.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <SectionLabel accent={accent}>{bt('A quick question')}</SectionLabel>
                      <div style={{ display: 'grid', gap: 10 }}>
                        {asks.map((a) => {
                          const yes = viewAddonIds.includes(a.id);
                          const no = !yes && askAnswers[askKey(activeGuest, a.id)] === 'no';
                          const pick = (v: 'yes' | 'no') => {
                            setAskAnswers((p) => ({ ...p, [askKey(activeGuest, a.id)]: v }));
                            setViewAddonIds((p) => (v === 'yes' ? (p.includes(a.id) ? p : [...p, a.id]) : p.filter((x) => x !== a.id)));
                            setSlot(null);
                          };
                          return (
                            <div key={a.id} style={{ ...rowCard, display: 'block', borderColor: yes || no ? '#e6eaf2' : accent, background: '#fff' }}>
                              <div style={rowTitle}>{btf('Would you like {name}?', { name: a.name })}</div>
                              <div style={rowMeta}>{a.durationMinutes > 0 && <>⏳ +{btf('{n} min', { n: a.durationMinutes })} <span style={{ color: 'var(--ccbd5e1)' }}>|</span> </>}{!hidePrices && <b style={{ color: accent }}>+{fmt(a.priceCents)}</b>}{a.durationMinutes > 0 ? bt(' · we block the extra time so you are never rushed') : ''}</div>
                              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                <button type="button" onClick={() => pick('yes')} style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: `2px solid ${yes ? accent : '#e6eaf2'}`, background: yes ? '#fffaf0' : '#fff', color: '#1e293b', fontWeight: 700, cursor: 'pointer' }}>{bt('Yes, please')}</button>
                                <button type="button" onClick={() => pick('no')} style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: `2px solid ${no ? accent : '#e6eaf2'}`, background: no ? '#fffaf0' : '#fff', color: '#1e293b', fontWeight: 700, cursor: 'pointer' }}>{bt('No, thanks')}</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {opts.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <SectionLabel accent={accent}>{btf('Add-ons for {name}', { name: sv.name })}</SectionLabel>
                      <div style={{ display: 'grid', gap: 10, alignContent: 'start', alignItems: 'start', gridAutoRows: 'min-content' }}>
                        {opts.map((a) => {
                          const on = viewAddonIds.includes(a.id);
                          return (
                            <button key={a.id} type="button" className="lumio-row"
                              onClick={() => { setViewAddonIds((p) => p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id]); setSlot(null); }}
                              style={{ ...rowCard, borderColor: on ? accent : '#e6eaf2', background: on ? '#fffaf0' : '#fff' }}>
                              <span style={{ flex: 1, textAlign: 'left' }}>
                                <span style={rowTitle}>{a.name}</span>
                                <span style={rowMeta}>{a.durationMinutes > 0 && <>⏳ {btf('{n} min', { n: a.durationMinutes })} <span style={{ color: 'var(--ccbd5e1)' }}>|</span> </>}{!hidePrices && <><b style={{ color: accent }}>+{salon?.cardFee?.enabled && salon.cardFee.percent > 0 ? <>💵 </> : null}{fmt(a.priceCents)}</b>{salon?.cardFee?.enabled && salon.cardFee.percent > 0 && <span style={{ color: '#8fa0bb', fontWeight: 600 }}> · 💳 +{fmt(Math.round(a.priceCents * (1 + salon.cardFee.percent / 100)))}</span>}</>}</span>
                              </span>
                              <PlusCheck on={on} accent={accent} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
      </div>
    );
  };

  // rt468 — the one suggestion, about the service picked: its better version
  // first, else an extra that goes on it. Never another service.
  const upsellTarget = ((): { from: string; partner: Service; often: boolean; kind: 'upgrade' | 'extra' } | null => {
    if (upsellDone || activeGuest !== 0) return null;
    for (const id of pickedServiceIds) {
      const up = upgrades[id] ? services.find((x) => x.id === upgrades[id]) : undefined;
      if (up && !pickedServiceIds.includes(up.id)) return { from: id, partner: up, often: false, kind: 'upgrade' };
      // the salon's own add-ons for this service are already on screen
      if ((services.find((x) => x.id === id)?.addons ?? []).length) continue;
      const p = pairs[id];
      for (const cand of p ? [p.with, ...(p.alts ?? [])] : []) {
        const partner = services.find((x) => x.id === cand);
        if (partner && !pickedServiceIds.includes(partner.id)) return { from: id, partner, often: (p?.n ?? 0) > 0 && cand === p?.with, kind: 'extra' };
      }
    }
    return null;
  })();
  const takeUpgrade = (from: string, to: string) => {
    if (serviceId === from) { setServiceId(to); setAddonIds([]); }
    else setExtraServiceIds((prev) => prev.map((x) => (x === from ? to : x)));
    setUpsellDone(true);
  };
  const upsellFor = (sv: Service) => {
    if (!upsellTarget || upsellTarget.from !== sv.id) return null;
    const b = upsellTarget.partner;
    return (
      <div style={{ margin: '8px 0 6px', padding: '12px 14px', borderRadius: 12, border: `1.5px dashed ${tint(accent, 0.55)}`, background: tint(accent, 0.05) }}>
        <div style={{ fontSize: 13, color: '#5b6b85', marginBottom: 4 }}>{upsellTarget.kind === 'upgrade' ? btf('Upgrade {a} to', { a: sv.name }) : upsellTarget.often ? btf('Clients who book {a} often add', { a: sv.name }) : btf('Add to your {a}', { a: sv.name })}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px', minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: INK, fontSize: 15 }}>{b.name}</div>
            <div style={{ fontSize: 13, color: '#5b6b85' }}>
              {hidePrices ? null : upsellTarget.kind === 'upgrade'
                ? (salePrice(b) > salePrice(sv) ? <b style={{ color: accent }}>+{fmt(salePrice(b) - salePrice(sv))}</b> : null)
                : (b.priceCents > 0 && !b.isFree ? <b style={{ color: accent }}>+{fmt(salePrice(b))}</b> : null)}
              {upsellTarget.kind === 'upgrade'
                ? (b.durationMinutes > sv.durationMinutes && sv.durationMinutes > 0 ? <> · +{btf('{n} min', { n: b.durationMinutes - sv.durationMinutes })}</> : null)
                : (b.durationMinutes > 0 ? <> · +{btf('{n} min', { n: b.durationMinutes })}</> : null)}
            </div>
          </div>
          <button type="button" onClick={() => { if (upsellTarget.kind === 'upgrade') takeUpgrade(sv.id, b.id); else { toggleService(b.id); setUpsellDone(true); } }}
            style={{ padding: '9px 16px', borderRadius: 10, border: 'none', background: accent, color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{upsellTarget.kind === 'upgrade' ? bt('Upgrade') : bt('Add')}</button>
          <button type="button" onClick={() => setUpsellDone(true)}
            style={{ padding: '9px 10px', borderRadius: 10, border: 'none', background: 'none', color: '#5b6b85', fontSize: 14, cursor: 'pointer' }}>{bt('No thanks')}</button>
        </div>
      </div>
    );
  };

  const ctaLabel =
    step === 4 ? (submitting ? (depositCents > 0 ? bt('Holding your time\u2026') : bt("Booking\u2026")) : depositCents > 0 ? btf('Continue to payment · {amount}', { amount: fmt(depositDueCents) }) : isGroup ? btf('Book for {n}', { n: extraGuests.length + 1 }) : visitCart.length > 0 ? btf('Book {n} visits', { n: visitCart.length + 1 }) : bt("Book")) :
    step === 1 ? (pickedServiceIds.length > 0 ? (isGroup ? btf('Book for {n}', { n: extraGuests.length + 1 }) : bt('Book for Me')) : bt("Select a service")) : bt("Continue");

  const goNext = () => {
    // A group shares one time slot, so a single named tech makes no sense —
    // the tech step is skipped and every seat is assigned by the salon.
    if (step === 1 && pickedServiceIds.length) setStep(isGroup ? 3 : (chooseStaff ? 2 : 3));
    else if (step === 2) setStep(3);
    else if (step === 3 && slot) setStep(4);
    else if (step === 4) submit();
  };
  const goBack = () => {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(isGroup ? 1 : (chooseStaff ? 2 : 1));
    else if (step === 4) setStep(3);
  };

  const stepTitle =
    step === 1 ? bt("Services") :
    step === 2 ? bt('Choose your nail tech') :
    step === 3 ? bt('Select time') :
    step === 4 ? bt('Confirm booking') : '';

  // rt242: a customer whose phone is in another time zone (travelling, next
  // province, a VPN) is told the times are the SALON's — which is what they get.
  const zoneHint = salonZoneHint(salon?.timezone);
  const stepHint =
    step === 1 ? bt('Tap ＋ to add a service. You can pick more than one.') :
    step === 2 ? bt('Go with the person you know, or let us give you the first one free.') :
    step === 3 ? `Every time below is really free${totalDuration ? ` for ${fmtDur(totalDuration)}` : ''}${employee ? ` with ${employee.firstName}` : ''}.${zoneHint ? ` ${zoneHint}` : ''}` :
    '';

  const barTitle =
    step === 1 ? bt('BOOKING ONLINE') :
    step === 2 ? bt('Select Professional') :
    step === 3 ? bt('Select Time') : bt('Confirm Booking');

  // Today's row of hours for the salon card (option B), read on the SALON's calendar.
  const salonToday = todayInZone(salon?.timezone);
  const cardToday = {
    day: rules.businessHours[salonToday.getDay()],
    isDayOff: rules.daysOff.includes(ymd(salonToday)),
    mode: (rules as unknown as { soonestBar?: string }).soonestBar,
    week: rules.businessHours,
    daysOff: rules.daysOff,
  };

  // "Who's coming?" — the one place a solo booking becomes a group. It sits right
  // above the booking button (the cart on a computer, the action bar on a phone),
  // because that is where the customer is already deciding. A visit cart and a
  // group are exclusive (one books several times, the other shares ONE time), so
  // the choice disappears once the cart holds a visit.
  const groupDeal = (() => {
    const gr = salon?.groupDiscount;
    if (!gr?.enabled || !gr.tiers?.length || windowEnded(gr, dayKey(salonToday))) return null;
    const t = gr.tiers.filter((x) => x.percent > 0).sort((a, b) => a.minSize - b.minSize)[0];
    return t ? btf('Save {p}% · {n}+', { p: t.percent, n: t.minSize }) : null;
  })();
  const who: WhoProps | null = step === 1 && visitCart.length === 0 ? {
    group: isGroup, deal: groupDeal,
    onJustMe: () => {
      if (!isGroup) return;
      if (extraGuests.some((g) => g.serviceIds.length > 0) && !window.confirm(bt('Remove your friends and their services?'))) return;
      setExtraGuests([]); setActiveGuest(0); setSlot(null);
    },
    onFriends: () => {
      if (!isGroup) { setExtraGuests([{ name: '', serviceIds: [] }]); setActiveGuest(1); setStaffId(''); setSlot(null); }
      // Bring the guest tabs into view — on a phone they are usually above the fold.
      window.setTimeout(() => document.getElementById('lumio-party')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    },
  } : null;

  // rt282: what the salon REALLY promises, from its own settings — shown above
  // Total so the empty stretch of the panel answers "what if I can't make it?".
  const promises: string[] = [];
  if (depositCents <= 0 && rules.payLaterEnabled !== false) promises.push(bt('No payment needed now'));
  if (rules.selfRescheduleEnabled) {
    const h = Number(rules.selfRescheduleNoticeHours ?? 0);
    promises.push(h > 0 ? btf('Free reschedule up to {h}h before', { h }) : bt('Free reschedule online'));
  }
  const summary = (
    <CartPanel
      note={step === 4 && designOn ? designNote : null}
      promises={step <= 3 && allLines.length > 0 ? promises : []}
      today={cardToday}
      fill={!isMobile && !embedded}
      unpriced={unpricedN} salon={salon} lines={allLines} fmt={fmt} totalCents={totalCents} fullCents={fullCents}
      anyDiscount={anyDiscount} totalDuration={totalDuration} employee={employee} slot={slot} selectedDate={selectedDate}
      onRemove={removeLine} canContinue={canContinue} ctaLabel={ctaLabel} onContinue={goNext} step={step} accent={accent} grand={grand}
      party={party} activeGuest={activeGuest} onPickGuest={(i) => { setActiveGuest(i); if (step !== 1) setStep(1); }} onRemoveFor={removeFor}
      who={who}
    />
  );

  // The phone embed, before it is opened: one tap, and the real thing appears.
  if (launcher) {
    return (
      <Shell accent={accent} fullscreen={false} vars={btnVars}>
        <Launcher salon={salon} accent={accent} onOpen={openFull} rules={rules} services={listed} />
      </Shell>
    );
  }

  return (
    <Shell accent={accent} fullscreen={fullscreen} vars={btnVars} snow={season?.deco === 'pine' || season?.deco === 'snow'}>
      <div className="lumio-book" style={{ width: '100%', maxWidth: 1120, margin: '0 auto', ['--accent' as string]: accent } as React.CSSProperties}>
        {/* Top bar — salon name (step 1) or the step name with a back arrow.
            Sticky only where a real viewport exists (hosted page / full-screen). */}
        <div ref={topBarRef} style={{ position: asPage ? 'sticky' : 'relative', isolation: 'isolate', top: 0, zIndex: 30, flexShrink: 0,
          background: `linear-gradient(120deg, ${accent} 0%, ${shade(accent, 0.18)} 55%, ${shade(accent, 0.42)} 100%)`,
          color: '#fff',
          borderRadius: fullscreen ? 0 : '18px 18px 0 0', padding: isMobile ? '12px 14px' : '16px 20px',
          display: 'flex', alignItems: 'center', gap: 13, marginBottom: 0,
          boxShadow: `0 14px 34px -18px ${tint(accent, 0.95)}, inset 0 1px 0 rgba(255,255,255,0.22)` }}>
          <SeasonDecor season={season} />
          {step > 1 && step < 5 && (
            <button onClick={goBack} aria-label="Back" style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}>←</button>
          )}
          {step === 1 && (
            <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
              <Logo url={salon?.branding?.logoUrl} scale={salon?.branding?.logoScale} size={38} />
              {season?.deco === 'pine' && <SantaHat size={22} />}
            </span>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: isMobile ? 16 : 19, letterSpacing: -0.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {step === 1 ? (salon?.name ?? barTitle) : barTitle}
            </div>
            {step === 1 && (
              <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--c4ade80)', boxShadow: '0 0 0 3px rgba(74,222,128,.25)', flexShrink: 0 }} className="lumio-dot" />
                {/* rt565: one line — wrapped, it made the bar taller than the tab strip pinned under it */}
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{bt('Book online · confirmed in seconds')}</span>
              </div>
            )}
          </div>
          {step === 1 && salon?.rating && (
            <span title={`${salon.rating.value} out of 5 · ${salon.rating.count} reviews`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', borderRadius: 999, background: 'rgba(255,255,255,0.16)', color: '#fff', fontSize: 13, fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap' }}>
              <span style={{ color: '#fde047' }}>★</span>{salon.rating.value}
              <span style={{ opacity: 0.75, fontWeight: 600 }}>· {salon.rating.count}</span>
            </span>
          )}
          {step === 3 && chooseStaff && (
            <button onClick={() => setStep(2)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 6px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
              <Avatar name={employee ? `${employee.firstName} ${employee.lastName ?? ''}` : 'Any'} url={employee?.avatarUrl ?? null} size={26} accent={accent} />
              {employee ? employee.firstName : bt('Any nail tech')} ▾
            </button>
          )}
          {step === 1 && !embedded && (
            <a href={`/c/${encodeURIComponent(slug)}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 13, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' }}>
              {isMobile ? bt('Account') : bt('My account')}
            </a>
          )}
          {step === 1 && !embedded && !isMobile && <InstallAppButton label={bt("Get the app")} />}
          {fullscreen && (
            <button onClick={closeFull} aria-label={bt("Close")} style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 17, cursor: 'pointer', flexShrink: 0 }}>✕</button>
          )}
        </div>
        {/* No "Follow us" social buttons on the booking page (owner, 11/11/2026):
            nothing that takes the customer away while booking. */}

        {step === 5 ? (
          <AfterBooking
            embedded={embedded} accent={accent} fmt={fmt} salonName={salon?.name ?? ''} salonAddress={salon?.address ?? ''}
            firstName={form.firstName} serviceName={service?.name ?? ''}
            when={slot ? `${slot.start.toLocaleDateString(bookLocale(), { weekday: 'short', month: 'short', day: 'numeric' })} · ${fmtTime(slot.start)}` : ''}
            bookedVisits={bookedVisits} paidOnline={result?.paymentStatus === 'PAID' || onlineDue?.phase === 'paid'} tech={result?.tech ?? null}
            designToken={result?.manageToken}
            due={onlineDue} pending={duePending} now={nowTs} refundHours={salon?.deposit?.refundHours ?? 24} holdMinutes={salon?.deposit?.holdMinutes ?? 30}
            onPay={() => { if (onlineDue) void payDepositOnline(onlineDue.bookingId); }}
            venmoSlot={onlineDue && onlineDue.provider === 'paypal' && venmo && onlineDue.phase !== 'checking' && onlineDue.phase !== 'paid' ? (
              <VenmoButton
                cfg={venmo} base={base} bookingId={onlineDue.bookingId}
                onStart={() => patchDue({ phase: 'checking', error: undefined })}
                onPaid={() => { setResult((r) => ({ ...(r ?? {}), paymentStatus: 'PAID' })); patchDue({ phase: 'paid', error: undefined }); }}
                onFail={(msg) => patchDue({ phase: 'failed', error: msg })}
                failText={{ notCompleted: bt('The payment was not completed.'), network: bt('Venmo could not be opened. Try again, or pay with PayPal or a card.') }}
              />
            ) : null}
            onPickTime={() => { setOnlineDue(null); setResult(null); setBookedVisits([]); setSlot(null); setAvail(null); setSelectedDate(null); setStep(3); }}
            onReset={reset}
          />
        ) : (
          <div className="lumio-cols" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 360px', gap: isMobile ? 0 : 18, alignItems: 'start' }}>
            {/* -------- left: the actual picking (this is the scroller in an embed) -------- */}
            <div ref={(node) => { cartPin.boxRef.current = node; }} style={{
              background: '#fff',
              borderRadius: '0 0 18px 18px',
              padding: isMobile ? '14px 14px 18px' : '18px 24px 24px',
              minWidth: 0, boxShadow: '0 24px 60px -40px rgba(15,42,82,.45)',
            }}>
              {visitCart.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {visitCart.map((v, i) => (
                    <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: tint(accent, 0.07), border: `1.4px solid ${tint(accent, 0.5)}`, color: INK, borderRadius: 999, padding: '7px 13px', fontSize: 12.5, fontWeight: 600, maxWidth: '100%' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>📅 {v.label}</span>
                      {!hidePrices && <span style={{ color: accent, fontWeight: 700, flexShrink: 0 }}>{fmt(v.totalCents)}</span>}
                      <button type="button" onClick={() => removeCartVisit(i)} aria-label={bt("Remove visit")}
                        style={{ background: 'none', border: 'none', color: 'var(--c94a3b8)', cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }}>✕</button>
                    </span>
                  ))}
                  <span style={{ alignSelf: 'center', fontSize: 12, color: '#8fa0bb', fontWeight: 600 }}>+ this visit ↓</span>
                </div>
              )}
              {isMobile && step === 1 && salon && (
                <SalonCard compact name={salon.name} address={salon.address} phone={salon.contactPhone}
                  rating={salon.rating} accent={accent} timezone={salon.timezone} today={cardToday} />
              )}
              {step === 1 && season && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: tint(season.accent, 0.07), border: `1px solid ${tint(season.accent, 0.25)}`, color: INK, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>
                  <SeasonMark season={season} />
                  {seasonLine(season, bookLang() === 'vi' ? 'vi' : 'en', salon?.branding?.seasonBanner, salon?.industry)}
                </div>
              )}
              <Progress step={step} accent={accent} allowStaff={chooseStaff} />
              {/* The way into a group booking is the "Who's coming?" choice right above
                  the booking button (WhoPicker) — not a pill beside this title. */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', margin: '10px 0 4px' }}>
                <h1 key={step} className="lumio-step" style={{ fontSize: isMobile ? 22 : 27, fontWeight: 700, color: INK, margin: 0 }}>{stepTitle}</h1>
              </div>
              {stepHint && <p style={{ margin: '0 0 14px', fontSize: 13.5, color: '#8fa0bb', lineHeight: 1.5 }}>{stepHint}</p>}
              {step === 1 && designOn && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '-4px 0 14px', padding: '10px 12px', borderRadius: 12, background: tint(accent, 0.06), border: `1px solid ${tint(accent, 0.22)}`, fontSize: 13.5, lineHeight: 1.45, color: '#334155' }}>
                  <span aria-hidden style={{ fontSize: 18, lineHeight: 1.2 }}>📷</span>
                  <span>
                    <b style={{ color: INK }}>{bt('Have your own design?')}</b> {bt('We work from your photo. Send it to your tech right after booking')}
                    {designFee ? <> · {bt('design')} <b style={{ color: INK }}>{designFee}</b> {bt('by level')}</> : null}.
                  </span>
                </div>
              )}

              {step === 1 && (
                <>
                  <DealsBanner wd={salon?.weekdayDiscounts} dd={salon?.dateDiscounts} categories={categories} today={dayKey(todayInZone(salon?.timezone))} accent={accent} />
                  {offerCode && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#ecfdf5', border: '1px solid var(--c6ee7b7)', borderRadius: 12, padding: '11px 14px', marginBottom: 12 }}>
                      <span style={{ fontSize: 18 }}>🎁</span>
                      <span style={{ fontSize: 13.5, color: '#065f46', lineHeight: 1.5 }}>
                        Your offer <b style={{ fontFamily: 'ui-monospace, Menlo, monospace', letterSpacing: 1 }}>{offerCode}</b> is attached to this booking — the salon applies it when you pay. Nothing to remember.
                      </span>
                    </div>
                  )}
                  {salon?.newOffers && <NewOffersCard o={salon.newOffers} fmt={fmtShort} accent={accent} hidePrices={hidePrices} onTry={!isGroup && visitCart.length === 0 ? startTry : undefined} />}
                  <HouseCard list={salon?.houseOffers} />
                  <ProgramBanner near={salon?.neighbor} fixDays={salon?.freeFixDays} pg={salon?.promoGift} fv={salon?.newOffers?.off && salon.firstVisit ? { ...salon.firstVisit, gift: '' } : salon?.firstVisit} gr={salon?.groupDiscount} today={dayKey(todayInZone(salon?.timezone))} />
                  {salon?.giftShop && (
                    <a href={`/gift-shop/${encodeURIComponent(slug)}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 13, fontWeight: 600, color: 'var(--c7c5c22)', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                      🎁 {bt('Buy a gift card')}
                    </a>
                  )}
                  {/* A day picker used to sit here. It was removed on purpose: date and time
                      belong together (nobody thinks "the 15th" — they think "tomorrow at 2"),
                      and step 3 already asks for both. Two pickers for one answer made people
                      wonder what they had missed. What the visitor actually needs at this
                      point is a single fact — "is there room soon?" — so we state it. */}
                  <SoonestBar rules={rules} services={listed} accent={accent} timezone={salon?.timezone} />

                  {/* Group tabs. They only exist once the booker adds a friend —
                      the solo flow never shows them. Every guest picks their own
                      services; the whole party shares one time slot. */}
                  {isGroup && <div id="lumio-party" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '2px 0 12px', scrollMarginTop: 90 }}>
                    {[{ name: 'You', serviceIds: pickedServiceIds }, ...extraGuests].map((g, i) => {
                      const on = activeGuest === i;
                      return (
                        <button key={i} type="button" onClick={() => setActiveGuest(i)}
                          style={{ borderRadius: 12, padding: '8px 14px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
                            border: `1.6px solid ${on ? accent : '#e9edf4'}`,
                            background: on ? tint(accent, 0.07) : '#fff', color: on ? accent : '#7d8ba4' }}>
                          {i === 0 ? `👤 ${bt('You')}` : `👥 ${extraGuests[i - 1].name || btf('Guest {n}', { n: i + 1 })}`}
                          <span style={{ marginLeft: 6, fontWeight: 500 }}>· {g.serviceIds.length || 0}</span>
                          {i > 0 && on && (
                            <span onClick={(e) => { e.stopPropagation(); setExtraGuests((gs) => gs.filter((_, k) => k !== i - 1)); setActiveGuest(0); setSlot(null); }}
                              style={{ marginLeft: 8, color: 'var(--c94a3b8)' }}>✕</span>
                          )}
                        </button>
                      );
                    })}
                    {/* Cart and group are mutually exclusive (a cart books several
                        times, a group shares ONE time) — so once the cart holds a
                        visit this entry point disappears, same as "Add another
                        visit" disappears for groups. */}
                    {visitCart.length === 0 && extraGuests.length < MAX_GUESTS - 1 && (
                      <button type="button"
                        onClick={() => { setExtraGuests((gs) => [...gs, { name: '', serviceIds: [] }]); setActiveGuest(extraGuests.length + 1); setStaffId(''); setSlot(null); }}
                        style={{ borderRadius: 12, padding: '8px 14px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
                          border: `1.6px dashed ${tint(accent, 0.6)}`, background: tint(accent, 0.03), color: accent }}>
                        ＋ {bt("Add guest")}
                      </button>
                    )}
                  </div>}
                  {isGroup && activeGuest > 0 && (
                    <input
                      value={extraGuests[activeGuest - 1]?.name ?? ''}
                      onChange={(e) => setExtraGuests((gs) => gs.map((g, k) => k === activeGuest - 1 ? { ...g, name: e.target.value } : g))}
                      placeholder={btf('Guest {n} name (optional)', { n: activeGuest + 1 })}
                      style={{ ...inputStyle, marginBottom: 12, maxWidth: 320 }}
                    />
                  )}

                  <ServicePicker
                    services={listed} categories={categories}
                    selectedIds={activeGuest === 0 ? pickedServiceIds : (extraGuests[activeGuest - 1]?.serviceIds ?? [])}
                    onToggle={activeGuest === 0 ? toggleService : (id) => {
                      setExtraGuests((gs) => gs.map((g, k) => k === activeGuest - 1
                        ? { ...g, serviceIds: g.serviceIds.includes(id) ? g.serviceIds.filter((x) => x !== id) : [...g.serviceIds, id] }
                        : g));
                      setSlot(null);
                    }}
                    fmt={fmt} accent={accent} cardFee={salon?.cardFee} vatPct={salon?.tax?.servicePercent ?? 0} dealFor={menuDeal}
                    subscribe={subscribe} pinning={pinning} stickyTop={topBarH > 0 ? topBarH : (fullscreen ? 58 : 64)}
                    renderAfter={(sv) => <>{addonBlockFor(sv)}{designOn && isDesignService(sv.name) && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0 10px', padding: '9px 12px', borderRadius: 12, background: tint(accent, 0.05), border: `1px dashed ${tint(accent, 0.3)}`, fontSize: 13, color: '#475569' }}>
                        <span aria-hidden>📷</span>
                        <span>{bt('Have a design?')} <b style={{ color: INK }}>{bt('Send the photo right after booking')}</b>{designFee ? ` · ${designFee} ${bt('by level')}` : ''}</span>
                      </div>
                    )}{upsellFor(sv)}</>}
                  />
                  {walkInOnly.length > 0 && (
                    <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 12, background: '#f8fafc', border: '1px dashed #cbd5e1', color: '#475569', fontSize: 13, lineHeight: 1.5 }}>
                      <b style={{ color: '#334155' }}>Walk-in only — no appointment needed:</b> {walkInOnly.map((w) => w.name).join(', ')}. First come, first served — just come in.
                    </div>
                  )}
                </>
              )}

              {step === 2 && (
                <TechPicker
                  staff={staff} staffId={staffId} accent={accent}
                  serviceIds={pickedServiceIds} services={services}
                  onPick={(id) => { setStaffId(id); setSlot(null); setStep(3); }}
                />
              )}

              {step === 3 && (
                <TimePicker
                  rules={rules} salon={salon} selectedDate={selectedDate} slot={slot} avail={avail} dealOn={dealOn}
                  staffId={staffId} durationMinutes={totalDuration} accent={accent}
                  cartBusy={visitCart
                    .filter((v) => staffId && v.staffId === staffId)
                    .map((v) => ({ start: v.slot.start.toISOString(), end: v.slot.end.toISOString() }))}
                  groupNeeds={isGroup ? [
                    { serviceIds: pickedServiceIds, extraMin: addonLines.reduce((sum, l) => sum + (l.durationMinutes || 0), 0) },
                    ...extraGuests.map((g) => ({ serviceIds: g.serviceIds, extraMin: guestPicked(g).reduce((sum, a) => sum + (a.durationMinutes || 0), 0) })),
                  ].map((gg) => {
                    const svcOf = (sid: string) => services.find((sv) => sv.id === sid);
                    const durationMin = (gg.serviceIds.reduce((sum, sid) => sum + (svcOf(sid)?.durationMinutes ?? 0), 0) || 30) + gg.extraMin;
                    // Intersect the pools of every service this person picked;
                    // services nobody lists don't constrain (desk assigns them).
                    let elig: 'ANY' | string[] = 'ANY';
                    for (const sid of gg.serviceIds) {
                      const ps = avail?.perServiceById?.[sid];
                      if (!ps || ps.noStaff || ps.unstaffed) continue;
                      elig = elig === 'ANY' ? [...ps.eligibleStaffIds] : elig.filter((id) => ps.eligibleStaffIds.includes(id));
                    }
                    return { elig, durationMin };
                  }) : []}
                  onPickDate={(d) => { setSelectedDate(d); setSlot(null); }}
                  techName={!isGroup && employee ? employee.firstName : undefined}
                  findNextFree={!isGroup && staffId ? (after) => nextFreeDayFor(base, [serviceId, ...extraServiceIds.filter((x) => x !== serviceId)].filter(Boolean), staffId, after, totalDuration, rules, salon?.timezone) : undefined}
                  onPickSlot={setSlot}
                  waitlist={<WaitlistCta base={base} preferredDate={selectedDate} serviceId={serviceId || undefined} fmtAccent={accent} />}
                />
              )}

              {step === 4 && slot && (
                <>
                <ConfirmStep
                  offers={offers.length && salon?.newOffers ? { list: offers.map((x) => ({ key: x.key, first: x.first, ...choiceWords(x, salon.newOffers!, fmtShort, bookLang() === 'vi') })), at: chosen!.key, pick: setOfferPick, total: totalWith(chosen!, myCtx) + (isGroup ? friendsWith : 0), first: chosen!.first } : undefined}
                  promoGift={offers.length ? '' : (() => { const pg = salon?.promoGift; const d = slot ? dayKey(slot.start) : ''; return pg && d >= pg.startDate && d <= pg.endDate && (!pg.categoryId || pickedServiceIds.some((id) => services.find((x) => x.id === id)?.categoryId === pg.categoryId)) ? pg.gift : ''; })()}
                  onRepick={timeError && selectedDate ? () => { setError(null); setTimeError(false); setSlot(null); setSelectedDate(new Date(selectedDate.getTime())); setStep(3); } : undefined}
                  unpriced={party ? party.reduce((n, g) => n + g.lines.filter((x) => x.noPrice).length, 0) : unpricedN} salon={salon} slot={slot} employee={employee} lines={allLines} fmt={fmt} totalCents={grand ? grand.cents : totalCents} party={party}
                  depositCents={depositCents} cardFee={salon?.cardFee} rules={rules} paymentType={paymentType} setPaymentType={setPaymentType}
                  canPayFull={canPayFull} payFull={payFull} setPayFull={setPayFull}
                  form={form} setForm={setForm} smsConsent={smsConsent} setSmsConsent={setSmsConsent}
                  accent={accent} error={error} infoOk={infoOk} isMobile={isMobile}
                  address={askAddress ? address : undefined} setAddress={setAddress} nearZip={nearZip} setNearZip={forFriend ? undefined : setNearZip}
                  who={acct && !isGroup ? { name: [acct.firstName, acct.lastName].filter(Boolean).join(' '), forFriend, pick: pickWho, signOut: signOutAcct, referral: acct.referral } : undefined}
                />
                {/* The escape hatch for "I also want another day/time" — offered
                    AFTER a visit is fully specified, never asked up front. Groups
                    book one shared time, so the two modes don't combine. */}
                {!isGroup && <button type="button" onClick={addAnotherVisit}
                  style={{ width: '100%', marginTop: 10, padding: '13px 16px', borderRadius: 999, cursor: 'pointer',
                    border: `1.6px dashed ${tint(accent, 0.65)}`, background: tint(accent, 0.04),
                    color: accent, fontWeight: 600, fontSize: 13.5 }}>
                  {bt('＋ Add another visit (different day or time)')}
                </button>}
                {visitCart.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 12.5, color: '#8fa0bb', textAlign: 'center' }}>
                    {hidePrices ? btf('Booking {n} visits', { n: visitCart.length + 1 }) : <>{btf('Booking {n} visits · total', { n: visitCart.length + 1 })} <b style={{ color: INK }}>{fmt(cartCents + totalCents)}</b> · {bt('paid at the salon')}</>}
                  </div>
                )}
                </>
              )}
            </div>

            {/* -------- right: the cart, always in view -------- */}
            {!isMobile && (
              embedded ? (
                <div ref={cartPin.elRef} style={{ marginTop: 14, display: 'flex' }}>
                  {summary}
                </div>
              ) : (
                <div style={{ position: 'sticky', top: 92, height: 'calc(100dvh - 124px)', minHeight: 420, marginTop: 16 }}>
                  <SeasonCardTop season={season} />
                  {summary}
                </div>
              )
            )}
          </div>
        )}

        {/* Mobile — and any embed — get the action bar so the Continue button is never
            hidden below a tall cart / the fold. Hosted desktop keeps its sticky cart. */}
        {(isMobile || embedded) && step < 5 && (
          <MobileBar
            unpriced={unpricedN} embedded={!asPage} count={cartLines.length} totalCents={grand ? grand.cents : totalCents} fmt={fmt}
            grandLabel={grand ? (grand.kind === 'visits' ? btf('{n} visits', { n: grand.count }) : btf('group of {n}', { n: grand.count })) : undefined}
            durationMinutes={totalDuration} canContinue={canContinue} label={ctaLabel} onContinue={goNext} accent={accent}
            art={cartArtOf(salon)}
            who={isMobile ? who : null}
            note={step === 4 && designOn ? designNote : null}
          />
        )}

        {asPage && (
          <a href="https://lumiobooking.com/" target="_blank" rel="noopener noreferrer" title="Online booking by Lumio Booking, operated by Lumio Agency LLC"
            style={{ display: 'block', textAlign: 'center', padding: isMobile ? '14px 0 calc(104px + env(safe-area-inset-bottom, 0px))' : '16px 0 8px', fontSize: 11.5, color: 'var(--c94a3b8)', textDecoration: 'none' }}>
            {bt('Powered by')} <span style={{ color: accent, fontWeight: 600 }}>Lumio Booking</span>
          </a>
        )}
      </div>
      {/* rt282: "Lisa booked Acrylic Full set" — steps 1–3 only, hosted page only. */}
      {!embedded && salon && rules.proofPopup !== false && (
        <ProofPopup base={base} salonName={salon.name} active={step >= 1 && step <= 3 && !result} isMobile={isMobile} />
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Right column: the cart. Shop card on top, one row per pick, total, CTA.
// ---------------------------------------------------------------------------
/** A picture the page will show: served over TLS, inline, or from the dev API. */
function okImageUrl(u: string): boolean {
  return u.startsWith('https://') || u.startsWith('data:image/') || u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1');
}
type Line = { id: string; name: string; durationMinutes: number; priceCents: number; fullCents: number; addon?: boolean; imageUrl?: string | null; noPrice?: boolean };

/**
 * A price as the customer reads it. 0 is never "$0.00" (customers read it as
 * free): no price = the tech quotes at the salon; free only when the salon
 * marked the service free (VN Nails, 6 Nov 2026).
 */
/**
 * rt516 — "Hiện giá trên trang đặt lịch" OFF: the menu, the cart and the summary say
 * "Price at salon"; the prices stay in the system for checkout. Money the customer
 * actually pays online (a deposit) is still shown — that is a charge, not a menu.
 * Set once per render by the page (one salon per page).
 */
let HIDE_PRICES = false;
let PHONE_OPTIONAL = false;
function lineMoney(l: { priceCents: number; noPrice?: boolean }, fmt: (c: number) => string): string {
  if (HIDE_PRICES) return '';
  if (l.priceCents > 0) return fmt(l.priceCents);
  return l.noPrice ? bt('Price at salon') : bt('Free');
}
/** A total: the priced part, or "Price at salon" when nothing in it has a price. */
function totalMoney(cents: number, unpriced: number, fmt: (c: number) => string): string {
  if (HIDE_PRICES) return bt('Price at salon');
  return cents > 0 || !unpriced ? fmt(cents) : bt('Price at salon');
}
/** The line under a total that still has services priced at the salon. */
function UnpricedNote({ cents, unpriced }: { cents: number; unpriced: number }) {
  if (!unpriced || cents <= 0) return null;
  return (
    <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4, lineHeight: 1.4, textAlign: 'right' }}>
      {btf(unpriced === 1 ? '+ {n} service priced at the salon' : '+ {n} services priced at the salon', { n: unpriced })}
    </div>
  );
}
/** A group booking, one entry per person: the booker first, then each guest. */
type Party = { name: string; lines: Line[]; cents: number; minutes: number }[];

/**
 * A money figure that rolls from its old value to the new one over ~380ms. It keeps
 * its own state so only this tiny span re-renders per frame — the cart list beside it
 * does not. Respects prefers-reduced-motion by snapping instantly.
 */
function AnimatedMoney({ cents, fmt, style }: { cents: number; fmt: (c: number) => string; style?: React.CSSProperties }) {
  const [disp, setDisp] = useState(cents);
  const ref = useRef(cents);
  useEffect(() => {
    const from = ref.current, to = cents;
    if (from === to) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { ref.current = to; setDisp(to); return; }
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 380);
      const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      setDisp(v);
      if (k < 1) raf = requestAnimationFrame(step); else ref.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cents]);
  return <span style={style}>{fmt(disp)}</span>;
}

type WhoProps = { group: boolean; deal: string | null; onJustMe: () => void; onFriends: () => void };

/**
 * "Who's coming?" — Just me / Me + friends. Two equal choices instead of an
 * extra button: the customer answers a question they already have in mind, and
 * the group deal (when the salon runs one) rides on the friends option. compact =
 * the phone action bar, where it sits as the first row of the bar.
 */
function WhoPicker({ who, accent, compact }: { who: WhoProps; accent: string; compact?: boolean }) {
  const opt = (on: boolean): React.CSSProperties => ({
    flex: 1, minWidth: 0, minHeight: compact ? 44 : 48, borderRadius: 12, cursor: 'pointer',
    border: `1.6px solid ${on ? accent : '#e1e5ef'}`, background: on ? tint(accent, 0.07) : '#ffffff',
    color: INK, fontFamily: 'inherit', fontSize: compact ? 13 : 13.5, fontWeight: 700, padding: '5px 8px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, lineHeight: 1.2, textAlign: 'left',
    transition: 'border-color .15s ease, background .15s ease',
  });
  const dot = (on: boolean) => (
    <span aria-hidden style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', background: '#ffffff',
      border: on ? `5px solid ${accent}` : '1.6px solid #c4cbda', transition: 'border .15s ease' }} />
  );
  return (
    <div role="radiogroup" aria-label={bt("Who's coming?")} style={compact ? { flexBasis: '100%' } : { marginTop: 14 }}>
      {!compact && <div style={{ fontSize: 12.5, fontWeight: 800, color: '#5d6b85', marginBottom: 8 }}>{bt("Who's coming?")}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" role="radio" aria-checked={!who.group} onClick={who.onJustMe} style={opt(!who.group)}>
          {dot(!who.group)}<span>{bt('Just me')}</span>
        </button>
        <button type="button" role="radio" aria-checked={who.group} onClick={who.onFriends} style={opt(who.group)}>
          {dot(who.group)}
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span>{bt('Me + friends')}</span>
            {who.deal && <span style={{ fontSize: 11, fontWeight: 800, color: '#12693a', whiteSpace: 'nowrap' }}>{who.deal}</span>}
          </span>
        </button>
      </div>
    </div>
  );
}

function CartPanel({ promises = [], unpriced, today, salon, lines, fmt, totalCents, fullCents, anyDiscount, totalDuration, employee, slot, selectedDate, onRemove, canContinue, ctaLabel, onContinue, step, accent, fill, grand, party, activeGuest, onPickGuest, onRemoveFor, who, note }: {
  salon: Salon | null; lines: Line[]; fmt: (c: number) => string; totalCents: number; fullCents: number; anyDiscount: boolean;
  /** rt282: the salon's real promises (no prepayment, free reschedule), shown above Total. */
  promises?: string[];
  /** rt472: one line above the button ("Next: send your design photo"). */
  note?: React.ReactNode;
  /** How many lines in the cart are priced at the salon. */
  unpriced?: number;
  /** Today's hours for the salon card's open/closed line. */
  today?: { day: DayHours | undefined; isDayOff: boolean; mode?: unknown; week?: DayHours[]; daysOff?: string[] };
  totalDuration: number; employee: Staff | null; slot: Slot | null; selectedDate: Date | null;
  onRemove: (id: string) => void; canContinue: boolean; ctaLabel: string; onContinue: () => void; step: Step; accent: string; fill?: boolean;
  /** Multi-visit cart or group booking: the number the customer pays in total. */
  grand?: { count: number; cents: number; kind: 'visits' | 'guests' } | null;
  /** Group booking: every person with their own lines; the open tab is highlighted. */
  party?: Party | null; activeGuest?: number; onPickGuest?: (i: number) => void; onRemoveFor?: (who: number, id: string) => void;
  /** Step 1: "Who's coming?" — Just me / Me + friends, right above the button. */
  who?: WhoProps | null;
}) {
  const partyEmpty = !!party && party.every((g) => g.lines.length === 0);
  const partyMinutes = party ? Math.max(0, ...party.map((g) => g.minutes)) : 0;
  // On a desktop screen we show a small QR of this very page, so a visitor who found
  // the salon on their laptop can scan and finish on their phone (where they'll get the
  // SMS). Same QR service the tip/review screens already use.
  const [pageUrl, setPageUrl] = useState('');
  const [wide, setWide] = useState(false);
  useEffect(() => {
    try { setPageUrl(window.location.href); } catch { /* ignore */ }
    const q = '(min-width: 821px)';
    const on = () => setWide(window.matchMedia(q).matches); on();
    // rt290: also on resize / rotation (iOS can skip the query's own event).
    return subscribeViewport(window as unknown as Parameters<typeof subscribeViewport>[0], q, on);
  }, []);
  const qrSrc = pageUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=0&data=${encodeURIComponent(pageUrl)}` : '';
  return (
    <aside style={{ background: '#fff', borderRadius: 18, overflow: 'hidden',
      boxShadow: `0 30px 60px -34px rgba(15,42,82,.45), 0 0 0 1px ${tint(accent, 0.10)}`,
      height: fill ? '100%' : 'auto', maxHeight: fill ? '100%' : '88vh', width: '100%',
      display: 'flex', flexDirection: 'column' }}>
      {/* The salon card (option B): white, a thin bar in the salon's colour, open
          status, rating, address and real Call / Directions / Share buttons. */}
      <SalonCard name={salon?.name ?? ''} address={salon?.address} phone={salon?.contactPhone}
        logoUrl={okImageUrl(String(salon?.branding?.logoUrl ?? '').trim()) ? salon?.branding?.logoUrl : null} logoScale={salon?.branding?.logoScale}
        rating={salon?.rating} accent={accent} timezone={salon?.timezone} today={today} />
      {/* boarding-pass tear line: this is the "ticket stub" cue that sets the cart apart */}
      <div className="lumio-perf" style={{ flexShrink: 0 }}><span className="lumio-tear" /></div>

      {/* The list takes whatever room is left, so the panel fills the page instead of
          ending in a big white void — and the total + button stay pinned at the bottom. */}
      <div className="lumio-scroll" style={{ padding: '6px 16px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {party ? (partyEmpty ? <EmptyCart accent={accent} salon={salon} /> : party.map((g, gi) => {
          const on = gi === activeGuest;
          return (
            <div key={gi} style={{ margin: '8px 0 4px', borderRadius: 12, border: `1.4px solid ${on ? tint(accent, 0.45) : '#eef1f6'}`, background: on ? tint(accent, 0.04) : '#fff', padding: '4px 10px 2px' }}>
              <button type="button" onClick={() => onPickGuest?.(gi)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
                <span style={{ fontSize: 14 }}>{gi === 0 ? '👤' : '👥'}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: on ? accent : INK, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {g.name} <span style={{ fontWeight: 500, color: 'var(--c94a3b8)' }}>· {btf(g.lines.length === 1 ? '{n} service' : '{n} services', { n: g.lines.length })}</span>
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: INK, whiteSpace: 'nowrap' }}>{totalMoney(g.cents, g.lines.filter((x) => x.noPrice).length, fmt)}</span>
              </button>
              {g.lines.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--c94a3b8)', padding: '2px 0 8px 24px' }}>{bt('No services yet — tap to pick')}</div>
              ) : g.lines.map((l, li) => (
                <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0 8px 24px', borderTop: li === 0 ? '1px solid #eef1f6' : 'none' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{l.name}</div>
                    {l.durationMinutes > 0 && <div style={{ fontSize: 11.5, color: 'var(--c94a3b8)', marginTop: 2 }}>{btf('{n} min', { n: l.durationMinutes })}</div>}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: accent, whiteSpace: 'nowrap' }}>{lineMoney(l, fmt)}</div>
                  <button onClick={() => onRemoveFor?.(gi, l.id)} aria-label={bt("Remove")} style={{ width: 20, height: 20, borderRadius: '50%', border: 'none', background: '#e8edf6', color: INK, fontSize: 11, cursor: 'pointer', flexShrink: 0, lineHeight: 1 }}>✕</button>
                </div>
              ))}
            </div>
          );
        })) : lines.length === 0 ? (
          <EmptyCart accent={accent} salon={salon} />
        ) : lines.map((l) => (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderBottom: '1px solid #eef1f6' }}>
            <CartThumb url={l.imageUrl} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{l.name}</div>
              <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 3 }}>
                {l.durationMinutes > 0 ? btf('{n} min', { n: l.durationMinutes }) : ''}{employee && step >= 3 ? <>{l.durationMinutes > 0 ? ' · ' : ''}<b style={{ color: accent }}>{employee.firstName}</b></> : null}
              </div>
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: accent, whiteSpace: 'nowrap' }}>{lineMoney(l, fmt)}</div>
            <button onClick={() => onRemove(l.id)} aria-label={bt("Remove")} style={{ width: 22, height: 22, borderRadius: '50%', border: 'none', background: '#e8edf6', color: INK, fontSize: 12, cursor: 'pointer', flexShrink: 0, lineHeight: 1 }}>✕</button>
          </div>
        ))}
      </div>

      {promises.length > 0 && (
        <div style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#334155', flexShrink: 0 }}>
          {promises.map((t) => (
            <span key={t} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{t}
            </span>
          ))}
        </div>
      )}
      <div style={{ padding: '12px 16px 16px', borderTop: '1px solid #eef1f6', flexShrink: 0, background: '#fff' }}>
        {!party && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontWeight: 700, color: INK, fontSize: 15 }}>{grand ? bt(grand.kind === 'visits' ? 'This visit' : 'Your services') : bt("Total")}</span>
          <span>
            {anyDiscount && !HIDE_PRICES && <span style={{ textDecoration: 'line-through', color: '#b6bfcd', fontSize: 13, marginRight: 8 }}>{fmt(fullCents)}</span>}
            {!HIDE_PRICES && (totalCents > 0 || !unpriced)
              ? <AnimatedMoney cents={totalCents} fmt={fmt} style={{ fontWeight: 700, color: INK, fontSize: 17 }} />
              : <span style={{ fontWeight: 700, color: INK, fontSize: 15 }}>{bt('Price at salon')}</span>}
          </span>
        </div>}
        {!HIDE_PRICES && (salon?.tax?.servicePercent ?? 0) > 0 && totalCents > 0 && (
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{btf('+ {percent}% VAT at checkout', { percent: salon!.tax!.servicePercent })}</div>
        )}
        {!party && !HIDE_PRICES && <UnpricedNote cents={totalCents} unpriced={unpriced ?? 0} />}
        {grand && !HIDE_PRICES && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8, padding: '9px 12px', borderRadius: 10, background: tint(accent, 0.08), border: `1.4px solid ${tint(accent, 0.4)}` }}>
            <span style={{ fontWeight: 700, color: INK, fontSize: 13.5 }}>
              {grand.kind === 'visits' ? `🧾 ${btf('Total · {n} visits', { n: grand.count })}` : `👥 ${btf('Total · group of {n}', { n: grand.count })}`}
            </span>
            <AnimatedMoney cents={grand.cents} fmt={fmt} style={{ fontWeight: 700, color: accent, fontSize: 18 }} />
          </div>
        )}
        {(party ? partyMinutes : totalDuration) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 12.5, color: 'var(--c94a3b8)' }}>
            <span>🕐 {bt('Duration')}{party ? ` · ${bt('everyone at the same time')}` : ''}</span><span>{fmtDur(party ? partyMinutes : totalDuration)}</span>
          </div>
        )}
        {anyDiscount && !party && !HIDE_PRICES && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, padding: '7px 10px', borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 12.5, fontWeight: 700 }}>
            <span>🎉 You save</span><span>{fmt(fullCents - totalCents)}</span>
          </div>
        )}
        {slot && selectedDate && (
          <div style={{ marginTop: 12, background: tint(accent, 0.08), borderRadius: 10, padding: '10px 12px', fontSize: 13, color: INK, lineHeight: 1.6 }}>
            <div>📅 <b>{selectedDate.toLocaleDateString(bookLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}</b></div>
            <div>🕐 {fmtTime(slot.start)}{totalDuration > 0 ? ` – ${fmtTime(slot.end)} (${fmtDur(totalDuration)})` : ''}</div>
          </div>
        )}
        {wide && qrSrc && (party ? !partyEmpty : lines.length > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, background: SOFT, borderRadius: 12, padding: '8px 10px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrSrc} width={44} height={44} alt="" style={{ borderRadius: 6, flexShrink: 0, background: '#fff' }} />
            <div style={{ fontSize: 11.5, color: '#8a97b4', lineHeight: 1.4 }}>{bt('Scan to keep booking')}<br />{bt('on your phone')}</div>
          </div>
        )}
        {who && <WhoPicker who={who} accent={accent} />}
        {note && <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, padding: '9px 12px', borderRadius: 10, background: tint(accent, 0.06), fontSize: 13, color: '#475569' }}>{note}</div>}
        <button onClick={onContinue} disabled={!canContinue} className="lumio-cta"
          style={{ ...ctaBtn, marginTop: 14, opacity: canContinue ? 1 : 0.45, cursor: canContinue ? 'pointer' : 'not-allowed' }}>
          {step === 1 && canContinue ? '👤 ' : ''}{ctaLabel}
        </button>
      </div>
    </aside>
  );
}

/**
 * The phone embed, closed. A card the visitor actually wants to tap: shop name,
 * the next free slot, what they get — and one big button that opens the real form
 * over the whole screen, still on the salon's own website.
 */
function Launcher({ salon, accent, onOpen, rules, services }: {
  salon: Salon | null; accent: string; onOpen: () => void; rules: BookingRules; services: Service[];
}) {
  const soon = useMemo(() => {
    const shortest = Math.max(15, Math.min(...(services.length ? services.map((s) => s.durationMinutes) : [30])));
    // The salon's date, not the reader's — see lib/salon-clock.ts.
    const today = todayInZone(salon?.timezone);
    for (let i = 0; i <= Math.min(rules.maxAdvanceDays, 21); i++) {
      const d = new Date(today.getTime() + i * 86400000);
      const first = generateSlots(d, shortest, rules, salon?.timezone)[0];
      if (first) return btf('{when} at {time}', { when: i === 0 ? bt('today') : i === 1 ? bt('tomorrow') : bt(WEEKDAY_NAMES[d.getDay()]), time: fmtTime(first.start) });
    }
    return null;
  }, [rules, services, salon?.timezone]);

  const from = services.length ? Math.min(...services.map((s) => svcNetCents(s))) : 0;

  return (
    <div className="lumio-book" style={{ ['--accent' as string]: accent } as React.CSSProperties}>
      <div style={{ background: '#fff', borderRadius: 20, overflow: 'hidden', boxShadow: `0 26px 60px -34px rgba(15,42,82,.5), 0 0 0 1px ${tint(accent, 0.10)}` }}>
        <div style={{ background: `linear-gradient(120deg, ${accent} 0%, ${shade(accent, 0.18)} 55%, ${shade(accent, 0.42)} 100%)`, color: '#fff', padding: '16px 16px 18px', display: 'flex', gap: 12, alignItems: 'center' }}>
          <Logo url={salon?.branding?.logoUrl} scale={salon?.branding?.logoScale} size={44} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 17, letterSpacing: -0.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{salon?.name}</div>
            <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--c4ade80)' }} className="lumio-dot" />
              {bt('Book online · confirmed in seconds')}
            </div>
          </div>
        </div>

        <div style={{ padding: '16px 16px 18px' }}>
          {soon && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, background: '#ecfdf5', border: '1px solid var(--cbbf7d0)', color: '#166534', fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#22c55e' }} className="lumio-dot" />
              {btf('Next opening {when}', { when: soon })}
            </div>
          )}
          <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
            {[['🗓️', bt('Pick your service, tech and time')], ['⚡', bt('Instant confirmation by text')], ['💳', bt('Pay online or at the shop')]].map(([i, t]) => (
              <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13.5, color: INK, fontWeight: 600 }}>
                <span style={{ width: 30, height: 30, borderRadius: 9, background: tint(accent, 0.10), display: 'grid', placeItems: 'center', fontSize: 14, flexShrink: 0 }}>{i}</span>
                {t}
              </div>
            ))}
          </div>
          <button onClick={onOpen} className="lumio-cta" style={{ ...ctaBtn, fontSize: 16, padding: '16px 18px' }}>
            {bt('Book now')} →
          </button>
          {salon?.contactPhone && (
            <a href={`tel:${salon.contactPhone.replace(/[^0-9+]/g, '')}`}
              style={{ display: 'block', textAlign: 'center', marginTop: 10, padding: '11px', borderRadius: 999, border: `1px solid ${tint(accent, 0.30)}`, color: accent, fontWeight: 600, fontSize: 13.5, textDecoration: 'none' }}>
              📞 Call {salon.contactPhone}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** An empty cart used to be a tall white nothing. Now it explains what happens
 *  next and why booking here is safe — the space works for the salon. */
/** The salon's cart picture: its chosen template, else its trade's first one. */
function cartArtOf(salon: Salon | null): ArtKind {
  const trade = String(salon?.industry ?? '').toUpperCase();
  const industry: IndustryKey = isIndustryKey(trade) ? trade : 'NAIL';
  return cartCopy({ key: salon?.branding?.cartArt, industry, lang: bookLang() }).art;
}

function EmptyCart({ accent, salon }: { accent: string; salon: Salon | null }) {
  // The salon's template for its trade (lib/cart-art.ts) and its own words, if any.
  const trade = String(salon?.industry ?? '').toUpperCase();
  const industry: IndustryKey = isIndustryKey(trade) ? trade : 'NAIL';
  const copy = cartCopy({ key: salon?.branding?.cartArt, industry, lang: bookLang(), title: salon?.branding?.cartTitle, hint: salon?.branding?.cartHint });
  const words = (s: string) => (industry === 'NAIL' ? s : industryText(s, industry, salon?.name ? [salon.name] : []));
  const perks: [string, string, string][] = copy.perks.map((p) => [p.icon, words(p.title), words(p.sub)]);
  return (
    <div style={{ padding: '16px 2px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* Picture beside the words: a bigger, drawn picture in less height than
          the old small circle stacked over centred text. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 0 12px' }}>
        <CartArt kind={copy.art} color={accent} size={64} tile />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: INK, lineHeight: 1.3 }}>{copy.title}</div>
          <div style={{ fontSize: 12.5, color: 'var(--c94a3b8)', marginTop: 4, lineHeight: 1.5 }}>{copy.hint}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 10, marginTop: 4 }}>
        {perks.map(([icon, title, sub]) => (
          <div key={title} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: SOFT }}>
            <span style={{ fontSize: 16, lineHeight: 1.2 }}>{icon}</span>
            <span>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: INK }}>{title}</span>
              <span style={{ display: 'block', fontSize: 12, color: '#8fa0bb', marginTop: 2, lineHeight: 1.45 }}>{sub}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Mobile: floating action bar. Always on screen, never behind the content. */
function MobileBar({ unpriced, embedded, count, totalCents, fmt, durationMinutes, canContinue, label, onContinue, accent, pinRef, grandLabel, art, who, note }: {
  embedded: boolean; count: number; totalCents: number; fmt: (c: number) => string; durationMinutes: number;
  unpriced?: number;
  canContinue: boolean; label: string; onContinue: () => void; accent: string;
  /** When set, totalCents is the ALL-visits/group figure and this names it ("3 visits"). */
  grandLabel?: string;
  /** The salon's empty-cart picture (lib/cart-art.ts), so the phone bar matches the desktop cart. */
  art?: ArtKind;
  /** Embed only: keeps the bar floating above the fold while the form is on screen. */
  pinRef?: React.MutableRefObject<HTMLDivElement | null>;
  /** Step 1 on a phone: the "Who's coming?" row, attached to the top of the bar. */
  who?: WhoProps | null;
  /** rt472: one line above the button ("Next: send your design photo"). */
  note?: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // In an iframe a fixed bar would pin itself to the bottom of the iframe box, so
  // inside an embed we let it flow right after the content and ask the host page to
  // scroll it into view instead (the WordPress embed listens for this).
  const ref = useRef<HTMLDivElement | null>(null);
  const wasOn = useRef(canContinue);
  useEffect(() => {
    const on = canContinue; const was = wasOn.current; wasOn.current = on;
    if (!embedded || !on || was || !ref.current) return;
    const y = Math.round(ref.current.getBoundingClientRect().top + (window.scrollY || 0));
    try { window.parent.postMessage({ type: 'lumio-embed-reveal', y, h: ref.current.offsetHeight }, '*'); } catch { /* ignore */ }
  }, [canContinue, embedded]);

  const bar = (
    <div ref={(node) => { ref.current = node; if (pinRef) pinRef.current = node; }} className="lumio-bar" style={{
      padding: '11px 12px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
      ...(embedded
        ? {
            // No `position: fixed` here — inside an iframe that would pin the bar to the
            // bottom of the FRAME (which is taller than the screen), i.e. the end of the
            // form. We translate it instead, using the host's viewport position, so it
            // floats above the fold exactly like the fixed bar on the hosted page.
            position: 'relative', zIndex: 40, marginTop: 12, borderRadius: 18,
            background: '#fff',
            boxShadow: `0 20px 44px -14px rgba(15,42,82,0.38), 0 0 0 1px ${tint(accent, 0.10)}`,
            ['--accent' as string]: accent,
            ['--accent-dark' as string]: shade(accent, 0.28),
            ['--accent-glow' as string]: tint(accent, 0.55),
          }
        : {
            background: 'rgba(255,255,255,.94)',
            position: 'fixed', left: 10, right: 10, bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
            zIndex: 2147483000, borderRadius: 20,
            boxShadow: `0 20px 44px -14px rgba(15,42,82,0.38), 0 0 0 1px ${tint(accent, 0.10)}`,
            backdropFilter: 'saturate(1.5) blur(10px)', WebkitBackdropFilter: 'saturate(1.5) blur(10px)',
            ['--accent' as string]: accent,
            ['--accent-dark' as string]: shade(accent, 0.28),
            ['--accent-glow' as string]: tint(accent, 0.55),
          }),
    } as React.CSSProperties}>
      {who && <WhoPicker who={who} accent={accent} compact />}
      {note && <div style={{ flexBasis: '100%', display: 'flex', gap: 8, alignItems: 'center', padding: '0 2px 8px', borderBottom: '1px solid #eef1f6', fontSize: 13, color: '#475569' }}>{note}</div>}
      {/* Same drawn picture as the cart on a computer — not a stock emoji bag. */}
      <span style={{ position: 'relative', width: 44, height: 44, flexShrink: 0 }}>
        <CartArt kind={art ?? 'bag'} color={accent} size={44} tile />
        {count > 0 && (
          <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 19, height: 19, padding: '0 5px', borderRadius: 999,
            background: accent, color: '#fff', fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center',
            boxShadow: `0 0 0 2px #ffffff, 0 4px 10px -4px ${tint(accent, 0.95)}` }}>{count}</span>
        )}
      </span>
      <div style={{ flex: '1 1 0', minWidth: 0 }}>
        <div style={{ fontSize: 12, color: '#8fa0bb', fontWeight: 600 }}>
          {count === 0 ? bt('No service yet') : btf(count === 1 ? '{n} service' : '{n} services', { n: count })}{durationMinutes > 0 && <> · {fmtDur(durationMinutes)}</>}{grandLabel && <> · <b style={{ color: INK }}>{btf('total for {label}', { label: grandLabel })}</b></>}
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, color: INK, letterSpacing: -0.3 }}>{totalMoney(totalCents, unpriced ?? 0, fmt)}{!HIDE_PRICES && totalCents > 0 && (unpriced ?? 0) > 0 ? <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280' }}> + {bt('salon price')}</span> : null}</div>
      </div>
      <button onClick={onContinue} disabled={!canContinue} className="lumio-cta"
        style={{ ...ctaBtn, width: 'auto', padding: '13px 20px', fontSize: 14.5, whiteSpace: 'nowrap',
          opacity: canContinue ? 1 : 0.42, cursor: canContinue ? 'pointer' : 'not-allowed' }}>
        {label} →
      </button>
    </div>
  );

  // Fixed bars must live on <body>: any ancestor with a transform/filter/animation
  // (a card fading in, a sticky header) turns itself into the containing block and
  // the bar silently drops to the bottom of the CARD instead of the screen.
  if (embedded || !mounted) return bar;
  return createPortal(bar, document.body);
}

/**
 * One line, no interaction: the soonest free time and today's hours. It answers
 * the only scheduling question a visitor has while reading a menu ("can I even
 * get in?") without asking them to pick anything twice.
 */
function SoonestBar({ rules, services, accent, timezone }: { rules: BookingRules; services: Service[]; accent: string; timezone?: string | null }) {
  // What this badge is allowed to claim — see lib/opening-bar.ts. Default is
  // 'hours', which states the times the owner typed in rather than promising a
  // free slot the page has no appointments to verify.
  const plan = useMemo(() => {
    const today = todayInZone(timezone);
    return planOpeningBar({
      mode: (rules as unknown as { soonestBar?: string }).soonestBar,
      day: rules.businessHours[today.getDay()],
      isDayOff: rules.daysOff.includes(ymd(today)),
    });
  }, [rules, timezone]);

  const info = useMemo(() => {
    const shortest = Math.max(15, Math.min(...(services.length ? services.map((s) => s.durationMinutes) : [30])));
    // Both halves of this line were reading the VISITOR's clock, and each one
    // was wrong on its own. `new Date()` picked the reader's calendar date, so
    // someone a day ahead of the salon was shown the wrong row of business
    // hours entirely. And generateSlots was called without the salon timezone —
    // the date picker below passes it, this bar did not — so the salon's
    // morning was filtered against the reader's "now" and the first surviving
    // slot slid by however many hours apart the two of them were. That is why
    // the same salon advertised 11:00 AM in one region and 2:00 PM in another,
    // and neither matched what the owner had typed in.
    const today = todayInZone(timezone);
    for (let i = 0; i <= Math.min(rules.maxAdvanceDays, 21); i++) {
      const d = new Date(today.getTime() + i * 86400000);
      const first = generateSlots(d, shortest, rules, timezone)[0];
      if (first) {
        const when = i === 0 ? bt('today') : i === 1 ? bt('tomorrow') : bt(WEEKDAY_NAMES[d.getDay()]);
        const h = rules.businessHours[d.getDay()];
        const close = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(h.closeMinutes / 60), h.closeMinutes % 60);
        return { when, time: fmtTime(first.start), close: fmtTime(close), sameDay: i === 0 };
      }
    }
    return null;
  }, [rules, services, timezone]);

  if (plan.kind === 'off') return null;
  // 'hours' and 'closed' say exactly what the salon card above already says
  // (open until / closed today), and on a phone the repeat cost a whole block
  // of the first screen. Only the 'soonest' mode adds something new.
  if (plan.kind === 'hours' || plan.kind === 'closed') return null;

  const pill = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 999, background: '#fff', fontSize: 12.5, fontWeight: 600 } as React.CSSProperties;
  // Only the 'soonest' mode gets here (see above): one pill, the next free
  // time. Today's hours and "open until" live on the salon card.
  return (
    <div style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 14,
      padding: '8px 10px', borderRadius: 14,
      background: `linear-gradient(120deg, ${tint(accent, 0.10)}, rgba(255,255,255,0))`,
      border: `1px solid ${tint(accent, 0.18)}`,
    }}>
      {info ? (
        <span style={{ ...pill, border: '1px solid #dcfce7', color: 'var(--c166534)', fontWeight: 700, boxShadow: '0 2px 8px -5px rgba(15,42,82,.4)' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#22c55e' }} className="lumio-dot" />
          {btf('Next opening {when} at {time}', { when: info.when, time: info.time })}
        </span>
      ) : (
        <span style={{ fontSize: 12.5, color: '#5b6b85', fontWeight: 600 }}>{bt('Pick a service — we’ll show you every free time.')}</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1 · Services: sticky category tabs + one section per category.
// Scrolling moves the tabs (scroll-spy); tapping a tab scrolls to the section.
// ---------------------------------------------------------------------------
function ServicePicker({ services, categories, selectedIds, onToggle, fmt, accent, cardFee, vatPct, dealFor, subscribe, pinning, stickyTop, renderAfter }: {
  services: Service[]; categories: Category[]; selectedIds: string[];
  /** What sits right under a picked service's card (its add-ons). */
  renderAfter?: (s: Service) => React.ReactNode;
  /** The promotion this service gets (see menuDeal) — shown on the menu itself. */
  dealFor?: (s: Service) => MenuDeal;
  onToggle: (id: string) => void; fmt: (c: number) => string; accent: string;
  /** Dual pricing (US nail-salon "cash discount" model): when the salon passes
   *  card fees on, the menu shows BOTH prices up-front so customers can choose. */
  cardFee?: { enabled: boolean; percent: number };
  /** rt238b: the salon's VAT on services (prices on the menu are before it). */
  vatPct?: number;
  /** Embed only: the host page's viewport feed. The tabs follow the scroll and stay
   *  pinned with it, even though the iframe itself never scrolls. */
  subscribe: (fn: HostSub) => () => void;
  pinning: boolean;
  stickyTop: number;
}) {
  const groups = useMemo(() => {
    // Featured services still sort to the top of their own category…
    const feat = (arr: Service[]) => [...arr].sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
    const named = categories
      .map((c) => ({ id: c.id, name: c.name, items: feat(services.filter((s) => s.categoryId === c.id)) }))
      .filter((g) => g.items.length > 0);
    const loose = feat(services.filter((s) => !s.categoryId || !categories.some((c) => c.id === s.categoryId)));
    const base = loose.length ? [...named, { id: 'other', name: bt('Other services'), items: loose }] : named;
    // …and a "Popular" group is pinned at the very top of the whole list, gathering
    // every featured service (they also remain under their own category below — the
    // way food-ordering apps surface popular items).
    const popular = services.filter((s) => s.isFeatured);
    return popular.length ? [{ id: '__popular', name: '⭐ Popular', items: popular }, ...base] : base;
  }, [services, categories]);

  const [active, setActive] = useState<string>(groups[0]?.id ?? '');
  const [q, setQ] = useState('');
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tabsRef = useRef<HTMLDivElement | null>(null);
  // The row hides its scrollbar, which on a computer left no way to reach the
  // categories past the screen edge. See lib/useHorizontalScroll.
  const tabsScroll = useHorizontalScroll<HTMLDivElement>();

  useEffect(() => { if (groups.length && !groups.some((g) => g.id === active)) setActive(groups[0].id); }, [groups, active]);

  // Scroll-spy — hosted page: read the window scroll.
  useEffect(() => {
    if (q.trim() || pinning) return;
    const onScroll = () => {
      let current = groups[0]?.id ?? '';
      for (const g of groups) {
        const el = sectionRefs.current[g.id];
        if (el && el.getBoundingClientRect().top - 170 <= 0) current = g.id;
      }
      setActive((prev) => (prev === current ? prev : current));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [groups, q, pinning]);

  // Scroll-spy — embed: the iframe never scrolls, so read the host's viewport feed.
  // setActive only fires when the category actually changes, so this costs nothing.
  useEffect(() => {
    if (q.trim() || !pinning) return;
    return subscribe((v) => {
      let current = groups[0]?.id ?? '';
      for (const g of groups) {
        const el = sectionRefs.current[g.id];
        if (el && v.top + el.offsetTop - 150 <= 0) current = g.id;
      }
      setActive((prev) => (prev === current ? prev : current));
    });
  }, [groups, q, pinning, subscribe]);

  // Pin the tab strip: sticky on the hosted page, transform inside an embed.
  const pin = usePin(subscribe, pinning, 'top', 8);

  // Keep the active tab visible in the horizontal strip.
  useEffect(() => {
    const strip = tabsRef.current;
    const btn = strip?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!strip || !btn) return;
    strip.scrollTo({ left: Math.max(0, btn.offsetLeft - strip.offsetLeft - 12), behavior: 'smooth' });
  }, [active]);

  const goTo = (id: string) => {
    setActive(id);
    const el = sectionRefs.current[id];
    if (!el) return;
    if (pinning) {
      // The host page owns the scroll — ask it to come to this section.
      try { window.parent.postMessage({ type: 'lumio-embed-scroll-to', y: Math.max(0, el.offsetTop - 70) }, '*'); } catch { /* ignore */ }
      return;
    }
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 128, behavior: 'smooth' });
  };

  const search = q.trim().toLowerCase();
  // rt291: one picture column for the whole menu when any service has a picture.
  const anyPhoto = useMemo(() => services.some((x) => okImageUrl(String(x.imageUrl ?? '').trim())), [services]);
  const shown = search
    ? [{ id: 'search', name: `Results for “${q.trim()}”`, items: services.filter((s) => s.name.toLowerCase().includes(search)) }]
    : groups;

  // Dual pricing: card price = cash price + surcharge % (rounded to the cent),
  // exactly how the salon's printed menu is built ($55 -> $56.65 at 3%).
  const dualPct = cardFee?.enabled && cardFee.percent > 0 ? cardFee.percent : 0;
  const toCard = (cents: number) => Math.round(cents * (1 + dualPct / 100));

  return (
    <div ref={pin.boxRef}>
      <div ref={(node) => { tabsRef.current = node; pin.elRef.current = node; tabsScroll.ref(node); }} className="lumio-tabs" style={{
        position: pinning ? 'relative' : 'sticky', top: pinning ? undefined : stickyTop, zIndex: 6, background: '#fff',
        display: 'flex', gap: 8, overflowX: 'auto', padding: '10px 0 12px',
        boxShadow: '0 10px 10px -10px rgba(15,42,82,0.08)',
        willChange: pinning ? 'transform' : undefined,
      }}>
        {/* Pinned to the row's own edges with sticky, so they ride along
            inside the scroller and need no wrapper around the sticky bar. */}
        {/* Always in the row on a computer (hidden, not absent, when there is
            nothing that way) so the chips do not jump 48px the first time
            somebody scrolls. */}
        {(
          <button type="button" className="lumio-tab-arrow" aria-label={bt('Scroll categories left')} onClick={() => tabsScroll.nudge(-1)}
            style={{ visibility: tabsScroll.canLeft ? 'visible' : 'hidden', position: 'sticky', left: 0, zIndex: 1, flexShrink: 0, width: 40, height: 40, borderRadius: '50%', border: '1.5px solid #e9edf4', background: '#fff', color: '#5b6b85', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(15,42,82,.14)' }}>
            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
          </button>
        )}
        {groups.map((g) => {
          const on = active === g.id && !search;
          return (
            <button key={g.id} data-tab={g.id} type="button" onClick={() => goTo(g.id)}
              style={{ padding: '10px 17px', borderRadius: 999, whiteSpace: 'nowrap', cursor: 'pointer', fontSize: 13.5, fontWeight: 600,
                border: `1px solid ${on ? 'transparent' : '#e9edf4'}`,
                background: on ? `linear-gradient(120deg, ${accent}, ${shade(accent, 0.25)})` : '#fff',
                color: on ? '#fff' : '#5b6b85',
                boxShadow: on ? `0 10px 22px -12px ${tint(accent, 0.95)}` : '0 2px 6px -4px rgba(15,42,82,.16)' }}>
              {g.name}
            </button>
          );
        })}
        {(
          <button type="button" className="lumio-tab-arrow" aria-label={bt('Scroll categories right')} onClick={() => tabsScroll.nudge(1)}
            style={{ visibility: tabsScroll.canRight ? 'visible' : 'hidden', position: 'sticky', right: 0, zIndex: 1, flexShrink: 0, width: 40, height: 40, borderRadius: '50%', border: '1.5px solid #e9edf4', background: '#fff', color: '#5b6b85', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(15,42,82,.14)' }}>
            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
          </button>
        )}
      </div>

      {services.length > 8 && (
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <span style={{ position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)', fontSize: 17, opacity: 0.75, pointerEvents: 'none' }}>🔍</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bt("Search a service…")}
            style={{ ...inputStyle, padding: '14px 14px 14px 44px', fontSize: 15, borderRadius: 12,
              border: `1.6px solid ${tint(accent, 0.55)}`, background: tint(accent, 0.05),
              boxShadow: `0 6px 18px -10px ${tint(accent, 0.7)}` }} />
        </div>
      )}

      {(vatPct ?? 0) > 0 && (
        <div style={{ margin: '2px 8px 14px 0', fontSize: 12.5, color: '#5b6b85', fontWeight: 600, background: '#f7f9fc', border: '1px solid #e9edf4', borderRadius: 10, padding: '8px 13px', display: 'inline-block' }}>
          {btf('Prices are before {percent}% VAT', { percent: vatPct as number })}
        </div>
      )}
      {dualPct > 0 && (
        <div style={{ margin: '2px 0 14px', fontSize: 12.5, color: '#5b6b85', fontWeight: 600, background: '#f7f9fc', border: '1px solid #e9edf4', borderRadius: 10, padding: '8px 13px', display: 'inline-block' }}>
          {btf('💵 Cash price · 💳 Card price (+{percent}%)', { percent: dualPct })}
        </div>
      )}
      {shown.map((g) => (
        <div key={g.id} ref={(el) => { sectionRefs.current[g.id] = el; }} style={{ marginBottom: 22, scrollMarginTop: 130 }}>
          <SectionLabel accent={accent}>{g.name}</SectionLabel>
          <div style={{ display: 'grid', gap: 10, alignContent: 'start', alignItems: 'start', gridAutoRows: 'min-content' }}>
            {g.items.map((s) => {
              const on = selectedIds.includes(s.id);
              const disc = svcDiscount(s);
              const deal = dealFor ? dealFor(s) : null;
              const promo = deal?.pct ?? 0;
              const price = afterPct(svcNetCents(s), promo);
              // A div rather than a button, because "Show more" lives inside it
              // and HTML does not allow a button inside a button — Firefox
              // drops the inner one's clicks outright. Role, tabIndex and the
              // key handler keep it exactly as operable as the button it was.
              return (
                <Fragment key={s.id}>
                <div role="button" tabIndex={0} className="lumio-row"
                  onClick={() => onToggle(s.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(s.id); }
                  }}
                  style={{ ...rowCard, borderColor: on ? accent : '#e9edf4', background: on ? tint(accent, 0.06) : '#fff',
                    boxShadow: on ? `0 10px 26px -16px ${tint(accent, 0.9)}, 0 0 0 3px ${tint(accent, 0.12)}` : rowCard.boxShadow }}>
                  <ServiceThumb url={s.imageUrl} name={s.name} keepRoom={anyPhoto} accent={accent} />
                  <span style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                    <span style={rowTitle}>
                      {s.name}
                      {s.isFeatured && <span style={{ marginLeft: 8, background: '#dcfce7', color: '#166534', borderRadius: 999, padding: '2px 8px', fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3 }}>{bt('POPULAR')}</span>}
                      {disc > 0 && <span style={{ marginLeft: 8, background: '#fee2e2', color: '#b91c1c', borderRadius: 999, padding: '2px 8px', fontSize: 10.5, fontWeight: 700 }}>{(s.discountCents ?? 0) > 0 && !HIDE_PRICES ? `-${fmt(s.priceCents - svcNetCents(s))}` : (s.discountCents ?? 0) > 0 ? bt('Sale') : `-${disc}%`}</span>}
                      {promo > 0 && <span style={{ marginLeft: 8, background: '#dcfce7', color: '#166534', borderRadius: 999, padding: '2px 8px', fontSize: 10.5, fontWeight: 700, whiteSpace: 'nowrap' }}>🎉 −{promo}%{deal?.label ? ` · ${deal.label}` : ''}</span>}
                    </span>
                    {/* The salon's own words about the service. Two clamped
                        lines: enough to say what's included ("massage, hot
                        towel and polish"), never enough to bury the price. */}
                    {/* rt291: price and "Show more" share ONE line — on a phone they
                        were three stacked lines and the card ballooned. */}
                    <ServiceDescription text={s.description?.trim() ?? ''} meta={<span style={rowMetaInline}>
                      {s.durationMinutes > 0 && <>⏳ {btf('{n} min', { n: s.durationMinutes })} {!HIDE_PRICES && <span style={{ color: 'var(--ccbd5e1)' }}>|</span>}{' '}</>}
                      {HIDE_PRICES ? null : !(s.priceCents > 0) ? (
                        // No price: never "$0.00" — the tech quotes at the salon.
                        <b style={{ color: s.isFree ? '#15803d' : '#6b4a2f', background: s.isFree ? '#dcfce7' : '#f5ebe1', borderRadius: 999, padding: '2px 9px', fontSize: 12 }}>
                          {s.isFree ? bt('Free') : s.priceFrom ? bt('Price varies') : bt('Price at salon')}
                        </b>
                      ) : (<>
                      {(disc > 0 || promo > 0) && <span style={{ textDecoration: 'line-through', color: '#b6bfcd', marginRight: 6 }}>{fmt(s.priceCents)}</span>}
                      {dualPct > 0 ? (
                        <>
                          <b style={{ color: promo > 0 ? '#15803d' : accent }}>{s.priceFrom ? 'from ' : ''}💵 {fmt(price)}</b>
                          <span style={{ color: '#8fa0bb', fontWeight: 600 }}> · 💳 {fmt(toCard(price))}</span>
                        </>
                      ) : (
                        <b style={{ color: promo > 0 ? '#15803d' : accent }}>{s.priceFrom ? 'from ' : ''}{fmt(price)}</b>
                      )}
                      </>)}
                    </span>} />
                    {deal?.upcoming && (
                      <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: 700, color: '#15803d' }}>🏷 {deal.upcoming}</span>
                    )}
                  </span>
                  <PlusCheck on={on} accent={accent} />
                </div>
                {on && renderAfter ? renderAfter(s) : null}
                </Fragment>
              );
            })}
            {g.items.length === 0 && <div style={{ color: 'var(--c94a3b8)', fontSize: 13.5, padding: '8px 2px' }}>{bt("Nothing found.")}</div>}
          </div>
        </div>
      ))}
      {renderAfter && (() => {
        const seen = new Set(shown.flatMap((g) => g.items.map((x) => x.id)));
        return selectedIds.filter((id) => !seen.has(id)).map((id) => {
          const sv = services.find((x) => x.id === id);
          return sv ? <Fragment key={`after-${id}`}>{renderAfter(sv)}</Fragment> : null;
        });
      })()}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 2 · Technician
// ---------------------------------------------------------------------------
function TechPicker({ staff, staffId, onPick, accent, serviceIds, services }: {
  staff: Staff[]; staffId: string; onPick: (id: string) => void; accent: string;
  serviceIds: string[]; services: Service[];
}) {
  // Skills are read PER TECHNICIAN, same rule as the server: a tech who
  // registered a skill list only takes services on it; a tech with no list
  // configured takes anything.
  const svcName = (sid: string) => (services.find((sv) => sv.id === sid)?.name ?? '').trim();
  /** The picked services THIS tech does not offer (empty = can take the visit). */
  const missingFor = (t: Staff): string[] => {
    const skills = t.staffServices ?? [];
    if (skills.length === 0) return []; // never configured -> unrestricted
    return serviceIds.filter((sid) => !skills.some((l) => l.serviceId === sid)).map(svcName).filter(Boolean);
  };
  const canDo = (t: Staff) => missingFor(t).length === 0;
  // The whole team stays VISIBLE. Hiding people made salons think staff had
  // vanished; a dimmed row with a reason explains itself.
  const eligible = staff.filter(canDo);
  // When nobody clears the whole visit, say WHY precisely: a service no tech
  // lists at all is a setup gap; services that several techs cover are not the
  // problem and must not be blamed in the banner.
  const nobodyLists = serviceIds
    .filter((sid) => !staff.some((t) => {
      const sk = t.staffServices ?? [];
      return sk.length === 0 || sk.some((l) => l.serviceId === sid);
    }))
    .map(svcName).filter(Boolean);
  const rows = [{ id: '', firstName: 'Any', lastName: 'nail tech', avatarUrl: null } as Staff, ...staff];

  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const daysHint = (t: Staff) => {
    const days = [...new Set((t.workingHours ?? []).map((h) => h.dayOfWeek))].sort();
    if (days.length === 0 || days.length === 7) return '';
    return days.map((d) => DAY[d]).join(' · ');
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {eligible.length === 0 && staff.length > 0 && (
        <div style={{ fontSize: 12.5, color: '#7d8ba4', background: '#f7f9fc', border: '1px solid #e9edf4', borderRadius: 10, padding: '8px 13px' }}>
          {nobodyLists.length > 0
            ? <>{bt("No technician lists ")}<b>{nobodyLists.join(', ')}</b> yet — pick “Any” and the salon will assign the right person.</>
            : <>No single technician does all of your services — pick “Any” and the salon will pair you with the right techs for each one.</>}
        </div>
      )}
      {rows.map((s) => {
        const label = `${s.firstName} ${s.lastName ?? ''}`.trim();
        const on = staffId === s.id;
        const missing = s.id ? missingFor(s) : [];
        const ok = !s.id || missing.length === 0;
        const hint = s.id ? daysHint(s) : '';
        return (
          <button key={s.id || 'any'} type="button" className="lumio-row"
            onClick={ok ? () => onPick(s.id) : undefined}
            disabled={!ok}
            aria-disabled={!ok}
            style={{ ...rowCard, padding: '15px 16px',
              borderColor: on ? accent : '#e9edf4',
              background: on ? tint(accent, 0.06) : '#fff',
              // Dimmed, not gone: the customer sees the full team and WHY this
              // person can't take the job.
              opacity: ok ? 1 : 0.45,
              cursor: ok ? 'pointer' : 'not-allowed',
              boxShadow: on ? `0 10px 26px -16px ${tint(accent, 0.9)}, 0 0 0 3px ${tint(accent, 0.12)}` : rowCard.boxShadow }}>
            <Avatar name={label} url={s.avatarUrl} size={46} accent={accent} />
            <span style={{ flex: 1, textAlign: 'left', fontSize: 15, fontWeight: 600, color: INK, marginLeft: 12, minWidth: 0 }}>
              {s.id ? label : bt('Any nail tech')}
              {!s.id && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--c94a3b8)', marginTop: 2 }}>{bt("First one free at your time")}</span>}
              {s.id && !ok && <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#b0532f', marginTop: 2 }}>{btf('Doesn’t offer {what}', { what: missing.join(', ') || bt('this service') })}</span>}
              {s.id && ok && hint && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--c94a3b8)', marginTop: 2 }}>{btf('Works {hint}', { hint })}</span>}
            </span>
            {on
              ? <span style={{ width: 30, height: 30, borderRadius: '50%', background: accent, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 15, flexShrink: 0 }}>✓</span>
              : <span style={{ padding: '8px 18px', borderRadius: 999, border: `1px solid ${ok ? accent : '#e2e8f2'}`, color: ok ? accent : '#b6bfcd', fontSize: 13, fontWeight: 600, flexShrink: 0 }}>{ok ? bt('Select') : '—'}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 3 · Date & time — a 7-day strip plus Morning / Afternoon / Evening slots.
// Times that are taken stay visible but struck through, so the page never
// looks empty and the visitor can see how busy the day is.
// ---------------------------------------------------------------------------
function TimePicker({ rules, salon, selectedDate, slot, avail, dealOn, staffId, durationMinutes, onPickDate, onPickSlot, waitlist, accent, cartBusy = [], groupNeeds = [], techName, findNextFree }: {
  rules: BookingRules; salon: Salon | null; selectedDate: Date | null; slot: Slot | null; avail: Availability | null;
  /** The % this cart gets on a day — marks the calendar and the picked day. */
  dealOn?: (d: Date) => number;
  staffId: string; durationMinutes: number; onPickDate: (d: Date) => void; onPickSlot: (s: Slot) => void;
  waitlist?: React.ReactNode; accent: string;
  /** rt275: the chosen technician's first name, and a search for the next day
   *  they really have time — so "no times" can say WHY and offer that day. */
  techName?: string;
  findNextFree?: (after: Date) => Promise<Date | null>;
  /** Times already reserved by earlier visits in this session's cart. */
  cartBusy?: { start: string; end: string }[];
  /** Group mode: one entry per person — who may serve them and for how long.
   *  elig === 'ANY' means any tech (unconfigured services). */
  groupNeeds?: { elig: 'ANY' | string[]; durationMin: number }[];
}) {
  // The day strip already passed the salon's timezone INTO generateSlots, but
  // started counting from the visitor's own date — so for a reader a day ahead
  // of the salon the whole strip was offset by one, and "today" was missing
  // from it. Half a fix reads as a working feature, which is why it survived.
  const today = useMemo(() => todayInZone(salon?.timezone), [salon?.timezone]);
  const maxDate = useMemo(() => new Date(today.getTime() + rules.maxAdvanceDays * 86400000), [today, rules.maxAdvanceDays]);

  // The strip starts at the first bookable day and slides a week at a time.
  const firstOpen = useMemo(() => {
    for (let i = 0; i <= rules.maxAdvanceDays; i++) {
      const d = new Date(today.getTime() + i * 86400000);
      if (!isClosedDay(d, rules) && generateSlots(d, Math.max(durationMinutes, 15), rules, salon?.timezone).length > 0) return d;
    }
    return today;
  }, [today, rules, durationMinutes, salon?.timezone]);

  const [stripStart, setStripStart] = useState<Date>(firstOpen);
  useEffect(() => { setStripStart(firstOpen); }, [firstOpen]);
  useEffect(() => { if (!selectedDate) onPickDate(firstOpen); }, [firstOpen, selectedDate, onPickDate]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(stripStart.getTime() + i * 86400000)), [stripStart]);
  const shift = (weeks: number) => {
    const next = new Date(stripStart.getTime() + weeks * 7 * 86400000);
    if (next < today) { setStripStart(today); return; }
    if (next > maxDate) return;
    setStripStart(next);
  };

  const slots = useMemo(
    () => (selectedDate ? generateSlots(selectedDate, Math.max(durationMinutes, 15), rules, salon?.timezone) : []),
    [selectedDate, durationMinutes, rules, salon?.timezone],
  );

  // Structural check for groups, busy times IGNORED: can the salon's current
  // skill lists seat this many people at once at all? When they can't, every
  // single day is empty and the empty state must explain the real reason.
  const groupShortage = useMemo(() => {
    if (groupNeeds.length <= 1 || !avail || avail.noStaff) return false;
    const allTechs = avail.eligibleStaffIds;
    const need = groupNeeds
      .filter((g) => g.elig !== 'ANY' || allTechs.length > 0)
      .map((g) => (g.elig === 'ANY' ? allTechs : g.elig));
    const assign = (i: number, used: Set<string>): boolean => {
      if (i >= need.length) return true;
      for (const tech of need[i]) {
        if (used.has(tech)) continue;
        used.add(tech);
        if (assign(i + 1, used)) return true;
        used.delete(tech);
      }
      return false;
    };
    return !assign(0, new Set());
  }, [groupNeeds, avail]);

  // A slot is bookable when the chosen tech is free — or, with "Any", when at
  // least one technician who can do every picked service is free.
  const isFree = useCallback((s: Slot) => {
    if (!avail) return true;
    // The salon blocked this time for everyone (a private event, training…).
    if (avail.salonBusy.length && overlapsTz(s, avail.salonBusy, salon?.timezone)) return false;
    if (avail.noStaff) return true;                 // no team on file — shop assigns later

    // Group: every person starts together, so the salon needs enough DIFFERENT
    // technicians free at once. Guests are few (≤4), so try every assignment.
    if (groupNeeds.length > 1) {
      const allTechs = avail.eligibleStaffIds;
      // (structural shortage is reported separately below — see groupShortage)
      const freeFor = (tech: string, mins: number) => {
        const end = new Date(s.start.getTime() + mins * 60000);
        return !overlapsTz({ start: s.start, end }, avail.staffBusy[tech] ?? [], salon?.timezone);
      };
      const options = groupNeeds.map((g) =>
        (g.elig === 'ANY' ? allTechs : g.elig).filter((tech) => freeFor(tech, g.durationMin)),
      );
      // A guest whose services nobody lists is seated by the desk — they don't
      // consume a matched tech here.
      const need = options.filter((_, i) => groupNeeds[i].elig !== 'ANY' || allTechs.length > 0);
      const assign = (i: number, used: Set<string>): boolean => {
        if (i >= need.length) return true;
        for (const tech of need[i]) {
          if (used.has(tech)) continue;
          used.add(tech);
          if (assign(i + 1, used)) return true;
          used.delete(tech);
        }
        return false;
      };
      if (assign(0, new Set())) return true;
      // Turns mode — only if the SALON opted into it (Settings → Rules).
      // A 2-tech salon that wants a party of 4 seats them in waves: the slot
      // stays bookable as the group's ARRIVAL time, each guest's services just
      // need someone eligible free (the same tech may serve several guests in
      // turns; nobody's calendar is locked — the desk assigns). Strict salons
      // simply do not offer the time.
      if (groupShortage && rules.groupPolicy === 'flexible') return need.every((opts) => opts.length > 0);
      return false;
    }
    // A specific tech was chosen → that one person must be free for the whole
    // block. A tech who is NOT in the eligible pool (can't do a picked service)
    // gets no slots at all — before this check, an unknown id fell through to
    // an empty busy list and the whole day looked open.
    if (staffId) {
      if (!avail.eligibleStaffIds.includes(staffId)) return false;
      // Visits already in the cart are not on the server yet — block the same
      // tech from being picked twice for overlapping times in this session.
      // Server busy blocks are UTC instants (tz-anchored); the cart's own
      // pending visits are wall-time like the slot itself — compare each in kind.
      return !overlapsTz(s, avail.staffBusy[staffId] ?? [], salon?.timezone) && !overlaps(s, cartBusy);
    }
    // "Any tech": bookable when EACH service has at least one eligible tech free — they
    // may be different people (specialist salons). A service with no team of its own is
    // treated as free (the shop assigns it afterwards).
    return avail.perService.every((ps) =>
      // noStaff: brand-new salon, nobody on file. unstaffed: nobody LISTS this
      // service — the desk assigns it by hand, so it must not block the visit.
      ps.noStaff || ps.unstaffed || ps.eligibleStaffIds.some((id) => !overlapsTz(s, ps.staffBusy[id] ?? [], salon?.timezone)),
    );
  }, [avail, staffId, cartBusy, groupNeeds, groupShortage, rules.groupPolicy, salon?.timezone]);

  // rt272 Hiển thị giờ thông minh: the salon's rule may show only a few of the
  // free times (lib/smart-slots.ts). Same buttons, fewer of them.
  const pickedMinutes = slot ? slot.start.getHours() * 60 + slot.start.getMinutes() : null;
  // rt281: "Show more times" adds a FEW more real times on the first tap and
  // never a count. rt400: the second tap shows EVERY free time — a customer who
  // wants 11:00 must be able to find it; a time that cannot be found online is
  // a booking the salon does not get. Resets with the day/tech.
  const MORE_STEP = 2, MORE_TAPS = 2;
  const [more, setMore] = useState<{ key: string; n: number }>({ key: '', n: 0 });
  const moreKey = `${selectedDate ? ymd(selectedDate) : ''}|${staffId}`;
  const moreN = more.key === moreKey ? more.n : 0;
  const smart = useMemo(() => {
    const r = rules as unknown as { smartSlots?: string; smartSlotsPerDay?: number };
    if (smartMode(r.smartSlots) === 'off' || moreN >= MORE_TAPS) return { list: slots, near: new Set<number>() };
    // rt279: which technicians count. A chosen one, or every eligible one for "any".
    const techs = !avail || avail.noStaff || groupNeeds.length > 1 ? [] : staffId ? [staffId] : avail.eligibleStaffIds;
    const step = Math.max(5, rules.slotStepMinutes) * 60_000;
    const tz = salon?.timezone;
    // Free AND butting against a real booking (within one step) of a tech who
    // is free at that time. Off-shift and leave blocks run for hours — a
    // booking does not — so blocks of 4 h or more are not bookings.
    const nearFor = (sl: Slot): boolean => {
      if (!techs.length) return false;
      const st = tz ? Date.parse(wallTimeToISO(sl.start, tz)) : sl.start.getTime();
      const en = st + (sl.end.getTime() - sl.start.getTime());
      return techs.some((id) => {
        const busy = avail!.staffBusy[id] ?? [];
        if (overlapsTz(sl, busy, tz)) return false;
        // rt400: only a real visit counts. A lunch break or a gap between two
        // shifts is "busy" too, and is the same every day — it pulled the same
        // four times onto every date and left the morning with one.
        const visits = avail!.staffBooked ? (avail!.staffBooked[id] ?? []) : busy;
        return visits.some((iv) => {
          const a = Date.parse(iv.start), b = Date.parse(iv.end);
          if (!avail!.staffBooked && b - a >= 4 * 3_600_000) return false;
          return (b <= st && st - b <= step) || (a >= en && a - en <= step);
        });
      });
    };
    const grid = slots.map((s) => { const free = isFree(s); return { minutes: s.start.getHours() * 60 + s.start.getMinutes(), free, near: free && nearFor(s) }; });
    // rt277: the salon + the date seed which times a quiet day shows, so days
    // differ. rt279: + the technician — each person's day looks like their own.
    const dayKey = slots[0] ? ymd(slots[0].start) : '';
    // "Any technician" draws on the whole team, so it offers a little more.
    const perDay = (Number(r.smartSlotsPerDay) || 6) + (!staffId && techs.length >= 2 ? 2 : 0) + moreN * MORE_STEP;
    const keep = smartVisible(grid, r.smartSlots, perDay, pickedMinutes, `${salon?.slug ?? salon?.name ?? ''}|${dayKey}|${staffId || 'any'}`);
    // rt282: free times right next to a real visit (for "No waiting" suggestions).
    const near = new Set<number>(slots.filter((_, i) => grid[i].near).map((s) => s.start.getTime()));
    return { list: slots.filter((_, i) => keep.has(i)), near };
  }, [slots, isFree, rules, pickedMinutes, salon?.slug, salon?.name, salon?.timezone, avail, staffId, groupNeeds.length, moreN]);
  const shownSlots = smart.list;

  // rt282 "★ Suggested for you": up to three of the times on screen — the
  // soonest, one right after a real visit (no waiting), one in another part of
  // the day. Only when the day offers enough choice to need help (4+).
  const suggestions = useMemo(() => {
    const free = shownSlots.filter((s) => isFree(s));
    if (free.length < 4) return [] as { slot: Slot; why: string }[];
    const part = (s: Slot) => (s.start.getHours() < 12 ? 0 : s.start.getHours() < 17 ? 1 : 2);
    const out: { slot: Slot; why: string }[] = [{ slot: free[0], why: bt('Soonest') }];
    const used = new Set([free[0].start.getTime()]);
    const nearOne = free.find((s) => !used.has(s.start.getTime()) && smart.near.has(s.start.getTime()));
    if (nearOne) { out.push({ slot: nearOne, why: bt('No waiting') }); used.add(nearOne.start.getTime()); }
    const parts = new Set(out.map((o) => part(o.slot)));
    const other = free.find((s) => !used.has(s.start.getTime()) && !parts.has(part(s)));
    if (other) out.push({ slot: other, why: part(other) === 1 ? bt('Afternoon') : part(other) === 2 ? bt('After work') : bt('Morning') });
    return out.length >= 2 ? out : [];
  }, [shownSlots, isFree, smart.near]);

  const canShowMore = moreN < MORE_TAPS && slots.filter((s) => isFree(s)).length > shownSlots.filter((s) => isFree(s)).length;
  const visibleSlots = shownSlots;

  // `key` stays English so the icon lookup keeps working in any language.
  const groups: { key: string; label: string; items: Slot[] }[] = useMemo(() => {
    const g = { Morning: [] as Slot[], Afternoon: [] as Slot[], Evening: [] as Slot[] };
    for (const s of visibleSlots) {
      const h = s.start.getHours();
      if (h < 12) g.Morning.push(s); else if (h < 17) g.Afternoon.push(s); else g.Evening.push(s);
    }
    return [
      { key: 'Morning', label: bt('Morning'), items: g.Morning },
      { key: 'Afternoon', label: bt('Afternoon'), items: g.Afternoon },
      { key: 'Evening', label: bt('Evening'), items: g.Evening },
    ].filter((x) => x.items.length > 0);
  }, [visibleSlots]);

  const anyFree = slots.some(isFree);

  // rt275: a day with nothing for the chosen technician (Amy's, Dec 2026:
  // Joycie on leave until the 21st) used to say only "Try the next one" —
  // and every next one said the same. Look ahead for her first real opening.
  const emptyDay = !!selectedDate && !!avail && (groups.length === 0 || !anyFree);
  const [nextFree, setNextFree] = useState<{ key: string; date: Date | null | undefined } | null>(null);
  const lookKey = emptyDay && staffId && findNextFree ? `${staffId}|${ymd(selectedDate!)}|${durationMinutes}` : '';
  useEffect(() => {
    if (!lookKey || !findNextFree || !selectedDate) return;
    let live = true;
    setNextFree(null);
    findNextFree(selectedDate).then((d) => { if (live) setNextFree({ key: lookKey, date: d }); }).catch(() => { if (live) setNextFree({ key: lookKey, date: undefined }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey]);
  const next = nextFree && nextFree.key === lookKey ? nextFree : null;
  const sameWeek = (d: Date) => d.getTime() - (selectedDate?.getTime() ?? 0) < 7 * 86400000;

  const dealPct = (d: Date) => (dealOn ? dealOn(d) : promoPctFor(salon, d, undefined));
  const promo = selectedDate ? dealPct(selectedDate) : 0;

  return (
    <div>
      {/* rt282: ★ Suggested for you — the same buttons as the time grid, three of them. */}
      {suggestions.length > 0 && (
        <div style={{ border: `1.5px solid ${tint(accent, 0.4)}`, background: tint(accent, 0.07), borderRadius: 16, padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: 0.5, color: shade(accent, 0.25), marginBottom: 8 }}>★ {bt('SUGGESTED FOR YOU')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${suggestions.length}, minmax(0, 1fr))`, gap: 8 }}>
            {suggestions.map(({ slot: s, why }) => {
              const on = !!slot && slot.start.getTime() === s.start.getTime();
              return (
                <button key={s.start.toISOString()} type="button" onClick={() => onPickSlot(s)} className="lumio-slot"
                  style={{ minHeight: 54, padding: '8px 6px', borderRadius: 12, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                    border: `${on ? 2 : 1}px solid ${on ? accent : '#e9edf4'}`, background: '#fff', color: on ? accent : INK, fontFamily: 'inherit' }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>{fmtTime(s.start)}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--c64748b)' }}>{why}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* month + jump-to-date */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontWeight: 700, color: INK, fontSize: 15 }}>
          {selectedDate && <span style={{ color: accent, marginRight: 8 }}>📅 {selectedDate.toLocaleDateString(bookLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}</span>}
          <span style={{ color: 'var(--c64748b)', fontWeight: 600 }}>{bt(MONTH_NAMES[stripStart.getMonth()])} {stripStart.getFullYear()}</span>
        </div>
        {/* rt279: the calendar must OPEN on the first tap. The old 38 px icon had
            an invisible date box laid over it without a positioned parent, so
            the tap often landed beside the box and nothing opened. Now the
            (transparent) date box covers the whole pill — a tap on a phone
            opens the native picker — and a click on a computer calls
            showPicker(), since clicking a date box's body alone does not. */}
        <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
          <span aria-hidden="true"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', borderRadius: 999, border: `1px solid ${tint(accent, 0.45)}`, background: tint(accent, 0.08), color: accent, fontSize: 13.5, fontWeight: 700 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
            {bt('Pick a date')}
          </span>
          <input type="date" aria-label={bt('Pick a date')} value={selectedDate ? ymd(selectedDate) : ''} min={ymd(today)} max={ymd(maxDate)}
            onClick={(e) => { try { (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { /* not allowed here — the native tap still works */ } }}
            onChange={(e) => {
              const [y, m, d] = e.target.value.split('-').map(Number);
              if (!y) return;
              const picked = new Date(y, m - 1, d);
              onPickDate(picked); setStripStart(picked);
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0, margin: 0 }} />
        </span>
      </div>

      {/* 7-day strip */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 18 }}>
        <button onClick={() => shift(-1)} disabled={stripStart <= today} style={{ ...arrowBtn, opacity: stripStart <= today ? 0.35 : 1 }}>‹</button>
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {days.map((d) => {
            const closed = isClosedDay(d, rules) || d > maxDate;
            const on = !!selectedDate && sameDay(d, selectedDate);
            const deal = dealPct(d);
            return (
              <button key={d.toISOString()} type="button" disabled={closed} onClick={() => onPickDate(d)}
                style={{ display: 'grid', justifyItems: 'center', gap: 2, padding: '8px 2px', borderRadius: 12, border: 'none', cursor: closed ? 'not-allowed' : 'pointer',
                  background: on ? `linear-gradient(140deg, ${accent}, ${shade(accent, 0.28)})` : 'transparent',
                  boxShadow: on ? `0 10px 22px -12px ${tint(accent, 0.95)}` : 'none',
                  color: on ? '#fff' : closed ? 'var(--ccbd5e1)' : INK, position: 'relative' }}>
                <span style={{ fontSize: 17, fontWeight: 700, textDecoration: closed ? 'line-through' : 'none' }}>{d.getDate()}</span>
                <span style={{ fontSize: 11, opacity: on ? 0.95 : 0.6 }}>{bt(DOW_SHORT[d.getDay()])}</span>
                {!on && deal > 0 && !closed && <span style={{ position: 'absolute', top: 2, right: 6, fontSize: 9, fontWeight: 700, color: '#16a34a' }}>-{deal}%</span>}
              </button>
            );
          })}
        </div>
        <button onClick={() => shift(1)} disabled={new Date(stripStart.getTime() + 7 * 86400000) > maxDate} style={arrowBtn}>›</button>
      </div>

      {promo > 0 && (
        <div style={{ marginBottom: 14, padding: '9px 12px', borderRadius: 10, background: '#ecfdf5', border: '1px solid var(--c6ee7b7)', color: '#065f46', fontSize: 13, fontWeight: 600 }}>
          🎉 −{promo}% off on this day — applied automatically.
        </div>
      )}

      {/* A service nobody lists no longer blocks the day — the booking goes in
          and the front desk assigns someone. A quiet note keeps it honest. */}
      {avail && !avail.noStaff && avail.perService.some((ps) => ps.unstaffed) && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, background: '#fffbeb', border: '1px solid var(--cfde68a)', color: '#92400e', fontSize: 12.5, fontWeight: 600 }}>
          🛠️ Part of your visit isn&apos;t linked to a technician yet — the salon will assign the right person after you book.
        </div>
      )}
      {/* More guests than technicians for these services: bookable, in waves.
          Said BEFORE the times so nobody expects four chairs at once. */}
      {groupNeeds.length > 1 && groupShortage && rules.groupPolicy === 'flexible' && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, background: '#fffbeb', border: '1px solid var(--cfde68a)', color: '#92400e', fontSize: 12.5, fontWeight: 600, lineHeight: 1.6 }}>
          👥 Your group is bigger than the number of technicians who do these services — the salon will serve you in turns, so some guests may wait a little between starts. The times below are your group&apos;s arrival time.
        </div>
      )}
      {groups.length === 0 || !anyFree ? (
        groupNeeds.length > 1 && groupShortage && rules.groupPolicy !== 'flexible' ? (
          /* Strict salon: the staffing maths can never seat this group at once,
             so no date will help — say the real reason, not "try tomorrow". */
          <div style={{ padding: '22px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 30, marginBottom: 8 }}>👥</div>
            <div style={{ textAlign: 'left', fontSize: 13.5, color: '#92400e', background: '#fffbeb', border: '1px solid var(--cfde68a)', borderRadius: 12, padding: '12px 16px', lineHeight: 1.65 }}>
              A group of <b>{groupNeeds.length}</b> needs <b>{groupNeeds.length} different technicians</b> free at the same time — more than currently offer the services you picked, so no day will show times. Try different services, book one person at a time, or call the salon to arrange your group.
            </div>
            {waitlist}
          </div>
        ) : (
        <div style={{ padding: '26px 0', textAlign: 'center', color: 'var(--c94a3b8)' }}>
          <div style={{ fontSize: 30, marginBottom: 6 }}>😔</div>
          {lookKey && techName && !(next && next.date === undefined) ? (
            !next ? (
              <div style={{ fontSize: 14 }}>{btf('{name} has no free time on this day. Looking for the next one…', { name: techName })}</div>
            ) : next.date ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 14, color: 'var(--c475569)' }}>
                  {btf(sameWeek(next.date) ? '{name} has no free time on this day.' : '{name} is next free on {date}.', { name: techName, date: next.date.toLocaleDateString(bookLocale(), { weekday: 'long', month: 'long', day: 'numeric' }) })}
                </div>
                <button type="button" onClick={() => onPickDate(next.date!)}
                  style={{ minHeight: 44, padding: '0 20px', borderRadius: 12, border: 'none', background: accent, color: '#ffffff', fontFamily: 'inherit', fontSize: 14.5, fontWeight: 700, cursor: 'pointer' }}>
                  {btf('See times on {date}', { date: next.date.toLocaleDateString(bookLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) })}
                </button>
                <div style={{ fontSize: 13 }}>{bt('Or go back and choose another technician.')}</div>
              </div>
            ) : (
              <div style={{ fontSize: 14 }}>{btf('{name} has no free time in the next 6 weeks. Go back and choose another technician, or join the waitlist.', { name: techName })}</div>
            )
          ) : (
            <div style={{ fontSize: 14 }}>{bt("No times left on this day. Try the next one.")}</div>
          )}
          {waitlist}
        </div>
        )
      ) : (
        <>
          {groups.map((g) => (
            <div key={g.label} style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span style={{ flex: 1, height: 1, background: '#eef1f6' }} />
                <span style={{ fontWeight: 700, color: INK, fontSize: 12.5, letterSpacing: 0.4 }}>
                  {g.key === 'Morning' ? '🌤 ' : g.key === 'Afternoon' ? '☀️ ' : '🌙 '}{g.label.toUpperCase()}
                </span>
                <span style={{ flex: 1, height: 1, background: '#eef1f6' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {g.items.map((s) => {
                  const free = isFree(s);
                  const on = !!slot && slot.start.getTime() === s.start.getTime();
                  return (
                    <button key={s.start.toISOString()} type="button" disabled={!free} onClick={() => onPickSlot(s)}
                      className={free ? 'lumio-slot' : undefined}
                      style={{ padding: '13px 6px', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: free ? 'pointer' : 'not-allowed',
                        border: `1px solid ${on ? accent : '#e9edf4'}`, background: on ? tint(accent, 0.10) : free ? '#fff' : '#f6f8fb',
                        boxShadow: on ? `0 10px 24px -16px ${tint(accent, 0.95)}, 0 0 0 3px ${tint(accent, 0.12)}` : '0 2px 6px -4px rgba(15,42,82,.16)',
                        color: !free ? '#c3cbd8' : on ? accent : INK, textDecoration: free ? 'none' : 'line-through' }}>
                      {fmtTime(s.start)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {canShowMore && (
            <button type="button" onClick={() => setMore({ key: moreKey, n: moreN + 1 })}
              style={{ display: 'block', width: '100%', minHeight: 44, margin: '-4px 0 12px', borderRadius: 12, border: `1px dashed ${tint(accent, 0.45)}`, background: 'transparent', color: accent, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
              {moreN + 1 >= MORE_TAPS ? bt('See all times') : bt('Show more times')}
            </button>
          )}
          {waitlist}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 4 · Confirm — appointment card, services, your details, payment.
// ---------------------------------------------------------------------------
function ConfirmStep({ offers, promoGift, onRepick, unpriced, salon, slot, employee, lines, fmt, totalCents, depositCents, cardFee, rules, paymentType, setPaymentType, canPayFull, payFull, setPayFull, form, setForm, smsConsent, setSmsConsent, accent, error, infoOk, isMobile, party, address, setAddress, nearZip, setNearZip, who }: {
  /** rt729: the one offer of this visit, and the bill with it. `first`: only for a first visit, checked by phone. */
  offers?: { list: { key: PickKey; first: boolean; title: string; sub: string }[]; at: PickKey; pick: (k: PickKey) => void; total: number; first: boolean };
  /** rt711: what this very visit is given by the running promotion ('' = nothing). */
  promoGift?: string;
  /** rt444 — signed in: book as me, or for a friend (credits my invite). */
  who?: { name: string; forFriend: boolean; pick: (friend: boolean) => void; signOut: () => void; referral: { code: string; youGet: number; friendGets: number } | null };
  salon: Salon | null; slot: Slot; employee: Staff | null; lines: Line[]; fmt: (c: number) => string; totalCents: number; party?: Party | null;
  /** rt278: the time was refused by the salon's calendar — go back and pick another. */
  onRepick?: () => void;
  unpriced?: number;
  depositCents: number; cardFee?: { enabled: boolean; percent: number }; rules: BookingRules; paymentType: 'PAY_ONLINE' | 'PAY_LATER'; setPaymentType: (v: 'PAY_ONLINE' | 'PAY_LATER') => void;
  canPayFull?: boolean; payFull?: boolean; setPayFull?: (v: boolean) => void;
  form: { firstName: string; lastName: string; email: string; phone: string; birthDate: string; partySize: string };
  // Updated with the previous value (setForm((f) => …)), never a copy taken at
  // render time: the browser's autofill writes name, phone and email in one
  // burst, and each change built from the same stale copy wiped the others —
  // so what was booked was not what the customer saw in the boxes.
  setForm: React.Dispatch<React.SetStateAction<{ firstName: string; lastName: string; email: string; phone: string; birthDate: string; partySize: string }>>;
  smsConsent: boolean; setSmsConsent: (v: boolean) => void; accent: string; error: string | null; infoOk: boolean; isMobile: boolean;
  /** Home services: the client's address (undefined = not asked). */
  address?: string; setAddress?: (v: string) => void;
  /** rt728: the client's postal code, for the neighbours' programme (undefined = not asked). */
  nearZip?: string; setNearZip?: (v: string) => void;
}) {
  // rt280: own phone → the browser's saved contact card; salon device → nothing remembered.
  const [shared, setShared] = useState(true);
  useEffect(() => { setShared(isSharedDevice()); }, []);
  const ac = (token: string) => (shared ? 'off' : token);
  const nm = (own: string, kiosk: string) => (shared ? kiosk : own);
  const showPhoneError = form.phone.trim().length > 0 && !isValidPhone(form.phone);
  const showEmailError = form.email.trim().length > 0 && !isValidEmail(form.email);
  return (
    <div>
      <p style={{ color: 'var(--c64748b)', fontSize: 14, margin: '-6px 0 16px' }}>{bt('Review your details and complete your appointment.')}</p>

      <Card title={bt("APPOINTMENT")}>
        <InfoRow icon="🏪" label={bt("Location")} value={salon?.name ?? ''} sub={salon?.address ?? undefined} />
        <InfoRow icon="📅" label={bt("Date")} value={slot.start.toLocaleDateString(bookLocale())} />
        <InfoRow icon="🕐" label={bt("Time")} value={`${slot.end.getTime() > slot.start.getTime() ? `${fmtTime(slot.start)} – ${fmtTime(slot.end)}` : fmtTime(slot.start)}${salonZoneHint(salon?.timezone) ? ` (${btf('{city} time', { city: (salon!.timezone!.split('/').pop() || '').replace(/_/g, ' ') })})` : ''}`} />
        <InfoRow icon="👤" label={bt("Technician")} value={employee ? `${`${employee.firstName} ${employee.lastName ?? ''}`.trim()} · ${bt('Your choice')}` : bt('Any available — the salon picks for you')} last />
      </Card>

      <Card title={bt("SERVICES")}>
        {party && party.map((g, gi) => (
          <div key={gi} style={{ padding: '8px 0 2px', borderBottom: '1px solid #eef1f6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13.5, fontWeight: 700, color: accent }}>
              <span>{gi === 0 ? '👤' : '👥'} {g.name} <span style={{ fontWeight: 500, color: 'var(--c94a3b8)' }}>· {btf(g.lines.length === 1 ? '{n} service' : '{n} services', { n: g.lines.length })}</span></span>
              <span style={{ color: INK }}>{totalMoney(g.cents, g.lines.filter((x) => x.noPrice).length, fmt)}</span>
            </div>
            {g.lines.map((l) => (
              <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0 5px 22px', fontSize: 13.5 }}>
                <span style={{ color: INK }}>{l.name}{l.durationMinutes > 0 && <span style={{ color: 'var(--c94a3b8)' }}> · {btf('{n} min', { n: l.durationMinutes })}</span>}</span>
                <span style={{ fontWeight: 600, color: INK, whiteSpace: 'nowrap' }}>{lineMoney(l, fmt)}</span>
              </div>
            ))}
          </div>
        ))}
        {!party && lines.map((l) => (
          <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid #eef1f6' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <CartThumb url={l.imageUrl} />
              <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: INK }}>{l.name}</div>
              <div style={{ fontSize: 12.5, color: 'var(--c94a3b8)', marginTop: 2 }}>{l.durationMinutes > 0 ? btf('{n} min', { n: l.durationMinutes }) : ''}{employee && <>{l.durationMinutes > 0 ? ' · ' : ''}👤 <b style={{ color: accent }}>{employee.firstName}</b></>}</div>
              </div>
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: INK, whiteSpace: 'nowrap' }}>{lineMoney(l, fmt)}</div>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 12, fontWeight: 700, color: INK, fontSize: 15 }}>
          <span>{party ? `👥 ${btf('Total · group of {n}', { n: party.length })}` : bt("Total")}</span><span>{totalMoney(totalCents, unpriced ?? 0, fmt)}</span>
        </div>
        {!HIDE_PRICES && (salon?.tax?.servicePercent ?? 0) > 0 && totalCents > 0 && (() => {
          // rt238b: the salon charges VAT on services — said here in numbers, paid at the salon.
          const pct = salon!.tax!.servicePercent;
          const vat = Math.round((totalCents * pct) / 100);
          return (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 6, fontSize: 13.5, color: '#475569' }}><span>{btf('VAT {percent}%', { percent: pct })}</span><span>{fmt(vat)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 4, fontWeight: 700, color: INK, fontSize: 15 }}><span>{bt('Total incl. VAT')}</span><span>{fmt(totalCents + vat)}</span></div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{bt('VAT is added when you pay at the salon')}</div>
            </>
          );
        })()}
        <UnpricedNote cents={totalCents} unpriced={unpriced ?? 0} />
        {promoGift && <div style={{ fontSize: 13, color: '#7c5c22', background: '#fdf7ee', border: '1px solid #f0e2cc', borderRadius: 8, padding: '8px 11px', marginTop: 8, lineHeight: 1.5, fontWeight: 600 }}>🎁 {btf('Your booking comes with: {gift}. Nothing to enter.', { gift: promoGift })}</div>}
        {offers && <OfferPick {...offers} accent={accent} fmt={fmt} plain={totalCents} />}
        {!offers && salon?.firstVisit?.enabled && ((salon.firstVisit.rules?.length ?? 0) > 0 || !!salon.firstVisit.gift) && (
          <div style={{ fontSize: 12, color: '#7c5c22', background: '#fdf7ee', border: '1px solid #f0e2cc', borderRadius: 8, padding: '7px 11px', marginTop: 8, lineHeight: 1.5 }}>
            {(salon.firstVisit.rules?.length ?? 0) > 0
              ? '🎁 Visit reward: we check your visit count automatically (by phone/email) and the matching discount is applied to your booking price.'
              : `🎁 First visit? ${salon.firstVisit.gift} is on us — we check by phone/email, nothing to enter.`}
          </div>
        )}
      </Card>

      <Card title={bt("YOUR DETAILS")}>
        {who && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 13.5, color: '#475569', marginBottom: 8 }}>
              <span>{btf('Signed in as {name}', { name: who.name || '…' })}</span>
              <button type="button" onClick={who.signOut} style={{ background: 'none', border: 0, padding: 0, color: '#64748b', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>{bt('Not you?')}</button>
            </div>
            <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {([false, true] as const).map((friend) => {
                const on = who.forFriend === friend;
                return (
                  <button key={String(friend)} type="button" role="radio" aria-checked={on} onClick={() => who.pick(friend)}
                    style={{ padding: '10px 12px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600, textAlign: 'center',
                      border: `1.5px solid ${on ? accent : '#e2e8f0'}`, background: on ? tint(accent, 0.08) : '#fff', color: on ? accent : INK }}>
                    {friend ? bt('For a friend') : bt('For me')}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 8, lineHeight: 1.5 }}>
              {who.forFriend
                ? (who.referral
                  ? btf("Enter your friend's name and phone. If it is their first visit, you get {you} points when they come in.", { you: who.referral.youGet })
                  : bt("Enter your friend's name and phone."))
                : bt('This visit is saved to your account and earns your points.')}
            </div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
          <Field label={bt("First name")} required><input style={inputStyle} name={nm('given-name', 'lb-first')} autoComplete={ac('given-name')} data-own-autofill={shared ? undefined : '1'} value={form.firstName} onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, firstName: v })); }} /></Field>
          <Field label={bt("Last name")}><input style={inputStyle} name={nm('family-name', 'lb-last')} autoComplete={ac('family-name')} data-own-autofill={shared ? undefined : '1'} value={form.lastName} onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, lastName: v })); }} /></Field>
          <Field label={PHONE_OPTIONAL ? bt("Phone (or email)") : bt("Phone")} required={!PHONE_OPTIONAL}>
            <input style={{ ...inputStyle, borderColor: showPhoneError ? '#ef4444' : '#dbe2ee' }} value={form.phone} inputMode="tel" type="tel" name={nm('tel', 'lb-phone')} autoComplete={ac('tel')} data-own-autofill={shared ? undefined : '1'} placeholder={bt("e.g. (201) 555-0123")}
              onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, phone: v })); }} />
            {showPhoneError && <div style={{ color: '#ef4444', fontSize: 12, marginTop: 4 }}>{bt("Enter a valid phone number (8\u201315 digits).")}</div>}
          </Field>
          <Field label={bt("Email (optional)")}>
            <input style={{ ...inputStyle, borderColor: showEmailError ? '#ef4444' : '#dbe2ee' }} type="email" name={nm('email', 'lb-email')} autoComplete={ac('email')} data-own-autofill={shared ? undefined : '1'} value={form.email} placeholder="you@email.com"
              onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, email: v })); }} />
            {showEmailError
              ? <div style={{ color: '#ef4444', fontSize: 12, marginTop: 4 }}>{bt("Enter a valid email address.")}</div>
              : <div style={{ fontSize: 11.5, color: 'var(--c94a3b8)', marginTop: 4 }}>{bt('We’ll email your receipt 💌')}</div>}
          </Field>
          {address !== undefined && setAddress && (
            <Field label={bt('Service address (optional)')}><input style={inputStyle} value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} placeholder={bt('Street, city')} autoComplete={ac('street-address')} data-own-autofill={shared ? undefined : '1'} /></Field>
          )}
          <Field label={bt("🎂 Birthday (optional)")}><BirthdayInput value={form.birthDate} onChange={(iso) => setForm((f) => ({ ...f, birthDate: iso }))} /></Field>
        </div>

        {salon?.neighbor && setNearZip && (() => {
          // rt728: optional, and never a reason the booking cannot go through
          const n = salon.neighbor; const typed = (nearZip ?? '').trim(); const tick = n.ask === 'tick'; const yes = tick ? typed === 'near' : isNear(n.zips, typed);
          return (
            <div style={{ marginTop: 8, marginBottom: 8, padding: '12px 14px', background: yes ? tint(accent, 0.07) : SOFT, border: `1px solid ${yes ? accent : '#e6eaf2'}`, borderRadius: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: INK }}>{bt('Live or work nearby?')}</div>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: '#475569', margin: '2px 0 8px' }}>{neighborPerks(n, fmt, bookLang() === 'vi').join(' · ')}</div>
              {tick
                ? <label style={{ display: 'flex', gap: 9, alignItems: 'center', minHeight: 44, cursor: 'pointer', fontSize: 14, color: INK }}><input type="checkbox" checked={yes} onChange={(e) => setNearZip(e.target.checked ? 'near' : '')} style={{ width: 18, height: 18, accentColor: accent, flexShrink: 0 }} />{bt('Yes, count me as a neighbor')}</label>
                : <input style={{ ...inputStyle, maxWidth: 220 }} value={typed} maxLength={10} inputMode={/^\d/.test(n.zips?.[0] ?? '0') ? 'numeric' : 'text'} autoComplete={ac('postal-code')} placeholder={bt('Your ZIP or postal code (optional)')} aria-label={bt('Your ZIP or postal code (optional)')} onChange={(e) => setNearZip(e.target.value)} />}
              {!tick && typed.length >= 4 && <div role="status" style={{ fontSize: 13, marginTop: 6, color: yes ? accent : '#64748b', fontWeight: yes ? 600 : 400 }}>{yes ? bt('You are our neighbor. We remember it from this booking on.') : bt('This code is outside our neighborhood. You can still book as usual.')}</div>}
            </div>
          );
        })()}

        <div style={{ marginTop: 8, padding: '12px 14px', background: SOFT, border: '1px solid #e6eaf2', borderRadius: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: INK, marginBottom: 4 }}>{bt('📱 Appointment text updates')}</div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--c64748b)' }}>
            {btf('We’ll text you confirmations & reminders for this appointment from {salon}. Up to ~6 msgs/month. Msg & data rates may apply. Reply STOP to opt out, HELP for help.', { salon: salon?.name || bt('the salon') })}
          </p>
          <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginTop: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)} style={{ marginTop: 2, width: 16, height: 16, accentColor: accent, flexShrink: 0 }} />
            <span style={{ fontSize: 12, color: 'var(--c475569)', lineHeight: 1.5 }}>{bt('Also send me special offers & promotions by text')} <span style={{ color: 'var(--c94a3b8)' }}>{bt('(optional)')}</span></span>
          </label>
          <div style={{ fontSize: 11, color: 'var(--c94a3b8)', marginTop: 9 }}>
            <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: accent, textDecoration: 'none', fontWeight: 600 }}>{bt("Privacy")}</a>
            <span style={{ margin: '0 6px' }}>·</span>
            <a href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: accent, textDecoration: 'none', fontWeight: 600 }}>{bt("Messaging Terms")}</a>
          </div>
        </div>
      </Card>

      {depositCents > 0 && (() => {
        // The salon asks a deposit: there is no "pay at the salon" choice to
        // make — the card is taken now, the rest at the visit. Said in numbers.
        const feePct = cardFee?.enabled ? cardFee.percent : 0;
        const fee = feePct > 0 ? Math.round((depositCents * feePct) / 100) : 0;
        const dep = salon?.deposit;
        const pctLabel = dep?.type === 'percent' && Math.round((totalCents * dep.percent) / 100) === depositCents
          ? btf('Deposit · {percent}% of {total}', { percent: dep.percent, total: fmt(totalCents) })
          : bt('Deposit');
        const full = Boolean(canPayFull && payFull);
        const fullFee = feePct > 0 ? Math.round((totalCents * feePct) / 100) : 0;
        const rest = full ? 0 : Math.max(0, totalCents - depositCents);
        const hold = dep?.holdMinutes ?? 30;
        const refund = dep?.refundHours ?? 24;
        const choice = (on: boolean, title: string, desc: string, amount: string, pick: () => void) => (
          <button type="button" onClick={pick} aria-pressed={on}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 60, padding: '10px 12px', borderRadius: 12, cursor: 'pointer', textAlign: 'left', font: 'inherit',
              border: on ? `2px solid ${accent}` : '1px solid #d5dae8', background: on ? tint(accent, 0.07) : '#fff',
            }}>
            <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', border: on ? `6px solid ${accent}` : '2px solid #94a3b8', background: '#fff' }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, minWidth: 0 }}>
              <b style={{ fontSize: 14.5, color: INK }}>{title}</b>
              <span style={{ fontSize: 12.5, color: '#64748b' }}>{desc}</span>
            </span>
            <b style={{ fontSize: 17, color: INK, whiteSpace: 'nowrap' }}>{amount}</b>
          </button>
        );
        return (
          <section aria-label={bt('Deposit')} style={{ border: `2px solid ${accent}`, borderRadius: 18, padding: '14px 16px', marginBottom: 14, background: '#fff', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 38, height: 38, borderRadius: 11, background: tint(accent, 0.1), color: accent, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <b style={{ fontSize: 15, color: INK }}>{canPayFull ? bt('How would you like to pay?') : bt('A deposit secures your time')}</b>
                <span style={{ fontSize: 12.5, color: '#64748b' }}>{bt('Required by the salon for online bookings')}</span>
              </div>
            </div>
            {canPayFull && setPayFull && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {choice(!full,
                  dep?.type === 'percent' ? btf('Pay a {percent}% deposit', { percent: dep.percent }) : bt('Pay a deposit'),
                  btf('The rest ({amount}) is paid at the salon after your visit', { amount: fmt(Math.max(0, totalCents - depositCents)) }),
                  fmt(depositCents + fee), () => setPayFull(false))}
                {choice(full, bt('Pay in full now'), bt('Nothing left to pay at the salon'), fmt(totalCents + fullFee), () => setPayFull(true))}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, background: tint(accent, 0.07), borderRadius: 12, padding: '10px 12px' }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, color: INK }}>{bt('Due today')}</span>
              <b style={{ fontSize: 26, letterSpacing: '-0.02em', color: INK }}>{fmt(full ? totalCents + fullFee : depositCents + fee)}</b>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span style={{ color: '#475569' }}>{full ? bt('Services') : pctLabel}</span><b style={{ color: INK }}>{fmt(full ? totalCents : depositCents)}</b></div>
              {(full ? fullFee : fee) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span style={{ color: '#475569' }}>{btf('Card fee · {percent}%', { percent: feePct })}</span><b style={{ color: INK }}>{fmt(full ? fullFee : fee)}</b></div>}
              {rest > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, paddingTop: 7, borderTop: '1px dashed #dbe2ee' }}><span style={{ color: '#475569' }}>{bt('Pay at the salon after your visit')}</span><b style={{ color: INK }}>{fmt(rest)}</b></div>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, lineHeight: 1.5, color: '#475569' }}>
              <span style={{ display: 'flex', gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}><path d="M5 12l5 5 9-10" /></svg>
                <span>{full
                  ? (refund > 0
                    ? (dep?.fullLateKeep === 'all'
                      ? btf('Cancel {hours}+ hours before and the full amount goes back to your card. Later, or if you don’t come, it is not refunded.', { hours: refund })
                      : btf('Cancel {hours}+ hours before and the full amount goes back to your card. Later, or if you don’t come, the deposit part ({amount}) is kept and the rest is refunded.', { hours: refund, amount: fmt(depositCents) }))
                    : (dep?.fullLateKeep === 'all'
                      ? bt('Cancel any time before your appointment and the full amount goes back to your card. If you don’t come, it is not refunded.')
                      : btf('Cancel any time before your appointment and the full amount goes back to your card. If you don’t come, the deposit part ({amount}) is kept and the rest is refunded.', { amount: fmt(depositCents) })))
                  : refund > 0
                  ? btf('Cancel {hours}+ hours before and the deposit goes back to your card. Later, or if you don’t come, it is not refunded.', { hours: refund })
                  : bt('Cancel any time before your appointment and the deposit goes back to your card. If you don’t come, it is not refunded.')}</span>
              </span>
              {hold > 0 && (
                <span style={{ display: 'flex', gap: 8 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b45309" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                  <span>{btf('We hold this time for {minutes} minutes while you pay.', { minutes: hold })}</span>
                </span>
              )}
            </div>
          </section>
        );
      })()}

      {depositCents <= 0 && (rules.onlinePaymentEnabled || rules.payLaterEnabled) && (
        <Card title={bt("PAYMENT")}>
          <div style={{ display: 'grid', gap: 10 }}>
            {rules.onlinePaymentEnabled && (
              <PayOption selected={paymentType === 'PAY_ONLINE'} onClick={() => setPaymentType('PAY_ONLINE')}
                title={depositCents > 0 ? btf('Pay deposit now · {amount}', { amount: fmt(depositCents) }) : bt('Pay online now')}
                desc={bt("Secure card payment. Your spot is held instantly.")} accent={accent} />
            )}
            {rules.payLaterEnabled && (
              <PayOption selected={paymentType === 'PAY_LATER'} onClick={() => setPaymentType('PAY_LATER')}
                title={bt("Pay at the salon")} desc={bt("Cash or card when you arrive.")} accent={accent} />
            )}
          </div>
        </Card>
      )}

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid var(--cfecaca)', color: '#b91c1c', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 12 }}>
          {error}
          {onRepick && (
            <div style={{ marginTop: 10 }}>
              <button type="button" onClick={onRepick}
                style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: accent, color: '#ffffff', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                {bt('Choose another time')}
              </button>
              <span style={{ marginLeft: 10, fontSize: 12.5, color: 'var(--c64748b)' }}>{bt('Your details stay filled in.')}</span>
            </div>
          )}
        </div>
      )}
      {!infoOk && <div style={{ color: 'var(--c94a3b8)', fontSize: 12.5, marginBottom: 8 }}>{bt('Enter your first name and phone number to confirm. Email is optional.')}</div>}
    </div>
  );
}

type OnlineDue = {
  bookingId: string; cents: number; kind: 'deposit' | 'full'; restCents: number; heldUntil: number | null;
  phase: 'ready' | 'starting' | 'open' | 'checking' | 'failed' | 'paid'; error?: string; provider?: string;
};

const svgLock = (size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
const svgCheck = (size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
);

/**
 * Step 5. While money is owed online (deposit / pay-now) this is the PAYMENT
 * screen: what is due, how long the time is held, why a try failed and a way
 * to try again. Only a payment our server has verified turns it into
 * "You're booked". Nothing owed → the plain confirmation.
 */
function AfterBooking({ embedded, accent, fmt, salonName, salonAddress, firstName, serviceName, when, bookedVisits, paidOnline, due, pending, now, refundHours, holdMinutes, onPay, onPickTime, onReset, venmoSlot, tech, designToken }: {
  embedded: boolean; accent: string; fmt: (c: number) => string; salonName: string; salonAddress: string;
  firstName: string; serviceName: string; when: string; bookedVisits: string[]; paidOnline: boolean;
  due: OnlineDue | null; pending: boolean; now: number; refundHours: number; holdMinutes: number;
  onPay: () => void; onPickTime: () => void; onReset: () => void;
  /** "Pay with Venmo" (PayPal salons in US dollars), shown above the regular pay button. */
  venmoSlot?: React.ReactNode;
  /** rt355: the technician and who picked them ("Lan · Bạn đã chọn" / "Mai · Tiệm xếp cho bạn"). */
  tech?: { name: string; view: StaffPickView } | null;
  /** rt469: the appointment's self-service token — "Have a design in mind?" under the summary. */
  designToken?: string;
}) {
  const shell: React.CSSProperties = { background: '#fff', borderRadius: embedded ? 12 : '0 0 14px 14px', padding: 'clamp(18px, 4vw, 32px) clamp(14px, 4vw, 32px)' };
  const col: React.CSSProperties = { maxWidth: 460, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 };
  const box: React.CSSProperties = { border: '1px solid #e6eaf2', borderRadius: 16, padding: '12px 14px', background: '#fff' };
  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14 };
  const big: React.CSSProperties = { ...ctaBtn, minHeight: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 16, fontWeight: 800, background: `var(--btn, ${accent})`, color: 'var(--btn-ink, #fff)', boxShadow: 'none' };

  if (pending && due) {
    const left = due.heldUntil ? Math.max(0, due.heldUntil - now) : null;
    const expired = left !== null && left <= 0;
    const mm = left !== null ? Math.floor(left / 60000) : 0;
    const ss = left !== null ? Math.floor((left % 60000) / 1000) : 0;
    const busy = due.phase === 'starting' || due.phase === 'checking';
    const title = expired ? bt('Your held time was released')
      : due.phase === 'failed' ? bt('The payment didn’t go through')
      : due.phase === 'checking' ? bt('Checking your payment…')
      : due.phase === 'open' ? bt('Complete the payment in the secure window')
      : due.phase === 'ready' ? bt('Choose how to pay')
      : bt('Opening secure payment…');
    const warn = expired || due.phase === 'failed';
    return (
      <div style={shell}>
        <div style={col}>
          <div role={warn ? 'alert' : 'status'} aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 16, background: warn ? '#fff7ed' : '#f5f6ff', border: `1.5px solid ${warn ? '#fdba74' : tint(accent, 0.35)}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: warn ? '#ffedd5' : '#eef2ff', color: warn ? '#c2410c' : accent }}>
                {warn
                  ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 17h.01" /></svg>
                  : svgLock(18)}
              </span>
              <b style={{ fontSize: 16, color: warn ? '#9a3412' : INK, lineHeight: 1.35 }}>{title}</b>
            </div>
            {expired ? (
              <span style={{ fontSize: 13.5, lineHeight: 1.5, color: '#7c2d12' }}>{bt('The deposit was not paid in time, so the booking was cancelled and nothing was charged. Pick a time again to book.')}</span>
            ) : due.phase === 'failed' && due.error ? (
              <span style={{ fontSize: 13.5, lineHeight: 1.5, color: '#7c2d12' }}>{due.error}</span>
            ) : due.phase === 'open' ? (
              <span style={{ fontSize: 13.5, lineHeight: 1.5, color: '#475569' }}>{bt('Enter your card in the payment window. Your booking is confirmed the moment the payment goes through.')}</span>
            ) : due.phase === 'ready' ? (
              <span style={{ fontSize: 13.5, lineHeight: 1.5, color: '#475569' }}>{venmoSlot ? bt('Pay with Venmo, PayPal or a card. Your booking is confirmed the moment the payment goes through.') : bt('Pay with PayPal or a card. Your booking is confirmed the moment the payment goes through.')}</span>
            ) : null}
          </div>

          {left !== null && !expired && (
            <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 14 }}>
              <span aria-hidden="true" style={{ width: 62, height: 62, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 800, color: mm < 2 ? '#b91c1c' : '#92400e', background: `conic-gradient(${mm < 2 ? '#dc2626' : '#d97706'} ${Math.round(Math.min(1, left / Math.max(1, holdMinutes * 60_000)) * 360)}deg, #eef1f6 0)` }}>
                <span style={{ width: 50, height: 50, borderRadius: '50%', background: '#fff', display: 'grid', placeItems: 'center' }}>{mm}:{String(ss).padStart(2, '0')}</span>
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <b style={{ fontSize: 14.5, color: INK }}>{bt('Your time is held for you')}</b>
                <span style={{ fontSize: 13, lineHeight: 1.5, color: '#475569' }}>
                  {when ? `${when}. ` : ''}{btf('Pay within {m} min {s} s or the time is released.', { m: mm, s: ss })}
                </span>
              </div>
            </div>
          )}

          <div style={{ ...box, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ ...row, alignItems: 'baseline' }}>
              <span style={{ color: '#475569' }}>{due.kind === 'deposit' ? bt('Deposit due today') : bt('Due now')}</span>
              <b style={{ fontSize: 20, color: INK }}>{fmt(due.cents)}</b>
            </div>
            {due.kind === 'deposit' && due.restCents > 0 && (
              <div style={row}><span style={{ color: '#475569' }}>{bt('Pay at the salon after your visit')}</span><b style={{ color: INK }}>{fmt(due.restCents)}</b></div>
            )}
            {serviceName && <span style={{ fontSize: 12.5, color: '#64748b' }}>{serviceName}{when ? ` · ${when}` : ''}</span>}
          </div>

          {!expired && venmoSlot}
          {expired ? (
            <button type="button" onClick={onPickTime} className="lumio-cta" style={big}>{bt('Pick a time again')}</button>
          ) : (
            <button type="button" onClick={onPay} disabled={busy} className="lumio-cta" style={{ ...big, opacity: busy ? 0.65 : 1, cursor: busy ? 'default' : 'pointer' }}>
              {svgLock(18)}
              {due.phase === 'starting' ? bt('Opening secure payment…')
                : due.phase === 'checking' ? bt('Checking payment…')
                : due.provider === 'paypal' ? btf('Pay {amount} with PayPal or card', { amount: fmt(due.cents) })
                : due.phase === 'failed' ? btf('Try again · {amount}', { amount: fmt(due.cents) })
                : btf('Pay {amount} now', { amount: fmt(due.cents) })}
            </button>
          )}
          {!expired && (
            <button type="button" onClick={onPickTime} style={{ minHeight: 44, border: 'none', background: 'none', color: '#475569', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{bt('Pick a different time')}</button>
          )}
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, color: '#64748b' }}>
            {svgLock(13)}{bt('Card payment is secure — we never see your card number.')}
          </span>
        </div>
      </div>
    );
  }

  const many = bookedVisits.length > 1;
  return (
    <div style={shell}>
      <div style={col}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
          <span style={{ width: 66, height: 66, borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'grid', placeItems: 'center' }}>{svgCheck(34)}</span>
          <h2 style={{ margin: '4px 0 0', fontSize: 23, color: INK }}>
            {many ? btf('{n} bookings received', { n: bookedVisits.length }) : paidOnline ? (firstName ? btf('You’re booked, {name}!', { name: firstName }) : bt('You’re booked!')) : bt('Booking received')}
          </h2>
          <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.55 }}>
            {paidOnline ? bt('Payment received. A confirmation is on its way.') : bt('A confirmation is on its way.')}
          </p>
        </div>

        {many ? (
          <div style={{ ...box, padding: 0, overflow: 'hidden' }}>
            {bookedVisits.map((label, i) => (
              <div key={i} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', padding: '10px 13px', borderTop: i ? '1px solid #eef1f6' : 'none', fontSize: 13.5, color: '#334155' }}>
                <span style={{ color: '#16a34a', flexShrink: 0, marginTop: 1 }}>{svgCheck(15)}</span><span>{label}</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ ...box, padding: '2px 14px' }}>
            {serviceName && <div style={{ ...row, padding: '11px 0', borderBottom: '1px solid #eef1f6' }}><span style={{ color: '#475569' }}>{bt('Service')}</span><b style={{ color: INK, textAlign: 'right' }}>{serviceName}</b></div>}
            {when && <div style={{ ...row, padding: '11px 0', borderBottom: salonAddress ? '1px solid #eef1f6' : 'none' }}><span style={{ color: '#475569' }}>{bt('When')}</span><b style={{ color: INK, textAlign: 'right' }}>{when}</b></div>}
            {tech && (
              <div style={{ ...row, padding: '11px 0', borderBottom: salonAddress ? '1px solid #eef1f6' : 'none', alignItems: 'center' }}>
                <span style={{ color: '#475569' }}>{bt('Technician')}</span>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  {tech.name ? <b style={{ color: INK }}>{tech.name}</b> : null}
                  <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '2px 9px', background: tech.view === 'chosen' ? '#e8efff' : '#fff1de', color: tech.view === 'chosen' ? '#1d4ed8' : '#9a4a06' }}>{techWords(tech.view)}</span>
                </span>
              </div>
            )}
            {salonAddress && <div style={{ ...row, padding: '11px 0' }}><span style={{ color: '#475569' }}>{bt('Where')}</span><b style={{ color: INK, textAlign: 'right' }}>{salonName ? `${salonName} · ` : ''}{salonAddress}</b></div>}
          </div>
        )}

        {paidOnline && due ? (
          <div style={{ ...box, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ ...row, alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, color: '#15803d' }}>{svgCheck(16)}{due.kind === 'deposit' ? bt('Deposit paid') : bt('Paid online')}</span>
              <b style={{ color: INK }}>{fmt(due.cents)}</b>
            </div>
            {due.kind === 'deposit' && due.restCents > 0 && (
              <div style={{ ...row, paddingTop: 8, borderTop: '1px dashed #dbe2ee' }}><span style={{ color: '#475569' }}>{bt('Due at the salon')}</span><b style={{ color: INK }}>{fmt(due.restCents)}</b></div>
            )}
            {due.kind === 'deposit' && (
              <span style={{ fontSize: 12.5, lineHeight: 1.5, color: '#475569' }}>
                {refundHours > 0 ? btf('Need to cancel? Do it at least {hours} hours before and the deposit goes back to your card.', { hours: refundHours }) : bt('Need to cancel? Do it any time before your appointment and the deposit goes back to your card.')}
              </span>
            )}
          </div>
        ) : (
          <p style={{ margin: 0, textAlign: 'center', color: '#475569', fontSize: 14 }}>{bt('Payment: ')}<strong>{paidOnline ? bt('Paid online ✓') : bt('Pay at the salon')}</strong></p>
        )}

        {!many && designToken && <DesignPhotoCard token={designToken} accent={accent} />}

        {many && (
          <p style={{ margin: 0, color: '#64748b', fontSize: 13, lineHeight: 1.6, textAlign: 'center' }}>
            {bt('Each visit has its own confirmation and its own cancel link, so you can change one without touching the others.')}
          </p>
        )}
        <button type="button" onClick={onReset} style={{ ...primaryBtn, alignSelf: 'center', minHeight: 46, padding: '0 26px' }}>{bt('Book another')}</button>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ border: '1px solid #e6eaf2', borderRadius: 14, padding: '14px 16px', marginBottom: 14, background: '#fff' }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 0.8, color: '#8fa0bb', marginBottom: 10 }}>{title}</div>
      {children}
    </section>
  );
}
function InfoRow({ icon, label, value, sub, last }: { icon: string; label: string; value: string; sub?: string; last?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '9px 0', borderBottom: last ? 'none' : '1px solid #eef1f6' }}>
      <span style={{ width: 34, height: 34, borderRadius: 9, background: SOFT, display: 'grid', placeItems: 'center', fontSize: 15, flexShrink: 0 }}>{icon}</span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: '#8fa0bb' }}>{label}</div>
        <div style={{ fontSize: 14.5, fontWeight: 600, color: INK }}>{value}</div>
        {sub && <div style={{ fontSize: 12.5, color: 'var(--c94a3b8)', marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}
function PayOption({ selected, onClick, title, desc, accent }: { selected: boolean; onClick: () => void; title: string; desc: string; accent: string }) {
  return (
    <button type="button" onClick={onClick} className="lumio-row"
      style={{ ...rowCard, alignItems: 'flex-start', borderColor: selected ? accent : '#e6eaf2', background: selected ? '#f6f7ff' : '#fff' }}>
      <span style={{ width: 20, height: 20, borderRadius: '50%', border: `2px solid ${selected ? accent : 'var(--ccbd5e1)'}`, display: 'grid', placeItems: 'center', marginTop: 2, flexShrink: 0 }}>
        {selected && <span style={{ width: 10, height: 10, borderRadius: '50%', background: accent }} />}
      </span>
      <span style={{ textAlign: 'left', marginLeft: 12 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: INK }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: 'var(--c94a3b8)', marginTop: 2 }}>{desc}</span>
      </span>
    </button>
  );
}
function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <span style={{ display: 'block', fontSize: 12.5, color: '#5b6b85', marginBottom: 6, fontWeight: 600 }}>
        {required && <span style={{ color: '#ef4444' }}>* </span>}{label}
      </span>
      {children}
    </label>
  );
}
/** The salon's own logo (Settings -> Branding -> Logo URL). Falls back to a
 *  neutral shop mark so the header never looks broken while a salon has not
 *  uploaded one yet. */
function Logo({ url, size, scale }: { url?: string | null; size: number; scale?: number }) {
  const clean = (url ?? '').trim();
  const zoom = Math.min(200, Math.max(50, scale ?? 100)) / 100;
  if (okImageUrl(clean)) {
    // White frame by default (so transparent logos always show); the salon's
    // zoom setting lets a logo with its own background bleed edge-to-edge.
    return (
      <span style={{ width: size, height: size, borderRadius: 10, background: '#fff', display: 'grid', placeItems: 'center', overflow: 'hidden', flexShrink: 0, boxShadow: '0 2px 8px rgba(15,42,82,0.18)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={clean} alt="" width={size} height={size} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${zoom})`, transformOrigin: 'center' }} />
      </span>
    );
  }
  return (
    <span style={{ width: size, height: size, borderRadius: 10, background: 'rgba(255,255,255,0.18)', display: 'grid', placeItems: 'center', fontSize: size * 0.45, flexShrink: 0 }}>🏪</span>
  );
}

function Avatar({ name, url, size, accent }: { name: string; url: string | null; size: number; accent: string }) {
  const initials = (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt={name} width={size} height={size} style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
  return (
    <span style={{ width: size, height: size, borderRadius: '50%', background: accent, color: '#fff', display: 'grid', placeItems: 'center', fontSize: size * 0.36, fontWeight: 700, flexShrink: 0 }}>
      {initials || '?'}
    </span>
  );
}
/**
 * A small service photo on the booking menu. It appears only when the salon set a
 * valid https image AND it actually loads; otherwise it renders nothing, so rows
 * without a photo stay tight and the list never shows a broken image. 56px keeps
 * it appetising without pushing the price and the ＋ button off a phone screen.
 */
/** 40px thumbnail for the cart / confirm list. Hidden when there is no photo. */
function CartThumb({ url }: { url?: string | null }) {
  return <Thumb url={url} size={40} radius={9} />;
}

/**
 * One service picture. While it loads, a soft light tile (fixed colour: the
 * booking page is always light, and the themed variable turned the tile into
 * a black square for anyone whose dashboard is in light mode); the picture
 * fades in over it. A picture that fails takes its tile away with it.
 */
function Thumb({ url, size, radius, onFail }: { url?: string | null; size: number; radius: number; onFail?: () => void }) {
  const clean = (url ?? '').trim();
  const [ok, setOk] = useState(okImageUrl(clean));
  const [shown, setShown] = useState(clean.startsWith('data:'));
  useEffect(() => { setOk(okImageUrl(clean)); setShown(clean.startsWith('data:')); }, [clean]);
  if (!ok) return null;
  return (
    <span className={shown ? undefined : 'lumio-thumb-wait'} style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', flexShrink: 0, background: '#eef2f7', display: 'block' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={clean} alt="" width={size} height={size} loading="lazy" decoding="async"
        onLoad={() => setShown(true)} onError={() => { setOk(false); onFail?.(); }}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: shown ? 1 : 0, transition: 'opacity .25s ease' }} />
    </span>
  );
}

/**
 * The salon's own words about a service: two lines, or all of it on request.
 *
 * THE CONFLICT THIS SETTLES
 *
 * The shop writes a full description because the full description is what sells
 * a $110 package over a $63 one — it is the only place the difference between
 * them is written down. The list needs two lines or it stops being a list. Both
 * are right, so neither is asked to give way: two lines by default, the whole
 * thing one tap away.
 *
 * THREE THINGS THAT MAKE IT BEHAVE
 *
 * 1. "Show more" appears ONLY when there is more. A control that reveals
 *    nothing teaches people not to press the one that does, so the element is
 *    measured and the button is rendered only when the text actually overflows.
 *    Measuring is skipped while open — an unclamped element never overflows, so
 *    measuring then would read zero and delete the button mid-use.
 * 2. An expanded card tidies itself away once it scrolls off screen. Collapsing
 *    on ANY scroll was the request, and it is the wrong rule: a person reading
 *    nine steps scrolls a little to read them, and the text would snap shut
 *    under their eyes. Leaving the viewport is the honest signal that they are
 *    done with it.
 * 3. Pressing it must not add the service to the basket. The row is one big
 *    control, so both the click and the Enter key are stopped here — otherwise
 *    "Show more" quietly books a $110 package, and the person who finds that
 *    bug is a customer.
 */
function ServiceDescription({ text, meta }: { text: string; meta?: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    if (open) return; // see note 1
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollHeight - el.clientHeight > 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    // Rotating a phone re-wraps the text, and a description that fitted in
    // landscape may not fit in portrait.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);

  useEffect(() => {
    if (!open || typeof IntersectionObserver === 'undefined') return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => !e.isIntersecting)) setOpen(false); },
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [open]);

  return (
    <>
      {text ? <span ref={ref} style={open ? rowDescOpen : rowDesc}>{text}</span> : null}
      <span style={rowMetaLine}>
        {meta}
        {text && overflows && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
            onKeyDown={(e) => e.stopPropagation()}
            aria-expanded={open}
            style={moreBtn}
          >{open ? bt('Show less') : bt('Show more')}</button>
        )}
      </span>
    </>
  );
}

/**
 * rt291: every row of a menu that has pictures keeps the same picture column.
 * A service without one (or whose picture fails) gets a soft tile with its
 * initial, so the names line up instead of jumping left on every other card.
 */
function ServiceThumb({ url, name, keepRoom, accent }: { url?: string | null; name: string; keepRoom: boolean; accent: string }) {
  const [bad, setBad] = useState(false);
  const clean = (url ?? '').trim();
  const has = okImageUrl(clean) && !bad;
  if (has) return <Thumb url={clean} size={60} radius={14} onFail={() => setBad(true)} />;
  if (!keepRoom) return null;
  const initial = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? '•').toUpperCase();
  return (
    <span aria-hidden="true" style={{ width: 60, height: 60, borderRadius: 14, flexShrink: 0, display: 'grid', placeItems: 'center',
      background: tint(accent, 0.08), color: tint(accent, 0.7), fontSize: 22, fontWeight: 800 }}>{initial}</span>
  );
}

function PlusCheck({ on, accent }: { on: boolean; accent: string }) {
  return on
    ? <span className="lumio-added" style={{ width: 34, height: 34, borderRadius: '50%', background: accent, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 16, flexShrink: 0, boxShadow: `0 6px 16px -6px ${tint(accent, 0.95)}` }}><span className="lumio-tick" style={{ lineHeight: 1 }}>✓</span></span>
    : <span style={{ width: 34, height: 34, borderRadius: '50%', border: `1.5px solid ${accent}`, color: accent, display: 'grid', placeItems: 'center', fontSize: 18, flexShrink: 0, background: '#fff' }}>+</span>;
}
function SectionLabel({ children, accent }: { children: React.ReactNode; accent: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 10px' }}>
      <span style={{ width: 4, height: 16, borderRadius: 2, background: accent }} />
      <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: 0.6, color: accent, textTransform: 'uppercase' }}>{children}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Birthday, waitlist, deals — unchanged behaviour, restyled.
// ---------------------------------------------------------------------------
function BirthdayInput({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const init = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-') : ['', '', ''];
  const [yy, setYy] = useState(init[0]);
  const [mm, setMm] = useState(init[1] ? String(parseInt(init[1], 10)) : '');
  const [dd, setDd] = useState(init[2] ? String(parseInt(init[2], 10)) : '');
  const daysInMonth = (m: string, y: string) => {
    const mi = parseInt(m, 10);
    if (!mi) return 31;
    return new Date(parseInt(y, 10) || 2000, mi, 0).getDate();
  };
  const emit = (m: string, d: string, y: string) => {
    if (m && d && y) {
      const dNum = Math.min(parseInt(d, 10), daysInMonth(m, y));
      onChange(`${y}-${m.padStart(2, '0')}-${String(dNum).padStart(2, '0')}`);
    } else onChange('');
  };
  const clampDay = (m: string, y: string, d: string) => {
    if (d && parseInt(d, 10) > daysInMonth(m, y)) { const nd = String(daysInMonth(m, y)); setDd(nd); return nd; }
    return d;
  };
  const now = new Date().getFullYear();
  const years: number[] = []; for (let y = now; y >= 1920; y--) years.push(y);
  const days: number[] = []; for (let d = 1; d <= daysInMonth(mm, yy); d++) days.push(d);
  const sel: React.CSSProperties = { ...inputStyle, appearance: 'auto', cursor: 'pointer' };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1.1fr', gap: 8 }}>
      <select style={sel} value={mm} onChange={(e) => { setMm(e.target.value); emit(e.target.value, clampDay(e.target.value, yy, dd), yy); }} aria-label={bt("Birth month")}>
        <option value="">{bt('Month')}</option>
        {MONTH_NAMES.map((name, i) => <option key={i} value={String(i + 1)}>{bt(name)}</option>)}
      </select>
      <select style={sel} value={dd} onChange={(e) => { setDd(e.target.value); emit(mm, e.target.value, yy); }} aria-label={bt("Birth day")}>
        <option value="">{bt('Day')}</option>
        {days.map((d) => <option key={d} value={String(d)}>{d}</option>)}
      </select>
      <select style={sel} value={yy} onChange={(e) => { setYy(e.target.value); emit(mm, clampDay(mm, e.target.value, dd), e.target.value); }} aria-label={bt("Birth year")}>
        <option value="">{bt('Year')}</option>
        {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
      </select>
    </div>
  );
}

function WaitlistCta({ base, preferredDate, serviceId, fmtAccent }: { base: string; preferredDate: Date | null; serviceId?: string; fmtAccent: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ customerName: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    if (!f.customerName.trim()) { setErr(bt('Please enter your name.')); return; }
    if (!isValidPhone(f.phone) && !isValidEmail(f.email)) { setErr(bt('Please enter a valid phone or email so we can reach you.')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`${base}/waitlist`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerName: f.customerName, phone: f.phone || undefined, email: f.email || undefined, preferredDate: preferredDate ? ymd(preferredDate) : undefined, serviceId: serviceId || undefined }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.message || bt('Could not join')); }
      setDone(true);
    } catch (e) { setErr(e instanceof Error ? e.message : bt('Could not join')); }
    finally { setBusy(false); }
  }

  if (done) return (
    <div style={{ marginTop: 12, background: '#ecfdf5', border: '1px solid var(--c6ee7b7)', borderRadius: 12, padding: '12px 14px', color: '#065f46', fontSize: 14, textAlign: 'center' }}>
      {bt('✓ You’re on the waitlist! We’ll reach out if a spot opens up.')}
    </div>
  );
  return (
    <div style={{ marginTop: 12, border: '1px solid #e6eaf2', borderRadius: 12, padding: '12px 14px' }}>
      {!open ? (
        <button onClick={() => setOpen(true)} style={{ background: 'none', border: 'none', color: fmtAccent, fontSize: 14, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
          {bt('Can’t find a time? Join the waitlist →')}
        </button>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10 }}>
            <div style={{ fontWeight: 700, color: INK }}>{bt("Join the waitlist")}</div>
            <button onClick={() => { setOpen(false); setErr(null); }} aria-label={bt("Close")} style={{ background: 'none', border: 'none', color: 'var(--c94a3b8)', fontSize: 22, lineHeight: 1, cursor: 'pointer' }}>×</button>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            <input placeholder={bt("Your name")} value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value })} style={inputStyle} />
            <input placeholder={bt("Phone")} value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} style={inputStyle} />
            <input placeholder={bt("Email (optional)")} value={f.email} type="email" onChange={(e) => setF({ ...f, email: e.target.value })} style={inputStyle} />
          </div>
          {err && <p style={{ color: '#dc2626', fontSize: 13, margin: '8px 0 0' }}>{err}</p>}
          <button onClick={submit} disabled={busy} style={{ ...ctaBtn, marginTop: 10 }}>{busy ? bt('Joining…') : bt('Join waitlist')}</button>
        </div>
      )}
    </div>
  );
}

// Always-on program promos (first visit / bring friends). Display only — the
// actual % is applied server-side at booking time (can't be spoofed).
/** " · until Oct 25" / " · from Nov 1" / " · Nov 1–Nov 30" for a program with run dates. */
function windowSpan(w: PromoWindow | undefined, today: string): string {
  if (!w) return '';
  const f = (ymd: string) => { try { return new Date(ymd + 'T00:00:00').toLocaleDateString(bookLocale(), { month: 'short', day: 'numeric' }); } catch { return ymd; } };
  const upcoming = !!w.startDate && w.startDate > today;
  if (upcoming && w.endDate) return ` · ${f(w.startDate!)}–${f(w.endDate)}`;
  if (upcoming) return ` · ${btf('from {date}', { date: f(w.startDate!) })}`;
  if (w.endDate) return ` · ${btf('until {date}', { date: f(w.endDate) })}`;
  return '';
}

/** rt729: "Khách mới" — what a first visit gets, and one nail to try. Folded after two lines so the menu stays in view. */
function NewOffersCard({ o, fmt, accent, onTry, hidePrices }: { o: NewOffers; fmt: (c: number) => string; accent: string; onTry?: (serviceId: string) => void; hidePrices: boolean }) {
  const vi = bookLang() === 'vi'; const [all, setAll] = useState(false); const T = (v: string, e: string) => (vi ? v : e);
  const lines = offerCard(o, fmt, vi); const shown = all ? lines : lines.slice(0, 2); const tries = onTry ? openTries(o, vi) : [];
  if (!lines.length && !tries.length) return null;
  return (
    <section aria-label={T('Khách mới', 'New clients')} style={{ background: '#fff', border: `1px solid ${tint(accent, 0.28)}`, borderRadius: 14, padding: '14px 16px', margin: '0 0 12px', display: 'grid', gap: 10 }}>
      <div><b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{T('Lần đầu đến tiệm?', 'New here?')}</b><span style={{ fontSize: 14, color: '#475569', lineHeight: 1.45 }}>{T('Mỗi lần đến, bạn chọn một ưu đãi.', 'One offer per visit, your choice.')}</span></div>
      {tries.map((t) => (
        <div key={t.serviceId} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: tint(accent, 0.07), borderRadius: 12, padding: '12px 14px' }}>
          <span style={{ flex: '1 1 180px', minWidth: 0 }}><b style={{ display: 'block', fontSize: 15, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{t.title}</b><span style={{ fontSize: 14, color: '#475569', lineHeight: 1.45 }}>{t.sub}</span></span>
          <button type="button" onClick={() => onTry!(t.serviceId)} style={{ font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: '0 18px', borderRadius: 999, border: `1.5px solid ${accent}`, background: '#fff', color: accent, cursor: 'pointer' }}>{T('Chọn giờ', 'Pick a time')}</button>
        </div>
      ))}
      {!hidePrices && shown.map((l, i) => <div key={l.title} style={{ borderTop: i ? '1px solid #eef1f6' : 0, paddingTop: i ? 10 : 0 }}><b style={{ display: 'block', fontSize: 15, fontWeight: 600, color: INK, lineHeight: 1.35 }}>{l.title}</b>{l.sub && <span style={{ fontSize: 14, color: '#64748b', lineHeight: 1.45 }}>{l.sub}</span>}</div>)}
      {!hidePrices && lines.length > 2 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} style={{ justifySelf: 'start', font: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 36, padding: 0, border: 0, background: 'none', color: accent, cursor: 'pointer' }}>{all ? T('Thu gọn', 'Show less') : T(`Xem thêm ${lines.length - 2} ưu đãi`, `${lines.length - 2} more offers`)}</button>}
    </section>
  );
}

/** rt729: one offer a visit, chosen before booking. The price is confirmed by the salon's own check of the phone. */
function OfferPick({ list, at, pick, total, first, accent, fmt, plain }: { list: { key: PickKey; first: boolean; title: string; sub: string }[]; at: PickKey; pick: (k: PickKey) => void; total: number; first: boolean; accent: string; fmt: (c: number) => string; plain: number }) {
  const vi = bookLang() === 'vi'; const T = (v: string, e: string) => (vi ? v : e); const news = list.some((x) => x.first);
  return (
    <div style={{ borderTop: '1px solid #eef1f6', marginTop: 12, paddingTop: 12, display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 15, fontWeight: 600, color: INK }}>{list.length > 1 ? (news ? T('Lần đầu đến tiệm? Chọn một ưu đãi', 'First visit? Choose one offer') : T('Chọn một ưu đãi', 'Choose one offer')) : news ? T('Ưu đãi cho lần đầu', 'Your first-visit offer') : T('Ưu đãi của bạn', 'Your offer')}</b>
      <div role="radiogroup" style={{ display: 'grid', gap: 8 }}>
        {list.map((x) => { const on = x.key === at; return (
          <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => pick(x.key)} style={{ font: 'inherit', textAlign: 'left', display: 'flex', gap: 12, alignItems: 'center', minHeight: 56, padding: '8px 14px', borderRadius: 12, cursor: 'pointer', border: `1.5px solid ${on ? accent : '#e2e8f0'}`, background: on ? tint(accent, 0.07) : '#fff', color: INK }}>
            <span aria-hidden style={{ width: 18, height: 18, borderRadius: 9, flex: 'none', boxSizing: 'border-box', border: on ? `5px solid ${accent}` : '1.5px solid #94a3b8' }} />
            <span style={{ minWidth: 0 }}><b style={{ display: 'block', fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{x.title}</b><span style={{ fontSize: 14, color: '#64748b', lineHeight: 1.4 }}>{x.sub}</span></span>
          </button>); })}
      </div>
      {total !== plain && !HIDE_PRICES && <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: INK, fontSize: 15 }}><span>{T('Tổng với ưu đãi này', 'Total with this offer')}</span><span>{fmt(total)}</span></div>}
      {first && <span style={{ fontSize: 13, color: '#64748b', lineHeight: 1.45 }}>{T('Dành cho lần đầu đến tiệm. Tiệm kiểm tra theo số điện thoại khi bạn đặt.', 'For your first visit here. We check by phone when you book.')}</span>}
    </div>
  );
}

function ProgramBanner({ pg, fv, gr, today, fixDays = 0, near }: {
  near?: NeighborDeal | null;
  fixDays?: number;
  pg?: PromoGift | null;
  fv?: { enabled: boolean; percent: number; message: string; rules?: { visit: number; percent: number }[]; gift?: string; oneGift?: boolean } & PromoWindow;
  gr?: { enabled: boolean; message: string; tiers: { minSize: number; percent: number }[] } & PromoWindow;
  /** Salon-local YYYY-MM-DD: a program past its last day is not advertised. */
  today: string;
}) {
  const lines: string[] = [];
  const span = (w?: PromoWindow) => windowSpan(w, today);
  // rt711: the running promotion's gift
  if (pg && !windowEnded(pg, today)) lines.push(`🎁 ${pg.categoryName ? btf('{gift} with {what}', { gift: pg.gift, what: pg.categoryName }) : btf('{gift} with your visit', { gift: pg.gift })}${span(pg)}`);
  const ord = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
  const fvRules = fv?.enabled && !windowEnded(fv, today) ? (fv.rules?.length ? fv.rules : (fv.percent > 0 && !fv.gift ? [{ visit: 1, percent: fv.percent }] : [])) : [];
  if (fvRules.length) {
    const tiers = fvRules.map((r) => btf('{n} visit: {percent}% off', { n: ord(r.visit), percent: r.percent })).join(' · ');
    lines.push(`🎁 ${fv!.message || bt('Visit rewards')} — ${tiers} ${bt('(applied automatically)')}${span(fv)}`);
  }
  // rt546: a free extra for a brand-new customer.
  if (fv?.enabled && fv.gift && !windowEnded(fv, today)) {
    lines.push(`🎁 ${btf('New here? Your first visit comes with: {gift}', { gift: fv.gift })}${fvRules.length ? '' : span(fv)}${fv.oneGift && pg && !windowEnded(pg, today) ? ` · ${bt('one gift per visit, your choice')}` : ''}`);
  }
  if (gr?.enabled && gr.tiers.length > 0 && !windowEnded(gr, today)) {
    const tiers = gr.tiers.map((t) => btf('{size}+ people: {percent}% off', { size: t.minSize, percent: t.percent })).join(' · ');
    lines.push(`👯 ${gr.message || bt('Bring your friends and save!')} — ${tiers}${span(gr)}`);
  }
  if (fixDays > 0) lines.push(`💅 ${btf('One broken nail fixed free within {n} days of your visit', { n: fixDays })}`);
  if (near) { const p = neighborPerks({ ...near, welcome: 0 }, () => '', bookLang() === 'vi'); lines.push(`🏠 ${bt('Live or work nearby? Join as a neighbor when you book')}${p.length ? `: ${p.join(' · ')}` : ''}`); }
  if (lines.length === 0) return null;
  return (
    <div style={{ background: '#fdf7ee', border: '1px solid #f0e2cc', borderRadius: 12, padding: '10px 14px', margin: '10px 0 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {lines.map((l, i) => (
        <div key={i} style={{ fontSize: 12.5, color: 'var(--c7c5c22)', fontWeight: 600, lineHeight: 1.5 }}>{l}</div>
      ))}
    </div>
  );
}

/**
 * rt228 — the deals line wears the SALON's colour, not a fixed green, and takes
 * one slim strip instead of a tall gradient card ("chiếm diện tích khá lớn,
 * chưa đẹp mắt và hài hoà"). A light wash of the accent behind, the accent for
 * the words, small chips on the same line that wrap only when there are many.
 */
function DealsBanner({ wd, dd, categories, today, accent = '#4f46e5' }: { wd?: WeekdayDiscounts; dd?: DateDiscounts; categories: { id: string; name: string }[]; today: string; accent?: string }) {
  // Only what can still be booked: a program past its last day, or a sale
  // whose dates are behind us, is not a deal any more.
  const wdOn = !!(wd?.enabled && wd.rules?.length && !windowEnded(wd, today));
  const ddLive = dd?.enabled ? (dd.rules ?? []).filter((r) => r?.startDate && (r.endDate || r.startDate) >= today) : [];
  const ddOn = ddLive.length > 0;
  if (!wdOn && !ddOn) return null;
  const catName = (id: string | null) => (id ? (categories.find((c) => c.id === id)?.name ?? bt('select services')) : bt('everything'));
  const wdSorted = wdOn ? [...wd!.rules].sort((a, b) => a.day - b.day || b.percent - a.percent) : [];
  const ddSorted = ddOn ? [...ddLive].sort((a, b) => a.startDate.localeCompare(b.startDate) || b.percent - a.percent) : [];
  const fmtOne = (s: string) => { try { return new Date(s + 'T00:00:00').toLocaleDateString(bookLocale(), { month: 'short', day: 'numeric' }); } catch { return s; } };
  const fmtRange = (r: DateRule) => (r.endDate && r.endDate !== r.startDate ? `${fmtOne(r.startDate)}–${fmtOne(r.endDate)}` : fmtOne(r.startDate));
  const tint = (pct: number) => `color-mix(in srgb, ${accent} ${pct}%, transparent)`;
  const chip: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, background: tint(12), borderRadius: 999, padding: '3px 10px', fontSize: 12, color: accent, fontWeight: 700, whiteSpace: 'nowrap' };
  return (
    <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 10, background: tint(6), border: `1px solid ${tint(28)}`, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <span style={{ fontWeight: 800, color: accent, fontSize: 13, marginRight: 2 }}>🏷️ {(wdOn && wd!.message) || bt('Save on select days!')}</span>
      {wdSorted.map((r, i) => <span key={`w${i}`} style={chip}>{btf('{day}: −{percent}% off {what}', { day: bt(WEEKDAY_NAMES[r.day]), percent: r.percent, what: catName(r.categoryId) })}{windowSpan(wd, today)}</span>)}
      {ddSorted.map((r, i) => <span key={`d${i}`} style={chip}>{r.label ? `${r.label} · ` : ''}{btf('{when}: −{percent}% off {what}', { when: fmtRange(r), percent: r.percent, what: catName(r.categoryId) })}</span>)}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shell + helpers + styles
// ---------------------------------------------------------------------------
const FONT = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// A characterful display face for headings only — this is the single biggest
// "this isn't the same template as the salon down the street" signal. Body text
// stays on Plus Jakarta Sans for legibility on cheap phones.
const DISPLAY = "'Nunito', system-ui, -apple-system, 'Segoe UI', sans-serif";

/**
 * The look. Everything here is GPU-cheap on purpose: only `opacity` and
 * `transform` animate, shadows are static, no filters on scrolling elements —
 * so the page still feels instant on the $150 Android phones half of these
 * customers are holding.
 */
const BOOK_CSS = `
/* opacity only — a transform on this element would make it the containing block
   for position:fixed children on iOS, and the floating action bar would drop to
   the bottom of the card instead of sticking to the bottom of the screen. */
@keyframes lumioIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes lumioPop { from { opacity: 0; transform: translateY(6px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes lumioShine { 0% { transform: translateX(-120%); } 60%, 100% { transform: translateX(220%); } }
@keyframes lumioPulse { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
@keyframes lumioSkeleton { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
.lumio-thumb-wait { background: linear-gradient(90deg, #eef2f7 25%, #f8fafc 50%, #eef2f7 75%) !important; background-size: 200% 100% !important; animation: lumioSkeleton 1.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .lumio-thumb-wait { animation: none; } }
@keyframes lumioTick { 0% { transform: scale(.2); opacity: 0; } 55% { transform: scale(1.35); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
@keyframes lumioRing { 0% { transform: scale(.9); } 45% { transform: scale(1.12); } 100% { transform: scale(1); } }
@keyframes lumioBump { 0% { transform: translateY(0); } 40% { transform: translateY(-3px) scale(1.02); } 100% { transform: translateY(0); } }

.lumio-book, .lumio-book button, .lumio-book input, .lumio-book select, .lumio-book textarea, .lumio-book a,
.lumio-shell, .lumio-shell button, .lumio-shell input {
  font-family: ${FONT};
  -webkit-font-smoothing: antialiased;
}
.lumio-book h1, .lumio-book h2 { font-family: ${DISPLAY}; letter-spacing: -0.2px; }
.lumio-book { animation: lumioIn .45s cubic-bezier(.2,.75,.25,1) both; }
.lumio-step { animation: lumioPop .32s cubic-bezier(.2,.75,.25,1) both; }

.lumio-book button, .lumio-book a { transition: transform .14s cubic-bezier(.2,.75,.25,1), box-shadow .2s ease, border-color .16s ease, background .16s ease, color .16s ease; }
.lumio-book button:active:not(:disabled) { transform: translateY(1px) scale(.99); }

/* service / tech / payment rows */
.lumio-row { position: relative; }
.lumio-row:hover:not(:disabled) { transform: translateY(-2px); border-color: var(--accent, #6366f1) !important; box-shadow: 0 10px 24px -12px rgba(15,42,82,.35); }
.lumio-row:focus-visible { outline: 2px solid var(--accent, #6366f1); outline-offset: 2px; }

/* rt290: a phone held upright is never two columns, even if a rotation
   event was missed — the times must not be squeezed into a 30 px column. */
@media (max-width: 768px) { .lumio-cols { grid-template-columns: minmax(0, 1fr) !important; gap: 0 !important; } }

/* time pills */
.lumio-slot:hover:not(:disabled) { transform: translateY(-2px); border-color: var(--accent, #6366f1) !important; box-shadow: 0 8px 18px -10px rgba(15,42,82,.4); }

/* the main call to action: a soft light sweeps across it, once, when it turns on */
.lumio-cta { position: relative; overflow: hidden; }
.lumio-cta:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 14px 30px -12px var(--accent-glow, rgba(99,102,241,.75)); }
.lumio-bar .lumio-cta::after { animation-duration: 4.5s; }
.lumio-cta:not(:disabled)::after {
  content: ''; position: absolute; top: 0; bottom: 0; width: 38%;
  background: linear-gradient(100deg, transparent, rgba(255,255,255,.42), transparent);
  animation: lumioShine 2.6s ease-in-out .4s infinite;
}
.lumio-tabs::-webkit-scrollbar { height: 0; }
/* The arrows exist for a mouse. A finger swipes; a button riding the edge of
   a swiped row would sit over whichever chip was last. */
.lumio-tab-arrow { display: none; }
@media (hover: hover) and (pointer: fine) { .lumio-tab-arrow { display: flex; } }
.lumio-scroll::-webkit-scrollbar { width: 6px; }
.lumio-scroll::-webkit-scrollbar-thumb { background: #dfe5ef; border-radius: 99px; }

.lumio-skel {
  border-radius: 14px;
  background: linear-gradient(90deg, #eef1f6 25%, #f7f9fc 37%, #eef1f6 63%);
  background-size: 200% 100%;
  animation: lumioSkeleton 1.2s ease-in-out infinite;
}
.lumio-dot { animation: lumioPulse 1.6s ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
  .lumio-book, .lumio-step, .lumio-cta::after, .lumio-skel, .lumio-dot { animation: none !important; }
  .lumio-book button:hover, .lumio-row:hover, .lumio-slot:hover, .lumio-cta:hover { transform: none !important; }
}

/* the tick that springs in when a service is added to the pass */
.lumio-tick { animation: lumioTick .34s cubic-bezier(.2,1.3,.4,1) both; }
.lumio-added { animation: lumioRing .34s cubic-bezier(.2,1,.3,1); }
.lumio-bump { animation: lumioBump .4s cubic-bezier(.2,.8,.3,1); }
/* boarding-pass perforation: two half-circle notches biting into the ticket edge,
   plus a dashed tear line, in the page background colour so it reads as a real stub */
.lumio-perf { position: relative; height: 20px; }
.lumio-perf::before, .lumio-perf::after { content: ''; position: absolute; top: -10px; width: 20px; height: 20px; border-radius: 50%; background: var(--stage, #eef2f8); box-shadow: inset 0 -1px 2px rgba(15,42,82,.06); }
.lumio-perf::before { left: -10px; } .lumio-perf::after { right: -10px; }
.lumio-tear { position: absolute; top: 9px; left: 12px; right: 12px; border-top: 2px dashed rgba(15,42,82,.14); }
@media (prefers-reduced-motion: reduce) { .lumio-tick, .lumio-added, .lumio-bump { animation: none !important; } }
`;

type HostView = { top: number; height: number };
type HostSub = (v: HostView) => void;

/**
 * The host page tells us, on every scroll frame, where the frame sits on the
 * visitor's screen. We deliberately DO NOT put that in React state: it arrives ~60
 * times a second, and re-rendering the whole booking form at 60fps is exactly what
 * made the pinned bar stutter. Subscribers get the raw value and write to the DOM
 * themselves — one style write per frame, no reconciliation, no jank.
 */
function useHostViewport(embedded: boolean) {
  const subs = useRef<Set<HostSub>>(new Set());
  const last = useRef<HostView | null>(null);

  useEffect(() => {
    if (!embedded) return;
    let frame = 0;
    let pending: HostView | null = null;
    const flush = () => {
      frame = 0;
      const v = pending;
      pending = null;
      if (!v) return;
      last.current = v;
      subs.current.forEach((fn) => fn(v));
    };
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; top?: number; height?: number } | null;
      if (!d || d.type !== 'lumio-host-viewport' || typeof d.top !== 'number') return;
      pending = { top: d.top, height: d.height || 0 };
      if (!frame) frame = window.requestAnimationFrame(flush);   // one write per frame
    };
    window.addEventListener('message', onMsg);
    return () => { window.removeEventListener('message', onMsg); if (frame) cancelAnimationFrame(frame); };
  }, [embedded]);

  const subscribe = useCallback((fn: HostSub) => {
    if (!embedded) return () => {};
    subs.current.add(fn);
    if (last.current) fn(last.current);
    const set = subs.current;
    return () => { set.delete(fn); };
  }, [embedded]);

  return { subscribe, enabled: embedded, last };
}

/**
 * `position: sticky` cannot work inside a content-sized iframe (nothing scrolls in
 * there). So we pin honestly: translate the element as the host page scrolls, never
 * past the block it belongs to. Written straight to the node — no state, no re-render.
 *
 *   mode 'top'    — tabs, summary card: follow the top of the screen.
 *   mode 'bottom' — the action bar: float just above the fold.
 */
function usePin(
  subscribe: (fn: HostSub) => () => void,
  enabled: boolean,
  mode: 'top' | 'bottom',
  gap: number,
) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const off = useRef(0);

  useEffect(() => {
    if (!enabled) {
      const el = elRef.current;
      if (el) { el.style.transform = ''; off.current = 0; }
      return;
    }
    const el0 = elRef.current;
    if (el0) {
      // Promote once, and let a very short transition absorb any frame the host
      // could not deliver — the difference between "stepping" and "gliding".
      el0.style.willChange = 'transform';
      el0.style.backfaceVisibility = 'hidden';
      el0.style.transition = 'transform .1s cubic-bezier(.22,.61,.36,1)';
    }
    return subscribe((v) => {
      const el = elRef.current;
      if (!el) return;
      const h = el.offsetHeight;
      const base = el.getBoundingClientRect().top - off.current;   // its real place in the form
      let want: number;
      if (mode === 'top') {
        const box = boxRef.current;
        const room = box ? box.getBoundingClientRect().bottom - h - base : 0;
        want = Math.min(Math.max(0, -v.top + gap - base), Math.max(0, room));
      } else {
        want = v.height ? Math.min(0, (-v.top + v.height - h - gap) - base) : 0;
      }
      if (Math.abs(want - off.current) < 0.25) return;
      off.current = want;
      el.style.transform = `translate3d(0, ${want}px, 0)`;
    });
  }, [subscribe, enabled, mode, gap]);

  return { elRef, boxRef };
}

/** A progress rail the reference doesn't have: the visitor always knows how many
 *  steps are left, which is the single cheapest way to lift completion rate. */
function Progress({ step, accent, allowStaff }: { step: Step; accent: string; allowStaff: boolean }) {
  const steps = allowStaff
    ? [bt("Services"), bt("Nail tech"), bt("Time"), bt("Confirm")]
    : [bt("Services"), bt("Time"), bt("Confirm")];
  const idx = allowStaff ? step - 1 : (step === 1 ? 0 : step - 2);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 4px 2px' }}>
      {steps.map((label, i) => {
        const done = i < idx, on = i === idx;
        return (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: i === steps.length - 1 ? '0 0 auto' : 1, minWidth: 0 }}>
            <span style={{
              display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0,
              fontSize: 12.5, fontWeight: 600, color: on ? accent : done ? '#16a34a' : '#a9b4c6',
            }}>
              <span style={{
                width: 20, height: 20, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700,
                background: done ? '#16a34a' : on ? accent : '#e6eaf2', color: done || on ? '#fff' : 'var(--c94a3b8)',
                boxShadow: on ? `0 0 0 4px ${tint(accent, 0.15)}` : 'none',
              }} className={on ? 'lumio-dot' : undefined}>{done ? '✓' : i + 1}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{label}</span>
            </span>
            {i < steps.length - 1 && (
              <span style={{ flex: 1, height: 2, borderRadius: 2, background: done ? '#16a34a' : '#e6eaf2', minWidth: 12 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Skeleton instead of the word "Loading…": the page feels ~40% faster because
 *  the shape of the answer arrives before the answer does. */
function BookingSkeleton() {
  return (
    <div style={{ width: '100%', maxWidth: 1120, margin: '0 auto' }}>
      <div className="lumio-skel" style={{ height: 66, borderRadius: '16px 16px 0 0' }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 18, marginTop: 2 }}>
        <div style={{ background: '#fff', borderRadius: '0 0 16px 16px', padding: 22, display: 'grid', gap: 12 }}>
          <div className="lumio-skel" style={{ height: 86 }} />
          <div className="lumio-skel" style={{ height: 40, width: '60%' }} />
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="lumio-skel" style={{ height: 66 }} />)}
        </div>
        <div className="lumio-skel" style={{ height: 420, borderRadius: 16, marginTop: 16 }} />
      </div>
    </div>
  );
}
function Shell({ children, accent, fullscreen, vars, snow }: { children: React.ReactNode; accent: string; fullscreen: boolean; vars?: Record<string, string>; snow?: boolean }) {
  const [embedded, setEmbedded] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let emb = false;
    try { emb = window.self !== window.top; } catch { emb = true; }
    setEmbedded(emb);
    // Full-screen: the frame is the screen now. Stop reporting a height (the host
    // ignores it anyway) and let the document scroll like any normal page.
    if (!emb || fullscreen) return;
    // The layout paints the page light from the first frame; inside a site's
    // iframe it must stay see-through, so the light paint steps aside.
    document.documentElement.classList.add('lumio-embed');
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.margin = '0';
    // NO viewport lock here, on purpose.
    //
    // We tried it: `height: 100dvh` + an inner scroller made the widget a sealed box —
    // the iframe never grew, the host page could not be reached from inside it, and
    // scrolling felt trapped. The form must stay as tall as its content so the SITE
    // scrolls it, exactly like any other block on the page. Everything that needs to
    // stay on screen (tabs, action bar, summary) is pinned with a transform instead,
    // using the viewport position the host reports to us.
    const post = () => {
      const el = rootRef.current;
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h < 120) return;
      try { window.parent.postMessage({ type: 'lumio-embed-height', height: h }, '*'); } catch { /* ignore */ }
    };
    post();
    // A single post is not enough: this is an SPA, every step changes the height.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(post) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    const iv = window.setInterval(post, 400);
    window.addEventListener('resize', post);
    return () => { if (ro) ro.disconnect(); window.clearInterval(iv); window.removeEventListener('resize', post); };
  }, [fullscreen]);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: BOOK_CSS }} />
      <div ref={rootRef} className="lumio-shell" style={{
        minHeight: embedded && !fullscreen ? 0 : '100dvh',
        // The same stage in both places: a page that glows a little around the edges,
        // in the salon's own colour. The embed used to be transparent and flat, which
        // is why it felt like a widget bolted onto the site instead of the booking page.
        // A soft gradient-mesh in the salon's own colour — three overlapping blobs
        // instead of one flat wash, so the page has depth the flat-white competitors
        // don't. Still just CSS gradients: zero paint cost while scrolling.
        // rt439: faint snowflakes on top of the stage in a snowy season (pattern only).
        background: `${snow ? `${SNOW_PATTERN}, ` : ''}radial-gradient(1200px 560px at 8% -10%, ${tint(accent, 0.20)}, transparent 58%),
             radial-gradient(1000px 520px at 108% 4%, ${tint(accent, 0.13)}, transparent 55%),
             radial-gradient(820px 620px at 78% 118%, ${tint(shade(accent, 0.32), 0.12)}, transparent 60%),
             linear-gradient(180deg, #f8fafe 0%, #eef2f8 100%)`,
        padding: fullscreen ? 0 : embedded ? 12 : 16,
        fontFamily: FONT,
        ['--accent' as string]: accent,
        ['--accent-glow' as string]: tint(accent, 0.55),
        ['--accent-dark' as string]: shade(accent, 0.28),
        ['--stage' as string]: '#eef2f8',
        ...(vars ?? {}),
      } as React.CSSProperties}>
        {children}
      </div>
    </>
  );
}
function useEmbedded(): boolean {
  const [emb, setEmb] = useState(false);
  useEffect(() => {
    try {
      // `?full=1` means the host site opened us inside a FULL-SCREEN overlay, so we
      // already own a real viewport. Behave exactly like the hosted page: no
      // launcher card, no faked sticky bars — the customer sees the form on the
      // very first tap instead of having to tap a teaser card first.
      const full = new URLSearchParams(window.location.search).get('full') === '1';
      setEmb(!full && window.self !== window.top);
    } catch {
      setEmb(true);
    }
  }, []);
  return emb;
}
function Center({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'grid', placeItems: 'center', minHeight: 240, color: 'var(--c475569)', padding: 24 }}>{children}</div>;
}

// No hour12 flag: the locale decides. American English still reads 05:30 PM,
// Vietnamese reads 17:30 rather than the borrowed "05:30 CH".
function fmtTime(d: Date) { return d.toLocaleTimeString(bookLocale(), { hour: '2-digit', minute: '2-digit' }); }
function fmtDur(min: number) {
  if (min <= 0) return bt('0min');
  const h = Math.floor(min / 60), m = min % 60;
  return `${h ? `${btf('{h}h', { h })} ` : ''}${m ? btf('{m}min', { m }) : ''}`.trim();
}
function isValidPhone(v: string): boolean {
  const s = v.trim();
  if (!s) return false;
  const digits = s.replace(/\D/g, '');
  return /^\+?[0-9\s().-]+$/.test(s) && digits.length >= 8 && digits.length <= 15;
}
function isValidEmail(v: string): boolean {
  const s = v.trim();
  if (!s) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}
function sameDay(a: Date, b: Date) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
/**
 * rt275: the first day after `after` on which this technician has a real
 * opening for the whole visit — same test the time grid uses (salon hours,
 * lead time, the tech's shifts, leave and bookings from /availability).
 * Checks a week at a time, up to the salon's booking window.
 */
async function nextFreeDayFor(base: string, serviceIds: string[], staffId: string, after: Date, durationMin: number, rules: BookingRules, tz?: string | null): Promise<Date | null> {
  if (!serviceIds.length) return null;
  const today = todayInZone(tz);
  // Six weeks at most: each day costs one request per service, and the
  // public API allows an address 150 a minute (RateLimitGuard default).
  const last = today.getTime() + Math.min(rules.maxAdvanceDays, 42) * 86400000;
  const days: Date[] = [];
  for (let t = after.getTime() + 86400000; t <= last; t += 86400000) {
    const d = new Date(t);
    if (!isClosedDay(d, rules) && generateSlots(d, Math.max(durationMin, 15), rules, tz).length) days.push(d);
  }
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    const hits = await Promise.all(week.map(async (d) => {
      const rs = await Promise.all(serviceIds.map((sid) =>
        fetch(`${base}/availability?serviceId=${encodeURIComponent(sid)}&date=${ymd(d)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      )) as (ServiceAvail | null)[];
      // Could not read the day (network, rate limit): we do not KNOW she is
      // away — say nothing rather than "no free time".
      if (rs.some((r) => !r || !Array.isArray(r.eligibleStaffIds))) throw new Error('availability unreadable');
      if (rs.some((r) => !r!.eligibleStaffIds.includes(staffId))) return false;
      const busy = rs.flatMap((r) => [...(r!.staffBusy[staffId] ?? []), ...(r!.salonBusy ?? [])]);
      return generateSlots(d, Math.max(durationMin, 15), rules, tz).some((sl) => !overlapsTz(sl, busy, tz));
    }));
    const k = hits.findIndex(Boolean);
    if (k >= 0) return week[k];
  }
  return null;
}
/**
 * rt280: is this a SHARED device — the salon's own computer or iPad?
 *
 * The contact boxes had autocomplete switched off on 30 Oct because on the
 * desk computer the browser offered every phone and email ever typed there —
 * the previous customers' details, a list anyone could scroll. Off for
 * everyone also took autofill away from the customer on their OWN phone, who
 * then had to type name, number and email by hand at the last step.
 *
 * Shared = somebody from a salon (or Lumio) is signed in on this browser, or
 * the page was opened with ?kiosk=1 / ?shared=1 (a check-in iPad, a desk
 * link). Everywhere else the boxes ask the browser for the customer's OWN
 * saved card (given-name, tel, email), which is what a phone autofills.
 */
function isSharedDevice(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('kiosk') === '1' || q.get('shared') === '1') return true;
    if (window.localStorage.getItem('lumio_auth')) return true;
  } catch { return true; }
  return false;
}

/** Must equal the API's DEFAULT_SERVICE_MINUTES (bookings.service.ts). */
const UNSET_SERVICE_MINUTES = 30;
function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function isClosedDay(date: Date, rules: BookingRules): boolean {
  if (rules.daysOff.includes(ymd(date))) return true;
  const h = rules.businessHours[date.getDay()];
  return !h || h.closed;
}
function generateSlots(date: Date, durationMin: number, rules: BookingRules, tz?: string | null): Slot[] {
  const out: Slot[] = [];
  if (isClosedDay(date, rules)) return out;
  const h = rules.businessHours[date.getDay()];
  // Split shifts: iterate each open window (falls back to a single open/close).
  const windows = h.intervals && h.intervals.length ? h.intervals : [{ open: h.openMinutes, close: h.closeMinutes }];
  const earliest = Date.now() + rules.minLeadHours * 3_600_000;
  const step = Math.max(5, rules.slotStepMinutes);
  for (const w of windows) {
    for (let mins = w.open; mins + durationMin <= w.close; mins += step) {
      const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(mins / 60), mins % 60);
      // "Too soon to book" must be judged at the SALON's clock, not the viewer's.
      const instant = tz ? Date.parse(wallTimeToISO(start, tz)) : start.getTime();
      if (instant < earliest) continue;
      out.push({ start, end: new Date(start.getTime() + durationMin * 60_000) });
    }
  }
  return out;
}
function overlaps(slot: Slot, intervals: { start: string; end: string }[]): boolean {
  const s = slot.start.getTime(), e = slot.end.getTime();
  return intervals.some((iv) => Date.parse(iv.start) < e && s < Date.parse(iv.end));
}
/**
 * Same check against SERVER intervals (true UTC instants). The slot grid is
 * built with the viewer's clock but its digits mean SALON wall time, so the
 * slot must be re-anchored to the salon's timezone before comparing — exactly
 * how submit already stores it. Without this, a viewer in another timezone
 * sees the technician's shift shifted by the timezone gap.
 */
function overlapsTz(slot: Slot, intervals: { start: string; end: string }[], tz?: string | null): boolean {
  if (!tz) return overlaps(slot, intervals);
  const s = Date.parse(wallTimeToISO(slot.start, tz));
  const e = s + (slot.end.getTime() - slot.start.getTime());
  return intervals.some((iv) => Date.parse(iv.start) < e && s < Date.parse(iv.end));
}

const rowCard: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '14px 15px', borderRadius: 16,
  border: '1px solid #e9edf4', background: '#fff', cursor: 'pointer', boxShadow: '0 2px 6px -3px rgba(15,42,82,0.10)',
};
const rowTitle: React.CSSProperties = { display: 'block', fontSize: 14.5, fontWeight: 700, color: INK, letterSpacing: 0.2, lineHeight: 1.35 };
const rowMeta: React.CSSProperties = { display: 'block', fontSize: 12.5, color: '#7d8ba4', marginTop: 5 };
// Service description: quiet, two lines max, then an ellipsis. It must read as
// supporting text — lighter than the name, calmer than the price.
const rowDesc: React.CSSProperties = {
  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
  overflow: 'hidden', fontSize: 12.5, color: '#8b99b3', lineHeight: 1.45, marginTop: 3,
};
// Opened. `pre-line` honours the line breaks the shop typed: a package written
// as one step per line was being flattened into a paragraph, which is how a
// nine-step treatment came to read as a run-on sentence.
const rowDescOpen: React.CSSProperties = {
  display: 'block', fontSize: 12.5, color: '#8b99b3', lineHeight: 1.45,
  marginTop: 3, whiteSpace: 'pre-line',
};
// Quiet on purpose. It sits between the description and the price, and it is
// not competing with either — it is a door, not a call to action.
const moreBtn: React.CSSProperties = {
  display: 'inline-block', marginLeft: 'auto', padding: '2px 0', border: 'none', background: 'none',
  font: 'inherit', fontSize: 12.5, lineHeight: 1.3, fontWeight: 600, color: 'var(--accent, #6366f1)',
  cursor: 'pointer', textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0,
};
// rt291: price on the left, "Show more" on the right, one line.
const rowMetaLine: React.CSSProperties = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, rowGap: 2, marginTop: 6 };
const rowMetaInline: React.CSSProperties = { fontSize: 12.5, color: '#7d8ba4', lineHeight: 1.4, minWidth: 0 };
const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: '1px solid #dbe2ee', background: '#fff', color: INK, fontSize: 14 };
const ctaBtn: React.CSSProperties = {
  width: '100%', padding: '15px 18px', borderRadius: 999, border: 'none', color: 'var(--btn-ink, #fff)', fontWeight: 700, fontSize: 15, cursor: 'pointer',
  // The salon's button colour (lib/booking-buttons), else the accent as before.
  background: 'linear-gradient(120deg, var(--btn, var(--accent, #6366f1)), var(--btn-dark, var(--accent-dark, #4f46e5)))',
  boxShadow: '0 16px 32px -16px var(--btn-glow, var(--accent-glow, rgba(99,102,241,.8)))',
};
const primaryBtn: React.CSSProperties = { padding: '12px 22px', borderRadius: 999, border: 'none', background: 'var(--btn, var(--accent, #6366f1))', color: 'var(--btn-ink, #fff)', fontWeight: 700, fontSize: 14, cursor: 'pointer' };
const arrowBtn: React.CSSProperties = { width: 34, height: 34, borderRadius: '50%', border: '1px solid #e6eaf2', background: '#fff', color: INK, fontSize: 18, cursor: 'pointer', flexShrink: 0 };

/** rt355: the words a customer reads next to the technician — the same as the text and the email. */
function techWords(v: StaffPickView): string {
  if (v === 'chosen') return bt('Your choice');
  if (v === 'changed') return bt('Changed by the salon');
  if (v === 'shop') return bt('Assigned by the salon');
  return bt('The salon is assigning a technician');
}
function techPhrase(t: { name: string; view: StaffPickView }): string {
  return t.view === 'pending' || !t.name ? bt('The salon is assigning a technician') : `${t.name} (${techWords(t.view).toLowerCase()})`;
}
