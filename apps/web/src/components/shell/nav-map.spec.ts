import { readFileSync } from 'fs';
import { join } from 'path';
import { activeHref, activeTab, DASHBOARD, OFFICE, GROUPS, ITEM_BY_HREF, SCREEN_BY_HREF, SECTIONS, menuOwner, sectionFor } from './nav-map';

// The drawings live in NavIcon.tsx (JSX, which this runner does not compile),
// so their names are read from the source: `  name: <...`.
const drawn = new Set(
  [...readFileSync(join(__dirname, '..', 'NavIcon.tsx'), 'utf8').matchAll(/^  (\w+): </gm)].map((m) => m[1]),
);

describe('menu icons', () => {
  const items = [DASHBOARD, OFFICE, ...GROUPS.flatMap((g) => g.items)];
  it('every screen and every area has a drawing (no silent fallback)', () => {
    for (const i of Object.values(SCREEN_BY_HREF)) expect([i.href, drawn.has(i.icon)]).toEqual([i.href, true]);
    for (const s of SECTIONS) expect([s.id, drawn.has(s.icon)]).toEqual([s.id, true]);
  });
  it('no two menu entries share an icon', () => {
    const seen = new Map<string, string>();
    for (const i of items) {
      expect([i.href, seen.get(i.icon) ?? null]).toEqual([i.href, null]);
      seen.set(i.icon, i.href);
    }
  });
});

/**
 * The new two-tier menu shows the same screens as the classic sidebar — none
 * lost, none twice — and always lights up the area the person is in.
 */
describe('the new menu', () => {
  const classic = [DASHBOARD.href, OFFICE.href, ...GROUPS.flatMap((g) => g.items.map((i) => i.href))];
  const sectioned = SECTIONS.flatMap((s) => s.hrefs);

  it('carries every entry of the classic sidebar, exactly once', () => {
    expect([...sectioned].sort()).toEqual([...classic].sort());
    expect(new Set(sectioned).size).toBe(sectioned.length);
  });

  it('every item it lists is a real menu item', () => {
    for (const h of sectioned) expect(ITEM_BY_HREF[h]).toBeDefined();
  });

  it('"less used" items belong to their own section', () => {
    for (const s of SECTIONS) for (const h of s.lessUsed ?? []) expect(s.hrefs).toContain(h);
  });

  it('finds the area of a route, deep pages and tabs included', () => {
    expect(sectionFor('/salon')).toBe('ops');
    expect(sectionFor('/salon/pos')).toBe('ops');
    expect(sectionFor('/salon/pos/report')).toBe('finance'); // not swallowed by /salon/pos
    expect(sectionFor('/salon/pos/shifts')).toBe('ops'); // a tab of Orders
    expect(sectionFor('/salon/marketing/monthly')).toBe('growth');
    expect(sectionFor('/salon/account')).toBe('account');
    expect(sectionFor('/salon/chain')).toBe('finance');
    expect(sectionFor('/salon/services')).toBe('catalog');
    expect(sectionFor('/salon/inventory')).toBe('catalog');
    expect(sectionFor('/salon/inbox/abc')).toBe('clients');
    expect(sectionFor('/salon/reviews-replies')).toBe('clients');
    expect(sectionFor('/salon/payment-terminals')).toBe('account');
  });

  it('the dashboard is active only on itself', () => {
    expect(activeHref('/salon', ['/salon', '/salon/pos'])).toBe('/salon');
    expect(activeHref('/salon/pos/shifts', ['/salon', '/salon/pos', '/salon/pos/shifts'])).toBe('/salon/pos/shifts');
    expect(activeHref('/salon/unknown', ['/salon'])).toBeNull();
  });
});

