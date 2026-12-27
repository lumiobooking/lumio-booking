import { UserRole } from '@prisma/client';
import { FIXES_PER_DAY, FIX_ACTION, applyFix, fixClips, fixFields, fixQuestion, parseFix, pinOf, quickFix } from './design-fix';
import { PlanDraftService } from './plan-draft.service';

/** rt698 — a wrong detail is corrected and the design is kept; "Thiết kế lại toàn bộ" is the other, separate thing. */
describe('rt698 — what can be corrected, and how a correction is read and applied (pure)', () => {
  const photo = { kind: 'photo', headline: 'Fresh Pedcure Day', sub: 'Book now', salon: 'Lux Nail Spa', link: 'lux.example/book', accent: '#B4536A', assetIds: ['a1', 'a2'], layout: 'x', redo: 2, sig: { voice: 'soft' },
    options: [{ recipe: 'taped-polaroid' }, { recipe: 'pro-twin-crop' }, { recipe: 'craft-riso' }], rendered: ['https://m/1.jpg', 'https://m/2.jpg', 'https://m/3.jpg'], chosen: 1, pickedBy: 'ai', judge: { pick: 1 }, sized: { wide: {} }, cover: 'https://m/2.jpg' };
  const reel = { kind: 'reel', headline: 'Gel vs Acrylic', sub: 'Book your set', salon: 'Lux Nail Spa', link: 'lux.example/book', accent: '#B4536A', assetIds: ['c1', 'c2', 'c3'], reel: 'board', vary: 77, dress: 'craft', tag: 'Pedicure · 45 min', proof: '4.9 ★ on Google',
    story: { kind: 'steps', by: 'clip', lines: ['Shape the nail', 'Paint two coats', 'Seal the edge'] }, cut: 'board' };

  it('lists every piece of wording a design carries, and nothing that is not wording', () => {
    expect(fixFields(photo).map((f) => f.path.join('.'))).toEqual(['headline', 'sub']);
    expect(fixFields(reel).map((f) => f.path.join('.'))).toEqual(['headline', 'sub', 'tag', 'proof', 'story.lines.0', 'story.lines.1', 'story.lines.2']);
    expect(fixFields(reel).filter((f) => f.removable).map((f) => f.path[0])).toEqual(['tag', 'proof', 'story', 'story', 'story']);
    expect(fixFields(null)).toEqual([]); expect(fixFields({ kind: 'photo' })).toEqual([]);
    expect(fixClips(reel, [{ id: 'c2', mediaType: 'video', category: 'process' }]).map((c) => c.id)).toEqual(['c1', 'c2', 'c3']); expect(fixClips(photo)).toEqual([]);
    const q = fixQuestion({ shop: 'Lux', trade: 'nail salon', language: 'English', kind: 'a picture post', fields: fixFields(photo), clips: [], accent: '#B4536A', music: null, prompt: 'sai chính tả' });
    expect(q).toContain('f1'); expect(q).toContain('Fresh Pedcure Day'); expect(q).toContain('sai chính tả'); expect(q).not.toContain('taped-polaroid'); // the look is not offered for change
  });

  it('a correction changes that one thing; the look, the layout, the photos and every other word stay exactly as they were', () => {
    const r = applyFix(photo, { understood: '', changes: [{ id: 'f1', text: 'Fresh Pedicure Day' }], cannot: '' }, 'en', 'Lux Nail Spa');
    expect(r.applied).toHaveLength(1); expect(r.spec.headline).toBe('Fresh Pedicure Day');
    for (const k of ['kind', 'sub', 'salon', 'link', 'accent', 'assetIds', 'layout', 'redo', 'sig', 'options', 'cover']) expect(r.spec[k]).toEqual((photo as Record<string, unknown>)[k]);
    // the picture keeps the look it wore, and what was drawn from the wrong word is cleared so it is drawn again
    expect(r.spec.pin).toBe(1); expect(pinOf(r.spec, 3)).toBe(1); for (const k of ['rendered', 'chosen', 'pickedBy', 'judge', 'sized']) expect(k in r.spec).toBe(false);
    expect(photo.headline).toBe('Fresh Pedcure Day'); expect(photo.rendered).toHaveLength(3); // the spec handed in is not touched
  });

  it('a reel keeps its cut: the same edit, seed and dress — only the word, the colour, the music or the clip asked for moves', () => {
    const r = applyFix(reel, { understood: '', changes: [{ id: 'f6', text: 'Paint three thin coats' }, { accent: '#2F5D3A' }, { music: false }, { id: 'f4', remove: true }], cannot: '' }, 'en', 'Lux Nail Spa');
    expect(r.applied).toHaveLength(4); expect((r.spec.story as { lines: string[] }).lines).toEqual(['Shape the nail', 'Paint three thin coats', 'Seal the edge']);
    expect(r.spec.accent).toBe('#2F5D3A'); expect(r.spec.music).toBe(false); expect('proof' in r.spec).toBe(false);
    for (const k of ['reel', 'vary', 'dress', 'assetIds', 'headline', 'sub', 'tag']) expect(r.spec[k]).toEqual((reel as Record<string, unknown>)[k]); expect('pin' in r.spec).toBe(false);
  });

  it('a clip is dropped or put first, and a line that belongs to a clip goes with it', () => {
    const drop = applyFix(reel, { understood: '', changes: [{ clip: 'c2', do: 'remove' }], cannot: '' }, 'en');
    expect(drop.spec.assetIds).toEqual(['c1', 'c3']); expect((drop.spec.story as { lines: string[] }).lines).toEqual(['Shape the nail', 'Seal the edge']);
    const first = applyFix(reel, { understood: '', changes: [{ clip: 'c3', do: 'first' }], cannot: '' }, 'en');
    expect(first.spec.assetIds).toEqual(['c3', 'c1', 'c2']); expect((first.spec.story as { lines: string[] }).lines[0]).toBe('Seal the edge');
    const one = applyFix({ ...reel, assetIds: ['c1'], story: undefined }, { understood: '', changes: [{ clip: 'c1', do: 'remove' }], cannot: '' }, 'en');
    expect(one.applied).toEqual([]); expect(one.skipped[0]).toMatch(/một clip/);
    expect(applyFix(photo, { understood: '', changes: [{ clip: 'c1', do: 'remove' }, { music: false }], cannot: '' }, 'en').applied).toEqual([]);
  });

  it('refuses what would break the rules, says why, and then changes nothing', () => {
    const vi = applyFix(photo, { understood: '', changes: [{ id: 'f1', text: 'Ngày làm móng chân thật đẹp cho bạn' }], cannot: '' }, 'en', 'Lux Nail Spa');
    expect(vi.applied).toEqual([]); expect(vi.skipped[0]).toMatch(/ngôn ngữ/); expect(vi.spec).toBe(photo);
    const long = applyFix(photo, { understood: '', changes: [{ id: 'f2', text: 'Book your appointment with us right now today please' }], cannot: '' }, 'en');
    expect(long.applied).toEqual([]); expect(long.skipped[0]).toMatch(/dài quá/);
    expect(applyFix(photo, { understood: '', changes: [{ id: 'f1', remove: true }], cannot: '' }, 'en').skipped[0]).toMatch(/Không bỏ được/);
    expect(applyFix(photo, { understood: '', changes: [{ id: 'f9', text: 'x' }], cannot: '' }, 'en').skipped[0]).toMatch(/Không tìm thấy/);
    // a reel keeps at least two lines
    const two = { ...reel, story: { kind: 'steps', lines: ['Shape the nail', 'Seal the edge'] } };
    const r = applyFix(two, { understood: '', changes: [{ id: 'f5', remove: true }], cannot: '' }, 'en'); expect(r.applied).toEqual([]); expect(r.spec).toBe(two);
    // a flag never gets onto a design
    expect(applyFix(photo, { understood: '', changes: [{ id: 'f1', text: 'Fresh Pedicure Day 🇺🇸' }], cannot: '' }, 'en').spec.headline).toBe('Fresh Pedicure Day');
    // the same words again is no correction
    expect(applyFix(photo, { understood: '', changes: [{ id: 'f1', text: 'Fresh Pedcure Day' }, { accent: '#b4536a'.toUpperCase() }], cannot: '' }, 'en').spec).toBe(photo);
  });

  it('reads "A" thành "B" by itself, in every field that holds A — and leaves other sentences to the model', () => {
    const f = fixFields(photo);
    expect(quickFix('đổi "Pedcure" thành "Pedicure"', f)?.changes).toEqual([{ id: 'f1', text: 'Fresh Pedicure Day' }]);
    expect(quickFix('sửa “pedcure” → “Pedicure” giúp em', f)?.changes[0].text).toBe('Fresh Pedicure Day');
    expect(quickFix('đổi "Manicure" thành "Pedicure"', f)).toBeNull(); expect(quickFix('chữ tiêu đề sai chính tả', f)).toBeNull(); expect(quickFix('đổi "a" thành "a"', f)).toBeNull();
  });

  it('reads the model\u2019s answer strictly: one JSON object, known changes only', () => {
    const a = parseFix('Here: {"understood":"Sửa tiêu đề","changes":[{"id":"f1","text":"Fresh Pedicure Day"},{"id":"zz","text":"x"},{"accent":"#2f5d3a"},{"accent":"red"},{"music":false},{"clip":"c2","do":"remove"},{"clip":"c2","do":"explode"},{"recipe":"another"}],"cannot":""} thanks');
    expect(a?.changes).toEqual([{ id: 'f1', text: 'Fresh Pedicure Day' }, { accent: '#2F5D3A' }, { music: false }, { clip: 'c2', do: 'remove' }]);
    expect(parseFix('no json here')).toBeNull(); expect(parseFix('{broken')).toBeNull(); expect(parseFix('{"changes":"x"}')?.changes).toEqual([]);
    expect(pinOf({ pin: 5 }, 3)).toBeNull(); expect(pinOf({}, 3)).toBeNull(); expect(pinOf(null, 3)).toBeNull();
  });

  it('a word album and a before/after album are corrected sheet by sheet', () => {
    const album = { kind: 'photo', salon: 'Lux', accent: '#B4536A', text: { kicker: 'Nail care', title: 'Three habits for strong nails', sub: 'Small things, every day', panels: [{ label: 'One', word: 'Oil', points: ['Cuticle oil every nigth', 'Massage it in'] }, { label: 'Two', word: 'Gloves', points: ['Wear gloves to wash up', 'Dry your hands well'] }], close: 'See you soon', cta: 'Book online', turn: 3 } };
    const f = fixFields(album); const hit = f.find((x) => x.text.includes('nigth'))!;
    const r = applyFix(album, { understood: '', changes: [{ id: hit.id, text: 'Cuticle oil every night' }], cannot: '' }, 'en');
    expect(r.applied).toHaveLength(1); const t = r.spec.text as typeof album.text; expect(t.panels[0].points[0]).toBe('Cuticle oil every night'); expect(t.turn).toBe(3); expect(t.title).toBe(album.text.title); expect(t.cta).toBe('Book online');
    expect(f.some((x) => x.text === 'Book online')).toBe(false); // the fixed booking words are not offered
  });
});

