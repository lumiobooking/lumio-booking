/** rt743 — the hand-made sheets reach every photo post, and the waiting drafts nobody has touched are drawn again in them. */
import { RESTYLE_ACTION, RESTYLE_A_DAY, RESTYLE_A_PASS, RESTYLE_SHOP_DAY, mayRestyle } from './hand-restyle';
import { ANY, handLooks, isHand, topicRefs, TOPIC_TRADES } from './design-topics';
import { recipesFor, suitsCount } from './design-recipes';
import { PlanDraftService } from './plan-draft.service';

type R = Record<string, unknown>;
const NOW = new Date(); const inH = (n: number) => new Date(NOW.getTime() + n * 3_600_000);
const post = (x: R = {}, spec: R = {}): R => ({ id: 'p1', tenantId: 'A', status: 'draft', stage: 'review', designState: 'done', scheduledAt: inH(80), approvedAt: null, reviewRequestedAt: null, designerName: null, message: 'x', channels: ['facebook'], assetIds: ['A-1'], media: [{ url: 'https://cdn/A-drawn.jpg', kind: 'image' }],
  designSpec: { kind: 'photo', headline: 'Fresh set', assetIds: ['A-1'], options: [{ recipe: 'polaroid' }, { recipe: 'arch' }], chosen: 0, rendered: ['https://cdn/A-drawn.jpg', 'https://cdn/A-2.jpg'], ...spec }, ...x });

describe('rt743 every photo post is offered hand-made sheets', () => {
  const said = /^(noel|nammoi|tet|valentine|phunu|phucsinh|halloween|taon|trungthu|giamgia|uudai|hoidap|lichtrong|danhgia)-/;
  it('a post with no day and no subject wears the plain ones: its own trade, no two of a drawing, nothing that speaks of an occasion or an offer', () => {
    for (const t of TOPIC_TRADES) { const own = new Set(topicRefs(t).map((r) => r.key));
      for (let d = 0; d < 30; d += 1) { const got = handLooks(t, ANY, { suits: (k) => suitsCount(k, 1), photos: 1, turn: d, shop: { id: 'shop' } }); expect(got).toHaveLength(3); expect(new Set(got.map((r) => r.key)).size).toBe(3);
        for (const r of got) { expect(own.has(r.key)).toBe(true); expect(r.key).not.toMatch(said); } } }
  });
  it('two of three choices are always hand-made; one turn in three the last is a look of the older library', () => {
    for (const p of [ANY, 'noel', 'uudai']) for (let d = 0; d < 30; d += 1) { const got = recipesFor('SPA', 1, d, { id: 's' }, 1, p); expect(got).toHaveLength(3); expect(got.slice(0, 2).every((r) => isHand(r.key))).toBe(true); expect(isHand(got[2].key)).toBe(d % 3 !== 2); }
  });
  it('two shops of a trade do not run through them in step', () => {
    expect(new Set(Array.from({ length: 30 }, (_, i) => recipesFor('NAIL', 1, 3, { id: `salon-${i}` }, 1, ANY)[0].key)).size).toBeGreaterThan(4);
  });
});

describe('rt743 which waiting draft the machine may draw again', () => {
  it('its own, from a photo, in an older look, days ahead', () => { expect(mayRestyle(post(), NOW)).toBe(true); });
  it.each<[string, R, R]>([
    ['is on the calendar', { status: 'scheduled' }, {}], ['was approved', { approvedAt: NOW }, {}], ['is with the shop for approval', { reviewRequestedAt: NOW }, {}], ['is ready', { stage: 'ready' }, {}], ['a designer has it', { designerName: 'Lan' }, {}],
    ['goes out within two days', { scheduledAt: inH(40) }, {}], ['is being drawn', { designState: 'todo' }, {}], ['wears a picture a person put there', { media: [{ url: 'https://cdn/own.jpg' }] }, {}],
    ['is a reel', {}, { kind: 'reel' }], ['had its look picked by the team', {}, { pickedBy: 'team' }], ['was corrected', {}, { fixes: [{ a: 1 }] }], ['was asked for again by a person', {}, { redo: 1 }], ['has an agreed offer on it', {}, { promo: { headline: 'x' } }],
    ['wears a designer\'s template', {}, { options: [{ template: 't1' }] }], ['was already done', {}, { hand: 1 }], ['was offered the new sheets', {}, { options: [{ recipe: topicRefs('NAIL')[0].key }] }],
  ])('not when it %s', (_n, x, s) => { expect(mayRestyle(post(x, s), NOW)).toBe(false); });
});

