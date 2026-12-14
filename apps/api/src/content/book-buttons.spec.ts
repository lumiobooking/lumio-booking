/**
 * rt407 — the booking button that is always there: Lumio reads the Page's
 * action button and the Instagram profile link, and says what to fix.
 */
jest.mock('@prisma/client', () => ({ ...jest.requireActual('@prisma/client'), UserRole: { SALON_ADMIN: 'SALON_ADMIN', SUPER_ADMIN: 'SUPER_ADMIN', STAFF: 'STAFF' }, StaffRole: { MANAGER: 'MANAGER' } }));
import { howTo, pageButton, profileLink, sameBooking, verdict } from './book-buttons';
import { BookButtonsService } from './book-buttons.service';

const book = 'https://lumiobooking.com/book/lumio-salon';

describe('rt407 is it the salon’s booking page?', () => {
  it('compares host and path, not the marks Meta adds', () => {
    expect(sameBooking('https://www.lumiobooking.com/book/lumio-salon/?fbclid=abc', book)).toBe(true);
    expect(sameBooking('https://lumiobooking.com/book/other-salon', book)).toBe(false);
    expect(sameBooking('not a link', book)).toBe(false);
  });
});

describe('rt407 the Page button', () => {
  it('ok when a live button leads to the booking page', () => {
    expect(pageButton([{ type: 'BOOK_NOW', web_url: `${book}?utm=x`, status: 'ACTIVE' }], book, true).state).toBe('ok');
  });
  it('says where it leads when it leads elsewhere', () => {
    const r = pageButton([{ type: 'BOOK_NOW', web_url: 'https://othersite.com/', status: 'ACTIVE' }], book, true);
    expect(r.state).toBe('other');
    expect(r.note).toContain('othersite.com');
  });
  it('a Call button is not a booking button', () => {
    const r = pageButton([{ type: 'CALL_NOW', status: 'ACTIVE' }], book, true);
    expect(r.state).toBe('other');
    expect(r.note).toContain('Gọi ngay');
  });
  it('none when there is no button, or only a switched-off one', () => {
    expect(pageButton([], book, true).state).toBe('none');
    expect(pageButton([{ type: 'BOOK_NOW', web_url: book, status: 'INACTIVE' }], book, true).state).toBe('none');
  });
  it('never says "fine" when Facebook would not answer', () => {
    expect(pageButton(null, book, false).state).toBe('unknown');
  });
});

describe('rt407 the Instagram profile link', () => {
  it('reads the four cases', () => {
    expect(profileLink('lumiobooking.com/book/lumio-salon', book, true, true).state).toBe('ok');
    expect(profileLink('https://linktr.ee/lumio', book, true, true).state).toBe('other');
    expect(profileLink('', book, true, true).state).toBe('none');
    expect(profileLink('x', book, false, true).state).toBe('unknown');
    expect(profileLink('x', book, true, false).note).toMatch(/chưa nối Instagram/);
  });
});

