/**
 * rt406 — a linked computer picks up the owner's runs without a code; pictures
 * of a run; the plan's own image; one "Đồng ý" for budget and plan.
 */
jest.mock('@prisma/client', () => ({ ...jest.requireActual('@prisma/client'), UserRole: { SALON_ADMIN: 'SALON_ADMIN', SUPER_ADMIN: 'SUPER_ADMIN', STAFF: 'STAFF' }, StaffRole: { MANAGER: 'MANAGER' } }));
import { type PlanInput, planProblems } from './ads-plan';
import { FRAME_MAX, MONTHLY_RUNS, capFor, planToRead, hashSecret, monthlyRunCap, reviewOf, runSheet, safeAct, cleanSnapshot } from './ads-run';
import { AdsRunService } from './ads-run.service';
import { AdsPlanService, daysBetween } from './ads-plan.service';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const plan: PlanInput = {
  name: 'Holiday nails', dailyCents: 2000, days: 7, startDay: '2026-12-20', address: '123 Main St, Gilbert, AZ 85234', radiusMi: 6, ageMin: 21, ageMax: 60, gender: 'women',
  destination: 'https://lumiobooking.com/book/lumio-salon', message: 'Holiday sets are here. Book your visit online in under a minute.', headline: 'Book your holiday nails', imageUrl: 'https://cdn.lumiobooking.com/a.jpg',
};
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString('base64');

function harness() {
  const t: Record<string, Row[]> = { adRun: [], adHelperLink: [], adRunFrame: [], adPlan: [{ id: 'p1', tenantId: 't1', status: 'approved', input: plan }, { id: 'p2', tenantId: 't2', status: 'approved', input: plan }], autopilotAsset: [{ id: 'a1', tenantId: 't1', url: plan.imageUrl, mediaType: 'photo' }], messengerPage: [{ tenantId: 't1', pageName: 'Lumio Salon', createdAt: 1 }], aiTask: [] };
  const audits: Row[] = [];
  const test = (v: unknown, c: unknown): boolean => {
    if (c && typeof c === 'object' && !(c instanceof Date)) {
      const o = c as Row;
      if ('in' in o) return o.in.includes(v);
      if ('not' in o) return v !== o.not && !(o.not === null && v == null);
      if ('gte' in o) return v != null && new Date(v as never).getTime() >= new Date(o.gte).getTime();
      if ('lt' in o) return v != null && new Date(v as never).getTime() < new Date(o.lt).getTime();
    }
    return (v ?? null) === (c ?? null);
  };
  const match = (r: Row, w: Row = {}) => Object.entries(w).every(([k, v]) => test(r[k], v));
  const apply = (r: Row, d: Row) => { for (const [k, v] of Object.entries(d)) r[k] = v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v) && 'increment' in (v as Row) ? (r[k] ?? 0) + (v as Row).increment : v; return r; };
  const model = (name: string) => ({
    create: async ({ data }: Row) => { const r = { id: `${name}${t[name].length + 1}`, createdAt: new Date(), ...data }; t[name].push(r); return r; },
    findFirst: async ({ where }: Row = {}) => [...t[name]].reverse().find((r) => match(r, where)) ?? null,
    findUnique: async ({ where }: Row) => t[name].find((r) => match(r, where) && Object.values(where)[0] != null) ?? null,
    findMany: async ({ where }: Row = {}) => t[name].filter((r) => match(r, where)),
    count: async ({ where }: Row = {}) => t[name].filter((r) => match(r, where)).length,
    update: async ({ where, data }: Row) => apply(t[name].find((r) => r.id === where.id)!, data),
    updateMany: async ({ where, data }: Row) => { const hit = t[name].filter((r) => match(r, where)); hit.forEach((r) => apply(r, data)); return { count: hit.length }; },
    deleteMany: async () => ({ count: 0 }),
    upsert: async ({ where, update, create }: Row) => { const w = Object.values(where)[0] as Row; const hit = t[name].find((r) => match(r, w)); if (hit) return apply(hit, update); const r = { id: `${name}${t[name].length + 1}`, ...create }; t[name].push(r); return r; },
  });
  const prisma: Row = { tenant: { findUnique: async () => ({ name: 'Lumio Salon', timezone: 'UTC' }) }, };
  for (const k of ['service', 'aiTask', 'messengerPage', 'autopilotAsset', 'companyInfo', 'setting']) t[k] ??= [];
  for (const k of Object.keys(t)) prisma[k] = model(k);
  const audit = { log: async (a: Row) => { audits.push(a); } };
  const runs: Row = new AdsRunService(prisma as never, audit as never);
  runs.ask = async () => null;
  const plans: Row = new AdsPlanService(prisma as never, audit as never);
  const owner = (tenantId: string, role = 'SALON_ADMIN') => ({ userId: `u-${tenantId}`, tenantId, role, email: 'o@x.co' });
  return { t, runs, plans, audits, owner };
}

