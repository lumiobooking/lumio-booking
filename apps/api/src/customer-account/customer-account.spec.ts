import {
  applyUpsell, cleanUpsell, bookedTogether, visitsOf, cardIsTheirs, codeMessage, hashCode, heldOffers, maskContact, newCode, parseContact, pointsView,
  sameHash, signSession, verifySession,
} from './customer-account';

const SECRET = 'test-secret';

describe('customer account — contact and code', () => {
  it('reads a phone or an email, and nothing else', () => {
    expect(parseContact('(780) 555-1234')).toEqual({ kind: 'phone', value: '(780) 555-1234' });
    expect(parseContact(' Lan@Gmail.com ')).toEqual({ kind: 'email', value: 'lan@gmail.com' });
    expect(parseContact('12345')).toBeNull();
    expect(parseContact('call me 7805551234')).toBeNull();
    expect(parseContact('lan@')).toBeNull();
  });

  it('codes are 6 digits and stored only as a hash tied to salon and client', () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
    const h = hashCode(SECRET, 't1', 'c1', '123456');
    expect(h).not.toContain('123456');
    expect(sameHash(h, hashCode(SECRET, 't1', 'c1', '123456'))).toBe(true);
    expect(sameHash(h, hashCode(SECRET, 't2', 'c1', '123456'))).toBe(false);
    expect(sameHash(h, hashCode(SECRET, 't1', 'c1', '123457'))).toBe(false);
  });

  it('only shows where the code went, not the full contact', () => {
    expect(maskContact({ kind: 'phone', value: '+17805551234' })).toBe('•••• 1234');
    expect(maskContact({ kind: 'email', value: 'lan@gmail.com' })).toBe('l•••@gmail.com');
  });

  it('the SMS fits one part and names the salon', () => {
    const en = codeMessage('en', 'Fremantle Nail Spa', '042913');
    expect(en.sms).toContain('042913');
    expect(en.sms.length).toBeLessThanOrEqual(153);
    expect(codeMessage('vi', 'Tiệm An', '042913').subject).toContain('042913');
  });
});

describe('customer account — session isolation', () => {
  it('a session opens one client of one salon, and only until it expires', () => {
    const tok = signSession(SECRET, 'salon-A', 'cust-1', 1_000);
    expect(verifySession(SECRET, tok, 2_000)).toMatchObject({ tenantId: 'salon-A', customerId: 'cust-1', app: false });
    expect(verifySession(SECRET, tok, 1_000 + 31 * 86400_000)).toBeNull();
  });

  it('a tampered session — another salon or another client — is refused', () => {
    const tok = signSession(SECRET, 'salon-A', 'cust-1');
    const [, sig] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ t: 'salon-B', c: 'cust-1', exp: Date.now() + 1e9 })).toString('base64url');
    expect(verifySession(SECRET, `${forged}.${sig}`)).toBeNull();
    expect(verifySession('other-secret', tok)).toBeNull();
    expect(verifySession(SECRET, 'garbage')).toBeNull();
  });
});

describe('customer account — points, codes, gift cards', () => {
  const loyalty = { enabled: true, redeemCentsPerPoint: 5, minRedeemPoints: 100, earnPointsPerDollar: 1 };
  it('points say what they are worth and how far the next reward is', () => {
    expect(pointsView(60, loyalty)).toMatchObject({ points: 60, worthCents: 0, toNext: 40, nextRewardCents: 500 });
    expect(pointsView(240, loyalty)).toMatchObject({ worthCents: 1200, toNext: 0 });
  });

  it('a code is held only when it was sent and has not run out', () => {
    const offers = { 'campaign:winBack': { enabled: true, code: 'back15', kind: 'percent', value: 15, expiryDays: 21 }, 'campaign:birthday': { enabled: false, code: 'BDAY' } };
    const now = new Date('2026-12-16T00:00:00Z');
    const held = heldOffers([
      { key: 'campaign:winBack', at: new Date('2026-12-10T00:00:00Z') },
      { key: 'campaign:winBack', at: new Date('2026-10-01T00:00:00Z') },
      { key: 'campaign:birthday', at: new Date('2026-12-12T00:00:00Z') },
    ], offers, (o) => `${o.value}% off`, now);
    expect(held).toEqual([{ code: 'BACK15', label: '15% off', until: '2026-12-31', campaign: 'campaign:winBack' }]);
    expect(heldOffers([{ key: 'campaign:winBack', at: new Date('2026-10-01T00:00:00Z') }], offers, () => '', now)).toEqual([]);
  });

  it('a gift card is theirs when made out to their phone or email', () => {
    expect(cardIsTheirs('780-555-1234', '+17805551234', null)).toBe(true);
    expect(cardIsTheirs('LAN@gmail.com', null, 'lan@gmail.com')).toBe(true);
    expect(cardIsTheirs('780-555-9999', '+17805551234', 'lan@gmail.com')).toBe(false);
    expect(cardIsTheirs(null, '+17805551234', null)).toBe(false);
  });
});

