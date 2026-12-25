/**
 * rt651 — an album made of words, for a knowledge day with no picture in the library.
 * What must hold: only knowledge subjects get one; its words are trusted only as far as their shape (no price,
 * figure, link); a short or missing album is no album; the API draws four real sheets; a draft made this way is
 * marked for drawing with no photo of any shop on it, and reads the token's tenant only.
 */
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../common/llm', () => ({ ...jest.requireActual('../common/llm'), chat: jest.fn() }));
import { chat as llmChat } from '../common/llm';
import { albumAsk, baAsk, cleanAlbum, cleanBeforeAfter, isAlbumSlot, splitAlbum, splitBeforeAfter, ALBUM_CTA, BA_LABELS } from './text-album';
import { pickBeforeAfter, PAIR_HOURS, type BinItem } from './plan-draft';
import { loadDrawer } from './design-server';
import { PlanDraftService } from './plan-draft.service';

const REPLY = `Gel or acrylic

Not sure which set is right for you? Here is the short version.

Book online today!

SLIDES:
KICKER: Nail care 101
TITLE: Gel or acrylic?
SUB: The quick answer, so you book the right set.
A: Gel | You like a natural, flexible feel | Your nails are short to medium | You want a glossy finish
B: Acrylic | You want extra length or a bold shape | You are hard on your hands | You love detailed nail art
CLOSE: Tell us how you use your hands and we will help you choose.`;

describe('rt651 — the album\'s words', () => {
  it('only knowledge subjects are told in words alone', () => {
    expect(['tips', 'faq', 'home'].map((s) => isAlbumSlot(s as never))).toEqual([true, true, true]);
    for (const s of ['team', 'space', 'result', 'brand', 'review', 'offer', 'process', 'problem', 'hero', 'new', 'engage', 'book']) expect([s, isAlbumSlot(s as never)]).toEqual([s, false]);
    expect(isAlbumSlot(null)).toBe(false);
  });
  it('the ask forbids prices, figures and promises', () => {
    expect(albumAsk()).toMatch(/No prices, no figures, no time spans, no promise of a result/);
  });
  it('reads a sound reply: the caption stays the caption, the album has its two parts and the fixed call to book', () => {
    const r = splitAlbum(REPLY, 'en');
    expect(r.body).toContain('Book online today!');
    expect(r.body).not.toContain('SLIDES');
    expect(r.album).toMatchObject({ kicker: 'Nail care 101', title: 'Gel or acrylic?', cta: ALBUM_CTA.en });
    expect(r.album!.panels.map((p) => [p.word, p.points.length])).toEqual([['Gel', 3], ['Acrylic', 3]]);
    expect(splitAlbum(REPLY, 'vi').album!.cta).toBe(ALBUM_CTA.vi);
  });
  it('a price, a figure, a link or a missing part means no album at all', () => {
    expect(splitAlbum(REPLY.replace('You want a glossy finish', 'Only $35 this week'), 'en').album).toBeNull();
    expect(splitAlbum(REPLY.replace('You love detailed nail art', 'Lasts 3 weeks'), 'en').album).toBeNull();
    expect(splitAlbum(REPLY.replace('we will help you choose', 'see www.example.com'), 'en').album).toBeNull();
    expect(splitAlbum(REPLY.replace(/\nB: .*/, ''), 'en').album).toBeNull();
    expect(splitAlbum(REPLY.replace(' | You want a glossy finish', ''), 'en').album).toBeNull();
    expect(splitAlbum('Just a caption.', 'en')).toEqual({ body: 'Just a caption.', album: null });
  });
  it('a stored album is trusted only as far as its shape', () => {
    expect(cleanAlbum(null)).toBeNull();
    expect(cleanAlbum({ title: 'x', close: 'y', panels: [{ word: 'A', points: ['one'] }] })).toBeNull();
    expect(cleanAlbum({ ...splitAlbum(REPLY, 'en').album, turn: 2 })!.turn).toBe(2);
  });
});

