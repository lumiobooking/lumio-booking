/**
 * rt413 — articles for the salon's own WordPress site: on the owner's days,
 * from the salon's facts, approved by the owner, collected by that salon's
 * plugin with that salon's key.
 */
import { type Facts } from './ai-answers';
import { DEFAULT_SETTINGS, articleChecks, articleOk, cleanSettings, pickImages, pickTopic, renderHtml, slotDays, slugOf, templateArticle, weekdayOf } from './site-articles';
import { SiteArticlesService } from './site-articles.service';
import { addDaysToKey } from '../common/salon-time';

type Row = Record<string, any>;
const day = (d: number, closed = false) => ({ day: d, closed, open: '09:00', close: '19:00' });
const facts = (salon = 'Lumio Salon'): Facts => ({
  salon, food: false, address: '123 Main St, Gilbert, AZ 85234', phone: '(480) 555-0142', bookingUrl: 'https://lumiobooking.com/lumio-salon', currency: 'USD',
  services: [{ name: 'Gel Manicure', priceCents: 3500, durationMinutes: 45 }, { name: 'Pedicure', priceCents: 4000, durationMinutes: 50 }, { name: 'Dip Powder', priceCents: 4500, priceFrom: true, durationMinutes: 60 }],
  hours: [day(0, true), day(1), day(2), day(3), day(4), day(5), day(6)], selfCancel: true, cancelNoticeHours: 24, rating: 4.8, ratingCount: 120, googleConnected: true,
});

describe('rt413 the schedule', () => {
  it('weekday is Monday-first', () => { expect(weekdayOf('2026-12-14')).toBe(0); expect(weekdayOf('2026-12-20')).toBe(6); });
  it('only the owner’s days, in order', () => {
    expect(slotDays(DEFAULT_SETTINGS, '2026-12-14', addDaysToKey, 8)).toEqual(['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-21']);
    expect(slotDays({ ...DEFAULT_SETTINGS, days: Array(7).fill(true) }, '2026-12-14', addDaysToKey, 2)).toHaveLength(3);
    expect(slotDays({ ...DEFAULT_SETTINGS, days: Array(7).fill(false) }, '2026-12-14', addDaysToKey, 8)).toEqual([]);
  });
  it('settings: junk falls back, nothing is on by default', () => {
    expect(cleanSettings({ on: 'yes', days: [1, 2], hour: '25:00', lang: 'fr', auto: 1 })).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ on: true, days: [true, true, true, true, true, true, true], hour: '18:00', lang: 'vi', auto: true })).toMatchObject({ on: true, hour: '18:00', lang: 'vi', auto: true });
    expect(DEFAULT_SETTINGS.on).toBe(false);
  });
  it('topics take turns: an unwritten service first, then the one written longest ago', () => {
    const s = facts().services;
    expect(pickTopic(s, [])).toBe('Gel Manicure');
    expect(pickTopic(s, ['Gel Manicure'])).toBe('Pedicure');
    expect(pickTopic(s, ['Gel Manicure', 'Pedicure', 'Dip Powder', 'Gel Manicure'])).toBe('Pedicure');
    expect(pickTopic([], [])).toBeNull();
  });
});