/** Screens that do one job live under one entry, as tabs — and none was lost doing it. */
describe('gathered entries', () => {
  // Every screen the menu had before the 2026-10-21 review.
  const before = ['/salon', '/salon/front-desk', '/salon/calendar', '/salon/bookings', '/salon/walkins', '/salon/activity', '/salon/tables', '/salon/menu',
    '/salon/waitlist', '/salon/pos', '/salon/orders', '/salon/customers', '/salon/feedback', '/salon/forms', '/salon/services', '/salon/products',
    '/salon/gift-cards', '/salon/staff', '/salon/stations', '/salon/content', '/salon/channels', '/salon/approve-posts', '/salon/marketing',
    '/salon/marketing/monthly', '/salon/email', '/salon/reviews', '/salon/reviews-replies', '/salon/inbox', '/salon/messenger', '/salon/voice',
    '/salon/ai', '/salon/payments', '/salon/payment-terminals', '/salon/card-transactions', '/salon/reports', '/salon/pos/report',
    '/salon/pos/shifts', '/salon/payroll', '/salon/inventory', '/salon/billing', '/salon/notifications', '/salon/integrations',
    '/salon/connections', '/salon/settings', '/salon/trash'];

  it('every screen is still reachable from the menu, keeping its gates', () => {
    for (const h of before) expect([h, !!SCREEN_BY_HREF[h]]).toEqual([h, true]);
    expect(SCREEN_BY_HREF['/salon/card-transactions'].market).toBe('na');
    expect(SCREEN_BY_HREF['/salon/pos/shifts'].feature).toBe('pos');
    expect(SCREEN_BY_HREF['/salon/connections'].team).toBe(true);
  });

  it('the menu is shorter', () => {
    const entries = [DASHBOARD, ...GROUPS.flatMap((g) => g.items)].filter((i) => !i.biz);
    // 26 after the 2026-10-21 review, + Thu & Chi (a new job, not a duplicate),
    // + the AI office (rt329, its own area; hidden for salons until launch),
    // + Kế hoạch & báo cáo (rt495, Lumio team only — a salon never sees it).
    // + Chương trình cho khách (rt712, Lumio team only — a salon never sees it).
    expect(entries.length).toBeLessThanOrEqual(31); // + Kho ảnh, video (rt496)
  });

  it('a gathering entry opens its first tab, which is the entry itself', () => {
    for (const i of [DASHBOARD, ...GROUPS.flatMap((g) => g.items)]) {
      if (!i.tabs) continue;
      expect(i.tabs[0].href).toBe(i.href);
      expect(i.hubKey).toBeTruthy();
      expect(new Set(i.tabs.map((t) => t.href)).size).toBe(i.tabs.length);
    }
  });

  it('a tab page lights up the entry it lives under', () => {
    expect(menuOwner('/salon/bookings')).toBe('/salon/calendar');
    expect(menuOwner('/salon/waitlist')).toBe('/salon/calendar');
    expect(menuOwner('/salon/pos')).toBe('/salon/pos');
    expect(menuOwner('/salon/pos/shifts')).toBe('/salon/orders');
    expect(menuOwner('/salon/pos/report')).toBe('/salon/reports');
    expect(menuOwner('/salon/card-transactions')).toBe('/salon/orders');
    expect(menuOwner('/salon/marketing')).toBe('/salon/marketing');
    expect(menuOwner('/salon/marketing/monthly')).toBe('/salon/office/growth');
    expect(menuOwner('/salon/marketing/report')).toBe('/salon/office/growth');
    expect(menuOwner('/salon/activity')).toBe('/salon');
    expect(menuOwner('/salon/voice')).toBe('/salon/channels');
    expect(menuOwner('/salon/customers/abc')).toBe('/salon/customers');
    expect(menuOwner('/salon/nowhere')).toBeNull();
  });

  it('picks the tab of a page, ?tab= views included', () => {
    const rep = ITEM_BY_HREF['/salon/reports'].tabs!;
    expect(activeTab(rep, '/salon/reports', null)).toBe('/salon/reports');
    expect(activeTab(rep, '/salon/reports', 'services')).toBe('/salon/reports?tab=services');
    expect(activeTab(rep, '/salon/reports', 'nope')).toBe('/salon/reports');
    expect(activeTab(rep, '/salon/pos/report', null)).toBe('/salon/pos/report');
    const ord = ITEM_BY_HREF['/salon/orders'].tabs!;
    expect(activeTab(ord, '/salon/pos/shifts', null)).toBe('/salon/pos/shifts');
    expect(activeTab(ord, '/salon/pos', null)).toBeNull();
  });
});

