/**
 * rt744 — CLOUDFLARE R2, spoken to directly (its S3 interface, signed here; no library).
 *
 * The media used to live on a shared web host with a small disk; on 30/12/2026 it filled and no salon could upload.
 * R2 charges for what it holds and nothing for what is read. Only five things are asked of it: put, delete, list, read one
 * header, and all of them over TLS to one fixed host built from the account id — never to an address a person typed.
 */
import { createHash, createHmac } from 'crypto';
import * as https from 'https';
import type { Readable } from 'stream';

export interface R2Config { account: string; accessKey: string; secret: string; bucket: string }
const ACCOUNT = /^[0-9a-f]{32}(\.(eu|us|fedramp))?$/; const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** The account id, from the id itself or from the endpoint Cloudflare shows ("https://<id>.r2.cloudflarestorage.com/bucket"). Pure. */
export function accountOf(raw: string): string | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.r2\.cloudflarestorage\.com$/, '');
  return ACCOUNT.test(s) ? s : null;
}
export const bucketOk = (b: string): boolean => BUCKET.test(String(b ?? ''));
/** "files.lumiobooking.com", however it was pasted; null for anything that is not a plain host name, and for R2's test address. Pure. */
export function domainOf(raw: string): string | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(s) && !/\.(r2\.dev|r2\.cloudflarestorage\.com)$/.test(s) ? s : null;
}

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg' };
/** What a file is served as, by its name; null for a kind that has no place in a media store. */
export const typeOf = (name: string): string | null => TYPES[String(name).toLowerCase().split('.').pop() ?? ''] ?? null;

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex'); const mac = (k: Buffer | string, s: string) => createHmac('sha256', k).update(s, 'utf8').digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export const EMPTY = sha('');

