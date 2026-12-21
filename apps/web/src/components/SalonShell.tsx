'use client';

import { FOOD_INDUSTRIES } from '../lib/use-food';
import { ClientDrawerHost } from './ClientDrawer';
import { PushBanner } from './PushBanner';
import { UsageGateBanner } from './UsageGateCard';
import { ReactNode, createContext, useContext, useCallback, useEffect, useState } from 'react';
import { InboxAlerts } from './InboxAlerts';
import { ThemeToggle } from './ThemeToggle';
import { NavIcon } from './NavIcon';
import { canSee, gateText, DEFAULT_HIDDEN } from '../lib/support-gate';
import { supportMaySee, SUPPORT_LEVEL_LABEL } from '../lib/support-scope';
import MarketBadge from './MarketBadge';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth';
import { leaveSupportSession } from '../lib/support-session';
import { apiFetch } from '../lib/api';
import { SeasonChip } from './SeasonStrip';
import { seasonCountry, seasonFor } from '../lib/season';
import { seasonAdminCss } from '../lib/season-admin';
import { useIsMobile } from '../lib/responsive';
import { useLang, tr, NAV_KEY, defaultLangForMarket, setUiCurrencySymbol } from '../lib/i18n';
import { setUiCurrency } from '../lib/ui-currency';
import { setUiMarket, initUiMarket, uiMarket } from '../lib/ui-market';
import { isNorthAmerica } from '../lib/markets';
import { currencySymbolFor } from '../lib/money';
import { InstallAppButton } from './InstallAppButton';
import { ShareBookingLink } from './ShareBookingLink';
import { MobileTabBar } from './MobileTabBar';
import { NotificationBell } from './NotificationBell';
import { BookingSoundToggle, ConfirmPill } from './BookingInbox';
import { useInbox } from '../lib/booking-inbox';
import { LumioLogo } from './LumioLogo';
import { DASHBOARD, OFFICE, GROUPS, ITEM_BY_HREF, SCREEN_BY_HREF, basePath, menuOwner, type NavItem } from './shell/nav-map';
import { HubTabs } from './shell/HubTabs';
import { OfficeStrip, stripPageFor } from './office/OfficeStrip';
import { ShellV2 } from './shell/ShellV2';
import { hiddenHrefsFor, setUiIndustry, setUiIndustryNames, uiIndustry, type IndustryKey } from '../lib/ui-industry';
import { ind } from '../lib/ui-industry';

// The menu itself (DASHBOARD + GROUPS) lives in shell/nav-map.ts, shared with
// the new two-tier layout so both always list the same screens.

/** Which layout this device uses: the new one is opt-in while salons try it. */
const UI2_KEY = 'lumio_ui2';
function readUi2(): boolean {
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(UI2_KEY) === '1'; } catch { return false; }
}

/** Routes a paying salon's own accounts never open, whatever their capabilities. */
const TEAM_ONLY = new Set(Object.values(SCREEN_BY_HREF).filter((i) => i.team).map((i) => i.href));

const GROUP_ICON: Record<string, string> = { ops: 'desk', clients: 'heart', growth: 'sparkle', finance: 'wallet', account: 'gear' };
const GROUP_KEY: Record<string, string> = {
  ops: 'navg.ops', clients: 'navg.clients', growth: 'navg.growth', finance: 'navg.finance', account: 'navg.account',
};

// Each nav route → the feature capability needed to use it (RBAC). Routes not
// listed need no capability. Must match the backend capability names.
const HREF_CAP: Record<string, string> = {
  '/salon': 'dashboard', '/salon/pos': 'pos', '/salon/orders': 'orders',
  '/salon/calendar': 'calendar', '/salon/bookings': 'bookings', '/salon/walkins': 'walkins', '/salon/front-desk': 'walkins',
  '/salon/tables': 'bookings', '/salon/waitlist': 'waitlist', '/salon/customers': 'customers', '/salon/forms': 'customers', '/salon/services': 'services',
  '/salon/products': 'products', '/salon/gift-cards': 'pos', '/salon/promotions': 'pos', '/salon/staff': 'staff', '/salon/stations': 'staff', '/salon/payroll': 'payroll',
  '/salon/reviews': 'reviews', '/salon/feedback': 'reviews', '/salon/marketing': 'marketing', '/salon/upsell': 'marketing', '/salon/client-app': 'marketing', '/salon/content': 'marketing', '/salon/channels': 'marketing', '/salon/ai': 'marketing', '/salon/inventory': 'inventory',
  '/salon/pos/report': 'reports', '/salon/pos/shifts': 'reports', '/salon/reports': 'reports', '/salon/finance': 'reports', '/salon/payments': 'payments', '/salon/notifications': 'notifications',
  '/salon/trash': 'settings',
  '/salon/integrations': 'integrations', '/salon/billing': 'billing', '/salon/usage-costs': 'billing', '/salon/settings': 'settings',
  '/salon/chain': 'reports', // multi-branch consolidated report
  // rt265: the Inbox follows the owner's per-person "Xem tin nhắn" tick (it was open to every staff login).
  '/salon/inbox': 'inbox',
};
const ALL_CAPS = Object.values(HREF_CAP);
/** rt200: everything a messages-only team member may open. */
const CHAT_ONLY_HREFS = new Set(['/salon/inbox', '/salon/account']);

// Remember the salon's POS entitlement between page loads so the nav renders
// the correct items immediately (no flash of locked items).
const POS_CACHE_KEY = 'lumio_pos_enabled';
function readCachedPos(): boolean | null {
  if (typeof window === 'undefined') return null;
  const v = window.localStorage.getItem(POS_CACHE_KEY);
  return v === null ? null : v === '1';
}
function writeCachedPos(on: boolean) {
  if (typeof window !== 'undefined') window.localStorage.setItem(POS_CACHE_KEY, on ? '1' : '0');
}

/**
 * Which agency screens this salon has been handed, remembered between loads.
 *
 * Same reason as the POS cache above: the nav renders before `/feature-policy`
 * answers, and a salon that WAS given the marketing plan should not watch it
 * appear a second late. The fallback is the pessimistic list, never an empty
 * one — a cache miss or a failed request must hide, not reveal.
 */