describe('rt413 the article is made of the salon’s facts', () => {
  it('title, description and every answer come from the menu and the profile', () => {
    const a = templateArticle(facts(), 'gel manicure', 'en')!;
    expect(a.title).toBe('Gel Manicure in Gilbert: Price, Duration and Booking');
    expect(a.title.length).toBeLessThanOrEqual(60);
    expect(a.metaDescription.length).toBeLessThanOrEqual(155);
    expect(a.slug).toBe('gel-manicure-in-gilbert-price-duration-and-booking');
    expect(a.content.intro).toContain('is $35 and takes about 45 minutes');
    expect(a.content.qa.map((x) => x.a).join(' ')).toContain('https://lumiobooking.com/lumio-salon');
    expect(articleOk(a, facts())).toBe(true);
  });
  it('Vietnamese keeps the same numbers', () => {
    const a = templateArticle(facts(), 'Pedicure', 'vi')!;
    expect(a.content.intro).toContain('có giá $40 và làm trong khoảng 50 phút');
    expect(articleOk(a, facts())).toBe(true);
    expect(slugOf('Móng gel tại Gilbert: giá')).toBe('mong-gel-tai-gilbert-gia');
  });
  it('no article for a service the salon does not have, or when there is too little to say', () => {
    expect(templateArticle(facts(), 'Botox', 'en')).toBeNull();
    expect(templateArticle({ ...facts(), address: '', bookingUrl: null, phone: '', selfCancel: false, services: [{ name: 'Gel Manicure', priceCents: 0, durationMinutes: 45 }] }, 'Gel Manicure', 'en')).toBeNull();
  });
  it('an article whose price no longer matches the menu is not ok', () => {
    const a = templateArticle(facts(), 'Gel Manicure', 'en')!;
    const moved = { ...facts(), services: [{ name: 'Gel Manicure', priceCents: 3800, durationMinutes: 45 }] };
    expect(articleOk(a, moved)).toBe(false);
    expect(articleOk({ ...a, content: { ...a.content, intro: 'The best gel manicure in Arizona, 20% off this week.' } }, facts())).toBe(false);
  });
  it('the checks are counted from the article itself', () => {
    const a = templateArticle(facts(), 'Gel Manicure', 'en')!;
    const c = articleChecks(a, facts());
    expect(c[0]).toMatchObject({ ok: true, label: 'Tiêu đề 52 ký tự (nên dưới 60)' });
    expect(c.find((x) => /ảnh/.test(x.label))?.ok).toBe(false); // no photo yet
    a.content.images = [{ url: 'https://cdn.example.com/a.jpg', alt: 'Red gel manicure at Lumio Salon, Gilbert' }];
    expect(articleChecks(a, facts()).every((x) => x.ok)).toBe(true);
  });
  it('the post body is escaped text, the salon’s own photos and the booking link', () => {
    const a = templateArticle(facts('Lumio <b>Salon</b>'), 'Gel Manicure', 'en')!;
    a.content.images = [{ url: 'https://cdn.example.com/a.jpg', alt: 'a' }, { url: 'javascript:alert(1)', alt: 'x' }, { url: 'https://cdn.example.com/b.jpg', alt: '"><script>' }];
    const html = renderHtml(a, facts('Lumio <b>Salon</b>'), 'en');
    expect(html).not.toMatch(/<script|<b>|javascript:/);
    expect(html).toContain('&lt;b&gt;Salon&lt;/b&gt;');
    expect(html).toContain('<img src="https://cdn.example.com/b.jpg" alt="&quot;&gt;&lt;script&gt;"');
    expect(html).toContain('<a href="https://lumiobooking.com/lumio-salon">');
  });
  it('photos: the service’s own pictures first, never a face without consent', () => {
    const got = pickImages([
      { url: 'https://c.example.com/1.jpg', subject: 'storefront', quality: 9 }, { url: 'https://c.example.com/2.jpg', subject: 'red gel manicure', quality: 5 },
      { url: 'https://c.example.com/3.jpg', subject: 'gel manicure close up', quality: 8, flags: ['face'], faceOk: false }, { url: 'http://insecure/4.jpg', subject: 'gel manicure', quality: 9 },
    ], 'Gel Manicure', 'Lumio Salon', 'Gilbert');
    expect(got.map((g) => g.url)).toEqual(['https://c.example.com/2.jpg', 'https://c.example.com/1.jpg']);
    expect(got[0].alt).toBe('red gel manicure at Lumio Salon, Gilbert');
  });
});