describe('the AI office (rt329, unannounced)', () => {
  it('is its own area holding only its own new routes — no existing screen moved', () => {
    const office = SECTIONS.find((x) => x.id === 'office')!;
    expect(office.hrefs).toEqual(['/salon/office']);
    const tabs = ITEM_BY_HREF['/salon/office'].tabs!.map((t) => t.href);
    expect(tabs.every((h) => h.startsWith('/salon/office'))).toBe(true);
    // rt495: the one exception — Kế hoạch & báo cáo moved under Marketing, Lumio team only.
    for (const s of SECTIONS.filter((x) => x.id !== 'office')) expect(s.hrefs.some((h) => h.startsWith('/salon/office') && !['/salon/office/growth', '/salon/office/library', '/salon/office/ads'].includes(h))).toBe(false);
  });
  it('lights up its own area on every office page', () => {
    for (const p of ['/salon/office', '/salon/office/approvals', '/salon/office/marketing', '/salon/office/studio', '/salon/office/clients', '/salon/office/story', '/salon/office/brief', '/salon/office/team', '/salon/office/activity']) {
      expect(sectionFor(p)).toBe('office');
    }
  });
});

describe('the AI office in the classic sidebar (rt329)', () => {
  it('stands on its own under the dashboard, in no group', () => {
    expect(OFFICE.href).toBe('/salon/office');
    for (const g of GROUPS) expect(g.items.some((i) => i.href.startsWith('/salon/office') && !['/salon/office/growth', '/salon/office/library', '/salon/office/ads'].includes(i.href))).toBe(false);
    expect(ITEM_BY_HREF['/salon/office']).toBe(OFFICE);
  });
});


describe('Kế hoạch & báo cáo (rt495)', () => {
  it('sits under Marketing & AI, is Lumio team only, and left the AI office tabs', () => {
    const growth = GROUPS.find((g) => g.id === 'growth')!;
    const item = growth.items.find((i) => i.href === '/salon/office/growth')!;
    expect(item.tabs![0].team).toBe(true);
    expect(item.tabs!.map((t) => t.href)).toEqual(['/salon/office/growth', '/salon/marketing/monthly']);
    expect(ITEM_BY_HREF['/salon/office'].tabs!.some((t) => t.href === '/salon/office/growth')).toBe(false);
    expect(SECTIONS.find((x) => x.id === 'growth')!.hrefs).toContain('/salon/office/growth');
  });
});

describe('Kho ảnh, video (rt496)', () => {
  it('sits under Marketing & AI, behind the same AI office switch', () => {
    const growth = GROUPS.find((g) => g.id === 'growth')!;
    expect(growth.items.some((i) => i.href === '/salon/office/library')).toBe(true);
    expect(SECTIONS.find((x) => x.id === 'growth')!.hrefs).toContain('/salon/office/library');
  });
});

describe('rt530 — six daily entries under Marketing', () => {
  const growth = GROUPS.find((g) => g.id === 'growth')!;
  it('opens on Hôm nay, team only, and keeps every screen it had', () => {
    expect(growth.items[0].href).toBe('/salon/marketing/today');
    expect(growth.items[0].team).toBe(true);
    expect(growth.items.map((i) => i.href)).toEqual(['/salon/marketing/today', '/salon/marketing/programs', '/salon/content', '/salon/media', '/salon/office/library', '/salon/marketing', '/salon/office/ads', '/salon/office/growth', '/salon/channels']);
    for (const h of ['/salon/upsell', '/salon/email', '/salon/ai', '/salon/messenger', '/salon/voice', '/salon/approve-posts', '/salon/marketing/monthly']) expect([h, !!SCREEN_BY_HREF[h]]).toEqual([h, true]);
  });
  it('rt712: Chương trình cho khách is team only and answers for itself', () => {
    expect(growth.items[1]).toMatchObject({ href: '/salon/marketing/programs', team: true });
    expect(menuOwner('/salon/marketing/programs')).toBe('/salon/marketing/programs');
  });
  it('Quảng cáo left the AI office tabs', () => {
    expect(ITEM_BY_HREF['/salon/office'].tabs!.some((t) => t.href === '/salon/office/ads')).toBe(false);
    expect(menuOwner('/salon/upsell')).toBe('/salon/marketing');
  });
});