import { CustomerAccountService } from './customer-account.service';
import { signingSecret } from '../common/secret.util';

describe('customer account — a session from one salon never opens another', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  const tenants: Record<string, { id: string }> = { 'salon-a': { id: 'A' }, 'salon-b': { id: 'B' } };
  const prisma = {
    tenant: { findFirst: jest.fn(async ({ where }: { where: { slug: string } }) => tenants[where.slug] ? { ...tenants[where.slug], name: 'X', slug: where.slug, timezone: 'UTC', status: 'ACTIVE', billingExempt: true, accessUntil: null } : null) },
    customer: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => (where.id === 'c1' && where.tenantId === 'A' ? { id: 'c1' } : null)) },
    giftCard: { findFirst: jest.fn(async () => ({ code: 'G1', balanceCents: 500, currency: 'USD', status: 'ACTIVE', expiresAt: null })) },
  };
  const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);

  it('opens its own salon', async () => {
    const tok = signSession(signingSecret(), 'A', 'c1');
    await expect(svc.cardBalance('salon-a', tok, 'G1')).resolves.toMatchObject({ code: 'G1' });
  });

  it('is refused at another salon, and reads nothing there', async () => {
    const tok = signSession(signingSecret(), 'A', 'c1');
    prisma.giftCard.findFirst.mockClear();
    await expect(svc.cardBalance('salon-b', tok, 'G1')).rejects.toThrow();
    expect(prisma.giftCard.findFirst).not.toHaveBeenCalled();
  });
});

describe('bán thêm — services booked together', () => {
  it('suggests the partner clients really book, both ways, and ignores one-offs', () => {
    const rows = [
      ...Array(6).fill({ serviceId: 'pedi', extras: ['mani'] }),
      ...Array(4).fill({ serviceId: 'pedi', extras: [] }),
      { serviceId: 'pedi', extras: ['wax'] },
      ...Array(2).fill({ serviceId: 'mani', extras: [] }),
    ];
    const p = bookedTogether(rows);
    expect(p.pedi).toEqual({ with: 'mani', n: 6, share: 0.55 });
    expect(p.mani).toEqual({ with: 'pedi', n: 6, share: 0.75 });
    expect(p.wax).toBeUndefined();
  });
});

describe('bán thêm — the owner decides', () => {
  const A = '11111111-aaaa', B = '22222222-bbbb', C = '33333333-cccc';
  const auto = { [A]: { with: B, n: 6, share: 0.5 }, [B]: { with: A, n: 6, share: 0.6 } };
  it('on by default, hand-set pairs win, hidden ones go, off means none', () => {
    expect(applyUpsell(auto, cleanUpsell(null))).toEqual(auto);
    const r = cleanUpsell({ enabled: true, manual: [{ from: A, to: C }], hidden: [B] });
    expect(applyUpsell(auto, r)).toEqual({ [A]: { with: C, n: 0, share: 0, manual: true } });
    expect(applyUpsell(auto, cleanUpsell({ enabled: false }))).toEqual({});
  });
  it('drops junk: self-pairs, repeats, non-ids', () => {
    const r = cleanUpsell({ manual: [{ from: A, to: A }, { from: A, to: B }, { from: A, to: C }, { from: 'x', to: B }], hidden: ['<script>', C, C] });
    expect(r.manual).toEqual([{ from: A, to: B }]);
    expect(r.hidden).toEqual([C]);
  });
});

