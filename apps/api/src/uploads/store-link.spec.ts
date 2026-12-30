/** rt742 — Kampai Sushi: a clip that had reached our server was lost to one dropped connection, with no word of why. */
import * as fs from 'fs';
import * as path from 'path';
import { OPEN_AT_ONCE, STORE_SAYS, StoreError, onStore, storeFault, storeMessage, storeReport, worthRetry } from './store-link';

const err = (message: string, code?: number | string) => Object.assign(new Error(message), code === undefined ? {} : { code });
const link = () => ({ closed: 0, close() { this.closed += 1; } }) as any;
const now = async () => undefined;

describe('rt742 what the host said', () => {
  it.each([
    [err('421 Too many connections (8) from this IP', 421), 'BUSY'], [err('Too many connections'), 'BUSY'], [err('530 Login authentication failed', 530), 'LOGIN'],
    [err('552 Disk quota exceeded', 552), 'FULL'], [err('451 No space left on device', 451), 'FULL'], [err('550 Permission denied', 550), 'DENIED'],
    [err('Timeout (control socket)'), 'LINK'], [err('read ECONNRESET', 'ECONNRESET'), 'LINK'], [err('425 Unable to build data connection', 425), 'LINK'], [err('Server sent FIN packet unexpectedly, closing connection.'), 'LINK'], [err('hm'), 'OTHER'],
  ] as const)('%s', (e, want) => { expect(storeFault(e)).toBe(want); });
  it('a wrong password and a full disk are not tried again', () => { expect(['BUSY', 'LINK', 'OTHER'].every((f) => worthRetry(f as any))).toBe(true); expect(['LOGIN', 'FULL', 'DENIED'].some((f) => worthRetry(f as any))).toBe(false); });
  it('the sentence carries a code, and never the host\'s own words', () => { for (const f of Object.keys(STORE_SAYS)) expect(storeMessage(f as any)).toMatch(new RegExp(`\\(mã KHO-${f}\\)$`)); expect(new StoreError('LOGIN', '530 user u123@host refused', 1).message).not.toMatch(/u123|host/); });
});

describe('rt742 one door', () => {
  it('a dropped connection is tried again on a fresh one, and the first is closed', async () => {
    const made: any[] = []; let n = 0;
    const out = await onStore(() => { const c = link(); made.push(c); return c; }, now, async () => { n += 1; if (n < 3) throw err('Timeout (data socket)'); return 'up'; }, { wait: now });
    expect(out).toBe('up'); expect(made).toHaveLength(3); expect(made.every((c) => c.closed > 0)).toBe(true); expect(storeReport().ok).toBe(true);
  });
  it('gives up after three, says which kind, and the probe shows it without any address', async () => {
    await expect(onStore(link, async () => { throw err('421 too many from 1.2.3.4', 421); }, now, { wait: now })).rejects.toMatchObject({ fault: 'BUSY', tries: 3 });
    const r = storeReport(); expect(r).toMatchObject({ ok: false, fault: 'BUSY', failuresInARow: 1, open: 0, waiting: 0 }); expect(JSON.stringify(r)).not.toMatch(/1\.2\.3\.4/);
  });
  it('a refused login is asked once', async () => { let n = 0; await expect(onStore(link, async () => { n += 1; throw err('530', 530); }, now, { wait: now })).rejects.toBeInstanceOf(StoreError); expect(n).toBe(1); });
  it('a stream already part-read is not sent a second time', async () => { let n = 0; await expect(onStore(link, now, async () => { n += 1; throw err('ECONNRESET', 'ECONNRESET'); }, { wait: now, again: () => false })).rejects.toBeInstanceOf(StoreError); expect(n).toBe(1); });
  it('never more than a few connections at once, everyone gets a turn, a failure frees its place', async () => {
    let on = 0; let most = 0; const done: number[] = [];
    await Promise.all(Array.from({ length: 12 }, (_, i) => onStore(link, now, async () => { on += 1; most = Math.max(most, on); await new Promise((r) => setTimeout(r, 2)); on -= 1; if (i % 4 === 0) throw err('552 quota', 552); done.push(i); }, { wait: now }).catch(() => undefined)));
    expect(most).toBe(OPEN_AT_ONCE); expect(done).toHaveLength(9); expect(storeReport()).toMatchObject({ open: 0, waiting: 0 });
  });
});

describe('rt742 the service', () => {
  const load = (upload: jest.Mock) => {
    jest.resetModules(); jest.doMock('basic-ftp', () => ({ Client: class { access = jest.fn(async () => undefined); ensureDir = dirs; uploadFrom = upload; close = jest.fn(); } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { UploadsService } = require('./uploads.service'); const conf: Record<string, string> = { storage_ftp_host: 'h', storage_ftp_user: 'u', storage_ftp_pass: 'p', storage_public_base: 'https://m.x', storage_ftp_base_path: '/pub' };
    const s = new UploadsService({ get: async (k: string) => conf[k] ?? null } as any, {} as any); s.verifyPublic = async () => null; return s;
  };
  const dirs = jest.fn(async (_d: string) => undefined);
  beforeEach(() => { dirs.mockClear(); jest.spyOn(global, 'setTimeout').mockImplementation(((f: () => void) => { setImmediate(f); return 0 as never; }) as never); });
  afterEach(() => jest.restoreAllMocks());
  it('a clip survives a dropped connection, whole, in its own salon\'s folder', async () => {
    const got: Buffer[] = []; let n = 0; const up = jest.fn(async (s: any) => { const b: Buffer[] = []; for await (const c of s) b.push(c); n += 1; if (n === 1) throw err('Timeout (data socket)'); got.push(Buffer.concat(b)); });
    const out = await load(up).uploadFile('salon-A', { buffer: Buffer.from('clip'), mimetype: 'video/mp4', originalname: 'a.mp4' });
    expect(got).toEqual([Buffer.from('clip')]); expect(out.url).toMatch(/^https:\/\/m\.x\/salon-A\/[a-f0-9-]+\.mp4$/); expect(dirs.mock.calls.every(([d]) => d === '/pub/salon-A')).toBe(true);
  });
  it('a full store is said so, to the person who sent it', async () => {
    const s = load(jest.fn(async () => { throw err('552 Disk quota exceeded', 552); }));
    await expect(s.uploadFile('A', { buffer: Buffer.from('x'), mimetype: 'video/mp4', originalname: 'a.mp4' })).rejects.toThrow(/hết chỗ.*KHO-FULL/);
  });
});

describe('rt742 on the screen', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../../web/src/app/salon/content/page.tsx'), 'utf8');
  it('the clip is kept for one press, for this salon\'s this post only', () => { expect(page).toMatch(/failedVideo\.of === draftKey\(user\?\.tenantId, postDraft\.id\)/); expect(page).toMatch(/if \(!postErr\) setFailedVideo\(null\)/); });
});
