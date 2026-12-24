import * as fs from 'fs';
import * as path from 'path';
import { AutopilotService } from './autopilot.service';
import { SERVER_WAIT_MS, fitWithin, loadDrawer, serverLooks, type Drawer } from './design-server';

describe('rt612 which posts the API may draw by itself', () => {
  const has = (k: string, n: number) => k !== 'unknown' && !(k === 'film-strip' && n < 2);
  const spec = (opts: unknown[]) => ({ kind: 'photo', options: opts });
  it('a photo post whose every look is a recipe it knows', () => {
    expect(serverLooks(spec([{ recipe: 'a' }, { recipe: 'b' }, { recipe: 'c' }]), 1, has)).toEqual(['a', 'b', 'c']);
  });
  it('not a designer\'s template, an older composition, an unknown recipe, or one short of photos', () => {
    expect(serverLooks(spec([{ recipe: 'a' }, { template: { image: 'x' }, recipe: 'b' }]), 1, has)).toBeNull();
    expect(serverLooks(spec([{ compose: 'poster' }, { recipe: 'b' }]), 1, has)).toBeNull();
    expect(serverLooks(spec([{ recipe: 'a' }, { recipe: 'unknown' }]), 1, has)).toBeNull();
    expect(serverLooks(spec([{ recipe: 'a' }, { recipe: 'film-strip' }]), 1, has)).toBeNull();
  });
  it('not a reel, a single design, or a post with no photo', () => {
    expect(serverLooks({ kind: 'reel', options: [{ recipe: 'a' }, { recipe: 'b' }] }, 1, has)).toBeNull();
    expect(serverLooks(spec([{ recipe: 'a' }]), 1, has)).toBeNull();
    expect(serverLooks(spec([{ recipe: 'a' }, { recipe: 'b' }]), 0, has)).toBeNull();
  });
  it('brings a large photo down, leaves a small one', () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 2000, h: 1500 }); expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
});

