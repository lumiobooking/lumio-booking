/**
 * The daily Google feed reads each salon under its own id, lists only live
 * salons, and keeps the ones the lint refuses out of the files.
 */
jest.mock('@prisma/client', () => {
  const actual = jest.requireActual('@prisma/client');
  return { ...actual, TenantStatus: actual.TenantStatus ?? { ACTIVE: 'ACTIVE', SUSPENDED: 'SUSPENDED', CANCELLED: 'CANCELLED' } };
});
import { GoogleBookService, listingNameOf, sameBusinessName } from './google-book.service';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const TENANTS: Row[] = [
  { id: 't-good', name: 'Lux Nail Spa', slug: 'lux-nail-spa', status: 'ACTIVE', contactPhone: '+15125551234', timezone: 'America/Chicago', market: 'US', deletedAt: null },
  { id: 't-caps', name: 'MT. HAWTHORN NAIL SPA', slug: 'mt-hawthorn', status: 'ACTIVE', contactPhone: null, timezone: 'Australia/Perth', market: 'AU', deletedAt: null },
  { id: 't-pho', name: 'Pho Express', slug: 'pho', status: 'ACTIVE', contactPhone: null, timezone: 'America/Chicago', market: 'US', deletedAt: null, businessType: 'RESTAURANT' },
  { id: 't-gone', name: 'Closed Salon', slug: 'closed', status: 'SUSPENDED', contactPhone: null, timezone: 'UTC', market: 'US', deletedAt: null },
];
const SERVICES: Record<string, Row[]> = {
  't-good': [{ id: 's1', name: 'Gel Manicure', description: null, priceCents: 3500, durationMinutes: 40, isActive: true, category: { name: 'Manicure' } }],
  't-caps': [{ id: 's2', name: 'PEDICURE DELUXE', description: null, priceCents: 4500, durationMinutes: 50, isActive: true, category: null }],
};

function build() {
  const seen: { table: string; where: Row }[] = [];
  const prisma: Row = {
    tenant: {
      findMany: async ({ where }: Row) => { seen.push({ table: 'tenant', where }); return TENANTS.filter((t) => t.status === where.status && t.deletedAt === null).map((t) => ({ id: t.id })); },
      findFirst: async ({ where }: Row) => TENANTS.find((t) => t.id === where.id) ?? null,
    },
    setting: { findUnique: async () => null, upsert: async () => ({}) },
    service: { findMany: async ({ where }: Row) => { seen.push({ table: 'service', where }); return SERVICES[where.tenantId] ?? []; } },
  };
  const settings = {
    getCompanyExtra: async () => ({ address: '1 Main St, Austin, TX', website: '' }),
    getBookingRules: async () => ({ currency: 'USD', selfCancelEnabled: true, selfCancelNoticeHours: 24 }),
    getDepositSettings: async () => ({ enabled: false, scope: 'all' }),
  };
  const google = {
    getSettings: async (tenantId: string) => ({ connected: tenantId !== 't-gone', locationId: 'locations/1', locationTitle: tenantId === 't-good' ? 'Lux Nail Spa' : 'Mt Hawthorn Nail Spa' }),
    fetchProfile: async (tenantId: string) => ({ title: tenantId === 't-caps' ? null : 'Lux Nail Spa', website: 'https://lux.example', phone: '+15125551234', lat: 30.2, lng: -97.7, address: { country: 'US', locality: 'Austin', region: 'TX', postalCode: '78701', street: '1 Main St' }, placeId: 'p', mapsUri: null, fetchedAt: new Date().toISOString() }),
  };
  const audits: Row[] = [];
  const svc = new GoogleBookService(prisma as never, settings as never, google as never, { log: async (a: Row) => { audits.push(a); } } as never);
  return { svc, seen, audits };
}