describe('rt406 a linked computer', () => {
  it('the first pairing links the computer; the link is kept as a hash', async () => {
    const h = harness();
    const r = await h.runs.start(h.owner('t1'), 'p1');
    const p = await h.runs.pair(r.code, 'Chrome · Windows <script>');
    expect(p.link.length).toBeGreaterThan(20);
    expect(h.t.adHelperLink[0]).toMatchObject({ tenantId: 't1', tokenHash: hashSecret(p.link), label: 'Chrome  Windows script' });
    expect(JSON.stringify(await h.runs.links(h.owner('t1')))).not.toContain(p.link);
  });

  it('claims only a run its own salon started, and only once', async () => {
    const h = harness();
    const first = await h.runs.pair((await h.runs.start(h.owner('t1'), 'p1')).code);
    expect(await h.runs.claim(first.link)).toEqual({ run: null }); // nothing waiting
    await h.runs.start(h.owner('t2'), 'p2');                        // another salon's run is waiting
    expect(await h.runs.claim(first.link)).toEqual({ run: null });
    const mine = await h.runs.start(h.owner('t1'), 'p1');
    expect(mine.helperReady).toBe(true);
    const got = await h.runs.claim(first.link);
    expect(got.run.token.length).toBeGreaterThan(20);
    expect(h.t.adRun.find((r) => r.id === mine.id)).toMatchObject({ status: 'building', codeHash: null });
    expect(await h.runs.claim(first.link)).toEqual({ run: null }); // already taken
    expect(h.t.adRun.find((r) => r.tenantId === 't2')!.status).toBe('waiting');
  });

  it('a link cannot start anything, and a revoked link gets nothing', async () => {
    const h = harness();
    const p = await h.runs.pair((await h.runs.start(h.owner('t1'), 'p1')).code);
    await expect(h.runs.unlink(h.owner('t2'), h.t.adHelperLink[0].id)).rejects.toThrow(/Không tìm thấy/); // not this salon's
    await h.runs.unlink(h.owner('t1'), h.t.adHelperLink[0].id);
    await h.runs.start(h.owner('t1'), 'p1');
    await expect(h.runs.claim(p.link)).rejects.toThrow(/ngắt kết nối/);
    await expect(h.runs.claim('x')).rejects.toThrow(/chưa được kết nối/);
  });

  it('"không nhớ máy này" pairs the run and leaves no link', async () => {
    const h = harness();
    const p = await h.runs.pair((await h.runs.start(h.owner('t1'), 'p1')).code, 'x', false);
    expect(p.link).toBeNull();
    expect(h.t.adHelperLink).toHaveLength(0);
  });
});

