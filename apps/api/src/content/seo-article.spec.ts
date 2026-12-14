/**
 * rt415 — a month of keywords and a long article per keyword, like the
 * agency's own daily SEO routine: nothing in it the business did not say,
 * stock pictures credited, one salon never sees another's plan.
 */
import { type Facts } from './ai-answers';
import { cleanIndustry, coveredPhrases, industryClusters, pickPhrases, EMPTY_BRIEF, EMPTY_PLAN, type LongArticle, briefReady, cleanBrief, cleanLong, longPrompt, planPrompt, cleanPlan, longChecks, longProblems, nextKeyword, renderLong, stockImage, wordCount } from './seo-article';
import { SiteArticlesService } from './site-articles.service';

type Row = Record<string, any>;
const day = (d: number, closed = false) => ({ day: d, closed, open: '09:00', close: '19:00' });
const facts = (salon = 'Lumio Salon'): Facts => ({
  salon, food: false, address: '123 Main St, Gilbert, AZ 85234', phone: '(480) 555-0142', bookingUrl: 'https://lumiobooking.com/lumio-salon', currency: 'USD',
  services: [{ name: 'Gel Manicure', priceCents: 3500, durationMinutes: 45 }, { name: 'Pedicure', priceCents: 4000, durationMinutes: 50 }, { name: 'Dip Powder', priceCents: 4500, priceFrom: true, durationMinutes: 60 }],
  hours: [day(0, true), day(1), day(2), day(3), day(4), day(5), day(6)], selfCancel: true, cancelNoticeHours: 24, rating: 4.8, ratingCount: 120, googleConnected: true,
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


const para = (n: number) => Array(n).fill('A gel manicure is a polish cured under a lamp so it stays glossy for a long time.').join(' ');
const raw = (over: Row = {}) => ({
  seoTitle: 'Gel Manicure in Gilbert: Cost, Time and Care', meta: 'How much a gel manicure costs in Gilbert, how long the appointment takes, how to look after it at home and how to book a visit online today.',
  intro: 'A gel manicure in Gilbert costs $35 at Lumio Salon and takes about 45 minutes.',
  sections: Array.from({ length: 6 }, (_, i) => ({ h: `Section ${i + 1} about gel manicure`, paras: [para(12), para(10)], ...(i === 1 ? { table: { head: ['Service', 'Price'], rows: [['Gel Manicure', '$35'], ['Pedicure', '$40']] } } : {}), ...(i === 2 ? { sub: [{ h: 'Aftercare', paras: [para(4)] }], list: ['Wear gloves', 'Use cuticle oil'] } : {}) })),
  faq: [{ q: 'How long does it take?', a: 'About 45 minutes.' }, { q: 'How much is it?', a: '$35.' }, { q: 'Can I book online?', a: 'Yes, at https://lumiobooking.com/lumio-salon' }, { q: 'Is it safe?', a: 'Yes for most people.' }],
  imageQuery: 'gel manicure hands', ...over,
});
const item = { keyword: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert: What It Costs and How Long It Takes', category: 'Gel' };
const article = (over: Row = {}): LongArticle => cleanLong(raw(over), item)!.article;

describe('rt415 the keyword plan', () => {
  it('drops empty and duplicate keywords, bounds the length, keeps order', () => {
    const p = cleanPlan({ items: [{ keyword: 'Gel manicure Gilbert', title: 'A' }, { keyword: 'gel  manicure gilbert', title: 'B' }, { keyword: '', title: 'C' }, { keyword: 'dip powder', title: '' }, { keyword: 'Sơn gel Quận 1', title: 'Sơn gel ở Quận 1', category: 'Gel', status: 'used', articleId: 'a1' }] });
    expect(p.items.map((i) => i.id)).toEqual(['gel-manicure-gilbert', 'son-gel-quan-1']);
    expect(p.items[1]).toMatchObject({ status: 'used', articleId: 'a1', category: 'Gel' });
    expect(cleanPlan({ items: Array.from({ length: 90 }, (_, i) => ({ keyword: `k ${i}`, title: `t ${i}` })) }).items).toHaveLength(60);
    expect(cleanPlan(null)).toEqual(EMPTY_PLAN);
  });
  it('the next keyword is the first not written yet', () => {
    const p = cleanPlan({ items: [{ keyword: 'a b', title: 'A', status: 'used' }, { keyword: 'c d', title: 'C' }] });
    expect(nextKeyword(p)?.keyword).toBe('c d');
    expect(nextKeyword(EMPTY_PLAN)).toBeNull();
  });
});

describe('rt415 the long article', () => {
  it('is cleaned into sections, a table, sub-headings and FAQ; too thin is not an article', () => {
    const a = article();
    expect(a.title).toBe(item.title);
    expect(a.slug).toBe('gel-manicure-gilbert');
    expect(a.content.sections).toHaveLength(6);
    expect(a.content.sections[1].table?.rows).toHaveLength(2);
    expect(a.content.sections[2].sub?.[0].h).toBe('Aftercare');
    expect(a.content.qa).toHaveLength(4);
    expect(wordCount(a.content)).toBeGreaterThan(1200);
    expect(cleanLong(raw({ sections: [] }), item)).toBeNull();
    expect(cleanLong('nope', item)).toBeNull();
    expect(cleanLong(raw({ seoTitle: 'x'.repeat(80) }), item)!.article.seoTitle.length).toBeLessThanOrEqual(65);
    expect(cleanLong(raw({ meta: 'word '.repeat(60) }), item)!.article.metaDescription.length).toBeLessThanOrEqual(160);
  });
  it('a clean article has no problems and passes its checks', () => {
    const a = article();
    a.content.images = [{ url: 'https://cdn.example.com/t1.jpg', alt: 'gel manicure' }];
    expect(longProblems(a, facts())).toEqual([]);
    expect(longChecks(a, facts()).every((c) => c.ok)).toBe(true);
  });
  it.each([
    ['a price not on the menu', { intro: 'A gel manicure costs $29 here.' }],
    ['a boast', { intro: 'We are the best nail salon in Gilbert.' }],
    ['an offer', { intro: 'Get 20% off your first gel manicure.' }],
    ['an offer in Vietnamese', { intro: 'Đang có khuyến mãi cho khách mới.' }],
    ['a medical claim', { intro: 'Our pedicure cures nail fungus.' }],
    ['somebody else’s link', { intro: 'Read more at https://example.com/nails today.' }],
    ['somebody else’s phone', { intro: 'Call (602) 555-9999 to book a visit.' }],
    ['a đồng price not on the menu', { intro: 'Sơn gel giá 150.000 đ tại tiệm.' }],
  ])('refuses %s', (_n, over) => { expect(longProblems(article(over), facts()).length).toBeGreaterThan(0); });
  it('the salon’s own price, phone and booking link are allowed', () => {
    expect(longProblems(article({ intro: 'Gel manicure is $35. Call (480) 555-0142 or book at https://lumiobooking.com/lumio-salon' }), facts())).toEqual([]);
  });
  it('problems hide in a table cell, a list item, a sub-heading and an FAQ answer too', () => {
    const r = raw();
    r.sections[1].table!.rows[0][1] = '$19';
    expect(longProblems(cleanLong(r, item)!.article, facts())[0].why).toContain('$19');
    expect(longProblems(article({ faq: [{ q: 'Deal?', a: 'Use our coupon.' }] }), facts()).length).toBe(1);
  });
  it('renders escaped HTML: headings, table, FAQ, credited pictures, only https links', () => {
    const a = article({ intro: 'Book <script>alert(1)</script> at https://lumiobooking.com/lumio-salon' });
    a.content.images = [{ url: 'https://cdn.example.com/a.jpg', alt: 'a "quote"' }, { url: 'https://images.pexels.com/photos/1/x.jpeg', alt: 'gel', credit: 'Photo: Ann / Pexels' }, { url: 'javascript:alert(1)', alt: 'bad' }];
    a.content.related = [{ title: 'Dip <b>', url: 'https://site.example/dip' }, { title: 'bad', url: 'http://insecure.example/x' }];
    const html = renderLong(a, facts(), 'en');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<a href="https://lumiobooking.com/lumio-salon">');
    expect((html.match(/<h2>/g) ?? []).length).toBe(6 + 2);
    expect(html).toContain('<table>');
    expect(html).toContain('<figcaption>Photo: Ann / Pexels</figcaption>');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('insecure.example');
    expect(html).toContain('Dip &lt;b&gt;');
    expect(html).toContain('Frequently asked questions');
    expect(renderLong(a, facts(), 'vi')).toContain('Câu hỏi thường gặp');
  });
  it('a stock picture is only from the licensed library, and carries its credit', () => {
    expect(stockImage({ src: { large: 'https://images.pexels.com/photos/1/a.jpeg' }, alt: 'Hands', photographer: 'Ann Lee' }, 'gel manicure')).toMatchObject({ url: 'https://images.pexels.com/photos/1/a.jpeg', credit: expect.stringContaining('Ann Lee') });
    expect(stockImage({ src: { large: 'https://evil.example/a.jpeg' }, photographer: 'x' }, 'k')).toBeNull();
    expect(stockImage({} as never, 'k')).toBeNull();
  });
});

describe('rt415 plan → slot → long article, one salon at a time', () => {
  const NOW = new Date();
  const withPlan = async (h: ReturnType<typeof harness>, tenantId = 't1') => {
    await h.svc.savePlan(h.user(tenantId), { items: [{ keyword: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert: What It Costs', category: 'Gel' }, { keyword: 'pedicure Gilbert', title: 'Pedicure in Gilbert: A Guide', category: 'Pedicure' }] });
    await h.svc.saveSettings(h.user(tenantId), { on: true, days: [true, true, true, true, true, true, true], hour: '09:00', lang: 'en', auto: false });
  };
  it('the owner’s plan is saved for that salon only; a manager cannot change it', async () => {
    const h = harness();
    await withPlan(h);
    expect((await h.svc.view(h.user('t1'))).plan.items).toHaveLength(2);
    expect((await h.svc.view(h.user('t2'))).plan.items).toHaveLength(0);
    await expect(h.svc.savePlan(h.user('t1', 'MANAGER'), { items: [] })).rejects.toThrow();
    await expect(h.svc.savePlan(h.user('t1'), { items: [{ keyword: 'cheap nails', title: 'The best nails, 50% off' }] })).rejects.toThrow(/chưa lưu/);
    expect(h.audits.some((a) => a.action === 'site_articles.plan_saved' && a.tenantId === 't1')).toBe(true);
  });
  it('slots take the plan’s keywords in order and the long article waits for the owner', async () => {
    const h = harness();
    await withPlan(h);
    h.svc.askJson = async () => raw();
    h.svc.stockFor = async () => [];
    // a screen (view) plans the slots but never waits for a long article
    await h.svc.view(h.user('t1'));
    expect(h.t.siteArticle.filter((x) => x.content?.kind === 'long').every((x) => x.status === 'planned')).toBe(true);
    const r = await h.svc.planTenant('t1', NOW);
    const rows = h.t.siteArticle.filter((x) => x.tenantId === 't1');
    expect(rows[0].topic).toBe('gel manicure Gilbert');
    expect(rows[1].topic).toBe('pedicure Gilbert');
    expect(rows[2].content?.kind).toBeUndefined(); // the plan ran out → a short article about a service
    const first = rows[0];
    expect(first).toMatchObject({ status: 'draft', writtenBy: 'ai', slug: 'gel-manicure-gilbert' });
    expect(first.content).toMatchObject({ kind: 'long', category: 'Gel' });
    expect(first.content.words).toBeGreaterThan(1200);
    expect(first.content.images[0].url).toBe('https://cdn.example.com/t1.jpg'); // the salon's own picture first
    expect(r.written).toBe(1); // one long article per salon per sweep
    expect(rows[1].status).toBe('planned');
    const view = await h.svc.view(h.user('t1'));
    expect(view.plan.items.map((i: Row) => i.status)).toEqual(['used', 'used']);
    const got = await h.svc.get(h.user('t1'), first.id);
    expect(got.long).toBe(true);
    expect(got.html).toContain('<h2>');
    expect(got.checks.length).toBeGreaterThan(5);
    await expect(h.svc.get(h.user('t2'), first.id)).rejects.toThrow();
  });
  it('a draft with a price off the menu is asked again once, then refused and never shown', async () => {
    const h = harness();
    await withPlan(h);
    let calls = 0;
    h.svc.askJson = async () => { calls++; return raw({ intro: 'Only $19 today.' }); };
    h.svc.stockFor = async () => [];
    await h.svc.planTenant('t1', NOW);
    const first = h.t.siteArticle.find((x) => x.topic === 'gel manicure Gilbert')!;
    expect(calls).toBe(2);
    expect(first.status).toBe('planned');
    expect(first.title ?? null).toBeNull();
    expect(first.lastError).toMatch(/không được phép/);
    await h.svc.planTenant('t1', NOW);
    await h.svc.planTenant('t1', NOW);
    expect(first.content.tries).toBe(2); // a second sweep tries once more; the third leaves this keyword alone and moves to the next
    expect(calls).toBe(6);
    expect(h.t.siteArticle.find((x) => x.topic === 'pedicure Gilbert')!.content.tries).toBe(1);
  });
  it('no picture of the salon’s → stock pictures, credited; with "Tự đăng" the article is approved by the owner’s standing choice', async () => {
    const h = harness();
    await h.svc.savePlan(h.user('t2'), { items: [{ keyword: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert: What It Costs', category: 'Gel' }] });
    await h.svc.saveSettings(h.user('t2'), { on: true, days: [true, true, true, true, true, true, true], hour: '09:00', lang: 'en', auto: true });
    h.svc.askJson = async () => raw({ intro: 'A gel manicure takes about 45 minutes at Other Nails.', faq: [{ q: 'How long?', a: '45 minutes.' }] });
    let asked = 0;
    h.svc.stockFor = async (_q: string, _k: string, n: number) => { asked = n; return [{ url: 'https://images.pexels.com/photos/1/a.jpeg', alt: 'gel', credit: 'Photo: Ann / Pexels' }]; };
    await h.svc.planTenant('t2', NOW);
    const row = h.t.siteArticle.find((x) => x.tenantId === 't2' && x.content?.kind === 'long')!;
    expect(asked).toBe(3);
    expect(row.status).toBe('approved');
    expect(row.content.images[0].credit).toContain('Pexels');
    expect(h.t.siteArticle.some((x) => x.tenantId === 't1')).toBe(false);
  });
  it('the plugin gets the long article with its SEO title, keyword and category, only when approved and due, only for its salon', async () => {
    const h = harness();
    await withPlan(h);
    h.svc.askJson = async () => raw();
    h.svc.stockFor = async () => [];
    await h.svc.planTenant('t1', NOW);
    const first = h.t.siteArticle.find((x) => x.topic === 'gel manicure Gilbert')!;
    expect((await h.svc.due('t1')).articles).toHaveLength(0);
    await h.svc.approve(h.user('t1'), first.id, true);
    const due = (await h.svc.due('t1')).articles;
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ long: true, keyword: 'gel manicure Gilbert', category: 'Gel', seoTitle: 'Gel Manicure in Gilbert: Cost, Time and Care' });
    expect(due[0].html).toContain('<table>');
    expect((await h.svc.due('t2')).articles).toHaveLength(0);
    // the menu price changes after approval → back to the owner, not out wrong
    h.state.facts.t1 = { ...h.state.facts.t1, services: h.state.facts.t1.services.map((s) => (s.name === 'Gel Manicure' ? { ...s, priceCents: 3800 } : s)) };
    expect((await h.svc.due('t1')).articles).toHaveLength(0);
    expect(first.status).toBe('draft');
  });
  it('the owner’s edit of a long article keeps the rules; "Viết bài mới" starts the next keyword without making the screen wait', async () => {
    const h = harness();
    await withPlan(h);
    h.svc.askJson = async () => raw();
    h.svc.stockFor = async () => [];
    await h.svc.planTenant('t1', NOW);
    const first = h.t.siteArticle.find((x) => x.topic === 'gel manicure Gilbert')!;
    await expect(h.svc.edit(h.user('t1'), first.id, { intro: 'Now 50% off!' })).rejects.toThrow(/Chưa lưu/);
    const e = await h.svc.edit(h.user('t1'), first.id, { title: 'Gel Manicure in Gilbert, Explained', intro: 'A gel manicure is $35 at Lumio Salon.' });
    expect(e.title).toBe('Gel Manicure in Gilbert, Explained');
    expect(first.content.sections).toHaveLength(6);
    await expect(h.svc.edit(h.user('t2'), first.id, { title: 'x' })).rejects.toThrow();
    const h2 = harness();
    await withPlan(h2);
    let resolve: (v: unknown) => void = () => undefined;
    h2.svc.askJson = () => new Promise((r) => { resolve = r; });
    h2.svc.stockFor = async () => [];
    const got = await h2.svc.writeNow(h2.user('t1'), {});
    expect(got).toMatchObject({ long: true, writing: true, status: 'planned', keyword: 'gel manicure Gilbert' });
    resolve(raw());
    await new Promise((r) => setTimeout(r, 20));
    expect((await h2.svc.get(h2.user('t1'), got.id)).status).toBe('draft');
  });
});

describe('rt418 a business that is not a walk-in shop (an agency, a marketing-only client)', () => {
  const brief = { about: 'Lumio Agency runs marketing for Vietnamese-owned nail salons and restaurants in the US, Canada and Australia.', offers: 'Social media management\nGoogle Business Profile\nWebsite and booking\nsocial media management', audience: 'Vietnamese salon owners abroad', area: 'US, Canada, Australia', reach: 'wide', contactUrl: 'https://lumioagency.com/contact' };
  const noMenu = (): Facts => ({ ...facts('Lumio Agency'), services: [], bookingUrl: null });
  it('the description is cleaned: no duplicate offers, only an https contact link, ready only with real content', () => {
    const b = cleanBrief(brief);
    expect(b.offers).toEqual(['Social media management', 'Google Business Profile', 'Website and booking']);
    expect(b).toMatchObject({ reach: 'wide', contactUrl: 'https://lumioagency.com/contact' });
    expect(briefReady(b)).toBe(true);
    expect(briefReady(cleanBrief({ about: 'Agency', offers: ['x'] }))).toBe(false);
    expect(cleanBrief({ contactUrl: 'http://x.com', reach: 'galaxy' })).toMatchObject({ contactUrl: null, reach: 'local' });
    expect(cleanBrief(null)).toEqual(EMPTY_BRIEF);
  });
  it('the plan is asked from the description, with wide reach and no city', () => {
    const p = planPrompt(noMenu(), 'vi', 'Gilbert', cleanBrief(brief));
    expect(p).toContain('Reach: wide');
    expect(p).toContain('Social media management');
    expect(p).not.toContain('City / area');
    expect(p).not.toContain('beauty / personal care salon');
    expect(planPrompt(facts(), 'en', 'Gilbert')).toContain('City / area: Gilbert'); // a salon with a menu is unchanged
  });
  it('the article is asked with the description and a contact link, and ends with "Liên hệ", not "Đặt lịch"', () => {
    const f = { ...noMenu(), bookingUrl: 'https://lumioagency.com/contact' };
    const p = longPrompt(f, item, 'vi', '', (c) => `$${c / 100}`, cleanBrief(brief), true);
    expect(p).toContain('Contact link: https://lumioagency.com/contact');
    expect(p).toContain("About the business (owner's words)");
    const plain = Array.from({ length: 4 }, (_, i) => ({ h: `Phần ${i + 1}`, paras: ['Đăng bài đều đặn giúp khách nhớ tới tiệm.'] }));
    const a = article({ intro: 'Marketing cho tiệm nail cần đều đặn. Liên hệ tại https://lumioagency.com/contact', sections: plain, faq: [{ q: 'Bao lâu thì thấy kết quả?', a: 'Thường sau vài tháng làm đều.' }] });
    expect(longProblems(a, f)).toEqual([]);
    expect(renderLong(a, f, 'vi', true)).toContain('Liên hệ Lumio Agency');
    expect(renderLong(a, f, 'vi', true)).not.toContain('Đặt lịch online');
  });
  it('with no price list, any price in the article is refused', () => {
    expect(longProblems(article({ intro: 'Our plans start at $299 a month.' }), noMenu()).length).toBeGreaterThan(0);
  });
  it('service: no services and no description → asked to describe; with one, the plan is made for that business only', async () => {
    const h = harness();
    h.state.facts.t1 = noMenu();
    h.svc.askJson = async () => ({ items: Array.from({ length: 12 }, (_, i) => ({ keyword: `marketing for nail salons ${i}`, title: `Marketing for nail salons, part ${i}`, category: 'Marketing' })) });
    await expect(h.svc.makePlan(h.user('t1'))).rejects.toThrow(/Mô tả doanh nghiệp/);
    await expect(h.svc.saveBrief(h.user('t1', 'MANAGER'), brief)).rejects.toThrow();
    await expect(h.svc.saveBrief(h.user('t1'), { ...brief, about: 'We are the best agency, 50% off this month for everyone who signs.' })).rejects.toThrow(/chưa lưu/);
    await expect(h.svc.saveBrief(h.user('t1'), { ...brief, contactUrl: 'lumioagency.com' })).rejects.toThrow(/https/);
    const v = await h.svc.saveBrief(h.user('t1'), brief);
    expect(v).toMatchObject({ needsBrief: true, briefReady: true });
    expect((await h.svc.view(h.user('t2'))).brief).toEqual(EMPTY_BRIEF);
    const made = await h.svc.makePlan(h.user('t1'));
    expect(made.plan.items).toHaveLength(12);
    expect((await h.svc.view(h.user('t2'))).plan.items).toHaveLength(0);
    expect(h.audits.some((a) => a.action === 'site_articles.brief_saved' && a.tenantId === 't1')).toBe(true);
  });
});

describe('rt420 the researched industry keyword list (pasted, never invented)', () => {
  const pasted = 'cum,tu_khoa,nguon\nGel,gel manicure gilbert,google\nGel,Gel nails how long,google\nGel,gel manicure gilbert,dup\nPedicure\tpedicure near me\nDip;dip powder vs gel;x\nacrylic removal at home\n\nxx';
  it('reads cluster + keyword from a paste: header and duplicates dropped, a lone keyword goes to "Chung"', () => {
    const l = cleanIndustry(pasted);
    expect(l).toEqual([{ cluster: 'Gel', keyword: 'gel manicure gilbert' }, { cluster: 'Gel', keyword: 'gel nails how long' }, { cluster: 'Pedicure', keyword: 'pedicure near me' }, { cluster: 'Dip', keyword: 'dip powder vs gel' }, { cluster: 'Chung', keyword: 'acrylic removal at home' }]);
    expect(industryClusters(l)[0]).toEqual({ name: 'Gel', count: 2 });
    expect(cleanIndustry('')).toEqual([]);
    expect(cleanIndustry(Array.from({ length: 900 }, (_, i) => `k${i} word`).join('\n'))).toHaveLength(800);
  });
  it('an article gets phrases of its own cluster and those sharing a word, never its own keyword; coverage is counted from the text', () => {
    const l = cleanIndustry(pasted);
    const ph = pickPhrases(l, { keyword: 'gel manicure gilbert', category: 'Gel' });
    expect(ph).toEqual(['gel nails how long', 'dip powder vs gel']);
    expect(pickPhrases(l, { keyword: 'lash lift', category: 'Lashes' })).toEqual([]);
    const a = article({ intro: 'How long do gel nails last? About three weeks.' });
    expect(coveredPhrases(a.content, ['gel nails how long', 'dip powder vs gel', ''])).toBe(1);
  });
  it('the plan is asked from the list; the article is asked to cover its phrases', () => {
    const l = cleanIndustry(pasted);
    const p = planPrompt(facts(), 'en', 'Gilbert', null, l, ['old keyword']);
    expect(p).toContain('Industry keywords');
    expect(p).toContain('Gel: gel manicure gilbert; gel nails how long');
    expect(p).toContain('do not repeat: old keyword');
    expect(longPrompt(facts(), item, 'en', '', (c) => `$${c / 100}`, null, false, ['gel nails how long'])).toContain('Secondary phrases to cover where they fit: gel nails how long');
  });
  it('service: the list is one salon’s; a written article records how many phrases it covers; a finished plan is extended from the list', async () => {
    const h = harness();
    await expect(h.svc.saveIndustry(h.user('t1', 'MANAGER'), { text: pasted })).rejects.toThrow();
    const v = await h.svc.saveIndustry(h.user('t1'), { text: pasted });
    expect(v.industry.count).toBe(5);
    expect((await h.svc.view(h.user('t2'))).industry.count).toBe(0);
    await h.svc.savePlan(h.user('t1'), { items: [{ keyword: 'gel manicure Gilbert', title: 'Gel Manicure in Gilbert: What It Costs', category: 'Gel' }] });
    await h.svc.saveSettings(h.user('t1'), { on: true, days: Array(7).fill(true), hour: '09:00', lang: 'en', auto: false });
    let prompt = '';
    h.svc.askJson = async (_t: string, _s: string, p: string) => { prompt = p; return raw({ intro: 'How long do gel nails last? A gel manicure is $35 at Lumio Salon.' }); };
    h.svc.stockFor = async () => [];
    await h.svc.planTenant('t1', new Date());
    const row = h.t.siteArticle.find((x) => x.content?.kind === 'long')!;
    expect(prompt).toContain('Secondary phrases');
    expect(row.content.phrases).toBe(1);
    // nothing left to write, a list of 30+ keywords, the last plan a week old → 30 more keywords, old ones kept
    expect(await h.svc.nextPlan('t1')).toBe(0); // list too short
    await h.svc.saveIndustry(h.user('t1'), { text: Array.from({ length: 40 }, (_, i) => `Gel,gel idea number ${i}`).join('\n') });
    const planRow = h.t.setting.find((x) => x.tenantId === 't1' && x.key === 'site_articles_plan')!;
    planRow.value.madeAt = new Date(Date.now() - 8 * 86_400_000).toISOString();
    h.svc.askJson = async () => ({ items: Array.from({ length: 30 }, (_, i) => ({ keyword: `gel idea number ${i}`, title: `Gel idea ${i}`, category: 'Gel' })) });
    expect(await h.svc.nextPlan('t1')).toBe(30);
    expect(await h.svc.nextPlan('t1')).toBe(0); // there is work to do again
    expect((await h.svc.view(h.user('t1'))).plan.items).toHaveLength(31);
    expect(await h.svc.nextPlan('t2')).toBe(0);
  });
});

describe('rt425 start over in another language', () => {
  it('drops every article not on the website, keeps published ones, re-plans in the chosen language, and touches no other salon', async () => {
    const h = harness();
    let asked = '';
    h.svc.askJson = async (_t: string, _s: string, prompt: string) => { asked = prompt; return { items: Array.from({ length: 10 }, (_, i) => ({ keyword: `marketing cho tiệm nail ${i}`, title: `Marketing cho tiệm nail, phần ${i}`, category: 'Marketing' })) }; };
    const at = new Date('2026-12-15T09:00:00Z');
    for (const [tenantId, status] of [['t1', 'draft'], ['t1', 'approved'], ['t1', 'published'], ['t1', 'planned'], ['t2', 'approved']] as const) h.t.siteArticle.push({ id: `a-${tenantId}-${status}`, tenantId, status, scheduledAt: at });
    await expect(h.svc.resetPlan(h.user('t1', 'MANAGER'), 'vi')).rejects.toThrow();
    const v = await h.svc.resetPlan(h.user('t1'), 'vi');
    expect(v.settings.lang).toBe('vi');
    expect(v.plan.items).toHaveLength(10);
    const st = (id: string) => h.t.siteArticle.find((r) => r.id === id)?.status;
    expect([st('a-t1-draft'), st('a-t1-approved'), st('a-t1-planned')]).toEqual(['dropped', 'dropped', 'dropped']);
    expect(st('a-t1-published')).toBe('published');
    expect(st('a-t2-approved')).toBe('approved');
    expect(asked.length).toBeGreaterThan(0);
    expect(h.audits.some((a) => a.action === 'site_articles.plan_reset' && a.tenantId === 't1')).toBe(true);
    expect((await h.svc.view(h.user('t2'))).settings.lang).toBe('en');
  });
});

describe('rt426 Vietnamese tone marks are always composed', () => {
  it('turns separate combining marks into single letters, everywhere in a nested answer', () => {
    const { nfc } = require('./seo-article');
    const split = 'chu\u0309 ye\u0302\u0301u go\u0302\u0300m';
    const x = nfc({ a: split, list: [split], at: new Date(0), n: 3 });
    expect(x.a).toBe('chủ yếu gồm');
    expect(x.list[0]).toBe('chủ yếu gồm');
    expect(x.at).toBeInstanceOf(Date);
    expect(x.n).toBe(3);
  });
});
