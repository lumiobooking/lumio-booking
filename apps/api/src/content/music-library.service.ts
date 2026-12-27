import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UploadsService } from '../uploads/uploads.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { MUSIC_KEY, MUSIC_MAX, MUSIC_OFF_KEY, builtinTracks, checkNewTrack, chooseTune, cleanLibrary, cleanTune, MADE, type Track, type Tune } from './music-library';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

/** Where the library's files are kept on the media host: one folder of Lumio's own, never a shop's. */
const MUSIC_FOLDER = 'lumio-music';

/**
 * rt655 — Lumio's music library: the list (platform_config, one row) and the files (the media host, Lumio's own
 * folder). Platform data: it belongs to no tenant and holds nothing of any tenant. Only the Lumio team writes it
 * (the controller); any signed-in designer page may read a track's bytes to put it under a video.
 */
@Injectable()
export class MusicLibraryService {
  private readonly log = new Logger(MusicLibraryService.name);
  private cache: { at: number; list: Track[] } | null = null;
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, @Optional() private readonly uploads?: UploadsService) {}
  private get db(): Row { return this.prisma as Row; }

  async list(fresh = false): Promise<Track[]> {
    if (!fresh && this.cache && Date.now() - this.cache.at < 5 * 60_000) return this.cache.list;
    const row: Row = await this.db.platformConfig.findUnique({ where: { key: MUSIC_KEY } }).catch(() => null);
    let list: Track[] = [];
    try { list = cleanLibrary(row?.value ? JSON.parse(String(row.value)) : []); } catch { list = []; }
    this.cache = { at: Date.now(), list };
    return list;
  }
  /** rt706: the tracks that ship with the app, with the ones the team switched off marked so. */
  private offCache: { at: number; off: string[] } | null = null;
  private async builtins(fresh = false): Promise<Track[]> {
    if (fresh || !this.offCache || Date.now() - this.offCache.at > 5 * 60_000) {
      const row: Row = await this.db.platformConfig.findUnique({ where: { key: MUSIC_OFF_KEY } }).catch(() => null);
      let off: string[] = [];
      try { const v = row?.value ? JSON.parse(String(row.value)) : []; off = Array.isArray(v) ? v.map(String) : []; } catch { off = []; }
      this.offCache = { at: Date.now(), off };
    }
    return builtinTracks(this.offCache!.off);
  }
  private async write(list: Track[]) {
    const value = JSON.stringify(list.slice(0, MUSIC_MAX));
    await this.db.platformConfig.upsert({ where: { key: MUSIC_KEY }, create: { key: MUSIC_KEY, value }, update: { value } });
    this.cache = { at: Date.now(), list };
  }

  /** The team's view: every track, with what was written about its licence. */
  async view() { return { max: MUSIC_MAX, tracks: [...await this.list(true), ...await this.builtins(true)] }; }

  async add(user: AuthenticatedUser, file: { buffer: Buffer; mimetype?: string; originalname?: string } | undefined, body: Record<string, unknown>) {
    const c = checkNewTrack(body ?? {});
    if (!c.ok) throw new BadRequestException(c.why);
    if (!file?.buffer?.length) throw new BadRequestException('Chưa chọn file nhạc.');
    if (!this.uploads) throw new BadRequestException('Chưa cấu hình nơi lưu file.');
    const list = await this.list(true);
    if (list.length >= MUSIC_MAX) throw new BadRequestException(`Thư viện đã đủ ${MUSIC_MAX} bài. Xoá bớt bài không dùng trước.`);
    const up = await this.uploads.uploadAudio(MUSIC_FOLDER, file);
    const t: Track = { id: randomUUID(), name: c.name, mood: c.mood, url: up.url, source: c.source, license: c.license, metaOnly: c.metaOnly, on: true, addedBy: String(user.email ?? user.userId ?? ''), addedAt: new Date().toISOString() };
    await this.write([t, ...list]);
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'music.track_added', resourceType: 'music_track', resourceId: t.id, metadata: { name: t.name, source: t.source, metaOnly: t.metaOnly } }).catch(() => undefined);
    return { ok: true, track: t };
  }

  async update(user: AuthenticatedUser, id: string, body: { on?: unknown }) {
    const ours = await this.builtins(true); const own = ours.find((x) => x.id === String(id ?? ''));
    if (own) {
      if (typeof body?.on === 'boolean') own.on = body.on;
      const off = ours.filter((x) => !x.on).map((x) => x.id); const value = JSON.stringify(off);
      await this.db.platformConfig.upsert({ where: { key: MUSIC_OFF_KEY }, create: { key: MUSIC_OFF_KEY, value }, update: { value } });
      this.offCache = { at: Date.now(), off };
      await this.audit.log({ tenantId: null, userId: user.userId, action: 'music.track_updated', resourceType: 'music_track', resourceId: own.id, metadata: { on: own.on } }).catch(() => undefined);
      return { ok: true, track: own };
    }
    const list = await this.list(true);
    const t = list.find((x) => x.id === String(id ?? ''));
    if (!t) throw new NotFoundException('Không tìm thấy bài nhạc.');
    if (typeof body?.on === 'boolean') t.on = body.on;
    await this.write(list);
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'music.track_updated', resourceType: 'music_track', resourceId: t.id, metadata: { on: t.on } }).catch(() => undefined);
    return { ok: true, track: t };
  }

  /** Out of the library, and its file off the host. Videos already made keep their sound: it is inside their own file. */
  async remove(user: AuthenticatedUser, id: string) {
    if ((await this.builtins()).some((x) => x.id === String(id ?? ''))) throw new BadRequestException('Bài có sẵn của Lumio không xoá được, chỉ tạm tắt được.');
    const list = await this.list(true);
    const t = list.find((x) => x.id === String(id ?? ''));
    if (!t) throw new NotFoundException('Không tìm thấy bài nhạc.');
    await this.write(list.filter((x) => x.id !== t.id));
    try {
      const base = await this.uploads?.publicBase();
      const path = base && t.url.startsWith(`${base.replace(/\/+$/, '')}/${MUSIC_FOLDER}/`) ? t.url.slice(base.replace(/\/+$/, '').length + 1) : null;
      if (path && /^lumio-music\/[a-z0-9-]+\.(mp3|m4a|aac|wav|ogg)$/i.test(path)) await this.uploads!.deletePaths([path]);
    } catch (e) { this.log.warn(`music file ${t.id}: ${e instanceof Error ? e.message : e}`); }
    await this.audit.log({ tenantId: null, userId: user.userId, action: 'music.track_removed', resourceType: 'music_track', resourceId: t.id, metadata: { name: t.name } }).catch(() => undefined);
    return { ok: true };
  }

  /**
   * rt707: the track for one video waiting to be drawn, chosen once for each drawing and kept in the post's design
   * (`tune`), so the page and the render station get the same one however often they ask, and "design again" (a new
   * seed) gets another. What the shop's other videos carry is read from that shop's posts only. The write is refused
   * when the post changed meanwhile (a press of "design again" must never be overwritten by an older design).
   */
  async tuneFor(post: { id: unknown; tenantId?: unknown; scheduledAt?: unknown; updatedAt?: unknown; channels?: unknown }, tenantId: string, spec: Record<string, unknown>, seed: number): Promise<Tune> {
    const had = cleanTune(spec.tune);
    if (had && had.for === seed) return had;
    const at = post.scheduledAt ? new Date(post.scheduledAt as string).getTime() : Date.now(); const span = 120 * 86_400_000;
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, id: { not: String(post.id) }, status: { not: 'cancelled' }, scheduledAt: { gte: new Date(at - span), lte: new Date(at + span) } },
      orderBy: { scheduledAt: 'desc' }, take: 300, select: { scheduledAt: true, designSpec: true },
    }).catch(() => []);
    const others = rows.map((r) => ({ far: Math.abs(new Date(r.scheduledAt).getTime() - at), tune: cleanTune((r.designSpec as Row)?.tune) })).filter((x): x is { far: number; tune: Tune } => !!x.tune).sort((a, b) => a.far - b.far).slice(0, 60);
    const own = had ? [had.id, ...(had.was ?? [])].slice(0, 12) : [];
    const list = [...await this.list().catch(() => []), ...await this.builtins().catch(() => [])];
    const pick = chooseTune(list, { mood: typeof spec.mood === 'string' ? spec.mood : null, trade: typeof spec.industry === 'string' ? spec.industry : null, occasion: typeof spec.occasion === 'string' ? spec.occasion : null, pillar: typeof spec.pillar === 'string' ? spec.pillar : null, channels: Array.isArray(post.channels) ? post.channels.map(String) : [], near: others.map((x) => x.tune.id), own, seed });
    const turn = Math.max(-1, ...others.map((x) => x.tune.turn), had ? had.turn : -1) + 1;
    return { id: pick.id, ...(pick.name ? { name: pick.name } : {}), for: seed, ...(own.length ? { was: own } : {}), turn };
  }
  async keepTune(post: { id: unknown; updatedAt?: unknown; designSpec?: unknown }, tenantId: string, tune: Tune): Promise<void> {
    await this.db.scheduledPost.updateMany({
      where: { id: String(post.id), tenantId, designState: 'todo', ...(post.updatedAt ? { updatedAt: post.updatedAt } : {}) },
      data: { designSpec: { ...((post.designSpec ?? {}) as Row), tune } },
    }).catch(() => undefined);
  }
  /** Is this the machine-made music rather than a track? */
  static isMade(id: string): boolean { return id === MADE; }

  /** A track's bytes, from our own origin (the browser decodes them; a file fetched straight from the media host is refused by it). Only a track that is in the library. */
  async bytes(id: string): Promise<{ stream: Readable; type: string; length: number | null }> {
    const t = (await this.list()).find((x) => x.id === String(id ?? ''));
    if (!t) throw new NotFoundException('Không tìm thấy bài nhạc.');
    const res = await fetch(t.url, { signal: AbortSignal.timeout(60_000), redirect: 'follow' }).catch(() => null);
    if (!res || !res.ok || !res.body) throw new NotFoundException('Không tải được bài nhạc.');
    const len = Number(res.headers.get('content-length'));
    if (len > 26_000_000) throw new BadRequestException('File quá lớn.');
    const type = String(res.headers.get('content-type') ?? '');
    return { stream: Readable.fromWeb(res.body as never), type: /^audio\//.test(type) ? type : 'application/octet-stream', length: Number.isFinite(len) && len > 0 ? len : null };
  }
}