describe('bán thêm — a salon can only name its own services', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  it("another salon's service ids are dropped before saving", async () => {
    const mine = '11111111-0000', theirs = '99999999-0000';
    let saved: unknown = null;
    const prisma = {
      service: { findMany: jest.fn(async ({ where }: { where: { tenantId: string; id?: { in: string[] } } }) => (where.tenantId === 'A' ? [{ id: mine, name: 'Mani', priceCents: 0, durationMinutes: 30 }, { id: '22222222-0000', name: 'Pedi', priceCents: 0, durationMinutes: 30 }].filter((x) => !where.id || where.id.in.includes(x.id)) : [])) },
      setting: { upsert: jest.fn(async (a: { create: { value: unknown } }) => { saved = a.create.value; }), findUnique: jest.fn(async () => null) },
      appointment: { findMany: jest.fn(async () => []) },
    };
    const audit = { log: jest.fn(async () => undefined) };
    const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, audit as never);
    await svc.saveUpsell({ role: 'SALON_ADMIN', tenantId: 'A', userId: 'u1' } as never, { manual: [{ from: mine, to: theirs }, { from: mine, to: '22222222-0000' }].slice(0, 2) });
    expect((saved as { manual: unknown[] }).manual).toEqual([]); // first pair named another salon's service; repeats of `from` are dropped
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'A', action: 'upsell.updated' }));
  });
});

describe('sign-in finds the client however the phone was typed', () => {
  it('matches +1 (210) 555-6789 to a profile stored as 2105556789, at this salon only', async () => {
    const prisma = {
      customer: {
        findMany: jest.fn(async ({ where }: { where: { tenantId: string; phone: { endsWith: string } } }) =>
          [{ id: 'c1', tenantId: 'A', firstName: 'Lan', phone: '2105556789', email: null }, { id: 'c2', tenantId: 'B', firstName: 'X', phone: '+12105556789', email: null }]
            .filter((r) => r.tenantId === where.tenantId && r.phone.endsWith(where.phone.endsWith))),
        findFirst: jest.fn(),
      },
      notification: { findMany: jest.fn(async () => []) },
    };
    const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    const find = (svc as unknown as { findCustomer: (t: string, tz: string, c: unknown) => Promise<{ id: string } | null> }).findCustomer.bind(svc);
    await expect(find('A', 'America/Chicago', { kind: 'phone', value: '+1 (210) 555-6789' })).resolves.toMatchObject({ id: 'c1' });
    await expect(find('A', 'America/Chicago', { kind: 'phone', value: '210 555 0000' })).resolves.toBeNull();
  });
});

describe('rt444 — booking as the signed-in client', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  const tenants: Record<string, { id: string }> = { 'salon-a': { id: 'A' }, 'salon-b': { id: 'B' } };
  const prisma = {
    tenant: { findFirst: jest.fn(async ({ where }: { where: { slug: string } }) => tenants[where.slug] ? { ...tenants[where.slug], name: 'X', slug: where.slug, timezone: 'UTC', status: 'ACTIVE', billingExempt: true, accessUntil: null } : null) },
    customer: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => (where.id === 'c1' && where.tenantId === 'A' ? { id: 'c1', firstName: 'Lan', lastName: 'Ng', phone: '+15128868189', email: 'lan@x.com', referralCode: 'LAN7' } : null)) },
  };
  const referral = {
    getForTenant: jest.fn(async () => ({ enabled: true, referrerPoints: 50, refereePoints: 25 })),
    ensureLinkForCustomer: jest.fn(async (tid: string, cid: string) => (tid === 'A' && cid === 'c1' ? { code: 'LAN7', link: 'x' } : null)),
  };
  const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, referral as never, {} as never, {} as never, {} as never);

  it('fills the form with their own details and their invite code', async () => {
    const tok = signSession(signingSecret(), 'A', 'c1');
    await expect(svc.profile('salon-a', tok)).resolves.toEqual({
      firstName: 'Lan', lastName: 'Ng', phone: '+15128868189', email: 'lan@x.com',
      referral: { code: 'LAN7', youGet: 50, friendGets: 25 },
    });
  });

  it('no invite code when the salon has referrals off', async () => {
    referral.getForTenant.mockResolvedValueOnce({ enabled: false, referrerPoints: 0, refereePoints: 0 });
    const tok = signSession(signingSecret(), 'A', 'c1');
    await expect(svc.profile('salon-a', tok)).resolves.toMatchObject({ referral: null });
  });

  it("another salon's page gets nothing", async () => {
    const tok = signSession(signingSecret(), 'A', 'c1');
    await expect(svc.profile('salon-b', tok)).rejects.toThrow();
    await expect(svc.profile('salon-a', 'garbage')).rejects.toThrow();
  });
});

