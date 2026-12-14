/**
 * rt416 — the SEO report every salon gets: built from that salon's own data,
 * never claiming work nobody did, never showing one salon's numbers to another.
 */
import { type Facts } from './ai-answers';
import { type State, cleanGa4, cleanGscSite, cleanLogItem, cleanMark, cleanReportSettings, ga4Data, googleProblem, gscData, keywordRows, logSummary, mergeLog, plainText, posts, projectDays, sitePostsFrom, allPosts, standardLog, statusCounts, totals } from './seo-report';
import { SeoReportService } from './seo-report.service';

type Row = Record<string, any>;
const art = (o: Row): Row => ({ id: 'a1', status: 'published', topic: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert', scheduledAt: '2026-12-10T16:00:00Z', publishedAt: '2026-12-10T16:05:00Z', wpUrl: 'https://site.example/gel', content: { kind: 'long', category: 'Gel', words: 2100 }, ...o });
const plan = [{ id: 'k1', keyword: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert', category: 'Gel', status: 'used' as const, articleId: 'a1' }, { id: 'k2', keyword: 'pedicure Gilbert', title: 'Pedicure Guide', category: 'Pedicure', status: 'used' as const, articleId: 'a2' }, { id: 'k3', keyword: 'dip powder', title: 'Dip Powder', category: 'Gel', status: 'todo' as const, articleId: null }];
const state = (o: Partial<State> = {}): State => ({
  today: '2026-12-14', siteState: 'ok', siteUrl: 'https://site.example', pluginVersion: '1.8.1', postingOn: true, perWeek: 7, auto: false, plan, planMadeAt: '2026-12-01T03:00:00Z',
  articles: [art({}), art({ id: 'a2', status: 'draft', topic: 'pedicure Gilbert', title: 'Pedicure Guide', publishedAt: null, wpUrl: null }), art({ id: 'a3', topic: 'Pedicure', title: 'Short one', publishedAt: '2026-11-01T10:00:00Z', content: { intro: 'x' } })] as never,
  googleProfile: true, rating: 4.8, ratingCount: 120, bookingUrl: 'https://lumiobooking.com/x', gsc: false, ga4: false, gscSet: false, ga4Set: false, ...o,
});

describe('rt416 settings', () => {
  it('a Search Console property and a GA4 id are accepted only in Google’s own shapes', () => {
    expect(cleanGscSite('sc-domain:Example.com')).toBe('sc-domain:example.com');
    expect(cleanGscSite('https://example.com')).toBe('https://example.com/');
    expect(cleanGscSite('http://example.com/')).toBeNull();
    expect(cleanGscSite('https://example.com/path?x=1')).toBeNull();
    expect(cleanGa4('properties/566282442')).toBe('566282442');
    expect(cleanGa4('G-34VABC')).toBeNull();
  });
  it('junk settings fall back to nothing; a log line needs a name and a known status', () => {
    expect(cleanReportSettings({ token: 'short', gscSite: 'x', log: [{ item: '' }, { item: 'Bing Places', status: 'nope', group: 'offpage', date: '2026-12-02' }] })).toMatchObject({ token: null, gscSite: null, log: [{ item: 'Bing Places', status: 'todo', group: 'offpage', month: '2026-12' }] });
    expect(cleanLogItem({ item: 'X', status: 'done' }, '2026-12-14')).toMatchObject({ status: 'done', date: '2026-12-14', month: '2026-12' });
    expect(cleanLogItem({ detail: 'no name' }, '2026-12-14')).toBeNull();
  });
});

describe('rt416 what was published', () => {
  it('posts are the published ones, newest first, with words and category', () => {
    const p = posts(state().articles);
    expect(p.map((x) => x.id)).toEqual(['a1', 'a3']);
    expect(p[0]).toMatchObject({ date: '2026-12-10', words: 2100, category: 'Gel', long: true });
    expect(p[1]).toMatchObject({ words: 0, long: false });
  });
  it('totals count only what is live; the weekly chart has eight weeks with zeros', () => {
    const t = totals(state());
    expect(t).toMatchObject({ posts: 2, words: 2100, longPosts: 1, keywords: 3, keywordsPublished: 1, keywordsLeft: 1, posts30: 1, avgWords: 2100, lastPost: '2026-12-10' });
    expect(t.perWeek).toHaveLength(8);
    expect(t.perWeek[7]).toEqual({ week: '2026-12-14', posts: 0 });
    expect(t.perWeek[6]).toEqual({ week: '2026-12-07', posts: 1 });
    expect(totals(state({ articles: [], plan: [] }))).toMatchObject({ posts: 0, words: 0, avgWords: 0, lastPost: null });
  });
  it('each keyword says where it stands; a link only once it is published', () => {
    const k = keywordRows(plan, state().articles);
    expect(k.map((x) => x.status)).toEqual(['published', 'draft', 'waiting']);
    expect(k[0].url).toBe('https://site.example/gel');
    expect(k[1].url).toBeNull();
  });
});

describe('rt419 the standard checklist is the work plan, and it never ticks itself', () => {
  const by = (st: State, marks = {}) => Object.fromEntries(standardLog(st, marks).map((x) => [x.id, x]));
  it('every salon gets the same lines, in the three groups of the agency’s report', () => {
    const log = standardLog(state());
    expect(log.length).toBeGreaterThanOrEqual(24);
    expect(new Set(log.map((x) => x.group))).toEqual(new Set(['tech', 'onpage', 'offpage']));
    expect(log.every((x) => x.std)).toBe(true);
    expect(log.map((x) => x.item)).toEqual(expect.arrayContaining(['Xác minh Google Search Console', 'Nghiên cứu từ khóa & lịch nội dung', 'Đăng bài tự động theo lịch', 'Xây dựng backlink']));
  });
  it('a line Lumio can see is stated from the data and locked', () => {
    const l = by(state());
    expect(l['s-site']).toMatchObject({ status: 'done', locked: true });
    expect(l['s-plan']).toMatchObject({ status: 'done', date: '2026-12-01', detail: '3 từ khóa chính, 2 cụm chủ đề' });
    expect(l['s-daily']).toMatchObject({ status: 'running', detail: '1 bài/ngày, duyệt trước khi đăng' });
    expect(l['s-gbp']).toMatchObject({ status: 'done', locked: true });
    const fresh = by(state({ siteState: 'no_key', pluginVersion: null, plan: [], articles: [], postingOn: false, googleProfile: false }));
    expect(Object.values(fresh).filter((x) => x.status === 'done' || x.status === 'running')).toHaveLength(0);
    expect(fresh['s-site'].status).toBe('client');
    expect(fresh['s-daily'].status).toBe('todo');
  });
  it('a line Lumio cannot see starts "Chưa làm" and takes the owner’s mark; a locked line ignores a mark', () => {
    expect(by(state())['s-bing']).toMatchObject({ status: 'todo', locked: false });
    const marked = by(state(), { 's-bing': { status: 'done', detail: 'Nhập site từ GSC', date: '2026-11-30' }, 's-site': { status: 'todo', detail: '', date: null } });
    expect(marked['s-bing']).toMatchObject({ status: 'done', date: '2026-11-30', month: '2026-11' });
    expect(marked['s-site'].status).toBe('done');
    // Search Console verified by hand but not shared with Lumio: the owner may say so; once Lumio reads it, the data speaks
    expect(by(state(), { 's-gsc': { status: 'done', detail: '', date: '2026-11-30' } })['s-gsc']).toMatchObject({ status: 'done', locked: false });
    expect(by(state({ gsc: true }))['s-gsc']).toMatchObject({ status: 'done', locked: true });
    expect(cleanMark({ status: 'nope' }, '2026-12-14')).toBeNull();
    expect(cleanMark({ status: 'todo', date: '2026-12-01' }, '2026-12-14')).toEqual({ status: 'todo', detail: '', date: null });
  });
  it('extra hand-written lines join it; the summary counts per month and group; statuses are counted', () => {
    const manual = [cleanLogItem({ item: 'Xoá cache LiteSpeed', group: 'tech', status: 'done', date: '2026-11-30' }, '2026-12-14')!];
    const log = mergeLog(standardLog(state()), manual);
    expect(log[0].month >= log[log.length - 1].month).toBe(true);
    expect(logSummary(log).find((x) => x.month === '2026-11' && x.group === 'tech')!.done).toBeGreaterThanOrEqual(1);
    const c = statusCounts(log);
    expect(c.done + c.running + c.doing + c.todo + c.client).toBe(log.length);
  });
});

describe('rt419 every keyword has its expected publishing day', () => {
  it('the next free publishing days, in order, skipping days already taken; none when the schedule is off', () => {
    const mwf = [true, false, true, false, true, false, false];
    expect(projectDays(true, mwf, '2026-12-14', new Set(['2026-12-16']), 3)).toEqual(['2026-12-18', '2026-12-21', '2026-12-23']);
    expect(projectDays(true, Array(7).fill(true), '2026-12-14', new Set(), 2)).toEqual(['2026-12-15', '2026-12-16']);
    expect(projectDays(false, mwf, '2026-12-14', new Set(), 3)).toEqual([]);
    expect(projectDays(true, Array(7).fill(false), '2026-12-14', new Set(), 3)).toEqual([]);
  });
  it('a keyword not scheduled yet shows its projected day; scheduled and published ones show their own', () => {
    const k = keywordRows(plan, state().articles, ['2026-12-20']);
    expect(k.map((x) => x.date)).toEqual(['2026-12-10', '2026-12-10', '2026-12-20']);
    expect(keywordRows(plan, state().articles)[2].date).toBeNull();
  });
});

describe('rt416 Google’s answers', () => {
  it('Search Console rows become totals, queries and days; nothing → zeros, not NaN', () => {
    const g = gscData({ rows: [{ keys: ['vườn tùng akita'], clicks: 1, impressions: 5, ctr: 0.2, position: 1.8 }] }, { rows: [{ keys: ['2026-12-02'], clicks: 0, impressions: 2, position: 4 }, { keys: ['2026-12-01'], clicks: 1, impressions: 6, position: 2 }] });
    expect(g).toMatchObject({ clicks: 1, impressions: 8, ctr: 0.125, position: 2.5 });
    expect(g.days.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(g.queries[0]).toMatchObject({ query: 'vườn tùng akita', position: 1.8 });
    expect(gscData(null, {})).toMatchObject({ clicks: 0, impressions: 0, ctr: 0, position: 0, queries: [], days: [] });
  });
  it('GA4 rows become pages and totals', () => {
    const g = ga4Data({ rows: [{ dimensionValues: [{ value: '/' }], metricValues: [{ value: '33' }, { value: '51' }] }] }, { rows: [{ metricValues: [{ value: '45' }, { value: '80' }, { value: '30' }] }] });
    expect(g).toEqual({ sessions: 45, views: 80, users: 30, pages: [{ path: '/', sessions: 33, views: 51 }], days: [] });
    expect(ga4Data({}, {}, { rows: [{ dimensionValues: [{ value: '20261202' }], metricValues: [{ value: '4' }, { value: '9' }] }, { dimensionValues: [{ value: 'bad' }], metricValues: [] }] }).days).toEqual([{ date: '2026-12-02', sessions: 4, views: 9 }]);
  });
  it('a refusal is explained in the owner’s words with the email to add', () => {
    expect(googleProblem(403, 'gsc', 'lumio@x.iam.gserviceaccount.com')).toContain('lumio@x.iam.gserviceaccount.com');
    expect(googleProblem(403, 'ga4', null)).toContain('Người xem');
    expect(googleProblem(0, 'gsc', null)).toContain('chưa cài');
  });
});

function harness() {
  const t: Record<string, Row[]> = { setting: [], apiKey: [{ id: 'k1', tenantId: 't1', status: 'ACTIVE' }], siteArticle: [{ ...art({}), tenantId: 't1' }, { ...art({ id: 'b1', title: 'Other salon post', wpUrl: 'https://other.example/p' }), tenantId: 't2' }] };
  const audits: Row[] = [];
  const match = (r: Row, w: Row = {}) => Object.entries(w).every(([k, v]) => {
    if (k === 'value' && v && typeof v === 'object' && 'path' in (v as Row)) return (r.value ?? {})[(v as Row).path[0]] === (v as Row).equals;
    if (v && typeof v === 'object' && 'not' in (v as Row)) return r[k] !== (v as Row).not;
    return (r[k] ?? null) === (v ?? null);
  });
  const model = (name: string) => ({
    findFirst: async ({ where }: Row = {}) => t[name].find((r) => match(r, where)) ?? null,
    findMany: async ({ where }: Row = {}) => t[name].filter((r) => match(r, where)),
    upsert: async ({ where, update, create }: Row) => { const w = where.tenantId_key; const hit = t[name].find((r) => r.tenantId === w.tenantId && r.key === w.key); if (hit) { Object.assign(hit, update); return hit; } t[name].push({ ...create }); return create; },
  });
  const prisma: Row = { tenant: { findUnique: async ({ where }: Row) => ({ name: where.id === 't1' ? 'Lumio Salon' : 'Other Nails', timezone: 'UTC' }) } };
  for (const k of Object.keys(t)) prisma[k] = model(k);
  const facts = { salon: 'x', googleConnected: false, rating: null, ratingCount: null, bookingUrl: 'https://lumiobooking.com/x' } as unknown as Facts;
  const svc: Row = new SeoReportService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never, { factsOf: async () => facts } as never);
  const calls: string[] = [];
  svc.googlePost = async (_scope: string, url: string) => { calls.push(url); return { ok: false, status: 403 }; };
  const user = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role, email: 'o@x.co' });
  return { t, svc, audits, user, calls };
}

describe('rt416 one salon’s report, one salon’s link', () => {
  it('the owner sees only their own salon’s posts', async () => {
    const h = harness();
    const v = await h.svc.view(h.user('t1'));
    expect(v.salon).toBe('Lumio Salon');
    expect(v.posts.map((p: Row) => p.title)).toEqual(['Gel Manicure in Gilbert']);
    expect(v.log.filter((x: Row) => x.std).length).toBeGreaterThanOrEqual(24);
    expect(h.calls).toHaveLength(0); // Google is not asked until the salon gave a property
  });
  it('the link is minted by the owner, opens that salon’s report without ids or settings, and dies when turned off', async () => {
    const h = harness();
    await expect(h.svc.link(h.user('t1', 'MANAGER'), true)).rejects.toThrow();
    const { linkToken } = await h.svc.link(h.user('t1'), true);
    expect(linkToken).toMatch(/^[a-f0-9]{40}$/);
    const pub = await h.svc.publicReport(linkToken);
    expect(pub.salon).toBe('Lumio Salon');
    expect(pub.posts[0].id).toBeUndefined();
    expect(pub.settings).toBeUndefined();
    expect(pub.googleEmail).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain('Other salon post');
    await expect(h.svc.publicReport('0'.repeat(40))).rejects.toThrow();
    await expect(h.svc.publicReport("x' OR 1=1")).rejects.toThrow();
    const second = await h.svc.link(h.user('t1'), true);
    await expect(h.svc.publicReport(linkToken)).rejects.toThrow(); // a new link kills the old one
    await h.svc.link(h.user('t1'), false);
    await expect(h.svc.publicReport(second.linkToken)).rejects.toThrow();
    expect(h.audits.map((a) => a.action)).toEqual(['seo_report.link_created', 'seo_report.link_created', 'seo_report.link_revoked']);
    expect(h.audits.every((a) => a.tenantId === 't1')).toBe(true);
  });
  it('Google is asked with the salon’s own property, a refusal is shown as a reason and cached', async () => {
    const h = harness();
    await expect(h.svc.saveSettings(h.user('t1'), { gscSite: 'example.com' })).rejects.toThrow(/Search Console/);
    await expect(h.svc.saveSettings(h.user('t1', 'MANAGER'), { gscSite: 'sc-domain:example.com' })).rejects.toThrow();
    const v = await h.svc.saveSettings(h.user('t1'), { gscSite: 'sc-domain:example.com', ga4Property: '566282442' });
    expect(h.calls.some((u) => u.includes(encodeURIComponent('sc-domain:example.com')))).toBe(true);
    expect(h.calls.some((u) => u.includes('properties/566282442:runReport'))).toBe(true);
    expect(v.google).toMatchObject({ gsc: null, ga4: null, gscSet: true, ga4Set: true });
    expect(v.google.gscError).toContain('Search Console');
    const n = h.calls.length;
    await h.svc.view(h.user('t1'));
    expect(h.calls.length).toBe(n); // cached
    await h.svc.view(h.user('t2'));
    expect(h.calls.length).toBe(n); // the other salon gave no property: nothing asked for it
  });
  it('a checklist line is marked by the owner, for that salon only; a line Lumio checks itself cannot be marked', async () => {
    const h = harness();
    await expect(h.svc.setStd(h.user('t1', 'MANAGER'), 's-bing', { status: 'done' })).rejects.toThrow();
    await expect(h.svc.setStd(h.user('t1'), 's-site', { status: 'done' })).rejects.toThrow(/tự kiểm tra/);
    await expect(h.svc.setStd(h.user('t1'), 's-nope', { status: 'done' })).rejects.toThrow();
    await expect(h.svc.setStd(h.user('t1'), 's-bing', { status: 'finished' })).rejects.toThrow(/trạng thái/);
    const v = await h.svc.setStd(h.user('t1'), 's-bing', { status: 'done' });
    expect(v.log.find((x: Row) => x.id === 's-bing').status).toBe('done');
    expect((await h.svc.view(h.user('t2'))).log.find((x: Row) => x.id === 's-bing').status).toBe('todo');
    expect(h.audits.some((a) => a.action === 'seo_report.checklist_marked' && a.tenantId === 't1')).toBe(true);
  });
  it('the work log is the owner’s to write, per salon', async () => {
    const h = harness();
    await expect(h.svc.addLog(h.user('t1', 'MANAGER'), { item: 'x' })).rejects.toThrow();
    await expect(h.svc.addLog(h.user('t1'), { detail: 'no name' })).rejects.toThrow();
    const v = await h.svc.addLog(h.user('t1'), { item: 'Bing Places', group: 'offpage', status: 'doing' });
    const line = v.log.find((x: Row) => x.item === 'Bing Places');
    expect(line).toMatchObject({ status: 'doing', group: 'offpage' });
    expect((await h.svc.view(h.user('t2'))).log.some((x: Row) => x.item === 'Bing Places')).toBe(false);
    await expect(h.svc.setLog(h.user('t2'), line.id, { status: 'done' })).rejects.toThrow();
    const done = await h.svc.setLog(h.user('t1'), line.id, { status: 'done' });
    expect(done.log.find((x: Row) => x.item === 'Bing Places').status).toBe('done');
    const gone = await h.svc.setLog(h.user('t1'), line.id, { remove: true });
    expect(gone.log.some((x: Row) => x.item === 'Bing Places')).toBe(false);
  });
});

describe('rt420 every post on the website, as WordPress lists it', () => {
  const wp = [
    { date: '2026-12-10T07:40:00', link: 'https://site.example/gel/', title: { rendered: 'Gel Manicure &#8211; Gilbert &amp; more' }, content: { rendered: '<p>one two three</p><script>x()</script><h2>four</h2>' }, categories: [3] },
    { date: '2026-08-31T10:00:00', link: 'https://www.site.example/old-post/', title: { rendered: 'Old <b>post</b>' }, content: { rendered: '<p>a b</p>' }, categories: [9] },
    { date: '2026-08-30T10:00:00', link: 'https://evil.example/x/', title: { rendered: 'Not ours' }, content: { rendered: 'x' }, categories: [] },
    { date: 'nope', link: 'https://site.example/y/', title: { rendered: 'No date' } },
    { date: '2026-08-29T10:00:00', link: 'http://site.example/insecure/', title: { rendered: 'http' } },
  ];
  it('reads only real posts of that host: text decoded, tags and scripts dropped, words counted, category named', () => {
    const p = sitePostsFrom(wp, [{ id: 3, name: 'Ch&#259;m s&oacute;c' }, { id: 9, name: 'Gel' }], 'site.example');
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ date: '2026-12-10', title: 'Gel Manicure – Gilbert & more', words: 4, url: 'https://site.example/gel/' });
    expect(p[1]).toMatchObject({ title: 'Old post', category: 'Gel', words: 2 });
    expect(sitePostsFrom('junk', null, 'site.example')).toEqual([]);
    expect(plainText('<img src=x onerror=alert(1)>Hi')).toBe('Hi');
  });
  it('each post is Lumio’s or one that was there before; without the site’s list only Lumio’s are shown', () => {
    const mine = posts(state().articles);
    const all = allPosts(mine, sitePostsFrom(wp, [], 'site.example'));
    expect(all.find((x) => x.url === 'https://site.example/gel/')).toMatchObject({ kind: 'lumio', long: true });
    expect(all.find((x) => x.title === 'Old post')).toMatchObject({ kind: 'existing' });
    const extra = [...mine, { ...mine[0], id: 'zz', url: 'https://site.example/just-published/', title: 'Just published' }];
    expect(allPosts(extra, sitePostsFrom(wp, [], 'site.example')).some((x) => x.title === 'Just published' && x.kind === 'lumio')).toBe(true); // not in the site's list yet, still counted
    expect(allPosts(mine, null).every((x) => x.kind === 'lumio')).toBe(true);
    const t = totals(state({ sitePosts: sitePostsFrom(wp, [], 'site.example') }));
    expect(t).toMatchObject({ sitePosts: 2, existingPosts: 1, posts: 2 });
    expect(totals(state())).toMatchObject({ sitePosts: null, existingPosts: null, siteWords: null });
  });
  it('the service reads the site’s list for that salon only, through a public https address, and caches it', async () => {
    const h = harness();
    h.t.setting.push({ tenantId: 't1', key: 'site_articles_site', value: { siteUrl: 'https://site.example', version: '1.8.1', seenAt: new Date().toISOString() } });
    h.t.setting.push({ tenantId: 't2', key: 'site_articles_site', value: { siteUrl: 'http://10.0.0.5', seenAt: new Date().toISOString() } });
    const asked: string[] = [];
    h.svc.wpGet = async (url: string) => { asked.push(url); return url.includes('/posts') ? wp : [{ id: 3, name: 'Gel' }]; };
    const v = await h.svc.view(h.user('t1'));
    expect(asked.every((u) => u.startsWith('https://site.example/wp-json/wp/v2/'))).toBe(true);
    expect(v.totals.sitePosts).toBe(2);
    expect(v.posts.some((p: Row) => p.kind === 'existing' && p.title === 'Old post')).toBe(true);
    const n = asked.length;
    await h.svc.view(h.user('t1'));
    expect(asked.length).toBe(n);
    const other = await h.svc.view(h.user('t2'));
    expect(asked.length).toBe(n); // a private address is never fetched
    expect(other.totals.sitePosts).toBeNull();
    expect(JSON.stringify(other.posts)).not.toContain('Old post');
  });
});
