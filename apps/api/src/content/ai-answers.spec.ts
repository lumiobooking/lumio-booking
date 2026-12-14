/**
 * rt412 — "Được AI giới thiệu": the salon's own questions and answers.
 * Built from facts, kept inside facts, put live by the owner alone, shown on
 * the public page only for the salon that owns them.
 */
import { type Facts, answerOk, cleanProfile, cleanState, factFaqs, hoursSentence, mergeFaqs, nextToPost, postText, publicAnswers, readiness } from './ai-answers';
import { AiAnswersService } from './ai-answers.service';

const day = (d: number, closed = false, open = '09:00', close = '19:00') => ({ day: d, closed, open, close });
const facts: Facts = {
  salon: 'Lumio Salon', food: false, address: '123 Main St, Gilbert, AZ 85234', phone: '(480) 555-0142', bookingUrl: 'https://lumiobooking.com/lumio-salon', currency: 'USD',
  services: [{ name: 'Gel Manicure', priceCents: 3500, durationMinutes: 45 }, { name: 'Pedicure', priceCents: 4000, durationMinutes: 50 }, { name: 'Dip Powder', priceCents: 4500, priceFrom: true, durationMinutes: 60 }],
  hours: [day(0, true), day(1), day(2), day(3), day(4), day(5), day(6, false, '09:00', '18:00')],
  selfCancel: true, cancelNoticeHours: 24, rating: 4.8, ratingCount: 120, googleConnected: true,
};

describe('rt412 answers built from the salon’s facts', () => {
  it('reads the week as a sentence', () => expect(hoursSentence(facts.hours)).toBe('Monday to Friday 9 am to 7 pm; Saturday 9 am to 6 pm; closed Sunday.'));
  it('every answer names the salon’s own address, hours, booking link and menu prices', () => {
    const f = factFaqs(facts);
    const a = (id: string) => f.find((x) => x.id === id)?.a ?? '';
    expect(a('f-where')).toBe('Lumio Salon is at 123 Main St, Gilbert, AZ 85234.');
    expect(a('f-book')).toContain('https://lumiobooking.com/lumio-salon');
    expect(a('f-prices')).toContain('Gel Manicure $35, Pedicure $40, Dip Powder from $45');
    expect(a('f-svc-gel-manicure')).toBe('Gel Manicure at Lumio Salon is $35 and takes about 45 minutes.');
    expect(a('f-cancel')).toMatch(/up to 24 hours before/);
    expect(f.every((x) => x.status === 'draft' && x.by === 'facts')).toBe(true);
    expect(f.every((x) => answerOk(x.q, x.a, facts))).toBe(true);
  });
  it('a missing fact produces no question, never a guess', () => {
    const f = factFaqs({ ...facts, address: '', hours: [], bookingUrl: null, phone: '', services: [], selfCancel: false });
    expect(f).toEqual([]);
  });
  it('a restaurant is asked about tables, not appointments or service prices', () => {
    const f = factFaqs({ ...facts, food: true });
    expect(f.find((x) => x.id === 'f-book')?.q).toMatch(/reserve a table/);
    expect(f.some((x) => x.id === 'f-prices' || x.id === 'f-cancel')).toBe(false);
  });
});

describe('rt412 an answer stays inside the facts', () => {
  const q = 'How much is a gel manicure at Lumio Salon?';
  it.each([
    ['a price that is not on the menu', 'A gel manicure at Lumio Salon is $25.'],
    ['a boast', 'Lumio Salon is the best nail salon in Gilbert.'],
    ['a discount', 'New clients get 20% off at Lumio Salon.'],
    ['a free offer', 'Your first visit includes a free design.'],
    ['a link that is not the booking link', 'Book at https://evil.example.com/lumio today.'],
    ['a phone that is not the salon’s', 'Call Lumio Salon at (602) 555-9999 to book.'],
    ['a guarantee', 'Lumio Salon guarantees your gel lasts three weeks.'],
  ])('refuses %s', (_n, a) => expect(answerOk(q, a, facts)).toBe(false));
  it('accepts the menu price, the booking link and the salon’s phone', () => {
    expect(answerOk(q, 'A gel manicure at Lumio Salon is $35.', facts)).toBe(true);
    expect(answerOk(q, 'Book at https://lumiobooking.com/lumio-salon or call (480) 555-0142.', facts)).toBe(true);
  });
});

