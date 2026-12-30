/** rt744 — moving to R2: nothing switches before the whole way round is proved, nothing is deleted, no address changes, no salon's file lands in another's folder. */
import { planMove } from './store-move';
import type { HostFile } from './store-sweep';

const put = jest.fn(); const del = jest.fn(async () => undefined); let stands: { key: string; size: number; at: null }[] = [];
jest.mock('./r2', () => ({ ...jest.requireActual('./r2'), r2Put: (...a: unknown[]) => put(...a), r2Delete: (...a: unknown[]) => (del as jest.Mock)(...a), r2List: async () => stands }));
import { StoreMoveService } from './store-move.service';
import { UploadsService } from './uploads.service';
import { basesOf } from '../content/media-store';
import { storagePathOf } from '../content/media-retention';

const NOW = new Date(); const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`; const f = (x: Partial<HostFile> = {}): HostFile => ({ folder: 'A', name: `${id(1)}.jpg`, size: 4, at: new Date(NOW.getTime() - 40 * 86_400_000), ...x });
const ACC = '0123456789abcdef0123456789abcdef';
const full = (x: Record<string, string> = {}): Record<string, string> => ({ storage_ftp_host: 'h', storage_ftp_user: 'u', storage_ftp_pass: 'p', storage_ftp_base_path: '/pub', storage_public_base: 'https://media.x.com', storage_r2_account: ACC, storage_r2_key: 'k'.repeat(32), storage_r2_secret: 's'.repeat(64), storage_r2_bucket: 'lumio-media', storage_r2_domain: 'files.x.com', ...x });
const conf = (c: Record<string, string>) => ({ c, get: async (k: string) => c[k], setMany: async (u: Record<string, string>) => { for (const [k, v] of Object.entries(u)) if (v) c[k] = v; } });
const uploads = (p: ReturnType<typeof conf>) => { const u = new UploadsService(p as never, {} as never); (u as unknown as { verifyPublic: unknown }).verifyPublic = async () => null; return u; };
const whole = async (b: unknown) => { if (Buffer.isBuffer(b)) return b; const o: Buffer[] = []; for await (const c of (b as { stream: AsyncIterable<Buffer> }).stream) o.push(Buffer.from(c)); return Buffer.concat(o); };
beforeEach(() => { put.mockReset(); put.mockImplementation(async (_c, _k, b) => { await whole(b); }); del.mockClear(); stands = []; });
afterEach(() => jest.restoreAllMocks());

describe('rt744 what is copied', () => {
  it('what is in use and not there yet, the small ones first; what nothing names is left behind', () => {
    const p = planMove([f({ size: 900 }), f({ name: `${id(2)}.jpg`, size: 5 }), f({ name: `${id(3)}.mp4` }), f({ name: `${id(4)}.jpg` }), f({ folder: '', name: 'logo.png', size: 9 }), f({ name: 'index.php' })], new Map([[`A/${id(3)}.mp4`, 4]]), new Set([`${id(1)}.jpg`, `${id(2)}.jpg`]), NOW);
    expect(p.todo.map((x) => x.name)).toEqual([`${id(2)}.jpg`, 'logo.png', `${id(1)}.jpg`]); expect(p).toMatchObject({ there: 1, unused: 1, odd: 1 });
  });
  it('a file half copied is copied again; a young one nothing names yet goes too', () => { const p = planMove([f({ size: 8 }), f({ name: `${id(5)}.jpg`, at: NOW })], new Map([[`A/${id(1)}.jpg`, 3]]), new Set([`${id(1)}.jpg`]), NOW); expect(p.todo).toHaveLength(2); });
});

describe('rt744 the store in use', () => {
  it('before the switch, files go to the old host as ever', async () => { const u = uploads(conf(full())); const ftp = jest.spyOn(u as never as { put: () => Promise<void> }, 'put').mockResolvedValue(undefined); const o = await u.uploadFile('A', { buffer: Buffer.from('x'), mimetype: 'image/jpeg' }); expect(o.url).toMatch(/^https:\/\/media\.x\.com\/A\//); expect(ftp).toHaveBeenCalled(); expect(put).not.toHaveBeenCalled(); });
  it('after it, to R2: the salon\'s own folder, its type said, the new address', async () => {
    const u = uploads(conf(full({ storage_r2_on: 'on' }))); const o = await u.uploadFile('A/../B', { buffer: Buffer.from('clip'), mimetype: 'video/mp4' }); const [c, key, , type] = put.mock.calls[0];
    expect(c.bucket).toBe('lumio-media'); expect(key).toMatch(/^AB\/[0-9a-f-]{36}\.mp4$/); expect(type).toBe('video/mp4'); expect(o.url).toBe(`https://files.x.com/${key}`);
  });
  it('a stream arrives whole with its length known, and a dropped connection does not lose it', async () => {
    const got: { b: Buffer; size: number }[] = []; let n = 0; put.mockImplementation(async (_c, _k, b) => { n += 1; const w = await whole(b); if (n === 1) throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }); got.push({ b: w, size: b.size }); });
    jest.spyOn(global, 'setTimeout').mockImplementation(((g: () => void) => { setImmediate(g); return 0 as never; }) as never);
    const { Readable } = await import('stream'); await uploads(conf(full({ storage_r2_on: 'on' }))).uploadStream('A', { stream: Readable.from([Buffer.from('ab'), Buffer.from('cde')]), mime: 'video/mp4' }); expect(got).toEqual([{ b: Buffer.from('abcde'), size: 5 }]);
  });
  it('files under both addresses are known as ours, and a stranger\'s link is not', async () => {
    const b = await basesOf(uploads(conf(full({ storage_r2_on: 'on' })))); expect(b).toEqual(['https://files.x.com', 'https://media.x.com']);
    for (const h of b) expect(storagePathOf(`${h}/A/x.jpg`, b)).toBe('A/x.jpg'); expect(storagePathOf('https://files.x.com.evil.com/A/x.jpg', b)).toBeNull(); expect(storagePathOf('https://other.com/A/x.jpg', b)).toBeNull();
  });
  it('an old address with a folder keeps that folder in R2, so the old address can be pointed there', async () => { const s = await uploads(conf(full({ storage_public_base: 'https://media.x.com/up/' }))).r2Setup(); expect(s).toMatchObject({ prefix: 'up/', publicBase: 'https://files.x.com/up' }); });
});

