/**
 * rt405 — the analyst writes the first plan (numbers by rule, words checked),
 * and the watcher reads a running campaign's numbers without touching it.
 */
jest.mock('@prisma/client', () => ({ ...jest.requireActual('@prisma/client'), UserRole: { SALON_ADMIN: 'SALON_ADMIN', SUPER_ADMIN: 'SUPER_ADMIN', STAFF: 'STAFF' } }));
import { type SalonFacts, cityOf, daysWithin, pickPhoto, planNumbers, suggestion, templateWords, wordsOk } from './ads-analyst';
import { planProblems, type PlanInput } from './ads-plan';
import { safeAct, statsOf, statsSheet, cleanSnapshot } from './ads-run';
import { AdsRunService } from './ads-run.service';

const facts: SalonFacts = {
  salon: 'Lumio Salon', businessType: 'SALON', trade: 'nail salon', address: '123 Main St, Gilbert, AZ 85234', destination: 'https://lumiobooking.com/book/lumio-salon',
  services: [{ name: 'Gel manicure', priceCents: 4500 }, { name: 'Pedicure', priceCents: 5000 }], googleRating: 4.8, googleTotal: 120,
  photo: { url: 'https://cdn.lumiobooking.com/p.jpg', subject: 'red gel nails' }, startDay: '2026-12-15',
};
const approved = { dailyCents: 2000, until: '2026-12-21', title: 'Ngân sách' };

describe('rt405 the numbers come from rules and the owner’s approval, never from a model', () => {
  it('stays inside the approved daily budget and its last day', () => {
    const p = planNumbers(facts, approved).input;
    expect(p.dailyCents).toBe(2000);
    expect(p.days).toBe(7); // 15..21
    expect(daysWithin('2026-12-15', { ...approved, until: '2027-03-01' })).toBe(14);
    expect(p.radiusMi).toBe(6);
    expect(p.gender).toBe('women');
  });
  it('a restaurant gets a tighter radius and everyone', () => {
    const p = planNumbers({ ...facts, businessType: 'RESTAURANT', trade: 'restaurant', services: [] }, approved).input;
    expect(p.radiusMi).toBe(4);
    expect(p.gender).toBe('all');
  });
  it('the suggestion passes the plan’s own checks when nothing is missing', () => {
    const s = suggestion(facts, approved, null);
    expect(s.missing).toEqual([]);
    expect(planProblems(s.input, approved)).toEqual([]);
    expect(s.wordsBy).toBe('template');
  });
  it('says what is missing instead of inventing it', () => {
    const s = suggestion({ ...facts, address: '', photo: null }, null, null);
    expect(s.missing.length).toBe(2);
    expect(s.input.imageUrl).toBe('');
    expect(s.why[0]).toMatch(/Chưa có ngân sách được duyệt/);
  });
  it('whatever the model says about money or days is ignored', () => {
    const s = suggestion(facts, approved, { headline: 'Book your nails at Lumio Salon', message: 'Lumio Salon in Gilbert does gel manicures and pedicures. Book online in a minute.', dailyCents: 99999, days: 30 } as never);
    expect(s.input.dailyCents).toBe(2000);
    expect(s.input.days).toBe(7);
    expect(s.wordsBy).toBe('ai');
  });
});

describe('rt405 a model’s words are dropped when they promise what the facts do not say', () => {
  const ok = 'Lumio Salon in Gilbert does gel manicures and pedicures. Book online in under a minute.';
  it('accepts plain words about this salon', () => expect(wordsOk('Book your nails at Lumio Salon', ok, facts)).toBe(true));
  it.each([
    ['a price', 'Gel manicure from $45 at Lumio Salon. Book online in under a minute today.'],
    ['a discount', 'Lumio Salon: 20% off your first visit. Book online in under a minute today.'],
    ['free', 'Free nail art with every set at Lumio Salon. Book online in under a minute.'],
    ['best', 'The best nail salon in Gilbert is Lumio Salon. Book online in under a minute.'],
    ['a rating', 'Lumio Salon, rated 4.8 stars by neighbours. Book online in under a minute.'],
    ['a link', 'Lumio Salon is booking now at https://x.example and it takes only a minute.'],
    ['another shop', 'Glamour Nails in Gilbert does gel manicures. Book online in under a minute.'],
  ])('refuses %s', (_n, m) => expect(wordsOk('Book your nails today', m, facts)).toBe(false));
  it('falls back to the template, which carries no price and no promise', () => {
    const s = suggestion(facts, approved, { headline: 'Best nails!', message: '50% off this week only at Lumio Salon, the #1 salon in town. Book now.' });
    expect(s.wordsBy).toBe('template');
    const t = templateWords(facts);
    expect(`${t.headline} ${t.message}`).not.toMatch(/[$%]|free|best/i);
    expect(t.message).toContain('Gilbert');
  });
  it('reads the city out of an address', () => {
    expect(cityOf('123 Main St, Gilbert, AZ 85234')).toBe('Gilbert');
    expect(cityOf('')).toBe('');
  });
});