describe('rt406 pictures of a run', () => {
  it('stores a JPEG for a live run, numbered; the owner of that salon alone reads them', async () => {
    const h = harness();
    const r = await h.runs.start(h.owner('t1'), 'p1');
    const p = await h.runs.pair(r.code);
    expect(await h.runs.addFrame(p.token, { jpeg: jpeg(), note: 'Bấm Tạo.' })).toEqual({ ok: true });
    expect(await h.runs.addFrame(p.token, { jpeg: Buffer.from('<html>not a picture</html>'.repeat(20)).toString('base64') })).toEqual({ ok: false });
    expect(await h.runs.addFrame(p.token, { jpeg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(400_000)]).toString('base64') })).toEqual({ ok: false });
    expect(await h.runs.frames(h.owner('t1'), r.id)).toHaveLength(1);
    expect(await h.runs.frames(h.owner('t2'), r.id)).toHaveLength(0);
    await expect(h.runs.frame(h.owner('t2'), r.id, 1)).rejects.toThrow(/Không có ảnh/);
    expect((await h.runs.frame(h.owner('t1'), r.id, 1))[0]).toBe(0xff);
  });
  it('stops at the cap', async () => {
    const h = harness();
    const r = await h.runs.start(h.owner('t1'), 'p1');
    const p = await h.runs.pair(r.code);
    for (let i = 0; i < FRAME_MAX; i++) h.t.adRunFrame.push({ tenantId: 't1', runId: r.id, n: i + 1 });
    expect(await h.runs.addFrame(p.token, { jpeg: jpeg() })).toEqual({ ok: false });
  });
});

