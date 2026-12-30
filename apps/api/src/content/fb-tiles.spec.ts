import * as path from 'path';
import { ALL_RECIPES } from '../../../web/src/lib/design-recipes';
import { SHEET, SQUARE_SHEET, leadLayers, sheetLayers } from '../../../web/src/lib/design-recipe';
import { AutopilotService } from './autopilot.service';
import { loadDrawer } from './design-server';
import { SQUARE, carryOn, clearDepth, edgeCost, fitTile, shareOf, toTile } from './fb-tiles';
import { SocialPublishService } from './social-publish.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
jest.setTimeout(60_000);
const lib: any = (() => { try { return require('@napi-rs/canvas'); } catch { return null; } })();
const DIRS = { lib: path.join(__dirname, '..', '..', 'dist', 'design-lib'), fonts: path.join(__dirname, '..', '..', 'assets', 'design-fonts') };
const withCanvas = lib ? it : it.skip;

/** What a grid tile leaves out of a picture, each side: Facebook cuts the tile's shape out of its middle. */
const lost = (w: number, h: number, t: { w: number; h: number }) => { const k = Math.max(t.w / w, t.h / h); return { x: (w - t.w / k) / 2, y: (h - t.h / k) / 2 }; };
const picture = (w: number, h: number, paint: (c: any) => void): Buffer => { const c = lib.createCanvas(w, h); paint(c.getContext('2d')); return c.toBuffer('image/png'); };
const flat = (colour: string, mark?: (c: any) => void) => picture(1080, 1350, (c) => { c.fillStyle = colour; c.fillRect(0, 0, 1080, 1350); mark?.(c); });

describe('rt719 why four squares', () => {
  it('no picture is whole in both forms of the three-photo grid; a square one is whole in the four-photo grid', () => {
    const forms = [{ w: 2, h: 3 }, { w: 1, h: 2 }];
    for (const [w, h] of [[1080, 1350], [1080, 1620], [1080, 2160]]) expect(Math.max(...forms.map((t) => Math.max(lost(w, h, t).x / w, lost(w, h, t).y / h)))).toBeGreaterThan(0.08);
    const l = lost(1080, 1080, SQUARE); expect([l.x, l.y].map(Math.round)).toEqual([0, 0]);
  });
  it('a finished cover of any shape is squared with all of it kept', () => {
    for (const [w, h] of [[1080, 1350], [3024, 4032], [1200, 1200], [1600, 1200]]) { const f = fitTile(w, h, SQUARE); expect(f.w).toBeGreaterThanOrEqual(w); expect(f.h).toBeGreaterThanOrEqual(h); expect(f.w / f.h).toBeCloseTo(1, 1); }
  });
});

describe('rt716 carrying the background on', () => {
  const strip = (n: number, deep: number, at: (x: number, y: number) => number) => { const s = new Uint8ClampedArray(n * deep * 4); for (let y = 0; y < deep; y += 1) for (let x = 0; x < n; x += 1) { const i = (y * n + x) * 4; s[i] = s[i + 1] = s[i + 2] = at(x, y); s[i + 3] = 255; } return s; };
  it('a band of colour that runs to the edge goes on exactly, its border as sharp as it was', () => {
    const b = carryOn(strip(200, 60, (x) => (x < 80 ? 20 : 230)), 200, 60, 100);
    for (const y of [0, 50, 99]) { expect(b[(y * 200 + 78) * 4]).toBe(20); expect(b[(y * 200 + 82) * 4]).toBe(230); }
  });
  it('a word, or a frame line on quiet ground, is never repeated beyond the edge', () => {
    const words = strip(400, 100, (x, y) => (y >= 40 && y < 70 && x % 12 < 5 ? 255 : 30)); expect(clearDepth(words, 400, 100)).toBeLessThan(40);
    const frame = strip(400, 100, (x, y) => (y >= 30 && y < 33 && x > 20 && x < 380 ? 120 : 30)); expect(clearDepth(frame, 400, 100)).toBeLessThan(31);
    const b = carryOn(frame, 400, 100, 100); let top = 0; for (let i = 0; i < b.length; i += 4) top = Math.max(top, b[i]); expect(top).toBeLessThan(45);
  });
  it('the new room goes to the quiet edge: away from fingers cut by the frame, half and half when both are quiet', () => {
    const quiet = strip(300, 60, (_x, y) => 40 + (y % 7)); const hand = strip(300, 60, (x, y) => (x % 60 < 30 ? 210 : 25) + (y % 7) * 3);
    expect(edgeCost(hand, 300, 60)).toBeGreaterThan(edgeCost(quiet, 300, 60) + 5);
    expect(shareOf(edgeCost(hand, 300, 60), edgeCost(quiet, 300, 60))).toBe(0); expect(shareOf(1, 2)).toBe(0.5);
  });
});