describe('rt407 the verdict and the steps', () => {
  const ok = { state: 'ok' as const, found: book, note: '' };
  it('is only "all good" when nothing is missing and nothing is unread', () => {
    expect(verdict([{ page: ok, instagram: ok }]).ok).toBe(true);
    expect(verdict([{ page: { ...ok, state: 'none' }, instagram: ok }]).ok).toBe(false);
    expect(verdict([{ page: { ...ok, state: 'unknown' }, instagram: ok }]).ok).toBe(false);
    expect(verdict([{ page: ok, instagram: { ...ok, state: 'none' } }]).ok).toBe(false);
    expect(verdict([]).ok).toBe(false);
  });
  it('the steps carry this salon’s own link', () => {
    const h = howTo(book);
    expect(h.facebook.steps.join(' ')).toContain(book);
    expect(h.instagramLink.steps.join(' ')).toContain(book);
  });
});

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
describe('rt407 the service reads this salon’s pages only, and returns no token', () => {
  const pages: Row[] = [
    { tenantId: 't1', enabled: true, pageId: '111', igId: '999', igUsername: 'lumio', pageName: 'Lumio Salon', pageToken: 'SECRET-T1' },
    { tenantId: 't2', enabled: true, pageId: '222', igId: null, igUsername: null, pageName: 'Other Salon', pageToken: 'SECRET-T2' },
  ];
  const settings: Row[] = [];
  const audits: Row[] = [];
  const prisma: Row = {
    tenant: { findUnique: async ({ where }: Row) => ({ slug: where.id === 't1' ? 'lumio-salon' : 'other-salon' }) },
    service: { count: async ({ where }: Row) => (where.tenantId === 't1' ? 3 : 0) },
    setting: {
      findFirst: async ({ where }: Row) => settings.find((x) => x.tenantId === where.tenantId && x.key === where.key) ?? null,
      upsert: async ({ where, create, update }: Row) => { const k = where.tenantId_key; const hit = settings.find((x) => x.tenantId === k.tenantId && x.key === k.key); if (hit) Object.assign(hit, update); else settings.push({ ...create }); return {}; },
    },
    messengerPage: { findMany: async ({ where }: Row) => pages.filter((p) => p.tenantId === where.tenantId && p.enabled === where.enabled) },
  };
  const svc = new BookButtonsService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never);
  const realFetch = global.fetch;
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    global.fetch = (async (url: string) => {
      asked.push(url);
      const body = url.includes('/call_to_actions') ? { data: [{ type: 'BOOK_NOW', web_url: 'https://lumiobooking.com/book/lumio-salon', status: 'ACTIVE' }] } : { website: '', username: 'lumio' };
      return { ok: true, json: async () => body };
    }) as never;
  });
  afterEach(() => { global.fetch = realFetch; });

  it('salon t1 sees its own Page, with the button ok and the Instagram link missing', async () => {
    const r = await svc.check({ userId: 'u', tenantId: 't1', role: 'SALON_ADMIN' } as never);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ pageName: 'Lumio Salon', instagram: '@lumio' });
    expect(r.rows[0].page.state).toBe('ok');
    expect(r.rows[0].instagramLink.state).toBe('none');
    expect(r.verdict.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('SECRET');
    expect(asked.every((u) => u.includes('SECRET-T1') && !u.includes('SECRET-T2') && !u.includes('/222'))).toBe(true);
  });
  it('a technician cannot open it', async () => {
    await expect(svc.check({ userId: 'u', tenantId: 't1', role: 'STAFF', staffRole: 'TECH' } as never)).rejects.toThrow(/Chỉ chủ tiệm/);
  });

  it('a marketing-only salon (nothing bookable on Lumio) gets no link and Meta is not asked', async () => {
    const r = await svc.check({ userId: 'u', tenantId: 't2', role: 'SALON_ADMIN' } as never);
    expect(r.bookingUrl).toBeNull();
    expect(r.link).toMatchObject({ mode: 'auto', source: 'off', canBookOnLumio: false });
    expect(r.rows).toEqual([]);
    expect(asked).toEqual([]);
  });
  it('the salon can turn the link off, or give its own; only its own setting changes', async () => {
    const owner = { userId: 'u', tenantId: 't1', role: 'SALON_ADMIN' } as never;
    expect(await svc.setLink(owner, { mode: 'off' })).toMatchObject({ source: 'off', url: null });
    expect((await svc.check(owner)).bookingUrl).toBeNull();
    expect(await svc.setLink(owner, { mode: 'own', url: 'vagaro.com/lumiosalon' })).toMatchObject({ source: 'own', url: 'https://vagaro.com/lumiosalon' });
    await expect(svc.setLink(owner, { mode: 'own', url: '' })).rejects.toThrow(/phải dán link/);
    await expect(svc.setLink({ userId: 'u', tenantId: 't1', role: 'STAFF', staffRole: 'TECH' } as never, { mode: 'off' })).rejects.toThrow(/Chỉ chủ tiệm/);
    expect(settings.every((x) => x.tenantId === 't1')).toBe(true);
    expect(audits.every((a) => a.tenantId === 't1' && a.action === 'content.booking_link_set')).toBe(true);
  });
});