describe('rt698 — the endpoint: the post\u2019s own salon, the team only, nothing redesigned', () => {
  const at = new Date(Date.now() + 3 * 86_400_000);
  function make(reply?: string) {
    const posts = [
      { id: 'post-a', tenantId: 'tenant-a', status: 'draft', scheduledAt: at, designState: 'done', assetIds: ['a1'], media: [{ url: 'https://m/2.jpg', kind: 'image' }],
        designSpec: { kind: 'photo', headline: 'Fresh Pedcure Day', sub: 'Book now', salon: 'Lux Nail Spa', link: 'l', accent: '#B4536A', assetIds: ['a1'], redo: 2, options: [{ recipe: 'taped-polaroid' }, { recipe: 'pro-twin-crop' }, { recipe: 'craft-riso' }], rendered: ['https://m/1.jpg', 'https://m/2.jpg', 'https://m/3.jpg'], chosen: 1 } },
      { id: 'post-b', tenantId: 'tenant-b', status: 'draft', scheduledAt: at, designState: 'done', assetIds: ['b1'], media: [], designSpec: { kind: 'photo', headline: 'Fresh Pedcure Day', sub: 'Book now', assetIds: ['b1'] } },
    ] as Record<string, unknown>[];
    const logs: Record<string, unknown>[] = [];
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? ((v as { in: unknown[] }).in).includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({
      findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null, findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)),
      findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find((r) => r.id === where.id) ?? null, count: async ({ where }: { where: Record<string, unknown> }) => rows.filter((r) => r.tenantId === where.tenantId && r.action === where.action).length,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const m = rows.filter(hit(where)); m.forEach((r) => Object.assign(r, data)); return { count: m.length }; },
    });
    const db = { setting: table([]), scheduledPost: table(posts), autopilotAsset: table([]), auditLog: table(logs), tenant: table([{ id: 'tenant-a', name: 'Lux Nail Spa', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }, { id: 'tenant-b', name: 'B', timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }]) };
    const audit = { log: jest.fn(async (row: Record<string, unknown>) => { logs.push(row); }) };
    const svc = new PlanDraftService(db as never, { kitForTenant: async () => null } as never, audit as never);
    const asked = jest.fn(async () => (reply === undefined ? { ok: false } : { ok: true, reply: { content: [{ type: 'text', text: reply }], usage: { model: 'm', input: 1, output: 1 } } }));
    (svc as unknown as { askFix: unknown }).askFix = asked;
    const team = (tenantId: string) => ({ userId: 'u1', role: UserRole.SUPER_ADMIN, tenantId } as never);
    return { svc, posts, team, audit, asked, logs };
  }
  const specOf = (p: Record<string, unknown>) => p.designSpec as Record<string, unknown>;

  it('"A" thành "B" corrects the word without a model, queues the same design to be drawn again, and writes the audit row', async () => {
    const { svc, posts, team, audit, asked } = make();
    const r = await svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' });
    expect(r.ok).toBe(true); expect(r.applied).toHaveLength(1); expect(asked).not.toHaveBeenCalled();
    const s = specOf(posts[0]); expect(s.headline).toBe('Fresh Pedicure Day'); expect(posts[0].designState).toBe('todo');
    expect((s.options as { recipe: string }[]).map((o) => o.recipe)).toEqual(['taped-polaroid', 'pro-twin-crop', 'craft-riso']); expect(s.pin).toBe(1); expect(s.redo).toBe(2); // not another look
    expect((s.fixes as { prompt: string; by: string }[])[0]).toMatchObject({ prompt: 'đổi "Pedcure" thành "Pedicure"', by: 'u1' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a', userId: 'u1', action: FIX_ACTION, resourceId: 'post-a' }));
    expect(specOf(posts[1]).headline).toBe('Fresh Pedcure Day'); // the other salon's post with the same wrong word is not touched
  });

  it('one salon can never correct another salon\u2019s post', async () => {
    const { svc, posts, team } = make();
    await expect(svc.fixPost(team('tenant-a'), 'post-b', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).rejects.toThrow(/Không tìm thấy/);
    expect(specOf(posts[1]).headline).toBe('Fresh Pedcure Day'); expect(posts[1].designState).toBe('done');
  });

  it('only the team may; a shop\u2019s own login may not', async () => {
    const { svc } = make();
    await expect(svc.fixPost({ userId: 'x', role: UserRole.SALON_ADMIN, tenantId: 'tenant-a' } as never, 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).rejects.toThrow(/team Lumio/);
  });

  it('a free sentence goes to the model; its correction is applied the same way', async () => {
    const { svc, posts, team, asked } = make('{"understood":"Sửa chính tả tiêu đề","changes":[{"id":"f1","text":"Fresh Pedicure Day"}],"cannot":""}');
    const r = await withKey(() => svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'tiêu đề sai chính tả chữ pedicure' }));
    expect(asked).toHaveBeenCalledTimes(1); expect(r.ok).toBe(true); expect(r.understood).toMatch(/chính tả/); expect(specOf(posts[0]).headline).toBe('Fresh Pedicure Day'); expect(specOf(posts[0]).pin).toBe(1);
  });

  it('asked for another look, or not understood: NOTHING changes — no redesign, the post stays done', async () => {
    for (const reply of ['{"understood":"","changes":[],"cannot":"Đây là yêu cầu đổi kiểu thiết kế."}', 'I am not sure', undefined]) {
      const { svc, posts, team } = make(reply); const before = JSON.stringify(posts[0]);
      const r = await withKey(() => svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'làm kiểu khác đẹp hơn đi' }));
      expect(r.ok).toBe(false); expect(r.applied).toEqual([]); expect(r.cannot || r.skipped.join()).toBeTruthy(); expect(JSON.stringify(posts[0])).toBe(before);
    }
  });

  it('refuses a post that is being drawn, already posted, or about to go out; and a sentence too short to mean anything', async () => {
    const { svc, posts, team } = make();
    await expect(svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'x' })).rejects.toThrow(/Ghi rõ/);
    posts[0].designState = 'todo'; await expect(svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).rejects.toThrow(/đang dựng/);
    posts[0].designState = 'done'; posts[0].status = 'posted'; await expect(svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).rejects.toThrow(/đã đăng/);
    posts[0].status = 'draft'; posts[0].scheduledAt = new Date(Date.now() + 5 * 60_000); await expect(svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).rejects.toThrow(/sắp tới giờ/);
  });

  it('the model is asked at most a set number of times a day for a shop; "A" thành "B" still works after that', async () => {
    const { svc, team, logs, asked } = make('{"understood":"","changes":[{"id":"f1","text":"Fresh Pedicure Day"}],"cannot":""}');
    for (let i = 0; i < FIXES_PER_DAY; i += 1) logs.push({ tenantId: 'tenant-a', action: FIX_ACTION });
    await expect(withKey(() => svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'tiêu đề sai chính tả' }))).rejects.toThrow(/hết/); expect(asked).not.toHaveBeenCalled();
    expect((await svc.fixPost(team('tenant-a'), 'post-a', { prompt: 'đổi "Pedcure" thành "Pedicure"' })).ok).toBe(true);
  });
});

