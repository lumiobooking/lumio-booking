import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Client as FtpClient } from 'basic-ftp';
import { Readable } from 'stream';
import { PlatformConfigService } from '../billing/platform-config.service';
import { assemble, dropChunks, dropPieces, getResult, haveChunks, putChunk, putResult, CHUNK_MAX, PIECES_MAX, type FinishResult } from './chunk-store';
import { GoogleDriveService } from './google-drive.service';
import { EXT_BY_MIME, resolveMime } from './media-mime';
import { driveFileIdFrom, drivePublicDownloadUrl, importCheck, jobView, type ImportJob } from './drive-import';
import { PROBE_PNG, probeName } from './storage-probe';
import { Transform } from 'stream';
import { StoreError, onStore, storeReport } from './store-link';
import { accountOf, bucketOk, domainOf, r2Delete, r2Get, r2List, r2Put, r2PutUrl, typeOf, type R2Config } from './r2';
import { sha256File, sizeOf, type InFile } from './upload-spool';
import { clipHead } from './clip-head';
import { createReadStream, createWriteStream } from 'fs';
import { readFile, stat, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import { hostDate, isLumioName, type HostFile } from './store-sweep';
import { createHash } from 'crypto';
import { MediaGuardService, type GuardCtx } from './media-guard.service';
import type { MediaGuard } from './media-guard';

interface FtpConfig {
  host: string; port: number; user: string; password: string; secure: boolean;
  basePath: string; publicBase: string;
}

/**
 * Optional image storage over FTP/FTPS (Hostinger public_html, or any host that
 * serves a folder). When configured, uploaded photos are pushed to the salon's own
 * hosting and served from their domain — so the database never carries image bytes.
 * When NOT configured, callers keep the small inline (data URL) fallback.
 */
/**
 * Connection options, with one deliberate loosening.
 *
 * Shared hosts are usually reached by IP or by a generic server name, and their
 * FTPS certificate is issued for neither — so strict verification rejects a
 * connection that is otherwise perfectly good. The practical consequence of
 * leaving it strict is not "people fix their certificates": it is that they
 * untick FTPS and send the password in clear text.
 *
 * So the certificate is not verified, and the connection is still encrypted.
 * That trades away proof of WHO the server is, and keeps the password off the
 * wire. For uploading a salon's own marketing photos to a host whose IP the
 * operator typed in themselves, that is the right way round — and it is
 * strictly better than the plaintext alternative it replaces.
 */
function accessOpts(c: FtpConfig) {
  return {
    host: c.host, port: c.port, user: c.user, password: c.password, secure: c.secure,
    ...(c.secure ? { secureOptions: { rejectUnauthorized: false } } : {}),
  };
}


@Injectable()
export class UploadsService {
  private readonly log = new Logger(UploadsService.name);
  constructor(
    private readonly platform: PlatformConfigService,
    private readonly drive: GoogleDriveService,
    @Optional() private readonly guard?: MediaGuardService,
  ) {}

  /**
   * The wrong-salon check (./media-guard) on a file just stored. Only when the
   * caller asked (ctx given) — logos and service photos are not checked.
   * Never throws: a failed check is a missing warning, not a failed upload.
   */
  private async check(tenantId: string, ctx: GuardCtx | undefined, f: { sha256?: string; buf?: Buffer; kind: 'image' | 'video'; mime: string; url: string }): Promise<MediaGuard | undefined> {
    if (!ctx || !this.guard) return undefined;
    try {
      const sha256 = f.sha256 || (f.buf ? MediaGuardService.sha256(f.buf) : '');
      if (!sha256) return undefined;
      return await this.guard.inspect(tenantId, { sha256, kind: f.kind, mime: f.mime, url: f.url, buf: f.buf ?? null }, ctx);
    } catch (e) {
      this.log.warn(`media guard failed: ${e instanceof Error ? e.message : e}`);
      return undefined;
    }
  }

  /** rt742: one file into one salon's folder — in turn with the others, tried again when the link drops, refused in plain words. */
  private async put(c: FtpConfig, idleMs: number, dir: string, body: () => Readable, name: string, again?: () => boolean): Promise<void> {
    try {
      await onStore(() => new FtpClient(idleMs), (client) => client.access(accessOpts(c)), async (client) => {
        await client.ensureDir(dir); // creates the folder if missing, and stands in it
        await client.uploadFrom(body(), name);
      }, { again, log: (m) => this.log.warn(m) });
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
      this.log.error(`FTP upload failed after ${e.tries}: ${e.raw}`);
      throw new BadRequestException(e.message);
    }
  }

  // ------------------------------------------------------------------ rt744: Cloudflare R2

  /** R2 as set up in Super Admin (on or not yet), and where its files are read. The folder path is the old host's, so a file has one path in both. */
  async r2Setup(): Promise<{ r2: R2Config; prefix: string; publicBase: string } | null> {
    const [acc, accessKey, secret, bucket, dom, old] = await Promise.all(['storage_r2_account', 'storage_r2_key', 'storage_r2_secret', 'storage_r2_bucket', 'storage_r2_domain', 'storage_public_base'].map((k) => this.platform.get(k)));
    const account = accountOf(acc ?? ''); const domain = domainOf(dom ?? ''); if (!account || !accessKey || !secret || !bucketOk(bucket ?? '') || !domain) return null;
    let prefix = ''; try { prefix = old ? new URL(old).pathname.replace(/^\/+|\/+$/g, '') : ''; } catch { prefix = ''; }
    prefix = prefix ? `${prefix}/` : ''; return { r2: { account, accessKey, secret, bucket: bucket! }, prefix, publicBase: `https://${domain}${prefix ? `/${prefix.slice(0, -1)}` : ''}` };
  }
  /** The setup, once a Super Admin has switched to it. */
  private async r2(): Promise<{ r2: R2Config; prefix: string; publicBase: string } | null> { return (await this.platform.get('storage_r2_on')) === 'on' ? this.r2Setup() : null; }

  /**
   * One file into the store in use, and its public address. `src` is asked for afresh on every try, so a dropped
   * connection costs a second and not the salon's file.
   */
  private async save(tenantId: string, name: string, src: { buf: Buffer } | { stream: () => Readable } | { path: string }, idleMs: number, again?: () => boolean): Promise<string> {
    const safe = tenantId.replace(/[^a-zA-Z0-9_-]/g, ''); const r = await this.r2();
    if (!r) {
      const c = await this.config(); if (!c) throw new BadRequestException('STORAGE_NOT_CONFIGURED');
      await this.put(c, idleMs, `${c.basePath}/${safe}`, () => ('buf' in src ? Readable.from(src.buf) : 'path' in src ? createReadStream(src.path) : src.stream()), name, again); return `${c.publicBase}/${safe}/${name}`;
    }
    const type = typeOf(name) ?? 'application/octet-stream'; const key = `${r.prefix}${safe}/${name}`; let spool: string | null = null;
    try {
      // R2 wants the length before the first byte: a stream is set down on this machine's disk first, never held in memory
      if ('stream' in src) { spool = join(tmpdir(), `lumio-${randomUUID()}`); await pipeline(src.stream(), createWriteStream(spool)); }
      const from = spool ?? ('path' in src ? src.path : null); const size = from ? (await stat(from)).size : 0;
      await onStore(() => ({ close() { /* each request is its own */ } }) as never, async () => undefined, async () => r2Put(r.r2, key, 'buf' in src ? src.buf : { stream: createReadStream(from!), size }, type, idleMs), { log: (m) => this.log.warn(m) });
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
      this.log.error(`R2 upload failed after ${e.tries}: ${e.raw}`); throw new BadRequestException(e.message);
    } finally { if (spool) await unlink(spool).catch(() => undefined); }
    return `${r.publicBase}/${safe}/${name}`;
  }

  /** The whole way round on R2: write, read back at the public address, delete. `cors`: may a page of ours draw with these files (video editor)? */
  async r2Test(): Promise<{ ok: boolean; cors: boolean; message: string }> {
    const s = await this.r2Setup(); if (!s) return { ok: false, cors: false, message: 'Còn thiếu ô chưa điền. Cần đủ Account ID, hai khoá, tên kho và tên miền.' };
    const name = `lumio-probe-${randomUUID()}.png`; const url = `${s.publicBase}/${name}`;
    try { await onStore(() => ({ close() { /* none */ } }) as never, async () => undefined, () => r2Put(s.r2, `${s.prefix}${name}`, PROBE_PNG, 'image/png', 20_000)); }
    catch (e) {
      const f = e instanceof StoreError ? e.fault : 'OTHER'; this.log.warn(`R2 test: ${e instanceof StoreError ? e.raw : e}`);
      return { ok: false, cors: false, message: f === 'LOGIN' ? 'Cloudflare từ chối khoá. Kiểm tra hai khoá, và quyền của khoá phải là Object Read & Write cho đúng kho này.' : f === 'DENIED' ? 'Không tìm thấy kho có tên này. Kiểm tra tên kho và Account ID.' : 'Chưa kết nối được Cloudflare R2. Thử lại sau vài phút.' };
    }
    let problem: string | null = null; let cors = false;
    try { const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { origin: 'https://lumiobooking.com' } }); void res.body?.cancel().catch(() => undefined); cors = ['*', 'https://lumiobooking.com'].includes(res.headers.get('access-control-allow-origin') ?? ''); if (!res.ok || !/^image\/png/i.test(res.headers.get('content-type') ?? '')) problem = `HTTP ${res.status}`; }
    catch { problem = 'không mở được'; }
    await r2Delete(s.r2, `${s.prefix}${name}`).catch(() => undefined);
    if (problem) return { ok: false, cors, message: `Ghi file vào kho được, nhưng tên miền ${new URL(url).host} chưa đọc được file (${problem}). Gắn tên miền cho kho ở mục Custom Domains, đợi trạng thái Active rồi thử lại.` };
    return { ok: true, cors, message: cors ? 'Kho mới chạy tốt.' : 'Kho mới chạy tốt. Còn thiếu quy tắc cho phép trang dựng video đọc file (bước 5).' };
  }

  /** The old host's settings, for the move (store-move.service). */
  async oldHost(): Promise<{ publicBase: string } | null> { const c = await this.config(); return c ? { publicBase: c.publicBase } : null; }

  private async config(): Promise<FtpConfig | null> {
    const [host, port, user, password, secure, basePath, publicBase] = await Promise.all([
      this.platform.get('storage_ftp_host'),
      this.platform.get('storage_ftp_port'),
      this.platform.get('storage_ftp_user'),
      this.platform.get('storage_ftp_pass'),
      this.platform.get('storage_ftp_secure'),
      this.platform.get('storage_ftp_base_path'),
      this.platform.get('storage_public_base'),
    ]);
    if (!host || !user || !password || !publicBase) return null;
    return {
      // Hostinger's panel shows the server as "ftp://46.202.196.218", so that is
      // what gets pasted in. basic-ftp wants a bare hostname and fails DNS on
      // anything else, with an error that looks like the server is unreachable.
      // Accepting what the panel displays is cheaper than explaining the
      // difference to every person who sets this up.
      host: host.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, ''),
      port: parseInt(port || '21', 10) || 21,
      user,
      password,
      secure: String(secure) === 'true',
      basePath: (basePath || '').replace(/\/+$/, ''),
      publicBase: publicBase.replace(/\/+$/, ''),
    };
  }

  /** Is FTP storage set up? Used by the UI so it knows whether to upload or inline. */
  async status(): Promise<{ configured: boolean; publicBase: string; host: string; secure: boolean; basePath: string }> {
    const r = await this.r2(); if (r) return { configured: true, publicBase: r.publicBase, host: 'Cloudflare R2', secure: true, basePath: r.prefix };
    const c = await this.config();
    return c
      ? { configured: true, publicBase: c.publicBase, host: c.host, secure: c.secure, basePath: c.basePath }
      : { configured: false, publicBase: '', host: '', secure: false, basePath: '' };
  }

  /**
   * A real file from a phone — a photo or a clip — straight to the same store.
   *
   * WHY THIS EXISTS ALONGSIDE `uploadDataUrl`
   *
   * That one takes a base64 data URL, capped at 3MB, because it was written for
   * a compressed service photo. A thirty-second clip off a phone is thirty to
   * eighty megabytes; base64 makes it a third bigger again and it never
   * arrives. So the salon that has just filmed the thing the team asked for
   * either pastes a URL from somewhere else — which it does not have — or sends
   * the file in a group chat at eleven at night, unlabelled, which is the exact
   * step this whole feature exists to remove.
   *
   * The bytes take the same road as everything else: same FTP config, same
   * per-tenant folder, and the same check that the public URL actually serves
   * the file back. That check is not ceremony. An upload succeeding says the
   * bytes reached the server and nothing about whether the address serves them,
   * and the difference surfaces hours later as a Meta error nobody can act on.
   */
  async uploadFile(
    tenantId: string,
    file: InFile,
    ctx?: GuardCtx,
  ): Promise<{ url: string; kind: 'image' | 'video'; guard?: MediaGuard }> {
    if (!(await this.ready())) throw new BadRequestException('STORAGE_NOT_CONFIGURED');

    const bytes = sizeOf(file);
    if (!bytes) throw new BadRequestException('Chưa chọn được file.');

    // A phone can hand over a clip with an empty type; the filename still says .mov.
    const mime = resolveMime({ declared: file.mimetype, name: file.originalname });
    const isVideo = mime.startsWith('video/');
    const isImage = mime.startsWith('image/');
    if (!isVideo && !isImage) {
      throw new BadRequestException('Chỉ nhận ảnh hoặc video.');
    }
    // Generous for a clip, and still a bound. A phone that produces something
    // bigger than this produced a file nobody is going to post anyway.
    const cap = isVideo ? 120_000_000 : 12_000_000;
    if (bytes > cap) {
      throw new BadRequestException(
        isVideo ? 'Clip nặng quá (tối đa 120MB). Quay ngắn lại hoặc gửi bản nén.'
          : 'Ảnh nặng quá (tối đa 12MB).');
    }

    // rt749: a clip that lies on disk is streamed from there; a photo is small, and the wrong-salon check reads it
    const buf = file.buffer ?? (isImage ? await readFile(file.path!) : undefined);
    // The extension comes from the MIME type, never from the uploaded name: a
    // filename is attacker-controlled and ends up inside a public URL.
    const ext = EXT_BY_MIME[mime] ?? (isVideo ? 'mp4' : 'jpg');
    const url = await this.save(tenantId, `${randomUUID()}.${ext}`, buf ? { buf } : { path: file.path! }, 60_000);
    // A shared host can take a breath between the FTP write landing and the
    // web server serving it — a cache, a sync between two disks. Asking once,
    // the instant after the write, called a working upload broken and made
    // the shop send the whole clip again. Ask three times over a few seconds
    // before believing the address is really dead.
    let reachable: string | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, 2500 * attempt));
      reachable = await this.verifyPublic(url, isVideo ? 'video' : 'image');
      if (!reachable) break;
    }
    if (reachable) throw new BadRequestException(reachable);
    const kind = isVideo ? 'video' as const : 'image' as const;
    const guard = await this.check(tenantId, ctx, { buf, ...(buf ? {} : { sha256: await sha256File(file.path!).catch(() => '') }), kind, mime, url });
    return { url, kind, ...(guard ? { guard } : {}) };
  }

  /** rt749: a clip the browser sends to the media store itself. { url: null } = this store cannot (the old host), send it the old way. */
  async directStart(tenantId: string, body: { name?: unknown; type?: unknown; size?: unknown }): Promise<{ url: string | null; headers?: Record<string, string>; file?: string }> {
    const mime = resolveMime({ declared: String(body.type ?? ''), name: String(body.name ?? '') }); const size = Number(body.size);
    if (!mime.startsWith('video/')) throw new BadRequestException('Chỉ nhận video (MP4/MOV/WebM).');
    if (!Number.isInteger(size) || size < 1) throw new BadRequestException('Chưa chọn được file.');
    if (size > 120_000_000) throw new BadRequestException('Clip nặng quá (tối đa 120MB). Quay ngắn lại hoặc gửi bản nén.');
    const r = await this.r2(); const safe = tenantId.replace(/[^a-zA-Z0-9_-]/g, ''); if (!r || !safe) return { url: null };
    const file = `${randomUUID()}.${EXT_BY_MIME[mime] ?? 'mp4'}`;
    return { ...r2PutUrl(r.r2, `${r.prefix}${safe}/${file}`, typeOf(file) ?? 'video/mp4', size), file };
  }

  /** What arrived: in this shop's own folder, under a name of ours, really a clip. Read as a stream, never held whole. */
  async directDone(tenantId: string, file: string, ctx?: GuardCtx): Promise<{ url: string; kind: 'video'; guard?: MediaGuard }> {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|mov|webm|m4v|3gp)$/.test(file)) throw new BadRequestException('Tên file không hợp lệ.');
    const r = await this.r2(); const safe = tenantId.replace(/[^a-zA-Z0-9_-]/g, ''); if (!r || !safe) throw new BadRequestException('STORAGE_NOT_CONFIGURED');
    const key = `${r.prefix}${safe}/${file}`; const h = createHash('sha256'); let head = Buffer.alloc(0); let bytes = 0;
    try {
      const got = await r2Get(r.r2, key);
      for await (const c of got.stream) { const b = c as Buffer; if (head.length < 16) head = Buffer.concat([head, b.subarray(0, 16)]); h.update(b); bytes += b.length; }
    } catch (e) { this.log.warn(`direct upload ${safe}/${file}: ${(e as Error).message}`); throw new BadRequestException('Chưa nhận được video. Thử lại giúp em.'); }
    if (!bytes || !clipHead(head)) { await r2Delete(r.r2, key).catch(() => undefined); throw new BadRequestException('File này không phải video. Chỉ nhận MP4, MOV hoặc WebM.'); }
    const url = `${r.publicBase}/${safe}/${file}`; const bad = await this.verifyPublic(url, 'video'); if (bad) throw new BadRequestException(bad);
    const guard = await this.check(tenantId, ctx, { sha256: h.digest('hex'), kind: 'video', mime: typeOf(file) ?? 'video/mp4', url });
    return { url, kind: 'video', ...(guard ? { guard } : {}) };
  }

  /**
   * rt339: a music track for AI Video (MP3 / M4A / AAC / WAV / OGG, ≤ 25 MB).
   * Same host, same per-tenant folder and the same name rule as uploadFile —
   * the extension comes from the checked type, never from the uploaded name.
   * Not read back through the image/video check (that one looks for a picture
   * or a clip); the player loads it, and says so if it cannot.
   */
  async uploadAudio(tenantId: string, file: { buffer: Buffer; mimetype?: string; originalname?: string }): Promise<{ url: string }> {
    if (!(await this.ready())) throw new BadRequestException('STORAGE_NOT_CONFIGURED');
    const buf = file?.buffer;
    if (!buf?.length) throw new BadRequestException('Chưa chọn được file.');
    if (buf.length > 25_000_000) throw new BadRequestException('File nhạc nặng quá (tối đa 25 MB).');
    const AUDIO: Record<string, string> = { mp3: 'mp3', mpeg: 'mp3', m4a: 'm4a', mp4: 'm4a', aac: 'aac', wav: 'wav', 'x-wav': 'wav', ogg: 'ogg' };
    const byType = String(file.mimetype ?? '').toLowerCase().match(/^audio\/([a-z0-9-]+)/)?.[1];
    const byName = String(file.originalname ?? '').toLowerCase().match(/\.(mp3|m4a|aac|wav|ogg)$/)?.[1];
    const ext = (byType && AUDIO[byType]) || (byName && AUDIO[byName]);
    if (!ext) throw new BadRequestException('Chỉ nhận nhạc MP3, M4A, AAC, WAV hoặc OGG.');
    return { url: await this.save(tenantId, `${randomUUID()}.${ext}`, { buf }, 60_000) };
  }

  /**
   * A file straight from a stream to the public host — the road for anything
   * too big to hold. Same folder, same name rule, same public-address check
   * as uploadFile; only the bytes never sit in memory together.
   */
  async uploadStream(
    tenantId: string,
    src: { stream: NodeJS.ReadableStream; mime: string; onProgress?: (loaded: number) => void },
  ): Promise<{ url: string; kind: 'image' | 'video'; sha256: string }> {
    if (!(await this.ready())) throw new BadRequestException('STORAGE_NOT_CONFIGURED');
    const mime = resolveMime({ declared: src.mime });
    const isVideo = mime.startsWith('video/');
    if (!isVideo && !mime.startsWith('image/')) throw new BadRequestException('Chỉ nhận ảnh hoặc video.');
    const ext = EXT_BY_MIME[mime] ?? (isVideo ? 'mp4' : 'jpg');
    let loaded = 0;
    const hash = createHash('sha256');
    const counter = new Transform({
      transform(chunk, _enc, cb) { loaded += chunk.length; hash.update(chunk); src.onProgress?.(loaded); cb(null, chunk); },
    });
    // a stream can be read once: a refused login is tried again, a file that has begun to go is not
    let begun = false;
    // (pipe does not hand on a failure of its source: a Drive download that breaks must end the write, not hang it)
    src.stream.on('error', (e: Error) => counter.destroy(e));
    const url = await this.save(tenantId, `${randomUUID()}.${ext}`, { stream: () => { begun = true; return src.stream.pipe(counter); } }, 10 * 60_000, () => !begun);
    let reachable: string | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, 2500 * attempt));
      reachable = await this.verifyPublic(url, isVideo ? 'video' : 'image');
      if (!reachable) break;
    }
    if (reachable) throw new BadRequestException(reachable);
    return { url, kind: isVideo ? 'video' : 'image', sha256: hash.digest('hex') };
  }

  // ---- from Google Drive ------------------------------------------------------------

  /**
   * Import jobs, in memory. One API instance, minutes-long jobs, a screen
   * that polls: a map is the right size. Finished jobs are dropped after an
   * hour; a job belongs to the tenant that started it and nobody else reads it.
   */
  private readonly imports = new Map<string, ImportJob>();

  /**
   * Pull a Drive file onto the public host, in the background.
   *
   * Returns at once with the job id; the screen polls importStatus. The
   * agency's Drive is tried first (anything shared with it), then the public
   * link. Size and type are checked before a byte moves, so a 3 GB export
   * is refused in a second, not after ten minutes.
   */
  async importFromDrive(tenantId: string, url: string, ctx?: GuardCtx): Promise<{ jobId: string }> {
    const id = driveFileIdFrom(url);
    if (!id) throw new BadRequestException('Không nhận ra link Google Drive. Dùng link dạng drive.google.com/file/d/…/view.');
    if (!(await this.ready())) throw new BadRequestException('STORAGE_NOT_CONFIGURED');
    // Sweep old jobs so the map stays small.
    for (const [k, j] of this.imports) if (j.state !== 'running' && Date.now() - j.startedAt > 60 * 60 * 1000) this.imports.delete(k);

    const job: ImportJob = { id: randomUUID(), tenantId, state: 'running', loaded: 0, size: null, url: null, kind: null, error: null, startedAt: Date.now() };
    this.imports.set(job.id, job);
    void this.runImport(job, id, ctx).catch((e) => {
      job.state = 'error';
      job.error = e instanceof Error ? e.message.replace(/^Bad Request Exception:?\s*/i, '') : 'lỗi không xác định';
      this.log.warn(`drive import ${job.id} failed: ${job.error}`);
    });
    return { jobId: job.id };
  }

  importStatus(tenantId: string, jobId: string) {
    const j = this.imports.get(jobId);
    if (!j || j.tenantId !== tenantId) throw new BadRequestException('Không tìm thấy tiến trình này.');
    return jobView(j);
  }

  private async runImport(job: ImportJob, fileId: string, ctx?: GuardCtx): Promise<void> {
    // Door 1: the agency's Drive account.
    let source: { stream: NodeJS.ReadableStream; mime: string; size: number | null; name: string } | null = null;
    const meta = await this.drive.fileMeta(fileId);
    if (meta) {
      const check = importCheck({ mime: meta.mime, size: meta.size, name: meta.name });
      if (check.problem) throw new BadRequestException(check.problem);
      const s = await this.drive.openStream(fileId);
      source = { stream: s.stream, mime: meta.mime || s.mime, size: meta.size ?? s.size, name: meta.name };
    } else {
      // Door 2: "anyone with the link".
      const res = await fetch(drivePublicDownloadUrl(fileId), { redirect: 'follow', signal: AbortSignal.timeout(60_000) });
      const type = res.headers.get('content-type') || '';
      const disp = res.headers.get('content-disposition') || '';
      const name = decodeURIComponent((disp.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || disp.match(/filename="?([^";]+)"?/i)?.[1] || '').trim());
      const size = Number(res.headers.get('content-length') || 0) || null;
      const check = importCheck({ mime: res.ok ? type : 'text/html', size, name });
      if (check.problem) { try { await res.body?.cancel(); } catch { /* already closed */ } throw new BadRequestException(check.problem); }
      if (!res.body) throw new BadRequestException('Google không trả về nội dung file.');
      const { Readable } = await import('stream');
      const mime = type.startsWith('video/') || type.startsWith('image/') ? type.split(';')[0] : (check.kind === 'video' ? 'video/mp4' : 'image/jpeg');
      source = { stream: Readable.fromWeb(res.body as never), mime, size, name };
    }
    job.size = source.size;
    job.kind = source.mime.startsWith('video/') ? 'video' : 'image';
    const out = await this.uploadStream(job.tenantId, { stream: source.stream, mime: source.mime, onProgress: (n) => { job.loaded = n; } });
    job.url = out.url;
    job.kind = out.kind;
    job.guard = await this.check(job.tenantId, ctx, { sha256: out.sha256, kind: out.kind, mime: source.mime, url: out.url });
    job.state = 'done';
  }

  // ---- in pieces ------------------------------------------------------------------

  /** One piece of a file. Idempotent: the same piece twice is the same piece. */
  async receiveChunk(tenantId: string, dto: { uploadId: string; index: number; buf: Buffer }): Promise<{ have: number[] }> {
    const index = Math.round(Number(dto.index));
    if (!Number.isInteger(index) || index < 0 || index >= PIECES_MAX) throw new BadRequestException('Mảnh không hợp lệ.');
    if (!dto.buf?.length || dto.buf.length > CHUNK_MAX) throw new BadRequestException('Mảnh rỗng hoặc quá lớn.');
    try {
      await putChunk(tenantId, dto.uploadId, index, dto.buf);
    } catch (e) {
      this.log.error(`chunk write failed: ${e instanceof Error ? e.message : e}`);
      throw new BadRequestException('Không nhận được mảnh này. Thử lại giúp em.');
    }
    return { have: await haveChunks(tenantId, dto.uploadId) };
  }

  /** Which pieces are already here, and the answer if `finish` has already run. */
  async chunkStatus(tenantId: string, uploadId: string): Promise<{ have: number[]; result: FinishResult | null }> {
    return { have: await haveChunks(tenantId, uploadId), result: await getResult(tenantId, uploadId) };
  }

  /**
   * The shop took an upload back (wrong clip). Pieces go now rather than at
   * the day's sweep; a finish already running is left to complete and its
   * result is simply never delivered.
   */
  async dropChunks(tenantId: string, uploadId: string): Promise<{ ok: true }> {
    if (!this.finishing.has(`${tenantId}/${uploadId}`)) await dropChunks(tenantId, uploadId).catch(() => undefined);
    return { ok: true };
  }

  /** Finishes in flight, so two "finish" calls for one upload do one job. */
  private finishing = new Map<string, Promise<FinishResult>>();
  /**
   * Finishes run ONE AT A TIME: each joins a whole clip on disk (rt749: no
   * longer in memory) and sends it on, and the instance has little of either.
   */
  private finishChain: Promise<unknown> = Promise.resolve();

  /**
   * Every piece is in: make the file and push it to storage — IN THE
   * BACKGROUND. The request answers at once with "working on it", and the
   * phone asks `chunkStatus` until the answer is there.
   *
   * Why not just do it inline: a 60MB clip takes a while to reach Hostinger,
   * and the proxy in front of the API drops any request that waits too long
   * for its response. That is exactly how the single-request upload died —
   * the bytes had arrived, and the phone was told "lost connection". The
   * answer is written next to the pieces, so even a phone whose own request
   * timed out gets it on the next ask.
   */
  async finishChunks(tenantId: string, dto: { uploadId: string; total: number; mime: string; name?: string }, ctx?: GuardCtx): Promise<{ pending: true } | FinishResult> {
    const total = Math.round(Number(dto.total));
    if (!Number.isInteger(total) || total < 1 || total > PIECES_MAX) throw new BadRequestException('Số mảnh không hợp lệ.');
    // A stored SUCCESS is the answer for good. A stored failure is not: the
    // phone re-sends the pieces and asks again, and must get a fresh attempt,
    // not yesterday's error handed back before anything was tried.
    const done = await getResult(tenantId, dto.uploadId);
    if (done?.url) return done;
    const key = `${tenantId}/${dto.uploadId}`;
    if (!this.finishing.has(key)) {
      const have = await haveChunks(tenantId, dto.uploadId);
      if (have.length < total || have.some((i, k) => i !== k)) {
        throw new BadRequestException(`MISSING_CHUNKS:${have.join(',')}`);
      }
      const turn = this.finishChain;
      const job = (async (): Promise<FinishResult> => {
        await turn.catch(() => undefined);
        let r: FinishResult;
        try {
          const whole = await assemble(tenantId, dto.uploadId, total);
          if (!whole) throw new Error('MISSING_CHUNKS:');
          const out = await this.storeMedia(tenantId, { ...whole, mimetype: dto.mime, originalname: dto.name }, ctx);
          r = { ...out, at: Date.now() };
        } catch (e) {
          r = { error: e instanceof Error ? e.message : 'failed', at: Date.now() };
        }
        await putResult(tenantId, dto.uploadId, r).catch(() => undefined);
        await dropPieces(tenantId, dto.uploadId).catch(() => undefined);
        this.finishing.delete(key);
        return r;
      })();
      this.finishing.set(key, job);
      this.finishChain = job;
    }
    // Give a fast finish (a photo) its answer in this same request; a slow
    // one (a clip) gets "pending" and the phone polls.
    const r = await Promise.race<FinishResult | null>([
      this.finishing.get(key)!,
      new Promise<null>((res) => setTimeout(() => res(null), 8_000)),
    ]);
    return r ?? { pending: true };
  }

  /**
   * Where a shop's photo or clip LIVES.
   *
   * Drive, when it is connected. The hosting was the wrong place for the
   * archive: a hundred salons sending originals fills a shared host in a
   * season and slows every booking page on it, while the Drive account was
   * bought for exactly this. So the file of record goes to the salon's
   * Drive folder; the hosting gets a copy only when a post needs a public
   * address to fetch from (see SuggestionsService.stage), and that copy is
   * swept once the post has gone out. No Drive: the old FTP path, unchanged.
   */
  async storeMedia(
    tenantId: string,
    file: InFile,
    ctx?: GuardCtx,
  ): Promise<{ url: string; kind: 'image' | 'video'; driveFileId?: string; driveUrl?: string; thumbUrl?: string; guard?: MediaGuard }> {
    const mime = resolveMime({ declared: file.mimetype, name: file.originalname });
    const isVideo = mime.startsWith('video/');
    const isImage = mime.startsWith('image/');
    if (!isVideo && !isImage) throw new BadRequestException('Chỉ nhận ảnh hoặc video.');
    if (!(await this.drive.configured())) return this.uploadFile(tenantId, file, ctx);

    const cap = isVideo ? 120_000_000 : 12_000_000;
    if (sizeOf(file) > cap) {
      throw new BadRequestException(isVideo ? 'Clip nặng quá (tối đa 120MB). Quay ngắn lại hoặc gửi bản nén.' : 'Ảnh nặng quá (tối đa 12MB).');
    }
    const ext = EXT_BY_MIME[mime] ?? (isVideo ? 'mp4' : 'jpg');
    const day = new Date().toISOString().slice(0, 10);
    const base = String(file.originalname ?? '').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || (isVideo ? 'clip' : 'photo');
    const name = `${day}_${base}_${randomUUID().slice(0, 6)}.${ext}`;
    try {
      const f = await this.drive.store(tenantId, name, mime, file.buffer ?? { path: file.path!, size: sizeOf(file) });
      const kind = isVideo ? 'video' as const : 'image' as const;
      const guard = await this.check(tenantId, ctx, { buf: file.buffer, ...(file.buffer ? {} : { sha256: await sha256File(file.path!).catch(() => '') }), kind, mime, url: f.url });
      return { url: f.url, kind, driveFileId: f.id, driveUrl: f.url, thumbUrl: f.thumbUrl, ...(guard ? { guard } : {}) };
    } catch (e) {
      this.log.error(`Drive store failed: ${e instanceof Error ? e.message : e}`);
      throw new BadRequestException('Không lưu được vào Google Drive. Thử lại giúp em.');
    }
  }

  /** uploadDataUrl, then the wrong-salon check on the same bytes (post photos). */
  async uploadDataUrlChecked(tenantId: string, dataUrl: string, ctx: GuardCtx): Promise<{ url: string; guard?: MediaGuard }> {
    const url = await this.uploadDataUrl(tenantId, dataUrl);
    const m = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec((dataUrl || '').trim());
    if (!m) return { url };
    const guard = await this.check(tenantId, ctx, { buf: Buffer.from(m[2], 'base64'), kind: 'image', mime: m[1].replace('jpg', 'jpeg'), url });
    return { url, ...(guard ? { guard } : {}) };
  }

  /** Decode a small data: image URL and push it to FTP, return its public https URL. */
  async uploadDataUrl(tenantId: string, dataUrl: string): Promise<string> {
    if (!(await this.ready())) throw new BadRequestException('STORAGE_NOT_CONFIGURED');

    const m = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec((dataUrl || '').trim());
    if (!m) throw new BadRequestException('Not a valid inline image.');
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3_000_000) throw new BadRequestException('Image is too large (max 3MB).');

    // Group by tenant so one salon's uploads never collide with another's.
    const url = await this.save(tenantId, `${randomUUID()}.${ext}`, { buf }, 20_000);

    // ---- prove the file is actually readable from the internet ----
    //
    // The FTP upload succeeding says the bytes reached the server. It says
    // NOTHING about whether the public URL serves them, and those two are
    // different questions: the wrong Public URL, a domain not pointing at this
    // hosting, a .htaccess that swallows unknown paths, or a folder path that
    // does not correspond to the web address all produce a perfectly successful
    // upload and a URL that returns a 404.
    //
    // Failing here costs one HTTP request. NOT failing here costs a photo that
    // looks fine in the composer, a post that sits in the queue until its slot,
    // and then a Meta error reading "Missing or invalid image file" — hours
    // later, pointing at nothing anybody can act on.
    const reachable = await this.verifyPublic(url);
    if (reachable) throw new BadRequestException(reachable);

    return url;
  }

  /**
   * Fetch our own upload back. Returns a problem sentence, or null when fine.
   *
   * The message names the URL, because the fix is almost always in the "Public
   * URL of the upload folder" setting and the person reading it needs to see
   * what the two halves produced together.
   */
  /** rt266: when this process last read one of our own uploads back fine, per public host. */
  private readonly lastGoodRead = new Map<string, number>();

  private async verifyPublic(url: string, expect: 'image' | 'video' = 'image'): Promise<string | null> {
    // rt266: a connection that fails outright ("fetch failed") is retried. The
    // media host (shared hosting) now and then drops a connection when several
    // photos are read back at once — four photos of a post were refused that
    // way at Aloha Nails while every one of them was on the server and opened
    // in a browser. A wrong address answers the same way every time; a dropped
    // connection does not.
    let host = '';
    try { host = new URL(url).host; } catch { /* checked below */ }
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, attempt * 1500));
      try {
        const problem = await this.readBack(url, expect);
        if (!problem && host) this.lastGoodRead.set(host, Date.now());
        return problem;
      } catch (e) {
        lastErr = e;
      }
    }
    // Still no connection, but this same host served our uploads minutes ago:
    // the address is right and the file is on the server (the FTP write
    // succeeded) — refusing the photo would only make the salon upload it again.
    const good = host ? this.lastGoodRead.get(host) ?? 0 : 0;
    if (Date.now() - good < 30 * 60_000) {
      // eslint-disable-next-line no-console
      console.warn(`[uploads] read-back of ${url} failed (${lastErr instanceof Error ? lastErr.message : 'network'}) — accepted: ${host} answered fine ${Math.round((Date.now() - good) / 1000)}s ago`);
      return null;
    }
    return `Không mở được ảnh vừa tải lên: ${url} (${lastErr instanceof Error ? lastErr.message : 'lỗi mạng'}). `
      + 'Thử dán địa chỉ đó vào trình duyệt xem hiện gì.';
  }

  /** One read-back. Returns a problem sentence or null; throws when no connection is made at all. */
  private async readBack(url: string, expect: 'image' | 'video'): Promise<string | null> {
    {
      // GET, not HEAD: some shared hosts answer HEAD differently or not at all,
      // and a false alarm here would block a working upload. A RANGE request
      // for a clip: the point is the headers, not eighty megabytes coming back.
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: expect === 'video' ? { range: 'bytes=0-0' } : {} });
      // The body is not needed (a photo would otherwise be downloaded whole into a held socket).
      void res.body?.cancel().catch(() => undefined);
      if (!res.ok) {
        return `Ảnh đã tải lên máy chủ nhưng địa chỉ công khai không mở được (HTTP ${res.status}): ${url} — `
          + 'kiểm tra ô "Public URL of the upload folder" có khớp với "Folder path on the server" không, '
          + 'và tên miền đã trỏ về hosting này chưa.';
      }
      const type = res.headers.get('content-type') || '';
      // What kind of file the address serves back. A clip answers video/mp4
      // (or, on a host that never learnt the extension, application/octet-stream
      // — which is a file, not a page). A WordPress 404 answers 200 with
      // text/html; checking the status alone would call that a success and
      // hand Meta a web page. The first version only knew about images and
      // refused every clip that had, in fact, arrived.
      const ok = expect === 'video'
        ? /^(video\/|application\/octet-stream)/i.test(type)
        : /^image\//i.test(type);
      if (!ok) {
        return `Địa chỉ file trả về "${type || 'không rõ loại'}" chứ không phải ${expect === 'video' ? 'file video' : 'file ảnh'}: ${url} — `
          + 'nhiều khả năng website đang nuốt đường dẫn này (WordPress trả về trang 404) '
          + 'hoặc ô "Public URL" trỏ sai chỗ.';
      }
      return null;
    }
  }

  /** The public base, so callers can tell OUR files from a salon's own links. */
  async publicBase(): Promise<string | null> {
    return (await this.r2())?.publicBase ?? (await this.config())?.publicBase ?? null;
  }
  /** rt744: every address our files have — the store in use first, then the old host's, which posts made before still carry. */
  async publicBases(): Promise<string[]> { return [...new Set([(await this.r2())?.publicBase, (await this.config())?.publicBase].filter((x): x is string => !!x))]; }
  private async ready(): Promise<boolean> { return !!(await this.r2()) || !!(await this.config()); }

  /**
   * Delete files we uploaded, by their path inside our own bucket.
   *
   * Takes RELATIVE paths ("<tenant>/<uuid>.jpg"), never URLs. Building an FTP
   * delete from a URL is a way to delete somebody else's file; the caller
   * derives the path through storagePathOf(), which refuses anything that is
   * not ours and anything containing traversal.
   *
   * One connection for the whole batch — opening an FTP session per file is
   * most of the cost of a sweep.
   */
  async deletePaths(paths: string[]): Promise<{ deleted: number; failed: number }> {
    const safe = paths.filter((p) => /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.[A-Za-z0-9]{2,5}$/.test(p)); if (!safe.length) return { deleted: 0, failed: 0 };
    // rt744: a file may stand in the new store, on the old host, or (once copied) in both: it goes from wherever it is
    const r = await this.r2(); const here = new Set<string>();
    if (r) { for (const rel of safe) { try { await r2Delete(r.r2, `${r.prefix}${rel}`); here.add(rel); } catch (e) { this.log.warn(`R2 delete: ${e instanceof Error ? e.message : e}`); } } }
    const c = r && (await this.platform.get('storage_old_moved')) === 'on' ? null : await this.config();
    if (!c) return { deleted: here.size, failed: safe.length - here.size };

    const client = new FtpClient(20_000);
    let deleted = 0; let failed = 0;
    try {
      await client.access(accessOpts(c));
      for (const rel of safe) {
        try {
          await client.remove(`${c.basePath}/${rel}`);
          deleted += 1;
        } catch {
          if (here.has(rel)) { deleted += 1; continue; } // it stood only in the new store
          // A file already gone is a success as far as the caller is concerned;
          // anything else is counted and moved past, because one bad path must
          // not strand the rest of the batch.
          failed += 1;
        }
      }
    } catch (e) {
      this.log.warn(`FTP cleanup could not connect: ${e instanceof Error ? e.message : e}`);
      return { deleted, failed: safe.length - deleted };
    } finally {
      client.close();
    }
    return { deleted, failed };
  }

  /** rt744: is the host refusing everything for want of room? Work that only adds files then waits. */
  isFull(): boolean { const r = storeReport(); return !r.ok && r.fault === 'FULL' && (r.lastFailAgoSec ?? 0) < 30 * 60; }

  /** rt744: every file of every business folder under our own base path — one level deep, as the uploader writes them. */
  async listStore(now: Date, tell?: (n: number, of: number) => void): Promise<HostFile[]> {
    const r = await this.r2();
    if (r) return (await r2List(r.r2, (n) => tell?.(n, n))).flatMap((o) => { const [folder, name, more] = o.key.startsWith(r.prefix) ? o.key.slice(r.prefix.length).split('/') : []; return folder && name && !more ? [{ folder, name, size: o.size, at: o.at }] : []; });
    return this.listOld(now, tell);
  }
  /** The old host's files, whichever store is in use. */
  async listOld(now: Date, tell?: (n: number, of: number) => void): Promise<HostFile[]> {
    const c = await this.config(); if (!c) throw new Error('storage not configured');
    return onStore(() => new FtpClient(60_000), (client) => client.access(accessOpts(c)), async (client) => {
      const out: HostFile[] = []; const dirs = (await client.list(c.basePath || '/')).filter((d) => d.isDirectory && /^[A-Za-z0-9_-]+$/.test(d.name));
      for (const [i, d] of dirs.entries()) { tell?.(i + 1, dirs.length); for (const f of await client.list(`${c.basePath}/${d.name}`)) if (f.isFile) out.push({ folder: d.name, name: f.name, size: Number(f.size) || 0, at: hostDate(f, now) }); }
      return out;
    }, { log: (m) => this.log.warn(m) });
  }
  /** rt744: delete listed files; says which ones really went. Only names Lumio gives, one folder deep. */
  async deleteListed(paths: string[]): Promise<string[]> {
    const c = await this.config(); const safe = paths.filter((p) => { const [dir, name, more] = p.split('/'); return !more && /^[A-Za-z0-9_-]+$/.test(dir ?? '') && isLumioName(name ?? ''); }); if (!safe.length) return [];
    const gone: string[] = []; const r = await this.r2();
    if (r) { for (let i = 0; i < safe.length; i += 8) await Promise.all(safe.slice(i, i + 8).map((rel) => r2Delete(r.r2, `${r.prefix}${rel}`).then(() => { gone.push(rel); }, () => undefined))); return gone; }
    if (!c) return [];
    await onStore(() => new FtpClient(30_000), (client) => client.access(accessOpts(c)), async (client) => {
      for (const rel of safe.filter((p) => !gone.includes(p))) { try { await client.remove(`${c.basePath}/${rel}`); gone.push(rel); } catch (e) { if (client.closed) throw e; } }
    }, { log: (m) => this.log.warn(m) }).catch(() => undefined);
    return gone;
  }

  /**
   * Prove the whole chain, end to end, and say where it broke.
   *
   * WHAT THE OLD VERSION ACTUALLY TESTED
   *
   * It connected, called ensureDir(basePath) and reported success. ensureDir
   * CREATES the directory when it is missing — so a wrong folder path produced
   * a green tick and a freshly created folder in the wrong place. The check
   * could not fail for the one mistake it existed to catch, and it did not:
   * a real setup showed "Connected ✓" while every uploaded photo was landing
   * somewhere no web address reached.
   *
   * The FTP half succeeding and the HTTP half succeeding are separate facts,
   * and on shared hosting with several websites they come apart constantly: an
   * FTP account belongs to ONE website, and the Public URL can name a different
   * one. Nothing about a successful login reveals that.
   *
   * So this walks the whole path and writes down each step: where the account
   * lands, what is there, whether the folder exists WITHOUT creating it, and
   * finally whether a file written over FTP can be read back over HTTPS.
   */
  async test(): Promise<{ ok: boolean; message: string }> {
    const c = await this.config();
    if (!c) return { ok: false, message: 'Điền host, user, password và Public URL trước đã.' };

    const lines: string[] = [];
    const client = new FtpClient(15_000);
    let probe: string | null = null;

    try {
      await client.access(accessOpts(c));
      lines.push(`✓ Đăng nhập FTP ${c.host} thành công.`);

      // Where does this account actually land? On Hostinger an account named
      // after a domain is locked to that domain's folder, and this line is what
      // tells the two cases apart.
      const home = await client.pwd().catch(() => '?');
      const rootList = await client.list().catch(() => []);
      const names = rootList.slice(0, 8).map((f: { name: string }) => f.name).join(", ");
      lines.push(`• Tài khoản đang đứng ở: ${home}`);
      lines.push(`• Thư mục gốc chứa: ${names || '(trống)'}`);

      // cd, NOT ensureDir. Creating the folder is what made the old check
      // useless: it could not tell "the path is right" from "the path was
      // wrong and I have just made it".
      try {
        await client.cd(c.basePath);
      } catch {
        return {
          ok: false,
          message: [
            ...lines,
            `✕ Không tìm thấy thư mục "${c.basePath}" từ tài khoản này.`,
            'Đường dẫn phải tính TỪ chỗ tài khoản đang đứng ở trên, không phải từ gốc máy chủ.',
            'Nếu tài khoản FTP thuộc website khác với Public URL thì sẽ luôn lệch — tạo tài khoản FTP cho đúng website đó.',
          ].join('\n'),
        };
      }
      lines.push(`✓ Vào được thư mục ${c.basePath}.`);

      // The half nobody checks: can the file be read back from the web?
      // A real image, because the read-back below checks for one — see
      // storage-probe.ts for the false alarm a .txt probe produced.
      probe = probeName(randomUUID());
      await client.uploadFrom(Readable.from(PROBE_PNG), probe);
      lines.push('✓ Ghi file thử qua FTP thành công.');
    } catch (e) {
      return { ok: false, message: [...lines, `✕ ${e instanceof Error ? e.message : 'Kết nối thất bại'}`].join('\n') };
    }

    const url = `${c.publicBase}/${probe}`;
    const problem = await this.verifyPublic(url);
    await client.remove(probe).catch(() => undefined);
    client.close();

    if (problem) {
      return {
        ok: false,
        message: [
          ...lines,
          `✕ Nhưng KHÔNG đọc lại được qua web: ${url}`,
          problem,
          'Ghi được mà đọc không được = tài khoản FTP và Public URL đang trỏ vào hai website khác nhau.',
        ].join('\n'),
      };
    }

    return {
      ok: true,
      message: [...lines, `✓ Đọc lại được qua web: ${c.publicBase}`, '✓ Kho ảnh sẵn sàng.'].join('\n'),
    };
  }
}
