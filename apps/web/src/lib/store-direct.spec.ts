/** rt749 — straight to the media store, and never worse than the old way. */
import { DIRECT_FROM, directPaused, directable, resetDirect, sendDirect } from './store-direct';

let script: ('ok' | 'drop0' | 'drop5' | 'hold')[] = []; let sent: { url: string; headers: Record<string, string> }[] = [];
class Xhr {
  upload: { onprogress?: (e: unknown) => void } = {}; status = 0; timeout = 0; onload?: () => void; onerror?: () => void; onabort?: () => void; ontimeout?: () => void; private url = ''; private h: Record<string, string> = {};
  open(_m: string, u: string) { this.url = u; } setRequestHeader(k: string, v: string) { this.h[k] = v; } abort() { this.onabort?.(); }
  send() { sent.push({ url: this.url, headers: this.h }); const s = script.shift(); if (s === 'hold') return; setImmediate(() => { if (s !== 'drop0') this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 }); if (s === 'ok') { this.status = 200; this.onload?.(); } else this.onerror?.(); }); }
}
const file = { size: DIRECT_FROM, type: 'video/mp4', name: 'a.mp4' } as never; const calls: string[] = [];
const api = (over: Record<string, () => unknown> = {}) => ({ post: async (p: string) => { calls.push(p); if (over[p]) return over[p]() as never; return (p.endsWith('start') ? { url: 'https://r2/x', headers: { 'content-type': 'video/mp4' }, file: 'x.mp4' } : { url: 'https://files/x.mp4', kind: 'video' }) as never; } });
const fail = (status: number, message = 'no') => () => { throw Object.assign(new Error(message), { status }); };
beforeEach(() => { (globalThis as never as { XMLHttpRequest: unknown }).XMLHttpRequest = Xhr; script = []; sent = []; calls.length = 0; resetDirect(); });

describe('rt749 straight to the store', () => {
  it('only clips, only from the size where it helps', () => { expect(directable('/uploads/post-video', file)).toBe(true); expect(directable('/uploads/post-image', file)).toBe(false); expect(directable('/uploads/post-video', { size: 9 })).toBe(false); expect(directable('/uploads/post-video', {})).toBe(false); });
  it('sent, looked at, its address; progress on the way', async () => { script = ['ok']; const seen: number[] = []; expect(await sendDirect(api(), file, { onProgress: (n) => seen.push(n) })).toMatchObject({ url: 'https://files/x.mp4' }); expect(seen).toEqual([5]); expect(sent[0].headers).toEqual({ 'content-type': 'video/mp4' }); });
  it('the store does not let this site in: the old way, and not asked again for a while', async () => { script = ['drop0']; expect(await sendDirect(api(), file, {})).toBeNull(); expect(sent).toHaveLength(1); expect(directPaused()).toBe(true); expect(directable('/uploads/post-video', file)).toBe(false); });
  it('the line dropped while it was moving: once more', async () => { script = ['drop5', 'ok']; expect(await sendDirect(api(), file, {})).toMatchObject({ kind: 'video' }); expect(sent).toHaveLength(2); });
  it('no direct door at this server or this store: the old way', async () => { expect(await sendDirect(api({ '/uploads/direct/start': fail(404) }), file, {})).toBeNull(); expect(await sendDirect(api({ '/uploads/direct/start': () => ({ url: null }) }), file, {})).toBeNull(); expect(sent).toHaveLength(0); });
  it('a refusal about the file is said, not sent all over again', async () => { script = ['ok']; await expect(sendDirect(api({ '/uploads/direct/done': fail(400, 'File này không phải video.') }), file, {})).rejects.toThrow(/không phải video/); });
  it('"Huỷ" stops it', async () => { script = ['hold']; const c = new AbortController(); const p = sendDirect(api(), file, { signal: c.signal }); await new Promise((r) => setTimeout(r, 5)); c.abort(); expect(await p).toBe('cancelled'); expect(calls).toEqual(['/uploads/direct/start']); expect(directPaused()).toBe(false); });
  it('rt751: the post screen sends people to Google Drive only while the short way is shut', () => { const page = require('fs').readFileSync(require('path').join(__dirname, '../app/salon/content/page.tsx'), 'utf8') as string; expect(page).toMatch(/file\.size > DRIVE_FIRST_BYTES && directPaused\(\)/); });
});