function harness() {
  const t: Record<string, Row[]> = { siteArticle: [], setting: [], apiKey: [{ id: 'k1', tenantId: 't1', status: 'ACTIVE' }], autopilotAsset: [{ tenantId: 't1', mediaType: 'photo', status: 'ready', url: 'https://cdn.example.com/t1.jpg', subject: 'gel manicure', quality: 8 }] };
  const audits: Row[] = [];
  const test = (v: unknown, c: unknown): boolean => {
    if (c && typeof c === 'object' && !(c instanceof Date)) {
      const o = c as Row;
      const n = (x: unknown) => new Date(x as never).getTime();
      if ('in' in o) return o.in.includes(v);
      if ('not' in o) return v !== o.not;
      return (!('gte' in o) || n(v) >= n(o.gte)) && (!('gt' in o) || n(v) > n(o.gt)) && (!('lt' in o) || n(v) < n(o.lt)) && (!('lte' in o) || n(v) <= n(o.lte));
    }
    return (v instanceof Date && c instanceof Date) ? v.getTime() === c.getTime() : (v ?? null) === (c ?? null);
  };
  const match = (r: Row, w: Row = {}) => Object.entries(w).every(([k, v]) => test(r[k], v));
  const model = (name: string) => ({
    create: async ({ data }: Row) => { const r = { id: `${name}-${t[name].length + 1}`, createdAt: new Date(), ...data }; t[name].push(r); return r; },
    findFirst: async ({ where }: Row = {}) => t[name].find((r) => match(r, where)) ?? null,
    findMany: async ({ where }: Row = {}) => t[name].filter((r) => match(r, where)).sort((a, b) => new Date(a.scheduledAt ?? 0).getTime() - new Date(b.scheduledAt ?? 0).getTime()),
    count: async ({ where }: Row = {}) => t[name].filter((r) => match(r, where)).length,
    updateMany: async ({ where, data }: Row) => { const hit = t[name].filter((r) => match(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    upsert: async ({ where, update, create }: Row) => { const w = where.tenantId_key; const hit = t[name].find((r) => r.tenantId === w.tenantId && r.key === w.key); if (hit) { Object.assign(hit, update); return hit; } t[name].push({ ...create }); return create; },
  });
  const prisma: Row = { tenant: { findUnique: async () => ({ timezone: 'UTC' }) } };
  for (const k of Object.keys(t)) prisma[k] = model(k);
  const state = { facts: { t1: facts('Lumio Salon'), t2: { ...facts('Other Nails'), bookingUrl: 'https://lumiobooking.com/other-nails' } } as Record<string, Facts> };
  const svc: Row = new SiteArticlesService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never, { factsOf: async (id: string) => state.facts[id] } as never);
  svc.askIntro = async () => null;
  svc.ping = async () => 'sent';
  const user = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role, email: 'o@x.co' });
  return { t, svc, audits, user, state };
}
const MON = new Date('2026-12-14T08:00:00Z'); // a Monday, an hour before the 09:00 slot
// The service reads the clock itself on a screen call: every test in this file runs at that same Monday morning,
// so the suite does not change its mind after 09:00 UTC or on a later day.
beforeAll(() => { jest.useFakeTimers({ advanceTimers: true }).setSystemTime(MON); });
afterAll(() => { jest.useRealTimers(); });

describe('rt413 planning and writing', () => {
  it('off by default: nothing is planned', async () => {
    const h = harness();
    expect(await h.svc.planTenant('t1', MON)).toEqual({ planned: 0, written: 0 });
    expect(h.t.siteArticle).toHaveLength(0);
  });
  it('slots on the owner’s days, the near ones written and waiting for the owner', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true });
    const r = await h.svc.planTenant('t1', MON);
    expect(r).toEqual({ planned: 0, written: 0 }); // saveSettings → view already planned
    const rows = h.t.siteArticle.filter((x) => x.tenantId === 't1');
    expect(rows.map((x) => x.status)).toEqual(expect.arrayContaining(['draft', 'planned']));
    expect(rows.every((x) => [0, 2, 4].includes(weekdayOf(new Date(x.scheduledAt).toISOString().slice(0, 10))))).toBe(true);
    expect(new Set(rows.map((x) => x.topic)).size).toBe(rows.length > 3 ? 3 : rows.length);
    const draft = rows.find((x) => x.status === 'draft')!;
    expect(draft).toMatchObject({ approvedAt: null, writtenBy: 'template' });
    expect(draft.content.images[0].url).toBe('https://cdn.example.com/t1.jpg');
    expect(await h.svc.planTenant('t1', MON)).toEqual({ planned: 0, written: 0 }); // idempotent
  });
  it('"Tự đăng" approves what the machine writes; the owner’s "Viết bài mới" still waits for the owner', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true, auto: true });
    expect(h.t.siteArticle.filter((x) => x.status === 'approved').length).toBeGreaterThan(0);
    const mine = await h.svc.writeNow(h.user('t1'), { topic: 'Dip Powder' });
    expect(mine.status).toBe('draft');
  });
  it('changing the days moves or removes slots that are only planned; a written article stays', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true });
    const written = h.t.siteArticle.filter((x) => x.status === 'draft').map((x) => x.id);
    await h.svc.saveSettings(h.user('t1'), { days: [false, true, false, false, false, false, false] });
    for (const id of written) expect(h.t.siteArticle.find((x) => x.id === id)?.status).toBe('draft');
    expect(h.t.siteArticle.filter((x) => x.status === 'planned').every((x) => weekdayOf(new Date(x.scheduledAt).toISOString().slice(0, 10)) === 1)).toBe(true);
  });
});