async function withKey<T>(fn: () => Promise<T>): Promise<T> { const old = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'test'; try { return await fn(); } finally { if (old === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = old; } }

describe('rt698 — a corrected picture post comes back in the look it wore', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AutopilotService } = require('./autopilot.service');
  function make(pin: number | undefined) {
    const post: Record<string, unknown> = { id: 'p1', tenantId: 't1', designState: 'todo', media: [{ url: 'https://m/old.jpg', kind: 'image' }, { url: 'https://m/slide2.jpg', kind: 'image' }], designSpec: { kind: 'photo', options: [{ recipe: 'a' }, { recipe: 'b' }, { recipe: 'c' }], ...(pin === undefined ? {} : { pin }) } };
    const db = { scheduledPost: { updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { if (where.id !== post.id || where.tenantId !== post.tenantId || where.designState !== post.designState) return { count: 0 }; Object.assign(post, data); return { count: 1 }; } } };
    const svc = new AutopilotService(db as never, {} as never, {} as never);
    const judged = jest.fn(async () => ({ judged: false })); (svc as unknown as { judgeLooks: unknown }).judgeLooks = judged;
    const draw = async (opt: number) => (svc as unknown as { applyDesigned: (p: unknown, url: string, opt: number) => Promise<void> }).applyDesigned({ ...post }, `https://m/new-${opt}.jpg`, opt);
    return { post, draw, judged };
  }
  it('pinned to its second look: when all three are drawn the post carries the second, its other slides stay, and no second look is asked to pick', async () => {
    const { post, draw, judged } = make(1);
    await draw(0); await draw(1); expect(post.designState).toBe('todo'); await draw(2);
    expect(post.designState).toBe('done'); expect(post.media).toEqual([{ url: 'https://m/new-1.jpg', kind: 'image' }, { url: 'https://m/slide2.jpg', kind: 'image' }]);
    expect((post.designSpec as { chosen: number }).chosen).toBe(1); expect(judged).not.toHaveBeenCalled();
  });
  it('a post with no pin is as before: it carries the first look and the second look is asked', async () => {
    const { post, draw, judged } = make(undefined);
    await draw(0); await draw(1); await draw(2);
    expect((post.media as { url: string }[])[0].url).toBe('https://m/new-0.jpg'); expect((post.designSpec as { chosen: number }).chosen).toBe(0); expect(judged).toHaveBeenCalledTimes(1);
  });
});
