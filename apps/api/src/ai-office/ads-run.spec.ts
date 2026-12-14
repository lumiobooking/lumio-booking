/**
 * rt404 — an AI builds the campaign in the owner's own browser while they watch.
 * The rails of ads-run.ts, and the two callers of the service kept apart.
 */
jest.mock('@prisma/client', () => ({ ...jest.requireActual('@prisma/client'), UserRole: { SALON_ADMIN: 'SALON_ADMIN', SUPER_ADMIN: 'SUPER_ADMIN', STAFF: 'STAFF' } }));
import { type PlanInput } from './ads-plan';
import {
  MAX_ACTIONS, cleanSnapshot, hashSecret, makePairCode, mayPress, mustHandOver, normalCode, onAdsSite, publicRun, reviewOf, runSheet, safeAct, textFromPlan,
} from './ads-run';
import { AdsRunService, firstJson } from './ads-run.service';

const plan: PlanInput = {
  name: 'Holiday nails', dailyCents: 2000, days: 7, startDay: '2026-12-20', address: '123 Main St, Gilbert, AZ 85234', radiusMi: 6,
  ageMin: 21, ageMax: 60, gender: 'women', destination: 'https://lumiobooking.com/lumio-salon', message: 'Holiday sets are here. Book your visit online in under a minute.',
  headline: 'Book your holiday nails', imageUrl: 'https://cdn.lumiobooking.com/a.jpg',
};
const sheet = runSheet(plan);
const review = sheet.find((s) => s.kind === 'review')!;

describe('rt404 the run sheet comes from the approved plan only', () => {
  it('a lifetime budget with an end date, the radius, and a draft at the end', () => {
    const w = Object.fromEntries(review.want.map((x) => [x.field, x.value]));
    expect(w.budget_total).toBe('140.00');
    expect(w.end_day).toBe('2026-12-26');
    expect(w.radius_mi).toBe('6');
    expect(w.status).toBe('Draft');
    expect(w.link).toContain('utm_source=facebook');
    expect(sheet.map((s) => s.key)).toEqual(['open', 'objective', 'budget', 'audience', 'placements', 'creative', 'draft', 'review']);
    expect(sheet.find((s) => s.key === 'draft')!.goal).toMatch(/Do NOT publish/);
  });
});

describe('rt404 what the AI may never press', () => {
  it.each(['Publish', 'Publish draft items', 'Đăng', 'Add payment method', 'Thanh toán', 'Delete', 'Xoá', 'Discard drafts', 'Boost post', 'Pay now', 'Bật chiến dịch'])('refuses "%s"', (l) => expect(mayPress(l)).toBe(false));
  it.each(['Save draft', 'Close', 'Next', 'Traffic', 'Lifetime budget', 'Continue', 'Tiếp', 'Edit', 'Display options', 'Payment-free label?'.slice(0, 0)])('allows "%s"', (l) => expect(mayPress(l)).toBe(true));

  const snap = cleanSnapshot([{ i: 1, role: 'button', label: 'Publish' }, { i: 2, role: 'textbox', label: 'Campaign name' }, { i: 3, role: 'button', label: 'Next' }]);
  const step = sheet[1];
  it('a click on Publish is turned away whatever the model says', () => {
    expect(safeAct({ do: 'click', i: 1, why: 'x' }, snap, step, plan)).toEqual({ refused: expect.stringMatching(/không cho AI bấm/) });
  });
  it('an element that is not on the screen is turned away', () => {
    expect('refused' in safeAct({ do: 'click', i: 99, why: 'x' }, snap, step, plan)).toBe(true);
  });
  it('the AI may type only what the approved plan contains', () => {
    expect('act' in safeAct({ do: 'type', i: 2, text: 'Lumio · Holiday nails', why: 'x' }, snap, step, plan)).toBe(true);
    expect('refused' in safeAct({ do: 'type', i: 2, text: '500.00', why: 'x' }, snap, step, plan)).toBe(true);
    expect(textFromPlan('140.00', plan)).toBe(true);
    expect(textFromPlan('140', plan)).toBe(true);
    expect(textFromPlan('123 Main St', plan)).toBe(true);
    expect(textFromPlan('12/26/2026', plan)).toBe(true);
    expect(textFromPlan('my password', plan)).toBe(false);
  });
  it('the reviewer can look but never type', () => {
    expect('refused' in safeAct({ do: 'type', i: 2, text: 'Lumio · Holiday nails', why: 'x' }, snap, review, plan)).toBe(true);
    expect('act' in safeAct({ do: 'click', i: 3, why: 'x' }, snap, review, plan)).toBe(true);
  });
});

