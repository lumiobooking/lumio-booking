/** rt762 — the video template of a post is the one made for its day, its subject and its trade, and never the one just worn. */
import { UserRole } from '@prisma/client';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { PlanDraftService } from './plan-draft.service';
import { VIDEO_TEMPLATES, isChoice, triedNow, videoChoices, videoTemplate, videoTemplateFor, whyNot, woreMark } from './reel-topics';
import { reelCutNote } from './reel-formats';
import { wornLately } from './shop-signature';
import { REEL_TPLS } from '../../../web/src/lib/reel-topic';
import type { Occasion } from './design-occasion';
import type { SlotKey } from '../growth/content-calendar';

const TRADES = ['NAIL', 'LASH', 'HAIR', 'SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'FAST_FOOD', 'CAFE', 'REAL_ESTATE', 'SERVICE'];
const DAYS: Occasion[] = ['christmas', 'newyear', 'tet', 'valentine', 'women', 'easter', 'mothers', 'fathers', 'midautumn', 'vnwomen', 'halloween', 'teachers', 'thanksgiving', 'blackfriday'];
const steps = { kind: 'steps' as const, lines: ['Shape', 'Paint', 'Seal'] }; const tips = { kind: 'tips' as const, lines: ['Oil at night', 'Wear gloves'] }; const detail = { kind: 'detail' as const, lines: ['Clean edge', 'Soft shine'] };
const ask = (q: string) => ({ kind: 'ask' as const, lines: [q, 'It depends', 'We will show you'] }); const ba = { kind: 'ba' as const, lines: ['Before', 'After'] };
const pick = (o: Partial<Parameters<typeof videoTemplateFor>[0]> = {}) => videoTemplateFor({ trade: 'NAIL', sources: 3, headline: 'Soft nude set', story: null, shopId: 'shop-a', turn: 0, ...o });

describe('rt762 the library', () => {
  it('the API and the browser know the same templates, and every trade has twenty to thirty', () => {
    expect(VIDEO_TEMPLATES.map((t) => t.key)).toEqual([...REEL_TPLS]);
    for (const trade of TRADES) { const n = videoChoices({ trade, sources: 4 }).length; expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(30); }
  });
});

describe('rt762 the right one for the post', () => {
  it('a post of a day wears that day, in every trade; a clinic gets no Black Friday', () => {
    const want: Record<Occasion, string> = { christmas: 'noel', newyear: 'newyear', tet: 'tet', valentine: 'valentine', women: 'flowers', vnwomen: 'flowers', mothers: 'flowers', teachers: 'flowers', easter: 'easter', halloween: 'halloween', thanksgiving: 'thanks', midautumn: 'moon', blackfriday: 'friday', fathers: 'father' };
    for (const trade of TRADES) for (const occasion of DAYS) { const got = pick({ trade, occasion, slot: 'hero' }); if (trade === 'DENTAL' && occasion === 'blackfriday') expect(got).not.toBe('friday'); else expect(got).toBe(want[occasion]); }
  });
  it('a day\u2019s template is never worn by an ordinary post, whatever the turn, trade or shop', () => {
    const day = new Set(VIDEO_TEMPLATES.filter((t) => t.group === 'day').map((t) => t.key)); const slots: (SlotKey | null)[] = ['brand', 'hero', 'tips', 'result', 'team', 'review', 'process', 'faq', 'offer', 'book', 'new', null];
    for (const trade of TRADES) for (const slot of slots) for (let i = 0; i < 12; i += 1) { const k = pick({ trade, slot, turn: i, shopId: `s${i}`, story: detail }); if (k) expect(day.has(k)).toBe(false); }
  });
  it.each<[string, SlotKey, Parameters<typeof pick>[0], string]>([
    ['a process with its steps', 'process', { story: steps }, 'steps'], ['tips', 'tips', { story: tips }, 'notebook'], ['a question with two sides', 'faq', { story: ask('Gel or powder?') }, 'choose'], ['a question with one answer', 'faq', { story: ask('How long does gel last?') }, 'notebook'],
    ['an offer', 'offer', {}, 'coupon'], ['an invitation to book', 'book', {}, 'date'], ['what a customer said', 'review', {}, 'letter'], ['a before and after', 'result', { story: ba }, 'before'], ['a new service', 'new', { story: null }, 'bigtype'],
  ])('%s', (_n, slot, o, want) => { expect(pick({ slot, ...o })).toBe(want); });
  it('it is given only what the post really has', () => {
    expect(pick({ slot: 'process', story: null })).not.toBe('steps'); expect(pick({ slot: 'process', story: steps, sources: 1 })).not.toBe('steps'); expect(pick({ slot: 'faq', story: ask('Gel or powder?'), sources: 1 })).toBe('notebook'); expect(pick({ slot: 'tips', story: null })).not.toBe('notebook');
  });
  it('a coupon is for a post that offers something: never by the machine elsewhere, nor by a person', () => { expect(whyNot('coupon', { trade: 'NAIL', sources: 2 })).toMatch(/ưu đãi/); expect(whyNot('coupon', { trade: 'NAIL', sources: 2, offer: true })).toBeNull(); expect(whyNot('coupon', { trade: 'DENTAL', sources: 2, offer: true })).toMatch(/ngành/); });
  it('trades keep their rules: no coupon at a clinic, no before and after where there is none to show', () => {
    for (let i = 0; i < 8; i += 1) expect(pick({ trade: 'DENTAL', slot: 'offer', turn: i })).not.toBe('coupon'); for (const trade of ['SPA', 'MASSAGE', 'DENTAL', 'RESTAURANT', 'CAFE', 'FAST_FOOD', 'REAL_ESTATE']) expect(pick({ trade, story: ba })).toBeNull();
  });
  it('the colour card is a person\u2019s to choose, never the machine\u2019s', () => { for (const slot of ['hero', 'new', 'result', null] as const) for (let i = 0; i < 20; i += 1) expect(pick({ slot, turn: i, shopId: `s${i}`, story: detail })).not.toBe('palette'); expect(whyNot('palette', { trade: 'NAIL', sources: 1 })).toBeNull(); });
  it('the lines say the subject when the plan does not', () => { expect(pick({ story: steps })).toBe('steps'); expect(pick({ story: tips })).toBe('notebook'); });
  it('reads a choice, and only a choice', () => {
    for (const q of ['Gel or powder?', 'Which one is you?', 'Nâu hay nude?', 'Hôm nay chọn màu nào?', 'Court ou long ?']) expect([q, isChoice(q)]).toEqual([q, true]); for (const q of ['How long does gel last?', 'Gel có bền không?', 'Đau hay không?', 'Gel or powder', 'Bạn hay không biết điều này', '', null]) expect([q, isChoice(q)]).toEqual([q, false]);
  });
});

describe('rt762 nothing twice running', () => {
  it('thirty reels of one shop: never a template its last three wore, every template it may wear comes up, and its edits keep their turn', () => {
    const slots: (SlotKey | null)[] = ['hero', 'process', 'tips', 'result', 'faq', 'new', 'team', 'review', 'brand', 'offer', 'book', null]; const story = { hero: detail, process: steps, tips, faq: ask('Gel or powder?') } as Record<string, typeof detail>;
    for (const trade of TRADES) { const seen = new Set<string>(); let plain = 0;
      for (let s = 0; s < 6; s += 1) { const worn: string[] = []; for (let i = 0; i < 48; i += 1) { const slot = slots[i % slots.length]; const k = pick({ trade, shopId: `${trade}-${s}`, turn: i, slot, story: (slot && story[slot]) || null, worn }); if (k) { expect(worn.slice(0, 3)).not.toContain(`tpl:${k}`); seen.add(k); } else plain += 1; worn.unshift(k ? `tpl:${k}` : 'board'); } }
      const may = VIDEO_TEMPLATES.filter((t) => t.group === 'subject' && !t.byHand && t.key !== 'before' && whyNot(t.key, { trade, sources: 3, offer: true, headline: 'Gel or powder?', story: t.key === 'choose' ? null : t.key === 'notebook' ? tips : steps }) === null).map((t) => t.key); expect(may.filter((k) => !seen.has(k))).toEqual([]); expect(plain).toBeGreaterThan(0); }
  });
  it('asked for again and again, a post never gets back what it already wore (eight presses)', () => {
    let spec: Record<string, unknown> = { kind: 'reel', reel: 'reveal', cut: 'reveal' }; const had: string[] = [];
    for (let i = 1; i <= 8; i += 1) { const tried = triedNow(spec); const k = pick({ slot: 'result', turn: i, tried, story: detail }); if (k) { expect(had).not.toContain(k); had.push(k); } spec = { kind: 'reel', reel: 'board', ...(k ? { tpl: k, cut: `tpl:${k}` } : { cut: 'board' }), tried }; } expect(had.length).toBeGreaterThanOrEqual(3);
  });
  it('two shops of one trade do not all open on the same template', () => { const s = new Set(Array.from({ length: 20 }, (_, i) => pick({ slot: 'result', shopId: `shop-${i}`, turn: 0 }))); expect(s.size).toBeGreaterThanOrEqual(2); });
});

describe('rt762 what a reel wore, and what the screen says', () => {
  it('reads what was really drawn first', () => {
    expect(woreMark({ kind: 'reel', tpl: 'tear', reel: 'beats', cut: 'tpl:tear' })).toBe('tpl:tear'); expect(woreMark({ kind: 'reel', tpl: 'tear', reel: 'beats', cut: 'beats' })).toBe('beats'); expect(woreMark({ kind: 'reel', tpl: 'tear', reel: 'beats' })).toBe('tpl:tear'); expect(woreMark({ kind: 'photo', tpl: 'tear' })).toBeNull(); expect(woreMark({ kind: 'reel', cut: 'tpl:nope' })).toBeNull();
    expect(wornLately([{ kind: 'reel', reel: 'beats', tpl: 'tear', cut: 'tpl:tear' }, { kind: 'reel', reel: 'board' }, { kind: 'reel', reel: 'reveal', tpl: 'film' }]).marks).toEqual(['tpl:tear', 'board', 'tpl:film']);
  });
  it('names the template, and says so when an old page cut it another way', () => {
    expect(reelCutNote('beats', 'tpl:tear', 0, 'tear')).toEqual({ name: 'Mẫu Xé giấy lộ thành phẩm (Kết quả thực tế)', ok: true }); const n = reelCutNote('beats', 'beats', 0, 'tear')!; expect(n.ok).toBe(false); expect(n.name).toContain('Ctrl+F5'); expect(n.name).toContain('Xé giấy'); expect(reelCutNote('beats', 'beats')!.ok).toBe(true);
  });
});

describe('rt762 the staff choose one', () => {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  function world() {
    const spec = { kind: 'reel', headline: 'Fresh set', assetIds: ['a1', 'a2'], reel: 'reveal', cut: 'reveal', story: steps };
    const posts = [{ id: 'pa', tenantId: 'A', designSpec: spec }, { id: 'pb', tenantId: 'B', designSpec: { ...spec, assetIds: ['b1', 'b2'] } }].map((p) => ({ ...p, status: 'draft', scheduledAt: new Date(`${day}T15:00:00Z`), message: 'Our process', channels: ['facebook'], designState: 'done', assetIds: p.designSpec.assetIds, media: [{ url: 'https://m/r.mp4', kind: 'video' }] })) as Record<string, unknown>[];
    const assets = ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, tenantId: id[0].toUpperCase(), url: `https://m/${id}.mp4`, mediaType: 'video', category: 'process', framing: null, purgedAt: null }));
    const hit = (w: Record<string, unknown>) => (r: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date) ? ('in' in (v as object) ? (v as { in: unknown[] }).in.includes(r[k]) : true) : r[k] === v));
    const table = (rows: Record<string, unknown>[]) => ({ findFirst: async ({ where }: { where: Record<string, unknown> }) => rows.find(hit(where)) ?? null, findMany: async ({ where }: { where: Record<string, unknown> }) => rows.filter(hit(where)), findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find((r) => r.id === where.id) ?? null, updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => { const m = rows.filter(hit(where)); m.forEach((r) => Object.assign(r, data)); return { count: m.length }; } });
    const log = jest.fn(async (_x: Record<string, unknown>) => undefined); const db = { setting: table([]), scheduledPost: table(posts), autopilotAsset: table(assets), service: table([]), tenant: table(['A', 'B'].map((id) => ({ id, name: `Shop ${id}`, timezone: 'UTC', market: 'US', businessType: 'NAIL_SALON' }))) };
    return { svc: new PlanDraftService(db as never, { kitForTenant: async () => null } as never, { log } as never), posts, log };
  }
  const who = (tenantId: string, role = UserRole.SUPER_ADMIN) => ({ userId: 'u', role, tenantId } as never);
  it('sees the trade\u2019s templates with what this post can wear, chooses one, and it is drawn in that one', async () => {
    const w = world(); const r = await w.svc.videoTemplates(who('A'), 'pa'); expect(r.now).toBeNull(); expect(r.items.find((i) => i.key === 'steps')!.why).toBeNull(); expect(r.items.find((i) => i.key === 'noel')!.why).toMatch(/Giáng sinh/);
    await w.svc.redesignPost(who('A'), 'pa', 'steps'); expect(w.posts[0].designSpec).toMatchObject({ tpl: 'steps', pickedBy: 'team', tried: ['reveal'] }); expect(w.posts[0].designState).toBe('todo'); expect(w.log.mock.calls[0][0]).toMatchObject({ tenantId: 'A', metadata: { tpl: 'steps' } });
  });
  it('one this post cannot wear is refused with the reason, and nothing changes', async () => {
    const w = world(); await expect(w.svc.redesignPost(who('A'), 'pa', 'noel')).rejects.toThrow(/Giáng sinh/); await expect(w.svc.redesignPost(who('A'), 'pa', 'nope')).rejects.toThrow(/Không có mẫu/); await expect(w.svc.redesignPost(who('A'), 'pa', 'before')).rejects.toThrow(/trước khi làm/); expect(w.posts[0].designState).toBe('done'); expect(w.log).not.toHaveBeenCalled();
  });
  it('another salon\u2019s post is neither read nor changed', async () => {
    const w = world(); await expect(w.svc.videoTemplates(who('A'), 'pb')).rejects.toBeInstanceOf(NotFoundException); await expect(w.svc.redesignPost(who('A'), 'pb', 'steps')).rejects.toBeInstanceOf(NotFoundException); expect(w.posts[1].designState).toBe('done'); expect('tpl' in (w.posts[1].designSpec as object)).toBe(false);
  });
  it('the salon\u2019s own people do not open the designer\u2019s choices', async () => { const w = world(); await expect(w.svc.videoTemplates(who('A', UserRole.SALON_ADMIN), 'pa')).rejects.toBeInstanceOf(ForbiddenException); });
  it('without a choice the machine picks for the subject', async () => { const w = world(); await w.svc.redesignPost(who('A'), 'pa'); const s = w.posts[0].designSpec as Record<string, unknown>; expect(videoTemplate(s.tpl)).not.toBeNull(); expect(s.pickedBy).toBeUndefined(); });
});
