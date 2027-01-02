/** rt743 — the hand-made sheets reach every photo post, and the waiting drafts nobody has touched are drawn again in them. */
import { REELS_A_DAY, REELS_A_PASS, RESTYLE_REEL_ACTION, mayRestyleReel, mayRetry, twinReels, RESTYLE_ACTION, RESTYLE_A_DAY, RESTYLE_A_PASS, RESTYLE_SHOP_DAY, mayRestyle } from './hand-restyle';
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

const DRAWN_AT = Date.UTC(2026, 11, 30, 6, 0);
describe('rt745 the reels are filmed again too, and a post given up on gets one more go', () => {
  const FILMED = new Date(DRAWN_AT - 3_600_000);
  const reel = (x: R = {}, spec: R = {}): R => ({ ...post(), media: [{ url: 'https://cdn/reel.mp4', kind: 'video' }], updatedAt: FILMED, designSpec: { kind: 'reel', cut: 'plain', headline: 'Fresh set', assetIds: ['A-1'], story: { kind: 'detail', lines: ['One', 'Two'] }, ...spec }, ...x });
  const world = (posts: R[], logs: R[] = [], today: R[] = []) => {
    const writes: { where: R; data: R }[] = []; const log = jest.fn(async (_x: R) => undefined); const reads: R[] = [];
    const assets = ['A', 'B'].map((t) => ({ id: `${t}-1`, tenantId: t, url: `https://cdn/${t}-1.mp4`, posterUrl: null, mediaType: 'video', category: 'result', framing: null, purgedAt: null }));
    const none = { findFirst: async () => null, findMany: async () => [], findUnique: async () => null, count: async () => 0 };
    const db = { setting: none, service: none, tenant: { ...none, findUnique: async ({ where }: { where: R }) => ({ id: where.id, name: `Shop ${where.id}`, timezone: 'UTC', market: 'US', businessType: 'NAIL' }) },
      auditLog: { findMany: async () => today, findFirst: async ({ where }: { where: R }) => logs.find((l) => l.tenantId === where.tenantId && l.resourceId === where.resourceId) ?? null, count: async () => 0 },
      autopilotAsset: { ...none, findMany: async ({ where }: { where: { tenantId: string; id: { in: string[] } } }) => { reads.push(where as unknown as R); return assets.filter((a) => a.tenantId === where.tenantId && where.id?.in?.includes(a.id)); } },
      scheduledPost: { ...none, findMany: async ({ where }: { where: R }) => posts.filter((p) => (where.tenantId ? p.tenantId === where.tenantId : p.designState === where.designState)),
        updateMany: async (a: { where: R; data: R }) => { writes.push(a); const m = posts.filter((p) => p.id === a.where.id && p.tenantId === a.where.tenantId); m.forEach((p) => Object.assign(p, a.data)); return { count: m.length }; } } };
    return { svc: new PlanDraftService(db as never, { kitForTenant: async () => null } as never, { log } as never), writes, log, posts, reads };
  };
  const filmed = (id: string, t = 'A', at = FILMED, action = 'autopilot.designed') => ({ tenantId: t, resourceId: id, action, createdAt: at });

  it('a reel the machine filmed before there were templates, untouched since, is queued; the old one stays on the post', async () => {
    const w = world([reel()], [filmed('p1')]); expect(await w.svc.restyleReels(NOW)).toBe(1); const p = w.posts[0];
    expect(p.designState).toBe('todo'); expect((p.media as R[])[0].url).toBe('https://cdn/reel.mp4'); expect(p.designSpec).toMatchObject({ kind: 'reel', hand: 3, tv: 2, was: 'https://cdn/reel.mp4' }); expect(typeof (p.designSpec as R).tpl).toBe('string');
    expect(w.log.mock.calls[0][0]).toMatchObject({ tenantId: 'A', action: RESTYLE_REEL_ACTION, resourceId: 'p1' });
  });
  it.each<[string, R, R[]]>([
    ['the staff saved the post after it was filmed', { updatedAt: new Date(DRAWN_AT - 1_000_000) }, [filmed('p1')]],
    ['something else was done to it last', {}, [filmed('p1', 'A', FILMED, 'content.design_choose')]], ['only another shop has a line for it', {}, [filmed('p1', 'B')]], ['the shop approved it', { approvedAt: NOW }, [filmed('p1')]],
  ])('not when %s', async (_n, x, logs) => { const w = world([reel(x)], logs); expect(await w.svc.restyleReels(NOW)).toBe(0); expect(w.writes).toHaveLength(0); });
  it('not a raw clip, not one a person asked for again', () => { expect(mayRestyleReel(reel(), NOW)).toBe(true); expect(mayRestyleReel(reel({}, { cut: undefined }), NOW)).toBe(false); expect(mayRestyleReel(reel({}, { redo: 2 }), NOW)).toBe(false); });
  it('rt762: once for the templates — also a reel the machine already went back to for the hand-made pieces; never one made since, nor one a person asked for after', () => {
    expect(mayRestyleReel(reel({}, { hand: 1, redo: 1 }), NOW)).toBe(true); expect(mayRestyleReel(reel({}, { tv: 1 }), NOW)).toBe(false); expect(mayRestyleReel(reel({}, { tv: 1, tpl: 'tear', hand: 2, redo: 1 }), NOW)).toBe(false); expect(mayRestyleReel(reel({}, { redo: 1 }), NOW)).toBe(false); expect(mayRestyleReel(reel({}, { cut: 'spoken' }), NOW)).toBe(false);
  });
  it('rt763: one in a template that an earlier waiting reel of the same shop wears is drawn in another; the first keeps its own, another shop\'s does not count', async () => {
    const t = (id: string, tenantId: string, d: number) => reel({ id, tenantId, scheduledAt: new Date(NOW.getTime() + d * 86_400_000) }, { assetIds: [`${tenantId}-1`], tv: 1, tpl: 'tear', cut: 'tpl:tear' }); const posts = [t('1', 'A', 4), t('2', 'B', 5), t('3', 'A', 6)];
    expect([...twinReels(posts)]).toEqual(['3']); expect(mayRestyleReel(posts[2], NOW, true)).toBe(true); expect(mayRestyleReel({ ...posts[2], designSpec: { ...(posts[2].designSpec as R), tv: 2 } }, NOW, true)).toBe(false);
    const w = world(posts, posts.map((p) => filmed(String(p.id), String(p.tenantId)))); expect(await w.svc.restyleReels(NOW)).toBe(1); expect(w.posts.map((p) => p.designState)).toEqual(['done', 'done', 'todo']); const s = w.posts[2].designSpec as R; expect(s.tpl).not.toBe('tear'); expect(s.hand).toBe(3); expect(mayRestyleReel({ ...w.posts[2], designState: 'done', designSpec: { ...s, cut: `tpl:${String(s.tpl)}` } }, NOW, true)).toBe(false);
  });
  it('two at a time, with a limit for the day', async () => {
    const posts = ['1', '2', '3'].map((i) => reel({ id: i, tenantId: i === '3' ? 'B' : 'A' }, { assetIds: [i === '3' ? 'B-1' : 'A-1'] })); const logs = posts.map((p) => filmed(String(p.id), String(p.tenantId)));
    const w = world(posts, logs); expect(await w.svc.restyleReels(NOW)).toBe(REELS_A_PASS); for (const x of w.writes) expect(x.where.tenantId).toBe('A');
    expect(await world([reel()], [filmed('p1')], Array.from({ length: REELS_A_DAY }, () => ({ tenantId: 'B' }))).svc.restyleReels(NOW)).toBe(0);
  });

  it('a post given up on while it still shows the raw file is queued once more, once', async () => {
    const w = world([reel({ designState: 'skipped', media: [{ url: 'https://cdn/A-1.mp4', kind: 'video' }] }, { cut: undefined })]); expect(await w.svc.retrySkipped(NOW)).toBe(1);
    expect(w.posts[0].designState).toBe('todo'); expect(w.writes[0].where).toMatchObject({ tenantId: 'A', designState: 'skipped', approvedAt: null }); expect(mayRetry(w.posts[0].designSpec)).toBe(false);
  });
  it('and one still wearing the picture it had when a new design was asked for', async () => { expect(await world([reel({ designState: 'skipped' }, { was: 'https://cdn/reel.mp4' })]).svc.retrySkipped(NOW)).toBe(1); });
  it('never one that wears what a person put there, nor another shop\'s file', async () => {
    const own = world([reel({ designState: 'skipped', media: [{ url: 'https://cdn/staff.mp4', kind: 'video' }] }, { was: 'https://cdn/reel.mp4' })]); expect(await own.svc.retrySkipped(NOW)).toBe(0); expect(own.writes).toHaveLength(0);
    const cross = world([reel({ designState: 'skipped', media: [{ url: 'https://cdn/B-1.mp4', kind: 'video' }] }, { assetIds: ['B-1'] })]); expect(await cross.svc.retrySkipped(NOW)).toBe(0); for (const q of cross.reads) expect(q.tenantId).toBe('A');
  });
});
