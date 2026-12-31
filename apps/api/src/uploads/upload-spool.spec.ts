/** rt749 — a clip is never held in memory, and goes straight to the media store when it can. */
import * as fs from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { Readable } from 'stream';
import { firstValueFrom, of, throwError } from 'rxjs';
import { clipHead } from './clip-head';
import { presign, r2PutUrl } from './r2';
import { BIG_UPLOAD, DropSpool, sha256File, sizeOf, sweepSpool, toDisk } from './upload-spool';

const src = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40, 7)]);
const take = (b: Buffer) => new Promise<{ path: string; size: number }>((ok, no) => toDisk._handleFile(null, { stream: Readable.from([b]) }, (e, i) => (e ? no(e) : ok(i as never))));
const later = () => new Promise((r) => setTimeout(r, 30));
const ctx = (file: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ file }) }) }) as never;

describe('rt749 on disk, not in memory', () => {
  it('the bytes land in the temporary folder, whole', async () => { const f = await take(MP4); expect(f.size).toBe(MP4.length); expect(sizeOf(f)).toBe(MP4.length); expect(fs.readFileSync(f.path)).toEqual(MP4); expect(await sha256File(f.path)).toMatch(/^[0-9a-f]{64}$/); fs.unlinkSync(f.path); });
  it('gone once answered, and gone when the handler fails', async () => {
    for (const next of [of(1), throwError(() => new Error('x'))]) { const f = await take(MP4); await firstValueFrom(new DropSpool().intercept(ctx(f), { handle: () => next as never })).catch(() => undefined); await later(); expect(fs.existsSync(f.path)).toBe(false); }
  });
  it('a file too big leaves nothing behind; a file that is not ours is never touched', async () => {
    const f = await take(MP4); await new Promise((r) => toDisk._removeFile(null, f, r as never)); expect(fs.existsSync(f.path)).toBe(false);
    const other = path.join(tmpdir(), 'lumio-up-keep-me'); fs.writeFileSync(other, 'x'); await new Promise((r) => toDisk._removeFile(null, { path: other }, r as never));
    await firstValueFrom(new DropSpool().intercept(ctx({ path: other }), { handle: () => of(1) })); await later(); await sweepSpool(Date.now() + 9e9); expect(fs.existsSync(other)).toBe(true); fs.unlinkSync(other);
  });
  it('what a broken connection left goes after two hours, not before', async () => { const f = await take(MP4); await sweepSpool(); expect(fs.existsSync(f.path)).toBe(true); await sweepSpool(Date.now() + 3 * 3_600_000); expect(fs.existsSync(f.path)).toBe(false); });
  it('every door that takes 130 MB is one of these', () => {
    expect(BIG_UPLOAD.limits.fileSize).toBe(130_000_000);
    const dir = path.join(__dirname, '..'); const doors = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.controller.ts')).map((f) => src(f));
    expect(doors.some((s) => /FileInterceptor\([^)]*fileSize: ?1[0-9]{2}_000_000/.test(s))).toBe(false);
    const n = doors.join('\n'); expect(n.match(/FileInterceptor\('file', BIG_UPLOAD\), DropSpool\)/g)).toHaveLength(6); expect(n.match(/BIG_UPLOAD\)/g)).toHaveLength(6);
  });
});

describe('rt749 an address that takes one file', () => {
  const AWS = { accessKey: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z'), host: 'examplebucket.s3.amazonaws.com' };
  it('Amazon\'s own example', () => { expect(presign({ ...AWS, method: 'GET', path: '/test.txt', seconds: 86400 })).toMatch(/X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/); });
  it('signed for this size and this kind; an hour; the secret is not in it', () => {
    const c = { account: 'a'.repeat(32), bucket: 'b-1', accessKey: 'AK', secret: 'TOPSECRET', publicBase: '' } as never; const one = r2PutUrl(c, 't/x.mp4', 'video/mp4', 10, 3600, AWS.now); const two = r2PutUrl(c, 't/x.mp4', 'video/mp4', 11, 3600, AWS.now);
    expect(one.url).toContain('X-Amz-SignedHeaders=cache-control%3Bcontent-length%3Bcontent-type%3Bhost'); expect(one.url).toContain('X-Amz-Expires=3600'); expect(one.url).not.toBe(two.url); expect(JSON.stringify(one)).not.toContain('TOPSECRET'); expect(Object.keys(one.headers).sort()).toEqual(['cache-control', 'content-type']);
  });
  it('what opens a clip, and what does not', () => { expect(clipHead(MP4)).toBe(true); expect(clipHead(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(12)]))).toBe(true); for (const b of [Buffer.from('<html><script>alert(1)'), Buffer.from('GIF89a..........'), Buffer.alloc(0)]) expect(clipHead(b)).toBe(false); });
});