describe('rt651 — the API draws it', () => {
  const lib = path.join(__dirname, '..', '..', 'dist', 'design-lib');
  const built = fs.existsSync(path.join(lib, 'design-text-album.js'));
  (built ? it : it.skip)('four sheets of 1080×1350, each a JPEG, different for another shop and for another turn', async () => {
    const d = loadDrawer(() => undefined, { lib, fonts: path.join(__dirname, '..', '..', 'assets', 'design-fonts') });
    if (!d?.textAlbum) return; // no canvas library on this machine: the browsers' path is unchanged
    const album = splitAlbum(REPLY, 'en').album as unknown as Record<string, unknown>;
    const a = await d.textAlbum(album, { salon: 'Shop A', accent: '#A8324B', industry: 'NAIL' });
    expect(a.length).toBe(4);
    for (const b of a) { expect(b.subarray(0, 2).toString('hex')).toBe('ffd8'); expect(b.length).toBeGreaterThan(20_000); }
    const other = await d.textAlbum(album, { salon: 'Shop B', accent: '#2F6F5E', sig: { voice: 'soft', paper: 'cool' }, industry: 'SPA' });
    expect(other[0].equals(a[0])).toBe(false);
    const turned = await d.textAlbum({ ...album, turn: 1 }, { salon: 'Shop A', accent: '#A8324B', industry: 'NAIL' });
    expect(turned[0].equals(a[0])).toBe(false);
  });
});

describe('rt651 — a knowledge day with an empty library is drafted as an album', () => {
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const make = (slot: string) => {
    const wheres: Record<string, unknown>[] = []; const updates: Record<string, unknown>[] = []; const saved: Record<string, unknown>[] = [];
    const sheet = { [future]: { day: future, topic: 'Gel or acrylic', detail: `Chủ đề: ${slot} · Mục tiêu: Chuyên môn`, format: 'Bộ ảnh', pillar: 'education', air: [] } };
    const note = <T,>(q: { where?: Record<string, unknown> }, out: T): T => { if (q?.where) wheres.push(q.where); return out; };
    const prisma = {
      setting: { findFirst: jest.fn(async (q: { where: { key: string } }) => note(q, /content_plan_sheet/.test(q.where.key) && q.where.key.endsWith(`:${future.slice(0, 7)}`) ? { value: sheet } : null)), findUnique: jest.fn(async () => null), update: jest.fn(async () => null), create: jest.fn(async () => null), upsert: jest.fn(async () => null), findMany: jest.fn(async () => []) },
      scheduledPost: { findMany: jest.fn(async (q: never) => note(q, [])), findFirst: jest.fn(async (q: never) => note(q, null)), updateMany: jest.fn(async (q: { where: Record<string, unknown>; data: Record<string, unknown> }) => { wheres.push(q.where); updates.push(q.data); return { count: 1 }; }), deleteMany: jest.fn(async () => ({ count: 0 })) },
      autopilotAsset: { findMany: jest.fn(async (q: never) => note(q, [])), count: jest.fn(async () => 0) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Shop', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL', branding: { accentColor: '#A8324B' } })) },
      service: { findMany: jest.fn(async () => []) },
    };
    const publisher = { save: jest.fn(async (_w: unknown, body: Record<string, unknown>) => { saved.push(body); return { id: 'post-1' }; }), kitForTenant: jest.fn(async () => null) };
    return { svc: new PlanDraftService(prisma as never, publisher as never), wheres, updates, saved };
  };
  const user = { userId: 'u', email: 't@lumio', tenantId: 'tenant-A', role: 'SALON_ADMIN', supportSession: true } as never;
  const draft = (svc: PlanDraftService) => (svc as unknown as { draftFor(t: string, d: string, u: unknown): Promise<unknown> }).draftFor('tenant-A', future, user);
  beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test'; (llmChat as jest.Mock).mockReset().mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: REPLY }], usage: { model: 'm', input: 1, output: 1 } } }); });
  afterEach(() => { delete process.env.ANTHROPIC_API_KEY; });

  it('one call writes caption and album; the post waits for drawing with no photo, in the shop\'s own colours', async () => {
    const m = make('Kiến thức hữu ích');
    await draft(m.svc);
    expect(llmChat).toHaveBeenCalledTimes(1);
    expect(String((llmChat as jest.Mock).mock.calls[0][0].messages[0].content)).toContain('SLIDES:');
    expect(m.saved[0]).toMatchObject({ media: [], status: 'draft' });
    expect(String(m.saved[0].teamNote)).toContain('bộ ảnh chữ 4 trang');
    expect(String(m.saved[0].message)).not.toContain('SLIDES');
    const spec = m.updates.find((u) => u.designState === 'todo')!.designSpec as Record<string, unknown>;
    expect(spec).toMatchObject({ kind: 'photo', assetIds: [], accent: '#A8324B', lang: 'en', salon: 'Shop' });
    expect((spec.text as { title: string }).title).toBe('Gel or acrylic?');
    expect(spec.options).toBeUndefined();
    expect(m.wheres.filter((w) => 'tenantId' in w).every((w) => w.tenantId === 'tenant-A')).toBe(true);
  });
  it('a subject that needs the real picture is never drawn in words: no album is asked for, the draft waits for a person', async () => {
    const m = make('Giới thiệu đội ngũ');
    await draft(m.svc);
    expect(String((llmChat as jest.Mock).mock.calls[0][0].messages[0].content)).not.toContain('SLIDES:');
    expect(m.updates.some((u) => u.designState === 'todo')).toBe(false);
    expect(String(m.saved[0].teamNote)).toContain('Kho chưa có ảnh/clip hợp');
  });
  it('an album that comes back unsound is dropped: the draft is made as before', async () => {
    (llmChat as jest.Mock).mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: REPLY.replace('You want a glossy finish', 'Only $35 this week') }], usage: {} } });
    const m = make('Câu hỏi thường gặp');
    await draft(m.svc);
    expect(m.updates.some((u) => u.designState === 'todo')).toBe(false);
    expect(String(m.saved[0].teamNote)).toContain('Kho chưa có ảnh/clip hợp');
  });
});

