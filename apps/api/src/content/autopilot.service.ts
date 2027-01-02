import { PLAN_SHEET_KEY, followsRoute } from './plan-sheet';
import { foldersFor } from './plan-folders';
import { splitScenes, storyAsk, type ReelStory, type StoryKind } from './reel-story';
import { wornLately } from './shop-signature';
import { reelLength } from './reel-length';
import { tplMark, videoTemplateFor, wornMarks as wornMarksOf } from './reel-topics';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { chat as llmChat, type ChatMessage } from '../common/llm';
import { addDaysToKey, dayKeyTz, wallTimeToUtcTz } from '../common/salon-time';
import { SocialPublishService } from './social-publish.service';
import { PushService } from '../push/push.service';
import { checkPost } from './post-kit';
import { sizeOf, type InFile } from '../uploads/upload-spool';
import { fixYears } from './post-year';
import { UploadsService } from '../uploads/uploads.service';
import { storagePathOf } from './media-retention';
import { basesOf } from './media-store';
import { Readable } from 'stream';
import { checkStt, startStt, sttConfigured } from '../ai-video/av.providers';
import { captionWords, type CaptionWord } from './autopilot';
import { SHOP } from './client-view';
import { cleanFraming, styleFor, withHouseStyle } from './design-style';
import { BRAIN_KEY, brainKnobs, readBrain } from '../ai-video/av.brain';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { folderHint, hintFlags, hintOf, isHintFlag, isBeforeDir, movedFlags } from './bin-hint';
import { stripFlags } from './no-flags';
import { LANG_NAME, inLanguage, wrongLanguage, nameNote } from './lang-guard';
import { fetchPicture } from './fb-tiles';
import { countOf } from './picture-count';
import { SubjectLookService } from './subject-look.service';
import { lookOf } from './subject-look';
import { SERVER_WAIT_MS, loadDrawer, serverLooks, type Drawer, type Look } from './design-server';
import { cleanAlbum, cleanBeforeAfter } from './text-album';
import { MusicLibraryService } from './music-library.service';
import { GoogleDriveService } from '../uploads/google-drive.service';
import { LIBRARY_ROOT, archiveFileName, archiveFolder } from './library-archive';
import { pinOf } from './design-fix';
import { JUDGES_PER_DAY, JUDGE_ACTION, JUDGE_SYSTEM, judgeQuestion, mayJudge, parseVerdict, withOffNote } from './design-judge';
import { isSizeKey, sizesWanted, slidesWanted, withSized, withSlide, type SizeKey } from './post-sizes';
import { download as driveDownload, driveRef, folderInfo as driveFolderInfo, isDriveRef, listFolder as driveList, readSa, saEmail, streamRef as driveStream, thumbnail as driveThumb } from './drive-sa';
import {
  AUTOPILOT_KEY, CATEGORIES, CATEGORY_LABEL, DEFAULT_SETTINGS, type Asset, type AutopilotSettings, type PlannedPost,
  KEPT, READ_MARK, BIN_MAX, READS_PER_DAY, DRIVE_REF_MAX, driveImportPlan, purgePlan, ownsFile, newCandidates, mediaTypeOf, type Candidate, QA_NEW_DAYS, designSpecFor, withCompose, fallbackHeadline, printedLink, splitHeadline, captionLanguage, vietnameseAllowed, captionProblems, cleanSettings, fallbackCaption, qaPicks, weekReadyPush, judgeAsset, parseAssetReading, planSlots, weekSlots, weeksAhead,
  retirePlan, SHOWN_KEEP_DAYS,
} from './autopilot';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
/** rt765: the refusals the older reading was wrong about */
const SECOND_LOOK = ['Có tên hoặc logo', 'Ảnh chỉ có logo', 'Ảnh/clip bị mờ', 'Chất lượng thấp'];
const SECOND_LOOK_A_PASS = 40;

const MAX_ADD = 40;
const HTTPS = /^https:\/\/[^\s]+$/i;

/** The words of a clip for the renderer (only once the transcript is done). */
/** rt596: which part of a design an upload is — an album picture (`slide`), another shape of the cover (`size`), or neither: the cover. */
function partOf(body: { slide?: unknown; size?: unknown; cut?: unknown } | null | undefined): { slide?: number; size?: SizeKey; cut?: string } {
  const raw = body?.slide;
  if (raw !== undefined && raw !== null && raw !== '') return { slide: Number(raw) };
  if (isSizeKey(body?.size)) return { size: body!.size as SizeKey };
  // rt619: how the reel was actually cut, as the page that drew it says (a short word, nothing else is kept)
  return typeof body?.cut === 'string' && /^(tpl:)?[a-z]{3,12}$/.test(body.cut) ? { cut: body.cut } : {};
}
const wordsOf = (t: unknown): CaptionWord[] => {
  const j = (t ?? {}) as { state?: string; words?: CaptionWord[] };
  return j.state === 'done' && Array.isArray(j.words) ? j.words : [];
};

const isFaceWait = (reason: unknown) => String(reason ?? '').startsWith('Có mặt khách');

function num(v: unknown, max: number): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

function textOf(out: { ok: boolean; reply?: unknown }): string {
  if (!out.ok) return '';
  return (((out.reply as { content?: { type: string; text?: string }[] }).content) ?? []).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim();
}

/**
 * rt357 — the content autopilot (rules in ./autopilot.ts).
 *
 * The salon's bin of photos and clips → read → judged → two weeks of posts,
 * each written as a ScheduledPost with `autopilot: true`. The publish sweep
 * holds every such post until `approvedAt` is set: by the owner's weekly yes,
 * or by the machine itself when the owner chose "Tự làm hết".
 *
 * Tenant from the token only; every query is fenced by tenantId.
 */
/** rt644: the bounds of feeding a route shop's library (see feedRouteShops). */
const FEED_SHOPS_A_PASS = 10; const FEED_FILES_A_DAY = 12; const FEED_LIBRARY_ENOUGH = 24; const DRIVE_LOOK_HOURS = 2;

/**
 * rt695: where the WORK is in a photo or clip (0–1 across, 0–1 down), as the reading of that file found it — sent with
 * each file to whichever browser cuts the reel, so every shot is framed on the product and not on whatever is in the
 * middle of the picture. A file never read has none (the cut then frames it as before). Pure.
 */
export function focusOf(framing: unknown): [number, number] | null {
  if (!framing || typeof framing !== 'object') return null;
  const f = cleanFraming(framing); if (!f) return null;
  return [Math.round(f.fx * 100) / 100, Math.round(f.fy * 100) / 100];
}

/** rt768: the same, by a name a method's own helper does not hide. */
const pointOf = focusOf;

@Injectable()
export class AutopilotService {
  private readonly log = new Logger(AutopilotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly publish: SocialPublishService,
    @Optional() private readonly usage?: AiUsageService,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly uploads?: UploadsService,
    /** rt655: Lumio's music library — a video in the queue is handed a track from it, when one fits */
    @Optional() private readonly music?: MusicLibraryService,
    /** rt658: Lumio's own Drive — a copy of every file sent in is filed there by the machine, nobody makes folders */
    @Optional() private readonly drive?: GoogleDriveService,
    /** rt767: where the product is in the files a design is made from */
    @Optional() private readonly looks?: SubjectLookService,
  ) {
    // rt717: the publisher asks here for a post's pictures laid out for Facebook (this service depends on it, not the other way round)
    if (this.publish) this.publish.layoutForFacebook = (post) => this.facebookAlbum(post);
  }

  private get db(): Row { return this.prisma as Row; }