describe('rt612 the server-draw loop', () => {
  const NOW = new Date('2026-12-24T10:00:00Z');
  function make() {
    const old = new Date(NOW.getTime() - SERVER_WAIT_MS - 60_000); const soon = new Date(NOW.getTime() + 3 * 86_400_000);
    const spec = () => ({ kind: 'photo', headline: 'H', sub: 'S', salon: 'Shop', link: 'l', accent: '#112233', assetIds: ['as'], options: [{ recipe: 'r1', name: 'A' }, { recipe: 'r2', name: 'B' }], rendered: [] });
    const posts = [
      { id: 'a1', tenantId: 'tenant-a', designState: 'todo', status: 'scheduled', scheduledAt: soon, updatedAt: old, channels: ['facebook'], media: [{ url: 'https://m/raw.jpg', kind: 'image' }], designSpec: { ...spec(), assetIds: ['as-a'] } },
      { id: 'a2', tenantId: 'tenant-a', designState: 'todo', status: 'draft', scheduledAt: soon, updatedAt: NOW, channels: ['facebook'], media: [], designSpec: { ...spec(), assetIds: ['as-a'] } },
      { id: 'b1', tenantId: 'tenant-b', designState: 'todo', status: 'draft', scheduledAt: soon, updatedAt: old, channels: ['facebook'], media: [], designSpec: { ...spec(), assetIds: ['as-a'] } },
    ] as Record<string, any>[];
    const assets = [{ id: 'as-a', tenantId: 'tenant-a', mediaType: 'photo', url: 'https://m/raw.jpg', framing: null }];
    const hit = (w: Record<string, any>) => (r: Record<string, any>) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && !(v instanceof Date)
      ? ('in' in v ? v.in.includes(r[k]) : 'gt' in v ? r[k] > v.gt : 'lt' in v ? r[k] < v.lt : true) : r[k] === v));
    const uploads: { tenantId: string; name: string }[] = [];
    const db = {
      scheduledPost: {
        findMany: async ({ where }: any) => posts.filter(hit(where)), findFirst: async ({ where }: any) => posts.find(hit(where)) ?? null,
        updateMany: async ({ where, data }: any) => { const p = posts.find(hit(where)); if (p) Object.assign(p, data, { updatedAt: NOW }); return { count: p ? 1 : 0 }; },
      },
      autopilotAsset: { findMany: async ({ where }: any) => assets.filter(hit(where)), findFirst: async ({ where }: any) => assets.find(hit(where)) ?? null },
      auditLog: { count: async () => 0 },
    };
    const audits: Record<string, any>[] = [];
    const up = { uploadFile: async (tenantId: string, f: { originalname?: string }) => { uploads.push({ tenantId, name: String(f.originalname) }); return { url: `https://m/${tenantId}/${f.originalname}`, kind: 'image' }; } };
    const svc = new AutopilotService(db as never, { log: async (a: Record<string, any>) => { audits.push(a); } } as never, {} as never, undefined, undefined, up as never);
    const drawn: string[] = [];
    const drawer: Drawer = { has: () => true, slide: async () => { drawn.push('slide'); return Buffer.from('jpg'); }, draw: async (k, shape) => { drawn.push(`${typeof k === 'string' ? k : String(k.key)}:${shape}`); return Buffer.from('jpg'); } };
    (svc as any).drawer = drawer;
    (svc as any).bytesOf = async (w: Record<string, any>) => { if (!assets.find(hit(w))) throw new Error('not found'); return { stream: (async function* () { yield Buffer.from('raw'); })(), type: 'image/jpeg', length: 3 }; };
    return { svc, posts, uploads, audits, drawn };
  }
  it('draws every look of a post no browser drew, stores the files in the post\'s own salon, and finishes it', async () => {
    const { svc, posts, uploads, audits, drawn } = make();
    expect(await svc.serverDraw(5, NOW)).toBe(1);
    expect(drawn).toEqual(['r1:feed', 'r2:feed']);
    expect(uploads).toEqual([{ tenantId: 'tenant-a', name: 'cover-1.jpg' }, { tenantId: 'tenant-a', name: 'cover-2.jpg' }]);
    expect(posts[0].designState).toBe('done'); expect(posts[0].media[0].url).toBe('https://m/tenant-a/cover-1.jpg');
    expect(posts[0].designSpec.rendered).toEqual(['https://m/tenant-a/cover-1.jpg', 'https://m/tenant-a/cover-2.jpg']);
    expect(audits.find((a) => a.action === 'autopilot.designed')).toMatchObject({ tenantId: 'tenant-a', resourceId: 'a1', metadata: { by: 'server' } });
  });
  it('leaves a post a browser may still be drawing (touched in the last ten minutes)', async () => {
    const { svc, posts } = make(); await svc.serverDraw(5, NOW);
    expect(posts[1].designState).toBe('todo');
  });
  it('never reaches for another salon\'s photos: a post listing them draws nothing (tenant isolation)', async () => {
    const { svc, posts, uploads } = make(); await svc.serverDraw(5, NOW);
    expect(posts[2].designState).toBe('todo'); expect(uploads.every((u) => u.tenantId === 'tenant-a')).toBe(true);
  });
  it('draws the wide covers too when the post goes to Google', async () => {
    const { svc, posts, drawn } = make(); posts[0].channels = ['facebook', 'google'];
    await svc.serverDraw(5, NOW);
    expect(drawn).toEqual(['r1:wide', 'r2:wide', 'r1:feed', 'r2:feed']);
  });
  it('cuts the album\'s other pictures to the cover\'s shape, in the post\'s own salon', async () => {
    const { svc, posts, uploads, drawn } = make();
    posts[0].media = [{ url: 'https://m/raw.jpg', kind: 'image' }, { url: 'https://m/raw2.jpg', kind: 'image' }];
    posts[0].designSpec.assetIds = ['as-a', 'as-a2'];
    ((svc as any).db.autopilotAsset as any).findMany = async () => [{ id: 'as-a', tenantId: 'tenant-a', mediaType: 'photo', url: 'https://m/raw.jpg', framing: null }, { id: 'as-a2', tenantId: 'tenant-a', mediaType: 'photo', url: 'https://m/raw2.jpg', framing: null }];
    (svc as any).bytesOf = async () => ({ stream: (async function* () { yield Buffer.from('raw'); })(), type: 'image/jpeg', length: 3 });
    await svc.serverDraw(5, NOW);
    expect(drawn[0]).toBe('slide'); expect(uploads[0]).toEqual({ tenantId: 'tenant-a', name: 'slide-2.jpg' });
    expect(posts[0].media[1].url).toBe('https://m/tenant-a/slide-2.jpg'); expect(posts[0].designState).toBe('done');
  });
  it('draws a look that travels with the post as data, and reports what it has done', async () => {
    const { svc, posts, drawn } = make();
    posts[0].designSpec.options = [{ recipe: 'r1' }, { recipe: 'learned-x', data: { key: 'learned-x' } }];
    await svc.serverDraw(5, NOW);
    expect(drawn).toEqual(['r1:feed', 'learned-x:feed']);
    expect(svc.drawStatus()).toMatchObject({ canDraw: true, drawn: 1 });
  });
  it('gives up on a post after two failures and leaves it to the browsers', async () => {
    const { svc, drawn } = make();
    (svc as any).drawer = { has: () => true, slide: async () => Buffer.from('s'), draw: async () => { drawn.push('x'); throw new Error('boom'); } };
    await svc.serverDraw(5, NOW); await svc.serverDraw(5, NOW); await svc.serverDraw(5, NOW);
    expect(drawn).toHaveLength(2);
  });
  it('does nothing where the API cannot draw', async () => {
    const { svc, posts } = make(); (svc as any).drawer = null;
    expect(await svc.serverDraw(5, NOW)).toBe(0); expect(posts[0].designState).toBe('todo');
  });
});