const HIDDEN_CACHE_KEY = 'lumio_hidden_hrefs';
function readCachedHidden(): string[] {
  if (typeof window === 'undefined') return DEFAULT_HIDDEN;
  try {
    const raw = window.localStorage.getItem(HIDDEN_CACHE_KEY);
    if (!raw) return DEFAULT_HIDDEN;
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : DEFAULT_HIDDEN;
  } catch { return DEFAULT_HIDDEN; }
}
function writeCachedHidden(hrefs: string[]) {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(HIDDEN_CACHE_KEY, JSON.stringify(hrefs)); } catch { /* ignore */ }
}

const RESTAURANT_CACHE_KEY = 'lumio_is_restaurant';
function readCachedRestaurant(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(RESTAURANT_CACHE_KEY) === '1';
}
function writeCachedRestaurant(on: boolean) {
  if (typeof window !== 'undefined') window.localStorage.setItem(RESTAURANT_CACHE_KEY, on ? '1' : '0');
}

/**
 * Salon Admin layout. Desktop: fixed left sidebar. Mobile: a sticky top bar
 * with a hamburger that opens a slide-in drawer. Auth-guarded.
 */
const ShellMountedContext = createContext(false);

/**
 * "May this person open that screen?" — the same rule the menu uses (role,
 * plan, market, restaurant, support gate), for pages that link elsewhere
 * (the dashboard's quick actions). Outside the shell everything is allowed;
 * the page itself still guards.
 */
const NavAccessContext = createContext<(href: string) => boolean>(() => true);
export const useNavAccess = () => useContext(NavAccessContext);


/**
 * The sidebar menu, redesigned 19/11/2026 from the approved mockup "Menu Lumio
 * · nổi khối" — ONLY the menu, nothing else in the app. The sign-in page's soft
 * surface: groups are raised pills in the logo blue, an open group is pressed
 * in, the current page is the one solid blue pill, pages inside a group are
 * plain rows set in. Light and dark both, through its own scoped tokens.
 */
const SN_CSS = `
.sn-side{--sn-bg:#151d2c;--sn-d:#0b1019;--sn-l:#1f2a3f;--sn-in:#0d131e;--sn-ink:#7cc4ff;--sn-text:#cbd5e1;--sn-icon:#8a97aa;--sn-muted:#94a3b8;--sn-line:#253047;background:var(--sn-bg)!important;border-right:1px solid var(--sn-line)!important}
html[data-theme='light'] .sn-side{--sn-bg:#e8eef6;--sn-d:#c3cedd;--sn-l:#ffffff;--sn-in:#c7d1df;--sn-ink:#0659b8;--sn-text:#33465f;--sn-icon:#8a97aa;--sn-muted:#5a6b84;--sn-line:#d6dfeb}
.sn-brand{display:flex;align-items:center;gap:12px;padding:4px 4px 12px}
.sn-mk{width:56px;height:56px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:var(--sn-bg);box-shadow:6px 6px 12px var(--sn-d),-6px -6px 12px var(--sn-l)}
.sn-mk img{width:36px;height:36px;display:block}
.sn-wm{display:flex;flex-direction:column;line-height:1.1;min-width:0}
.sn-wm b{font-size:18px;font-weight:800;letter-spacing:-.3px;white-space:nowrap;color:var(--sn-text)}
.sn-wm b span{color:#0a80f5}
.sn-wm small{font-size:12px;font-weight:600;color:var(--sn-muted);margin-top:3px}
.sn-nav{display:flex;flex-direction:column;gap:10px;padding:6px 6px 12px}
.sn-band{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:0 13px;border:0;border-radius:15px;cursor:pointer;text-align:left;font:inherit;font-size:14px;font-weight:800;color:var(--sn-ink)!important;background:var(--sn-bg)!important;box-shadow:5px 5px 10px var(--sn-d),-5px -5px 10px var(--sn-l);white-space:nowrap;text-decoration:none;transition:box-shadow .2s,background .25s,color .2s}
.sn-band:hover{box-shadow:7px 7px 14px var(--sn-d),-7px -7px 14px var(--sn-l)}
.sn-band .sn-chev{margin-left:auto;transition:transform .25s;flex-shrink:0}
.sn-band .sn-count + .sn-chev{margin-left:8px}
.sn-band[aria-expanded="true"]{box-shadow:inset 4px 4px 9px var(--sn-in),inset -4px -4px 9px var(--sn-l)}
.sn-band[aria-expanded="true"] .sn-chev{transform:rotate(90deg)}
.sn-band.on,.sn-row.on{background:linear-gradient(135deg,#1a8cff,#0a6fd8 55%,#0659b8)!important;color:#fff!important;box-shadow:0 8px 18px rgba(10,111,216,.35)}
.sn-kids{display:flex;flex-direction:column;gap:3px;padding:8px 0 2px 8px}
.sn-row{display:flex;align-items:center;gap:11px;min-height:42px;padding:0 12px;border-radius:13px;font-size:14px;font-weight:500;color:var(--sn-text)!important;background:transparent!important;text-decoration:none;line-height:1.2;transition:box-shadow .2s}
.sn-row:hover{box-shadow:4px 4px 9px var(--sn-d),-4px -4px 9px var(--sn-l)}
.sn-row .sn-ic{color:var(--sn-icon);display:grid;place-items:center;width:20px;flex-shrink:0}
.sn-row.on{font-weight:700}
.sn-row.on .sn-ic{color:#fff}
.sn-count{margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#e11d48;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;letter-spacing:0;flex-shrink:0}
.on .sn-count{background:#fff;color:#0659b8}
.sn-lang{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 6px 10px}
.sn-lang button{padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:0;background:transparent;color:var(--sn-muted)}
.sn-lang button[aria-pressed="true"]{background:#0659b8;color:#fff}
.sn-foot{border-top:1px solid var(--sn-line)!important}
@media (prefers-reduced-motion:reduce){.sn-side *{transition:none!important}}
`;

export function SalonShell({ children }: { children: ReactNode }) {
  const alreadyInShell = useContext(ShellMountedContext);
  if (alreadyInShell) return <>{children}</>;
  return (
    <ShellMountedContext.Provider value={true}>
      <SalonShellChrome>{children}</SalonShellChrome>
    </ShellMountedContext.Provider>
  );
}

