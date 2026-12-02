/**
 * rt266 — Aloha Nails: four photos of a post were refused with "fetch failed"
 * while each one was on the media server and opened in a browser. A dropped
 * connection is retried; a host that served our uploads minutes ago is
 * trusted; a wrong address (HTTP error, a web page instead of a photo) is
 * still refused at once.
 */
import { UploadsService } from './uploads.service';

type V = { verifyPublic: (url: string, expect?: 'image' | 'video') => Promise<string | null>; lastGoodRead: Map<string, number> };
const svc = () => Object.create(UploadsService.prototype, { lastGoodRead: { value: new Map<string, number>() } }) as V;
const img = () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'image/jpeg' }), body: null });
const URL1 = 'https://media.example.com/t1/a.jpg';

describe('rt266 read-back of an upload', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; jest.useRealTimers(); });
  beforeEach(() => { jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => { fn(); return 0 as never; }) as never); });
  afterEach(() => jest.restoreAllMocks());

  it('a dropped connection is retried, and the photo is accepted when it answers', async () => {
    let n = 0;
    global.fetch = jest.fn(async () => { n++; if (n < 3) throw new TypeError('fetch failed'); return img(); }) as never;
    expect(await svc().verifyPublic(URL1)).toBeNull();
    expect(n).toBe(3);
  });
  it('never answering, and the host never answered before → refused, with the address', async () => {
    global.fetch = jest.fn(async () => { throw new TypeError('fetch failed'); }) as never;
    expect(await svc().verifyPublic(URL1)).toMatch(/fetch failed/);
  });
  it('never answering, but the same host served an upload minutes ago → accepted', async () => {
    const s = svc();
    s.lastGoodRead.set('media.example.com', Date.now() - 60_000);
    global.fetch = jest.fn(async () => { throw new TypeError('fetch failed'); }) as never;
    expect(await s.verifyPublic(URL1)).toBeNull();
  });
  it('a wrong address is refused at once, not retried', async () => {
    const f = jest.fn(async () => ({ ok: false, status: 404, headers: new Headers(), body: null }));
    global.fetch = f as never;
    const s = svc();
    s.lastGoodRead.set('media.example.com', Date.now());
    expect(await s.verifyPublic(URL1)).toMatch(/HTTP 404/);
    expect(f).toHaveBeenCalledTimes(1);
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), body: null })) as never;
    expect(await s.verifyPublic(URL1)).toMatch(/text\/html/);
  });
});