describe('rt404 pages that belong to the owner', () => {
  it('sign-in, security checks and billing pause the run', () => {
    expect(mustHandOver('https://www.facebook.com/login/?next=x', '')).toBeTruthy();
    expect(mustHandOver('https://business.facebook.com/billing_hub/payment_settings', '')).toBeTruthy();
    expect(mustHandOver('https://adsmanager.facebook.com/adsmanager/manage', 'Enter your password to continue')).toBeTruthy();
    expect(mustHandOver('https://adsmanager.facebook.com/adsmanager/manage', "I'm not a robot")).toBeTruthy();
    expect(mustHandOver('https://adsmanager.facebook.com/adsmanager/manage/campaigns', 'Campaigns Ad sets Ads')).toBeNull();
  });
  it('the helper works on Meta ads pages only', () => {
    expect(onAdsSite('https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=1')).toBe(true);
    expect(onAdsSite('https://business.facebook.com/latest/home')).toBe(true);
    expect(onAdsSite('https://mail.google.com/')).toBe(false);
    expect(onAdsSite('https://adsmanager.facebook.com.evil.example/')).toBe(false);
  });
});

describe('rt404 the second AI reads, plain code decides', () => {
  const good = {
    campaign_name: 'Lumio · Holiday nails', objective: 'Traffic', budget_type: 'Lifetime budget', budget_total: '$140.00', start_day: 'Dec 20, 2026', end_day: '12/26/2026',
    location: '123 Main St, Gilbert, Arizona', radius_mi: '+6 mi', age: '21 - 60', gender: 'Women',
    link: 'https://lumiobooking.com/lumio-salon?utm_source=facebook&utm_medium=paid&utm_campaign=holiday-nails', headline: 'Book your holiday nails',
    primary_text: 'Holiday sets are here. Book your visit online in under a minute.', status: 'Draft',
  };
  it('passes a draft that matches', () => expect(reviewOf(review.want, good).filter((r) => !r.ok)).toEqual([]));
  it.each([
    ['budget_total', '$1,400.00'], ['budget_type', 'Daily budget'], ['radius_mi', '6 km'], ['radius_mi', '25 mi'], ['end_day', 'No end date'],
    ['status', 'Active'], ['status', 'In review'], ['gender', 'All'], ['link', 'https://lumiobooking.com/other-salon'], ['location', 'United States'], ['age', '18 - 65+'],
  ])('catches a wrong %s (%s)', (field, got) => {
    const bad = reviewOf(review.want, { ...good, [field]: got }).filter((r) => !r.ok).map((r) => r.field);
    expect(bad).toEqual([field]);
  });
  it('a setting the reviewer could not find counts as wrong, never as fine', () => {
    const { budget_total: _b, ...rest } = good;
    expect(reviewOf(review.want, rest).filter((r) => !r.ok).map((r) => r.field)).toEqual(['budget_total']);
  });
});

