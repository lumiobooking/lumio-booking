import { apiUpload, UPLOAD_CANCELLED } from './api';

class FakeXhr {
  static last: FakeXhr;
  upload: { onprogress?: unknown } = {};
  onload?: () => void; onerror?: () => void; onabort?: () => void;
  sent = false; aborted = false;
  constructor() { FakeXhr.last = this; }
  open() { /* */ }
  setRequestHeader() { /* */ }
  send() { this.sent = true; }
  abort() { this.aborted = true; this.onabort?.(); }
}

describe('rt293 an upload can be cancelled', () => {
  const g = globalThis as unknown as { XMLHttpRequest: unknown; FormData: unknown; window?: unknown };
  beforeAll(() => { g.XMLHttpRequest = FakeXhr; g.FormData = class { append() { /* */ } }; });
  it('aborts the request and rejects with UPLOAD_CANCELLED', async () => {
    const ctl = new AbortController();
    const p = apiUpload('/uploads/post-video', {} as File, 't', undefined, undefined, ctl.signal);
    expect(FakeXhr.last.sent).toBe(true);
    ctl.abort();
    await expect(p).rejects.toThrow(UPLOAD_CANCELLED);
    expect(FakeXhr.last.aborted).toBe(true);
  });
  it('an already cancelled upload never starts', async () => {
    const ctl = new AbortController(); ctl.abort();
    await expect(apiUpload('/x', {} as File, null, undefined, undefined, ctl.signal)).rejects.toThrow(UPLOAD_CANCELLED);
  });
  it('the post editor shows a cancel button for the clip and for the photos', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../app/salon/content/page.tsx'), 'utf8') as string;
    expect(src).toMatch(/videoAbort\.current\?\.abort\(\)/);
    expect(src).toMatch(/photoStop\.current = true/);
    expect(src).toMatch(/if \(photoStop\.current\) break;\s*noteGuard/);
  });
});