describe('rt445 — sign-in by the email or phone a booking was confirmed to', () => {
  const notes = [
    { tenantId: 'A', relatedId: 'ap1', recipient: 'lu@gmail.com' },
    { tenantId: 'B', relatedId: 'apB', recipient: 'other@gmail.com' },
  ];
  const appts: Record<string, { tenantId: string; customerId: string }> = { ap1: { tenantId: 'A', customerId: 'c9' }, apB: { tenantId: 'B', customerId: 'cB' } };
  const prisma = {
    customer: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string; tenantId: string; email?: unknown } }) => {
        if (where.email) return null; // the email is on no profile
        if (where.id === 'c9' && where.tenantId === 'A') return { id: 'c9', firstName: 'Nguyen', phone: '+15128868189', email: null };
        return null;
      }),
      findMany: jest.fn(async () => []),
    },
    notification: { findMany: jest.fn(async ({ where }: { where: { tenantId: string; recipient: { equals?: string; endsWith?: string } } }) =>
      notes.filter((n) => n.tenantId === where.tenantId && (where.recipient.equals ? n.recipient === where.recipient.equals : n.recipient.endsWith(where.recipient.endsWith!)))) },
    appointment: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => (appts[where.id]?.tenantId === where.tenantId ? appts[where.id] : null)) },
  };
  const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const find = (tid: string, v: string) => (svc as unknown as { findCustomer: (t: string, z: string, c: unknown) => Promise<{ id: string } | null> })
    .findCustomer(tid, 'UTC', { kind: 'email', value: v });

  it('finds the client through the booking confirmed to that email', async () => {
    await expect(find('A', 'lu@gmail.com')).resolves.toMatchObject({ id: 'c9' });
  });

  it("never reaches another salon's booking", async () => {
    await expect(find('A', 'other@gmail.com')).resolves.toBeNull();
  });
});

describe('rt458 bán thêm — more real pairs', () => {
  it('two bookings of the same client on the same day count as one visit', () => {
    const rows = [
      { id: '1', customerId: 'c1', startTime: '2026-12-01T10:00:00Z', serviceId: 'pedi', extras: [] },
      { id: '2', customerId: 'c1', startTime: '2026-12-01T11:00:00Z', serviceId: 'mani', extras: [] },
      { id: '3', customerId: 'c2', startTime: '2026-12-02T10:00:00Z', serviceId: 'pedi', extras: [] },
      { id: '4', customerId: 'c2', startTime: '2026-12-02T10:30:00Z', serviceId: 'mani', extras: [] },
      { id: '5', customerId: 'c1', startTime: '2026-12-09T10:00:00Z', serviceId: 'mani', extras: [] },
    ];
    const v = visitsOf(rows);
    expect(v).toHaveLength(3);
    expect(bookedTogether(v).pedi).toMatchObject({ with: 'mani', n: 2 });
  });
  it('keeps the next partners, so a partner the client already picked is skipped', () => {
    const rows = [
      ...Array(5).fill({ serviceId: 'pedi', extras: ['mani'] }),
      ...Array(3).fill({ serviceId: 'pedi', extras: ['gel-off'] }),
    ];
    expect(bookedTogether(rows).pedi).toEqual({ with: 'mani', n: 5, share: 0.63, alts: ['gel-off'] });
  });
});

describe('rt462 — the salon on the client\'s home screen', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const m = require('./customer-account');
  const S = 'secret-x';
  it('a one-time link signs in one client of one salon, and only once', () => {
    const h = m.signHandoff(S, 'T1', 'C1', 'n1', 1000);
    expect(m.verifyHandoff(S, h, 2000)).toEqual({ tenantId: 'T1', customerId: 'C1', nonce: 'n1' });
    expect(m.verifyHandoff('other', h, 2000)).toBeNull();
    expect(m.verifyHandoff(S, h, 1000 + m.HANDOFF_TTL_MS + 1)).toBeNull();
    // a session token is not a link, and a link is not a session
    expect(m.verifyHandoff(S, m.signSession(S, 'T1', 'C1', 1000), 2000)).toBeNull();
    expect(m.verifySession(S, h, 2000)).toBeNull();
    const first = m.useHandoff({}, 'n1', 'C1', 5000);
    expect(first.installs.C1).toBeTruthy();
    expect(m.useHandoff(first, 'n1', 'C1', 6000)).toBeNull();
  });
  it('the app session lasts a year and is renewed past half its life', () => {
    const tok = m.signSession(S, 'T1', 'C1', 0, true);
    const v = m.verifySession(S, tok, 10);
    expect(v.app).toBe(true);
    expect(m.needsRenew(v, 10)).toBe(false);
    expect(m.needsRenew(v, 200 * 86400_000)).toBe(true);
    expect(m.verifySession(S, tok, 366 * 86400_000)).toBeNull();
  });
});