describe('rt749 the service', () => {
  const ID = '0123456789abcdef0123456789abcdef'; const NAME = '11111111-2222-4333-8444-555555555555.mp4';
  const load = (store: Record<string, Buffer>, on = 'on') => {
    jest.resetModules(); const del = jest.fn(async (_c: unknown, k: string) => { delete store[k]; }); const put = jest.fn();
    jest.doMock('./r2', () => ({ ...jest.requireActual('./r2'), r2Get: async (_c: unknown, k: string) => { if (!store[k]) throw new Error('404'); return { size: store[k].length, stream: Readable.from([store[k].subarray(0, 5), store[k].subarray(5)]) }; }, r2Delete: del, r2Put: async (_c: unknown, k: string, body: unknown) => { const b: Buffer[] = []; const s = (body as { stream?: Readable }).stream; if (s) for await (const x of s) b.push(x as Buffer); put(k, Buffer.concat(b), !!s); } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UploadsService } = require('./uploads.service'); const conf: Record<string, string> = { storage_r2_on: on };
    const s = new UploadsService({ get: async (k: string) => conf[k] ?? null } as never, {} as never); s.verifyPublic = async () => null;
    s.r2Setup = async () => ({ r2: { account: ID, bucket: 'lumio-media', accessKey: 'AK', secret: 'S' }, prefix: '', publicBase: 'https://files.x' }); return { s, del, put };
  };
  it('an address in the caller\'s own folder, under a name of ours', async () => {
    const r = await load({}).s.directStart('salon-A', { name: '../salon-B/x.mp4', type: 'video/mp4', size: 5_000_000 });
    expect(r.file).toMatch(/^[0-9a-f-]{36}\.mp4$/); expect(r.url).toContain(`/lumio-media/salon-A/${r.file}?`); expect(r.url).not.toContain('salon-B');
  });
  it('not a clip, too big, no size: refused. No R2: the old way', async () => {
    const { s } = load({}); for (const b of [{ name: 'a.jpg', type: 'image/jpeg', size: 9 }, { name: 'a.mp4', type: 'video/mp4', size: 120_000_001 }, { name: 'a.mp4', type: 'video/mp4' }]) await expect(s.directStart('A', b)).rejects.toThrow();
    expect(await load({}, 'off').s.directStart('A', { name: 'a.mp4', type: 'video/mp4', size: 9 })).toEqual({ url: null });
  });
  it('what arrived is a clip: its address', async () => { expect(await load({ [`A/${NAME}`]: MP4 }).s.directDone('A', NAME)).toEqual({ url: `https://files.x/A/${NAME}`, kind: 'video' }); });
  it('one salon cannot name another\'s file', async () => {
    const { s, del } = load({ [`B/${NAME}`]: MP4 }); await expect(s.directDone('A', NAME)).rejects.toThrow(/Chưa nhận được/);
    for (const f of [`../B/${NAME}`, `B/${NAME}`, '', 'x.mp4', NAME.replace('mp4', 'html')]) await expect(s.directDone('A', f)).rejects.toThrow(/không hợp lệ/); expect(del).not.toHaveBeenCalled();
  });
  it('a page dressed as a clip is refused and taken away', async () => { const store = { [`A/${NAME}`]: Buffer.from('<html><script>alert(1)</script>') }; const { s, del } = load(store); await expect(s.directDone('A', NAME)).rejects.toThrow(/không phải video/); expect(del).toHaveBeenCalledWith(expect.anything(), `A/${NAME}`); });
  it('a clip on disk is streamed to the store, whole', async () => {
    const f = await take(MP4); const { s, put } = load({}); const out = await s.uploadFile('A', { ...f, mimetype: 'video/mp4', originalname: 'a.mp4' }); fs.unlinkSync(f.path);
    expect(out.kind).toBe('video'); expect(put).toHaveBeenCalledWith(expect.stringMatching(/^A\/[0-9a-f-]{36}\.mp4$/), MP4, true);
  });
  it('the salon comes from the login, never from what is sent', () => { const c = src('uploads/uploads.controller.ts'); const part = c.slice(c.indexOf("@Post('direct/start')"), c.indexOf("@Post('post-image')")); expect(part.match(/resolveTenantScope\(user\)/g)!.length).toBeGreaterThanOrEqual(2); expect(part).not.toMatch(/body\??\.tenant/); });
});
