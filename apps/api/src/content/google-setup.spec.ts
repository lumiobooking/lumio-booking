/**
 * rt423 — Google, connected by Lumio: verification code → verify → Search Console → sitemap → GA4,
 * only for the salon's own site, with nothing printed on a site that is not that salon's.
 */
import { EMPTY_SETUP, agencyAccount, cleanSetup, due, nextStep, pluginReady, propertiesOf, siteKey, sitemapFor, streamFor, tokenFrom } from './google-setup';
import { GoogleSetupService } from './google-setup.service';
import { SETUP_KEY } from './google-setup';
import { SITE_STATE_KEY } from './site-articles';
import { SEO_REPORT_KEY } from './seo-report';

type Row = Record<string, any>;
const A = 'tenant-a', B = 'tenant-b';

describe('google setup rules', () => {
  it('reads the code out of the meta tag Google returns and refuses anything else', () => {
    expect(tokenFrom('<meta name="google-site-verification" content="abcDEF_123-xyz456" />')).toBe('abcDEF_123-xyz456');
    expect(tokenFrom('<script>alert(1)</script>')).toBeNull();
    expect(tokenFrom('"><script>')).toBeNull();
  });
  it('keys a site as https with a trailing slash, and refuses http', () => {
    expect(siteKey('https://nail.com')).toBe('https://nail.com/');
    expect(siteKey('https://nail.com/blog/')).toBe('https://nail.com/blog/');
    expect(siteKey('http://nail.com')).toBeNull();
  });
  it('needs plugin 1.8.2 or later', () => {
    expect(pluginReady('1.8.1')).toBe(false);
    expect(pluginReady('1.8.2')).toBe(true);
    expect(pluginReady('1.9.0')).toBe(true);
    expect(pluginReady(null)).toBe(false);
  });
  it('only takes a sitemap on the same site', () => {
    expect(sitemapFor('https://a.com/', 'https://a.com/sitemap_index.xml')).toBe('https://a.com/sitemap_index.xml');
    expect(sitemapFor('https://a.com/', 'https://evil.com/s.xml')).toBe('https://a.com/wp-sitemap.xml');
  });
  it('finds the agency account by name, or an id given by the server', () => {
    const sums = { accountSummaries: [{ account: 'accounts/111', displayName: 'A-L Wellness YYC' }, { account: 'accounts/222', displayName: 'Lumio Agency – Khách hàng' }] };
    expect(agencyAccount(sums)).toBe('222');
    expect(agencyAccount(sums, '999999')).toBe('999999');
    expect(agencyAccount({ accountSummaries: [] })).toBeNull();
  });
  it('matches a GA4 web stream by host', () => {
    expect(streamFor({ dataStreams: [{ type: 'WEB_DATA_STREAM', webStreamData: { defaultUri: 'https://www.nail.com', measurementId: 'G-ABC123' } }] }, 'https://nail.com/')).toBe('G-ABC123');
    expect(streamFor({ dataStreams: [{ type: 'WEB_DATA_STREAM', webStreamData: { defaultUri: 'https://other.com' } }] }, 'https://nail.com/')).toBeNull();
    expect(propertiesOf({ accountSummaries: [{ account: 'accounts/1', propertySummaries: [{ property: 'properties/123456' }, { property: 'bad' }] }] })).toEqual([{ id: '123456', account: 'accounts/1' }]);
  });
  it('walks the steps in order and waits for the code to be printed', () => {
    const s = { ...EMPTY_SETUP };
    expect(nextStep(s, null, '1.8.2', null, false)).toBe('site');
    expect(nextStep(s, 'https://a.com/', '1.8.1', null, false)).toBe('plugin');
    expect(nextStep(s, 'https://a.com/', '1.8.2', null, false)).toBe('token');
    const t = { ...s, token: 'abcdefghijkl' };
    expect(nextStep(t, 'https://a.com/', '1.8.2', null, false)).toBe('wait_tag');
    expect(nextStep(t, 'https://a.com/', '1.8.2', 'abcdefghijkl', false)).toBe('verify');
    const v = { ...t, verifiedAt: '2026-12-01T00:00:00Z', gscAt: '2026-12-01T00:00:00Z', sitemapAt: '2026-12-01T00:00:00Z' };
    expect(nextStep(cleanSetup(v), 'https://a.com/', '1.8.2', null, true)).toBe('done');
  });
  it('waits after a refusal and stops after many', () => {
    expect(due({ ...EMPTY_SETUP, lastTryAt: new Date().toISOString(), tries: 1 })).toBe(false);
    expect(due({ ...EMPTY_SETUP, lastTryAt: new Date(Date.now() - 60 * 60_000).toISOString(), tries: 1 })).toBe(true);
    expect(due({ ...EMPTY_SETUP, tries: 24 })).toBe(false);
  });
});