describe('rt462 — the icon of one salon never opens another', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const m = require('./customer-account');
  const tenants: Record<string, { id: string }> = { 'salon-a': { id: 'A' }, 'salon-b': { id: 'B' } };
  const saved: Record<string, unknown> = {};
  const prisma = {
    tenant: { findFirst: jest.fn(async ({ where }: { where: { slug?: string; id?: string } }) => {
      const slug = where.slug ?? Object.keys(tenants).find((k) => tenants[k].id === where.id);
      return slug && tenants[slug] ? { ...tenants[slug], name: 'X', slug, timezone: 'UTC', status: 'ACTIVE', billingExempt: true, accessUntil: null } : null;
    }) },
    // client c1 belongs to salon A only; salon B has its own client c2
    customer: { findFirst: jest.fn(async ({ where }: { where: { id: string; tenantId: string } }) => (
      (where.id === 'c1' && where.tenantId === 'A') || (where.id === 'c2' && where.tenantId === 'B') ? { id: where.id, firstName: 'Lan', lastName: null, phone: null, email: null } : null)) },
    setting: {
      findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string; key: string } } }) => {
        const k = `${where.tenantId_key.tenantId}:${where.tenantId_key.key}`; return k in saved ? { value: saved[k] } : null;
      }),
      upsert: jest.fn(async ({ where, update }: { where: { tenantId_key: { tenantId: string; key: string } }; update: { value: unknown } }) => {
        saved[`${where.tenantId_key.tenantId}:${where.tenantId_key.key}`] = update.value; return {};
      }),
    },
  };
  const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);

  it('the link of salon A signs in at salon A, as the same client, only once', async () => {
    const { h } = await svc.appLink('salon-a', signSession(signingSecret(), 'A', 'c1'));
    const r = await svc.appStart('salon-a', h);
    expect(m.verifySession(signingSecret(), r.token)).toMatchObject({ tenantId: 'A', customerId: 'c1', app: true });
    await expect(svc.appStart('salon-a', h)).rejects.toThrow();
  });

  it("salon A's link is refused at salon B, and B records nothing", async () => {
    const { h } = await svc.appLink('salon-a', signSession(signingSecret(), 'A', 'c1'));
    prisma.setting.upsert.mockClear();
    await expect(svc.appStart('salon-b', h)).rejects.toThrow();
    expect(prisma.setting.upsert).not.toHaveBeenCalled();
    expect(saved['B:client_app']).toBeUndefined();
  });

  it("a salon A session cannot ask salon B for a link", async () => {
    await expect(svc.appLink('salon-b', signSession(signingSecret(), 'A', 'c1'))).rejects.toThrow();
  });

  it('the app session of salon A opens nothing at salon B', async () => {
    const { h } = await svc.appLink('salon-a', signSession(signingSecret(), 'A', 'c1'));
    const { token } = await svc.appStart('salon-a', h);
    await expect(svc.appLink('salon-b', token)).rejects.toThrow();
  });

  it("each salon's installs are counted in its own record", async () => {
    const { h } = await svc.appLink('salon-b', signSession(signingSecret(), 'B', 'c2'));
    await svc.appStart('salon-b', h);
    expect(Object.keys((saved['B:client_app'] as { installs: object }).installs)).toEqual(['c2']);
    expect(Object.keys((saved['A:client_app'] as { installs: object }).installs)).toEqual(['c1']);
  });
});