// ------------------------------------------------------------------ rt653: the before/after album

const BA_REPLY = `Lifting gel

Gel lifting at the edges? It usually starts with prep.

Book online today!

SLIDES:
QUESTION: My gel lifts at the edges after a few days.
LEAD: Here is how we handle it, step by step.
STEP: Careful prep | Cuticle work and a clean, dry nail plate first.
STEP: Thin, even layers | Each one cured fully before the next.
STEP: Sealed free edge | The tip is capped so water stays out.`;

describe('rt653 — the before/after album\'s words', () => {
  it('the ask says how the trade handles it in general, never what happened to one customer', () => {
    expect(baAsk()).toMatch(/Do not say what happened to one customer, do not promise how long a result lasts/);
  });
  it('reads a sound reply; the labels and the call to book are fixed words in the shop\'s language', () => {
    const r = splitBeforeAfter(BA_REPLY, 'en');
    expect(r.body).not.toContain('SLIDES');
    expect(r.ba).toMatchObject({ question: 'My gel lifts at the edges after a few days.', before: 'Before', after: 'After', cta: ALBUM_CTA.en });
    expect(r.ba!.steps.map((x) => x.head)).toEqual(['Careful prep', 'Thin, even layers', 'Sealed free edge']);
    expect(splitBeforeAfter(BA_REPLY, 'vi').ba).toMatchObject({ before: BA_LABELS.vi.before, after: BA_LABELS.vi.after });
  });
  it('a figure, a price, or fewer than three steps means no album', () => {
    expect(splitBeforeAfter(BA_REPLY.replace('after a few days', 'after 3 days'), 'en').ba).toBeNull();
    expect(splitBeforeAfter(BA_REPLY.replace('Each one cured fully before the next.', 'Only $5 more.'), 'en').ba).toBeNull();
    expect(splitBeforeAfter(BA_REPLY.replace(/\nSTEP: Sealed.*/, ''), 'en').ba).toBeNull();
    expect(cleanBeforeAfter({ question: 'q' })).toBeNull();
    expect(cleanBeforeAfter({ ...splitBeforeAfter(BA_REPLY, 'en').ba, turn: 3 })!.turn).toBe(3);
  });
});

