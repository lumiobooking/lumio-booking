/**
 * rt749 — A CLIP GOES STRAIGHT TO THE MEDIA STORE.
 *
 * Through our server a clip crosses the ocean to Oregon, waits there, then travels on to the store. Measured from the
 * office on 31/12/2026: about 1.4 MB/s to the server, 5.8 MB/s and more to Cloudflare, which has a door in every region.
 * So the browser asks for an address that takes exactly this file, sends it there, and tells the server to look at it.
 *
 * It must never be worse than before: anything that stops the short way (the store not letting this site in, a filter on
 * the network, an old server) falls back to the old way, and is not tried again for a while.
 */
export interface DirectApi { post: <T>(path: string, body: unknown) => Promise<T> }
export interface DirectOut { url: string; kind: 'image' | 'video'; guard?: unknown }
export interface DirectOpts { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal; phash?: string | null; timeoutMs?: number }
/** Small clips gain nothing from two more questions to the server. */
export const DIRECT_FROM = 1_500_000;
const PAUSE_MS = 20 * 60_000; let pausedUntil = 0;
export const directPaused = (now = Date.now()): boolean => now < pausedUntil;
/** For tests. */
export const resetDirect = (): void => { pausedUntil = 0; };

export function directable(path: string, file: unknown): file is Blob & { name?: string } {
  const f = file as { size?: unknown; type?: unknown; name?: unknown } | null;
  return path === '/uploads/post-video' && !!f && typeof f.size === 'number' && f.size >= DIRECT_FROM && f.size <= 120_000_000 && !directPaused();
}

class Cancelled extends Error {}
/** 'ok', or how far it got before it failed. */
function put(url: string, headers: Record<string, string>, file: Blob, o: DirectOpts): Promise<'ok' | number> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) { reject(new Cancelled()); return; }
    const x = new XMLHttpRequest(); let sent = 0; const stop = () => x.abort();
    x.open('PUT', url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable) { sent = e.loaded; o.onProgress?.(e.loaded, e.total); } };
    const end = (r: 'ok' | number) => { o.signal?.removeEventListener('abort', stop); resolve(r); };
    x.onload = () => end(x.status >= 200 && x.status < 300 ? 'ok' : 0); x.onerror = () => end(sent); x.ontimeout = () => end(sent);
    x.onabort = () => { o.signal?.removeEventListener('abort', stop); reject(new Cancelled()); };
    o.signal?.addEventListener('abort', stop, { once: true }); x.timeout = o.timeoutMs ?? 20 * 60_000; x.send(file);
  });
}

/**
 * The clip's address; null = send it the old way; 'cancelled' = the person stopped it. A refusal about the file itself
 * ("not a clip", "too big") is thrown on, because the old way would say the same after another full upload.
 */
export async function sendDirect(api: DirectApi, file: Blob & { name?: string }, o: DirectOpts): Promise<DirectOut | null | 'cancelled'> {
  const old = (): null => { pausedUntil = Date.now() + PAUSE_MS; return null; }; const refused = (e: unknown) => (e as { status?: number })?.status === 400;
  try {
    let start: { url: string | null; headers?: Record<string, string>; file?: string };
    try { start = await api.post('/uploads/direct/start', { name: file.name ?? 'clip.mp4', type: file.type, size: file.size }); } catch (e) { if (refused(e)) throw e; return old(); }
    if (!start?.url || !start.file) return old();
    let r = await put(start.url, start.headers ?? {}, file, o);
    if (typeof r === 'number' && r > 0) r = await put(start.url, start.headers ?? {}, file, o); // it was moving and the line dropped: once more
    if (r !== 'ok') return old();
    if (o.signal?.aborted) return 'cancelled';
    try { return await api.post<DirectOut>('/uploads/direct/done', { file: start.file, ...(o.phash ? { phash: o.phash } : {}) }); } catch (e) { if (refused(e)) throw e; return old(); }
  } catch (e) { if (e instanceof Cancelled) return 'cancelled'; throw e; }
}