describe('rt406 the plan image and the Page', () => {
  it('upload is offered only for an image from the salon’s own library, and only in the ad step', () => {
    const yes = runSheet(plan, { page: 'Lumio Salon', canUpload: true });
    const no = runSheet(plan, { page: 'Lumio Salon', canUpload: false });
    const snap = cleanSnapshot([{ i: 1, role: 'button', label: 'Upload' }]);
    const creative = (s: typeof yes) => s.find((x) => x.key === 'creative')!;
    expect('act' in safeAct({ do: 'upload', why: 'x' }, snap, creative(yes), plan)).toBe(true);
    expect('refused' in safeAct({ do: 'upload', why: 'x' }, snap, creative(no), plan)).toBe(true);
    expect('refused' in safeAct({ do: 'upload', why: 'x' }, snap, yes.find((x) => x.key === 'budget')!, plan)).toBe(true);
    expect('refused' in safeAct({ do: 'upload', why: 'x' }, snap, yes.find((x) => x.key === 'review')!, plan)).toBe(true);
  });
  it('the server hands over the image only when it is this salon’s own file', async () => {
    const h = harness();
    const p = await h.runs.pair((await h.runs.start(h.owner('t1'), 'p1')).code);
    const realFetch = global.fetch;
    global.fetch = (async () => ({ ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as never;
    try {
      expect(await h.runs.planImage(p.token)).toMatchObject({ mime: 'image/jpeg', name: 'lumio-ad.jpg' });
      h.t.autopilotAsset[0].tenantId = 't2'; // the same address, but another salon's file
      await expect(h.runs.planImage(p.token)).rejects.toThrow(/không nằm trong kho/);
    } finally { global.fetch = realFetch; }
  });
  it('the review catches an ad that speaks as another Page', () => {
    const want = runSheet(plan, { page: 'Lumio Salon' }).find((s) => s.kind === 'review')!.want.filter((w) => w.field === 'page');
    expect(reviewOf(want, { page: 'Lumio Salon' })[0].ok).toBe(true);
    expect(reviewOf(want, { page: 'Q Nails Westgate' })[0].ok).toBe(false);
    expect(runSheet(plan).find((s) => s.kind === 'review')!.want.some((w) => w.field === 'page')).toBe(false);
  });
});

describe('rt406 a salon gets so many AI builds a month', () => {
  it('refuses the build past the cap; reading results is not counted', async () => {
    const h = harness();
    for (let i = 0; i < MONTHLY_RUNS; i++) h.t.adRun.push({ id: `old${i}`, tenantId: 't1', kind: 'build', pairedAt: new Date(), createdAt: new Date(), status: 'passed' });
    await expect(h.runs.start(h.owner('t1'), 'p1')).rejects.toThrow(/đã dùng hết/);
    expect((await h.runs.start(h.owner('t1'), 'p1', 'stats')).kind).toBe('stats');
    expect((await h.runs.start(h.owner('t2'), 'p2')).kind).toBe('build'); // another salon's count is its own
  });
  it('the cap can be set, within reason', () => {
    expect(monthlyRunCap({ ADS_RUN_MONTHLY_CAP: '5' })).toBe(5);
    expect(monthlyRunCap({ ADS_RUN_MONTHLY_CAP: '0' })).toBe(MONTHLY_RUNS);
    expect(monthlyRunCap({})).toBe(MONTHLY_RUNS);
  });
});

describe('rt406 one "Đồng ý" approves this budget and this plan', () => {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const input = { ...plan, startDay: tomorrow };
  it('owner only, and only with the explicit yes', async () => {
    const h = harness();
    await expect(h.plans.quick(h.owner('t1', 'STAFF'), { agree: true, input })).rejects.toThrow();
    await expect(h.plans.quick(h.owner('t1'), { input })).rejects.toThrow(/đồng ý/);
    expect(h.t.aiTask).toHaveLength(0);
  });
  it('writes the approved budget for exactly this plan, the approved plan, and both audit lines', async () => {
    const h = harness();
    const r = await h.plans.quick(h.owner('t1'), { agree: true, input });
    const task = h.t.aiTask[0];
    expect(task).toMatchObject({ tenantId: 't1', kind: 'ad_budget', status: 'approved', agentKey: 'khoa' });
    expect(task.payload).toEqual({ dailyCents: 2000, days: 8 }); // today + 7 days of running from tomorrow
    const saved = h.t.adPlan.find((p) => p.id === r.id)!;
    expect(saved).toMatchObject({ tenantId: 't1', status: 'approved' });
    expect(h.audits.map((a) => a.action)).toEqual(['ads.budget_approved', 'ads.plan_approved']);
    // …and that budget covers the plan, to the day.
    const until = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    expect(planProblems(saved.input, { dailyCents: 2000, until, title: '' })).toEqual([]);
    expect(daysBetween(today, until)).toBe(7);
  });
  it('a plan with a problem is refused and nothing is approved', async () => {
    const h = harness();
    await expect(h.plans.quick(h.owner('t1'), { agree: true, input: { ...input, destination: 'http://insecure' } })).rejects.toThrow(/https/);
    expect(h.t.aiTask).toHaveLength(0);
  });
});

describe('rt408 the owner’s sentence becomes the suggested plan', () => {
  it('numbers from the command, kept inside a plan’s limits; nothing is saved', async () => {
    const h = harness();
    const r = await h.plans.suggest(h.owner('t1'), { command: 'chạy quảng cáo $20 mỗi ngày trong 10 ngày, khách nữ quanh tiệm 5 dặm' });
    expect(r.input).toMatchObject({ dailyCents: 2000, days: 10, radiusMi: 5, gender: 'women' });
    expect(r.understood.length).toBe(4);
    expect(r.why[0]).toMatch(/theo câu lệnh/);
    expect(h.t.adPlan).toHaveLength(2); // the two seeded plans: a suggestion writes none
    expect(h.audits.at(-1)).toMatchObject({ action: 'ads.plan_suggested', tenantId: 't1' });
  });
  it('no command is the plain suggestion; an over-long or over-limit one is cut and clamped', async () => {
    const h = harness();
    const plain = await h.plans.suggest(h.owner('t1'));
    expect(plain.understood).toEqual([]);
    const big = await h.plans.suggest(h.owner('t1'), { command: '$900 mỗi ngày trong 90 ngày' });
    expect(big.input.days).toBeLessThanOrEqual(30);
    expect(big.adjusted.length).toBeGreaterThan(0);
  });
  it('a model that contradicts the sentence does not win', async () => {
    const h = harness();
    h.plans.askAnalyst = async (_t: string, _p: string, system?: string) => (system && /ONE instruction/.test(system) ? { dailyUsd: 500, days: 3 } : null);
    const r = await h.plans.suggest(h.owner('t1'), { command: '$20 mỗi ngày' });
    expect(r.input.dailyCents).toBe(2000);
    expect(r.input.days).toBe(3); // the model may fill what the rules did not read
  });
});

describe('rt409 the plan’s own number of AI builds, and the daily reading', () => {
  const today = new Date().toISOString().slice(0, 10);
  const running = (h: ReturnType<typeof harness>, tenantId = 't1') => { for (const p of h.t.adPlan) if (p.tenantId === tenantId) p.input = { ...plan, startDay: today, days: 7 }; };
  const link = async (h: ReturnType<typeof harness>) => { const r = await h.runs.start(h.owner('t1'), 'p1'); const p = await h.runs.pair(r.code, 'Chrome', true); await h.runs.stop(h.owner('t1'), r.id).catch(() => undefined); for (const x of h.t.adRun) x.status = 'stopped'; return p.link as string; };

  it('capFor: the plan’s number wins; blank is the platform default; 0 is none', () => {
    expect(capFor(5, {})).toBe(5);
    expect(capFor(0, {})).toBe(0);
    expect(capFor(null, {})).toBe(30);
    expect(capFor(undefined, { ADS_RUN_MONTHLY_CAP: '12' })).toBe(12);
    expect(capFor(-3, {})).toBe(30);
  });
  it('planToRead: only an approved plan whose days include today, not read lately, at most three a day', () => {
    const p = (id: string, status: string, startDay: string, days = 7) => ({ id, status, input: { ...plan, startDay, days } });
    expect(planToRead([p('a', 'draft', '2026-12-10')], [], '2026-12-14')).toBeNull();
    expect(planToRead([p('a', 'approved', '2026-12-20')], [], '2026-12-14')).toBeNull();
    expect(planToRead([p('a', 'approved', '2026-12-01')], [], '2026-12-14')).toBeNull();
    expect(planToRead([p('a', 'approved', '2026-12-07')], [], '2026-12-14')?.id).toBe('a'); // the day after the last: final numbers
    expect(planToRead([p('b', 'approved', '2026-12-12'), p('a', 'approved', '2026-12-10')], [], '2026-12-14')?.id).toBe('a');
    expect(planToRead([p('a', 'approved', '2026-12-10')], ['a'], '2026-12-14')).toBeNull();
    expect(planToRead([p('a', 'approved', '2026-12-10')], ['x', 'y', 'z'], '2026-12-14')).toBeNull();
  });
  it('off by default: a linked computer is handed nothing on its own', async () => {
    const h = harness(); running(h);
    const token = await link(h);
    expect((await h.runs.claim(token)).run).toBeNull();
    expect(h.t.adRun.filter((r) => r.kind === 'stats')).toHaveLength(0);
  });
  it('switched on by the owner: one read-only run for this salon’s plan, once', async () => {
    const h = harness(); running(h); running(h, 't2');
    const token = await link(h);
    await expect(h.runs.setDailyRead(h.owner('t1', 'STAFF'), true)).rejects.toThrow();
    expect(await h.runs.setDailyRead(h.owner('t1'), true)).toEqual({ on: true });
    const got = await h.runs.claim(token);
    expect(got.run?.token).toBeTruthy();
    const made = h.t.adRun.filter((r) => r.kind === 'stats');
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ tenantId: 't1', planId: 'p1', status: 'reviewing' });
    expect(h.audits.some((a) => a.action === 'ads.run_started' && a.metadata?.auto === true && a.tenantId === 't1')).toBe(true);
    made[0].status = 'passed';
    h.runs.readChecked.clear();
    expect((await h.runs.claim(token)).run).toBeNull(); // already read in the last 20 hours
    expect(h.t.adRun.filter((r) => r.tenantId === 't2' && r.kind === 'stats')).toHaveLength(0);
  });
});