describe('rt653 — pairing a before with its after', () => {
  const T = new Date('2027-01-10T12:00:00Z').getTime();
  const it0 = (id: string, hoursLater: number, o: Partial<BinItem> = {}): BinItem => ({ id, url: `https://cdn/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: '', quality: 70, flags: [], faceOk: true, createdAt: new Date(T + hoursLater * 3_600_000), ...o });
  const before = it0('b', 0, { flags: ['before'], category: 'result' });
  it('takes the finished photo sent closest in time to the before', () => {
    expect(pickBeforeAfter([before, it0('far', 20), it0('near', 1)], new Set())!.map((a) => a.id)).toEqual(['b', 'near']);
  });
  it('no finished photo within a day of the before → no pair: two customers are never put side by side as one', () => {
    expect(pickBeforeAfter([before, it0('later', PAIR_HOURS + 2)], new Set())).toBeNull();
    expect(pickBeforeAfter([it0('a', 0), it0('c', 1)], new Set())).toBeNull(); // no "before" at all
  });
  it('never a clip, a file already in a post, an uncleared face, another shop\'s name, a blurry one, or a non-result as the after', () => {
    for (const bad of [it0('x', 1, { mediaType: 'video' }), it0('x', 1, { flags: ['face'], faceOk: false }), it0('x', 1, { flags: ['other_shop'] }), it0('x', 1, { flags: ['blurry'] }), it0('x', 1, { category: 'interior' })]) expect(pickBeforeAfter([before, bad], new Set())).toBeNull();
    expect(pickBeforeAfter([before, it0('x', 1)], new Set(['https://cdn/x.jpg']))).toBeNull();
    expect(pickBeforeAfter([before, it0('x', 1)], new Set(), new Set(['https://cdn/b.jpg']))).toBeNull();
  });
});

describe('rt653 — the API draws the before/after album', () => {
  const lib = path.join(__dirname, '..', '..', 'dist', 'design-lib');
  const built = fs.existsSync(path.join(lib, 'design-text-album.js'));
  (built ? it : it.skip)('three sheets, each a JPEG', async () => {
    const d = loadDrawer(() => undefined, { lib, fonts: path.join(__dirname, '..', '..', 'assets', 'design-fonts') });
    if (!d?.beforeAfter || !d.textAlbum) return;
    // two real JPEGs to stand for the shop's photos
    const pics = await d.textAlbum(splitAlbum(REPLY, 'en').album as unknown as Record<string, unknown>, { salon: 'S', accent: '#A8324B' });
    const out = await d.beforeAfter(splitBeforeAfter(BA_REPLY, 'en').ba as unknown as Record<string, unknown>, { salon: 'Shop A', accent: '#A8324B', industry: 'NAIL' }, pics[0], pics[1]);
    expect(out.length).toBe(3);
    for (const b of out) { expect(b.subarray(0, 2).toString('hex')).toBe('ffd8'); expect(b.length).toBeGreaterThan(20_000); }
  });
});

describe('rt653 — "Vấn đề và giải pháp" is drafted around the shop\'s own pair', () => {
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const asset = (id: string, flags: string[], minsAgo: number) => ({ id, url: `https://cdn/${id}.jpg`, posterUrl: null, mediaType: 'photo', category: 'result', subject: id, quality: 70, flags, faceOk: true, createdAt: new Date(Date.now() - minsAgo * 60_000), framing: null });
  const make = (assets: ReturnType<typeof asset>[]) => {
    const wheres: Record<string, unknown>[] = []; const updates: Record<string, unknown>[] = []; const saved: Record<string, unknown>[] = [];
    const sheet = { [future]: { day: future, topic: 'Gel lifting', detail: 'Chủ đề: Vấn đề và giải pháp · Mục tiêu: Thuyết phục', format: 'Bộ ảnh', pillar: 'education', air: [] } };
    const note = <T,>(q: { where?: Record<string, unknown> }, out: T): T => { if (q?.where) wheres.push(q.where); return out; };
    const prisma = {
      setting: { findFirst: jest.fn(async (q: { where: { key: string } }) => note(q, /content_plan_sheet/.test(q.where.key) && q.where.key.endsWith(`:${future.slice(0, 7)}`) ? { value: sheet } : null)), findUnique: jest.fn(async () => null), update: jest.fn(async () => null), create: jest.fn(async () => null), upsert: jest.fn(async () => null), findMany: jest.fn(async () => []) },
      scheduledPost: { findMany: jest.fn(async (q: never) => note(q, [])), findFirst: jest.fn(async (q: never) => note(q, null)), updateMany: jest.fn(async (q: { where: Record<string, unknown>; data: Record<string, unknown> }) => { wheres.push(q.where); updates.push(q.data); return { count: 1 }; }), deleteMany: jest.fn(async () => ({ count: 0 })) },
      autopilotAsset: { findMany: jest.fn(async (q: never) => note(q, assets)), count: jest.fn(async () => assets.length) },
      tenant: { findUnique: jest.fn(async () => ({ name: 'Shop', timezone: 'America/Chicago', market: 'US', businessType: 'NAIL', branding: { accentColor: '#A8324B' } })) },
      service: { findMany: jest.fn(async () => []) },
    };
    const publisher = { save: jest.fn(async (_w: unknown, body: Record<string, unknown>) => { saved.push(body); return { id: 'post-1' }; }), kitForTenant: jest.fn(async () => null) };
    return { svc: new PlanDraftService(prisma as never, publisher as never), wheres, updates, saved };
  };
  const user = { userId: 'u', email: 't@lumio', tenantId: 'tenant-A', role: 'SALON_ADMIN', supportSession: true } as never;
  const draft = (svc: PlanDraftService) => (svc as unknown as { draftFor(t: string, d: string, u: unknown): Promise<unknown> }).draftFor('tenant-A', future, user);
  beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test'; (llmChat as jest.Mock).mockReset().mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: BA_REPLY }], usage: {} } }); });
  afterEach(() => { delete process.env.ANTHROPIC_API_KEY; });

  it('a pair sent together → the post waits for its three sheets, carries NO bare photo meanwhile, and tells the team to check the two are one customer', async () => {
    const m = make([asset('bef', ['before'], 60), asset('aft', [], 30), asset('other', [], 60 * 24 * 9)]);
    await draft(m.svc);
    expect(llmChat).toHaveBeenCalledTimes(1);
    expect(m.saved[0].media).toEqual([]);
    expect(String(m.saved[0].teamNote)).toContain('CÙNG MỘT KHÁCH');
    const todo = m.updates.find((u) => u.designState === 'todo')!;
    expect(todo.assetIds).toEqual(['bef', 'aft']);
    expect((todo.designSpec as { ba: { question: string }; options?: unknown }).ba.question).toContain('My gel lifts');
    expect((todo.designSpec as { options?: unknown }).options).toBeUndefined();
    expect(m.wheres.filter((w) => 'tenantId' in w).every((w) => w.tenantId === 'tenant-A')).toBe(true);
  });
  it('no "before" in the library → the day is drafted the ordinary way, from finished photos', async () => {
    const m = make([asset('aft', [], 30), asset('aft2', [], 40), asset('aft3', [], 50)]);
    await draft(m.svc);
    expect(String((llmChat as jest.Mock).mock.calls[0][0].messages[0].content)).not.toContain('QUESTION:');
    expect((m.saved[0].media as unknown[]).length).toBeGreaterThan(0);
    expect(m.updates.some((u) => !!(u.designSpec as { ba?: unknown } | undefined)?.ba)).toBe(false);
  });
  it('words that come back unsound → no album, and the "before" photo is still never posted', async () => {
    (llmChat as jest.Mock).mockResolvedValue({ ok: true, reply: { content: [{ type: 'text', text: BA_REPLY.replace('after a few days', 'after 3 days') }], usage: {} } });
    const m = make([asset('bef', ['before'], 60), asset('aft', [], 30)]);
    await draft(m.svc);
    expect((m.saved[0].media as { url: string }[]).map((x) => x.url)).not.toContain('https://cdn/bef.jpg');
    expect(m.updates.some((u) => !!(u.designSpec as { ba?: unknown } | undefined)?.ba)).toBe(false);
  });
});