describe('rt405 the ad photo is their own work, and safe to show', () => {
  const a = (o: Record<string, unknown>) => ({ url: 'https://c/x.jpg', mediaType: 'photo', category: 'result', subject: 's', quality: 8, flags: [] as string[], faceOk: false, status: 'ready', ...o });
  it('skips a face without consent, another shop’s mark, a blurry or unread photo', () => {
    expect(pickPhoto([a({ flags: ['face'] }), a({ flags: ['other_shop'] }), a({ flags: ['blurry'] }), a({ quality: null }), a({ status: 'rejected' }), a({ mediaType: 'video' })] as never)).toBeNull();
    expect(pickPhoto([a({ flags: ['face'], faceOk: true, url: 'https://c/ok.jpg' })] as never)?.url).toBe('https://c/ok.jpg');
  });
  it('prefers a result shot over the interior', () => {
    expect(pickPhoto([a({ category: 'interior', quality: 10, url: 'https://c/i.jpg' }), a({ category: 'result', quality: 7, url: 'https://c/r.jpg' })] as never)?.url).toBe('https://c/r.jpg');
  });
});

describe('rt405 the watcher only reads', () => {
  const plan = { name: 'Holiday nails', dailyCents: 2000, days: 7 } as PlanInput;
  it('one read-only step that names the campaign', () => {
    const s = statsSheet(plan);
    expect(s).toHaveLength(1);
    expect(s[0].kind).toBe('review');
    expect(s[0].goal).toContain('Lumio · Holiday nails');
    const snap = cleanSnapshot([{ i: 1, role: 'switch', label: 'Turn on campaign' }, { i: 2, role: 'textbox', label: 'Search' }]);
    expect('refused' in safeAct({ do: 'type', i: 2, text: 'x', why: 'y' }, snap, s[0], plan)).toBe(true);
    expect('refused' in safeAct({ do: 'click', i: 1, why: 'y' }, snap, s[0], plan)).toBe(true);
  });
  it('warns only when more was spent than the owner approved in total', () => {
    expect(statsOf({ amount_spent: '$86.40', results: '41' }, plan)).toMatchObject({ spentCents: 8640, over: false });
    expect(statsOf({ amount_spent: '$1,204.10' }, plan)).toMatchObject({ spentCents: 120410, over: true });
    expect(statsOf({ amount_spent: '$1,204.10' }, plan).note).toMatch(/VƯỢT/);
    expect(statsOf({}, plan).note).toMatch(/không tìm thấy/);
  });
});

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
describe('rt405 a stats run in the service', () => {
  function harness() {
    const runs: Row[] = [];
    const plans: Row[] = [{ id: 'p1', tenantId: 't1', status: 'live', input: { ...({ name: 'Holiday nails', dailyCents: 2000, days: 7 } as PlanInput) } }, { id: 'p0', tenantId: 't1', status: 'draft', input: {} }];
    const match = (r: Row, w: Row) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'in' in (v as Row) ? (v as Row).in.includes(r[k]) : r[k] === v));
    const apply = (r: Row, d: Row) => { for (const [k, v] of Object.entries(d)) r[k] = v && typeof v === 'object' && 'increment' in (v as Row) ? (r[k] ?? 0) + (v as Row).increment : v; return r; };
    const prisma: Row = {
      adPlan: { findFirst: async ({ where }: Row) => plans.find((p) => match(p, where)) ?? null },
      adRun: {
        create: async ({ data }: Row) => { const r = { id: `r${runs.length + 1}`, actions: 0, stepTries: 0, createdAt: new Date(), ...data }; runs.push(r); return r; },
        findFirst: async ({ where }: Row) => runs.find((r) => match(r, where)) ?? null,
        findUnique: async ({ where }: Row) => runs.find((r) => match(r, where) && Object.values(where)[0] != null) ?? null,
        update: async ({ where, data }: Row) => apply(runs.find((r) => r.id === where.id)!, data),
        count: async () => 0,
      updateMany: async () => ({}),
      },
      tenant: { findUnique: async () => ({ name: 'Lumio Salon' }) },
    adHelperLink: { findFirst: async () => null, create: async () => ({}) },
    messengerPage: { findFirst: async () => null },
    autopilotAsset: { findFirst: async () => null },
    };
    const svc: Row = new AdsRunService(prisma as never, { log: async () => undefined } as never);
    const answers: Row[] = []; svc.ask = async () => answers.shift() ?? null;
    return { svc, runs, answers, owner: { userId: 'u', tenantId: 't1', role: 'SALON_ADMIN' } };
  }
  it('a live plan may be read; a draft has nothing to read; building a live plan is refused', async () => {
    const h = harness();
    await expect(h.svc.start(h.owner, 'p0', 'stats')).rejects.toThrow(/chưa được duyệt/);
    await expect(h.svc.start(h.owner, 'p1', 'build')).rejects.toThrow(/duyệt trước/);
    const r = await h.svc.start(h.owner, 'p1', 'stats');
    expect(r.kind).toBe('stats');
    const p = await h.svc.pair(r.code);
    expect(h.runs[0].status).toBe('reviewing');
    h.answers.push({ do: 'report', why: 'Đã đọc.', found: { amount_spent: '$86.40', results: '41', hacked: 'x' } });
    const t = await h.svc.tick(p.token, { url: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns', text: '', snapshot: [{ i: 1, role: 'row', label: 'Lumio · Holiday nails' }] });
    expect(t).toMatchObject({ state: 'end', status: 'passed' });
    expect(h.runs[0].review.find((x: Row) => x.field === 'amount_spent').got).toBe('$86.40');
    expect(JSON.stringify(h.runs[0].review)).not.toContain('hacked');
  });
});