describe('rt404 small things that keep it honest', () => {
  it('a pairing code is 8 readable characters and compares without its dash or case', () => {
    const c = makePairCode();
    expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(normalCode(c.toLowerCase())).toBe(c.replace('-', ''));
  });
  it('the owner never sees the code hash or the token hash', () => {
    const v = publicRun({ id: 'r', planId: 'p', status: 'building', codeHash: 'x', tokenHash: 'y', sheet: [], log: [] });
    expect(JSON.stringify(v)).not.toMatch(/codeHash|tokenHash/);
  });
  it('a snapshot is cut to size and to its known fields', () => {
    const s = cleanSnapshot(Array.from({ length: 900 }, (_, i) => ({ i, role: 'button', label: 'x'.repeat(500), secret: 'no' })));
    expect(s.length).toBeLessThanOrEqual(260);
    expect(s[0].label.length).toBe(90);
    expect(JSON.stringify(s[0])).not.toContain('secret');
  });
  it('reads the first JSON object out of a chatty answer', () => {
    expect(firstJson('Sure: {"do":"click","i":3,"why":"a {b}"} done')).toEqual({ do: 'click', i: 3, why: 'a {b}' });
    expect(firstJson('no json')).toBeNull();
  });
});

// ---------------------------------------------------------------- the service
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function harness() {
  const runs: Row[] = [];
  const plans: Row[] = [{ id: 'p1', tenantId: 't1', status: 'approved', input: plan }, { id: 'p2', tenantId: 't2', status: 'approved', input: plan }, { id: 'p3', tenantId: 't1', status: 'draft', input: plan }];
  const audits: Row[] = [];
  const match = (r: Row, w: Row) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'in' in (v as Row) ? (v as Row).in.includes(r[k]) : r[k] === v));
  const apply = (r: Row, d: Row) => { for (const [k, v] of Object.entries(d)) r[k] = v && typeof v === 'object' && 'increment' in (v as Row) ? (r[k] ?? 0) + (v as Row).increment : v; r.updatedAt = new Date(); return r; };
  const prisma: Row = {
    adPlan: { findFirst: async ({ where }: Row) => plans.find((p) => match(p, where)) ?? null },
    adRun: {
      create: async ({ data }: Row) => { const r = { id: `r${runs.length + 1}`, actions: 0, stepTries: 0, createdAt: new Date(), ...data }; runs.push(r); return r; },
      findFirst: async ({ where }: Row) => runs.find((r) => match(r, where)) ?? null,
      findUnique: async ({ where }: Row) => runs.find((r) => match(r, where) && Object.values(where)[0] != null) ?? null,
      findMany: async ({ where }: Row) => runs.filter((r) => match(r, where)),
      update: async ({ where, data }: Row) => apply(runs.find((r) => r.id === where.id)!, data),
      count: async () => 0,
      updateMany: async ({ where, data }: Row) => { runs.filter((r) => match(r, where)).forEach((r) => apply(r, data)); return {}; },
    },
    tenant: { findUnique: async () => ({ name: 'Lumio Salon' }) },
    adHelperLink: { findFirst: async () => null, create: async () => ({}) },
    messengerPage: { findFirst: async () => null },
    autopilotAsset: { findFirst: async () => null },
  };
  const svc: Row = new AdsRunService(prisma as never, { log: async (a: Row) => { audits.push(a); } } as never);
  const answers: Row[] = [];
  svc.ask = async () => answers.shift() ?? null;
  const owner = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role });
  return { svc, runs, audits, answers, owner };
}
const screen = { url: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns', text: 'Campaigns', snapshot: [{ i: 1, role: 'button', label: 'Create' }, { i: 2, role: 'button', label: 'Publish' }] };

describe('rt404 the owner and the helper are two different callers', () => {
  it('only the owner starts a run, only for an approved plan of their own salon', async () => {
    const h = harness();
    await expect(h.svc.start(h.owner('t1', 'STAFF'), 'p1')).rejects.toThrow(/Chỉ chủ tiệm/);
    await expect(h.svc.start(h.owner('t1'), 'p2')).rejects.toThrow(/Không tìm thấy/); // another salon's plan
    await expect(h.svc.start(h.owner('t1'), 'p3')).rejects.toThrow(/duyệt trước/);
    const r = await h.svc.start(h.owner('t1'), 'p1');
    expect(r.code).toMatch(/-/);
    expect(h.runs[0].codeHash).toBe(hashSecret(normalCode(r.code)));
    expect(h.runs[0].codeHash).not.toContain(normalCode(r.code));
  });

  it('another salon cannot see or stop this salon’s run', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    await expect(h.svc.view(h.owner('t2'), r.id)).rejects.toThrow(/Không tìm thấy/);
    await expect(h.svc.stop(h.owner('t2'), r.id)).rejects.toThrow(/Không tìm thấy/);
    expect((await h.svc.latest(h.owner('t2'))).length).toBe(0);
  });

  it('the code works once; the token opens that run only', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    await expect(h.svc.pair('AAAA-AAAA')).rejects.toThrow(/Mã không đúng/);
    const p = await h.svc.pair(r.code.toLowerCase());
    expect(p.salon).toBe('Lumio Salon');
    await expect(h.svc.pair(r.code)).rejects.toThrow(/Mã không đúng/);
    await expect(h.svc.tick('not-a-real-token-at-all-000000', screen)).rejects.toThrow(/không hợp lệ/);
    h.answers.push({ do: 'click', i: 1, why: 'Bấm Tạo.' });
    const t = await h.svc.tick(p.token, screen);
    expect(t).toMatchObject({ state: 'act', act: { do: 'click', i: 1 } });
  });

  it('a model that answers "click Publish" gets a wait, and the owner reads why', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    const p = await h.svc.pair(r.code);
    h.answers.push({ do: 'click', i: 2, why: 'Đăng luôn.' });
    const t = await h.svc.tick(p.token, screen);
    expect(t).toMatchObject({ state: 'act', act: { do: 'wait' } });
    const v = await h.svc.view(h.owner('t1'), r.id);
    expect(v.log.some((l: Row) => /không cho AI bấm/.test(l.text))).toBe(true);
  });

  it('a sign-in page pauses the run until the owner presses continue', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    const p = await h.svc.pair(r.code);
    expect(await h.svc.tick(p.token, { ...screen, url: 'https://www.facebook.com/login/' })).toMatchObject({ state: 'pause' });
    expect(h.runs[0].status).toBe('needs_owner');
    expect(await h.svc.tick(p.token, screen)).toMatchObject({ state: 'pause' }); // still waiting: no resume
    h.answers.push({ do: 'wait', why: 'Chờ.' });
    expect(await h.svc.tick(p.token, { ...screen, resume: true })).toMatchObject({ state: 'act' });
  });

  it('stopping ends the helper’s session at once', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    const p = await h.svc.pair(r.code);
    await h.svc.stop(h.owner('t1'), r.id);
    await expect(h.svc.tick(p.token, screen)).rejects.toThrow(/không hợp lệ/);
    expect(h.runs[0].tokenHash).toBeNull();
  });

  it('a run cannot go on for ever', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    const p = await h.svc.pair(r.code);
    h.runs[0].actions = MAX_ACTIONS;
    expect(await h.svc.tick(p.token, screen)).toMatchObject({ state: 'end', status: 'failed' });
  });

  it('the review ends the run: passed only when every setting matches', async () => {
    const h = harness();
    const r = await h.svc.start(h.owner('t1'), 'p1');
    const p = await h.svc.pair(r.code);
    h.runs[0].stepKey = 'review'; h.runs[0].status = 'reviewing';
    h.answers.push({ do: 'report', why: 'Đã đọc.', found: { campaign_name: 'Lumio · Holiday nails', budget_total: '$1,400.00' } });
    const t = await h.svc.tick(p.token, screen);
    expect(t).toMatchObject({ state: 'end', status: 'review_failed' });
    expect(h.runs[0].review.find((x: Row) => x.field === 'budget_total').ok).toBe(false);
    expect(h.runs[0].tokenHash).toBeNull();
  });
});