describe('rt719 squaring a cover that cannot be laid out again', () => {
  withCanvas('everything in the 4:5 picture is still there, edge to edge', async () => {
    const src = flat('#e8e2d8', (c) => { c.fillStyle = '#c01020'; c.fillRect(500, 0, 100, 30); c.fillRect(500, 1320, 100, 30); });
    const im = await lib.loadImage(await toTile(lib, src, SQUARE)); expect([im.width, im.height]).toEqual([1350, 1350]);
    const c = lib.createCanvas(1350, 1350); const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    for (const py of [10, 1340]) { const d = x.getImageData(135 + 550, py, 1, 1).data; expect(d[0]).toBeGreaterThan(150); expect(d[1]).toBeLessThan(70); }
  });
});

describe('rt719 every design laid out again on a square page', () => {
  it('nothing that stood on the page leaves it; photos take the new height, round ones stay round', () => {
    for (const r of ALL_RECIPES) {
      const sq = sheetLayers(r.layers, SQUARE_SHEET.h); expect(sq).toHaveLength(r.layers.length);
      r.layers.forEach((l: any, i: number) => {
        const t = sq[i] as any; expect(t.k).toBe(l.k);
        if (l.k === 'photo') expect(t.h).toBeCloseTo(l.h * 0.8, 0);
        if (l.k === 'photo' && l.shape === 'circle') expect(t.w / t.h).toBeCloseTo(l.w / l.h, 1);
        if (l.k === 'text' && l.y >= 0 && l.y + l.h <= SHEET.h && Math.abs(l.rot ?? 0) !== 90) { expect(t.y).toBeGreaterThanOrEqual(-l.h * 0.15); expect(t.y + t.h).toBeLessThanOrEqual(SQUARE_SHEET.h + l.h * 0.15); }
      });
    }
  });
  it('type on a tag goes with the tag', () => {
    const [tag, text] = sheetLayers([{ k: 'tag', c: 'paper', x: 100, y: 900, w: 500, h: 120 }, { k: 'text', role: 'headline', face: 'hand', c: 'ink', max: 60, x: 140, y: 920, w: 420, h: 80 }], 1080) as any[];
    expect(text.h).toBe(80); expect(text.y - tag.y).toBeCloseTo(20, 1);
  });
});