describe('rt464 — the client wallet the salon sees is the one the client sees', () => {
  beforeAll(() => { process.env.JWT_SECRET = process.env.JWT_SECRET || 'spec-secret-123456'; });
  // salon A: Lan (two profiles, same phone); salon B: a client with the SAME phone
  const customers = [
    { id: 'a1', tenantId: 'A', email: 'lan@x.com', phone: '+15128868189', loyaltyPoints: 30 },
    { id: 'a2', tenantId: 'A', email: null, phone: '(512) 886-8189', loyaltyPoints: 20 },
    { id: 'b1', tenantId: 'B', email: 'lan@x.com', phone: '+15128868189', loyaltyPoints: 999 },
  ];
  const cards = [
    { id: 'g1', tenantId: 'A', code: 'A-50', balanceCents: 5000, initialCents: 5000, currency: 'USD', expiresAt: null, recipientContact: '512-886-8189', recipientName: 'Lan', createdAt: new Date() },
    { id: 'g2', tenantId: 'B', code: 'B-99', balanceCents: 9900, initialCents: 9900, currency: 'USD', expiresAt: null, recipientContact: 'lan@x.com', recipientName: 'Lan', createdAt: new Date() },
  ];
  const where = (rows: Row[], w: Row) => rows.filter((r) => r.tenantId === w.tenantId);
  type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const prisma = {
    tenant: { findFirst: jest.fn(async ({ where: w }: Row) => (['A', 'B'].includes(w.id) ? { id: w.id, slug: w.id.toLowerCase() } : null)) },
    customer: {
      findFirst: jest.fn(async ({ where: w }: Row) => customers.find((c) => c.id === w.id && c.tenantId === w.tenantId) ?? null),
      findMany: jest.fn(async ({ where: w }: Row) => where(customers, w).filter((c) =>
        w.id?.in ? w.id.in.includes(c.id) : w.email ? (c.email ?? '').toLowerCase() === w.email.equals.toLowerCase() : w.phone ? (c.phone ?? '').replace(/\D/g, '').endsWith(w.phone.endsWith) : false)),
      count: jest.fn(async () => 0),
    },
    giftCard: { findMany: jest.fn(async ({ where: w }: Row) => where(cards, w)) },
    loyaltyTransaction: { findMany: jest.fn(async () => []) },
    notification: { findMany: jest.fn(async () => []) },
    setting: { findUnique: jest.fn(async () => null) },
  };
  const settings = { getLoyaltySettings: jest.fn(async () => ({ enabled: true, pointsPerDollar: 1, redeemPoints: 100, redeemValueCents: 500 })) };
  const campaigns = { getForTenant: jest.fn(async () => ({})) };
  const referral = { getForTenant: jest.fn(async () => ({ enabled: false })), ensureLinkForCustomer: jest.fn(async () => null) };
  const svc = new CustomerAccountService(prisma as never, settings as never, {} as never, referral as never, campaigns as never, {} as never, {} as never);
  const ownerA = { role: 'SALON_ADMIN', tenantId: 'A', id: 'u1' } as never;

  it('adds up every profile of the same person at this salon, and only this salon', async () => {
    const w = await svc.adminWallet(ownerA, 'a1');
    expect(w.points.points).toBe(50); // 30 + 20, never salon B's 999
    expect(w.linkedProfiles).toBe(2);
    expect(w.giftCards.map((g) => g.code)).toEqual(['A-50']); // B's card to the same email never shows
  });

  it("salon A cannot open salon B's client", async () => {
    await expect(svc.adminWallet(ownerA, 'b1')).rejects.toThrow();
  });
});