function setup(googleAnswers: (method: string, url: string, body?: Row) => Row | { status: number }) {
  const t: Row[] = [];
  const prisma: Row = {
    setting: {
      findFirst: async ({ where }: Row) => t.find((r) => r.tenantId === where.tenantId && r.key === where.key) ?? null,
      findMany: async ({ where }: Row) => t.filter((r) => r.key === where.key),
      upsert: async ({ where, update, create }: Row) => { const w = where.tenantId_key; const hit = t.find((r) => r.tenantId === w.tenantId && r.key === w.key); if (hit) { Object.assign(hit, update); return hit; } t.push({ ...create }); return create; },
    },
    tenant: { findUnique: async ({ where }: Row) => ({ name: where.id === A ? 'Nail A' : 'Nail B', timezone: 'America/Edmonton', market: where.id === A ? 'CA' : 'VN' }) },
  };
  const audits: Row[] = [];
  const calls: { method: string; url: string; body?: Row }[] = [];
  const svc = new GoogleSetupService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never);
  (svc as Row).google = async (method: string, url: string, body?: Row) => {
    calls.push({ method, url, body });
    const r = googleAnswers(method, url, body);
    return 'status' in r && typeof r.status === 'number' ? { ok: false, status: r.status, message: 'no' } : { ok: true, json: r };
  };
  const put = (tenantId: string, key: string, value: unknown) => { t.push({ tenantId, key, value }); };
  return { svc, t, calls, audits, put, get: (tenantId: string, key: string) => t.find((r) => r.tenantId === tenantId && r.key === key)?.value };
}

const fine = (method: string, url: string): Row => {
  if (url.includes('/siteVerification/v1/token')) return { token: '<meta name="google-site-verification" content="CODE_aaaaaaaaaa" />' };
  if (url.includes('accountSummaries')) return { accountSummaries: [{ account: 'accounts/222', displayName: 'Lumio Agency – Khách hàng', propertySummaries: [] }] };
  if (method === 'POST' && url.endsWith('/v1beta/properties')) return { name: 'properties/5550001' };
  if (url.includes('/dataStreams') && method === 'POST') return { webStreamData: { measurementId: 'G-NEW1234' } };
  return {};
};