describe('rt744 switching and moving', () => {
  const make = (c: Record<string, string>, files: HostFile[] = [], used = new Set<string>()) => { const p = conf(c); const u = uploads(p); u.listOld = async () => files; const s = new StoreMoveService({ auditLog: { create: async () => undefined } } as never, p as never, u, { used: async () => used } as never); return { s, u, c }; };
  it('a test that fails switches nothing, and no key is ever sent back', async () => {
    const w = make(full()); w.u.r2Test = async () => ({ ok: false, cors: false, message: 'no' }); const r = await w.s.setup({}, 'u'); expect(w.c.storage_r2_on).toBeUndefined(); expect(JSON.stringify(r)).not.toMatch(/k{32}|s{64}/); expect(r.view.account).toBe('…abcdef');
    w.u.r2Test = async () => ({ ok: true, cors: true, message: 'yes' }); await w.s.setup({}, 'u'); expect(w.c.storage_r2_on).toBe('on');
  });
  it('while it runs, a wrong new key is put back, and the bucket cannot be changed under it', async () => { const w = make(full({ storage_r2_on: 'on' })); w.u.r2Test = async () => ({ ok: false, cors: false, message: 'no' }); await w.s.setup({ secret: 'z'.repeat(64) }, 'u'); expect(w.c.storage_r2_secret).toBe('s'.repeat(64)); await expect(w.s.setup({ bucket: 'other-one' }, 'u')).rejects.toThrow('đang chạy'); });
  it('copies each file to its own path, deletes nothing, and is done only when all stand there', async () => {
    const w = make(full({ storage_r2_on: 'on', storage_move: 'on' }), [f(), f({ folder: 'B', name: `${id(2)}.jpg` })], new Set([`${id(1)}.jpg`, `${id(2)}.jpg`]));
    const asked: string[] = []; jest.spyOn(global, 'fetch').mockImplementation(async (u) => { asked.push(String(u)); return new Response('data', { headers: { 'content-length': '4' } }); });
    const j = await w.s.run(); expect(j).toMatchObject({ done: 2, failed: 0, left: 0 }); expect(asked.sort()).toEqual([`https://media.x.com/A/${id(1)}.jpg`, `https://media.x.com/B/${id(2)}.jpg`]); expect(put.mock.calls.map((c) => c[1]).sort()).toEqual([`A/${id(1)}.jpg`, `B/${id(2)}.jpg`]); expect(del).not.toHaveBeenCalled(); expect(w.c.storage_move).toBe('done');
  });
  it('a file that comes short is not taken, and the move is not called done', async () => {
    jest.spyOn(global, 'setTimeout').mockImplementation(((g: () => void) => { setImmediate(g); return 0 as never; }) as never);
    const w = make(full({ storage_r2_on: 'on', storage_move: 'on' }), [f()], new Set([`${id(1)}.jpg`])); jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('da', { headers: { 'content-length': '2' } })); const j = await w.s.run(); expect(j).toMatchObject({ done: 0, failed: 1, left: 1 }); expect(put).not.toHaveBeenCalled(); expect(w.c.storage_move).toBe('on'); await expect(w.s.confirmOld('u')).rejects.toThrow('chưa chuyển xong');
  });
  it('the old address counts as moved only when it serves a file that stands in R2 alone', async () => {
    const w = make(full({ storage_r2_on: 'on', storage_move: 'done' })); const net = jest.spyOn(global, 'fetch').mockImplementation(async () => new Response('', { status: 404 })); expect((await w.s.confirmOld('u')).ok).toBe(false); expect(w.c.storage_old_moved).toBeUndefined();
    net.mockImplementation(async () => new Response('x', { headers: { 'content-type': 'image/png' } })); expect((await w.s.confirmOld('u')).ok).toBe(true); expect(w.c.storage_old_moved).toBe('on'); expect(del).toHaveBeenCalledTimes(2);
  });
});

describe('rt744 who may', () => {
  it('every store route is the Super Admin\'s', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, 'uploads.controller.ts'), 'utf8') as string; const routes = [...src.matchAll(/(@Roles\([^)]*\))\s*\n\s*@(?:Get|Post)\('storage\/(?:sweep|r2)[^']*'\)/g)]; expect(routes).toHaveLength(9); for (const r of routes) expect(r[1]).toBe('@Roles(UserRole.SUPER_ADMIN)'); expect([...src.matchAll(/'storage\/(?:sweep|r2)/g)]).toHaveLength(9);
  });
});