describe('rt743 the pass', () => {
  const hit = (w: R) => (r: R) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? (v as { in: unknown[] }).in.includes(r[k]) : true) : r[k] === v));
  const world = (posts: R[], doneToday: R[] = []) => {
    const table = (rows: R[]) => ({ findFirst: async ({ where }: { where: R }) => rows.find(hit(where)) ?? null, findMany: async ({ where }: { where: R }) => rows.filter(hit(where)), findUnique: async ({ where }: { where: R }) => rows.find((r) => r.id === where.id) ?? null });
    const writes: R[] = []; const reads: R[] = []; const log = jest.fn(async (_x: R) => undefined);
    const assets = ['A', 'B'].map((t) => ({ id: `${t}-1`, tenantId: t, url: `https://cdn/${t}-1.jpg`, mediaType: 'photo', category: 'result', framing: null, purgedAt: null, status: 'used' }));
    const db = { setting: table([]), service: table([]), tenant: table(['A', 'B'].map((id) => ({ id, name: `Shop ${id}`, timezone: 'UTC', market: 'US', businessType: 'NAIL' }))),
      auditLog: { findMany: async () => doneToday, count: async () => 0 },
      autopilotAsset: { findMany: async ({ where }: { where: R }) => { reads.push(where); return assets.filter(hit(where)); }, findFirst: async () => null },
      scheduledPost: { findMany: async ({ where }: { where: R }) => (where.tenantId ? posts.filter((p) => p.tenantId === where.tenantId) : posts.filter((p) => p.status === 'draft')), findFirst: async () => null,
        updateMany: async (a: { where: R; data: R }) => { writes.push(a as unknown as R); const m = posts.filter(hit(a.where)); m.forEach((p) => Object.assign(p, a.data)); return { count: m.length }; } } };
    const svc = new PlanDraftService(db as never, { kitForTenant: async () => null } as never, { log } as never); return { svc, writes, reads, log, posts };
  };
  const many = (t: string, n: number) => Array.from({ length: n }, (_, i) => post({ id: `${t}${i}`, tenantId: t, assetIds: [`${t}-1`] }, { assetIds: [`${t}-1`] }));

  it('sends the post back to be drawn: same words, same photo, hand-made choices, old picture kept until then', async () => {
    const w = world([post()]); expect(await w.svc.restyleWaiting(NOW)).toBe(1); const p = w.posts[0]; const s = p.designSpec as R;
    expect(p.designState).toBe('todo'); expect(p.status).toBe('draft'); expect(s.hand).toBe(1); expect(s.headline).toBe('Fresh set'); expect(s.assetIds).toEqual(['A-1']); expect((p.media as { url: string }[])[0].url).toBe('https://cdn/A-drawn.jpg');
    expect((s.options as { recipe: string }[]).slice(0, 2).every((o) => isHand(o.recipe))).toBe(true);
    expect(w.log.mock.calls[0][0]).toMatchObject({ tenantId: 'A', action: RESTYLE_ACTION, resourceId: 'p1' });
    p.designState = 'done'; expect(await w.svc.restyleWaiting(NOW)).toBe(0); // once, never twice
  });
  it('each shop\'s post is written and its photo read under that shop alone', async () => {
    const w = world([...many('A', 1), ...many('B', 1)]); expect(await w.svc.restyleWaiting(NOW)).toBe(2);
    for (const x of w.writes) { const q = x.where as R; expect(q.tenantId).toBe(String(q.id)[0]); expect(q.status).toBe('draft'); expect(q.approvedAt).toBeNull(); }
    expect(w.reads.length).toBeGreaterThan(0); for (const q of w.reads) expect(['A', 'B']).toContain(q.tenantId);
    for (const p of w.posts) expect((p.designSpec as { assetIds: string[] }).assetIds).toEqual([`${p.tenantId}-1`]);
  });
  it('another shop\'s photo named on a post is not used: the post is left as it is and not asked about again', async () => {
    const w = world([post({ assetIds: ['B-1'] }, { assetIds: ['B-1'] })]); expect(await w.svc.restyleWaiting(NOW)).toBe(0); expect(w.writes).toHaveLength(0); expect(w.posts[0].designState).toBe('done');
    const n = w.reads.length; expect(await w.svc.restyleWaiting(NOW)).toBe(0); expect(w.reads).toHaveLength(n);
  });
  it('a few at a time, a few a shop a day, and a limit for the platform', async () => {
    expect(await world(many('A', 9)).svc.restyleWaiting(NOW)).toBe(RESTYLE_A_PASS);
    expect(await world(many('A', 9), Array.from({ length: RESTYLE_SHOP_DAY }, () => ({ tenantId: 'A' }))).svc.restyleWaiting(NOW)).toBe(0);
    expect(await world(many('A', 9), Array.from({ length: RESTYLE_A_DAY }, () => ({ tenantId: 'B' }))).svc.restyleWaiting(NOW)).toBe(0);
  });
  it('and can be turned off', async () => { process.env.HAND_RESTYLE = 'false'; try { expect(await world([post()]).svc.restyleWaiting(NOW)).toBe(0); } finally { delete process.env.HAND_RESTYLE; } });
});