/** The real thing, when the canvas library and the built drawing code are on this machine (they are on the server; a laptop without them skips). */
const LIB = path.join(__dirname, '..', '..', 'dist', 'design-lib'); const FONTS = path.join(__dirname, '..', '..', 'assets', 'design-fonts');
let canvasHere = false; try { require.resolve('@napi-rs/canvas'); canvasHere = fs.existsSync(path.join(LIB, 'design-recipe.js')); } catch { canvasHere = false; }
(canvasHere ? describe : describe.skip)('rt612 a real drawing', () => {
  it('every font file the drawer registers is in the repo', () => {
    expect(fs.readdirSync(FONTS).filter((f) => f.endsWith('.woff2'))).toHaveLength(20);
  });
  it('draws a feed sheet and a wide sheet as JPEGs of the right size', async () => {
    const logs: string[] = [];
    const d = loadDrawer((m) => logs.push(m), { lib: LIB, fonts: FONTS });
    expect(logs).toEqual([]); expect(d).not.toBeNull();
    const { createCanvas, loadImage } = require('@napi-rs/canvas');
    const c = createCanvas(900, 1200); const x = c.getContext('2d'); x.fillStyle = '#c9a'; x.fillRect(0, 0, 900, 1200);
    const photo = c.toBuffer('image/jpeg', 80) as Buffer;
    const words = { headline: 'Bộ móng đón Tết đã mở lịch', sub: 'Nhắn tiệm để đặt lịch', salon: 'Tiệm Nail Mộc Lan', link: 'lumiobooking.com/x', accent: '#B4533C', occasion: 'tet', lang: 'vi' };
    expect(d!.has('taped-polaroid', 1)).toBe(true); expect(d!.has('film-strip', 1)).toBe(false); expect(d!.has('nope', 3)).toBe(false);
    // rt613: a look that came as data is drawn after this API's own check of it; a broken one is refused; an album picture is cut
    const { EXAMPLE } = require('./recipe-learn');
    const asData = { ...JSON.parse(JSON.stringify(EXAMPLE)), key: 'as-data' };
    expect(d!.has(asData, 1)).toBe(true); expect(d!.has({ ...asData, layers: [] }, 1)).toBe(false);
    const fromData = await loadImage(await d!.draw(asData, 'feed', [photo], words)); expect([fromData.width, fromData.height]).toEqual([1080, 1350]);
    const cut = await loadImage(await d!.slide(photo, [0.5, 0.4])); expect([cut.width, cut.height]).toEqual([1080, 1350]);
    for (const [shape, w, h] of [['feed', 1080, 1350], ['wide', 1200, 900]] as const) {
      const out = await d!.draw('taped-polaroid', shape, [photo], words);
      expect(out.subarray(0, 2).toString('hex')).toBe('ffd8');
      const img = await loadImage(out); expect([img.width, img.height]).toEqual([w, h]);
    }
  });
});
