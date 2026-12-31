/**
 * rt749 — A BIG FILE IS SET DOWN ON DISK, NEVER HELD IN MEMORY.
 *
 * The upload doors take clips up to 130 MB. Kept in memory (multer's default) one clip costs its own size, twice over while
 * it is being joined, on an API with 512 MB to its name: three people sending a clip at once could take the whole service
 * down, bookings included (it has happened from a like cause, 13/11/2026). Here the bytes go to the machine's own
 * temporary disk as they arrive, are streamed on to the media store, and the file is removed when the answer is out.
 */
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { createReadStream, createWriteStream } from 'fs';
import { readdir, stat, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { finalize, type Observable } from 'rxjs';
import type { Readable } from 'stream';
import { pipeline } from 'stream/promises';

/** What a door hands on: the bytes themselves (small things), or where they lie on this machine's disk. */
export interface InFile { buffer?: Buffer; path?: string; size?: number; mimetype?: string; originalname?: string }
export const sizeOf = (f: InFile | null | undefined): number => f?.buffer?.length ?? (f?.path ? f.size ?? 0 : 0);

const NAME = 'lumio-up-'; const LEFT_MS = 2 * 3_600_000;
type Done = (e: Error | null, info?: { path?: string; size?: number }) => void;
/** The storage a FileInterceptor writes through (multer's own two-method interface; multer itself is Nest's, not ours to import). */
export const toDisk = {
  _handleFile(_req: unknown, file: { stream: Readable }, done: Done): void {
    const path = join(tmpdir(), `${NAME}${randomUUID()}`); const out = createWriteStream(path, { mode: 0o600 });
    pipeline(file.stream, out).then(() => done(null, { path, size: out.bytesWritten }), (e: Error) => { void unlink(path).catch(() => undefined); done(e); });
  },
  // too big, or the connection broke: what was written goes at once
  _removeFile(_req: unknown, file: { path?: string }, done: (e: Error | null) => void): void { const p = file.path; if (!ours(p)) { done(null); return; } unlink(p).then(() => done(null), () => done(null)); },
};
export const BIG_UPLOAD = { storage: toDisk, limits: { fileSize: 130_000_000, files: 1 } };

/** Our own spool file, by name and place: nothing else on the disk is ever removed. */
const ours = (p: unknown): p is string => typeof p === 'string' && p.startsWith(join(tmpdir(), NAME)) && /^[0-9a-f-]{36}$/.test(p.slice(join(tmpdir(), NAME).length));

/** Goes after the FileInterceptor: whatever the handler did or threw, the spool file is gone afterwards. */
@Injectable()
export class DropSpool implements NestInterceptor {
  private static swept = 0;
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const file = (ctx.switchToHttp().getRequest() as { file?: InFile }).file;
    if (Date.now() - DropSpool.swept > 30 * 60_000) { DropSpool.swept = Date.now(); void sweepSpool(); }
    return next.handle().pipe(finalize(() => { if (ours(file?.path)) void unlink(file!.path!).catch(() => undefined); }));
  }
}

/** Files left by a connection that died half way. */
export async function sweepSpool(now = Date.now()): Promise<number> {
  let n = 0;
  for (const f of await readdir(tmpdir()).catch(() => [] as string[])) {
    const p = join(tmpdir(), f); if (!ours(p)) continue;
    const s = await stat(p).catch(() => null); if (s && now - s.mtimeMs > LEFT_MS) { await unlink(p).catch(() => undefined); n += 1; }
  }
  return n;
}

export async function sha256Of(source: AsyncIterable<Buffer | string>): Promise<string> { const h = createHash('sha256'); for await (const c of source) h.update(c); return h.digest('hex'); }
export const sha256File = (path: string): Promise<string> => sha256Of(createReadStream(path));