  /** Owner, manager or a Lumio support session. Staff do not run the salon's feed. */
  scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) {
      throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới mở được mục này.');
    }
    return tenantId;
  }

  private isOwner(user: AuthenticatedUser): boolean {
    return user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  private async tenantInfo(tenantId: string) {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, businessType: true, city: true, region: true } }).catch(() => null);
    // rt367: the trade decides the house style of every design and what the AI looks for.
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    const industry = resolveIndustry(ind?.value ?? null, t?.businessType ?? null);
    return {
      industry,
      name: String(t?.name ?? ''),
      tz: String(t?.timezone || 'UTC'),
      market: String(t?.market || 'US'),
      restaurant: t?.businessType === 'RESTAURANT',
      city: t?.city ? String(t.city) : '',
      region: t?.region ? String(t.region) : '',
    };
  }

  async settingsOf(tenantId: string): Promise<AutopilotSettings> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null);
    return cleanSettings(row?.value ?? {}, DEFAULT_SETTINGS);
  }

  private async channelsAvailable(tenantId: string): Promise<{ facebook: boolean; instagram: boolean }> {
    // Never the token — only whether a Page (and its Instagram) is there.
    const pg: Row = await this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { igId: true } }).catch(() => null);
    return { facebook: !!pg, instagram: !!pg?.igId };
  }

  private toAsset(r: Row): Asset {
    return {
      id: r.id, mediaType: r.mediaType === 'video' ? 'video' : 'photo', width: r.width ?? null, height: r.height ?? null,
      durationSec: r.durationSec ?? null, phash: r.phash ?? null, sharpness: r.sharpness ?? null, category: r.category ?? 'other',
      subject: r.subject ?? '', quality: r.quality ?? null, flags: r.flags ?? [], faceOk: !!r.faceOk, status: r.status, createdAt: new Date(r.createdAt),
      framing: cleanFraming(r.framing),
    };
  }

  // ------------------------------------------------------------------ screen

  async view(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const [settings, channels, info] = await Promise.all([this.settingsOf(tenantId), this.channelsAvailable(tenantId), this.tenantInfo(tenantId)]);
    const assets: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, status: { notIn: ['used', 'removed', 'free'] } }, orderBy: { createdAt: 'desc' }, take: 300,
    }).catch(() => []);
    const usedCount: number = await this.db.autopilotAsset.count({ where: { tenantId, status: 'used' } }).catch(() => 0);
    const from = new Date(Date.now() - 24 * 3600 * 1000);
    const posts: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, scheduledAt: { gte: from }, status: { not: 'cancelled' } },
      orderBy: { scheduledAt: 'asc' }, take: 40,
      select: { id: true, message: true, media: true, scheduledAt: true, status: true, approvedAt: true, approvedByName: true, lastError: true, postedAt: true, channels: true, assetIds: true, qaState: true },
    }).catch(() => []);
    // A clip's still, for the plan's thumbnails (the post's media holds the clip only).
    const postAssetIds = [...new Set(posts.flatMap((p) => (p.assetIds as string[] | undefined) ?? []))];
    const stills: Row[] = postAssetIds.length
      ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: postAssetIds } }, select: { id: true, posterUrl: true, mediaType: true, url: true } }).catch(() => [])
      : [];
    const stillOf = (ids: string[] | undefined) => {
      const a = stills.find((x) => x.id === (ids ?? [])[0]);
      return a ? (a.mediaType === 'video' ? a.posterUrl ?? null : a.url) : null;
    };
    const weeks = weeksAhead(new Date(), info.tz);
    const slotsAhead = weeks.reduce((n, m) => n + weekSlots(m, settings, info.tz, new Date()).length, 0);
    const ready = assets.filter((a) => a.status === 'ready').length;
    return {
      canChange: this.isOwner(user),
      // rt636: the team's own switches (keeping the clips' sound) are drawn for the team only
      team: user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession),
      // rt620: Vietnamese is offered only to a shop in Vietnam — elsewhere the market decides
      viAllowed: vietnameseAllowed(info.market),
      // rt624: this shop posts by its month plan — nothing is scheduled from here
      byPlan: await this.byPlan(tenantId, new Date(), info.tz),
      settings: vietnameseAllowed(info.market) || settings.language !== 'vi' ? settings : { ...settings, language: 'auto' as const },
      channels,
      categories: CATEGORIES.map((k) => ({ key: k, label: CATEGORY_LABEL[k] })),
      counts: {
        total: assets.length + usedCount, ready, used: usedCount,
        waiting: assets.filter((a) => a.status === 'new').length,
        faces: assets.filter((a) => isFaceWait(a.reason)).length,
        rejected: assets.filter((a) => a.status === 'rejected' && !isFaceWait(a.reason)).length,
      },
      /** How many more items the next two weeks need beyond what is ready and planned. */
      need: Math.max(0, slotsAhead - posts.filter((p) => p.scheduledAt > new Date()).length - ready),
      assets: assets.map((a) => ({
        id: a.id, url: a.url, posterUrl: a.posterUrl ?? null, mediaType: a.mediaType, durationSec: a.durationSec ?? null,
        category: a.category, subject: a.subject, quality: a.quality ?? null, flags: ((a.flags ?? []) as string[]).filter((f) => !isHintFlag(f)), folder: hintOf(a.flags).label || null, planDay: hintOf(a.flags).day, faceOk: !!a.faceOk,
        status: a.status, reason: a.reason ?? null, createdAt: new Date(a.createdAt).toISOString(), source: a.source ?? 'bin',
      })),
      // rt364: Lumio's Drive reader — the e-mail a salon shares its folder with (not a secret), and the last import.
      drive: { email: saEmail(), keyState: readSa().state, keyProblem: readSa().problem ?? null, keyLength: readSa().length ?? 0, folder: settings.driveFolder || null, last: this.driveStatus.get(tenantId) ?? null },
      weeks: weeks.map((monday) => ({
        monday,
        sunday: addDaysToKey(monday, 6),
        posts: posts.filter((p) => {
          const from = wallTimeToUtcTz(monday, '00:00', info.tz).getTime();
          const to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', info.tz).getTime();
          const t = new Date(p.scheduledAt).getTime();
          return t >= from && t < to;
        }).map((p) => ({
          id: p.id, message: p.message, media: p.media ?? [], scheduledAt: new Date(p.scheduledAt).toISOString(), status: p.status,
          approved: !!p.approvedAt, approvedBy: p.approvedByName ?? null, note: p.lastError ?? null, channels: p.channels ?? [],
          poster: stillOf(p.assetIds),
          flagged: p.qaState === 'flagged',
        })),
      })),
      timezone: info.tz,
    };
  }

  // ------------------------------------------------------------------ the bin

  async addAssets(user: AuthenticatedUser, body: { items?: unknown; folder?: unknown; before?: unknown; inDrive?: unknown }) {
    const tenantId = this.scope(user);
    // rt597: files dropped onto a folder on the library page carry that folder's name, read the same way as a Drive folder's.
    const hint = typeof body?.folder === 'string' && body.folder.trim() ? folderHint(body.folder.trim().slice(0, 40)) : null;
    // rt647: the person sending ticks "taken BEFORE the service" — the picture then only ever opens a before/after, never posts alone
    const before = body?.before === true;
    const items = Array.isArray(body?.items) ? body.items.slice(0, MAX_ADD) : [];
    if (!items.length) throw new BadRequestException('Chưa có ảnh/video nào.');
    // rt362: a bound on what one salon keeps waiting on our host.
    const waiting: number = await this.db.autopilotAsset.count({ where: { tenantId, status: { in: ['new', 'ready', 'rejected'] } } }).catch(() => 0);
    if (waiting >= BIN_MAX) throw new BadRequestException(`Kho đang có ${waiting} ảnh/video chưa dùng (tối đa ${BIN_MAX}). Xoá bớt ảnh bị loại hoặc chờ Lumio đăng bớt.`);
    const ids: string[] = [];
    const filed: { id: string; url: string; mediaType: string }[] = [];
    for (const raw of items) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const url = String(r.url ?? '');
      if (!HTTPS.test(url)) continue;
      const mediaType = r.mediaType === 'video' ? 'video' : 'photo';
      const poster = HTTPS.test(String(r.posterUrl ?? '')) ? String(r.posterUrl) : null;
      const dupe: Row = await this.db.autopilotAsset.findFirst({ where: { tenantId, url }, select: { id: true } }).catch(() => null);
      if (dupe) continue;
      const row: Row = await this.db.autopilotAsset.create({
        data: {
          tenantId, url, mediaType, posterUrl: poster,
          width: num(r.width, 20000), height: num(r.height, 20000), durationSec: num(r.durationSec, 36000),
          phash: /^[0-9a-f]{16}$/i.test(String(r.phash ?? '')) ? String(r.phash).toLowerCase() : null,
          sharpness: num(r.sharpness, 1e7),
          faceOk: r.faceOk === true,
          createdBy: user.userId ?? null,
          ...(hint && !hint.skip ? { flags: [...hintFlags(hint), ...(before && mediaType === 'photo' ? ['before'] : [])], ...(hint.category ? { category: hint.category as string } : {}) } : before && mediaType === 'photo' ? { flags: ['before'] } : {}),
        },
      });
      ids.push(row.id);
      filed.push({ id: row.id, url, mediaType });
    }
    if (ids.length) {
      await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.assets_added', resourceType: 'autopilot_asset', metadata: { count: ids.length } });
      // Read in the background: the screen comes back at once, the grid fills as each is read.
      void (async () => { for (const id of ids) await this.readAsset(tenantId, id).catch(() => undefined); })();
      // rt661: a clip that reached us THROUGH Drive is already in the shop's folder there — no second copy
      if (body?.inDrive !== true) void this.archive(tenantId, filed, body?.folder, before);
    }
    return { added: ids.length };
  }

  /**
   * rt658: a copy of what was just sent, filed in Lumio's Drive under the salon's own folder and the box it was
   * put in. In the background, one file at a time (the copy is held in memory), after the person has their answer.
   * Drive not connected, a clip over the copy cap, Google not answering: the file is in the library all the same.
   */
  async archive(tenantId: string, files: { id: string; url: string; mediaType: string }[], box: unknown, before: boolean): Promise<number> {
    if (!this.drive || !files.length) return 0;
    let done = 0;
    try {
      if (!(await this.drive.configured())) return 0;
      const folders = new Map<string, string>();
      for (const f of files) {
        try {
          const name = archiveFolder(box, before, f.mediaType);
          let folderId = folders.get(name);
          if (!folderId) { folderId = (await this.drive.libraryFolder(tenantId, LIBRARY_ROOT, name)).folderId; folders.set(name, folderId); }
          if (await this.drive.mirrorFromUrl(tenantId, f.url, archiveFileName(f, new Date()), f.mediaType === 'video' ? 'video' : 'image', folderId)) done += 1;
        } catch (e) { this.log.warn(`library copy to Drive skipped (${tenantId}): ${e instanceof Error ? e.message : e}`); }
      }
    } catch (e) { this.log.warn(`library copy to Drive not started (${tenantId}): ${e instanceof Error ? e.message : e}`); }
    return done;
  }

  async updateAsset(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const cur: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!cur) throw new NotFoundException('Không tìm thấy ảnh/video.');
    if (cur.status === 'used') throw new BadRequestException('Ảnh/video này đã lên bài.');
    const data: Record<string, unknown> = {};
    if ('faceOk' in body) data.faceOk = body.faceOk === true;
    if ('category' in body && (CATEGORIES as readonly string[]).includes(String(body.category))) data.category = String(body.category);
    // rt643: a person moves the file to another of the trade's folders — their choice stands over the AI's reading
    if ('folder' in body) {
      const def = foldersFor(styleFor((await this.tenantInfo(tenantId)).industry).key).find((d) => d.key === String(body.folder));
      if (!def) throw new BadRequestException('Không có thư mục này.');
      if (def.cats[0]) data.category = def.cats[0];
      data.flags = movedFlags(cur.flags as string[], def.name, def.cats[0] ?? null);
    }
    // …or marks it as a picture taken BEFORE the service (used only as the first half of a before/after)
    if ('before' in body) {
      const base = ((data.flags ?? cur.flags ?? []) as string[]).filter((f) => f !== 'before');
      data.flags = body.before === true ? [...base, 'before'] : base;
    }
    // rt765: the team looked at a file the machine turned away and says it is good
    if ('keep' in body) {
      if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Chỉ đội Lumio cho dùng file bị loại.');
      const base = ((data.flags ?? cur.flags ?? []) as string[]).filter((f) => f !== KEPT);
      data.flags = body.keep === true ? [...base.filter((f) => !['other_shop', 'logo_only', 'blurry'].includes(f)), KEPT] : base;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Không có gì để đổi.');
    await this.db.autopilotAsset.updateMany({ where: { id: cur.id, tenantId }, data });
    await this.audit.log({
      tenantId, userId: user.userId, action: 'faceOk' in data ? (data.faceOk ? 'autopilot.face_allowed' : 'autopilot.face_refused') : 'keep' in body ? 'autopilot.asset_kept' : 'autopilot.asset_updated',
      resourceType: 'autopilot_asset', resourceId: cur.id,
    });
    if (cur.readAt) await this.rejudge(tenantId, cur.id);
    return { ok: true };
  }

  async removeAsset(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    const cur: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(id ?? ''), tenantId }, select: { id: true, status: true } });
    if (!cur) throw new NotFoundException('Không tìm thấy ảnh/video.');
    if (cur.status === 'used') throw new BadRequestException('Ảnh/video này đã lên bài — bỏ bài trước.');
    const files: Row = await this.db.autopilotAsset.findFirst({ where: { id: cur.id, tenantId }, select: { url: true, posterUrl: true, source: true } }).catch(() => null);
    const source = String(files?.source ?? 'bin');
    if (source === 'bin') {
      await this.db.autopilotAsset.deleteMany({ where: { id: cur.id, tenantId } });
    } else {
      // rt364: an imported item keeps its row, marked removed — so the next import does not bring it back.
      await this.db.autopilotAsset.updateMany({ where: { id: cur.id, tenantId }, data: { status: 'removed', reason: 'Tiệm đã bỏ khỏi kho.' } });
    }
    // Only a copy Lumio made for the autopilot is deleted; a library or AI-video file belongs elsewhere.
    if (files && ownsFile(source)) await this.deleteFiles([files.url, files.posterUrl]);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.asset_removed', resourceType: 'autopilot_asset', resourceId: cur.id });
    return { ok: true };
  }

  /** Re-run the gate on one item (after a read, or a change by the salon). */
  private async rejudge(tenantId: string, id: string) {
    const r: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId } });
    if (!r || r.status === 'used') return;
    const others: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, id: { not: id }, phash: { not: null }, status: { not: 'removed' } }, select: { id: true, phash: true, status: true, createdAt: true }, take: 2000,
    }).catch(() => []);
    const v = judgeAsset(this.toAsset(r), others.map((o) => ({ id: o.id, phash: o.phash, status: o.status, createdAt: new Date(o.createdAt) })));
    // 'wait' (faces without consent) is not a rejection: it stays visible, asking.
    const status = v.status === 'ready' ? 'ready' : 'rejected';
    await this.db.autopilotAsset.updateMany({ where: { id, tenantId, status: { not: 'used' } }, data: { status, reason: v.reason } });
  }

  /**
   * Look at one item once: what kind of picture, what is in it, how good it is,
   * a face, another shop's name. Best effort — no key or no reply leaves it
   * unread and the next sweep tries again. A clip is read from its still.
   */
  async readAsset(tenantId: string, id: string): Promise<void> {
    const r: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId } });
    if (!r || r.readAt) return;
    const still = r.mediaType === 'video' ? r.posterUrl : r.url;
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return;
    // rt362: a ceiling on what one salon spends on reading in a day; the rest waits for tomorrow.
    const today: number = await this.db.autopilotAsset.count({ where: { tenantId, readAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }).catch(() => 0);
    if (today >= READS_PER_DAY) return;
    if (!still) {
      // A clip without a still: judge on what we know (length), no AI.
      await this.db.autopilotAsset.updateMany({ where: { id, tenantId }, data: { readAt: new Date() } });
      await this.rejudge(tenantId, id);
      return;
    }
    const info = await this.tenantInfo(tenantId);
    const out = await llmChat({
      system: 'You sort the photos and video stills a small business uploads for its social media. Reply with ONE JSON object only.',
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'url', url: still } },
        { type: 'text', text:
          `Doanh nghiệp: ${styleFor(info.industry).label} tên "${info.name}". ${styleFor(info.industry).brief}\nĐây là ${r.mediaType === 'video' ? 'một khung hình của video' : 'một ảnh'}.\n`
          + (hintOf(r.flags).label ? `Nhân viên để file này trong thư mục "${hintOf(r.flags).label}" — dùng làm gợi ý khi phân loại.\n` : '')
          + 'Trả về JSON: {"category": một trong "result" (kết quả làm xong, móng/mi/tóc đã làm), "process" (đang làm dịch vụ), "interior" (không gian tiệm), '
          + '"team" (thợ, nhân viên), "product" (sản phẩm, chai lọ, màu sơn), "promo" (ảnh thiết kế có chữ khuyến mãi), "food" (món ăn), "other"; '
          + '"subject": mô tả ngắn tiếng Việt ≤ 10 từ điều thấy được (kiểu, màu, món…); '
          + '"quality": 1–10 (rõ nét, đủ sáng, bố cục gọn để đăng mạng xã hội; 10 là rất đẹp); '
          + (r.mediaType === 'video' ? 'Đây chỉ là MỘT khung hình cắt ra từ clip đang chuyển động: tay hoặc cảnh nhoè vì đang di chuyển là bình thường, chấm "quality" theo cảnh quay, ánh sáng và nội dung; ' : '')
          + `"flags": mảng gồm "face" nếu thấy rõ khuôn mặt một người (nhìn nghiêng rõ nét cũng tính; sau đầu, mặt ở rất xa hoặc không nhận ra thì không), "text" nếu ảnh có nhiều chữ, "blurry" nếu cả tấm ảnh mờ hoặc rung tới mức không nhìn ra chủ thể (nền mờ xoá phông thì không), "logo_only" CHỈ khi ảnh là logo, danh thiếp, bảng giá hay thông tin liên hệ và KHÔNG cho thấy dịch vụ, sản phẩm, con người hay không gian nào (ảnh móng có đóng logo thì không), "before" nếu ảnh cho thấy tình trạng TRƯỚC khi làm dịch vụ (móng cũ/bong/chưa làm, tóc hoặc mi chưa làm, da trước khi chăm sóc); `
          + `"other_name": tên của một TIỆM KHÁC cùng nghề mà bạn ĐỌC ĐƯỢC rõ trong ảnh (biển hiệu, chữ đóng dấu, tên tài khoản), ghi đúng như trong ảnh; để "" nếu không đọc được, nếu đó là tên "${info.name}" hay một phần của tên này, hoặc nếu chỉ là nhãn hiệu sản phẩm, chai sơn, máy móc, điện thoại, túi, áo; `
          + '"focus": [x, y] tâm của chủ thể chính (0–1, gốc ở góc trên trái); '
          + '"tone": "light" hoặc "dark" — vùng nền trống lớn nhất (nơi có thể đặt chữ) sáng hay tối; '
          + '"shot": một trong "closeup" (cận cảnh chi tiết), "wide" (toàn cảnh), "person" (người là chính), "flatlay" (chụp từ trên xuống), "before_after" (ảnh ghép trước/sau), "process" (đang làm), "ambience" (không khí, ánh sáng), "other"}. '
          + 'Chỉ ghi điều thấy trong ảnh, không đoán.' },
      ] }] as unknown as ChatMessage[],
      max_tokens: 280,
      timeoutMs: 25_000,
    });
    this.usage?.record({
      feature: 'autopilot', tenantId,
      model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
      input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
    });
    const read = parseAssetReading(textOf(out), { video: r.mediaType === 'video', shop: info.name });
    if (!read) return;
    await this.db.autopilotAsset.updateMany({
      where: { id, tenantId },
      // rt594: the team's folder decides the kind of content when it names one; its hints stay on the item
      // rt643: a file left in a "Trước khi làm" folder is a before picture whatever the reading made of it
      // rt647: …and so is one the sender ticked as "before" when sending it
      data: { category: hintOf(r.flags).category ?? read.category, subject: read.subject, quality: read.quality, flags: [...new Set([...read.flags, ...(isBeforeDir(hintOf(r.flags).label) || ((r.flags ?? []) as string[]).includes('before') ? ['before'] : [])]), ...((r.flags ?? []) as string[]).filter((f) => isHintFlag(f) || f === KEPT), READ_MARK], framing: (read.framing ?? undefined) as never, readAt: new Date() },
    });
    await this.rejudge(tenantId, id);
  }

  // ------------------------------------------------------------------ settings

  async saveSettings(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới đổi được cách tự động đăng bài.');
    const before = await this.settingsOf(tenantId);
    const next = cleanSettings(body, before);
    // rt636: keeping the clips' own sound is the team's call for a special project, not a switch on the shop's screen
    if (next.voice !== before.voice && user.role !== UserRole.SUPER_ADMIN && !user.supportSession) next.voice = before.voice;
    const value = { ...next, updatedAt: new Date().toISOString(), updatedBy: user.email ?? null } as never;
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: AUTOPILOT_KEY } },
      create: { tenantId, key: AUTOPILOT_KEY, value },
      update: { value },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.settings', resourceType: 'setting', metadata: { from: before.mode, to: next.mode, perWeek: next.perWeek } });
    let approved = 0;
    if (next.mode === 'auto' && before.mode !== 'auto') {
      // "Tự làm hết": the owner's own word, so what the machine already planned goes too.
      approved = await this.approveWhere(tenantId, {}, 'Tự làm hết (chủ tiệm chọn)', user.userId);
    }
    if (next.mode === 'off' && before.mode !== 'off') {
      // Turned off: nothing it planned and nobody approved may go out.
      const n = await this.db.scheduledPost.updateMany({
        where: { tenantId, autopilot: true, status: 'scheduled', approvedAt: null },
        data: { status: 'cancelled', lastError: 'Đã tắt tự động đăng bài.' },
      }).catch(() => ({ count: 0 }));
      await this.releaseAssetsOfCancelled(tenantId);
      if (n.count) await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.cancelled_on_off', resourceType: 'scheduled_post', metadata: { count: n.count } });
    }
    if (next.mode !== 'off') void this.planTenant(tenantId).catch((e) => this.log.warn(`plan ${tenantId}: ${String(e)}`));
    return { ok: true, settings: next, approved };
  }

  // ------------------------------------------------------------------ approve / drop

  private async approveWhere(tenantId: string, extra: Record<string, unknown>, who: string, userId: string | null): Promise<number> {
    const n = await this.db.scheduledPost.updateMany({
      // A post Lumio's check flagged is not swept up by a bulk yes: it is fixed (or dropped) on its own.
      where: { tenantId, autopilot: true, status: 'scheduled', approvedAt: null, scheduledAt: { gt: new Date() }, OR: [{ qaState: null }, { qaState: { not: 'flagged' } }], ...extra },
      data: { approvedAt: new Date(), approvedByName: who, reviewRequestedAt: null, heldAt: null, lastError: null },
    }).catch(() => ({ count: 0 }));
    if (n.count) await this.audit.log({ tenantId, userId, action: 'autopilot.approved', resourceType: 'scheduled_post', metadata: { count: n.count, who } });
    return n.count;
  }

  /** "Duyệt hết" for one week (Monday, salon time). */
  async approveWeek(user: AuthenticatedUser, monday: string) {
    const tenantId = this.scope(user);
    if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới duyệt được.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(monday ?? ''))) throw new BadRequestException('Tuần không hợp lệ.');
    const { tz } = await this.tenantInfo(tenantId);
    const from = wallTimeToUtcTz(monday, '00:00', tz);
    const to = wallTimeToUtcTz(addDaysToKey(monday, 7), '00:00', tz);
    const who = user.supportSession ? 'Lumio (phiên hỗ trợ)' : (user.email ?? 'Chủ tiệm');
    const approved = await this.approveWhere(tenantId, { scheduledAt: { gte: from > new Date() ? from : new Date(), lt: to } }, who, user.userId);
    return { ok: true, approved };
  }

  /** Take one planned post off: it will not go out, and its pictures go back in the bin. */
  /**
   * rt371: "Đăng ngay" — the owner sends one planned post out now instead of
   * at its slot (to see the whole flow, or because today suits better). Only
   * a post that is designed (or whose design was skipped) and that Lumio's
   * check has not held; pressing it is the owner's yes. The publisher picks it
   * up within a minute.
   */
  async postNow(user: AuthenticatedUser, postId: string) {
    const tenantId = this.scope(user);
    if (!this.isOwner(user)) throw new ForbiddenException('Chỉ chủ tiệm mới đăng ngay được.');
    const p: Row = await this.db.scheduledPost.findFirst({
      where: { id: String(postId ?? ''), tenantId, autopilot: true },
      select: { id: true, status: true, qaState: true, designState: true, approvedAt: true },
    });
    if (!p) throw new NotFoundException('Không tìm thấy bài.');
    if (p.status !== 'scheduled') throw new BadRequestException('Bài này không còn trong lịch.');
    if (p.qaState === 'flagged') throw new BadRequestException('Lumio đang giữ bài này lại — sửa hoặc bỏ bài trước.');
    if (p.designState === 'todo') throw new BadRequestException('Bài chưa dựng xong thiết kế — mở trang này hoặc máy dựng, đợi khoảng 1 phút rồi bấm lại.');
    const now = new Date();
    await this.db.scheduledPost.updateMany({
      where: { id: p.id, tenantId, status: 'scheduled' },
      data: { scheduledAt: now, ...(p.approvedAt ? {} : { approvedAt: now, approvedByName: 'Chủ tiệm bấm Đăng ngay' }), lastError: null },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.post_now', resourceType: 'scheduled_post', resourceId: p.id });
    return { ok: true };
  }

  async dropPost(user: AuthenticatedUser, postId: string) {
    const tenantId = this.scope(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId, autopilot: true }, select: { id: true, status: true } });
    if (!p) throw new NotFoundException('Không tìm thấy bài.');
    if (p.status !== 'scheduled') throw new BadRequestException('Bài này không còn trong lịch.');
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId }, data: { status: 'cancelled', lastError: 'Chủ tiệm bỏ bài.' } });
    await this.releaseAssetsOfCancelled(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.post_dropped', resourceType: 'scheduled_post', resourceId: p.id });
    return { ok: true };
  }

  /** Items of cancelled autopilot posts go back to ready (re-judged, so a duplicate stays out). */
  private async releaseAssetsOfCancelled(tenantId: string) {
    const gone: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, status: { in: ['cancelled', 'expired'] } }, select: { id: true }, take: 200, orderBy: { updatedAt: 'desc' },
    }).catch(() => []);
    if (!gone.length) return;
    const back: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'used', postId: { in: gone.map((g) => g.id) } }, select: { id: true } }).catch(() => []);
    for (const a of back) {
      await this.db.autopilotAsset.updateMany({ where: { id: a.id, tenantId }, data: { status: 'ready', postId: null, usedAt: null } });
      await this.rejudge(tenantId, a.id);
    }
  }

  // ------------------------------------------------------------------ planning

  async planNow(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const s = await this.settingsOf(tenantId);
    if (s.mode === 'off') throw new BadRequestException('Đang tắt tự động đăng bài — bật lên trước.');
    const r = await this.planTenant(tenantId);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.plan_now', resourceType: 'scheduled_post', metadata: r });
    return r;
  }

  /**
   * Keep this week and next filled. Only empty slots are filled; a slot whose
   * day already holds an autopilot post (any state but cancelled) is taken.
   */
  /** rt366: one planning run per salon at a time — two at once (saving settings + "Lên lịch") gave the same photos to two posts. */
  private readonly planning = new Set<string>();

  async planTenant(tenantId: string, now = new Date()): Promise<{ planned: number; short: number }> {
    if (this.planning.has(tenantId)) return { planned: 0, short: 0 };
    this.planning.add(tenantId);
    try {
      return await this.planTenantOnce(tenantId, now);
    } finally {
      this.planning.delete(tenantId);
    }
  }

  /** rt624: does this shop's plan (this month or the next) carry the route? Read from its own sheets only. */
  private async byPlan(tenantId: string, now: Date, tz: string): Promise<boolean> {
    const today = dayKeyTz(now, tz); const next = addDaysToKey(`${today.slice(0, 7)}-28`, 7).slice(0, 7);
    const rows: Row[] = await this.db.setting.findMany({ where: { tenantId, key: { in: [`${PLAN_SHEET_KEY}:${today.slice(0, 7)}`, `${PLAN_SHEET_KEY}:${next}`] } }, select: { value: true } }).catch(() => []);
    return followsRoute(rows.map((r) => r.value));
  }

  private async planTenantOnce(tenantId: string, now: Date): Promise<{ planned: number; short: number }> {
    const settings = await this.settingsOf(tenantId);
    if (settings.mode === 'off') return { planned: 0, short: 0 };
    const info = await this.tenantInfo(tenantId);
    const avail = await this.channelsAvailable(tenantId);
    const channels = settings.channels.filter((c) => avail[c]);
    if (!channels.length) return { planned: 0, short: 0 };
    // rt624: a shop whose month runs on the route gets its posts from the plan (drafted per topic, approved by the team) — not a second set from here
    if (await this.byPlan(tenantId, now, info.tz)) return { planned: 0, short: 0 };

    const existing: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, autopilot: true, status: { notIn: ['cancelled'] }, scheduledAt: { gte: new Date(now.getTime() - 8 * 24 * 3600 * 1000) } },
      select: { scheduledAt: true, message: true },
    }).catch(() => []);
    const slots = weeksAhead(now, info.tz).flatMap((m) => weekSlots(m, settings, info.tz, now))
      .filter((s) => !existing.some((p) => Math.abs(new Date(p.scheduledAt).getTime() - s.at.getTime()) < 12 * 3600 * 1000));
    if (!slots.length) return { planned: 0, short: 0 };

    const readyRows: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'ready' }, take: 400 }).catch(() => []);
    // rt518: this salon's own style (its samples) on top of its trade's.
    const style = withHouseStyle(styleFor(info.industry), await this.houseKnobs(tenantId));
    const plan = planSlots(slots, readyRows.map((r) => this.toAsset(r)), null, style);
    if (!plan.posts.length) return { planned: 0, short: plan.short };

    const conn = await this.channelsAvailable(tenantId);
    const igUser: Row = conn.instagram ? await this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { igUsername: true } }).catch(() => null) : null;
    const { shop, kit } = await this.publish.postKitFor(tenantId, igUser?.igUsername ?? null);
    const recentRows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, createdAt: { gte: new Date(now.getTime() - 60 * 24 * 3600 * 1000) } }, orderBy: { createdAt: 'desc' }, take: 30, select: { message: true },
    }).catch(() => []);
    const recent = recentRows.map((r) => String(r.message ?? '').split('\n\n')[0]);
    const byId = new Map(readyRows.map((r) => [r.id, r]));
    // rt360: Lumio's spot check — all of a salon's first two weeks, then one post per run.
    const firstEver: Row = await this.db.scheduledPost.findFirst({ where: { tenantId, autopilot: true }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }).catch(() => null);
    const isNew = !firstEver || now.getTime() - new Date(firstEver.createdAt).getTime() < QA_NEW_DAYS * 24 * 3600 * 1000;
    const qa = qaPicks(plan.posts.length, isNew, Math.random());
    const lang = captionLanguage(settings.language, info);
    // rt621: what this shop has worn lately (its own posts only) — each post planned below is added as it is made
    const wornRows: Row[] = await this.db.scheduledPost.findMany({ where: { tenantId, status: { not: 'cancelled' } }, orderBy: { scheduledAt: 'desc' }, take: 12, select: { designSpec: true } }).catch(() => []);
    const wornNow = wornLately(wornRows.map((r) => r.designSpec)); const wornLooks = wornNow.looks; const wornReels = wornNow.reels; const wornBoards = wornNow.boards; const wornMarks = await wornMarksOf(this.db, tenantId); // rt763: as far back as the library is long
    // rt361: the salon's own colour and link for the designed version.
    const brandRow: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } }).catch(() => null);
    const accent = String((brandRow?.branding as { accentColor?: unknown } | null)?.accentColor ?? '');
    const link = printedLink(shop.bookingUrl);
    let planned = 0;
    for (const [i, p] of plan.posts.entries()) {
      const { caption, headline, story } = await this.writeCaption(tenantId, info, p, shop, recent, lang, (style as { voice?: string }).voice);
      recent.unshift(caption);
      const lead = byId.get(p.assetIds[0]);
      const spec = designSpecFor(p, i, {
        shop: { id: tenantId, looks: wornLooks, reels: wornReels },
        headline: inLanguage(headline, lang, fallbackHeadline(p.category, lang, info.industry), info.name), lang, accent, salon: info.name, link, music: settings.music, voice: settings.voice,
        style, framing: lead ? cleanFraming(lead.framing) : null,
      });
      // rt640: a reel made by the automatic poster shows its story on screen too (the lines came with its caption)
      if (spec.kind === 'reel' && story) (spec as { story?: unknown }).story = story;
      // rt762: and wears the template made for what it shows, when it has what the template needs
      if (spec.kind === 'reel') { const tpl = videoTemplateFor({ trade: style.key, sources: spec.assetIds.length, headline: spec.headline, story, shopId: tenantId, turn: i, category: p.category, worn: wornMarks }); Object.assign(spec, { tv: 4, len: reelLength({ story, category: p.category }), ...(tpl ? { tpl } : {}) }); wornMarks.unshift(tpl ? tplMark(tpl) : String((spec as { reel?: string }).reel ?? '')); }
      // rt621: the next post of this run must not be offered what this one was
      const made = spec as { reel?: string; options?: { recipe?: string }[]; boardTurn?: number };
      if (spec.kind === 'reel') { if (made.reel) wornReels.unshift(made.reel); if (Number.isInteger(made.boardTurn)) wornBoards.unshift(Number(made.boardTurn)); } else for (const o of made.options ?? []) if (o.recipe) wornLooks.unshift(o.recipe);
      // rt601: no national flag in a caption, whoever wrote it
      const message = stripFlags(kit.starter ? `${caption}\n${kit.starter.startsWith('\n') ? '' : '\n'}${kit.starter}`.replace(/\n{3,}/g, '\n\n') : caption);
      // Until the designed version is drawn, a reel carries its first clip (several raw clips are not a reel).
      const media = (p.kind === 'video' ? p.assetIds.slice(0, 1) : p.assetIds).map((id) => byId.get(id)).filter(Boolean)
        // rt373: a clip left on the salon's Drive cannot be fetched by Facebook — until it is designed, the post carries its still
        .map((a: Row) => (isDriveRef(a.url) ? (a.posterUrl ? { url: a.posterUrl, kind: 'image' } : null) : { url: a.url, kind: a.mediaType === 'video' ? 'video' : 'image' }))
        .filter(Boolean);
      const auto = settings.mode === 'auto';
      // Claim the items first: if another API instance took any of them meanwhile, skip this post.
      const claimed = await this.db.autopilotAsset.updateMany({ where: { tenantId, id: { in: p.assetIds }, status: 'ready' }, data: { status: 'used', usedAt: new Date() } });
      if (claimed.count < p.assetIds.length) {
        if (claimed.count) await this.db.autopilotAsset.updateMany({ where: { tenantId, id: { in: p.assetIds }, status: 'used', postId: null }, data: { status: 'ready', usedAt: null } });
        continue;
      }
      const post: Row = await this.db.scheduledPost.create({
        data: {
          tenantId, channels, message, media, scheduledAt: p.slot.at, status: 'scheduled', stage: 'ready',
          autopilot: true, assetIds: p.assetIds, createdByName: 'Lumio tự động',
          approvedAt: auto ? new Date() : null, approvedByName: auto ? 'Tự làm hết (máy tự duyệt)' : null,
          reviewRequestedAt: auto ? null : new Date(),
          qaState: qa[i] ? 'pending' : null,
          designState: 'todo', designSpec: spec as never,
        },
      });
      await this.db.autopilotAsset.updateMany({ where: { tenantId, id: { in: p.assetIds } }, data: { postId: post.id } });
      planned += 1;
    }
    // The owner's heads-up: new posts wait for a yes (weekly mode only; full auto needs nothing from them).
    if (planned && settings.mode === 'review' && this.push) {
      const msg = weekReadyPush(planned, lang);
      const owners: Row[] = await this.db.user.findMany({ where: { tenantId, isActive: true, role: 'SALON_ADMIN' }, select: { id: true } }).catch(() => []);
      if (msg && owners.length) {
        await this.push.sendToTenant(tenantId, { ...msg, url: '/salon/office/autopilot', tag: `autopilot-${dayKeyTz(now, info.tz)}` }, { onlyUserIds: owners.map((o) => o.id) }).catch(() => undefined);
      }
    }
    await this.audit.log({ tenantId, userId: null, action: 'autopilot.planned', resourceType: 'scheduled_post', metadata: { planned, short: plan.short, mode: settings.mode } });
    return { planned, short: plan.short };
  }

  /** rt518: the knobs this salon's own samples taught (its brain row only). */
  private async houseKnobs(tenantId: string) {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BRAIN_KEY } } }).catch(() => null);
    return brainKnobs(readBrain(row?.value ?? null));
  }

  /** The caption, marked by the machine itself: up to two tries, then a plain true one. */
  private async writeCaption(
    tenantId: string, info: { name: string; market: string; restaurant: boolean; city: string; tz: string; industry?: string },
    p: PlannedPost, shop: Parameters<typeof checkPost>[1], recent: string[], lang: 'vi' | 'en' | 'fr', voice?: string,
  ): Promise<{ caption: string; headline: string | null; story: ReelStory | null }> {
    const fallback = { caption: fallbackCaption(info.name, p.category, p.subjects, lang), headline: null, story: null };
    // rt640: a reel's request also asks for the lines shown on screen — its steps when the clip is of work being done, else the details in view
    const kind: StoryKind | null = p.kind === 'video' || p.kind === 'slideshow' ? (p.category === 'process' ? 'steps' : 'detail') : null;
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return fallback;
    const month = new Date(p.slot.at).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: info.tz }); // rt745: the year too, as rt701 did for the plan's posts
    const ask = [
      `Business: ${info.name}${info.city ? ` in ${info.city}` : ''} — ${styleFor(info.industry ?? '').brief}`,
      "Use this trade's own vocabulary; never words that belong to another trade (no nails for a restaurant, no dishes for a salon).",
      ...(voice ? [`This business's own writing voice, learned from its samples (follow it): ${voice}`] : []),
      `Post type: ${p.kind === 'video' ? 'a short vertical video (Reel)' : p.kind === 'carousel' ? `a carousel of ${p.assetIds.length} photos` : 'one photo'}.`,
      `What it shows: ${p.subjects.join('; ') || CATEGORY_LABEL[p.category as keyof typeof CATEGORY_LABEL] || 'the business'}.`,
      `Posting month: ${month}. If a year is named, it is this one.`,
      `Write the caption in ${lang === 'vi' ? 'Vietnamese' : lang === 'fr' ? 'Canadian French (Quebec)' : 'English'}: 2–4 short sentences, warm and specific to what is shown, one or two emoji at most,`,
      nameNote(lang),
      'end with an invitation to book online. NO hashtags, NO phone numbers, NO links, NO prices, NO offers or discounts,',
      'NO opening hours — the post footer adds contact details. Never invent facts.',
      'Reply in this shape only: first line a 2–5 word headline for the picture (same language, no emoji, no numbers), then a blank line, then the caption.',
      ...(kind ? [storyAsk(kind)] : []),
    ].join('\n');
    let lastProblems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const out = await llmChat({
        system: 'You write social media captions for one small local business. Plain text only.',
        messages: [{ role: 'user', content: attempt === 0 ? ask : `${ask}\n\nYour last try failed these checks: ${lastProblems.join(' ')} Write a different caption.` }],
        max_tokens: kind ? 380 : 300,
        timeoutMs: 25_000,
      });
      this.usage?.record({
        feature: 'autopilot', tenantId,
        model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
        input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
      });
      const cut = splitScenes(fixYears(textOf(out), p.slot.at), kind);
      const split = splitHeadline(cut.body);
      const text = split.caption.replace(/^["“]|["”]$/g, '').trim();
      if (!text) continue;
      const findings = checkPost(`${split.headline ?? ''}\n${text}`, shop).findings.length;
      lastProblems = captionProblems(text, findings, recent);
      // rt614: one language per post, and the shop's — a caption or headline that drifts into another language is written again
      if (wrongLanguage(`${split.headline ?? ''}\n${text}`, lang, info.name)) lastProblems.push(`Write ONLY in ${LANG_NAME[lang].en} — not one sentence in another language.`);
      if (!lastProblems.length) {
        const lines = kind && cut.lines.length && !wrongLanguage(cut.lines.join('. '), lang, info.name) && !checkPost(cut.lines.join('. '), shop).findings.length ? cut.lines : [];
        return { caption: text, headline: split.headline, story: kind && lines.length >= 2 ? { kind, lines } : null };
      }
    }
    return fallback;
  }

  // ------------------------------------------------------------------ design (rt361)

  /**
   * Posts still waiting for their designed version, soonest first. The page
   * that asks draws them (canvas) and sends each back with designDone. Only
   * posts at least 20 minutes away, so nothing changes under a post going out.
   */
  async designTodo(user: AuthenticatedUser, onlyId?: string) {
    const tenantId = this.scope(user);
    // rt605: `onlyId` = the one post somebody just asked to be designed again, drawn in their own browser
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, ...(onlyId ? { id: String(onlyId) } : {}), designState: 'todo', status: { in: ['draft', 'scheduled'] }, scheduledAt: { gt: new Date(Date.now() + 20 * 60 * 1000) } },
      orderBy: { scheduledAt: 'asc' }, take: 6, select: { id: true, designSpec: true, media: true, channels: true, scheduledAt: true, updatedAt: true },
    }).catch(() => []);
    const ids = [...new Set(rows.flatMap((r) => ((r.designSpec as { assetIds?: string[] } | null)?.assetIds ?? [])))];
    const assets: Row[] = ids.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, mediaType: true, durationSec: true, transcript: true, url: true, framing: true } }).catch(() => []) : [];
    // rt654: the shop's logo rides with its queue, so whichever browser draws the cover can lay the seal
    const logo = rows.some((r) => (r.designSpec as { kind?: string } | null)?.kind === 'photo') ? await this.logoData(tenantId) : null;
    // rt707: each spec leaves here with its `tune`, so the page can turn its made music and its sounds by it
    const tracks = new Map<string, { id: string; name: string } | null>(); const tuned = new Map<string, Record<string, unknown>>();
    for (const r of rows) { const s = { ...((r.designSpec ?? {}) as Record<string, unknown>) }; tracks.set(String(r.id), await this.trackFor(r, s, tenantId)); tuned.set(String(r.id), s); }
    return {
      items: rows.map((r) => {
        const spec = withCompose(tuned.get(String(r.id)) ?? {}, String(r.id));
        const want = ((spec.assetIds as string[] | undefined) ?? []);
        const mine = want.map((id) => assets.find((a) => a.id === id)).filter(Boolean) as Row[];
        return { id: r.id, spec, logo, track: tracks.get(String(r.id)) ?? null, want: this.partsWanted(r, spec, mine), assets: mine.map((a: Row) => ({ id: a.id, mediaType: a.mediaType, durationSec: a.durationSec ?? null, words: wordsOf(a.transcript), focus: focusOf(a.framing), look: lookOf(a.framing) })) };
      // rt653: the albums (words; before/after) are the API's to draw — a browser would draw an ordinary cover from the "before" photo
      }).filter((x) => x.assets.length && !(x.spec as Record<string, unknown>).ba && !(x.spec as Record<string, unknown>).text),
    };
  }

  /**
   * The bytes of one of the salon's own bin items, from our own origin — so
   * the browser can draw it on a canvas and export the result (a file fetched
   * straight from the media host would taint the canvas). Tenant-fenced.
   */
  async assetBytes(user: AuthenticatedUser, id: string): Promise<{ stream: Readable; type: string; length: number | null }> {
    const tenantId = this.scope(user);
    return this.bytesOf({ id: String(id ?? ''), tenantId });
  }

  /**
   * rt362: streamed, never held whole in memory — a 120 MB clip read into a
   * Buffer for each of a few reels at once is how an API instance runs out of RAM.
   */
  private async bytesOf(where: Record<string, unknown>): Promise<{ stream: Readable; type: string; length: number | null }> {
    const a: Row = await this.db.autopilotAsset.findFirst({ where, select: { url: true, mediaType: true, purgedAt: true } });
    if (!a || a.purgedAt || !HTTPS.test(String(a.url))) throw new NotFoundException('Không tìm thấy ảnh/video.');
    // rt373: a big clip left on the salon's Drive is streamed from there with Lumio's token.
    const fromDrive = isDriveRef(a.url);
    const res = fromDrive
      ? await driveStream(a.url).catch(() => null)
      : await fetch(a.url, { signal: AbortSignal.timeout(120_000), redirect: 'follow' }).catch(() => null);
    if (!res || !res.ok || !res.body) throw new NotFoundException('Không tải được file từ kho.');
    const len = Number(res.headers.get('content-length'));
    if (len > (fromDrive ? DRIVE_REF_MAX : 130_000_000)) throw new BadRequestException('File quá lớn.');
    const type = res.headers.get('content-type') || (a.mediaType === 'video' ? 'video/mp4' : 'image/jpeg');
    return {
      stream: Readable.fromWeb(res.body as never),
      type: /^(image|video)\//.test(type) ? type : 'application/octet-stream',
      length: Number.isFinite(len) && len > 0 ? len : null,
    };
  }

  /**
   * rt654 — THE SHOP'S OWN LOGO, for the seal on its designed pictures. Read from that shop's branding (the logo it set
   * in Cài đặt), fetched once and kept for six hours; only an https PNG, JPEG or WebP of at most 600 KB is taken — an
   * SVG or anything larger is simply no seal. Keyed by tenant: one shop's logo is never handed to another's picture.
   */
  private logos = new Map<string, { at: number; buf: Buffer | null; type: string }>();
  private async logoOf(tenantId: string): Promise<{ buf: Buffer; type: string } | null> {
    const hit = this.logos.get(tenantId);
    if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.buf ? { buf: hit.buf, type: hit.type } : null;
    let buf: Buffer | null = null; let type = '';
    try {
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } });
      const url = String((t?.branding as { logoUrl?: unknown } | null)?.logoUrl ?? '');
      if (HTTPS.test(url)) {
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'follow' });
        type = String(res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (res.ok && /^image\/(png|jpeg|webp)$/.test(type)) { const b = Buffer.from(await res.arrayBuffer()); if (b.length > 0 && b.length <= 600_000) buf = b; }
      }
    } catch { buf = null; }
    this.logos.set(tenantId, { at: Date.now(), buf, type });
    return buf ? { buf, type } : null;
  }
  /**
   * rt655/rt707: the library track for one video in the queue — right for its subject and the one this shop has gone
   * longest without (MusicLibraryService.tuneFor). `spec` is given its `tune`, which the drawing page also turns its
   * made music and its sounds by. null → the machine-made music: chosen for this turn, or music is off for the post.
   */
  private async trackFor(post: Row, spec: Record<string, unknown>, tenantId: string): Promise<{ id: string; name: string } | null> {
    if (spec.kind !== 'reel' || spec.music === false || !this.music) return null;
    const seed = Number.isFinite(Number(spec.vary)) ? Number(spec.vary) : [...String(post.id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
    const tune = await this.music.tuneFor(post, tenantId, spec, seed).catch(() => null);
    if (!tune) return null;
    if (spec.tune !== tune) await this.music.keepTune(post, tenantId, tune);
    spec.tune = tune;
    return tune.id === 'made' ? null : { id: tune.id, name: tune.name ?? '' };
  }

  /** The same, as a data: address a browser can draw without asking anyone. */
  private async logoData(tenantId: string): Promise<string | null> {
    const l = await this.logoOf(tenantId).catch(() => null);
    return l ? `data:${l.type};base64,${l.buf.toString('base64')}` : null;
  }

  /** The drawn version, uploaded: it becomes what the post carries. */
  async designDone(user: AuthenticatedUser, postId: string, body: { url?: unknown; skip?: unknown; opt?: unknown; slide?: unknown; size?: unknown; cut?: unknown }) {
    const tenantId = this.scope(user);
    const p: Row = await this.db.scheduledPost.findFirst({
      where: { id: String(postId ?? ''), tenantId, designState: 'todo', status: { in: ['draft', 'scheduled'] } },
      select: { id: true, media: true, designSpec: true },
    });
    if (!p) throw new NotFoundException('Bài không còn chờ thiết kế.');
    if (body?.skip === true) {
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId }, data: { designState: 'skipped' } });
      return { ok: true };
    }
    const url = String(body?.url ?? '');
    if (!HTTPS.test(url)) throw new BadRequestException('Thiếu file đã thiết kế.');
    const part = partOf(body);
    await this.applyDesigned({ ...p, tenantId }, url, Number(body?.opt), part);
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: p.id, metadata: { kind: (p.designSpec as { kind?: string } | null)?.kind === 'reel' ? 'reel' : 'photo', ...part } });
    return { ok: true };
  }

  /**
   * rt590: the drawn file goes on the post. A post with template options gets
   * one file per option (`opt`); it is done when all are drawn, and carries
   * the first until the team picks another. A photo post keeps its other slides.
   */
  private async applyDesigned(p: Row, url: string, opt: number, part: { slide?: number; size?: SizeKey; cut?: string } = {}) {
    const spec = (p.designSpec ?? {}) as { kind?: string; options?: unknown[]; rendered?: (string | null)[] };
    const reel = spec.kind === 'reel';
    const old = Array.isArray(p.media) ? (p.media as { url: string; kind: string }[]) : [];
    // rt596: an album picture cut to the cover's shape, or the cover drawn again for another network.
    // Both arrive BEFORE the cover itself, while the post is still waiting; neither finishes it.
    if (part.slide !== undefined) {
      const media = reel ? null : withSlide(old, part.slide, url);
      if (!media) throw new BadRequestException('Ảnh này không thuộc album của bài.');
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId: p.tenantId, designState: 'todo' }, data: { media } });
      return;
    }
    if (part.size) {
      if (reel) throw new BadRequestException('Bài video không có bản ảnh ngang.');
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId: p.tenantId, designState: 'todo' }, data: { designSpec: withSized(spec, part.size, Number.isInteger(opt) ? opt : 0, url) as never } });
      return;
    }
    const n = Array.isArray(spec.options) ? spec.options.length : 0;
    if (n > 1 && Number.isInteger(opt) && opt >= 0 && opt < n) {
      const rendered = Array.from({ length: n }, (_, i) => (Array.isArray(spec.rendered) ? spec.rendered[i] ?? null : null));
      rendered[opt] = url;
      const all = rendered.every(Boolean);
      const first = rendered.find(Boolean) as string;
      // rt698: a post whose detail was corrected keeps the look it wore (its pin) — the correction must not come back as another design
      const pin = pinOf(spec, n); const keep = pin ?? 0;
      await this.db.scheduledPost.updateMany({
        where: { id: p.id, tenantId: p.tenantId, designState: 'todo' },
        data: { designSpec: { ...spec, rendered, chosen: keep } as never, ...(all ? { designState: 'done', media: [{ url: rendered[keep] ?? first, kind: 'image' }, ...old.slice(1)] } : {}) },
      });
      // rt609: every look is drawn — a second look, once, picks the best (the post already carries the first, so nothing waits on this)
      if (all && pin === null) void this.judgeLooks(String(p.tenantId), String(p.id)).catch((e) => this.log.warn(`judge ${p.id}: ${e instanceof Error ? e.message : e}`));
      return;
    }
    const media = reel ? [{ url, kind: 'video' }] : [{ url, kind: 'image' }, ...old.slice(1)];
    // rt596: the cover's address is kept, so the wide version drawn for it is used only while this cover stands
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId: p.tenantId, designState: 'todo' }, data: { media, designState: 'done', designSpec: (reel ? { ...spec, cut: part.cut ?? 'plain' } : { ...spec, cover: url }) as never } });
  }

  // ------------------------------------------------------------------ the API draws (rt612)

  /** undefined = not tried yet; null = cannot draw here (the reason was logged once). A test hands one in. */
  private drawer: Drawer | null | undefined;
  private drawFails = new Map<string, number>();
  private drawing = false;
  /** rt613: what the server drawing has done since this instance started — shown on the designer-machine page */
  private drawLog: { why: string | null; lastRunAt: string | null; drawn: number; lastDrawnAt: string | null; lastError: string | null } = { why: null, lastRunAt: null, drawn: 0, lastDrawnAt: null, lastError: null };

  /** The drawer, loaded once; null where this API cannot draw (the reason is kept for the status). */
  getDrawer(): Drawer | null {
    if (this.drawer === undefined) this.drawer = loadDrawer((m) => { this.drawLog.why = m; this.log.log(m); });
    return this.drawer;
  }

  /** rt613: can this API draw, and what has it drawn — platform staff only (the controller says who). No salon data. */
  drawStatus() {
    const d = this.getDrawer();
    return { canDraw: !!d && !!this.uploads, why: d ? (this.uploads ? null : 'chưa cấu hình nơi lưu file') : this.drawLog.why ?? 'không nạp được phần vẽ', lastRunAt: this.drawLog.lastRunAt, drawn: this.drawLog.drawn, lastDrawnAt: this.drawLog.lastDrawnAt, lastError: this.drawLog.lastError, everyMinutes: 5, waitMinutes: SERVER_WAIT_MS / 60_000 };
  }

  /**
   * rt612 — the API draws the waiting photo posts itself, so a post gets its
   * design even when nobody has a browser open. Only posts every look of which
   * is a recipe; only after a browser has had SERVER_WAIT_MS to do it; a few a
   * run, one at a time (memory); a post that fails twice is left to the
   * browsers. Each file is stored in the post's OWN salon folder and put on
   * the post through the same door the designer machine uses. No AI here —
   * the one second look per drawing follows by itself (rt609).
   */
  async serverDraw(limit = 2, now = new Date()): Promise<number> {
    if (this.drawing || !this.uploads) return 0;
    if (this.uploads.isFull?.()) return 0; // rt744: nowhere to put a drawing — the posts wait as they are, and none is counted as failed
    const drawer = this.getDrawer();
    if (!drawer) return 0;
    this.drawing = true; let done = 0; this.drawLog.lastRunAt = now.toISOString();
    try {
      const rows: Row[] = await this.db.scheduledPost.findMany({
        where: { designState: 'todo', status: { in: ['draft', 'scheduled'] }, scheduledAt: { gt: new Date(now.getTime() + 20 * 60 * 1000) }, updatedAt: { lt: new Date(now.getTime() - SERVER_WAIT_MS) } },
        orderBy: { scheduledAt: 'asc' }, take: 8, select: { id: true, tenantId: true, designSpec: true, media: true, channels: true },
      }).catch(() => []);
      for (const r of rows) {
        if (done >= limit) break;
        if ((this.drawFails.get(String(r.id)) ?? 0) >= 2) continue;
        try { if (await this.serverDrawOne(drawer, r)) { done += 1; this.drawLog.drawn += 1; this.drawLog.lastDrawnAt = new Date().toISOString(); } }
        catch (e) { this.drawFails.set(String(r.id), (this.drawFails.get(String(r.id)) ?? 0) + 1); this.drawLog.lastError = String(e instanceof Error ? e.message : e).slice(0, 160); this.log.warn(`server draw ${r.id}: ${this.drawLog.lastError}`); }
      }
    } finally { this.drawing = false; }
    return done;
  }

  private async serverDrawOne(drawer: Drawer, r: Row): Promise<boolean> {
    const tenantId = String(r.tenantId);
    const spec = (r.designSpec ?? {}) as Record<string, unknown>;
    const want = Array.isArray(spec.assetIds) ? (spec.assetIds as string[]) : [];
    // the post's own photos, from its own salon only
    const assets: Row[] = want.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: want } }, select: { id: true, mediaType: true, url: true, framing: true } }).catch(() => []) : [];
    const photos = want.map((id) => assets.find((a) => a.id === id)).filter((a): a is Row => !!a && a.mediaType !== 'video');
    // rt651: an album made of words has no photo to fetch — every sheet is drawn here and the post is finished in one write
    const album = cleanAlbum(spec.text);
    if (album && !want.length) {
      if (!drawer.textAlbum) return false;
      const accent = /^#[0-9a-f]{6}$/i.test(String(spec.accent)) ? String(spec.accent) : '#5B3FD9';
      const sheets = await drawer.textAlbum(album as unknown as Record<string, unknown>, { salon: String(spec.salon ?? ''), accent, sig: spec.sig as { voice?: string; paper?: string } | undefined, industry: typeof spec.industry === 'string' ? spec.industry : undefined });
      const urls: string[] = [];
      for (const [i, buf] of sheets.entries()) urls.push((await this.uploads!.uploadFile(tenantId, { buffer: buf, mimetype: 'image/jpeg', originalname: `album-${i + 1}.jpg` })).url);
      // only while it is still waiting: a person may have put their own picture on the post meanwhile
      const done = await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId, designState: 'todo', status: { in: ['draft', 'scheduled'] } }, data: { media: urls.map((url) => ({ url, kind: 'image' })) as never, designState: 'done', designSpec: { ...spec, cover: urls[0] } as never } });
      if (!done?.count) throw new Error('no longer waiting');
      await this.audit.log({ tenantId, userId: null, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: String(r.id), metadata: { kind: 'text_album', by: 'server', sheets: urls.length } }).catch(() => undefined);
      return true;
    }
    // rt653: the before/after album — the shop's own two photos (its own rows only, read above), three sheets, one write
    const ba = cleanBeforeAfter(spec.ba);
    if (ba) {
      if (!drawer.beforeAfter || photos.length < 2) return false;
      const two: Buffer[] = [];
      for (const a of photos.slice(0, 2)) {
        const b = await this.bytesOf({ id: String(a.id), tenantId });
        const parts: Buffer[] = []; let size = 0;
        for await (const c of b.stream) { size += (c as Buffer).length; if (size > 30_000_000) throw new Error('photo too large'); parts.push(c as Buffer); }
        two.push(Buffer.concat(parts));
      }
      const accent = /^#[0-9a-f]{6}$/i.test(String(spec.accent)) ? String(spec.accent) : '#5B3FD9';
      const sheets = await drawer.beforeAfter(ba as unknown as Record<string, unknown>, { salon: String(spec.salon ?? ''), accent, sig: spec.sig as { voice?: string; paper?: string } | undefined, industry: typeof spec.industry === 'string' ? spec.industry : undefined }, two[0], two[1]);
      const urls: string[] = [];
      // rt654: the sheet that shows the shop's work carries the shop's seal
      const mark = drawer.seal ? await this.logoOf(tenantId).catch(() => null) : null;
      if (mark && drawer.seal && sheets[1]) sheets[1] = await drawer.seal(sheets[1], mark.buf).catch(() => sheets[1]);
      for (const [i, buf] of sheets.entries()) urls.push((await this.uploads!.uploadFile(tenantId, { buffer: buf, mimetype: 'image/jpeg', originalname: `before-after-${i + 1}.jpg` })).url);
      const done = await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId, designState: 'todo', status: { in: ['draft', 'scheduled'] } }, data: { media: urls.map((url) => ({ url, kind: 'image' })) as never, designState: 'done', designSpec: { ...spec, cover: urls[0] } as never } });
      if (!done?.count) throw new Error('no longer waiting');
      await this.audit.log({ tenantId, userId: null, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: String(r.id), metadata: { kind: 'before_after_album', by: 'server', sheets: urls.length } }).catch(() => undefined);
      return true;
    }
    const looks = serverLooks(spec, photos.length, drawer.has);
    if (!looks) return false;
    // rt767: the product's place in each photo, asked now for a photo that was never looked at (kept on the file, so once)
    const seen = await this.looks?.photos(tenantId, photos).catch(() => null); if (seen) for (const a of photos) a.framing = seen.get(String(a.id)) ?? a.framing;
    const bufs: Buffer[] = [];
    for (const a of photos.slice(0, 6)) {
      const b = await this.bytesOf({ id: String(a.id), tenantId });
      const parts: Buffer[] = []; let size = 0;
      for await (const c of b.stream) { size += (c as Buffer).length; if (size > 30_000_000) throw new Error('photo too large'); parts.push(c as Buffer); }
      bufs.push(Buffer.concat(parts));
    }
    const words = { headline: String(spec.headline ?? ''), sub: String(spec.sub ?? ''), salon: String(spec.salon ?? ''), link: String(spec.link ?? ''), accent: /^#[0-9a-f]{6}$/i.test(String(spec.accent)) ? String(spec.accent) : '#5B3FD9', focus: Array.isArray(spec.focus) ? spec.focus as [number, number] : undefined, occasion: typeof spec.occasion === 'string' ? spec.occasion : undefined, sig: spec.sig as { voice?: string; paper?: string } | undefined, lang: typeof spec.lang === 'string' ? spec.lang : undefined, subjects: photos.map((a) => lookOf(a.framing).subject), foci: photos.map((a) => pointOf(a.framing)) };
    // rt654: the shop's seal on every cover the API draws (never on an album's inner pictures); a logo that cannot be laid is no seal
    const mark = drawer.seal ? await this.logoOf(tenantId).catch(() => null) : null;
    const put = async (raw: Buffer, name: string, opt: number, part: { size?: SizeKey; slide?: number }) => {
      const buf = mark && drawer.seal && part.slide === undefined ? await drawer.seal(raw, mark.buf).catch(() => raw) : raw;
      const up = await this.uploads!.uploadFile(tenantId, { buffer: buf, mimetype: 'image/jpeg', originalname: name });
      // read again each time: every file adds to what the post has, and a person may have taken the post back meanwhile
      const p: Row = await this.db.scheduledPost.findFirst({ where: { id: r.id, tenantId, designState: 'todo', status: { in: ['draft', 'scheduled'] } }, select: { id: true, tenantId: true, media: true, designSpec: true } });
      if (!p) throw new Error('no longer waiting');
      await this.applyDesigned(p, up.url, opt, part);
    };
    const parts = this.partsWanted(r, spec, photos);
    // rt613: the album's other pictures, cut to the cover's shape; one that cannot be cut keeps its original
    for (const s of parts.slides) {
      const at = photos.findIndex((a) => String(a.id) === s.asset);
      if (at < 0 || at >= bufs.length) continue;
      try { await put(await drawer.slide(bufs[at], s.focus, words.salon), `slide-${s.at + 1}.jpg`, NaN, { slide: s.at }); } catch (e) { if (e instanceof Error && e.message === 'no longer waiting') throw e; }
    }
    // then the wide covers, as the browsers do: the cover that completes the set is what finishes the post
    if (parts.sizes.includes('wide' as SizeKey)) for (const [i, key] of looks.entries()) await put(await drawer.draw(key, 'wide', bufs, words), `wide-${i + 1}.jpg`, i, { size: 'wide' as SizeKey });
    for (const [i, key] of looks.entries()) await put(await drawer.draw(key, 'feed', bufs, words), `cover-${i + 1}.jpg`, i, {});
    await this.audit.log({ tenantId, userId: null, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: String(r.id), metadata: { kind: 'photo', by: 'server', looks: looks.map((l: Look) => (typeof l === 'string' ? l : String(l.key))) } }).catch(() => undefined);
    return true;
  }

  /**
   * rt721 — every post of two to six pictures, whoever made them. The machine's own is set again from its look
   * (layAlbum); any other (pictures the staff put up, a designer's artwork, a cover swapped by hand) goes through
   * handAlbum, so words are never cut there either. Null: the post's own pictures go as they are.
   */
  async facebookAlbum(post: { tenantId: string; media: unknown; designSpec?: unknown }): Promise<(Buffer | string)[] | null> {
    const laid = await this.layAlbum(post).catch(() => null);
    return laid ?? this.handAlbum(post);
  }

  /**
   * rt721 — PICTURES PUT ON A POST BY HAND. Plain photos have nothing to lose in a grid and open whole, so they go as
   * they are. As soon as one carries words, all go as squares, which the grids of 2, 4, 5 and 6 show uncut: one with
   * words keeps every pixel and its background is carried on, a plain photo is cut around its middle. Three have no
   * safe grid, so a closer view of one of them, where it has no words, makes the fourth; with words all over the three
   * nothing can be done here and the person approving is told. One alone, a little taller than the feed shows (4:5),
   * is carried on at its sides. Reads only this post's own pictures; stores nothing.
   */
  private async handAlbum(post: { media: unknown; designSpec?: unknown }): Promise<Buffer[] | null> {
    const drawer = this.getDrawer(); const media = (Array.isArray(post.media) ? post.media : []) as { url: string; kind: string }[];
    if (!drawer?.hasWords || !drawer.cut || !drawer.square || media.length < 1 || media.length > 6 || media.some((m) => m?.kind !== 'image')) return null;
    if (media.length === 1) {
      if (!drawer.shorten || (post.designSpec as { cover?: unknown } | null)?.cover === media[0].url) return null; // the machine's own is 4:5 already
      const b = await fetchPicture(media[0].url); const made = b && await drawer.shorten(b);
      return made && await drawer.hasWords(b) ? [made] : null;
    }
    const got: { b: Buffer; words: boolean }[] = [];
    for (const m of media) { const b = await fetchPicture(m.url); if (!b) return null; got.push({ b, words: await drawer.hasWords(b) }); }
    if (got.every((g) => !g.words)) return null;
    let close: Buffer | null = null;
    if (got.length === 3) for (const g of [...got.filter((x) => !x.words), ...got.filter((x) => x.words).reverse()]) { const c = await drawer.cut(g.b, 1.5); if (!(await drawer.hasWords(c))) { close = c; break; } }
    if (got.length === 3 && !close) return null;
    const out: Buffer[] = []; for (const g of got) out.push(g.words ? await drawer.square(g.b) : await drawer.cut(g.b));
    if (close) out.push(close);
    return out;
  }

  /**
   * rt719/rt720 — ONE POST'S PICTURES FOR FACEBOOK, as it is sent, in a form its grid does not cut.
   *
   * How many it shows was chosen by its subject (picture-count.ts, kept on the post as `fb`; a post made before that
   * has none and three photos make four). The look the post carries is set again on a square page — or, for three, on
   * a tall one whose words stand where both of Facebook's three-photo grids show them — followed by its own photos
   * cut square around their subject; from four on, the cover's own photo without words is one of them. An album of
   * words is four squares; a before/after gives each of its photos a square. A picture someone put on the post by hand
   * is sent as it is (its address, not a file). Null: nothing to lay out (one picture, or not the machine's post).
   * Only this salon's own files are read; nothing is stored and no AI is asked.
   */
  private async layAlbum(post: { tenantId: string; media: unknown; designSpec?: unknown }): Promise<(Buffer | string)[] | null> {
    const drawer = this.getDrawer(); const spec = (post.designSpec ?? {}) as Record<string, unknown>; const tenantId = String(post.tenantId);
    const media = (Array.isArray(post.media) ? post.media : []) as { url: string; kind: string }[];
    if (!drawer || spec.kind !== 'photo' || media.length < 2 || media.length > 6 || media.some((m) => m?.kind !== 'image')) return null;
    const accent = /^#[0-9a-f]{6}$/i.test(String(spec.accent)) ? String(spec.accent) : '#5B3FD9';
    const signed = { salon: String(spec.salon ?? ''), accent, sig: spec.sig as { voice?: string; paper?: string } | undefined };
    const albumWords = { ...signed, industry: typeof spec.industry === 'string' ? spec.industry : undefined };
    const seal = async (b: Buffer) => { const mark = drawer.seal ? await this.logoOf(tenantId).catch(() => null) : null; return mark && drawer.seal ? drawer.seal(b, mark.buf).catch(() => b) : b; };
    const want = Array.isArray(spec.assetIds) ? (spec.assetIds as string[]).map(String) : [];
    const mine = spec.cover === media[0].url; // the machine's own first sheet is still on the post
    const album = cleanAlbum(spec.text);
    if (album && !want.length) {
      if (!drawer.textAlbum || !mine || media.length !== 4) return null;
      const sheets = await drawer.textAlbum(album as unknown as Record<string, unknown>, albumWords, 'square');
      return sheets.length === 4 ? sheets : null;
    }
    const assets: Row[] = want.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: want } }, select: { id: true, mediaType: true, url: true, framing: true } }).catch(() => []) : [];
    const photos = want.map((id) => assets.find((a) => String(a.id) === id)).filter((a): a is Row => !!a && a.mediaType !== 'video');
    const read = async (a: Row): Promise<Buffer> => {
      const b = await this.bytesOf({ id: String(a.id), tenantId }); const parts: Buffer[] = []; let size = 0;
      for await (const c of b.stream) { size += (c as Buffer).length; if (size > 30_000_000) throw new Error('photo too large'); parts.push(c as Buffer); }
      return Buffer.concat(parts);
    };
    const putRight = async (b: Buffer) => (drawer.fix ? drawer.fix(b).catch(() => b) : b);
    const ba = cleanBeforeAfter(spec.ba);
    if (ba) {
      if (!drawer.beforeAfter || !mine || media.length !== 3 || photos.length < 2) return null;
      const sheets = await drawer.beforeAfter(ba as unknown as Record<string, unknown>, albumWords, await read(photos[0]), await read(photos[1]), 'square');
      if (sheets.length !== 4) return null;
      sheets[2] = await seal(sheets[2]); return sheets;
    }
    if (photos.length !== media.length || !drawer.recut) return null;
    // which of the drawn looks the post carries now; none of them → its cover was put there by a person
    const rendered = Array.isArray(spec.rendered) ? (spec.rendered as unknown[]) : [];
    const at = rendered.length > 1 ? rendered.indexOf(media[0].url) : mine || rendered[0] === media[0].url ? 0 : -1;
    const o = at >= 0 && Array.isArray(spec.options) ? (spec.options as { recipe?: unknown; template?: unknown; data?: unknown }[])[at] : undefined;
    const look: Look | null = !o || o.template || typeof o.recipe !== 'string' ? null : o.data && typeof o.data === 'object' ? (o.data as Record<string, unknown>) : o.recipe;
    // a cover the machine made from a designer's template (or an older layout) cannot be laid out again: it is squared as it is
    if (at < 0 || !photos.length || (!look && !drawer.square) || (look && !drawer.has(look, photos.length))) return null;
    // a browser draws from the photo put right, the API from the photo as shot (rt612): each picture is cut from whichever
    // the post shows now, so what goes to Facebook has the colours that were approved
    const shot: Buffer[] = []; const bufs: Buffer[] = []; for (const a of photos) { const b = await read(a); shot.push(b); bufs.push(await putRight(b)); }
    const words = { ...signed, headline: String(spec.headline ?? ''), sub: String(spec.sub ?? ''), link: String(spec.link ?? ''), focus: Array.isArray(spec.focus) ? spec.focus as [number, number] : undefined, occasion: typeof spec.occasion === 'string' ? spec.occasion : undefined, lang: typeof spec.lang === 'string' ? spec.lang : undefined, subjects: photos.map((a) => lookOf(a.framing).subject), foci: photos.map((a) => pointOf(a.framing)) };
    // three needs a cover that fills a tall page; any other goes as four squares, from the same three photos
    const chosen = countOf(spec, media.length) ?? media.length; let n = chosen === 3 && !(look && drawer.fillsLead?.(look)) ? 4 : chosen;
    const focusOf = (a: Row) => { const f = cleanFraming(a.framing); return f ? [Math.round(f.fx * 100) / 100, Math.round(f.fy * 100) / 100] as [number, number] : undefined; };
    const rest: (Buffer | string)[] = []; let asShot = false;
    for (let i = 1; i < photos.length; i += 1) {
      const focus = focusOf(photos[i]); let mine2: Buffer | null = null; let put: Buffer | null = null;
      // only when the post still shows THIS photo: someone may have swapped it
      try {
        const stored = await fetchPicture(media[i].url); put = stored;
        const from = !stored ? null : await drawer.recut(bufs[i], stored, focus) ? bufs[i] : bufs[i] !== shot[i] && await drawer.recut(shot[i], stored, focus) ? shot[i] : null;
        if (from && from !== bufs[i]) asShot = true;
        if (from) mine2 = await drawer.slide(from, focus, n === 3 ? '' : signed.salon, 'square'); // one form of the three-photo grid trims a square's sides: no name there to be cut
      } catch { /* the stored picture goes */ }
      // rt721: a picture someone put in its place, with words on it: made square whole, and three then go as four
      if (!mine2 && put && drawer.square && await drawer.hasWords?.(put).catch(() => false)) { mine2 = await drawer.square(put); if (n === 3) n = 4; }
      rest.push(mine2 ?? media[i].url);
    }
    const from = asShot ? shot : bufs;
    if (n === 3 && look) return [await drawer.draw(look, 'lead', from, words), ...rest];
    let lead: Buffer;
    if (look) lead = await seal(await drawer.draw(look, 'square', from, words));
    else { const stored = await fetchPicture(media[0].url); if (!stored) return null; lead = await drawer.square!(stored); }
    return [lead, ...(n > photos.length ? [await drawer.slide(from[0], focusOf(photos[0]), signed.salon, 'square')] : []), ...rest];
  }

  /** The model call, as a field so a test can stand in for it. */
  private ask: typeof llmChat = llmChat;

  /**
   * rt609 — the second look: a vision model is shown the drawn looks of ONE
   * post and the best becomes its picture. Once per drawing (the verdict stays
   * on the post), at most JUDGES_PER_DAY a salon a day, never over a person's
   * own pick, and only inside the post's own salon. No key, no reply or an
   * answer that cannot be read → the post simply keeps its first look.
   */
  async judgeLooks(tenantId: string, postId: string): Promise<{ judged: boolean; pick?: number }> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return { judged: false };
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: postId, tenantId }, select: { id: true, status: true, designState: true, designSpec: true, media: true, message: true, scheduledAt: true } }).catch(() => null);
    const urls = p ? mayJudge(p) : null;
    if (!p || !urls) return { judged: false };
    const today: number = await this.db.auditLog.count({ where: { tenantId, action: JUDGE_ACTION, createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }).catch(() => 0);
    if (today >= JUDGES_PER_DAY) return { judged: false };
    const info = await this.tenantInfo(tenantId);
    const out = await this.ask({
      system: JUDGE_SYSTEM,
      messages: [{ role: 'user', content: [
        ...urls.map((url) => ({ type: 'image', source: { type: 'url', url } })),
        { type: 'text', text: judgeQuestion(styleFor(info.industry).label, urls.length, `${String((p.designSpec as Row)?.headline ?? '')}. ${String(p.message ?? '').split('─')[0]}`, p.scheduledAt ? new Date(p.scheduledAt).toISOString().slice(0, 10) : '') },
      ] }] as unknown as ChatMessage[],
      max_tokens: 260, timeoutMs: 40_000, retry: false,
    });
    this.usage?.record({ feature: 'autopilot', tenantId, model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown', input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0 });
    const v = parseVerdict(textOf(out), urls.length);
    // the call is counted even when its answer could not be used, so a bad day cannot run the ceiling past its number
    await this.audit.log({ tenantId, userId: null, action: JUDGE_ACTION, resourceType: 'scheduled_post', resourceId: postId, metadata: v ? { pick: v.pick, scores: v.scores, bad: v.bad, ...(v.off ? { off: v.off } : {}) } : { failed: true } }).catch(() => undefined);
    if (!v) return { judged: false };
    // the post may have moved while the model looked: read it again and change it only if it is still the same drawing, untouched by a person
    const now: Row = await this.db.scheduledPost.findFirst({ where: { id: postId, tenantId }, select: { id: true, status: true, designState: true, designSpec: true, media: true, teamNote: true } }).catch(() => null);
    const still = now ? mayJudge(now) : null;
    if (!now || !still || still.join('|') !== urls.join('|')) return { judged: false };
    const spec = now.designSpec as Record<string, unknown>;
    const old = Array.isArray(now.media) ? (now.media as Row[]) : [];
    await this.db.scheduledPost.updateMany({
      where: { id: postId, tenantId, designState: 'done', status: { in: ['draft', 'scheduled'] } },
      data: { media: [{ url: urls[v.pick], kind: 'image' }, ...old.slice(1)], designSpec: { ...spec, chosen: v.pick, pickedBy: 'ai', judge: { pick: v.pick, scores: v.scores, bad: v.bad, why: v.why, ...(v.off ? { off: v.off } : {}), at: new Date().toISOString() } } as never, ...(withOffNote(now.teamNote, v.off) !== String(now.teamNote ?? '') ? { teamNote: withOffNote(now.teamNote, v.off).slice(0, 2000) } : {}) },
    });
    return { judged: true, pick: v.pick };
  }

  /** rt596: what the designer machine should draw besides the cover — the album's other pictures, and a wide cover when the post goes to Google. */
  private partsWanted(post: Row, spec: Record<string, unknown>, assets: Row[]) {
    if (spec.kind !== 'photo') return { sizes: [], slides: [] };
    const withFocus = assets.filter((a) => a.mediaType !== 'video').map((a) => {
      const f = cleanFraming(a.framing);
      return { id: String(a.id), url: String(a.url), focus: f ? [Math.round(f.fx * 100) / 100, Math.round(f.fy * 100) / 100] as [number, number] : null };
    });
    return { sizes: sizesWanted(post.channels, spec.kind), slides: slidesWanted(post.media, withFocus) };
  }

  // ------------------------------------------------------------------ existing resources and Drive (rt364)

  private driveStatus = new Map<string, { at: string; added: number; error: string | null }>();

  private async addCandidates(tenantId: string, list: Candidate[]): Promise<number> {
    let n = 0;
    for (const c of list) {
      const row: Row = await this.db.autopilotAsset.create({
        data: { tenantId, url: c.url, mediaType: c.mediaType, durationSec: c.durationSec, faceOk: c.faceOk, source: c.source, sourceRef: c.sourceRef },
      }).catch(() => null);
      if (row) { n += 1; await this.readAsset(tenantId, row.id).catch(() => undefined); }
    }
    return n;
  }

  private async known(tenantId: string) {
    return (await this.db.autopilotAsset.findMany({ where: { tenantId }, select: { source: true, sourceRef: true, url: true }, take: 5000 }).catch(() => [])) as { source: string; sourceRef: string | null; url: string }[];
  }

  /**
   * Bring the salon's own Lumio resources into the bin: the photo library
   * (only what the salon allows the AI to use; a face waits for consent like
   * any other), AI-video uploads, and what the shop sent through "Tiệm gửi
   * ảnh/clip". Imported once each; files stay where they are.
   */
  async importExisting(tenantId: string, limit = 30): Promise<number> {
    const [lib, foot, sent]: Row[][] = await Promise.all([
      this.db.mediaLibraryItem.findMany({ where: { tenantId, aiAllowed: true }, select: { id: true, url: true, consent: true }, orderBy: { createdAt: 'desc' }, take: 200 }).catch(() => []),
      this.db.avFootage.findMany({ where: { tenantId, url: { not: '' } }, select: { id: true, url: true, mime: true, durationMs: true }, orderBy: { createdAt: 'desc' }, take: 100 }).catch(() => []),
      this.db.contentSuggestion.findMany({ where: { tenantId, createdByName: SHOP }, select: { id: true, media: true }, orderBy: { createdAt: 'desc' }, take: 60 }).catch(() => []),
    ]);
    const all: Candidate[] = [];
    for (const r of lib) { const t = mediaTypeOf(String(r.url)); if (t) all.push({ source: 'library', sourceRef: r.id, url: String(r.url), mediaType: t, faceOk: !!r.consent, durationSec: null }); }
    for (const r of foot) { const t = mediaTypeOf(String(r.url), r.mime); if (t) all.push({ source: 'footage', sourceRef: r.id, url: String(r.url), mediaType: t, faceOk: false, durationSec: r.durationMs ? r.durationMs / 1000 : null }); }
    for (const r of sent) {
      const media = Array.isArray(r.media) ? (r.media as { url?: string; kind?: string }[]) : [];
      media.forEach((m, i) => { const u = String(m?.url ?? ''); const t = mediaTypeOf(u, m?.kind === 'video' ? 'video/x' : m?.kind === 'image' ? 'image/x' : null); if (t) all.push({ source: 'shop_sent', sourceRef: `${r.id}:${i}`, url: u, mediaType: t, faceOk: false, durationSec: null }); });
    }
    const fresh = newCandidates(all, await this.known(tenantId), limit);
    return this.addCandidates(tenantId, fresh);
  }

  /**
   * The salon's shared Drive folder: new photos and clips are copied onto our
   * host (clips only up to the Reels length), each once. The original stays in
   * the salon's Drive; our copy is cleared on the usual schedule.
   */
  async importDrive(tenantId: string, folderId: string): Promise<number> {
    let added = 0;
    try {
      await driveFolderInfo(folderId);
      const files = await driveList(folderId);
      if (!files.length) {
        this.driveStatus.set(tenantId, { at: new Date().toISOString(), added: 0, error: 'Thư mục đã chia sẻ đúng nhưng chưa có ảnh/video nào (JPG, PNG, MP4, MOV) — tải ảnh vào thư mục này hoặc thư mục con của nó.' });
        return 0;
      }
      // rt373: items an older rule turned away (iPhone HEIC photos, big 4K clips) get another go under the new ones.
      await this.db.autopilotAsset.deleteMany({ where: { tenantId, source: 'drive', status: 'rejected', url: { startsWith: 'https://drive.google.com/file/d/' } } }).catch(() => undefined);
      const known = await this.known(tenantId);
      const seen = new Set(known.filter((k) => k.source === 'drive').map((k) => k.sourceRef));
      for (const f of files) {
        if (added >= 12 || seen.has(f.id)) continue;
        // rt594: a folder or file the team named "Không đăng" / "Riêng" / "Nháp" is never brought in
        if (folderHint(f.folder, f.name).skip) continue;
        const video = /^video\//.test(f.mimeType);
        const size = Number(f.size ?? 0);
        const dur = f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) / 1000 : null;
        const plan = driveImportPlan({ video, size, durationSec: dur, mimeType: f.mimeType, hasThumb: !!f.thumbnailLink });
        if (plan.take === 'reject') {
          // remember it so it is not tried again (until the rules change)
          await this.db.autopilotAsset.create({ data: { tenantId, url: `https://drive.google.com/file/d/${f.id}`, mediaType: video ? 'video' : 'photo', source: 'drive', sourceRef: f.id, status: 'rejected', reason: plan.reason, readAt: new Date(), durationSec: dur } }).catch(() => undefined);
          continue;
        }
        let url: string;
        if (plan.take === 'jpeg') {
          // An iPhone HEIC (or a huge photo): Google renders it as a JPEG for us.
          const jpg = await driveThumb(f.thumbnailLink as string, 2048);
          if (!jpg) continue;
          url = (await this.uploads!.uploadFile(tenantId, { buffer: jpg, mimetype: 'image/jpeg', originalname: f.name.replace(/\.\w+$/, '') + '.jpg' })).url;
        } else if (plan.take === 'ref') {
          // A big clip stays on the salon's Drive; the design step streams it from there.
          url = driveRef(f.id);
        } else {
          const buf = await driveDownload(f.id);
          url = (await this.uploads!.uploadFile(tenantId, { buffer: buf, mimetype: f.mimeType, originalname: f.name })).url;
        }
        let posterUrl: string | null = null;
        if (video && f.thumbnailLink) {
          const still = await driveThumb(f.thumbnailLink);
          if (still) posterUrl = (await this.uploads!.uploadFile(tenantId, { buffer: still, mimetype: 'image/jpeg', originalname: 'poster.jpg' }).catch(() => null))?.url ?? null;
        }
        const row: Row = await this.db.autopilotAsset.create({
          data: {
            tenantId, url, posterUrl, mediaType: video ? 'video' : 'photo', source: 'drive', sourceRef: f.id, durationSec: dur,
            // rt594: what its folder / file name says (kind of content, the plan day) — kept as flags, believed over a guess
            flags: hintFlags(folderHint(f.folder, f.name)), ...(folderHint(f.folder, f.name).category ? { category: folderHint(f.folder, f.name).category as string } : {}),
            width: f.videoMediaMetadata?.width ?? f.imageMediaMetadata?.width ?? null, height: f.videoMediaMetadata?.height ?? f.imageMediaMetadata?.height ?? null,
          },
        });
        added += 1;
        await this.readAsset(tenantId, row.id).catch(() => undefined);
      }
      this.driveStatus.set(tenantId, { at: new Date().toISOString(), added, error: null });
    } catch (e) {
      this.driveStatus.set(tenantId, { at: new Date().toISOString(), added, error: String(e instanceof Error ? e.message : e).slice(0, 200) });
    }
    return added;
  }

  /** The owner's "Lấy ngay": import now from existing resources and Drive. */
  async importNow(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const s = await this.settingsOf(tenantId);
    const existing = s.useExisting ? await this.importExisting(tenantId) : 0;
    const drive = s.driveFolder && saEmail() && this.uploads ? await this.importDrive(tenantId, s.driveFolder) : 0;
    await this.audit.log({ tenantId, userId: user.userId, action: 'autopilot.import', resourceType: 'autopilot_asset', metadata: { existing, drive } });
    return { existing, drive, driveError: this.driveStatus.get(tenantId)?.error ?? null };
  }

  // ------------------------------------------------------------------ subtitles (rt365)

  /**
   * What is said in each ready clip, for subtitles: sent to AssemblyAI (the same
   * service AI Video uses), checked on the next rounds, words kept with their
   * times. A clip with nothing said is marked so and never sent again.
   */
  async transcribeStep(tenantId: string): Promise<void> {
    if (!sttConfigured()) return;
    // rt636: what is said is only used when the clips' own sound is kept — otherwise nothing is sent to be transcribed (and nothing is paid for)
    if (!(await this.settingsOf(tenantId)).voice) return;
    const pending: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, mediaType: 'video', status: { in: ['ready', 'used'] }, purgedAt: null, transcript: { path: ['state'], equals: 'pending' } },
      select: { id: true, transcript: true }, take: 10,
    }).catch(() => []);
    for (const a of pending) {
      const id = String((a.transcript as { id?: string } | null)?.id ?? '');
      if (!id) continue;
      const r = await checkStt(id).catch(() => ({ status: 'error' as const, error: 'check failed' }));
      if (r.status === 'processing') continue;
      const transcript = r.status === 'completed'
        ? (captionWords(r.words).length ? { state: 'done', id, lang: r.language, words: captionWords(r.words) } : { state: 'none', id })
        : { state: 'error', id, error: String((r as { error?: string }).error ?? '').slice(0, 120) };
      await this.db.autopilotAsset.updateMany({ where: { id: a.id, tenantId }, data: { transcript } });
    }
    const fresh: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, mediaType: 'video', status: 'ready', purgedAt: null, transcript: { equals: Prisma.DbNull } },
      select: { id: true, url: true, durationSec: true }, take: 4, orderBy: { createdAt: 'desc' },
    }).catch(() => []);
    const lang = (await this.tenantInfo(tenantId)).market === 'VN' ? 'vi' : 'en';
    for (const a of fresh) {
      const started = await startStt(String(a.url), lang).catch(() => null);
      await this.db.autopilotAsset.updateMany({ where: { id: a.id, tenantId }, data: { transcript: started ? { state: 'pending', id: started.id } : { state: 'error' } } });
    }
  }

  // ------------------------------------------------------------------ the render station (rt362)
  //
  // A computer at Lumio that is always on keeps /agency/render-station open:
  // it draws the designed version for every salon, so nobody has to have the
  // salon's page open. Platform staff only (the controller says who). The
  // finished file comes to the server, which stores it in the post's OWN
  // salon folder — the station never chooses a tenant.

  async stationTodo(limit = 4) {
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { designState: 'todo', status: { in: ['draft', 'scheduled'] }, scheduledAt: { gt: new Date(Date.now() + 20 * 60 * 1000) } },
      orderBy: { scheduledAt: 'asc' }, take: Math.min(10, Math.max(1, limit)), select: { id: true, tenantId: true, designSpec: true, media: true, channels: true, scheduledAt: true, updatedAt: true },
    }).catch(() => []);
    const out = [];
    for (const r of rows) {
      const spec = withCompose((r.designSpec ?? {}) as Record<string, unknown>, String(r.id));
      const want = ((spec.assetIds as string[] | undefined) ?? []);
      const assets: Row[] = want.length ? await this.db.autopilotAsset.findMany({ where: { tenantId: r.tenantId, id: { in: want } }, select: { id: true, mediaType: true, transcript: true, url: true, framing: true } }).catch(() => []) : [];
      const t: Row = await this.db.tenant.findUnique({ where: { id: r.tenantId }, select: { name: true } }).catch(() => null);
      const ordered = want.map((id) => assets.find((a) => a.id === id)).filter(Boolean);
      // rt653: the two albums (words; before/after) are the API's to draw — the station would draw an ordinary cover from the "before" photo
      if (spec.ba || spec.text) continue;
      // rt654: this shop's own logo, for the seal (by this row's tenant: never another shop's)
      const logo = spec.kind === 'photo' ? await this.logoData(String(r.tenantId)) : null;
      const track = await this.trackFor(r, spec, String(r.tenantId));
      if (ordered.length) out.push({ id: r.id, tenantId: r.tenantId, salon: t?.name ?? '', spec, logo, track, want: this.partsWanted(r, spec, ordered as Row[]), assets: ordered.map((a: Row) => ({ id: a.id, mediaType: a.mediaType, words: wordsOf(a.transcript), focus: focusOf(a.framing), look: lookOf(a.framing) })) });
    }
    return { items: out };
  }

  /** A bin item's bytes for the station — only an item some post still waiting for its design uses. */
  async stationBytes(assetId: string) {
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(assetId ?? '') }, select: { tenantId: true } });
    if (!a) throw new NotFoundException('Không tìm thấy ảnh/video.');
    // rt366: a photo reel borrows photos another post already holds (asset.postId
    // points there), so look for any post of that salon still waiting that lists it.
    const p: Row = await this.db.scheduledPost.findFirst({ where: { tenantId: a.tenantId, designState: 'todo', assetIds: { has: String(assetId) } }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy ảnh/video.');
    return this.bytesOf({ id: String(assetId), tenantId: a.tenantId });
  }

  /** rt767: the moments of a file a page is about to draw from; what is found stays on the file. The salon's own file only. */
  async lookAt(user: AuthenticatedUser, assetId: string, body: unknown) { const tenantId = this.scope(user); return this.looks ? this.looks.frames(tenantId, assetId, body) : { done: false, subject: null, path: null }; }
  /** The same for the station — only a file some post still waiting for its design uses, under that post's salon. */
  async stationLook(assetId: string, body: unknown) {
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { id: String(assetId ?? '') }, select: { tenantId: true } });
    const p: Row = a && await this.db.scheduledPost.findFirst({ where: { tenantId: a.tenantId, designState: 'todo', assetIds: { has: String(assetId) } }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy ảnh/video.');
    return this.looks ? this.looks.frames(String(a.tenantId), String(assetId), body) : { done: false, subject: null, path: null };
  }

  /** The station's finished file: stored in the post's own salon folder, then put on the post. */
  async stationDone(user: AuthenticatedUser, postId: string, file: InFile | undefined, skip: boolean, opt?: number, body: { slide?: unknown; size?: unknown; cut?: unknown } = {}) {
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), designState: 'todo', status: { in: ['draft', 'scheduled'] } }, select: { id: true, tenantId: true, media: true, designSpec: true } });
    if (!p) throw new NotFoundException('Bài không còn chờ thiết kế.');
    if (skip) {
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId: p.tenantId }, data: { designState: 'skipped' } });
      return { ok: true };
    }
    if (!file || !sizeOf(file) || !this.uploads) throw new BadRequestException('Thiếu file đã thiết kế.');
    const up = await this.uploads.uploadFile(p.tenantId, file);
    const part = partOf(body);
    await this.applyDesigned(p, up.url, Number(opt), part);
    await this.audit.log({ tenantId: p.tenantId, userId: user.userId, action: 'autopilot.designed', resourceType: 'scheduled_post', resourceId: p.id, metadata: { kind: (p.designSpec as { kind?: string } | null)?.kind === 'reel' ? 'reel' : 'photo', by: 'station', ...part } });
    return { ok: true };
  }

  // ------------------------------------------------------------------ cleanup (rt362)

  private async deleteFiles(urls: (string | null | undefined)[]): Promise<number> {
    if (!this.uploads) return 0;
    const base = await basesOf(this.uploads).catch(() => [] as string[]);
    const paths = urls.filter((u): u is string => !!u).map((u) => storagePathOf(u, base)).filter((x): x is string => !!x);
    if (!paths.length) return 0;
    const out = await this.uploads.deletePaths(paths).catch(() => ({ deleted: 0, failed: paths.length }));
    return out.deleted;
  }

  /**
   * rt650: mark as used the library files whose last post went out more than SHOWN_KEEP_DAYS ago (retirePlan), so the
   * purge below clears them. One shop at a time, the shop's own posts only; bounded reads; at most once a day a shop.
   */
  private retiredOn = new Map<string, string>();
  private retireSweptOn = '';
  async retireShown(tenantId: string, now = new Date()): Promise<number> {
    const day = now.toISOString().slice(0, 10);
    if (this.retiredOn.get(tenantId) === day) return 0;
    this.retiredOn.set(tenantId, day);
    const cut = new Date(now.getTime() - SHOWN_KEEP_DAYS * 24 * 3600 * 1000);
    // a file shown that long ago was in the library that long ago
    const assets: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, status: 'ready', purgedAt: null, createdAt: { lt: cut } }, select: { id: true, url: true }, orderBy: { createdAt: 'asc' }, take: 300 }).catch(() => []);
    if (!assets.length) return 0;
    const posts: Row[] = await this.db.scheduledPost.findMany({ where: { tenantId, status: { not: 'cancelled' } }, select: { id: true, status: true, postedAt: true, media: true, assetIds: true }, orderBy: { scheduledAt: 'desc' }, take: 1500 }).catch(() => []);
    // more posts than one reading holds: an older post may be missing from it, so nothing is judged this time
    if (posts.length >= 1500) return 0;
    const plan = retirePlan(
      assets.map((a) => ({ id: String(a.id), url: String(a.url) })),
      posts.map((p) => ({ id: String(p.id), status: String(p.status), at: p.postedAt ? new Date(p.postedAt) : null, assetIds: Array.isArray(p.assetIds) ? p.assetIds.map(String) : [], urls: (Array.isArray(p.media) ? p.media : []).map((m: Row) => m?.url).filter((u: unknown): u is string => typeof u === 'string') })),
      now,
    );
    for (const x of plan) await this.db.autopilotAsset.updateMany({ where: { id: x.id, tenantId, status: 'ready' }, data: { status: 'used', postId: x.postId, usedAt: x.at } });
    if (plan.length) await this.audit.log({ tenantId, userId: null, action: 'autopilot.assets_retired', resourceType: 'autopilot_asset', metadata: { count: plan.length, keepDays: SHOWN_KEEP_DAYS } }).catch(() => undefined);
    return plan.length;
  }

  /** Clear the host of one salon's bin files that are no longer needed (purgePlan). */
  async purgeTenant(tenantId: string, now = new Date()): Promise<{ files: number; rows: number }> {
    const assets: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, purgedAt: null, status: { in: ['used', 'rejected', 'free'] } },
      select: { id: true, status: true, createdAt: true, usedAt: true, purgedAt: true, postId: true, url: true, posterUrl: true, source: true }, take: 500,
    }).catch(() => []);
    if (!assets.length) return { files: 0, rows: 0 };
    const postIds = [...new Set(assets.map((a) => a.postId).filter(Boolean))];
    const posts: Row[] = postIds.length ? await this.db.scheduledPost.findMany({ where: { tenantId, id: { in: postIds } }, select: { id: true, status: true, postedAt: true, updatedAt: true } }).catch(() => []) : [];
    const plan = purgePlan(
      assets.map((a) => ({ id: a.id, status: a.status, createdAt: new Date(a.createdAt), usedAt: a.usedAt ? new Date(a.usedAt) : null, purgedAt: null, postId: a.postId ?? null, source: a.source ?? 'bin' })),
      posts.map((p) => ({ id: p.id, status: p.status, postedAt: p.postedAt ? new Date(p.postedAt) : null, updatedAt: new Date(p.updatedAt) })),
      now,
    );
    if (!plan.length) return { files: 0, rows: 0 };
    const byId = new Map(assets.map((a) => [a.id, a]));
    const files = await this.deleteFiles(plan.flatMap((x) => [byId.get(x.id)?.url, byId.get(x.id)?.posterUrl]));
    const drop = plan.filter((x) => x.drop).map((x) => x.id);
    const keep = plan.filter((x) => !x.drop).map((x) => x.id);
    if (drop.length) await this.db.autopilotAsset.deleteMany({ where: { tenantId, id: { in: drop } } });
    if (keep.length) await this.db.autopilotAsset.updateMany({ where: { tenantId, id: { in: keep } }, data: { purgedAt: now } });
    return { files, rows: plan.length };
  }

  // ------------------------------------------------------------------ Lumio's spot check (support)

  /**
   * rt360: the specialist's queue — sampled autopilot posts still to go out,
   * across salons (platform staff only; the controller says who). Soonest first.
   */
  async qaQueue(limit = 60) {
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { autopilot: true, qaState: 'pending', status: 'scheduled', scheduledAt: { gt: new Date() } },
      orderBy: { scheduledAt: 'asc' }, take: Math.min(200, Math.max(1, limit)),
      select: { id: true, tenantId: true, message: true, media: true, scheduledAt: true, approvedAt: true, channels: true },
    }).catch(() => []);
    const tids = [...new Set(rows.map((r) => r.tenantId))];
    const tenants: Row[] = tids.length ? await this.db.tenant.findMany({ where: { id: { in: tids } }, select: { id: true, name: true, slug: true, timezone: true } }).catch(() => []) : [];
    const tBy = new Map(tenants.map((t) => [t.id, t]));
    return {
      items: rows.map((r) => ({
        id: r.id, salon: tBy.get(r.tenantId)?.name ?? '', slug: tBy.get(r.tenantId)?.slug ?? '', timezone: tBy.get(r.tenantId)?.timezone ?? 'UTC',
        message: r.message, media: r.media ?? [], scheduledAt: new Date(r.scheduledAt).toISOString(), approved: !!r.approvedAt, channels: r.channels ?? [],
      })),
    };
  }

  /**
   * OK or flag one sampled post. A flag clears the approval and holds the post
   * — it cannot go out until the salon approves it again — with the note shown
   * to the salon on its plan. Audited under the salon's tenant.
   */
  async qaDecide(user: AuthenticatedUser, postId: string, body: { ok?: unknown; note?: unknown }) {
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), autopilot: true, qaState: 'pending' }, select: { id: true, tenantId: true } });
    if (!p) throw new NotFoundException('Không có bài này trong hàng kiểm tra.');
    const ok = body?.ok === true;
    const note = String(body?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!ok && !note) throw new BadRequestException('Ghi lý do để tiệm biết cần sửa gì.');
    const who = user.email ?? 'Lumio';
    await this.db.scheduledPost.updateMany({
      where: { id: p.id, tenantId: p.tenantId, qaState: 'pending' },
      data: ok
        ? { qaState: 'ok', qaBy: who, qaAt: new Date() }
        : { qaState: 'flagged', qaNote: note, qaBy: who, qaAt: new Date(), approvedAt: null, approvedByName: null, heldAt: new Date(), lastError: `Lumio kiểm tra: ${note}` },
    });
    await this.audit.log({ tenantId: p.tenantId, userId: user.userId, action: ok ? 'autopilot.qa_ok' : 'autopilot.qa_flagged', resourceType: 'scheduled_post', resourceId: p.id, metadata: ok ? {} : { note } });
    return { ok: true };
  }

  // ------------------------------------------------------------------ the library of a shop on the route (rt644)

  private readonly fedOn = new Map<string, string>();
  private readonly driveLookedAt = new Map<string, number>();

  /**
   * rt644 — A SHOP ON THE ROUTE HAS A LIBRARY TOO. Its posts are drafted from the plan (rt589) out of its library, but
   * the library was filled only for shops with "Tự động đăng bài" switched on: what the shop already keeps in Lumio and
   * what it drops in its Drive folder was never brought in for the others (25/12/2026: 102 shops with a plan, 1,037
   * plan days in the next three weeks, 968 with no picture — one shop with anything in its library).
   *
   * So each shop whose month is laid on the route is fed once a day, with the autopilot off: its own Lumio pictures
   * (only those it allowed) while its library is thin, its Drive folder, and the reading of what arrived. Nothing is
   * planned or posted here. Kept small on purpose — ten shops a pass, twelve new files and twelve readings a shop a
   * day, and no more of its old pictures once two dozen stand ready — so the reading bill stays bounded.
   */
  private async feedRouteShops(settings: Map<string, AutopilotSettings>, now: Date): Promise<void> {
    const day = now.toISOString().slice(0, 10); const month = day.slice(0, 7);
    const sheets: Row[] = await this.db.setting.findMany({ where: { key: `${PLAN_SHEET_KEY}:${month}` }, select: { tenantId: true, value: true } }).catch(() => []);
    let done = 0;
    // rt739: a shared Drive folder was looked at once a day, so files put there in the morning waited for the next day.
    // Every DRIVE_LOOK_HOURS now; the listing is free, and each new file is read once either way.
    for (const sh of sheets) {
      const tenantId = String(sh.tenantId); const s = settings.get(tenantId);
      if (!s || s.mode !== 'off' || !s.driveFolder || !saEmail() || !this.uploads || this.fedOn.get(tenantId) !== day || !followsRoute([sh.value])) continue;
      if (now.getTime() - (this.driveLookedAt.get(tenantId) ?? 0) < DRIVE_LOOK_HOURS * 3_600_000) continue;
      this.driveLookedAt.set(tenantId, now.getTime());
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true } }).catch(() => null);
      if (t?.status === 'ACTIVE') await this.importDrive(tenantId, s.driveFolder).catch(() => 0);
    }
    for (const sh of sheets) {
      if (done >= FEED_SHOPS_A_PASS) break;
      const tenantId = String(sh.tenantId); const s = settings.get(tenantId) ?? DEFAULT_SETTINGS;
      if (s.mode !== 'off' || this.fedOn.get(tenantId) === day || !followsRoute([sh.value])) continue; // a shop with the autopilot on is fed below
      this.fedOn.set(tenantId, day); this.driveLookedAt.set(tenantId, now.getTime());
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true } }).catch(() => null);
      if (t?.status && t.status !== 'ACTIVE') continue;
      done += 1;
      try {
        const waiting = await this.db.autopilotAsset.count({ where: { tenantId, purgedAt: null, status: { notIn: ['used', 'rejected', 'free'] } } }).catch(() => FEED_LIBRARY_ENOUGH);
        if (s.useExisting && waiting < FEED_LIBRARY_ENOUGH) await this.importExisting(tenantId, FEED_FILES_A_DAY).catch(() => 0);
        if (s.driveFolder && saEmail() && this.uploads) await this.importDrive(tenantId, s.driveFolder).catch(() => 0);
        const unread: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, readAt: null }, select: { id: true }, take: FEED_FILES_A_DAY, orderBy: { createdAt: 'asc' } });
        for (const a of unread) await this.readAsset(tenantId, a.id).catch(() => undefined);
        await this.releaseAssetsOfCancelled(tenantId);
      } catch (e) {
        this.log.warn(`feed ${tenantId}: ${String(e)}`);
      }
    }
  }

  // ------------------------------------------------------------------ the clock

  /**
   * rt739: a file is read right after it is sent, in the background. A restart in the middle left the rest unread until
   * the next day's feeding, and an unread file is never picked. Files people sent in the last three days only; readAsset
   * keeps each shop's own daily ceiling.
   */
  private async readLeftovers(now: Date): Promise<void> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return;
    const left: Row[] = await this.db.autopilotAsset.findMany({
      where: { readAt: null, purgedAt: null, status: 'new', source: 'bin', createdAt: { gte: new Date(now.getTime() - 3 * 86_400_000), lt: new Date(now.getTime() - 15 * 60_000) } },
      select: { id: true, tenantId: true }, orderBy: { createdAt: 'asc' }, take: 40,
    }).catch(() => []);
    for (const a of left ?? []) await this.readAsset(String(a.tenantId), String(a.id)).catch(() => undefined);
  }

  /**
   * rt765 — A SECOND LOOK AT WHAT WAS TURNED AWAY. Files refused for a logo, a blur or their marks by the older reading are
   * read once more by today's rules, newest first, a few at a time; each costs one reading, in its shop's own daily number.
   * What passes becomes ready, and the plan's empty days are made from it ten minutes later (fillFromLibrary).
   */
  async secondLook(now = new Date()): Promise<number> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return 0;
    const rows: Row[] = await this.db.autopilotAsset.findMany({
      where: { status: 'rejected', purgedAt: null, readAt: { not: null }, createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) }, tenant: { status: 'ACTIVE' }, NOT: { flags: { hasSome: [READ_MARK, KEPT] } }, OR: SECOND_LOOK.map((x) => ({ reason: { startsWith: x } })) },
      select: { id: true, tenantId: true }, orderBy: { createdAt: 'desc' }, take: SECOND_LOOK_A_PASS,
    }).catch(() => []);
    let back = 0;
    for (const a of rows ?? []) {
      const tenantId = String(a.tenantId); const id = String(a.id);
      const n = await this.db.autopilotAsset.updateMany({ where: { id, tenantId, status: 'rejected' }, data: { readAt: null } }).catch(() => null); if (!n?.count) continue;
      await this.readAsset(tenantId, id).catch(() => undefined);
      const r: Row = await this.db.autopilotAsset.findFirst({ where: { id, tenantId }, select: { status: true, readAt: true } }).catch(() => null);
      // nobody answered: it keeps the answer it had and is asked about at a later pass
      if (r && !r.readAt) await this.db.autopilotAsset.updateMany({ where: { id, tenantId, readAt: null }, data: { readAt: now } }).catch(() => undefined);
      if (r?.status === 'ready') { back += 1; await this.audit.log({ tenantId, userId: null, action: 'autopilot.asset_second_look', resourceType: 'autopilot_asset', resourceId: id, metadata: { now: 'ready' } }).catch(() => undefined); }
    }
    return back;
  }

  /** Every salon that turned the autopilot on: read what is unread, keep two weeks filled. */
  async sweep(now = new Date()): Promise<void> {
    // rt362: clear old files for every salon with a bin — on or off.
    const withBin: Row[] = await this.db.autopilotAsset.findMany({ where: { purgedAt: null, status: { in: ['used', 'rejected', 'free'] } }, distinct: ['tenantId'], select: { tenantId: true }, take: 2000 }).catch(() => []);
    // rt650: first retire what the plan's posts showed long ago, so the purge that follows clears it. Asked for once a day.
    const today = now.toISOString().slice(0, 10);
    let retired: Row[] = [];
    if (this.retireSweptOn !== today) {
      this.retireSweptOn = today;
      const old: Row[] = await this.db.autopilotAsset.findMany({ where: { purgedAt: null, status: 'ready', createdAt: { lt: new Date(now.getTime() - SHOWN_KEEP_DAYS * 24 * 3600 * 1000) } }, distinct: ['tenantId'], select: { tenantId: true }, take: 2000 }).catch(() => []);
      for (const t of old) { const n = await this.retireShown(t.tenantId, now).catch((e) => { this.log.warn(`autopilot retire ${t.tenantId}: ${String(e)}`); return 0; }); if (n) retired.push(t); }
    }
    const purgeList = [...new Set([...withBin, ...retired].map((t) => String(t.tenantId)))];
    for (const tenantId of purgeList) await this.purgeTenant(tenantId, now).catch((e) => this.log.warn(`autopilot purge ${tenantId}: ${String(e)}`));
    await this.readLeftovers(now);
    const back = await this.secondLook(now).catch((e) => { this.log.warn(`second look: ${String(e)}`); return 0; });
    if (back) this.log.log(`Second look: ${back} files the older reading had turned away are ready.`);
    const rows: Row[] = await this.db.setting.findMany({ where: { key: AUTOPILOT_KEY }, select: { tenantId: true, value: true } }).catch(() => []);
    await this.feedRouteShops(new Map(rows.map((r) => [String(r.tenantId), cleanSettings(r.value, DEFAULT_SETTINGS)])), now).catch((e) => this.log.warn(`feed route shops: ${String(e)}`));
    for (const r of rows) {
      const s = cleanSettings(r.value, DEFAULT_SETTINGS);
      if (s.mode === 'off') continue;
      const t: Row = await this.db.tenant.findUnique({ where: { id: r.tenantId }, select: { status: true } }).catch(() => null);
      if (t?.status && t.status !== 'ACTIVE') continue;
      try {
        // rt364: what the salon already has in Lumio, and its Drive folder.
        if (s.useExisting) await this.importExisting(r.tenantId).catch(() => 0);
        if (s.driveFolder && saEmail() && this.uploads) await this.importDrive(r.tenantId, s.driveFolder).catch(() => 0);
        await this.transcribeStep(r.tenantId).catch(() => undefined);
        const unread: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId: r.tenantId, readAt: null }, select: { id: true }, take: 12, orderBy: { createdAt: 'asc' } });
        for (const a of unread) await this.readAsset(r.tenantId, a.id).catch(() => undefined);
        await this.releaseAssetsOfCancelled(r.tenantId);
        await this.planTenant(r.tenantId, now);
      } catch (e) {
        this.log.warn(`autopilot ${r.tenantId}: ${String(e)}`);
      }
    }
  }
}