describe('rt719 what is sent to Facebook', () => {
  const real = global.fetch; afterEach(() => { global.fetch = real; });
  const store = { publicBase: async () => null, deletePaths: async () => ({ deleted: 0, failed: 0 }) };
  const user = (tenantId: string) => ({ userId: 'u', tenantId, role: 'SALON_ADMIN' }) as any;
  const drawer = lib ? loadDrawer(() => undefined, DIRS) : null; const drawn = drawer ? it : it.skip;
  const photo = (hue: number) => picture(1200, 1600, (c) => { const g = c.createLinearGradient(0, 0, 1200, 1600); g.addColorStop(0, `hsl(${hue},40%,70%)`); g.addColorStop(1, `hsl(${hue},45%,30%)`); c.fillStyle = g; c.fillRect(0, 0, 1200, 1600); c.fillStyle = `hsl(${hue + 180},60%,60%)`; c.beginPath(); c.arc(600, 700, 260 + hue, 0, 7); c.fill(); });
  const setup = async (o: { tenant?: string; swap?: boolean; cover?: string; template?: boolean } = {}) => {
    const files: Record<string, Buffer> = {}; const originals = [10, 120, 230].map((h, i) => { files[`https://cdn.x/T1/o${i}.jpg`] = photo(h); return { id: `as${i}`, tenantId: 'T1', mediaType: 'photo', url: `https://cdn.x/T1/o${i}.jpg`, framing: null, purgedAt: null }; });
    const spec = { kind: 'photo', headline: 'Winter Sparkle Set', sub: 'Book your nails', salon: 'Shop One', link: 'x.com', accent: '#5B5BE0', lang: 'en', assetIds: ['as0', 'as1', 'as2'], options: [{ recipe: ALL_RECIPES[0].key, ...(o.template ? { template: { image: 'x' } } : {}) }, { recipe: ALL_RECIPES[3].key }], rendered: ['https://cdn.x/T1/c0.jpg', 'https://cdn.x/T1/c1.jpg'] };
    files['https://cdn.x/T1/c0.jpg'] = flat('#e8e2d8'); files['https://cdn.x/T1/c1.jpg'] = flat('#e8e2d8'); files['https://cdn.x/T1/mine.jpg'] = flat('#445566');
    files['https://cdn.x/T1/s1.jpg'] = await drawer!.slide(files['https://cdn.x/T1/o1.jpg'], undefined, 'Shop One'); files['https://cdn.x/T1/s2.jpg'] = o.swap ? photo(300) : await drawer!.slide(files['https://cdn.x/T1/o2.jpg'], undefined, 'Shop One');
    const row = { id: 'p1', tenantId: o.tenant ?? 'T1', status: 'scheduled', channels: ['facebook'], message: 'Hi', media: [{ url: o.cover ?? 'https://cdn.x/T1/c1.jpg', kind: 'image' }, { url: 'https://cdn.x/T1/s1.jpg', kind: 'image' }, { url: 'https://cdn.x/T1/s2.jpg', kind: 'image' }], designSpec: spec, attempts: 0, results: null, scheduledAt: new Date() };
    const seen: any[] = []; const ok = (a: any, w: any) => a.tenantId === w.tenantId && (w.id?.in ? w.id.in.includes(a.id) : a.id === w.id);
    const db: any = { scheduledPost: { findFirst: async ({ where }: any) => { seen.push(where); return where.id === row.id && where.tenantId === row.tenantId ? row : null; } }, autopilotAsset: { findMany: async ({ where }: any) => { seen.push(where); return originals.filter((a) => ok(a, where)); }, findFirst: async ({ where }: any) => { seen.push(where); return originals.find((a) => ok(a, where)) ?? null; } }, tenant: { findUnique: async () => ({ branding: null }) } };
    const social = new SocialPublishService(db as never, store); const auto = new AutopilotService(db as never, {} as never, social); (auto as any).drawer = drawer;
    const sent: { url: string; body: any }[] = [];
    global.fetch = (async (url: unknown, init?: { body?: unknown }) => {
      const u = String(url); if (files[u]) return new Response(new Uint8Array(files[u]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      if (u.startsWith('https://cdn.x/')) return new Response('', { status: 404 });
      sent.push({ url: u, body: init?.body }); return { ok: true, status: 200, json: async () => ({ id: `F${sent.length}` }) };
    }) as never;
    const send = async () => (social as any).toFacebook('PAGE_A', 'tok', 'Hi', row.media, await (social as any).forFacebookGrid(row, row.media));
    return { row, social, seen, sent, send };
  };
  const size = async (body: any) => { const im = await lib.loadImage(Buffer.from(await (body.get('source') as Blob).arrayBuffer())); return [im.width, im.height]; };

  const isFile = (s: { body: any }) => s.body instanceof FormData;
  drawn('a designed post of three photos goes up as four squares — the look it carries, its photo without words, the other two — unpublished, on its own Page, then one post', async () => {
    const { send, sent, seen } = await setup(); const out = await send(); expect(out.error).toBeNull(); expect(sent).toHaveLength(5);
    for (const s of sent.slice(0, 4)) { expect(s.url).toMatch(/\/PAGE_A\/photos$/); expect(s.body.get('published')).toBe('false'); expect(await size(s.body)).toEqual([1080, 1080]); }
    expect(sent[4].url).toMatch(/\/PAGE_A\/feed$/); expect(String(sent[4].body.get('attached_media[3]'))).toContain('F4'); for (const w of seen) expect(w.tenantId).toBe('T1');
  });
  drawn('rt720: each number goes up in the form its grid does not cut', async () => {
    const lead = ALL_RECIPES.find((r) => drawer!.fillsLead!(r.key))!; const flatLook = ALL_RECIPES.find((r) => !drawer!.fillsLead!(r.key))!;
    const go = async (n: number, look: string) => { const s = await setup(); const spec = s.row.designSpec as any; spec.fb = n; spec.options[1] = { recipe: look }; if (n === 2) { s.row.media.pop(); spec.assetIds.pop(); } await s.send(); const files = s.sent.slice(0, -1); return Promise.all(files.map((f) => size(f.body))); };
    expect(await go(3, lead.key)).toEqual([[1080, 2160], [1080, 1080], [1080, 1080]]);
    expect(await go(3, flatLook.key)).toEqual(Array(4).fill([1080, 1080])); expect(await go(4, lead.key)).toEqual(Array(4).fill([1080, 1080])); expect(await go(2, lead.key)).toEqual(Array(2).fill([1080, 1080]));
  });
  it('rt720: the words of a tall cover stand inside the part both three-photo grids show', () => {
    for (const r of ALL_RECIPES) leadLayers(r.layers).forEach((l: any, i) => { const o = r.layers[i] as any; if (l.k === 'text' && o.y >= 0 && o.y + o.h <= SHEET.h && Math.abs(o.rot ?? 0) !== 90) { expect(l.y).toBeGreaterThanOrEqual(270 - 1); expect(l.y + l.h).toBeLessThanOrEqual(1890 + 1); } });
  });
  drawn('a cover made from a designer\'s template is squared as it is, not replaced by another look', async () => {
    const { send, sent } = await setup({ cover: 'https://cdn.x/T1/c0.jpg', template: true }); await send(); expect(sent.slice(0, 4).every(isFile)).toBe(true); expect(await size(sent[0].body)).toEqual([1350, 1350]);
  });
  drawn('a photo someone swapped in by hand is sent as it is; a post whose cover a person chose keeps that cover', async () => {
    const a = await setup({ swap: true }); await a.send(); expect(a.sent.slice(0, 3).every(isFile)).toBe(true); expect(a.sent[3].body.get('url')).toBe('https://cdn.x/T1/s2.jpg');
    const b = await setup({ cover: 'https://cdn.x/T1/mine.jpg' }); await b.send(); expect(b.sent).toHaveLength(5); for (const f of b.sent.slice(0, 4)) { const [w, h] = await size(f.body); expect(w).toBe(h); } // rt721: signed pictures carry words, so they go as four uncut squares
  });
  drawn('another salon\'s originals are never read: its post naming this salon\'s photos goes out from its own stored pictures', async () => {
    const x = await setup({ tenant: 'T2' }); const drew = jest.spyOn(drawer!, 'draw'); await x.send(); expect(drew).not.toHaveBeenCalled(); drew.mockRestore(); expect(x.sent).toHaveLength(5); for (const w of x.seen) expect(w.tenantId).toBe('T2');
  });
  drawn('the person approving sees the same four pictures; another salon cannot open them; three plain photos put up by hand say they will be trimmed', async () => {
    const { social } = await setup(); const v = await social.facebookView(user('T1'), 'p1'); expect(v.whole).toBe(true); expect(v.pictures).toHaveLength(4);
    for (const p of v.pictures) { const im = await lib.loadImage(Buffer.from(p.split(',')[1], 'base64')); expect(im.width).toBe(im.height); }
    await expect(social.facebookView(user('T2'), 'p1')).rejects.toThrow(/Không tìm thấy/);
    const h = await setup(); h.row.designSpec = null as any; h.row.media = [0, 1, 2].map((i) => ({ url: `https://cdn.x/T1/o${i}.jpg`, kind: 'image' })); expect(await h.social.facebookView(user('T1'), 'p1')).toMatchObject({ whole: false, pictures: h.row.media.map((m) => m.url) });
  });
  drawn('rt721: words are told from a plain photo', async () => {
    const pic = async (r: any) => drawer!.draw(r.key, 'feed', Array.from({ length: Math.max(1, r.photos[0]) }, (_, i) => photo(i * 60)), { headline: 'Winter Sparkle Set', sub: 'Book your nails', salon: 'Shop', link: 'x.com', accent: '#5B5BE0', lang: 'en' } as any);
    for (const r of ALL_RECIPES.filter((_, i) => i % 23 === 0)) expect(await drawer!.hasWords!(await pic(r))).toBe(true);
    for (const h of [10, 90, 200, 300]) expect(await drawer!.hasWords!(photo(h))).toBe(false);
  });
  drawn('rt721: pictures the staff put up: with words on one, every number goes as uncut squares; none, they go as they are', async () => {
    const art = await drawer!.draw(ALL_RECIPES[0].key, 'feed', [photo(40)], { headline: 'Winter Sparkle Set', sub: 'Book your nails', salon: 'Shop', link: 'x.com', accent: '#5B5BE0', lang: 'en' } as any);
    const go = async (kinds: string) => { const s = await setup(); (s.row as any).designSpec = null; const had = global.fetch; global.fetch = (async (u: any, i: any) => (String(u) === 'https://cdn.x/T1/art.jpg' ? new Response(new Uint8Array(art), { status: 200, headers: { 'content-type': 'image/jpeg' } }) : had(u, i))) as never;
      s.row.media = [...kinds].map((k, i) => ({ url: k === 'w' ? 'https://cdn.x/T1/art.jpg' : `https://cdn.x/T1/o${i % 3}.jpg`, kind: 'image' })); await s.send(); return s.sent; };
    for (const [kinds, n] of [['wp', 2], ['wpp', 4], ['wwpp', 4], ['wpppp', 5], ['wppppp', 6]] as const) { const sent = await go(kinds); expect(sent).toHaveLength(n + 1); for (const f of sent.slice(0, n)) { const [w, h] = await size(f.body); expect(w).toBe(h); } }
    expect((await go('ppp')).slice(0, 3).map((f) => f.body.get('url'))).toHaveLength(3); expect((await go('pp'))[0].body.get('url')).toBe('https://cdn.x/T1/o0.jpg');
  });
  drawn('rt721: one picture taller than the feed shows is brought to 4:5 whole; no answer in time is never sent twice', async () => {
    const im = await lib.loadImage(await drawer!.draw(ALL_RECIPES[0].key, 'feed', [photo(40)], { headline: 'Winter Sparkle Set', sub: 'Book your nails', salon: 'Shop', link: 'x.com', accent: '#5B5BE0', lang: 'en' } as any)); const c = lib.createCanvas(1080, 1620); const g = c.getContext('2d'); g.fillStyle = '#ddd8d0'; g.fillRect(0, 0, 1080, 1620); g.drawImage(im, 0, 135); const tall = c.toBuffer('image/jpeg', 92);
    const s = await setup(); (s.row as any).designSpec = null; s.row.media = [{ url: 'https://cdn.x/T1/tall.jpg', kind: 'image' }]; const had = global.fetch; let slow = false; let tries = 0;
    global.fetch = (async (u: any, i: any) => { if (String(u) === 'https://cdn.x/T1/tall.jpg') return new Response(new Uint8Array(tall), { status: 200, headers: { 'content-type': 'image/jpeg' } }); if (slow) { tries += 1; throw Object.assign(new Error('late'), { name: 'TimeoutError' }); } return had(u, i); }) as never;
    expect((await s.send()).error).toBeNull(); expect(s.sent).toHaveLength(1); const [w, h] = await size(s.sent[0].body); expect(w / h).toBeCloseTo(0.8, 2);
    slow = true; const late = await s.send(); expect(late.unsure).toBe(true); expect(tries).toBe(1);
  });
  drawn('a before/after album gives each of its two photos a square of its own', async () => {
    const ba = { kicker: 'Problem', question: 'My nails keep breaking', lead: 'See it', steps: [{ head: 'Look', line: 'We check.' }, { head: 'Fix', line: 'We rebuild.' }], before: 'Before', after: 'After', credit: '', how: 'How', cta: 'Book', turn: 0 };
    const out = await drawer!.beforeAfter!(ba, { salon: 'S', accent: '#2F6F5E' }, photo(10), photo(200), 'square'); expect(out).toHaveLength(4);
    for (const b of out) { const im = await lib.loadImage(b); expect([im.width, im.height]).toEqual([1080, 1080]); }
    expect(await drawer!.beforeAfter!(ba, { salon: 'S', accent: '#2F6F5E' }, photo(10), photo(200))).toHaveLength(3);
  });
  it('a set Facebook refuses is sent again as the post\'s own pictures, and a layout that fails never stops the post', async () => {
    const media = ['a', 'b', 'c'].map((k) => ({ url: `https://cdn.x/T1/${k}.png`, kind: 'image' })); const sent: any[] = [];
    global.fetch = (async (_url: unknown, init?: { body?: unknown }) => { sent.push(init?.body); return init?.body instanceof FormData ? { ok: false, status: 400, json: async () => ({ error: { message: 'no' } }) } : { ok: true, status: 200, json: async () => ({ id: `F${sent.length}` }) }; }) as never;
    const s = new SocialPublishService({} as never, store) as any; const f = Buffer.from('x');
    expect((await s.toFacebook('P', 't', 'Hi', media, [f, f, f, f])).error).toBeNull(); expect(sent.filter((b) => !(b instanceof FormData)).slice(0, 3).map((b) => b.get('url'))).toEqual(media.map((m) => m.url));
    s.layoutForFacebook = async () => { throw new Error('boom'); }; expect(await s.forFacebookGrid({ tenantId: 'T1', media, designSpec: {} }, media)).toBeNull();
  });
});