describe('the Google feed, salon by salon', () => {
  it('lists live salons only, reads each under its own id, and holds back the one the lint refuses', async () => {
    const { svc, seen } = build();
    const board = await svc.readiness();
    expect(board.map((r) => `${r.id}:${r.status}`)).toEqual(['t-good:ready', 't-caps:fix', 't-pho:off']);
    expect(board[1].issues.map((i) => i.code)).toEqual(expect.arrayContaining(['name_caps', 'svc_caps_fixed']));
    // Every service read carried the salon's own tenantId; the suspended salon was never read.
    const svcReads = seen.filter((x) => x.table === 'service');
    expect(svcReads.map((x) => x.where.tenantId).sort()).toEqual(['t-caps', 't-good', 't-pho']);
    const { files, ready, held } = await svc.buildFeeds(new Date('2026-10-16T03:10:00Z'));
    expect(ready).toEqual(['t-good']);
    expect(held).toEqual(['t-caps']);
    const entity = JSON.parse(files.find((f) => f.name.startsWith('entity_') && !f.name.includes('filesetdesc'))!.body);
    expect(entity.data.map((e: Row) => e.entity_id)).toEqual(['t-good']);
    expect(entity.data[0].location.address.postal_code).toBe('78701');
    const services = JSON.parse(files.find((f) => f.name.startsWith('service_') && !f.name.includes('filesetdesc'))!.body);
    expect(services.data).toHaveLength(1);
    expect(services.data[0].action_link[0].url).toMatch(/\/lux-nail-spa\/gbp\?service=s1$/);
  });

  it('a listing shouted on Maps is sent in Title Case', () => {
    expect(listingNameOf('MT. HAWTHORN NAIL SPA')).toBe('Mt. Hawthorn Nail Spa');
    expect(listingNameOf('Lux Nail Spa')).toBe('Lux Nail Spa');
    expect(listingNameOf(null)).toBeNull();
  });

  it('same business by name: identical short names match, a listing of another salon does not', () => {
    expect(sameBusinessName('T U Nails', 'T U Nails')).toBe(true);
    expect(sameBusinessName('QNAILSPA 1', 'Q Nail Spa 1')).toBe(true);
    expect(sameBusinessName('QNAILSPA 1', "Brandon's Nails")).toBe(false);
    expect(sameBusinessName('Nail & Spa at Alamo Ranch - Nail Salon San Antonio Tx', 'Alamo Ranch - Nail Salon')).toBe(true);
  });

  it('without SFTP credentials the run builds and reports, never throws', async () => {
    const { svc } = build();
    delete process.env.RWG_SFTP_HOST;
    const r = await svc.runDaily(new Date('2026-10-16T03:10:00Z'));
    expect(r.ready).toBe(1);
    expect(r.held).toBe(1);
    expect(r.uploaded).toBe(false);
    expect(r.error).toMatch(/^SFTP chưa cấu hình \(thiếu RWG_SFTP_HOST/);
    expect(svc.getLastRun()).toEqual(r);
  });

  it('production run also copies the files to the sandbox user; a sandbox failure keeps the production upload', async () => {
    const { svc } = build();
    const saved = { ...process.env };
    Object.assign(process.env, { RWG_SFTP_HOST: 'partnerupload.google.com', RWG_SFTP_USER: 'feeds-prod', RWG_SFTP_KEY: '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----', RWG_SANDBOX_SFTP_USER: 'feeds-sbx' });
    delete process.env.RWG_SANDBOX; delete process.env.NEXT_PUBLIC_RWG_SANDBOX;
    const users: string[] = [];
    (svc as unknown as { sftpUpload: unknown }).sftpUpload = async (c: { user: string }) => { users.push(c.user); if (c.user === 'feeds-sbx') throw new Error('sandbox down'); };
    const r = await svc.runDaily(new Date('2026-11-16T03:10:00Z'), { links: false });
    process.env = saved;
    expect(users).toEqual(['feeds-prod', 'feeds-sbx']);
    expect(r.uploaded).toBe(true);
    expect(r.error).toBeUndefined();
    expect(r.mirror).toEqual({ user: 'feeds-sbx', uploaded: false, error: 'sandbox down' });
  });

  it('no salon ready: the nightly run uploads nothing; only an explicit withdraw sends empty feeds', async () => {
    const { svc } = build();
    delete process.env.RWG_SFTP_HOST;
    (svc as unknown as { buildFeeds: unknown }).buildFeeds = async () => ({ files: [{ name: 'entity_1.json', body: '{"data":[]}' }], ready: [], held: ['t-x'] });
    const nightly = await svc.runDaily(new Date('2026-11-07T03:10:00Z'), { links: false });
    expect(nightly.error).toBe('no salon ready');
    expect(nightly.withdrawn).toBeUndefined();
    const out = await svc.runDaily(new Date('2026-11-07T03:10:00Z'), { links: false, withdraw: true });
    expect(out.withdrawn).toBe(true);
    expect(out.error).toMatch(/^SFTP chưa cấu hình/); // it went on to the upload step
  });

  it('a salon switched off keeps its Book link at night; only a person, for that salon, takes it off', async () => {
    const { svc } = build();
    const calls: boolean[] = [];
    const g = (svc as unknown as { google: Row }).google;
    g.syncBookingActionLink = async (_t: string, _u: string, _h: string[], want: boolean) => { calls.push(want); return { others: 0 }; };
    const s = svc as unknown as Row;
    s.inspect = async () => ({ tenant: { slug: 'amys' }, lint: { status: 'off', issues: [{ code: 'disabled' }] } });
    s.bookingLinkState = async () => ({ state: 'linked', uri: 'https://lumiobooking.com/amys/gbp', at: '2026-11-06T03:00:00Z' });
    const night = await svc.syncBookingLink('t-amy');
    expect(night.state).toBe('linked'); // left as it was
    expect(calls).toEqual([]); // nothing removed
    const byHand = await svc.syncBookingLink('t-amy', 'u-agency');
    expect(byHand.state).toBe('removed');
    expect(calls).toEqual([false]);
  });

  it('rt543: a person can take Lumio\'s link off a switched-off salon even if it was never recorded as linked', async () => {
    const { svc } = build();
    const calls: boolean[] = [];
    let steps: string[] = ['delete'];
    const g = (svc as unknown as { google: Row }).google;
    g.syncBookingActionLink = async (_t: string, _u: string, _h: string[], want: boolean) => { calls.push(want); return { others: 1, steps }; };
    const s = svc as unknown as Row;
    s.inspect = async () => ({ tenant: { slug: 'pedi' }, lint: { status: 'off', issues: [{ code: 'disabled' }] } });
    s.bookingLinkState = async () => ({ state: 'skipped', uri: null, at: '2026-12-20T03:00:00Z' });
    const night = await svc.syncBookingLink('t-pedi');
    expect(calls).toEqual([]); // the nightly run still never removes
    expect(night.state).toBe('skipped');
    const byHand = await svc.syncBookingLink('t-pedi', 'u-agency');
    expect(calls).toEqual([false]);
    expect(byHand.state).toBe('removed');
    steps = [];
    const nothing = await svc.syncBookingLink('t-pedi', 'u-agency');
    expect(nothing.state).toBe('skipped');
    expect(nothing.reason).toMatch(/chỉ tắt được/);
  });

  it('fixing a shouted name is audited and touches only that salon', async () => {
    const { svc, audits } = build();
    // The mock has no tenant.update: give it one that records the id.
    const updated: Row[] = [];
    (svc as unknown as { prisma: Row }).prisma.tenant.update = async (a: Row) => { updated.push(a); return {}; };
    await expect(svc.fixName('t-caps', 'u1')).resolves.toEqual({ name: 'Mt. Hawthorn Nail Spa' });
    expect(updated[0].where).toEqual({ id: 't-caps' });
    expect(audits[0].action).toBe('google_book.name_fixed');
  });
});