/** AWS Signature Version 4 for one request. Pure (tested against Amazon's own published examples). */
export function sign(o: { method: string; host: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; payload: string; now: Date; accessKey: string; secret: string; region?: string }): { headers: Record<string, string>; target: string } {
  const at = o.now.toISOString().replace(/[-:]|\.\d{3}/g, ''); const day = at.slice(0, 8); const region = o.region ?? 'auto'; const scope = `${day}/${region}/s3/aws4_request`;
  const headers: Record<string, string> = { ...Object.fromEntries(Object.entries(o.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), host: o.host, 'x-amz-content-sha256': o.payload, 'x-amz-date': at };
  const names = Object.keys(headers).sort(); const path = o.path.split('/').map(enc).join('/');
  const query = Object.entries(o.query ?? {}).map(([k, v]) => [enc(k), enc(v)]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [o.method, path, query, ...names.map((n) => `${n}:${headers[n].trim()}`), '', names.join(';'), o.payload].join('\n');
  const key = mac(mac(mac(mac(`AWS4${o.secret}`, day), region), 's3'), 'aws4_request'); const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', at, scope, sha(canonical)].join('\n')).digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${o.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  return { headers, target: query ? `${path}?${query}` : path };
}

/**
 * rt749: an address that takes ONE file, with these headers and no others, until it expires (AWS "presigned URL"). The secret
 * stays here; what the browser gets is the signature. The length is signed too, so a bigger file is refused by the store. Pure.
 */
export function presign(o: { method: string; host: string; path: string; headers?: Record<string, string>; seconds: number; now: Date; accessKey: string; secret: string; region?: string }): string {
  const at = o.now.toISOString().replace(/[-:]|\.\d{3}/g, ''); const day = at.slice(0, 8); const region = o.region ?? 'auto'; const scope = `${day}/${region}/s3/aws4_request`;
  const headers: Record<string, string> = { ...Object.fromEntries(Object.entries(o.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), host: o.host }; const names = Object.keys(headers).sort(); const path = o.path.split('/').map(enc).join('/');
  const query = Object.entries({ 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${o.accessKey}/${scope}`, 'X-Amz-Date': at, 'X-Amz-Expires': String(o.seconds), 'X-Amz-SignedHeaders': names.join(';') }).map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join('&');
  const canonical = [o.method, path, query, ...names.map((n) => `${n}:${headers[n].trim()}`), '', names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const key = mac(mac(mac(mac(`AWS4${o.secret}`, day), region), 's3'), 'aws4_request');
  return `https://${o.host}${path}?${query}&X-Amz-Signature=${createHmac('sha256', key).update(['AWS4-HMAC-SHA256', at, scope, sha(canonical)].join('\n')).digest('hex')}`;
}

/** R2's refusal in the reply codes the store's one door already reads (store-link): a refused key, a missing bucket, "slow down", a fault of its own. */
export function r2Error(status: number, body: string): Error & { code?: number } {
  const said = body.match(/<Code>([A-Za-z]+)<\/Code>/)?.[1] ?? ''; const code = status === 401 || status === 403 ? 530 : status === 404 ? 550 : status === 429 || said === 'SlowDown' ? 421 : status >= 500 ? 426 : undefined;
  return Object.assign(new Error(`R2 ${status} ${said}`.trim()), code ? { code } : {});
}

type Body = Buffer | { stream: Readable; size: number };
/** One request. The idle limit is on silence, not on the whole: a long clip may take its time as long as it moves. */
function ask(c: R2Config, method: string, key: string, o: { query?: Record<string, string>; headers?: Record<string, string>; body?: Body; idleMs?: number } = {}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const host = `${c.account}.r2.cloudflarestorage.com`; const size = !o.body ? 0 : Buffer.isBuffer(o.body) ? o.body.length : o.body.size;
    const s = sign({ method, host, path: `/${c.bucket}${key ? `/${key}` : ''}`, query: o.query, headers: o.headers, payload: o.body ? 'UNSIGNED-PAYLOAD' : EMPTY, now: new Date(), accessKey: c.accessKey, secret: c.secret });
    const req = https.request({ host, path: s.target, method, headers: { ...s.headers, 'content-length': String(size) } }, (res) => {
      const parts: Buffer[] = []; res.on('data', (d: Buffer) => parts.push(d)); res.on('error', reject);
      res.on('end', () => { const status = res.statusCode ?? 0; const body = Buffer.concat(parts).toString('utf8'); if (status >= 200 && status < 300) resolve({ status, body }); else reject(r2Error(status, body)); });
    });
    req.setTimeout(o.idleMs ?? 60_000, () => req.destroy(new Error('timeout'))); req.on('error', reject);
    if (!o.body) req.end(); else if (Buffer.isBuffer(o.body)) req.end(o.body);
    else { const from = o.body.stream; from.on('error', (e) => req.destroy(e)); req.on('close', () => from.destroy()); from.pipe(req); }
  });
}

/** Names are random ids and a file never changes under its name, so it may be kept by every cache for good. */
const FOREVER = 'public, max-age=31536000, immutable';
export async function r2Put(c: R2Config, key: string, body: Body, type: string, idleMs?: number): Promise<void> { await ask(c, 'PUT', key, { body, idleMs, headers: { 'content-type': type, 'cache-control': FOREVER } }); }
/** Where a browser puts one file of this size and kind itself, and the headers it must send with it. */
export function r2PutUrl(c: R2Config, key: string, type: string, size: number, seconds = 3600, now = new Date()): { url: string; headers: Record<string, string> } {
  const headers = { 'content-type': type, 'cache-control': FOREVER }; return { url: presign({ method: 'PUT', host: `${c.account}.r2.cloudflarestorage.com`, path: `/${c.bucket}/${key}`, headers: { ...headers, 'content-length': String(size) }, seconds, now, accessKey: c.accessKey, secret: c.secret }), headers };
}
/** One file back out, as a stream. */
export function r2Get(c: R2Config, key: string, idleMs = 60_000): Promise<{ size: number; stream: Readable }> {
  return new Promise((resolve, reject) => {
    const host = `${c.account}.r2.cloudflarestorage.com`; const s = sign({ method: 'GET', host, path: `/${c.bucket}/${key}`, payload: EMPTY, now: new Date(), accessKey: c.accessKey, secret: c.secret });
    const req = https.request({ host, path: s.target, method: 'GET', headers: s.headers }, (res) => { const status = res.statusCode ?? 0; if (status === 200) { resolve({ size: Number(res.headers['content-length'] ?? 0), stream: res }); return; } res.resume(); reject(r2Error(status, '')); });
    req.setTimeout(idleMs, () => req.destroy(new Error('timeout'))); req.on('error', reject); req.end();
  });
}
/** Deleting what is not there is not an error (S3 answers 204 either way). */
export async function r2Delete(c: R2Config, key: string): Promise<void> { await ask(c, 'DELETE', key, { idleMs: 30_000 }); }

export interface R2Object { key: string; size: number; at: Date | null }
const plain = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'').replace(/&amp;/g, '&');
/** One page of a listing. Pure. */
export function readList(xml: string): { items: R2Object[]; next: string | null } {
  const items = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, x]) => { const at = new Date(x.match(/<LastModified>([^<]+)</)?.[1] ?? ''); return { key: plain(x.match(/<Key>([^<]*)</)?.[1] ?? ''), size: Number(x.match(/<Size>(\d+)</)?.[1] ?? 0), at: Number.isFinite(at.getTime()) ? at : null }; }).filter((x) => x.key);
  const more = /<IsTruncated>true<\/IsTruncated>/.test(xml); const next = xml.match(/<NextContinuationToken>([^<]+)</)?.[1]; return { items, next: more && next ? plain(next) : null };
}
export async function r2List(c: R2Config, tell?: (n: number) => void): Promise<R2Object[]> {
  const out: R2Object[] = []; let next: string | null = null;
  do { const page: { items: R2Object[]; next: string | null } = readList((await ask(c, 'GET', '', { query: { 'list-type': '2', 'max-keys': '1000', ...(next ? { 'continuation-token': next } : {}) } })).body); out.push(...page.items); next = page.next; tell?.(out.length); } while (next);
  return out;
}

/** What a month of this much costs, in US dollars: the first 10 GB are free, then the published price (30/12/2026). Reads are free of egress; requests stay inside the free tier at this size. Pure. */
export const PRICE_GB = 0.0185; export const FREE_GB = 10;
export const monthlyUsd = (bytes: number): number => Math.round(Math.max(0, bytes / 1e9 - FREE_GB) * PRICE_GB * 100) / 100;
