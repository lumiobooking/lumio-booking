import * as path from 'path';
import { ALL_RECIPES } from '../../../web/src/lib/design-recipes';
import { SHEET, TALL_SHEET, tallLayers } from '../../../web/src/lib/design-recipe';
import { AutopilotService } from './autopilot.service';
import { loadDrawer } from './design-server';
import { carryOn, clearDepth, edgeCost, fitAlbum, fitTile, shareOf, tileFor, toTile, wordsCut } from './fb-tiles';
import { SocialPublishService } from './social-publish.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
jest.setTimeout(60_000);
const lib: any = (() => { try { return require('@napi-rs/canvas'); } catch { return null; } })();
const DIRS = { lib: path.join(__dirname, '..', '..', 'dist', 'design-lib'), fonts: path.join(__dirname, '..', '..', 'assets', 'design-fonts') };
const withCanvas = lib ? it : it.skip;

/** What Facebook does to a picture in a grid: a cut of the tile's shape out of its middle. Returns how much is lost, each side, in picture pixels. */
const lost = (w: number, h: number, t: { w: number; h: number }) => { const k = Math.max(t.w / w, t.h / h); return { x: (w - t.w / k) / 2, y: (h - t.h / k) / 2 }; };
const picture = (w: number, h: number, paint: (c: any) => void): Buffer => { const c = lib.createCanvas(w, h); paint(c.getContext('2d')); return c.toBuffer('image/png'); };
const flat = (colour: string, mark?: (c: any) => void) => picture(1080, 1350, (c) => { c.fillStyle = colour; c.fillRect(0, 0, 1080, 1350); mark?.(c); });