describe('GoogleSetupService', () => {
  it('goes from nothing to connected, printing only checked values', async () => {
    const x = setup(fine);
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://nail-a.com', version: '1.8.2', seenAt: new Date().toISOString() });
    await x.svc.run(A);
    expect(await x.svc.forPlugin(A)).toEqual({ verify: 'CODE_aaaaaaaaaa', ga4: null });
    // the site now reports the code it prints
    x.get(A, SITE_STATE_KEY).googleVerify = 'CODE_aaaaaaaaaa';
    const s = await x.svc.run(A);
    expect(s.verifiedAt && s.gscAt && s.sitemapAt).toBeTruthy();
    expect(s.ga4Mode).toBe('created');
    expect(await x.svc.forPlugin(A)).toEqual({ verify: 'CODE_aaaaaaaaaa', ga4: 'G-NEW1234' });
    expect(x.get(A, SEO_REPORT_KEY)).toMatchObject({ gscSite: 'https://nail-a.com/', ga4Property: '5550001' });
    expect(x.calls.find((c) => c.url.endsWith('/v1beta/properties'))?.body).toMatchObject({ parent: 'accounts/222', timeZone: 'America/Edmonton', currencyCode: 'CAD' });
    expect(x.audits.some((a) => a.tenantId === A && a.action === 'google_setup.progress')).toBe(true);
  });

  it('uses the GA4 the site already has and prints no tag for it', async () => {
    const x = setup((m, u) => {
      if (u.includes('accountSummaries')) return { accountSummaries: [{ account: 'accounts/111', displayName: 'Nail A', propertySummaries: [{ property: 'properties/7770001' }] }] };
      if (u.includes('/properties/7770001/dataStreams')) return { dataStreams: [{ type: 'WEB_DATA_STREAM', webStreamData: { defaultUri: 'https://www.nail-a.com', measurementId: 'G-OLD999' } }] };
      return fine(m, u);
    });
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://nail-a.com', version: '1.8.2', seenAt: new Date().toISOString(), googleVerify: 'CODE_aaaaaaaaaa' });
    x.put(A, SETUP_KEY, { ...EMPTY_SETUP, site: 'https://nail-a.com/', token: 'CODE_aaaaaaaaaa' });
    const s = await x.svc.run(A);
    expect(s.ga4Mode).toBe('matched');
    expect(s.ga4Property).toBe('7770001');
    expect((await x.svc.forPlugin(A)).ga4).toBeNull();
    expect(x.calls.some((c) => c.url.endsWith('/v1beta/properties') && c.method === 'POST')).toBe(false);
  });

  it('stops at a refusal, says why, and waits before trying again', async () => {
    const x = setup((m, u) => (u.includes('webResource') ? { status: 400 } : fine(m, u)));
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://nail-a.com', version: '1.8.2', seenAt: new Date().toISOString(), googleVerify: 'CODE_aaaaaaaaaa' });
    x.put(A, SETUP_KEY, { ...EMPTY_SETUP, site: 'https://nail-a.com/', token: 'CODE_aaaaaaaaaa' });
    const s = await x.svc.run(A);
    expect(s.verifiedAt).toBeNull();
    expect(s.lastError).toMatch(/mã xác minh/);
    const n = x.calls.length;
    await x.svc.run(A);
    expect(x.calls.length).toBe(n);
  });

  it('does nothing for a site on an old plugin', async () => {
    const x = setup(fine);
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://nail-a.com', version: '1.8.1', seenAt: new Date().toISOString() });
    await x.svc.run(A);
    expect(x.calls).toHaveLength(0);
  });

  it('never hands one salon another salon\'s code or tag', async () => {
    const x = setup(fine);
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://nail-a.com', version: '1.8.2', seenAt: new Date().toISOString(), googleVerify: 'CODE_aaaaaaaaaa' });
    x.put(A, SETUP_KEY, { ...EMPTY_SETUP, site: 'https://nail-a.com/', token: 'CODE_aaaaaaaaaa', verifiedAt: '2026-12-01T00:00:00Z', gscAt: '2026-12-01T00:00:00Z', sitemapAt: '2026-12-01T00:00:00Z', ga4Property: '5550001', measurementId: 'G-NEW1234', ga4Mode: 'created' });
    x.put(B, SITE_STATE_KEY, { siteUrl: 'https://nail-b.com', version: '1.8.2', seenAt: new Date().toISOString() });
    expect(await x.svc.forPlugin(B)).toEqual({ verify: null, ga4: null });
    await x.svc.run(B);
    expect(x.get(A, SETUP_KEY).token).toBe('CODE_aaaaaaaaaa');
    expect(x.get(B, SETUP_KEY).site).toBe('https://nail-b.com/');
    expect(x.calls.every((c) => !JSON.stringify(c).includes('nail-a.com'))).toBe(true);
  });

  it('starts over when the salon\'s key moves to a different site', async () => {
    const x = setup(fine);
    x.put(A, SITE_STATE_KEY, { siteUrl: 'https://new-site.com', version: '1.8.2', seenAt: new Date().toISOString() });
    x.put(A, SETUP_KEY, { ...EMPTY_SETUP, site: 'https://old-site.com/', token: 'CODE_oldoldoldold', verifiedAt: 'x', ga4Mode: 'created', measurementId: 'G-OLD1111', ga4Property: '1234567' });
    expect(await x.svc.forPlugin(A)).toEqual({ verify: null, ga4: null });
  });

  it('only the owner or Lumio can run it by hand', async () => {
    const x = setup(fine);
    await expect(x.svc.runNow({ userId: 'u', role: 'STAFF', tenantId: A } as never)).rejects.toThrow();
  });
});