describe('rt413 the owner’s hand, one salon at a time', () => {
  const ready = async () => { const h = harness(); await h.svc.saveSettings(h.user('t1'), { on: true }); return { h, id: h.t.siteArticle.find((x) => x.status === 'draft')!.id as string }; };
  it('only the owner changes settings or approves', async () => {
    const { h, id } = await ready();
    await expect(h.svc.saveSettings(h.user('t1', 'STAFF'), { on: false })).rejects.toThrow(/chủ tiệm/);
    await expect(h.svc.approve(h.user('t1', 'STAFF'), id)).rejects.toThrow(/chủ tiệm/);
  });
  it('another salon’s article does not exist for this caller', async () => {
    const { h, id } = await ready();
    await expect(h.svc.get(h.user('t2'), id)).rejects.toThrow(/Không tìm thấy/);
    await expect(h.svc.approve(h.user('t2'), id)).rejects.toThrow(/Không tìm thấy/);
    await expect(h.svc.drop(h.user('t2'), id)).rejects.toThrow(/Không tìm thấy/);
    expect((await h.svc.view(h.user('t2'))).days.every((d: Row) => d.items.length === 0)).toBe(true);
  });
  it('an edit outside the facts is refused; a good edit returns the article to waiting', async () => {
    const { h, id } = await ready();
    await h.svc.approve(h.user('t1'), id);
    await expect(h.svc.edit(h.user('t1'), id, { intro: 'Gel Manicure at Lumio Salon is $19 today only.' })).rejects.toThrow(/không khớp/);
    const e = await h.svc.edit(h.user('t1'), id, { intro: 'Gel Manicure at Lumio Salon in Gilbert is $35. Book online any day.' });
    expect(e.status).toBe('draft');
    expect(e.intro).toMatch(/any day/);
  });
  it('the preview carries the checks and the post body', async () => {
    const { h, id } = await ready();
    const g = await h.svc.get(h.user('t1'), id);
    expect(g.html).toContain('<h2>');
    expect(g.checks.length).toBe(7);
  });
});

describe('rt413 the plugin collects only its own salon’s approved, due articles', () => {
  it('nothing before approval, nothing before its time, never another salon’s', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true });
    const row = h.t.siteArticle.find((x) => x.status === 'draft')!;
    expect((await h.svc.due('t1')).articles).toEqual([]);
    await h.svc.approve(h.user('t1'), row.id);
    expect((await h.svc.due('t1')).articles).toEqual([]); // its slot is still ahead
    row.scheduledAt = new Date(Date.now() - 60_000);
    expect((await h.svc.due('t2')).articles).toEqual([]);
    const due = (await h.svc.due('t1')).articles;
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ id: row.id, title: row.title });
    expect(due[0].html).toContain('Lumio Salon');
    expect(h.t.setting.find((s) => s.key === 'site_articles_site' && s.tenantId === 't1')?.value.seenAt).toBeTruthy();
  });
  it('a result is recorded for the key’s salon only', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true });
    const row = h.t.siteArticle.find((x) => x.status === 'draft')!;
    await h.svc.approve(h.user('t1'), row.id, true);
    await expect(h.svc.result('t2', row.id, { ok: true, postId: 5, url: 'https://evil.example.com/x' })).rejects.toThrow();
    await h.svc.result('t1', row.id, { ok: true, postId: '42', url: 'https://lumiosalon.com/blog/gel-manicure' });
    expect(row).toMatchObject({ status: 'published', wpPostId: '42', wpUrl: 'https://lumiosalon.com/blog/gel-manicure' });
    expect(h.audits.some((a) => a.action === 'site_articles.published' && a.tenantId === 't1')).toBe(true);
  });
  it('a price that changed after approval sends the article back to the owner instead of out', async () => {
    const h = harness();
    await h.svc.saveSettings(h.user('t1'), { on: true });
    const row = h.t.siteArticle.find((x) => x.status === 'draft')!;
    await h.svc.approve(h.user('t1'), row.id, true);
    h.state.facts.t1 = { ...h.state.facts.t1, services: h.state.facts.t1.services.map((s) => ({ ...s, priceCents: s.priceCents + 500 })) };
    expect((await h.svc.due('t1')).articles).toEqual([]);
    expect(row.status).toBe('draft');
    expect(row.lastError).toMatch(/đã đổi/);
  });
  it('hello stores the site address and version, nothing else; a bad address is not kept', async () => {
    const h = harness();
    await h.svc.hello('t1', { siteUrl: 'https://lumiosalon.com/', version: '1.8.0', secret: 'x' });
    expect(h.t.setting.find((s) => s.key === 'site_articles_site')?.value).toMatchObject({ siteUrl: 'https://lumiosalon.com', version: '1.8.0' });
    await h.svc.hello('t1', { siteUrl: 'http://10.0.0.5/wp', version: '1.8.0' });
    expect(h.t.setting.find((s) => s.key === 'site_articles_site')?.value.siteUrl).toBeNull();
  });
});