function SalonShellChrome({ children }: { children: ReactNode }) {
  const { token, user, ready, logout } = useAuth();
  /**
   * Scheduled posts that need a human, counted for the sidebar badge.
   *
   * Polled on a slow clock and on window focus rather than continuously: this
   * is a number that changes a few times a week, and the shell is on every
   * single page in the app.
   */
  const [postAlerts, setPostAlerts] = useState(0);
  /** Open "not quite" cases, for the Feedback badge. */
  const [fbOpen, setFbOpen] = useState(0);
  /**
   * Conversations nobody has opened since the last message — the Inbox badge.
   * Fed by InboxAlerts, which also rings the chime. Both used to exist only in
   * a Lumio support session: the salon's own owner and front desk had no
   * badge and no sound at all, and found new messages by reloading.
   */
  const [inboxUnread, setInboxUnread] = useState(0);
  const router = useRouter();
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const { lang, setLang } = useLang();
  const { inbox: bookingInbox } = useInbox();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Start from the last-known plan (cached) so the sidebar doesn't flash all
  // items then hide them on every reload/navigation. null = unknown (first ever
  // load) → gated items stay hidden until the plan resolves (no "show all" flash).
  const [posEnabled, setPosEnabled] = useState<boolean | null>(() => readCachedPos());
  // Routes hidden because Super Admin set the feature to platform-managed.
  const [hiddenHrefs, setHiddenHrefs] = useState<string[]>(() => readCachedHidden());
  const [isRestaurant, setIsRestaurant] = useState<boolean>(() => readCachedRestaurant());
  // rt434: the salon's seasonal look, shown on its own admin screens as one band.
  const [seasonTheme, setSeasonTheme] = useState<string | null>(null);
  const [seasonCtx, setSeasonCtx] = useState<{ country?: string | null; pickedAt?: string | null }>({});
  // React state as well as the module-level store, because a module variable
  // changing does not re-render anything: the menu would keep the wrong
  // country's items until some unrelated state happened to update it. Seeded
  // from the same cache so the first paint is already right.
  const [market, setMarket] = useState<string>(() => { initUiMarket(); return uiMarket(); });
  // The salon's line of business (Nail, Nha khoa, Nhà hàng…): the menu drops
  // screens that make no sense for it, and every label is re-worded. State so
  // the menu re-draws; seeded from the cache so the first paint is right.
  const [industry, setIndustry] = useState<IndustryKey>(() => uiIndustry());
  // New layout (opt-in, per device). Kept above the early return like every hook here.
  const [ui2, setUi2] = useState<boolean>(() => readUi2());
  const switchUi = useCallback((on: boolean) => {
    setUi2(on);
    try { window.localStorage.setItem(UI2_KEY, on ? '1' : '0'); } catch { /* ignore */ }
  }, []);
  // Sidebar collapsed? Remembered, so a cashier who works on the POS all day
  // keeps the wide screen instead of re-collapsing it on every page.
  const [navHidden, setNavHidden] = useState(false);
  // An iPad in landscape is ~1024px. With the 230px menu open, the register
  // has ~790px for a catalog AND a ticket AND a row of buttons, and it does
  // not fit: the toolbar stacked one button per line and the pay buttons fell
  // off the bottom of the screen — a cashier with a customer at the counter
  // could not take the money. So on a tablet the register opens with the menu
  // folded, unless the person has said otherwise. Their own choice, once made,
  // is kept on every screen size as before.
  const tablet = useIsMobile(1180);
  // An iPad held upright (≈ 810–1024 px): a 230 px menu left the page about
  // 590 px — narrower than a phone in landscape — so every screen squeezed and
  // the top bar wrapped onto two lines. Upright tablets start with the menu
  // folded (one tap on ☰ opens it); a choice the person made is still kept.
  const portraitTablet = useIsMobile(1024);
  // The inbox folds the menu by itself: four columns of conversations need
  // the width more than a menu the person already navigated with. Opening
  // the menu again there is remembered for the visit (sessionStorage), not as
  // the global preference — leaving the inbox restores whatever that was.
  const inboxPage = pathname.startsWith('/salon/inbox');
  useEffect(() => {
    if (inboxPage) {
      let open: string | null = null;
      try { open = window.sessionStorage.getItem('lumio_nav_inbox_open'); } catch { /* ignore */ }
      setNavHidden(open !== '1');
      return;
    }
    let stored: string | null = null;
    try { stored = window.localStorage.getItem('lumio_nav_hidden'); } catch { /* ignore */ }
    if (stored === '1' || stored === '0') { setNavHidden(stored === '1'); return; }
    setNavHidden(portraitTablet || (tablet && pathname.startsWith('/salon/pos')));
  }, [tablet, portraitTablet, pathname, inboxPage]);
  // rt350: a wide work screen (the AI Video editor) folds the menu while it is
  // open and gives the person's own setting back when it closes — not saved.
  useEffect(() => {
    const onFold = (e: Event) => {
      const fold = Boolean((e as CustomEvent<{ fold?: boolean }>).detail?.fold);
      if (fold) { setNavHidden(true); return; }
      let stored: string | null = null;
      try { stored = window.localStorage.getItem('lumio_nav_hidden'); } catch { /* ignore */ }
      setNavHidden(stored === '1' ? true : stored === '0' ? false : portraitTablet);
    };
    window.addEventListener('lumio-nav-fold', onFold);
    return () => window.removeEventListener('lumio-nav-fold', onFold);
  }, [portraitTablet]);
  const toggleNav = useCallback(() => {
    setNavHidden((v) => {
      const next = !v;
      try {
        if (inboxPage) window.sessionStorage.setItem('lumio_nav_inbox_open', next ? '0' : '1');
        else window.localStorage.setItem('lumio_nav_hidden', next ? '1' : '0');
      } catch { /* ignore */ }
      return next;
    });
  }, [inboxPage]);

  // Which sidebar groups are expanded (persisted). The group holding the active
  // route auto-expands so the current page is always reachable.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(window.localStorage.getItem('lumio_nav_groups') || '{}'); } catch { return {}; }
  });
  const toggleGroup = (id: string) => setOpenGroups((prev) => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem('lumio_nav_groups', JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  // Feature permissions. Older sessions carry no `capabilities` → owners fall
  // back to "all" so upgrading never locks the owner out.
  const caps: string[] = user?.capabilities ?? (user && (user.role === 'SALON_ADMIN' || user.role === 'SUPER_ADMIN') ? ALL_CAPS : []);
  const hasSalonAccess = caps.length > 0;
  const isSupport = !!user?.supportSession;
  // Two gates, one verdict. Capabilities say what this ROLE may do; the support
  // gate says what this SALON has been handed (Super Admin → Feature access).
  // The menu shows only what passes both.
  const can = (href: string) => {
    if (!canSee(href, isSupport, hiddenHrefs)) return false;
    // rt200: "Tư vấn tin nhắn" — the Inbox and nothing else (uncapped screens included).
    if (!isSupport && user?.role === 'STAFF' && (user?.staffRole === 'CHAT' || (caps.length > 0 && caps.every((c) => c === 'inbox'))) && !CHAT_ONLY_HREFS.has(href)) return false;
    if (TEAM_ONLY.has(href) && !(isSupport || user?.role === 'SUPER_ADMIN')) return false;
    const c = HREF_CAP[href];
    // Client forms open with either: the desk (customers) sees signed / missing,
    // anyone the owner gave 'forms' reads them (12/11/2026).
    if (href === '/salon/forms') { if (!caps.includes('customers') && !caps.includes('forms')) return false; }
    else if (c && !caps.includes(c)) return false;
    // A third gate, and only for Lumio's own setup staff: HREF_CAP leaves
    // several screens uncapped on purpose — a receptionist has to be able to
    // open the inbox — and those are exactly the screens a content account
    // must not be handed. The tighter map lives in support-scope so narrowing
    // Lumio's employees cannot narrow a paying salon's staff by accident.
    return !isSupport || supportMaySee(href, caps);
  };
  // Staff with salon access are assumed POS-entitled (the owner's plan applies);
  // only the owner's own view is gated by the cached plan flag.
  const posOk = posEnabled === true || (hasSalonAccess && user?.role === 'STAFF');
  // `can` already consults hiddenHrefs, so the per-tenant switch is applied
  // once, in one place, for the menu and the page guard alike.
  const isTeam = isSupport || user?.role === 'SUPER_ADMIN';
  // One screen (a tab's `?tab=` view is gated as the page it opens).
  const screenVisible = (item: NavItem) => (item.feature !== 'pos' || posOk)
    && (!item.team || isTeam)
    // rt392: the planner with the team's tools stays in the team's menu; the owner's posts screen is /salon/approve-posts
    && (item.href !== '/salon/content' || isTeam)
    && (item.biz !== 'restaurant' || isRestaurant)
    && !hiddenHrefsFor(industry).includes(basePath(item.href))
    // Client forms (health & release, intake, consent): every business that
    // serves a person in a chair — a nail salon's waiver too. Not food or real estate.
    && (item.href !== '/salon/forms' || !['RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE'].includes(industry))
    // An unknown market counts as North America: every salon here before
    // Vietnam is in it, and a request still in flight must never blank out a
    // screen someone uses every day.
    && (item.market !== 'na' || isNorthAmerica(market))
    && can(basePath(item.href));
  // A menu entry gathering several screens shows while any of them may be opened…
  const itemVisible = (item: NavItem) => (item.tabs ? item.tabs.some(screenVisible) : screenVisible(item));
  // …and opens the first of them this person may see.
  const go = (item: NavItem) => (item.tabs ? (item.tabs.find(screenVisible)?.href ?? item.href) : item.href);
  const menuLabel = (item: NavItem) => (item.hubKey ? tr(item.hubKey, lang) : NAV_KEY[item.href] ? tr(NAV_KEY[item.href], lang) : item.label);
  const tabLabel = (t: NavItem) => (
    // A restaurant's Reports tab opens the night report, not the technicians' one (components/restaurant).
    t.href === '/salon/pos/report' && FOOD_INDUSTRIES.has(uiIndustry()) ? (lang === 'vi' ? 'Báo cáo đêm' : 'Night report')
      : t.tabKey ? tr(t.tabKey, lang) : NAV_KEY[t.href] ? tr(NAV_KEY[t.href], lang) : t.label);
  const hrefVisible = (href: string) => { const it = SCREEN_BY_HREF[href]; return it ? screenVisible(it) : can(href); };
  // The menu entry this page lives under (a tab answers with its entry).
  const owner = menuOwner(pathname);
  const badgeOf = (href: string) => href === '/salon/content' ? postAlerts
    : href === '/salon/feedback' ? fbOpen
      : href === '/salon/inbox' ? inboxUnread : 0;
  const itemBadge = (item: NavItem) => (item.tabs ? item.tabs.reduce((n, t) => n + badgeOf(t.href), 0) : badgeOf(item.href));
  // Everyone who may open the inbox gets its alerts — owner, front desk,
  // Lumio support — not only a support session as before.
  const inboxOk = hrefVisible('/salon/inbox');
  const inboxAlerts = (compact: boolean) => inboxOk
    ? <InboxAlerts href="/salon/inbox" label={lang === 'vi' ? 'Hộp thư' : 'Inbox'} compact={compact} onCount={setInboxUnread} sharedSound />
    : null;
  const visibleGroups = GROUPS
    .map((g) => ({ ...g, items: g.items.filter(itemVisible) }))
    .filter((g) => g.items.length > 0);
  const firstAllowedHref = (user?.staffRole === 'CHAT' && can('/salon/inbox') && '/salon/inbox') || (can(DASHBOARD.href) && DASHBOARD.href) || (visibleGroups[0]?.items[0] && go(visibleGroups[0].items[0])) || '/salon';

  useEffect(() => {
    if (!ready) return;
    if (!token) { router.replace('/login'); return; }
    if (!user) return;
    // rt208: a notification for a customer ("/salon/inbox?thread=…") opened by a
    // technician who answers chats lands in their own app's Inbox, same thread.
    if (!hasSalonAccess && pathname.startsWith('/salon/inbox')) { router.replace(`/staff/inbox${typeof window !== 'undefined' ? window.location.search : ''}`); return; }
    if (!hasSalonAccess) { router.replace('/'); return; } // technicians → routed to their own portal
    if (!can(pathname)) router.replace(firstAllowedHref); // on a page this role can't open
  }, [ready, token, user, pathname, hasSalonAccess, firstAllowedHref]);

  // Live entitlements: plan (POS gating), feature-access policy, and business
  // type. Refetched on mount, on window focus/visibility, and on an interval so a
  // change made in Super Admin (plan, feature access, salon <-> restaurant) shows
  // on the salon side within seconds — no re-login or hard reload needed.
  const refreshEntitlements = useCallback(() => {
    if (!token || !hasSalonAccess) return;
    apiFetch<{ posEnabled: boolean }>('/me/plan', { token })
      .then((p) => { const on = p?.posEnabled ?? true; setPosEnabled(on); writeCachedPos(on); })
      .catch(() => {});
    apiFetch<{ policy: Record<string, string>; defs: { key: string; hrefs: string[] }[] }>('/feature-policy', { token })
      .then((r) => {
        const defs = r?.defs || [];
        // An empty or malformed answer is not permission to show everything:
        // without defs there is nothing to reason from, so the last known list
        // stands. Only a real answer replaces it.
        if (!defs.length) return;
        const hidden = defs.filter((d) => r.policy?.[d.key] === 'platform').flatMap((d) => d.hrefs);
        setHiddenHrefs(hidden); writeCachedHidden(hidden);
      })
      .catch(() => {});
    apiFetch<{ businessType?: string; timezone?: string; market?: string; currency?: string; industry?: string; name?: string; seasonalTheme?: string; seasonPickedAt?: string | null }>('/me/tenant', { token })
      .then((r) => {
        setSeasonTheme(r?.seasonalTheme ?? null);
        setSeasonCtx({ country: seasonCountry(r?.market, r?.timezone), pickedAt: r?.seasonPickedAt ?? null });
        const on = r?.businessType === 'RESTAURANT'; setIsRestaurant(on); writeCachedRestaurant(on);
        // The salon's own name stays as written inside re-worded labels.
        setUiIndustryNames([r?.name]);
        if (r?.industry) { setUiIndustry(r.industry); setIndustry(uiIndustry()); }
        // The market, for the screens that must show different things in
        // different countries — the Vietnamese carrier panel, the American
        // card gateways, the US Census figures. Cached so the next load
        // paints the right country immediately instead of flashing the wrong
        // one while this request is in flight.
        setUiMarket(r?.market);
        if (r?.market) setMarket(String(r.market).toUpperCase());
        if (r?.timezone) { try { window.localStorage.setItem('lumio_tz', r.timezone); } catch { /* ignore */ } }
        // A Vietnamese salon opens in Vietnamese. Its owner should not have to
        // find a language menu written in English on their first sign-in. Only
        // when they have never chosen — a stored choice is never overruled.
        try {
          const want = defaultLangForMarket(r?.market, window.localStorage.getItem('lumio_lang'));
          if (want) setLang(want);
        } catch { /* ignore */ }
        // Money-entry labels say "Cash received d" rather than "$" for a
        // Vietnamese salon. Derived from the market here so every screen is
        // right immediately; the till refines it from the salon's actual
        // currency once its settings load.
        // The salon's real currency, sent by the API rather than guessed from
        // the market. Every money figure on every salon screen formats with it,
        // including the 43 call sites that pass no currency at all.
        const cur = r?.currency || (r?.market === 'VN' ? 'VND' : 'USD');
        setUiCurrency(cur);
        setUiCurrencySymbol(currencySymbolFor(cur));
      })
      .catch(() => {});
  }, [token, hasSalonAccess]);

  // Three minutes between checks, none while the tab is hidden, and one
  // refresh (not two) when the person comes back: the old 45-second loop
  // plus a focus AND a visibilitychange listener fired these three calls
  // twice on every return to the tab and every 45 s all night in a
  // background tab. A plan change made in Super Admin still shows within
  // minutes, and at once on the next visit.
  useEffect(() => {
    refreshEntitlements();
    let last = Date.now();
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - last > 20_000) { last = Date.now(); refreshEntitlements(); }
    };
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') { last = Date.now(); refreshEntitlements(); } }, 180_000);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, [refreshEntitlements]);

  // Close the drawer whenever the route changes.
  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  // Auto-expand the group that contains the current route.
  useEffect(() => {
    const here = menuOwner(pathname);
    const g = GROUPS.find((grp) => grp.items.some((it) => it.href === here));
    if (g) setOpenGroups((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: true }));
  }, [pathname]);

  /**
   * Scheduled posts that need a human, for the sidebar badge.
   *
   * MUST STAY ABOVE THE EARLY RETURN BELOW.
   *
   * This effect was first written further down, next to renderLink — which is
   * AFTER `if (!ready || !token …) return`. React counts hooks per render: the
   * loading pass ran one fewer than the loaded pass, and the whole shell threw.
   * Every page in the salon app lives inside this component, so that one
   * misplaced line took the entire product down.
   */
  useEffect(() => {
    if (!token) { setPostAlerts(0); return; }
    let alive = true;
    const load = () => {
      // Two database counts, not the whole queue plus a Meta call.
      apiFetch<{ alerts: number }>('/content/posts/alerts', { token })
        .then((q) => { if (alive) setPostAlerts(Number(q?.alerts) || 0); })
        .catch(() => undefined);
    };
    load();
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 5 * 60 * 1000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [token]);

  // The Feedback badge: open cases nobody has closed yet. Same slow clock as
  // the posts badge; a 403 (no reviews capability) just leaves it at zero.
  const canFeedback = caps.includes('reviews');
  useEffect(() => {
    if (!token || !canFeedback) { setFbOpen(0); return; }
    let alive = true;
    const load = () => {
      apiFetch<{ open: number }>('/feedback/cases/open-count', { token })
        .then((q) => { if (alive) setFbOpen(Number(q?.open) || 0); })
        .catch(() => undefined);
    };
    load();
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 2 * 60 * 1000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [token, canFeedback, pathname]);

  // (A hook, so it lives ABOVE the early return below — hooks must run in the
  // same order on every render.) The salon's name on the browser tab: an employee with five salons open
  // tells them apart from the tab strip, before clicking into the wrong one.
  useEffect(() => {
    if (!user?.supportSession || !user.tenantName || typeof document === 'undefined') return;
    const prev = document.title;
    document.title = `${user.tenantName} · Lumio Support`;
    return () => { document.title = prev; };
  }, [user?.supportSession, user?.tenantName]);

  if (!ready || !token || !user || !hasSalonAccess) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', color: 'var(--c94a3b8)', background: 'var(--c0b1120)' }}>
        {tr('shell.loading', lang)}
      </div>
    );
  }

  // Lumio SUPPORT session: a thin, always-visible strip so the employee can
  // never forget WHICH salon they are inside — and one tap takes them home.
  // The door itself. Hiding the menu is politeness; this is the rule — a salon
  // account that navigates straight to an agency route sees who runs it and
  // how to ask, never a half-working screen it was not meant to operate.
  const gated = (!isSupport && !canSee(pathname, isSupport, hiddenHrefs)) ? (
    <div style={{ maxWidth: 560, margin: '60px auto', textAlign: 'center', background: 'var(--c111827)', border: '1px solid var(--line)', borderRadius: 14, padding: '36px 28px' }}>
      <div style={{ fontSize: 34, marginBottom: 10 }}>🛠</div>
      <h2 style={{ margin: '0 0 10px', fontSize: 18, color: 'var(--cf8fafc)' }}>{gateText(lang === 'vi').title}</h2>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: 'var(--c94a3b8)' }}>{gateText(lang === 'vi').body}</p>
    </div>
  ) : (
    <NavAccessContext.Provider value={hrefVisible}>
      <PushBanner />
      <UsageGateBanner />
      {/* Screens gathered under one menu entry share a tab strip on top. */}
      {(() => {
        const entry = owner ? ITEM_BY_HREF[owner] : undefined;
        const tabs = entry?.tabs?.filter(screenVisible) ?? [];
        return entry && tabs.length > 1 ? <HubTabs tabs={tabs} label={tabLabel} ariaLabel={menuLabel(entry)} /> : null;
      })()}
      {/* rt329: the AI strip — only where the (unannounced) AI office is open to this person. */}
      {(() => {
        const sp = stripPageFor(pathname);
        const lead = user?.role === 'SALON_ADMIN' || user?.staffRole === 'MANAGER';
        return sp && lead && canSee('/salon/office', isSupport, hiddenHrefs) ? <OfficeStrip page={sp} /> : null;
      })()}
      {children}
      <ClientDrawerHost />
    </NavAccessContext.Provider>
  );

  const seasonCss = seasonTheme ? seasonAdminCss(seasonFor(seasonTheme, new Date(), seasonCtx)) : '';
  // rt438: no band any more (it took a row on every page) — the decoration says the season, a small pill in the top bar links to it.
  const seasonStrip = seasonCss ? <style dangerouslySetInnerHTML={{ __html: seasonCss }} /> : null;
  const seasonChip = seasonTheme ? <SeasonChip theme={seasonTheme} vi={lang === 'vi'} canChange={isSupport || user?.role === 'SALON_ADMIN'} country={seasonCtx.country} pickedAt={seasonCtx.pickedAt} /> : null;
  const supportBanner = user?.supportSession ? (
    <div className="sup-bn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--c312e81)', border: '1px solid #6366f1', color: 'var(--ce0e7ff)', borderRadius: 10, padding: '8px 12px', marginBottom: 14, fontSize: 14 }}>
      {/* rt540: on a phone the banner is one thin line — it was 120px over every screen. */}
      <style dangerouslySetInnerHTML={{ __html: '@media (max-width: 760px){.sup-bn{flex-wrap:nowrap!important;padding:5px 10px!important;margin-bottom:8px!important;font-size:12.5px!important;gap:8px!important}.sup-bn .sup-lbl,.sup-bn .sup-lvl{display:none!important}.sup-bn .sup-who{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sup-bn .sup-out{background:transparent!important;padding:2px 0!important;text-decoration:underline;color:inherit!important}}' }} />
      <span className="sup-lbl" style={{ fontWeight: 600 }}>🛠 Lumio Support</span>
      <span className="sup-who" style={{ opacity: 0.9 }}>— {tr('shell.supportIn', lang)} <b>{user.tenantName || '…'}</b></span>
      {/* The level, on the banner rather than buried in a profile page: an
          employee who cannot find the reports should know in one glance
          whether the screen is broken or their account simply does not open
          it — those two look identical from the outside. */}
      {/* A hand-picked list shows its own badge, and it shows even at level
          'full': the preset is not what this session can reach, so printing
          "Toàn quyền" — or printing nothing, which is what 'full' used to do —
          would describe an account that does not exist. */}
      {(user.supportCustom || (user.supportLevel && user.supportLevel !== 'full')) && (
        <span
          className="sup-lvl"
          title={user.supportCustom
            ? `${caps.length} mục được mở riêng cho tài khoản của bạn`
            : undefined}
          style={{
            fontSize: 12, fontWeight: 600, padding: '2px 9px', borderRadius: 20,
            background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.25)',
          }}
        >
          {user.supportCustom
            ? `Quyền riêng · ${caps.length} mục`
            : SUPPORT_LEVEL_LABEL[user.supportLevel as string] ?? user.supportLevel}
        </span>
      )}
      <button
        className="sup-out"
        onClick={() => { leaveSupportSession(); window.location.assign('/agency'); }}
        style={{ marginLeft: 'auto', background: '#6366f1', border: 'none', color: 'white', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
      >{tr('shell.supportLeave', lang)}</button>
    </div>
  ) : null;

  const renderLink = (item: NavItem, indent: boolean) => {
    const active = owner === item.href;
    // Only one nav item carries a count today, and it carries it for a reason:
    // a scheduled post that failed to publish is otherwise silent, and the
    // salon goes on believing its Facebook Page is being looked after.
    const badge = itemBadge(item);
    // The menu's grammar (mockup "Menu Lumio · nổi khối"): a top-level entry is
    // a raised pill like the groups; a page inside a group is a plain row; the
    // current page — and only it — is the solid logo-blue pill.
    return (
      <Link
        key={item.href}
        href={go(item)}
        onClick={() => setDrawerOpen(false)}
        className={`${indent ? 'sn-row' : 'sn-band'}${active ? ' on' : ''}`}
        aria-current={active ? 'page' : undefined}
      >
        <span className="sn-ic" style={{ display: 'grid', placeItems: 'center', width: 20 }}><NavIcon name={item.icon} size={18} /></span>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{menuLabel(item)}</span>
        {badge > 0 && <span className="sn-count">{badge > 9 ? '9+' : badge}</span>}
      </Link>
    );
  };

  const navList = (
    <nav className="sn-nav">
      {can(DASHBOARD.href) && renderLink(DASHBOARD, false)}
      {/* rt329: unannounced — only where the 'aiOffice' switch is open, or in a Lumio support session. */}
      {can(OFFICE.href) && renderLink(OFFICE, false)}
      {visibleGroups.map((grp) => {
        const hasActive = grp.items.some((it) => it.href === owner);
        // The group holding the current page is always open, so the page is
        // never hidden; the others keep whatever each person last chose.
        const open = hasActive || !!openGroups[grp.id];
        // A badge inside a folded group would be invisible — and the Inbox
        // lives inside one. The folded group carries the sum.
        const folded = open ? 0 : grp.items.reduce((sum, it) => sum + itemBadge(it), 0);
        return (
          <div key={grp.id}>
            <button type="button" className="sn-band" aria-expanded={open}
              onClick={() => { if (!hasActive) toggleGroup(grp.id); }}
              title={hasActive ? (lang === 'vi' ? 'Nhóm của trang đang xem luôn mở' : 'The group of the page you are on stays open') : undefined}>
              <span className="sn-ic" style={{ display: 'grid', placeItems: 'center', width: 20 }}><NavIcon name={GROUP_ICON[grp.id] ?? 'cog'} size={18} /></span>
              {tr(GROUP_KEY[grp.id], lang)}
              {folded > 0 && <span className="sn-count">{folded > 9 ? '9+' : folded}</span>}
              <svg className="sn-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            {open && (
              <div className="sn-kids">
                {grp.items.map((item) => renderLink(item, true))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="sn-foot" style={{ marginTop: 'auto', borderTop: '1px solid var(--c1f2937)', paddingTop: 14 }}>
      <div style={{ marginBottom: 10 }}>
        <ShareBookingLink />
      </div>
      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', padding: '0 10px 8px', wordBreak: 'break-all' }}>{user.email}</div>
      <Link href="/salon/account" style={{ display: 'block', textAlign: 'center', marginBottom: 8, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, textDecoration: 'none' }}>
        {tr('shell.myAccount', lang)}
      </Link>
      <button onClick={logout} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, cursor: 'pointer' }}>
        {tr('shell.logout', lang)}
      </button>
      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
        <InstallAppButton label={tr('shell.installApp', lang)} />
      </div>
      <a href="https://lumioagency.com/" target="_blank" rel="noopener noreferrer"
        style={{ display: 'block', textAlign: 'center', marginTop: 12, fontSize: 11, color: 'var(--c64748b)', textDecoration: 'none' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>Powered by <LumioLogo size={14} wordmark={false} /> <span style={{ color: 'var(--c818cf8)', fontWeight: 600 }}>Lumio Booking</span></span>
      </a>
    </div>
  );

  const brand = (
    <div>
      <style dangerouslySetInnerHTML={{ __html: SN_CSS }} />
      <div className="sn-brand">
        <span className="sn-mk">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo/lumio-mark.png" alt="" width={36} height={36} />
        </span>
        <span className="sn-wm">
          <b>Lumio <span>Booking</span></b>
          <small>{user.tenantName || tr('shell.subtitle', lang)}</small>
        </span>
      </div>
      {/* Market and language stay one tap away, below the name. */}
      <div className="sn-lang">
        <MarketBadge compact />
        <span style={{ display: 'flex', gap: 2 }}>
          {(['en', 'vi'] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} aria-label={l === 'en' ? 'English' : 'Tiếng Việt'}>
              {l === 'en' ? 'EN' : 'VI'}
            </button>
          ))}
        </span>
      </div>
    </div>
  );

  // ---------------------------- New layout (opt-in) ----------------------------
  if (ui2) {
    return (
      <ShellV2
        banner={<>{supportBanner}{seasonStrip}</>}
        visible={itemVisible}
        screenVisible={screenVisible}
        go={go}
        menuLabel={menuLabel}
        tabLabel={tabLabel}
        badges={{ '/salon/content': postAlerts, '/salon/feedback': fbOpen, '/salon/inbox': inboxUnread }}
        inboxAlerts={inboxAlerts(false)}
        token={token}
        email={user.email}
        salonName={user.tenantName}
        isSupport={isSupport}
        lang={lang}
        setLang={setLang}
        logout={logout}
        onClassic={() => switchUi(false)}
        branchSwitcher={<BranchSwitcher />}
      >
        {gated}
      </ShellV2>
    );
  }

  const tryNew = (
    <button type="button" onClick={() => switchUi(true)}
      title={lang === 'vi' ? 'Menu gọn theo khu, tìm kiếm Ctrl+K, nút Tạo mới — quay lại giao diện cũ bất cứ lúc nào' : 'Menu by area, Ctrl+K search, one New button — switch back any time'}
      style={{ height: 40, padding: '0 12px', borderRadius: 10, border: '1px dashed #6366f1', background: 'transparent', color: 'var(--ca5b4fc)', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
      ✨ {lang === 'vi' ? 'Thử giao diện mới' : 'Try the new layout'}
    </button>
  );

  // ---------------------------- Mobile ----------------------------
  if (isMobile) {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--c0b1120)' }}>
        {/* Sticky top bar */}
        <header className="sn-top" style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 30, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', background: 'var(--c111827)', borderBottom: '1px solid var(--c1f2937)' }}>
          {/* Bookings waiting for a yes take the logo's place — the bar has no room for both (canvas 2C). */}
          {bookingInbox.needs.length > 0 ? <ConfirmPill vi={lang === 'vi'} compact /> : <LumioLogo size={28} />}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {inboxAlerts(true)}
            <NotificationBell />
            {/* Light / dark, one tap — the desktop has it in its top bar; the phone had no way to switch. */}
            <ThemeToggle size={42} />
            <button onClick={() => setDrawerOpen(true)} aria-label="Menu"
              style={{ width: 42, height: 42, borderRadius: 10, border: '1px solid var(--c334155)', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 20, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
              ☰
            </button>
          </div>
        </header>

        {/* Drawer + overlay */}
        {drawerOpen && (
          <>
            {/* The menu covers the tab bar while it is open.
                At zIndex 50 against the bar's 60, the bar floated on top of an
                open, dimmed menu — and tapping it navigated somewhere while the
                menu was still showing. 70/71 puts the menu and its backdrop
                over everything, which is what a modal drawer means. */}
            <div onClick={() => setDrawerOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 70 }} />
            <aside className="sn-side" style={{ position: 'fixed', top: 0, left: 0, bottom: 0, width: 'min(86vw, 310px)', background: 'var(--c111827)', borderRight: '1px solid var(--c1f2937)', padding: '18px 14px', paddingTop: 'calc(18px + env(safe-area-inset-top, 0px))', paddingBottom: 'calc(18px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', overflowY: 'auto', WebkitOverflowScrolling: 'touch', zIndex: 71, boxShadow: '4px 0 24px rgba(0,0,0,0.4)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                {brand}
                <button onClick={() => setDrawerOpen(false)} aria-label="Close" style={{ width: 36, height: 36, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 22, cursor: 'pointer' }}>✕</button>
              </div>
              <BranchSwitcher />
              <div style={{ padding: '0 0 10px' }}><ThemeToggle labelled /></div>
              <div style={{ padding: '0 0 10px' }}>{tryNew}</div>
              {navList}
              {footer}
            </aside>
          </>
        )}

        <main style={{ padding: '18px 16px 88px', color: 'var(--ce2e8f0)', minWidth: 0 }}>{supportBanner}{seasonStrip}{gated}</main>
        <MobileTabBar />
      </div>
    );
  }

  // ---------------------------- Desktop ----------------------------
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', gridTemplateColumns: navHidden ? '1fr' : '272px 1fr', background: 'var(--c0b1120)' }}>
      {!navHidden && (
        <aside className="sn-side" style={{ background: 'var(--c111827)', borderRight: '1px solid var(--c1f2937)', padding: '18px 12px', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, height: '100dvh', overflowY: 'auto' }}>
          {brand}
          <BranchSwitcher />
          {navList}
          {footer}
        </aside>
      )}
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Left-anchored and wrapping: right-aligned with no wrap, a top bar wider
            than the screen (an iPad with the menu open) pushed its FIRST items —
            the ☰ menu button itself — off the left edge, under the menu. */}
        <header className="sn-top" style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'flex-start', flexWrap: 'wrap', rowGap: 8, gap: tablet ? 8 : 12, padding: tablet ? '10px 16px' : '10px 32px', background: 'var(--glass)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', borderBottom: '1px solid var(--c1f2937)' }}>
          {/* One icon, as drawn: the menu toggle used to be a labelled pill that
              read as a page action. The two things an owner does most from any
              page - book someone, open the till - sit here instead. */}
          <button
            onClick={toggleNav}
            title={navHidden ? (lang === 'vi' ? 'Hiện menu' : 'Show menu') : (lang === 'vi' ? 'Thu menu — màn hình rộng hơn' : 'Collapse menu — wider screen')}
            aria-label={navHidden ? 'Show menu' : 'Collapse menu'}
            style={{ width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--c0f172a)', border: '1px solid var(--line)', color: 'var(--ce2e8f0)', borderRadius: 10, cursor: 'pointer' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">{navHidden ? <path d="M4 6h16M4 12h16M4 18h16" /> : <path d="M11 6l-6 6 6 6M19 6l-6 6 6 6" />}</svg>
          </button>
          {/* Bookings waiting for the salon's yes — seen from every page (canvas 2A). */}
          <ConfirmPill vi={lang === 'vi'} />
          <span style={{ marginRight: 'auto' }} />
          <BookingSoundToggle vi={lang === 'vi'} />
          {!isSupport && (
            <a href="/salon/calendar" style={{ height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>{ind(lang === 'vi' ? (tablet ? 'Lịch mới' : 'Lịch hẹn mới') : (tablet ? 'Book' : 'New booking'))}
            </a>
          )}
          {!isSupport && posOk && (
            <a href="/salon/pos" style={{ height: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: '#4f46e5', color: '#fff', fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></svg>{lang === 'vi' ? (tablet ? 'Thu ngân' : 'Mở quầy thu ngân') : (tablet ? 'Register' : 'Open register')}
            </a>
          )}
          {tryNew}
          {seasonChip}
          <ThemeToggle />
          {inboxAlerts(false)}
          <NotificationBell />
        </header>
        <main style={{ padding: tablet ? '18px 18px 40px' : '22px 32px 40px', color: 'var(--ce2e8f0)', minWidth: 0 }}>{supportBanner}{seasonStrip}{gated}</main>
      </div>
    </div>
  );
}

/**
 * Branch switcher for multi-branch (chain) owners/managers. Renders nothing for
 * single-salon users. Selecting a branch stores it (apiFetch then sends it as
 * X-Branch-Id) and reloads so every page re-scopes to the chosen branch.
 */
function BranchSwitcher() {
  const { token } = useAuth();
  const { lang } = useLang();
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [home, setHome] = useState('');
  const [active, setActive] = useState('');

  useEffect(() => {
    if (!token) return;
    apiFetch<{ canSwitch: boolean; homeTenantId: string | null; branches: { id: string; name: string }[] }>('/branches', { token })
      .then((r) => {
        if (!r.canSwitch) { setBranches([]); return; }
        setBranches(r.branches);
        setHome(r.homeTenantId || '');
        let stored = '';
        try { stored = localStorage.getItem('lumio_active_branch') || ''; } catch { /* ignore */ }
        const valid = r.branches.some((b) => b.id === stored);
        if (stored && !valid) { try { localStorage.removeItem('lumio_active_branch'); } catch { /* ignore */ } }
        setActive(valid ? stored : (r.homeTenantId || ''));
      })
      .catch(() => setBranches([]));
  }, [token]);

  if (branches.length <= 1) return null;

  function switchTo(id: string) {
    if (!id || id === active) return;
    try {
      if (id !== home) localStorage.setItem('lumio_active_branch', id);
      else localStorage.removeItem('lumio_active_branch');
    } catch { /* ignore */ }
    if (typeof window !== 'undefined') window.location.reload();
  }

  return (
    <div style={{ padding: '0 10px 14px', marginBottom: 4, borderBottom: '1px solid var(--c1f2937)' }}>
      <div style={{ fontSize: 11, color: 'var(--c818cf8)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>{tr('shell.branch', lang)}</div>
      <select value={active} onChange={(e) => switchTo(e.target.value)}
        style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #4f46e5', background: 'var(--c1e293b)', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.id === home ? ' ★' : ''}</option>)}
      </select>
      <Link href="/salon/chain" style={{ display: 'block', textAlign: 'center', marginTop: 8, fontSize: 12, color: 'var(--ca5b4fc)', textDecoration: 'none' }}>
        {tr('shell.chainReport', lang)} →
      </Link>
    </div>
  );
}