describe('rt716 the shape of a Facebook tile', () => {
  it('three photos: 2:3, or 3:2 when the first one lies on its side; other numbers: square; one photo: no grid', () => {
    expect(tileFor(3, { w: 1080, h: 1350 })).toEqual({ w: 2, h: 3 }); expect(tileFor(3, { w: 1080, h: 1080 })).toEqual({ w: 2, h: 3 });
    expect(tileFor(3, { w: 1600, h: 900 })).toEqual({ w: 3, h: 2 }); expect(tileFor(4, { w: 1080, h: 1350 })).toEqual({ w: 1, h: 1 });
    expect(tileFor(1, { w: 1080, h: 1350 })).toBeNull();
  });
  it('a 4:5 picture loses a twelfth of its width each side today, and nothing once it is fitted', () => {
    const t = tileFor(3, { w: 1080, h: 1350 })!; expect(lost(1080, 1350, t).x).toBeCloseTo(90, 5);
    const f = fitTile(1080, 1350, t); expect(f).toMatchObject({ w: 1080, h: 1620, how: 'extend' });
    const l = lost(f.w, f.h, t); expect(l.x).toBeCloseTo(0, 5); expect(l.y).toBeCloseTo(0, 5);
  });
  it('every shape a shop sends ends up whole inside its tile', () => {
    for (const [w, h] of [[1080, 1350], [3024, 4032], [1080, 1920], [1200, 1200], [1600, 1200], [2000, 900]]) for (const t of [{ w: 2, h: 3 }, { w: 3, h: 2 }, { w: 1, h: 1 }]) {
      const f = fitTile(w, h, t); expect(f.w).toBeGreaterThanOrEqual(w); expect(f.h).toBeGreaterThanOrEqual(h); expect(Math.abs(f.w / f.h / (t.w / t.h) - 1)).toBeLessThan(0.013);
    }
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

describe('rt716 whole pictures — the stand-in for artwork that cannot be laid out again', () => {
  const words = (c: any) => { c.fillStyle = '#ffffff'; for (let y = 60; y < 1290; y += 24) c.fillRect(8, y, 60, 12); };
  withCanvas('everything in the 4:5 picture is still there, edge to edge, in the fitted one', async () => {
    const src = flat('#e8e2d8', (c) => { c.fillStyle = '#c01020'; c.fillRect(0, 600, 30, 100); c.fillRect(1050, 600, 30, 100); });
    const out = await toTile(lib, src, { w: 2, h: 3 }); const im = await lib.loadImage(out); expect([im.width, im.height]).toEqual([1080, 1620]);
    const c = lib.createCanvas(1080, 1620); const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    for (const px of [10, 1070]) { const d = x.getImageData(px, 135 + 650, 1, 1).data; expect(d[0]).toBeGreaterThan(150); expect(d[1]).toBeLessThan(70); }
  });
  withCanvas('rt717: only a picture whose WORDS the grid would cut gets room; a plain photo is sent as it is, so it opens full', async () => {
    const plain = flat('#c9a48f', (c) => { c.fillStyle = '#7a3040'; c.fillRect(300, 300, 400, 600); }); const poster = flat('#202020', words);
    expect(await wordsCut(lib, plain, { w: 2, h: 3 })).toBe(false); expect(await wordsCut(lib, poster, { w: 2, h: 3 })).toBe(true);
    const got = await fitAlbum(lib, [poster, plain, plain]); expect(got.map(Boolean)).toEqual([true, false, false]);
    expect(await fitAlbum(lib, [poster, poster, poster, poster])).toEqual([null, null, null, null]);
  });
});

describe('rt717 every design laid out again for the tall page', () => {
  it('fills it: photos and cards grow, what has its own shape keeps it, and nothing leaves the page', () => {
    for (const r of ALL_RECIPES) {
      const tall = tallLayers(r.layers); expect(tall).toHaveLength(r.layers.length);
      r.layers.forEach((l: any, i: number) => {
        const t = tall[i] as any; expect(t.k).toBe(l.k); if ('x' in l) expect(t.x).toBe(l.x); if ('w' in l) expect(t.w).toBe(l.w);
        if (l.k === 'photo' && l.shape !== 'circle') expect(t.h).toBeCloseTo(l.h * 1.2, 0);
        if (l.k === 'photo' && l.shape === 'circle') expect(t.h).toBe(l.h);
        // a part that ran off the bottom may still do so; one that stood on the page still stands on it
        if ('h' in l && l.y + l.h <= SHEET.h) expect(t.y + t.h).toBeLessThanOrEqual(TALL_SHEET.h + 1);
        if ('h' in l && l.y >= 0) expect(t.y).toBeGreaterThanOrEqual(-1);
      });
    }
  });
  it('type on a tag goes with the tag', () => {
    const [tag, text] = tallLayers([{ k: 'tag', c: 'paper', x: 100, y: 900, w: 500, h: 120 }, { k: 'text', role: 'headline', face: 'hand', c: 'ink', max: 60, x: 140, y: 920, w: 420, h: 80 }]) as any[];
    expect(text.h).toBe(80); expect(text.y - tag.y).toBeCloseTo(20, 1);
  });
});

describe('rt717 what is sent to Facebook', () => {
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

  drawn('a designed post goes up laid out at 2:3 — the look it carries and its photos cut from the shop\'s originals — as one unpublished set on its own Page', async () => {
    const { send, sent, seen } = await setup(); const out = await send(); expect(out.error).toBeNull(); expect(sent).toHaveLength(4);
    for (const s of sent.slice(0, 3)) { expect(s.url).toMatch(/\/PAGE_A\/photos$/); expect(s.body.get('published')).toBe('false'); expect(await size(s.body)).toEqual([1080, 1620]); }
    expect(String(sent[3].body.get('attached_media[2]'))).toContain('F3'); for (const w of seen) expect(w.tenantId).toBe('T1');
  });
  drawn('a photo or a cover someone put on the post by hand is never replaced', async () => {
    const a = await setup({ swap: true }); await a.send(); expect(a.sent[0].body).toBeInstanceOf(FormData); expect(a.sent[1].body).toBeInstanceOf(FormData); expect(a.sent[2].body.get('url')).toBe('https://cdn.x/T1/s2.jpg');
    const b = await setup({ cover: 'https://cdn.x/T1/mine.jpg' }); await b.send(); expect(b.sent.slice(0, 3).map((s) => s.body.get('url'))).toEqual(b.row.media.map((m) => m.url));
  });
  drawn('another salon\'s originals are never read: its post naming this salon\'s photos goes out as stored', async () => {
    const x = await setup({ tenant: 'T2' }); await x.send(); expect(x.sent.slice(0, 3).map((s) => s.body.get('url'))).toEqual(x.row.media.map((m) => m.url)); for (const w of x.seen) expect(w.tenantId).toBe('T2');
  });
  drawn('the person approving sees the same pictures; another salon cannot open them', async () => {
    const { social } = await setup(); const v = await social.facebookView(user('T1'), 'p1'); expect(v.pictures).toHaveLength(3); for (const p of v.pictures) { expect(p).toMatch(/^data:image\/jpeg;base64,/); const im = await lib.loadImage(Buffer.from(p.split(',')[1], 'base64')); expect(im.width / im.height).toBeCloseTo(2 / 3, 2); }
    await expect(social.facebookView(user('T2'), 'p1')).rejects.toThrow(/Không tìm thấy/);
  });
  it('a file Facebook refuses is sent again as the stored picture, and a layout that fails never stops the post', async () => {
    const media = ['a', 'b', 'c'].map((k) => ({ url: `https://cdn.x/T1/${k}.png`, kind: 'image' })); const sent: any[] = [];
    global.fetch = (async (url: unknown, init?: { body?: unknown }) => { if (String(url).startsWith('https://cdn.x/')) return new Response('', { status: 404 }); sent.push(init?.body); return init?.body instanceof FormData ? { ok: false, status: 400, json: async () => ({ error: { message: 'no' } }) } : { ok: true, status: 200, json: async () => ({ id: `F${sent.length}` }) }; }) as never;
    const s = new SocialPublishService({} as never, store) as any; const f = Buffer.from('x');
    expect((await s.toFacebook('P', 't', 'Hi', media, [f, null, null])).error).toBeNull(); expect(sent.filter((b) => !(b instanceof FormData)).slice(0, 3).map((b) => b.get('url'))).toEqual(media.map((m) => m.url));
    s.layoutForFacebook = async () => { throw new Error('boom'); }; expect(await s.forFacebookGrid({ tenantId: 'T1', media, designSpec: {} }, media)).toEqual([null, null, null]);
  });
});