describe('rt412 profile links are the salon’s own page on that site', () => {
  it.each([
    ['yelp', 'https://www.yelp.com/biz/lumio-salon-gilbert'], ['bing', 'https://www.bing.com/maps?ss=ypid.YN123'], ['facebook', 'facebook.com/lumiosalon'],
    ['instagram', 'https://www.instagram.com/lumio_salon/'], ['google', 'https://maps.app.goo.gl/AbCdEf123'], ['apple', 'https://maps.apple.com/place?auid=123'],
  ] as const)('%s accepts %s', (k, u) => expect(cleanProfile(k, u)).toMatch(/^https:\/\//));
  it.each([
    ['yelp', 'https://evil.example.com/yelp.com/biz/x'], ['yelp', 'https://www.yelp.com/'], ['facebook', 'http://facebook.com/lumiosalon'],
    ['facebook', 'javascript:alert(1)'], ['instagram', 'https://user:pw@instagram.com/x'], ['bing', 'https://bing.com.evil.io/maps'],
  ] as const)('%s refuses %s', (k, u) => expect(cleanProfile(k, u)).toBe(''));
});

describe('rt412 what is stored, merged and shown', () => {
  it('a fact answer follows the facts and keeps its live state; the owner’s own answer is kept; a vanished fact takes its answer', () => {
    const stored = [
      { id: 'f-svc-gel-manicure', q: 'old', a: 'Gel Manicure at Lumio Salon is $30.', status: 'live' as const, by: 'facts' as const },
      { id: 'o-1', q: 'Does Lumio Salon take walk-ins?', a: 'Walk-ins are welcome when a technician is free.', status: 'live' as const, by: 'owner' as const },
      { id: 'f-gone', q: 'x', a: 'y', status: 'live' as const, by: 'facts' as const },
    ];
    const m = mergeFaqs(stored, factFaqs(facts));
    expect(m.find((x) => x.id === 'f-svc-gel-manicure')).toMatchObject({ a: 'Gel Manicure at Lumio Salon is $35 and takes about 45 minutes.', status: 'live' });
    expect(m.find((x) => x.id === 'o-1')?.a).toMatch(/Walk-ins/);
    expect(m.some((x) => x.id === 'f-gone')).toBe(false);
  });
  it('the public page gets nothing while the salon has it off, and only live answers when on', () => {
    const s = cleanState({ on: false, faqs: [{ id: 'a', q: 'Where is Lumio Salon?', a: 'At 123 Main St.', status: 'live' }, { id: 'b', q: 'Is it open?', a: 'Yes it is open.', status: 'draft' }], profiles: { yelp: 'https://www.yelp.com/biz/lumio' } });
    expect(publicAnswers(s)).toEqual({ faqs: [], sameAs: [] });
    expect(publicAnswers({ ...s, on: true })).toEqual({ faqs: [{ q: 'Where is Lumio Salon?', a: 'At 123 Main St.' }], sameAs: ['https://www.yelp.com/biz/lumio'] });
  });
  it('junk in storage is dropped, not shown', () => {
    const s = cleanState({ on: 'yes', faqs: [{ q: '', a: 'x' }, 'nope', { q: 'Q?', a: 'A.', status: 'published' }], profiles: { yelp: 'https://evil.example.com' }, posted: [1, '', 'a'] });
    expect(s).toMatchObject({ on: false, profiles: {}, posted: ['1', 'a'] });
    expect(s.faqs).toHaveLength(1);
    expect(s.faqs[0].status).toBe('draft');
  });
  it('readiness counts what is really there', () => {
    const r = readiness(facts, cleanState({}));
    expect(r.items.find((i) => i.key === 'rating')?.ok).toBe(true);
    expect(r.items.find((i) => i.key === 'faq')?.ok).toBe(false);
    expect(r.items.find((i) => i.key === 'yelp')?.ok).toBe(false);
    expect(r.score).toBeGreaterThan(40);
    expect(readiness({ ...facts, rating: 3.9 }, cleanState({})).items.find((i) => i.key === 'rating')?.ok).toBe(false);
  });
  it('one post a week, only when the owner asked for it, a new answer each time', () => {
    const base = cleanState({ on: true, autoPost: true, faqs: [{ id: 'a', q: 'Q a?', a: 'Answer a.', status: 'live' }, { id: 'b', q: 'Q b?', a: 'Answer b.', status: 'live' }, { id: 'c', q: 'Q c?', a: 'Answer c.', status: 'draft' }] });
    const now = new Date('2026-12-14T10:00:00Z');
    expect(nextToPost(base, now)?.id).toBe('a');
    expect(nextToPost({ ...base, posted: ['a'] }, now)?.id).toBe('b');
    expect(nextToPost({ ...base, posted: ['a', 'b'] }, now)?.id).toBe('a');
    expect(nextToPost({ ...base, lastPostAt: '2026-12-10T10:00:00Z' }, now)).toBeNull();
    expect(nextToPost({ ...base, autoPost: false }, now)).toBeNull();
    expect(nextToPost({ ...base, on: false }, now)).toBeNull();
    expect(postText(base.faqs[0], 'https://lumiobooking.com/x')).toBe('Q a?\n\nAnswer a.\n\nBook online: https://lumiobooking.com/x');
  });
});

describe('rt412 the service: one salon’s answers, the owner’s hand', () => {
  type Row = Record<string, any>;
  function harness() {
    const settings: Row[] = [];
    const posts: Row[] = [];
    const audits: Row[] = [];
    const prisma: Row = {
      setting: {
        findFirst: async ({ where }: Row) => settings.find((s) => s.tenantId === where.tenantId && s.key === where.key) ?? null,
        findMany: async ({ where }: Row) => settings.filter((s) => s.key === where.key),
        upsert: async ({ where, update, create }: Row) => { const w = where.tenantId_key; const hit = settings.find((s) => s.tenantId === w.tenantId && s.key === w.key); if (hit) { Object.assign(hit, update); return hit; } settings.push({ ...create }); return create; },
      },
      tenant: { findUnique: async ({ where }: Row) => ({ name: where.id === 't1' ? 'Lumio Salon' : 'Other Nails', businessType: 'SALON', contactPhone: '(480) 555-0142', slug: where.id === 't1' ? 'lumio-salon' : 'other-nails' }) },
      service: { findMany: async ({ where }: Row) => (where.tenantId === 't1' ? facts.services : [{ name: 'Acrylic Full Set', priceCents: 6000, durationMinutes: 75 }]) , count: async () => 3 },
      messengerPage: { findFirst: async ({ where }: Row) => (where.tenantId === 't1' ? { id: 'pg' } : null) },
      scheduledPost: { create: async ({ data }: Row) => { posts.push(data); return data; } },
    };
    const set: Row = { getCompanyExtra: async () => ({ address: '123 Main St, Gilbert, AZ 85234' }), getBookingRules: async () => ({ currency: 'USD', selfCancelEnabled: true, selfCancelNoticeHours: 24, businessHours: [{ closed: true }, ...Array(6).fill({ closed: false, openMinutes: 540, closeMinutes: 1140 })] }) };
    const svc: Row = new AiAnswersService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never, set as never);
    const user = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role, email: 'o@x.co' });
    return { svc, settings, posts, audits, user };
  }

  it('nothing is public until the owner switches it on and puts answers live', async () => {
    const h = harness();
    expect(await h.svc.publicFor('t1')).toEqual({ faqs: [], sameAs: [] });
    const v = await h.svc.view(h.user('t1'));
    expect(v.on).toBe(false);
    expect(v.faqs.length).toBeGreaterThan(4);
    await h.svc.save(h.user('t1'), { on: true, allLive: true, profiles: { yelp: 'https://www.yelp.com/biz/lumio-salon-gilbert' } });
    const pub = await h.svc.publicFor('t1');
    expect(pub.faqs.length).toBe(v.faqs.length);
    expect(pub.sameAs).toEqual(['https://www.yelp.com/biz/lumio-salon-gilbert']);
    expect(h.audits.at(-1)).toMatchObject({ action: 'ai_answers.saved', tenantId: 't1' });
  });
  it('one salon’s answers never appear for another', async () => {
    const h = harness();
    await h.svc.save(h.user('t1'), { on: true, allLive: true });
    expect(await h.svc.publicFor('t2')).toEqual({ faqs: [], sameAs: [] });
    await h.svc.save(h.user('t2'), { on: true, allLive: true });
    const two = await h.svc.publicFor('t2');
    expect(two.faqs.every((f: Row) => !/Lumio Salon|Gel Manicure/.test(`${f.q} ${f.a}`))).toBe(true);
    expect(two.faqs.some((f: Row) => /Other Nails/.test(f.q))).toBe(true);
  });
  it('only the owner changes it; an answer outside the facts is refused and says so', async () => {
    const h = harness();
    await expect(h.svc.save(h.user('t1', 'STAFF'), { on: true })).rejects.toThrow(/chủ tiệm/);
    const r = await h.svc.save(h.user('t1'), { faqs: [{ id: 'o-x', q: 'Is Lumio Salon the best in town?', a: 'Lumio Salon is the best salon with 50% off.', status: 'live' }] });
    expect(r.refused).toHaveLength(1);
    expect(r.faqs.some((f: Row) => f.id === 'o-x')).toBe(false);
    const bad = await h.svc.save(h.user('t1'), { profiles: { yelp: 'https://evil.example.com/yelp' } });
    expect(bad.refused[0]).toMatch(/yelp/);
    expect(bad.profiles.yelp).toBeUndefined();
  });
  it('a model’s suggestion is kept only inside the facts, and only as a draft', async () => {
    const h = harness();
    h.svc.ask = async () => [
      { q: 'How long does a pedicure take at Lumio Salon?', a: 'A pedicure at Lumio Salon takes about 50 minutes and is $40.' },
      { q: 'Is Lumio Salon the best?', a: 'Yes, the best in Arizona.' },
      { q: 'How much is a pedicure at Lumio Salon?', a: 'A pedicure is $15 at Lumio Salon.' },
    ];
    const r = await h.svc.suggest(h.user('t1'));
    expect(r.added).toBe(1);
    expect(r.faqs.find((f: Row) => f.by === 'ai')).toMatchObject({ status: 'draft' });
  });
  it('the weekly post: only for a salon that asked, only where there is a Page, waiting for the owner unless posts are on "auto"', async () => {
    const h = harness();
    await h.svc.save(h.user('t1'), { on: true, allLive: true });
    expect(await h.svc.postDue(new Date('2026-12-14T10:00:00Z'))).toBe(0); // autoPost not switched on
    await h.svc.save(h.user('t1'), { autoPost: true });
    await h.svc.save(h.user('t2'), { on: true, allLive: true, autoPost: true }); // t2 has no Page
    expect(await h.svc.postDue(new Date('2026-12-14T10:00:00Z'))).toBe(1);
    expect(h.posts).toHaveLength(1);
    expect(h.posts[0]).toMatchObject({ tenantId: 't1', channels: ['facebook'], autopilot: true, approvedAt: null });
    expect(h.posts[0].message).toContain('Lumio Salon');
    expect(await h.svc.postDue(new Date('2026-12-16T10:00:00Z'))).toBe(0); // not yet a week
    expect(await h.svc.postDue(new Date('2026-12-22T10:00:00Z'))).toBe(1);
    expect(h.posts[1].message).not.toBe(h.posts[0].message);
  });
});