describe('rt468 — an upsell is about the service picked, never another one', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { tradeUpsell, serviceFamily } = require('./customer-account');
  const sv = [
    { id: 'm', name: 'Manicure', priceCents: 2000 },
    { id: 'gm', name: 'Gel Manicure', priceCents: 3500 },
    { id: 'p', name: 'Spa Pedicure', priceCents: 4500 },
    { id: 'dp', name: 'Deluxe Spa Pedicure', priceCents: 6000 },
    { id: 'art', name: 'Nail Art (per nail)', priceCents: 500 },
    { id: 'fr', name: 'French Tip', priceCents: 1000 },
    { id: 'pf', name: 'Paraffin Wax', priceCents: 1000 },
    { id: 'x', name: 'Full Set Acrylic', priceCents: 5500 },
    { id: 'bw', name: 'Eyebrow Wax', priceCents: 1500 },
    { id: 'lw', name: 'Lip Wax', priceCents: 800 },
    { id: 's60', name: 'Swedish Massage 60 min', priceCents: 7000 },
    { id: 's90', name: 'Swedish Massage 90 min', priceCents: 9500 },
    { id: 'hs', name: 'Hot Stone add-on', priceCents: 1500 },
    { id: 'fa', name: 'Facial', priceCents: 8000 },
    { id: 'mk', name: 'Collagen Mask', priceCents: 2000 },
    { id: 'cb', name: 'Combo (P+M)', priceCents: 4000 },
  ];
  const r = tradeUpsell(sv);
  const all = (id: string) => [r.upgrades[id], ...(r.extras[id] ?? [])].filter(Boolean);
  it('upgrades to the better version of the same service', () => {
    expect(r.upgrades.m).toBe('gm');
    expect(r.upgrades.p).toBe('dp');
    expect(r.upgrades.s60).toBe('s90');
  });
  it('adds only extras done on that service', () => {
    expect(r.extras.x).toEqual(['art', 'fr']);
    expect(r.extras.p[0]).toBe('pf');
    expect(r.extras.s60).toEqual(['hs']);
    expect(r.extras.fa).toEqual(['mk']);
  });
  it('never crosses to a different service', () => {
    expect(all('m')).not.toContain('p');      // manicure never → pedicure
    expect(all('p')).not.toContain('m');
    expect(all('p')).not.toContain('mk');     // a face mask is not a pedicure extra
    expect(all('bw')).not.toContain('lw');    // brow wax never → lip wax
    expect(all('x')).not.toContain('pf');     // acrylic set → art, not paraffin
    expect(all('cb')).not.toContain('m');
    expect(r.upgrades.x).toBeUndefined();     // nothing of the same kind above it
  });
  it('knows the families in Vietnamese too', () => {
    expect(serviceFamily('Sơn gel tay')).toBe('manicure');
    expect(serviceFamily('Chăm sóc chân')).toBe('pedicure');
    expect(serviceFamily('Nối mi volume')).toBe('lash-set');
  });
});

describe('rt486 — the contacts a merge kept still open the same client', () => {
  const rows = [
    { id: 'c1', tenantId: 'A', firstName: 'Mai', phone: '+10865542803', email: 'mai@x.com', otherContacts: ['p:232456789'] },
    { id: 'c9', tenantId: 'B', firstName: 'X', phone: '+11232456789', email: null, otherContacts: ['p:232456789'] },
  ];
  type W = { tenantId: string; otherContacts?: { has?: string; hasSome?: string[] }; email?: { equals: string }; phone?: { endsWith: string }; id?: { in: string[] } };
  const pick = (where: W) => rows.filter((r) => r.tenantId === where.tenantId
    && (!where.otherContacts || (where.otherContacts.has ? r.otherContacts.includes(where.otherContacts.has) : (where.otherContacts.hasSome ?? []).some((k) => r.otherContacts.includes(k))))
    && (!where.email || (r.email ?? '').toLowerCase() === where.email.equals.toLowerCase())
    && (!where.phone || (r.phone ?? '').endsWith(where.phone.endsWith))
    && (!where.id || where.id.in.includes(r.id)));
  const prisma = {
    customer: {
      findFirst: jest.fn(async ({ where }: { where: W }) => pick(where)[0] ?? null),
      findMany: jest.fn(async ({ where }: { where: W }) => pick(where)),
    },
    notification: { findMany: jest.fn(async () => []) },
  };
  const svc = new CustomerAccountService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const find = (svc as unknown as { findCustomer: (t: string, tz: string, c: unknown) => Promise<{ id: string } | null> }).findCustomer.bind(svc);
  const same = (svc as unknown as { samePerson: (t: string, c: unknown) => Promise<{ ids: string[] }> }).samePerson.bind(svc);

  it('signs in with the old number the merged profile carries, at this salon only', async () => {
    await expect(find('A', 'UTC', { kind: 'phone', value: '(123) 245-6789' })).resolves.toMatchObject({ id: 'c1' });
    await expect(find('C', 'UTC', { kind: 'phone', value: '(123) 245-6789' })).resolves.toBeNull();
  });

  it("joins profiles through a carried contact without reaching another salon's", async () => {
    const p = await same('A', rows[0]);
    expect(p.ids).toContain('c1');
    expect(p.ids).not.toContain('c9');
  });
});
