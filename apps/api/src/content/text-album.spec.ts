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
import { albumAsk, cleanAlbum, isAlbumSlot, splitAlbum, ALBUM_CTA } from './text-album';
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
