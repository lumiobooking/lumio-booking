import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PushService } from '../push/push.service';
import { wallTimeToUtcTz } from '../common/salon-time';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { gbpPhotoOf,
  planPublish, dueNow, crowding, shapeOf, explainMetaError, explainGbpError, gbpLanguage, MAX_ATTEMPTS, CHANNELS,
  priorSuccesses, stillDue, retryable, whyWaiting, SWEEP_STALE_MS,
  type Channel, type ConnectedPage, type PublishPlan, type MediaItem, type GoogleLocation,
  metaErrorText,
  deleteRefusal, instagramMedia,
} from './social-publish';
import { mediaForChannel, sizedUrl, sizedUrls } from './post-sizes';
import { type CanvasLib } from './fb-tiles';
import { stripFlags } from './no-flags';
import { designOptionsOf } from './post-sizes';
import { tuneName } from './music-library';
import { reelCutNote } from './reel-formats';
import { POST_CAMPAIGN, postCode, taggedBooking, wasTagged } from './post-link';
import { planPurge, storagePathOf, DEFAULT_RETENTION_DAYS, type RetentionPost } from './media-retention';
import { MEDIA_STORE, basesOf, type MediaStore } from './media-store';
import { yearNote, yearSlips } from './post-year';
import { buildPostKit, applyFooter, cleanFooter, POST_FOOTER_KEY, type ShopFacts } from './post-kit';
import { channelCaption, channelCaptions, type CaptionChannel, type CaptionContext } from './channel-caption';
import { captionContextFor } from './caption-context';
import { publicWebBase } from '../common/public-url.util';
import { bookingLinkFor } from '../common/booking-link';
import { explainPublishGap, type GapCause, type PublishGrant } from '../messenger/publish-grant';
import { classifyPageError } from '../messenger/page-health';
import { MessengerService } from '../messenger/messenger.service';
import { GoogleDriveService } from '../uploads/google-drive.service';
import { GoogleReviewsService } from '../google-reviews/google-reviews.service';
import { TikTokService } from '../tiktok/tiktok.service';
import { cleanTikTokOptions, type TikTokPostOptions, type TikTokTarget } from '../tiktok/tiktok';
import { lumioPostRow } from '../marketing/social-posts';
import { AiUsageService } from '../common/ai-usage.service';
import { cleanGbpOptions, resolveGbpCta, gbpCtaProblem, DEFAULT_GBP_BUTTON, type GbpPostOptions, type GbpCtaContext } from './gbp-cta';
import { checkGbpPost, gbpImageHeaderProblem, gbpSummary, unacceptedRisks, type GbpCheck, type Issue } from './gbp-policy';
import { gbpScreenPrompt, parseScreenVerdict, postAckCode, screenAckCode, screenHardRefusal, screenRefusal, type ScreenVerdict } from './gbp-screen';
import { createHash } from 'crypto';
import {
  cleanAutoComments, cleanPostComments, commentRetryable, commentSummary, dueComments, explainCommentError, fillComment, planComments, promoLine,
  type AutoCommentSettings, type CommentFacts, type CommentJob, type PostCommentOverride,
} from './auto-comments';
import { SettingsService } from '../settings/settings.service';
import { salonYmd } from '../settings/promo-window';
import {
  cleanStage, statusFor, keepDriveLinks, unarchived, postFolderName, mediaFileName, type Stage, type MediaRef,
} from './post-workflow';
import { agentModel } from '../common/ai-model';
import { chat as llmChat, imageUnreadable, type ContentBlock } from '../common/llm';
import { AiAutonomyService } from '../ai-office/ai-autonomy.service';
import { postMayPublish } from '../ai-office/autonomy';
import { autopilotMayPublish } from './autopilot';
import { IgDirectService, recentIgMedia } from '../instagram/ig-direct.service';
import { NotificationsService } from '../notifications/notifications.service';
import { loadPromos } from '../promotions/promo-read';
import { REVIEW_NOTIFY_KEY, mayNotify, ownerEmails, reviewEmail } from './review-notify';
import { tokenFresh } from './post-review';
import { IG_DIRECT_PREFIX, IG_GRAPH, alreadyLive, duplicateOf, type DupCandidate } from '../instagram/ig-direct';

const GRAPH = 'https://graph.facebook.com/' + (process.env.META_GRAPH_VERSION || 'v21.0');

interface PostRow {
  id: string; tenantId: string; channels: unknown; message: string;
  media: unknown; imageUrl: string | null;
  scheduledAt: Date; status: string; attempts: number; lastError: string | null;
  results: unknown; postedAt: Date | null; createdByName: string | null; ideaId: string | null;
  createdAt?: Date;
  mediaPurgedAt?: Date | null;
  /** rt596: the design's record — among it, the cover drawn wide for Google (see post-sizes). */
  designSpec?: unknown;
  /** An open client request nobody has closed out. Red on the calendar. */
  heldAt?: Date | null;
  approvedAt?: Date | null;
  /** The team's workflow — see post-workflow.ts. Absent on rows that predate it. */
  stage?: string | null;
  writerName?: string | null;
  designerName?: string | null;
  teamNote?: string | null;
  driveFolderUrl?: string | null;
  /** TikTok's per-post decisions (tiktok/tiktok.ts). Absent on rows that predate it. */
  tiktok?: unknown;
  /** The Google post's button (gbp-cta.ts). Absent on rows that predate it → default Book. */
  google?: unknown;
}

/** The client's own words, carried to the screen that has to act on them. */
export interface HoldInfo {
  at: Date;
  /** Who asked. Null when the row predates the name being stored. */
  by: string | null;
  /** What they asked for, trimmed to what fits on a card. */
  note: string | null;
}

/**
 * Where one channel's attempt landed.
 *
 * Exported because it appears in the return type of `publishNow`, which the
 * controller re-exports. With `declaration: true` a private interface in a
 * public signature is a build error (TS4053) — and `tsc --noEmit` does NOT
 * emit declarations, so it does not catch it. The real build does.
 */
/** How far in the past a "scheduled" time may sit before it is refused — clock skew, a slow form, not a typo. */
const PAST_GRACE_MS = 2 * 60 * 1000;

export interface PublishResult {
  channel: Channel; id: string | null; url: string | null; error: string | null;
  /** rt500: sent through Instagram Login (no Page) — Page-only follow-ups (first comments) skip it. */
  via?: 'ig_direct';
  /** rt500: the Instagram container an attempt made; a retry publishes it instead of making a second one. */
  containerId?: string;
  /** rt500: found already live on the account during a retry — recorded, not posted again. */
  recovered?: boolean;
  /** The network did not answer; the post may be live. Never auto-retried. */
  unsure?: boolean;
  /**
   * What `url` actually opens. 'post' is the post itself — the normal case.
   * 'profile' is the account page, which is all TikTok can offer for a
   * private post: it has no public page to link to. The screen needs the
   * difference so it does not promise "view the post" and land somewhere
   * else. Absent on results written before this existed; read as 'post'.
   */
  urlKind?: 'post' | 'profile';
  /** Something the person should know about how it went out (shown under the result). */
  note?: string;
  /** Taken down from this network through Lumio ("Gỡ khỏi trang"), and by whom. */
  removedAt?: string;
  removedBy?: string | null;
  /** The last take-down attempt failed — the network's own words. */
  removeError?: string | null;
}

/**
 * Publishing the salon's approved posts to the salon's own Page and Instagram.
 *
 * TENANT ISOLATION IS THE FIRST RULE, NOT A LATER CHECK
 *
 * Every read and write here is filtered by the tenant on the JWT, and the page
 * a post is sent to is looked up FROM that tenant. There is no code path where a
 * post id alone selects a row: publishing to the wrong salon's Facebook Page
 * would be a public, permanent mistake in front of that salon's customers.
 *
 * THE TOKEN IS NEVER STORED ON THE POST
 *
 * It is read from MessengerPage at send time. A Page access token copied onto a
 * queue row is a token that outlives the salon disconnecting their page, and one
 * more place a leak can come from.
 *
 * VIDEO IS NOT A BIGGER PHOTO
 *
 * Instagram accepts a photo container and can publish it in the same breath. A
 * video container has to be TRANSCODED first, and publishing before it is
 * finished fails. So video waits on a status poll — see `awaitContainer`. This
 * is the single biggest difference between the two, and getting it wrong looks
 * exactly like a flaky API.
 */
@Injectable()
export class SocialPublishService {
  private readonly log = new Logger(SocialPublishService.name);
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORE) private readonly uploads: MediaStore,
    // Optional so the isolation tests can build the service without Drive;
    // in the app it is always there (UploadsModule exports it).
    @Optional() private readonly drive?: GoogleDriveService,
    // Google Business posting rides the OAuth grant the reviews screen holds.
    // Optional for the same reason as Drive: the isolation tests build the
    // service bare, and a shop without Google simply has no third channel.
    @Optional() private readonly google?: GoogleReviewsService,
    // The client's TikTok account — same shape of optionality as Google.
    @Optional() private readonly tiktok?: TikTokService,
    // Optional for the same reason as the rest: the isolation specs build this
    // service bare, and a missing meter must never stop a post going out.
    @Optional() private readonly usage?: AiUsageService,
    // rt335: the AI office's "Mây" level, when the salon's office is open. Optional
    // and null-safe: absent (isolation specs) or office closed = old behaviour.
    @Optional() private readonly autonomy?: AiAutonomyService,
    // The salon owner's phone, for "your post is ready to approve". Optional
    // like the rest; without it the screen badge is still there.
    @Optional() private readonly push?: PushService,
    // Where a failed Meta post reports a dead Page token, so the agency list
    // and the salon's Messenger screen learn about it the same minute instead
    // of when someone reads the calendar. Optional like the rest.
    @Optional() private readonly messenger?: MessengerService,
    // The shop's promotions, for the %promo% placeholder of the first
    // comments. Optional like the rest; without it the promo line is empty
    // and a template that needs it is skipped.
    @Optional() private readonly settings?: SettingsService,
    // rt500: an Instagram connected without a Facebook Page. Optional like the rest.
    @Optional() private readonly igDirect?: IgDirectService,
    // rt531: the owner who follows the plan through the link, by email. Optional like the rest.
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /**
   * rt531 — the same "fixed, please look again" as the phone gets, by email,
   * with the plan link the owner already uses. At most one per half hour per
   * salon. Never throws: a failed email must not undo the re-send.
   */
  private async emailOwnerReview(tenantId: string, postId: string, message: string, note: string): Promise<boolean> {
    if (!this.notifications) return false;
    const loose = this.prisma as unknown as Record<string, { findFirst?: (a: unknown) => Promise<unknown>; findMany?: (a: unknown) => Promise<unknown>; upsert?: (a: unknown) => Promise<unknown> }>;
    const now = new Date();
    const last = await loose.setting?.findFirst?.({ where: { tenantId, key: REVIEW_NOTIFY_KEY }, select: { value: true } }).catch(() => null) as { value?: { at?: string } } | null;
    if (!mayNotify(last?.value?.at ?? null, now)) return false;
    const [tenant, users, link] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }).catch(() => null),
      loose.user?.findMany?.({ where: { tenantId, role: 'SALON_ADMIN', isActive: true }, select: { email: true, role: true, isActive: true }, take: 10 }).catch(() => []) as Promise<{ email: string; role: string; isActive: boolean }[]>,
      loose.setting?.findFirst?.({ where: { tenantId, key: 'post_review_link' }, select: { value: true } }).catch(() => null) as Promise<{ value?: { code?: string; createdAt?: string } } | null>,
    ]);
    const to = ownerEmails(users ?? []);
    if (!tenant || !to.length) return false;
    const base = (process.env.PUBLIC_WEB_URL || 'https://lumiobooking.com').replace(/\/$/, '');
    const url = link?.value?.code && tokenFresh(link.value.createdAt)
      ? `${base}/plan/${link.value.code}`
      : `${base}/salon/approve-posts?post=${encodeURIComponent(postId)}`;
    // The owners Lumio serves read Vietnamese, wherever the salon trades.
    const vi = true;
    const m = reviewEmail({ salon: (tenant as { name: string }).name, post: message, note, link: url, vi });
    let sent = false;
    for (const recipient of to) {
      const r = await this.notifications.send({ tenantId, channel: 'EMAIL' as never, recipient, subject: m.subject, body: m.body, html: m.html, relatedType: 'scheduled_post', relatedId: postId, senderName: 'Lumio' } as never).catch(() => null) as { success?: boolean; status?: string } | null;
      if (r && (r.success || r.status === 'SENT')) sent = true;
    }
    await loose.setting?.upsert?.({
      where: { tenantId_key: { tenantId, key: REVIEW_NOTIFY_KEY } },
      create: { tenantId, key: REVIEW_NOTIFY_KEY, value: { at: now.toISOString(), postId } },
      update: { value: { at: now.toISOString(), postId } },
    }).catch(() => undefined);
    return sent;
  }

  // ---- first comments under a published post ---------------------------------

  private static readonly AUTO_COMMENTS_KEY = 'auto_comments';

  private async viFor(tenantId: string): Promise<boolean> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null);
    return (t as { market?: string } | null)?.market === 'VN';
  }

  /** The shop's comment settings (templates, timing). Off until turned on. */
  async autoCommentsFor(tenantId: string): Promise<AutoCommentSettings> {
    const [row, vi] = await Promise.all([
      this.prisma.setting.findFirst({ where: { tenantId, key: SocialPublishService.AUTO_COMMENTS_KEY }, select: { value: true } }).catch(() => null),
      this.viFor(tenantId),
    ]);
    return cleanAutoComments(row?.value ?? null, vi);
  }

  /** What each placeholder prints for this shop today. */
  async commentFactsFor(tenantId: string): Promise<CommentFacts> {
    const conn = await this.pageFor(tenantId);
    const { shop } = await this.postKitFor(tenantId, conn?.page.igUsername ?? null);
    const vi = await this.viFor(tenantId);
    let promo: string | null = null;
    if (this.settings) {
      try {
        const tz = (await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null))?.timezone ?? 'UTC';
        const today = salonYmd(new Date(), tz);
        const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
        const [dates, weekdays, firstVisit, group] = await Promise.all([
          this.settings.getDateDiscounts(tenantId), this.settings.getWeekdayDiscounts(tenantId),
          this.settings.getFirstVisitDiscount(tenantId), this.settings.getGroupDiscount(tenantId),
        ]);
        promo = promoLine({ today, weekday, dates, weekdays: weekdays as never, firstVisit, group }, vi);
      } catch { promo = null; }
    }
    return { salon: shop.name, bookingUrl: shop.bookingUrl ?? null, phone: shop.phone ?? null, address: shop.address ?? null, website: shop.website ?? null, promo };
  }

  /** Settings + facts + each template filled — what the settings screen and the composer show. */
  async autoCommentsView(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const [settings, facts] = await Promise.all([this.autoCommentsFor(tenantId), this.commentFactsFor(tenantId)]);
    const conn = await this.pageFor(tenantId);
    return {
      settings,
      facts,
      preview: settings.templates.map((t) => ({ id: t.id, on: t.on, channels: t.channels, text: fillComment(t.text, facts) })),
      /** Which channels can be commented on at all. */
      channels: { facebook: !!conn, instagram: !!conn?.page.igId },
    };
  }

  async saveAutoComments(user: AuthenticatedUser, dto: unknown) {
    const tenantId = this.tenantId(user);
    const vi = await this.viFor(tenantId);
    const next = cleanAutoComments(dto, vi);
    const value = { ...next, updatedAt: new Date().toISOString(), updatedBy: user.email ?? null };
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: SocialPublishService.AUTO_COMMENTS_KEY }, select: { id: true } }).catch(() => null);
    if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: value as never } });
    else await this.prisma.setting.create({ data: { tenantId, key: SocialPublishService.AUTO_COMMENTS_KEY, value: value as never } as never });
    await this.prisma.auditLog.create({
      data: { tenantId, userId: user.userId ?? null, action: 'content.auto_comments_updated', resourceType: 'tenant', resourceId: tenantId, metadata: { enabled: next.enabled, templates: next.templates.length, delayMin: next.delayMin, gapMin: next.gapMin, max: next.max } as never } as never,
    }).catch(() => undefined);
    return this.autoCommentsView(user);
  }

  private commentLogOf(r: unknown): CommentJob[] {
    const v = (r as { commentLog?: unknown } | null)?.commentLog;
    return Array.isArray(v) ? (v as CommentJob[]) : [];
  }

  /** Right after a post went live: decide the comments and queue them on the row. */
  private async queueComments(row: PostRow, fresh: PublishResult[], postedAt: Date): Promise<void> {
    try {
      const targets = fresh
        .filter((r): r is PublishResult & { id: string } => !!r && !r.error && !!r.id && r.via !== 'ig_direct' && (r.channel === 'facebook' || r.channel === 'instagram'))
        .map((r) => ({ channel: r.channel as 'facebook' | 'instagram', id: r.id }));
      if (!targets.length) return;
      const override = cleanPostComments((row as { comments?: unknown }).comments);
      const settings = await this.autoCommentsFor(row.tenantId);
      if (!override?.items && !settings.enabled) return;
      const facts = await this.commentFactsFor(row.tenantId);
      // rt631: the booking link under this post carries the post's own mark, so a booking made through it is counted for it
      const jobs = planComments({ settings, override, facts, targets, postedAt, bookingFor: (ch) => taggedBooking(facts.bookingUrl, ch, row.id) });
      if (!jobs.length) return;
      await this.posts?.update({ where: { id: row.id }, data: { commentLog: jobs as never } }).catch(() => undefined);
      this.log.log(`Post ${row.id}: ${jobs.length} comment(s) queued (first at ${jobs[0].dueAt})`);
    } catch (e) {
      this.log.warn(`comments for ${row.id}: ${(e as Error).message}`);
    }
  }

  /** One Graph call: the Page comments under its own post / Instagram media. */
  private async postComment(token: string, job: CommentJob): Promise<{ id: string } | { error: string }> {
    const r = await this.post(`${GRAPH}/${encodeURIComponent(job.targetId)}/comments`, new URLSearchParams({ message: job.text, access_token: token }), 20_000);
    if (r.ok && r.json?.id) return { id: r.json.id };
    return { error: this.graphError(r, job.channel === 'instagram' ? 'Instagram' : 'Facebook') };
  }

  /**
   * The minute sweep for comments: every recently posted row with a pending
   * comment that is due gets it written, one Graph call each, outcome kept
   * on the row. A permission error stops that row's remaining comments —
   * the same token will refuse them all — with the fix spelled out.
   */
  async runDueComments(now = new Date()): Promise<{ posted: number; failed: number }> {
    const since = new Date(now.getTime() - 3 * 24 * 3600_000);
    const rows = await this.posts?.findMany({
      where: { status: 'posted', postedAt: { gte: since } },
      select: { id: true, tenantId: true, commentLog: true },
      take: 300,
    }).catch(() => []) as { id: string; tenantId: string; commentLog: unknown }[];
    let posted = 0; let failed = 0;
    const tokens = new Map<string, string | null>();
    for (const r of rows ?? []) {
      const log = Array.isArray(r.commentLog) ? (r.commentLog as CommentJob[]) : [];
      const due = dueComments(log, now);
      if (!due.length) continue;
      if (!tokens.has(r.tenantId)) tokens.set(r.tenantId, (await this.pageFor(r.tenantId))?.token ?? null);
      const token = tokens.get(r.tenantId);
      const at = now.toISOString();
      let stopAll: string | null = null;
      for (const job of due) {
        if (stopAll) { Object.assign(job, { status: 'failed', error: stopAll, at }); failed++; continue; }
        if (!token) { Object.assign(job, { status: 'failed', error: 'Chưa kết nối Trang.', at }); failed++; continue; }
        const out = await this.postComment(token, job);
        job.attempts = (job.attempts ?? 0) + 1;
        if ('id' in out) { Object.assign(job, { status: 'posted', id: out.id, error: null, at }); posted++; continue; }
        const retry = commentRetryable(out.error) && job.attempts < 3;
        Object.assign(job, { status: retry ? 'pending' : 'failed', error: out.error, at, ...(retry ? { dueAt: new Date(now.getTime() + 10 * 60_000).toISOString() } : {}) });
        if (!retry) { failed++; if (!commentRetryable(out.error)) stopAll = out.error; }
      }
      if (stopAll) for (const j of log) if (j.status === 'pending') Object.assign(j, { status: 'failed', error: stopAll, at });
      await this.posts?.update({ where: { id: r.id }, data: { commentLog: log as never } }).catch(() => undefined);
    }
    if (posted || failed) this.log.log(`Post comments: ${posted} written, ${failed} failed`);
    return { posted, failed };
  }

  /** The team re-tries a post's failed comments (after reconnecting the Page). */
  async retryComments(user: AuthenticatedUser, postId: string) {
    const tenantId = this.tenantId(user);
    const row = await this.posts?.findFirst({ where: { id: postId, tenantId }, select: { id: true, commentLog: true } }).catch(() => null) as { id: string; commentLog: unknown } | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    const log = Array.isArray(row.commentLog) ? (row.commentLog as CommentJob[]) : [];
    const now = new Date().toISOString();
    for (const j of log) if (j.status === 'failed') Object.assign(j, { status: 'pending', attempts: 0, dueAt: now, error: null });
    await this.posts?.update({ where: { id: row.id }, data: { commentLog: log as never } });
    return { ok: true, comments: commentSummary(log) };
  }

  /**
   * A scheduledAt from the client as an instant. A full ISO instant (with Z or
   * an offset) is taken as-is; an OFFSETLESS "2026-09-02T20:00" is a wall time
   * and means 8pm AT THE SALON — the server's own zone must never decide when
   * a salon's post goes out.
   */
  private async whenOf(tenantId: string, scheduledAt: string): Promise<Date> {
    const sIn = String(scheduledAt ?? '');
    const wall = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(sIn);
    if (wall) {
      const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
      return wallTimeToUtcTz(wall[1], wall[2], t?.timezone || 'UTC');
    }
    return new Date(sIn);
  }

  private tenantId(user: AuthenticatedUser): string {
    const id = user?.tenantId;
    if (!id) throw new BadRequestException('Thiếu tenant.');
    return id;
  }

  /** Loose access: the model exists on deploy but not in the local client. */
  private get posts() {
    return (this.prisma as unknown as Record<string, {
      findMany: (a: unknown) => Promise<unknown>;
      findFirst: (a: unknown) => Promise<unknown>;
      create: (a: unknown) => Promise<unknown>;
      update: (a: unknown) => Promise<unknown>;
      updateMany: (a: unknown) => Promise<unknown>;
      deleteMany: (a: unknown) => Promise<unknown>;
      count: (a: unknown) => Promise<number>;
    }>).scheduledPost;
  }

  /** Loose access: the conversation models, present on deploy only. */
  private get messages() {
    return (this.prisma as unknown as Record<string, {
      findMany: (a: unknown) => Promise<unknown>;
    }>).contentMessage;
  }

  private get threads() {
    return (this.prisma as unknown as Record<string, {
      updateMany: (a: unknown) => Promise<unknown>;
    }>).contentThread;
  }

  /**
   * The open requests behind the held posts, in the client's own words.
   *
   * One query for the whole month rather than one per post. A red card that
   * cannot say WHAT was asked sends the reader hunting through the inbox for
   * it, which is how the red gets ignored.
   */
  private async holdsFor(tenantId: string, postIds: string[]): Promise<Map<string, HoldInfo>> {
    const out = new Map<string, HoldInfo>();
    if (!postIds.length) return out;
    const rows = await this.messages?.findMany({
      where: { tenantId, side: 'salon', subject: { in: postIds.map((id) => `post:${id}`) } },
      orderBy: { createdAt: 'desc' },
      take: 400,
      select: { subject: true, authorName: true, body: true, createdAt: true },
    }).catch(() => []) as { subject: string; authorName: string | null; body: string | null; createdAt: Date }[];
    // Newest first, so the first row seen for a post is the latest thing asked.
    for (const r of rows ?? []) {
      const id = String(r.subject ?? '').slice('post:'.length);
      if (!id || out.has(id)) continue;
      out.set(id, {
        at: r.createdAt,
        by: r.authorName ?? null,
        note: (r.body ?? '').trim().slice(0, 400) || null,
      });
    }
    return out;
  }

  /**
   * Close the conversation attached to a post.
   *
   * Called wherever the post itself leaves the red, so the calendar and the
   * team inbox cannot end up saying different things about the same request.
   * A no-op when there was never a thread.
   */
  private async closeThread(tenantId: string, subject: string, byName: string | null) {
    await this.threads?.updateMany({
      where: { tenantId, subject, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedByName: byName ?? 'Lumio' },
    }).catch(() => undefined);
  }

  /** The one page this tenant publishes to, with its live token. */
  /**
   * The facts a post about THIS salon may contain, and the block it opens with.
   *
   * Gathered here so a new post starts already carrying the right address,
   * phone, handle and link — the writer types the caption and nothing else. One
   * person writes for eight salons with eight tabs open; the way this goes
   * wrong is copying last week's post from another shop and rewriting only the
   * words above the contact block. Building that block removes the chance to
   * get it wrong, and shipping the facts alongside lets the screen name
   * anything typed that is not ours.
   */
  /** Public for rt357's autopilot: the same built footer and facts, never a second copy of the rules. */
  async postKitFor(tenantId: string, igUsername: string | null) {
    const [t, extraRow, profileRow, footerRow] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        // `contactPhone` lives on the tenant row, not in company_extra. Reading
        // it from the wrong place is why the first version of this block went
        // out with no phone line at all — silently, because a missing fact is
        // omitted rather than faked.
        select: { name: true, slug: true, city: true, market: true, businessType: true, contactPhone: true } as never,
      }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: 'company_extra' }, select: { value: true } }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: POST_FOOTER_KEY }, select: { value: true } }).catch(() => null),
    ]);
    const tenant = (t ?? {}) as {
      name?: string; slug?: string; city?: string | null; market?: string;
      businessType?: string; contactPhone?: string | null;
    };
    const extra = (extraRow?.value ?? {}) as { address?: string; website?: string };
    const profile = (profileRow?.value ?? {}) as { trade?: string };

    const shop: ShopFacts = {
      name: tenant.name ?? '',
      phone: tenant.contactPhone ?? null,
      address: extra.address ?? null,
      city: tenant.city ?? null,
      instagram: igUsername,
      // Printed. Some shops take no bookings through Lumio at all.
      website: extra.website ?? null,
      // Checked, never printed — a writer who pastes a booking CTA by hand can
      // paste another salon's, and that is unambiguous when it is wrong.
      // rt407: the salon's chosen booking link — its Lumio page, its own link, or
      // none at all for a marketing-only client that does not book through Lumio.
      bookingUrl: (await bookingLinkFor(this.prisma, tenantId)).url,
    };
    // The declared trade wins over the enum default: `businessType` is SALON
    // for every shop that never said otherwise, and generic salon hashtags on a
    // lash studio's post reach the wrong crowd.
    const industry = profile.trade || tenant.businessType || 'SALON';
    // The shop's own footer, when it has saved one, over the built block.
    return { shop, kit: applyFooter(buildPostKit(industry, tenant.market, shop), cleanFooter(footerRow?.value)) };
  }

  /** rt679 — one tenant's name, city, market and trade, for writing each channel's own text (channel-caption). */
  private captionCtx(tenantId: string): Promise<CaptionContext | null> {
    return captionContextFor(this.prisma, tenantId);
  }

  /**
   * Save the text every new post opens with, for this shop. Empty text puts
   * the built block back. Anyone on the shop may do this: it is the shop's
   * own address line, not the agency's method.
   */
  async saveFooter(user: AuthenticatedUser, text: unknown) {
    const tenantId = this.tenantId(user);
    const clean = cleanFooter(text);
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: POST_FOOTER_KEY }, select: { id: true } }).catch(() => null);
    if (!clean) {
      if (row?.id) await this.prisma.setting.delete({ where: { id: row.id } }).catch(() => undefined);
    } else {
      const value = { text: clean, updatedAt: new Date().toISOString(), updatedBy: user.email ?? null };
      if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: value as never } });
      else await this.prisma.setting.create({ data: { tenantId, key: POST_FOOTER_KEY, value: value as never } as never });
    }
    const conn = await this.pageFor(tenantId);
    const { kit } = await this.postKitFor(tenantId, conn?.page.igUsername ?? null);
    return { ok: true, custom: Boolean(kit.custom), postKit: kit };
  }

  /** rt544: the shop's footer kit and facts, as the composer gets them — for posts made outside the composer (the plan). */
  async kitForTenant(tenantId: string) {
    const conn = await this.pageFor(tenantId).catch(() => null);
    return this.postKitFor(tenantId, conn?.page.igUsername ?? null);
  }

  private async pageFor(tenantId: string): Promise<{ page: ConnectedPage; token: string } | null> {
    // Named `pg`, not `row`, deliberately: everywhere else in this file `row`
    // means a queued POST, and the one thing that must never happen is a page
    // id or token being read off a post. The lint in the isolation spec checks
    // for exactly that, so the two must not share a variable name.
    const pg = await this.prisma.messengerPage.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
      select: { pageId: true, igId: true, igUsername: true, pageName: true, enabled: true, pageToken: true },
    }).catch(() => null);
    if (!pg) return null;
    return {
      page: {
        pageId: pg.pageId, igId: pg.igId ?? null, igUsername: pg.igUsername ?? null,
        pageName: pg.pageName ?? null, enabled: pg.enabled,
      },
      token: pg.pageToken,
    };
  }

  // ---- what the stored token can actually DO --------------------------------

  /**
   * Scopes the live Page token carries, cached briefly per tenant.
   *
   * WHY THIS EXISTS
   *
   * A Page access token carries only the permissions granted at the moment it
   * was issued. Adding pages_manage_posts to the app in the Meta dashboard does
   * nothing for a token minted before that — so a salon can be looking at a
   * correctly configured app, a correctly written post, and a permanent failure,
   * with no way to tell the difference except by trying to publish and reading a
   * Graph error about Facebook Groups.
   *
   * Asking Meta what the token holds turns that into a fact on screen, and it
   * answers the only question that matters after a reconnect: did it work?
   *
   * Cached five minutes because the queue screen reloads on every edit and this
   * is a real network call whose answer changes about twice a year.
   *
   * KEYED BY THE TOKEN, NOT THE SALON
   *
   * It was keyed by tenant, which meant a salon that reconnected its Page and
   * came straight back to this screen was shown the OLD token's answer for up
   * to five minutes: "still missing — reconnect". They had just reconnected.
   * That is the exact moment a fix message is tested, and it failed the test.
   * A new token is a different key and gets a fresh answer.
   */
  private scopeCache = new Map<string, { at: number; scopes: string[] }>();

  private async grantedScopes(tenantId: string, token: string): Promise<string[] | null> {
    const key = `${tenantId}:${token.slice(-24)}`;
    const hit = this.scopeCache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.scopes;

    const appId = process.env.FB_APP_ID || '';
    const appSecret = process.env.FB_APP_SECRET || '';
    // Without the app credentials we cannot ask, and guessing would be worse
    // than saying nothing: a false "missing permission" sends the salon through
    // a reconnect that fixes nothing.
    if (!appId || !appSecret) return null;

    try {
      const res = await fetch(
        `${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}`
        + `&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
        { signal: AbortSignal.timeout(10_000) },
      );
      const j = await res.json().catch(() => null) as {
        data?: { scopes?: string[]; granular_scopes?: { scope: string }[] };
      } | null;
      if (!res.ok || !j?.data) return null;
      const scopes = [
        ...(j.data.scopes ?? []),
        ...((j.data.granular_scopes ?? []).map((g) => g.scope)),
      ];
      const uniq = Array.from(new Set(scopes));
      // Old tokens' entries are never read again; keep the map from growing
      // one entry per reconnect for the life of the process.
      for (const k of this.scopeCache.keys()) if (k.startsWith(`${tenantId}:`)) this.scopeCache.delete(k);
      this.scopeCache.set(key, { at: Date.now(), scopes: uniq });
      return uniq;
    } catch {
      return null;
    }
  }

  private channelsOf(row: { channels: unknown }): Channel[] {
    const raw = Array.isArray(row.channels) ? row.channels : [];
    return raw.filter((c): c is Channel => (CHANNELS as unknown[]).includes(c));
  }

  /**
   * The Google Business location this tenant may post to — looked up FROM the
   * tenant, like the Page, never off a post row. Null when not connected.
   */
  /**
   * rt680 — EVERY CONNECTED CHANNEL THAT CAN CARRY THIS POST.
   *
   * A post made from the plan went only where the plan's row said (Facebook and Instagram by default), even when the
   * shop had also connected its Google profile. The owner's rule: what the machine makes is scheduled on all the
   * channels the shop has connected. This adds, to the channels a post already has, each connected channel that would
   * accept it — read from this tenant's own connections, never another's.
   *
   *   · `strict` (the moment a post is locked on the calendar): a channel is added only if the publisher's own plan and
   *     Google's file check pass for it, so an added channel cannot be what stops the post.
   *   · TikTok is never added by the machine. TikTok requires the person publishing to choose the privacy of each video
   *     and confirm its checklist (tiktok.ts); a default chosen for them is against TikTok's posting rules. It is
   *     reported in `skipped` so the team is told to add it by hand.
   */
  async autoChannels(tenantId: string, draft: { message: string; media: MediaItem[] }, base: Channel[], strict = false): Promise<{ channels: Channel[]; skipped: { channel: Channel; why: string }[] }> {
    const out: Channel[] = [...new Set(base)];
    const skipped: { channel: Channel; why: string }[] = [];
    try {
      const [conn, gbp, tt, igd] = await Promise.all([this.pageFor(tenantId), this.googleFor(tenantId), this.tiktokFor(tenantId), this.igdFor(tenantId)]);
      const page = conn?.page ?? null;
      const connected: Record<Channel, boolean> = {
        facebook: Boolean(page?.pageId && page.enabled !== false),
        instagram: Boolean(page?.igId || igd),
        google: Boolean(gbp),
        tiktok: Boolean(tt && !tt.needsReconnect),
      };
      for (const ch of ['facebook', 'instagram', 'google'] as Channel[]) {
        if (out.includes(ch) || !connected[ch]) continue;
        if (!strict) { out.push(ch); continue; }
        const plan = planPublish({ channels: [ch], message: draft.message, media: draft.media }, page, gbp, tt, igd);
        let why = plan.ready ? null : plan.problems.join(' ');
        if (!why && ch === 'google') why = await this.googleGate(tenantId, draft.message, mediaForChannel('google', draft.media, null), { ack: null, enforceAi: false }).catch(() => 'Chưa kiểm được ảnh cho Google.');
        if (why) skipped.push({ channel: ch, why: String(why).slice(0, 240) }); else out.push(ch);
      }
      const video = draft.media.some((m) => m.kind === 'video');
      if (connected.tiktok && !out.includes('tiktok') && video) skipped.push({ channel: 'tiktok', why: 'bài có video: ở ô Làm bài của ngày này, chọn quyền riêng tư TikTok rồi duyệt là bài lên lịch TikTok (TikTok yêu cầu người đăng tự chọn cho từng video).' });
    } catch (err) { this.log.warn(`autoChannels ${tenantId}: ${(err as Error).message}`); }
    return { channels: out, skipped };
  }

  private async googleFor(tenantId: string): Promise<GoogleLocation | null> {
    if (!this.google) return null;
    return this.google.postingLocation(tenantId).catch(() => null);
  }

  /** rt746: which channels this shop has connected, yes or no. No token, id or name leaves here. */
  async connectedNow(tenantId: string): Promise<{ facebook: boolean; instagram: boolean; google: boolean; tiktok: boolean }> {
    const [pg, igd, google, tiktok] = await Promise.all([this.pageFor(tenantId), this.igdFor(tenantId), this.googleFor(tenantId), this.tiktokFor(tenantId)]);
    return { facebook: !!pg, instagram: !!pg?.page.igId || !!igd, google: !!google, tiktok: !!tiktok };
  }

  /** The TikTok connection this tenant holds — from the tenant, never the row. */
  /** rt500: the Instagram Login target, only when the salon's Page carries no Instagram. */
  private async igdFor(tenantId: string) {
    if (!this.igDirect) return null;
    return this.igDirect.targetFor(tenantId).catch(() => null);
  }

  private async tiktokFor(tenantId: string): Promise<TikTokTarget | null> {
    if (!this.tiktok) return null;
    return this.tiktok.targetFor(tenantId).catch(() => null);
  }

  /** rt682: the words TikTok will be sent for this post (its own short caption, no phone or link) — what its rules are judged on. */
  private async ttText(tenantId: string, message: string, channels: readonly string[]): Promise<string | null> {
    if (!channels.includes('tiktok')) return null;
    const cctx = await this.captionCtx(tenantId).catch(() => null);
    return cctx ? channelCaption('tiktok', message, cctx) : null;
  }

  /**
   * rt682 — TIKTOK ON A PLAN POST, CHOSEN AT APPROVAL. TikTok's Content Sharing Guidelines: the person posting picks the
   * privacy level themselves from the account's own options, with no default. So the machine never picks; the plan's
   * approval panel shows this shop's account and its options, and the staff's pick there is that choice.
   */
  async tiktokFacts(tenantId: string): Promise<{ target: TikTokTarget; creator: Awaited<ReturnType<TikTokService['creatorFor']>> } | null> {
    const target = await this.tiktokFor(tenantId);
    if (!target || !this.tiktok) return null;
    return { target, creator: (await this.tiktok.creatorFor(tenantId)) ?? target.creator };
  }

  /** rt684: one post's words as each channel will receive them — for the approval screen. This tenant's own context only. */
  async textsFor(tenantId: string, message: string): Promise<Record<CaptionChannel, string> | null> {
    const cctx = await this.captionCtx(tenantId).catch(() => null);
    return cctx ? channelCaptions(message, cctx) : null;
  }

  /** rt682: would TikTok take this post with these choices? The reason when not. Judged on the caption TikTok will receive. */
  async tiktokCheck(tenantId: string, draft: { message: string; media: MediaItem[] }, opts: TikTokPostOptions | null, /** rt709: the post also goes elsewhere — then a TikTok that is not connected is left out, not refused */ others = false): Promise<string | null> {
    const facts = await this.tiktokFacts(tenantId);
    if (others && (!facts || facts.target.needsReconnect)) return null;
    const target = facts ? { ...facts.target, creator: facts.creator } : null;
    const plan = planPublish({ channels: ['tiktok'], message: draft.message, media: draft.media, tiktok: opts, tiktokText: await this.ttText(tenantId, draft.message, ['tiktok']) }, null, null, target, null);
    return plan.ready ? null : plan.problems.join(' ') || 'TikTok chưa nhận được bài này.';
  }

  private tiktokOf(row: { tiktok?: unknown }): TikTokPostOptions | null {
    return cleanTikTokOptions(row.tiktok);
  }

  private googleOf(row: { google?: unknown }): GbpPostOptions | null {
    return cleanGbpOptions(row.google);
  }

  /**
   * What a Google button may point at for this shop: its own booking page and
   * its website. Read from the tenant, never from the post — the same rule as
   * every token and page id in this file.
   */
  private async gbpLinksFor(tenantId: string): Promise<GbpCtaContext> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } }).catch(() => null) as { slug?: string } | null;
    const ex = await this.prisma.setting.findFirst({ where: { tenantId, key: 'company_extra' }, select: { value: true } }).catch(() => null) as { value?: unknown } | null;
    const website = (ex?.value as { website?: string } | null)?.website ?? null;
    return {
      // rt407: no Lumio button on Google for a salon that does not book through Lumio.
      bookingUrl: (await bookingLinkFor(this.prisma, tenantId)).url,
      website: typeof website === 'string' && website.trim() ? website.trim() : null,
    };
  }

  /**
   * The post's media, normalised.
   *
   * Rows written before media[] existed carry a single `imageUrl`. Reading them
   * through here means the old rows keep publishing instead of silently losing
   * their picture on the deploy that added the column.
   */
  private mediaOf(row: { media: unknown; imageUrl?: string | null }): MediaRef[] {
    const raw = Array.isArray(row.media) ? row.media : [];
    const out = raw
      .filter((m): m is { url: string; kind?: string; driveUrl?: string; poster?: string } => Boolean(m) && typeof (m as { url?: unknown }).url === 'string')
      .map((m) => ({
        url: m.url.trim(),
        kind: m.kind === 'video' ? 'video' as const : 'image' as const,
        // The archive copy rides along; the sweep and the screen both read it.
        ...(typeof m.driveUrl === 'string' && m.driveUrl.trim() ? { driveUrl: m.driveUrl.trim() } : {}),
        // A video's still frame — https only, and only on a video.
        ...(m.kind === 'video' && typeof m.poster === 'string' && /^https:\/\//i.test(m.poster.trim()) ? { poster: m.poster.trim() } : {}),
      }))
      .filter((m) => m.url);
    if (out.length) return out;
    const legacy = (row.imageUrl ?? '').trim();
    return legacy ? [{ url: legacy, kind: 'image' as const }] : [];
  }

  // ---- what the salon sees --------------------------------------------------

  /**
   * The queue, and whether each row can actually go out.
   *
   * The check runs on READ, not only on save: a post written on Monday for
   * Friday can be broken by Thursday — the salon disconnects the Page, or
   * unlinks Instagram — and a queue that still shows a green "scheduled" for a
   * post that can no longer be delivered is a queue that lies.
   */
  /**
   * `sweepWas`: when the queue was last swept BEFORE this request woke it
   * (the controller sweeps first, then lists). That age is what the screen
   * reports, because it is the fact that explains a due post still sitting
   * there. The sweep itself is not in here: every read in list() names the
   * caller's tenant, and the sweep is the one job that must not.
   */
  /**
   * The number on the nav badge — and nothing else. The shell polled the
   * full queue for it: three hundred rows, four connection lookups and a
   * Meta Graph call, on every salon page, every five minutes, to draw one
   * digit. This is two counts. "Blocked" drafts (a channel that is not
   * connected) are not counted here; the queue screen still shows them.
   */
  async alertCount(user: AuthenticatedUser): Promise<{ alerts: number }> {
    const tenantId = this.tenantId(user);
    const n = await this.posts?.count({ where: { tenantId, status: { in: ['failed', 'expired'] } } }).catch(() => 0);
    return { alerts: Number(n) || 0 };
  }

  async list(user: AuthenticatedUser, sweepWas: Date | null = this.lastSweepAt) {
    const tenantId = this.tenantId(user);
    // Lumio staff get the extra affordance; the screen must know before it
    // draws a button, not find out from an error afterwards.
    const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
    const rows = await this.posts?.findMany({
      where: { tenantId },
      orderBy: { scheduledAt: 'asc' },
      take: 300,
    }).catch(() => []) as PostRow[];

    const cctx = await this.captionCtx(tenantId);
    const heldPromos = new Set((await loadPromos(this.prisma, tenantId)).runs.filter((x) => x.status === 'draft' || x.status === 'waiting').map((x) => x.id));
    // rt631: how many bookings came through each post's own link (this shop's appointments only)
    const codes = rows.filter((r) => r.status === 'posted').map((r) => postCode(r.id)).filter(Boolean);
    const booked = new Map<string, number>();
    if (codes.length) {
      const got = await (this.prisma as unknown as { appointment: { groupBy: (a: unknown) => Promise<{ utmContent: string | null; _count: { _all: number } }[]> } }).appointment
        .groupBy({ by: ['utmContent'], where: { tenantId, utmCampaign: POST_CAMPAIGN, utmContent: { in: codes } }, _count: { _all: true } }).catch(() => []);
      for (const g of got) if (g.utmContent) booked.set(g.utmContent, g._count._all);
    }
    const conn = await this.pageFor(tenantId);
    const gbp = await this.googleFor(tenantId);
    const tt = await this.tiktokFor(tenantId);
    const igd = await this.igdFor(tenantId);
    const gbpLinks = gbp ? await this.gbpLinksFor(tenantId) : { bookingUrl: null, website: null };

    // Can this connection publish at all? Asked before anything is attempted,
    // so the answer arrives on the screen rather than as a failed post — and so
    // a stale permission error can be recognised as stale.
    let missingScopes: string[] | null = null;
    let publishGap: { cause: GapCause; reconnectHelps: boolean } | null = null;
    if (conn) {
      const granted = await this.grantedScopes(tenantId, conn.token);
      if (granted) {
        const need = ['pages_manage_posts', ...(conn.page.igId ? ['instagram_content_publish'] : [])];
        missingScopes = need.filter((n) => !granted.includes(n));
        if (missingScopes.length) {
          // WHY it is missing decides what the screen tells the person to do.
          // "Reconnect" is only the fix when the person unticked the box; when
          // Meta never offered it, reconnecting is a treadmill. See
          // messenger/publish-grant.
          const row = await this.prisma.setting.findUnique({
            where: { tenantId_key: { tenantId, key: 'messenger_publish_grant' } },
          }).catch(() => null);
          const grant = (row?.value ?? null) as PublishGrant | null;
          publishGap = explainPublishGap(missingScopes, grant && typeof grant === 'object' && grant.scopes ? grant : null);
        }
      }
    }
    /**
     * The permission has since been granted, so any saved permission error is
     * history rather than an instruction.
     *
     * Telling somebody to reconnect a Page they just reconnected is how a fix
     * message stops being believed. The error text is still shown — it explains
     * why the post is sitting there — but the "do this" line is dropped.
     */
    const permissionFixed = missingScopes !== null && missingScopes.length === 0;

    // Only the held ones are looked up: a month of green posts must not cost a
    // second query over every conversation the salon ever had.
    const holds = await this.holdsFor(tenantId, (rows ?? []).filter((r) => r.heldAt).map((r) => r.id));
    const now = new Date();
    // A post that failed because Facebook blocked / dropped the account that
    // connected the Page: say WHOSE account, or the fix line names nobody.
    // Looked up only when such a row is on screen (stored after the first ask).
    const deadPage = (e: string | null | undefined) => Boolean(e) && classifyPageError({ message: e ?? '' }).lost;
    // ...but once the Page has been reconnected (or the daily check / a later
    // post proved the token alive) AFTER this row's failed try, that error is
    // history. Showing "Facebook is blocking the account" on a salon that has
    // just reconnected twice is how the fix line stops being believed.
    const health = this.messenger ? await this.messenger.healthFor(tenantId).catch(() => null) : null;
    const pageOkSince = health && !health.lost && health.state === 'ok' && health.at ? new Date(health.at) : null;
    const pageFixed = (r: PostRow) => {
      const touched = (r as { updatedAt?: Date | string | null }).updatedAt;
      return Boolean(pageOkSince && touched && deadPage(r.lastError) && pageOkSince.getTime() > new Date(touched).getTime());
    };
    const holder = this.messenger && (rows ?? []).some((r) => r.status !== 'posted' && deadPage(r.lastError) && !pageFixed(r))
      ? (await this.messenger.connectedBy(tenantId, true).catch(() => null))?.name ?? null
      : null;

    // rt500: two posts that would put the same thing on the same network (same caption or same first picture, within a week).
    const cands: DupCandidate[] = (rows ?? []).map((r) => ({ id: r.id, message: r.message, firstMedia: this.mediaOf(r)[0]?.url ?? null, channels: this.channelsOf(r), status: r.status, when: new Date(r.postedAt ?? r.scheduledAt) }));
    const dupWarn = (r: PostRow): string[] => {
      const me = cands.find((c) => c.id === r.id)!;
      const earlier = cands.filter((c) => c.id !== r.id && (c.status === 'posted' || c.status === 'publishing' || (c.status === 'scheduled' && c.when.getTime() < me.when.getTime())));
      const hit = duplicateOf({ ...me, status: 'scheduled' }, earlier);
      return hit ? [`Trùng với bài ngày ${hit.when.getUTCDate()}/${hit.when.getUTCMonth() + 1} (cùng caption hoặc cùng ảnh) — bài sau sẽ bị chặn, không đăng 2 lần.`] : [];
    };
    const posts = (rows ?? []).map((r) => {
      const media = this.mediaOf(r);
      const design = { spec: (r.designSpec ?? null) as { assetIds?: unknown[] } | null, state: (r as { designState?: string | null }).designState ?? null };
      const channels = this.channelsOf(r);
      const plan = planPublish({ unattended: r.status === 'scheduled', channels, message: r.message, media, tiktok: this.tiktokOf(r), tiktokText: cctx && channels.includes('tiktok') ? channelCaption('tiktok', r.message, cctx) : null }, conn?.page ?? null, gbp, tt, igd);
      return {
        id: r.id,
        ideaId: r.ideaId,
        channels,
        message: r.message,
        // rt679: what each channel will actually carry (or carried) — written from the stored text, never saved
        texts: cctx ? channelCaptions(r.message, cctx) : null,
        media,
        shape: shapeOf(media),
        scheduledAt: r.scheduledAt,
        status: r.status,
        attempts: r.attempts,
        lastError: r.lastError,
        // Meta's own words are kept; this is the sentence that says what to DO.
        // Replacing the raw text would remove the only precise string anybody
        // can search for when this reaches support.
        fix: (permissionFixed && /pages_manage_posts|instagram_content_publish|#200/i.test(r.lastError ?? '')) || pageFixed(r)
          ? null
          // Meta first, then Google: one row can only have failed on one of them,
          // and each explainer already refuses errors that are not its own.
          : ((f) => (f && holder && (deadPage(r.lastError) || /4854002|#368|xác nhận danh tính|confirm your identity/i.test(r.lastError ?? '')) ? `${f} — Tài khoản Facebook đã kết nối Trang: ${holder}.` : f))(explainMetaError(r.lastError) ?? explainGbpError(r.lastError)),
        /** True when the saved error is about a permission the token now has. */
        errorIsStale: (permissionFixed && /pages_manage_posts|instagram_content_publish|#200/i.test(r.lastError ?? '')) || pageFixed(r),
        results: Array.isArray(r.results) ? r.results : [],
        postedAt: r.postedAt,
        createdByName: r.createdByName,
        // The team's path (post-workflow): where it stands, whose it is, the
        // note nobody outside the team sees, and where the files were filed.
        stage: cleanStage(r.stage),
        writerName: r.writerName ?? null,
        designerName: r.designerName ?? null,
        teamNote: r.teamNote ?? null,
        driveFolderUrl: r.driveFolderUrl ?? null,
        tiktok: this.tiktokOf(r),
        google: this.googleOf(r),
        // The first comments: the post's own say, the queue and its outcomes.
        comments: cleanPostComments((r as { comments?: unknown }).comments),
        commentLog: this.commentLogOf(r).map((j) => ({ ...j, fix: j.status === 'failed' ? explainCommentError(j.error) : null })),
        commentSummary: commentSummary(this.commentLogOf(r)),
        // The files are gone from storage; the post itself is untouched on
        // Facebook. The screen draws a placeholder instead of a broken image.
        mediaPurged: Boolean(r.mediaPurgedAt),
        // rt604: what the reading view needs to show the whole post and offer "Thiết kế lại" on it
        wide: sizedUrl(design.spec, this.mediaOf(r)[0]?.url, 'wide'),
        designing: design.state === 'todo' && (r.status === 'draft' || r.status === 'scheduled'),
        // rt606: the design options the machine drew for this post, so one can be picked where the post is looked at
        designOptions: designOptionsOf(design.spec, media[0]?.url ?? null),
        // rt631: bookings made through this post's own link; null when the post went out before links were marked
        bookings: r.status === 'posted' && wasTagged((r as { commentLog?: unknown }).commentLog, r.id) ? booked.get(postCode(r.id)) ?? 0 : null,
        // rt619: for a video, how it was actually cut (and what to do when the new edit did not run)
        reelCut: (design.spec as { kind?: unknown } | null)?.kind === 'reel' && design.state === 'done' ? reelCutNote((design.spec as { reel?: unknown }).reel, (design.spec as { cut?: unknown }).cut, (design.spec as { redo?: unknown }).redo, (design.spec as { tpl?: unknown }).tpl) ?? undefined : undefined,
        // rt707: which music the video carries, by name
        reelMusic: (design.spec as { kind?: unknown } | null)?.kind === 'reel' && design.state === 'done' ? tuneName((design.spec as { tune?: unknown }).tune, (design.spec as { music?: unknown }).music) : undefined,
        // rt609: the one sentence the second look gave for its pick
        designWhy: typeof (design.spec as { judge?: { why?: unknown } } | null)?.judge?.why === 'string' ? String((design.spec as { judge: { why: string } }).judge.why).slice(0, 140) : undefined,
        // rt709: the channels this post will not go to because the shop has not connected them (or did not, once posted)
        skipped: r.status === 'draft' || r.status === 'scheduled' || r.status === 'failed' ? plan.skipped : [],
        // rt711: a post of a promotion the owner has not agreed to yet: it waits for them, not for "Duyệt"
        ...(r.status === 'draft' && heldPromos.has(String((design.spec as { promo?: { id?: unknown } } | null)?.promo?.id ?? '')) ? { promoWait: true } : {}),
        canRedesign: (r.status === 'draft' || r.status === 'scheduled') && design.state !== 'todo' && Array.isArray(design.spec?.assetIds) && design.spec.assetIds.length > 0,
        // Only meaningful while it is still waiting; a posted row's page state
        // says nothing about what already went out.
        blockers: r.status === 'draft' || r.status === 'scheduled' ? [...plan.problems, ...dupWarn(r)] : [],
        // The salon's sign-off, so the team calendar can show ✅ — and when
        // the post was last sent back for approval.
        approvedAt: (r as { approvedAt?: Date | null }).approvedAt ?? null,
        approvedByName: (r as { approvedByName?: string | null }).approvedByName ?? null,
        reviewRequestedAt: (r as { reviewRequestedAt?: Date | null }).reviewRequestedAt ?? null,
        /**
         * The client asked for something and nobody has said it is done.
         *
         * This is the red on the calendar, and it is also the reason the post
         * is not publishing — one field for both, so the colour can never
         * promise something the scheduler does not honour.
         */
        held: r.heldAt ? {
          at: r.heldAt,
          by: holds.get(r.id)?.by ?? null,
          note: holds.get(r.id)?.note ?? null,
        } : null,
        /**
         * Due, not sent, and no error — the reason, in words. Null for a
         * post that is not due or not scheduled. The screen shows this where
         * it would otherwise show nothing at all.
         */
        waiting: whyWaiting({ status: r.status, scheduledAt: r.scheduledAt, attempts: r.attempts, heldAt: r.heldAt, stage: cleanStage(r.stage) }, now, sweepWas),
      };
    });

    // Advice about a month laid end to end, kept separate from `blockers`:
    // crowding never stops a post, and mixing the two would train the salon to
    // ignore the ones that do.
    const live = posts.filter((p) => p.status === 'draft' || p.status === 'scheduled');
    const { shop, kit } = await this.postKitFor(tenantId, conn?.page.igUsername ?? null);
    return {
      // What a new post opens with, and the facts the screen checks a draft
      // against. `shop` names only THIS salon: the question a draft has to
      // answer is "is this ours?", never "whose is it?", and the second one
      // would put another client's details on this client's screen.
      postKit: { ...kit, shop },
      connected: conn ? {
        pageName: conn.page.pageName, igUsername: conn.page.igUsername,
        hasInstagram: Boolean(conn.page.igId), enabled: conn.page.enabled,
        // Null when we could not ask — which is not the same as "nothing is
        // missing", and the screen words it differently.
        missingScopes,
        /** Why they are missing, and whether reconnecting is the fix. */
        publishGap,
      } : null,
      /**
       * The Business Profile location, when the shop connected one under
       * Đánh giá Google. Separate from `connected`: a shop can have Google
       * and no Facebook Page, and the composer offers whichever exists.
       */
      google: gbp ? {
        title: gbp.title,
        // What the button points at unless the writer types a link. Sent so
        // the composer can SHOW the default rather than leave the field blank
        // — a blank field is what produced a Book button with no link.
        defaultButton: DEFAULT_GBP_BUTTON,
        bookingUrl: gbpLinks.bookingUrl,
        website: gbpLinks.website,
      } : null,
      /** The TikTok account, when connected: who it is and what it may post. */
      tiktok: tt ? { displayName: tt.displayName, username: tt.username, avatarUrl: tt.avatarUrl, needsReconnect: tt.needsReconnect, creator: tt.creator } : null,
      posts,
      /** The shop's first-comment templates, filled, for the composer's preview. */
      autoComments: await this.autoCommentsView(user).catch(() => null),
      /** When this process last swept the queue — null right after a restart. */
      sweep: { lastAt: sweepWas, stale: !sweepWas || now.getTime() - sweepWas.getTime() > SWEEP_STALE_MS },
      /** True for a Lumio support session: may delete published rows too. */
      canDeletePosted: isLumio || user.role === UserRole.SALON_ADMIN, // rt247: Xoá a posted post takes it down first
      // Taking a live post DOWN from Facebook / Instagram / Google: the owner or the Lumio team.
      canTakeDown: isLumio || user.role === UserRole.SALON_ADMIN,
      crowding: crowding(live.map((p) => ({ id: p.id, scheduledAt: p.scheduledAt, channels: p.channels }))),
    };
  }

  // ---- writing --------------------------------------------------------------

  async save(user: AuthenticatedUser, body: {
    id?: string; ideaId?: string | null; channels?: Channel[]; message?: string;
    media?: { url?: string; kind?: string; driveUrl?: string; poster?: string }[]; scheduledAt?: string; status?: string;
    stage?: string; writerName?: string; designerName?: string; teamNote?: string;
    tiktok?: unknown;
    google?: unknown;
    comments?: unknown;
  }, /** rt710: approved in one press — a TikTok with no privacy level chosen is left out, as when the clock sends it */ o: { unattended?: boolean; /** rt711: called by the promotion itself, right after the owner's yes */ promoAgreed?: boolean } = {}) {
    const tenantId = this.tenantId(user);
    const channels = (body.channels ?? ['facebook']).filter((c) => (CHANNELS as unknown[]).includes(c));
    // rt601: no national flag in anything Lumio posts for a shop — taken out where every post's text is saved
    const message = stripFlags(body.message ?? '').trim();
    let media = this.mediaOf({ media: body.media ?? [] });
    const when = body.scheduledAt ? await this.whenOf(tenantId, body.scheduledAt) : null;
    if (!message && !media.length) throw new BadRequestException('Bài chưa có nội dung.');
    if (!when || Number.isNaN(when.getTime())) throw new BadRequestException('Chưa chọn thời gian đăng.');
    if (!channels.length) throw new BadRequestException('Chọn ít nhất một nơi để đăng.');

    // The team's stage decides what status is allowed to say. "Schedule it"
    // on a post still in design is a request to lock it — so the stage moves
    // to ready; a post explicitly kept in writing/design stays a draft.
    const prevRow = body.id
      ? await this.posts?.findFirst({ where: { id: body.id, tenantId }, select: { id: true, status: true, media: true, stage: true, writerName: true, designerName: true, teamNote: true, tiktok: true, google: true, heldAt: true, approvedAt: true } })
        .catch(() => null) as { id: string; status: string; media: unknown; stage?: string | null; writerName?: string | null; designerName?: string | null; teamNote?: string | null; tiktok?: unknown; google?: unknown; heldAt?: Date | null; approvedAt?: Date | null } | null
      : null;
    let stage: Stage = cleanStage(body.stage, prevRow ? cleanStage(prevRow.stage) : 'ready');
    if (body.status === 'scheduled' && body.stage === undefined) stage = 'ready';
    const status = statusFor(stage, body.status === 'scheduled' ? 'scheduled' : 'draft');
    if (prevRow) media = keepDriveLinks(media, this.mediaOf({ media: prevRow.media }));
    // TikTok's decisions travel with the post; a save that omits them keeps
    // what the row had, so a drag or a stage change cannot erase a choice.
    const tiktokOpts: TikTokPostOptions | null = body.tiktok !== undefined
      ? cleanTikTokOptions(body.tiktok)
      : (prevRow ? cleanTikTokOptions((prevRow as { tiktok?: unknown }).tiktok) : null);
    // Same rule for the Google button: a save that does not mention it keeps
    // what the row had, so moving a post cannot silently reset its button.
    const googleOpts: GbpPostOptions | null = body.google !== undefined
      ? cleanGbpOptions(body.google)
      : (prevRow ? cleanGbpOptions((prevRow as { google?: unknown }).google) : null);
    // The first comments: same rule — a save that does not mention them keeps
    // what the row had; an explicit null puts the shop's templates back.
    const commentOpts: PostCommentOverride | null | undefined = body.comments !== undefined ? cleanPostComments(body.comments) : undefined;
    const workflow = {
      stage,
      writerName: typeof body.writerName === 'string' ? body.writerName.trim().slice(0, 80) || null : prevRow?.writerName ?? null,
      designerName: typeof body.designerName === 'string' ? body.designerName.trim().slice(0, 80) || null : prevRow?.designerName ?? null,
      teamNote: typeof body.teamNote === 'string' ? body.teamNote.trim().slice(0, 2000) || null : prevRow?.teamNote ?? null,
    };
    if (status === 'scheduled') {
      if (body.id && !o.promoAgreed) await this.promoGate(tenantId, body.id);
      // A slot in the past is not a schedule. The sweeper would send it within
      // the minute — "post at 09/09 10:00" chosen on the 16th means a typo,
      // never "post it now". "Post now" has its own path (publishNow).
      if (when.getTime() < Date.now() - PAST_GRACE_MS) {
        throw new BadRequestException('Giờ đăng đã qua — chọn một giờ trong tương lai, hoặc bấm "Đăng ngay".');
      }
      const year = yearSlips(message, when)[0];
      if (year) throw new BadRequestException(`${yearNote(year)} Sửa lại trong lời bài rồi duyệt.`);
      // Refuse at write time, while the person who wrote it is still looking at
      // it, rather than failing in a scheduler run nobody is watching.
      const conn = await this.pageFor(tenantId);
      const plan = planPublish({ unattended: o.unattended, channels, message, media, tiktok: tiktokOpts, tiktokText: await this.ttText(tenantId, message, channels), gbpAck: googleOpts?.ack ?? null }, conn?.page ?? null, await this.googleFor(tenantId), await this.tiktokFor(tenantId), await this.igdFor(tenantId));
      if (!plan.ready) throw new BadRequestException(plan.problems.join(' '));
      if (plan.plans.some((p) => p.channel === 'google')) {
        const g = await this.googleGate(tenantId, message, media, { ack: googleOpts?.ack ?? null, enforceAi: true });
        if (g) throw new BadRequestException(g);
        // The button, checked while the writer is still looking. This is the
        // refusal Google used to give hours later: a Book button needs a link.
        const cta = gbpCtaProblem(googleOpts, await this.gbpLinksFor(tenantId));
        if (cta) throw new BadRequestException(cta.vi);
      }
    }

    // The key is written only when there is something to write: the isolation
    // spec reads the create payload for anything token-shaped, and an empty
    // "tiktok: null" would trip it for nothing.
    const tiktokVal = tiktokOpts ?? (body.tiktok && typeof body.tiktok === 'object' ? body.tiktok : null);
    const data = {
      channels, message, media, imageUrl: null, scheduledAt: when, status, ...workflow,
      ...(tiktokVal ? { tiktok: tiktokVal as never } : {}),
      ...(googleOpts ? { google: googleOpts as never } : {}),
      ...(commentOpts !== undefined ? { comments: commentOpts as never } : {}),
    };
    if (body.id) {
      const owned = prevRow;
      if (!owned) throw new NotFoundException('Không tìm thấy bài này.');
      // A post that already went out is history. Editing it here would change
      // the record without changing what is on Facebook.
      if (owned.status === 'posted') throw new BadRequestException('Bài đã đăng rồi — không sửa được nữa.');
      // An edit resets the salon's sign-off and releases any comment-hold:
      // what they approved is not what will publish now, and the team acting
      // on the post IS the answer the hold was waiting for.
      await this.posts?.update({ where: { id: owned.id }, data: { ...data, attempts: 0, lastError: null, approvedAt: null, approvedByName: null, heldAt: null } });
      // Out of the red, so the conversation that put it there is closed with
      // it. Leaving the thread open would keep the team inbox nagging about a
      // request that has already been carried out.
      await this.closeThread(tenantId, `post:${owned.id}`, user.email ?? null);
      // The shop had a say on this post (a note, or a yes) and what they saw is
      // no longer what will publish: tell them, so the re-approval is asked
      // for, not hoped for. Only when the post is still on the calendar — a
      // draft pulled back to writing has nothing for them to approve yet.
      if (status === 'scheduled' && (owned.heldAt || owned.approvedAt)) {
        await this.announceReview(tenantId, owned.id, message, user).catch(() => undefined);
      }
      void this.archiveToDrive(owned.id).catch((e) => this.log.warn(`drive archive ${owned.id}: ${e instanceof Error ? e.message : e}`));
      return { ok: true, id: owned.id };
    }

    const created = await this.posts?.create({
      data: { tenantId, ideaId: body.ideaId ?? null, ...data, createdByName: user.email ?? null },
    }) as { id: string };
    if (created?.id) void this.archiveToDrive(created.id).catch((e) => this.log.warn(`drive archive ${created.id}: ${e instanceof Error ? e.message : e}`));
    return { ok: true, id: created?.id };
  }

  /**
   * Move a post along the team's path without re-sending its body.
   *
   * Locking it (stage → ready) schedules it only when it can actually go
   * out; otherwise it stays a draft and the caller is told why, in the same
   * words the composer uses. Stepping back from ready pulls it out of the
   * sweep at once.
   */
  /** rt711: a post of a promotion the owner has not agreed to (or has stopped) cannot be put out by any other button. */
  private async promoGate(tenantId: string, postId: string): Promise<void> {
    const row = await this.posts?.findFirst({ where: { id: postId, tenantId }, select: { designSpec: true } }).catch(() => null) as { designSpec?: { promo?: { id?: unknown } } | null } | null;
    const id = row?.designSpec?.promo?.id; if (typeof id !== 'string') return;
    const run = (await loadPromos(this.prisma, tenantId)).runs.find((r) => r.id === id);
    if (run?.status === 'running') return;
    throw new BadRequestException(run?.status === 'stopped' ? 'Khuyến mãi của bài này đã dừng nên bài không đăng được.' : 'Bài này thuộc khuyến mãi đang chờ chủ tiệm đồng ý. Chủ tiệm đồng ý là bài tự lên lịch.');
  }

  /**
   * "Gửi tiệm duyệt lại" — the team's half of the approval loop.
   *
   * The salon's note put the post on hold; the team fixed it. Until now the
   * only way back was a silent side effect of saving (which reset approval
   * and hoped the owner would notice the badge), and there was nothing that
   * said "we changed it, please look again". This is that button: the hold
   * lifts, the approval resets, the note thread gets a team reply and is
   * closed, and the owner's phone is told with a link straight to the post.
   */
  async requestReview(user: AuthenticatedUser, id: string, note?: string): Promise<{ ok: true; notified: boolean }> {
    const tenantId = this.tenantId(user);
    const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
    if (!isLumio) throw new BadRequestException('Chỉ team Lumio gửi bài cho tiệm duyệt.');
    const row = await this.posts?.findFirst({ where: { id, tenantId } }).catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    if (row.status !== 'scheduled') throw new BadRequestException('Bài phải ở trạng thái đã lên lịch (giai đoạn Sẵn sàng) thì tiệm mới duyệt được.');
    const notified = await this.announceReview(tenantId, id, row.message, user, note);
    return { ok: true, notified };
  }

  /**
   * The shared tail of "we changed it, please look again": approval and hold
   * reset, a team line under the post, the thread settled, the audit row, and
   * the owner's phone. Called by the button and by saving a held/approved post.
   */
  private async announceReview(tenantId: string, id: string, message: string, user: AuthenticatedUser, note?: string): Promise<boolean> {
    const now = new Date();
    await this.posts?.update({
      where: { id },
      data: { approvedAt: null, approvedByName: null, heldAt: null, reviewRequestedAt: now },
    });
    // The thread under the post: a team line the owner reads when they open
    // it, and the thread marked settled so the inbox stops counting it.
    const who = user.email ?? 'Lumio';
    const text = (String(note ?? '').trim() || 'Đã sửa xong theo góp ý của tiệm — mời tiệm xem lại và bấm duyệt ạ.').slice(0, 2000);
    const loose = this.prisma as unknown as Record<string, { create?: (a: unknown) => Promise<unknown>; upsert?: (a: unknown) => Promise<unknown> }>;
    await loose.contentMessage?.create?.({
      data: { tenantId, subject: `post:${id}`, side: 'lumio', authorId: user.userId ?? null, authorName: who, body: text, readByLumioAt: now },
    }).catch(() => undefined);
    await loose.contentThread?.upsert?.({
      where: { tenantId_subject: { tenantId, subject: `post:${id}` } },
      create: { tenantId, subject: `post:${id}`, lastMessageAt: now, lastSide: 'lumio', resolvedAt: now, resolvedByName: who },
      update: { lastMessageAt: now, lastSide: 'lumio', resolvedAt: now, resolvedByName: who },
    }).catch(() => undefined);
    await this.prisma.auditLog.create({
      data: { tenantId, userId: user.userId ?? null, action: 'content.review_requested', resourceType: 'scheduled_post', resourceId: id } as never,
    }).catch(() => undefined);
    let notified = false;
    // rt531: the owner who never installed the app reads email.
    void this.emailOwnerReview(tenantId, id, message, String(note ?? '').trim()).catch(() => false);
    if (this.push) {
      const title = message.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Bài đăng';
      await this.push.sendToTenant(tenantId, {
        title: 'Bài đã sửa xong — mời bạn duyệt',
        body: title,
        // Straight into the post, as a round: the tap on the phone is the review.
        url: `/salon/approve-posts?post=${encodeURIComponent(id)}`,
        tag: `post-review-${id}`,
      }, { exceptUserId: user.userId ?? null }).then(() => { notified = true; }).catch(() => undefined);
    }
    return notified;
  }

  async setStage(user: AuthenticatedUser, id: string, body: { stage: string; writerName?: string; designerName?: string; teamNote?: string }) {
    const tenantId = this.tenantId(user);
    const row = await this.posts?.findFirst({ where: { id, tenantId } }).catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    if (row.status === 'posted' || row.status === 'publishing') throw new BadRequestException('Bài đã đăng rồi — không đổi trạng thái được nữa.');
    const stage = cleanStage(body.stage, cleanStage(row.stage));
    let status = row.status;
    let blockers: string[] = [];
    if (stage === 'ready') {
      await this.promoGate(tenantId, row.id);
      const conn = await this.pageFor(tenantId);
      const gOpts = cleanGbpOptions((row as { google?: unknown }).google);
      const plan = planPublish({ channels: this.channelsOf(row), message: row.message, media: this.mediaOf(row), tiktok: this.tiktokOf(row), tiktokText: await this.ttText(tenantId, row.message, this.channelsOf(row)), gbpAck: gOpts?.ack ?? null }, conn?.page ?? null, await this.googleFor(tenantId), await this.tiktokFor(tenantId), await this.igdFor(tenantId));
      blockers = plan.ready ? [] : plan.problems;
      blockers = [...blockers, ...yearSlips(row.message, row.scheduledAt).map(yearNote)];
      if (plan.ready && plan.plans.some((p) => p.channel === 'google')) {
        const g = await this.googleGate(tenantId, row.message, mediaForChannel('google', this.mediaOf(row), row.designSpec), { ack: gOpts?.ack ?? null, enforceAi: true });
        if (g) blockers = [...blockers, g];
      }
      status = blockers.length === 0 ? 'scheduled' : 'draft';
    } else {
      status = 'draft';
    }
    const data: Record<string, unknown> = { stage, status };
    if (status === 'scheduled') Object.assign(data, { attempts: 0, lastError: null });
    if (typeof body.writerName === 'string') data.writerName = body.writerName.trim().slice(0, 80) || null;
    if (typeof body.designerName === 'string') data.designerName = body.designerName.trim().slice(0, 80) || null;
    if (typeof body.teamNote === 'string') data.teamNote = body.teamNote.trim().slice(0, 2000) || null;
    await this.posts?.updateMany({ where: { id, tenantId }, data });
    return { ok: true, stage, status, blockers };
  }

  /**
   * File this post's pictures and clips in the salon's Drive, in a folder
   * named for the day and the caption, and remember the links on the row.
   *
   * The reason: the same picture goes on the Google Business post and the
   * TikTok, and without this somebody re-downloads it from Facebook. Runs
   * after every save, copies only what is not copied yet, and never blocks
   * the save — Drive being slow is not the composer's problem.
   */
  async archiveToDrive(postId: string): Promise<{ copied: number }> {
    if (!this.drive || !(await this.drive.configured().catch(() => false))) return { copied: 0 };
    const row = await this.posts?.findFirst({ where: { id: postId } }).catch(() => null) as PostRow | null;
    if (!row) return { copied: 0 };
    const media = this.mediaOf(row);
    const todo = unarchived(media);
    if (!todo.length) return { copied: 0 };
    const tz = (await this.prisma.tenant.findUnique({ where: { id: row.tenantId }, select: { timezone: true } }).catch(() => null))?.timezone || 'America/Los_Angeles';
    const day = (() => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(row.scheduledAt); } catch { return row.scheduledAt.toISOString().slice(0, 10); } })();
    const folder = await this.drive.postFolder(row.tenantId, postFolderName(day, row.message));
    let copied = 0;
    const next = [...media];
    for (let i = 0; i < next.length; i += 1) {
      const m = next[i];
      if (m.driveUrl || !/^https?:\/\//i.test(m.url)) continue;
      try {
        const out = await this.drive.mirrorFromUrl(row.tenantId, m.url, mediaFileName(i, m), m.kind, folder.folderId);
        if (out?.url) { next[i] = { ...m, driveUrl: out.url }; copied += 1; }
      } catch (e) {
        this.log.warn(`drive copy failed for post ${postId} #${i + 1}: ${e instanceof Error ? e.message : e}`);
      }
    }
    await this.posts?.updateMany({ where: { id: postId }, data: { media: next, driveFolderUrl: folder.folderUrl } }).catch(() => undefined);
    return { copied };
  }

  /**
   * Catch up the Drive archive: posts of the last three weeks (and those still
   * ahead) whose pictures never reached Drive — because Drive was not
   * answering when they were saved. Not called automatically (see below).
   * Stops at the first sign Drive is still down.
   */
  async archiveMissing(limit = 30): Promise<{ posts: number; copied: number }> {
    if (!this.drive || !(await this.drive.configured().catch(() => false))) return { posts: 0, copied: 0 };
    const live = await this.drive.check().catch(() => ({ working: false, full: false }));
    if (!live.working || live.full) return { posts: 0, copied: 0 };
    const since = new Date(Date.now() - 21 * 86_400_000);
    const rows = (await this.posts?.findMany({
      where: { driveFolderUrl: null, scheduledAt: { gte: since } },
      orderBy: { scheduledAt: 'desc' }, take: 300,
    }).catch(() => [])) as PostRow[] | undefined;
    const todo = (rows ?? []).filter((r) => unarchived(this.mediaOf(r)).length > 0).slice(0, limit);
    let posts = 0, copied = 0;
    for (const r of todo) {
      try {
        const out = await this.archiveToDrive(r.id);
        if (out.copied) { posts += 1; copied += out.copied; }
      } catch (e) {
        this.log.warn(`drive catch-up stopped at ${r.id}: ${e instanceof Error ? e.message : e}`);
        break;
      }
    }
    if (posts) this.log.log(`Drive catch-up: ${copied} file(s) of ${posts} post(s) archived.`);
    return { posts, copied };
  }

  // 13/11/2026: archiveMissing is NOT run on a timer. Run automatically after
  // Drive was reconnected, it pulled whole clips into memory one post after
  // another and took the API down in a restart loop. Nothing calls it now.

  /**
   * Move one post to a new time — the drag on the month calendar.
   *
   * Its own endpoint rather than a full save, because dragging a card must not
   * require the client to send back the message and every media URL. A round
   * trip that re-posts the whole body is a round trip that can lose an edit.
   */
  async reschedule(user: AuthenticatedUser, id: string, scheduledAt: string) {
    const tenantId = this.tenantId(user);
    const when = await this.whenOf(tenantId, scheduledAt);
    if (Number.isNaN(when.getTime())) throw new BadRequestException('Thời gian không hợp lệ.');
    // A dragged post keeps its stage: one still being written or designed
    // moves day but stays a draft. Only a ready post is (re)armed.
    const cur = await this.posts?.findFirst({ where: { id, tenantId }, select: { stage: true } }).catch(() => null) as { stage?: string | null } | null;
    const ready = cleanStage(cur?.stage) === 'ready';
    if (ready && when.getTime() < Date.now() - PAST_GRACE_MS) {
      throw new BadRequestException('Giờ đăng đã qua — kéo bài sang một giờ trong tương lai.');
    }
    const r = await this.posts?.updateMany({
      where: { id, tenantId, status: { in: ['draft', 'scheduled', 'failed', 'expired'] } },
      data: ready
        ? { scheduledAt: when, status: 'scheduled', attempts: 0, lastError: null }
        : { scheduledAt: when },
    }).catch(() => ({ count: 0 })) as { count: number };
    if (!r?.count) throw new NotFoundException('Không đổi được — bài không tồn tại hoặc đã đăng.');
    return { ok: true };
  }

  async cancel(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const r = await this.posts?.updateMany({
      where: { id, tenantId, status: { in: ['draft', 'scheduled', 'failed', 'expired'] } },
      data: { status: 'cancelled' },
    }).catch(() => ({ count: 0 })) as { count: number };
    if (!r?.count) throw new NotFoundException('Không huỷ được — bài không tồn tại hoặc đã đăng.');
    return { ok: true };
  }

  /**
   * Take a post off the calendar — only if it never went out.
   *
   * A PUBLISHED POST IS A RECORD, NOT A QUEUE ITEM
   *
   * I first allowed deleting these and was wrong. Once a post is live it stops
   * being a plan and becomes the answer to "what did we actually publish?" —
   * the row carries the time it went out and the links to the real posts, and it
   * is what the weekly results read to say how many pieces went up with a link
   * anyone can open. Delete it and the week's record quietly shrinks.
   *
   * There is also the trap underneath: deleting the row would NOT delete the
   * post on Facebook. A salon that believes "delete" pulled an offer down will
   * not go and pull it down, and the offer keeps running. Refusing outright is a
   * better answer than a warning nobody reads.
   *
   * The clutter this was meant to solve is handled where it belongs — the
   * calendar can hide published posts from view without erasing them.
   *
   * For everything else — draft, scheduled, failed, expired, cancelled — the row
   * is deleted rather than hidden. There is nothing in a post nobody sent that
   * anybody comes back for.
   */
  async remove(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const row = await this.posts?.findFirst({ where: { id, tenantId } })
      .catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    // Mid-flight. Deleting the row now would leave a publish in progress with
    // nothing to write its result to, and possibly a live post nobody knows of.
    if (row.status === 'publishing') {
      throw new BadRequestException('Bài đang được đăng — chờ xong rồi mới xoá được.');
    }
    /**
     * rt247 — "xoá ở hệ thống thì trên nền tảng vẫn chưa tự xoá".
     *
     * Xoá a post that went up now takes it DOWN first, from every network it
     * is still on, and only then erases the row. Before, Xoá erased Lumio's
     * record and left the post live on Facebook / Instagram (a separate "Gỡ
     * khỏi trang" button did the real work), so the calendar and the Page
     * disagreed. If any network refuses, the row stays — marked with what is
     * still up and why — so nothing live is ever left without a record.
     * Owner or Lumio team only (the same rule as taking a post down).
     */
    const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
    let removed: string[] = [];
    if (row.status === 'posted') {
      if (!isLumio && user.role !== UserRole.SALON_ADMIN) {
        throw new BadRequestException('Chỉ chủ tiệm hoặc team Lumio được xoá bài đã đăng (bài sẽ bị gỡ khỏi trang).');
      }
      const out = await this.takeDownRow(user, tenantId, row, []);
      removed = out.removed;
      if (out.failed.length) {
        return { ok: false, wasPosted: true, kept: true, removed, failed: out.failed };
      }
    }
    // Scoped by tenant in the filter as well as the lookup: two checks, because
    // this one is not reversible.
    await this.posts?.deleteMany({ where: { id, tenantId } });
    if (row.status === 'posted') {
      await this.prisma.auditLog.create({
        data: { tenantId, userId: user.userId ?? null, action: 'content.post_deleted', resourceType: 'scheduled_post', resourceId: row.id, metadata: { removed, channels: this.channelsOf(row), postedAt: (row as { postedAt?: Date | null }).postedAt ?? null } as never } as never,
      }).catch(() => undefined);
    }
    return { ok: true, wasPosted: row.status === 'posted', kept: false, removed, failed: [] };
  }

  /**
   * GỠ KHỎI TRANG — take a published post DOWN from the networks it went to,
   * from Lumio, without logging in to the client's Facebook / Instagram /
   * Google. The row stays (it is the record of what went up, and the week's
   * results read it); each network it was taken down from is marked
   * "removed" with who and when, and the matching social_posts row gets its
   * deletedAt. TikTok's API cannot delete a video: it is reported, with the
   * link to delete it there.
   *
   * The owner or the Lumio team only. The page token comes from the tenant,
   * never from the post. One salon's rows only.
   */
  async takeDown(user: AuthenticatedUser, id: string, opts: { channels?: string[] } = {}) {
    const tenantId = this.tenantId(user);
    const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
    if (!isLumio && user.role !== UserRole.SALON_ADMIN) {
      throw new BadRequestException('Chỉ chủ tiệm hoặc team Lumio được gỡ bài đã đăng.');
    }
    const row = await this.posts?.findFirst({ where: { id, tenantId } }).catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    const out = await this.takeDownRow(user, tenantId, row, opts.channels ?? []);
    if (out.nothing) throw new BadRequestException('Bài này không còn trên kênh nào để gỡ.');
    return { removed: out.removed, failed: out.failed };
  }

  /** rt247: the take-down itself, shared by "Gỡ khỏi trang" and "Xoá" of a posted post. */
  private async takeDownRow(user: AuthenticatedUser, tenantId: string, row: PostRow, channels: string[]): Promise<{ removed: string[]; failed: { channel: string; error: string; url: string | null }[]; nothing: boolean }> {
    const results: PublishResult[] = Array.isArray(row.results) ? (row.results as PublishResult[]).map((r) => ({ ...r })) : [];
    const asked = channels.map((c) => String(c).toLowerCase());
    const live = results.filter((r) => r && r.id && !r.error && !r.removedAt && (!asked.length || asked.includes(r.channel)));
    if (!live.length) return { removed: [], failed: [], nothing: true };
    const needsMeta = live.some((r) => r.channel === 'facebook' || r.channel === 'instagram');
    const pg = needsMeta ? await this.pageFor(tenantId) : null;
    const who = user.supportSession ? `Lumio${user.email ? ` · ${user.email}` : ''}` : (user.email ?? null);
    const now = new Date().toISOString();
    const removed: string[] = [];
    const failed: { channel: string; error: string; url: string | null }[] = [];
    for (const r of live) {
      let err: string | null = null;
      try {
        if (r.channel === 'facebook' || r.channel === 'instagram') {
          if (!pg) err = 'Tiệm chưa kết nối Facebook Page — không gỡ được từ Lumio.';
          else err = await this.graphDelete(String(r.id), pg.token, r.channel === 'instagram' ? 'Instagram' : 'Facebook');
        } else if (r.channel === 'google') {
          if (!this.google) err = 'Google Business chưa được bật trên máy chủ.';
          else await this.google.deleteLocalPost(tenantId, String(r.id));
        } else if (r.channel === 'tiktok') {
          err = 'TikTok không cho phần mềm khác gỡ video — mở TikTok để xoá bài này.';
        } else {
          err = 'Kênh này chưa hỗ trợ gỡ từ Lumio.';
        }
      } catch (e) {
        err = e instanceof Error ? e.message.replace(/^Bad Request Exception:?\s*/i, '') : 'lỗi mạng';
      }
      if (err) { r.removeError = err; failed.push({ channel: r.channel, error: err, url: r.url ?? null }); }
      else { r.removedAt = now; r.removedBy = who; r.removeError = null; removed.push(r.channel); }
    }
    await this.posts?.updateMany({ where: { id: row.id, tenantId }, data: { results: results as never } });
    if (removed.length) {
      const sp = (this.prisma as unknown as { socialPost?: { updateMany: (a: unknown) => Promise<unknown> } }).socialPost;
      for (const r of live.filter((x) => x.removedAt)) {
        await sp?.updateMany({ where: { tenantId, platform: r.channel, externalId: String(r.id) }, data: { deletedAt: new Date(now) } }).catch(() => undefined);
      }
    }
    await this.prisma.auditLog.create({
      data: { tenantId, userId: user.userId ?? null, action: 'content.post_taken_down', resourceType: 'scheduled_post', resourceId: row.id, metadata: { removed, failed: failed.map((f) => ({ channel: f.channel, error: f.error.slice(0, 160) })), by: who } as never } as never,
    }).catch(() => undefined);
    return { removed, failed, nothing: false };
  }

  /** DELETE one Page post / photo / video / IG media. Null = gone (or was already). */
  private async graphDelete(objectId: string, token: string, network: string): Promise<string | null> {
    if (!/^[0-9_]+$/.test(objectId)) return `${network}: mã bài không hợp lệ.`;
    try {
      const res = await fetch(`${GRAPH}/${objectId}?access_token=${encodeURIComponent(token)}`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(20_000),
      });
      const json = await res.json().catch(() => null) as { success?: boolean; error?: { message?: string; code?: number; error_subcode?: number } } | null;
      if (res.ok && json?.success !== false) return null;
      // "Unsupported delete request / does not exist" for an object already gone counts as done.
      const e = json?.error;
      if (e && (e.code === 100 && (e.error_subcode === 33 || /does not exist|cannot be loaded/i.test(e.message ?? '')))) return null;
      const why = deleteRefusal(network, e);
      if (why) return why;
      return metaErrorText(e, `${network} ${res.status}`);
    } catch (e) {
      return `${network}: ${(e as Error).name === 'TimeoutError' ? 'không trả lời kịp — mở trang kiểm tra bài đã gỡ chưa' : 'lỗi mạng'}`;
    }
  }

  /** Send one now. Also the call that satisfies Meta's API-test requirement. */
  async publishNow(user: AuthenticatedUser, id: string, opts: { without?: string[] } = {}) {
    const tenantId = this.tenantId(user);
    let row = await this.posts?.findFirst({ where: { id, tenantId } }).catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    if (row.status === 'posted') throw new BadRequestException('Bài này đã đăng rồi.');
    if (row.status === 'publishing') throw new BadRequestException('Bài này đang được đăng, chờ một chút.');
    await this.promoGate(tenantId, row.id);
    const year = yearSlips(row.message, new Date())[0];
    if (year) throw new BadRequestException(`${yearNote(year)} Sửa lại trong lời bài rồi đăng.`);

    // "Post again, without Instagram": the one channel Meta is refusing is
    // dropped from THIS post so the rest goes out on time. The channel list is
    // changed for real (it shows that way afterwards), never silently skipped.
    const without = (opts.without ?? []).map((c) => String(c).toLowerCase());
    if (without.length) {
      const keep = this.channelsOf(row).filter((c) => !without.includes(c));
      if (!keep.length) throw new BadRequestException('Bài phải còn ít nhất một kênh để đăng.');
      await this.posts?.update({ where: { id: row.id }, data: { channels: keep as never } }).catch(() => undefined);
      row = { ...row, channels: keep } as PostRow;
      this.log.log(`Post ${row.id}: ${without.join(',')} dropped by ${user.userId}, now ${keep.join(',')}`);
    }

    // A press of "Post now" clears the wreckage of earlier attempts.
    //
    // Without this the button is a lie on exactly the rows that need it most: a
    // post that failed three times is past MAX_ATTEMPTS and a cancelled one is
    // not claimable, so the press returned "đang được đăng ở tiến trình khác" —
    // a message about a race that was not happening. The attempt counter and the
    // old error belong to a connection that has since been fixed; keeping them
    // would make the fresh attempt fail for a reason that no longer exists.
    await this.posts?.update({
      where: { id: row.id },
      data: { status: 'scheduled', attempts: 0, lastError: null },
    }).catch(() => undefined);

    const out = await this.deliver({ ...row, status: 'scheduled', attempts: 0, lastError: null });
    if (!out.ok) throw new BadRequestException(out.error ?? 'Đăng không thành công.');
    return out;
  }

  // ---- the scheduler --------------------------------------------------------

  /** When the sweep last ran in THIS process. Null until the first tick. */
  lastSweepAt: Date | null = null;
  private sweeping = false;

  /**
   * Sweep now if the minute timer has not lately, and say when it last did.
   *
   * A page opening is the surest sign the process is awake. On a host that
   * sleeps between requests the timer stops with it, and a due post sits
   * until somebody looks — so looking is what sends it. Not awaited: the
   * screen must not wait on Facebook. Claims make a double sweep harmless.
   */
  sweepIfStale(now = new Date()): Date | null {
    const was = this.lastSweepAt;
    if (this.sweeping) return was;
    if (was && now.getTime() - was.getTime() < SWEEP_STALE_MS) return was;
    this.sweeping = true;
    // Comments ride the same wake-up: a host that slept through the minute
    // timer writes the overdue ones when somebody opens the queue.
    this.runDue(now).catch(() => undefined)
      .then(() => this.runDueComments(now).catch(() => undefined))
      .finally(() => { this.sweeping = false; });
    return was;
  }

  /** Called every minute. Cross-tenant by nature; each send re-reads its own tenant's page. */
  async runDue(now = new Date()): Promise<{ sent: number; failed: number; expired: number }> {
    this.lastSweepAt = now;
    const rows = await this.posts?.findMany({
      where: { status: 'scheduled', scheduledAt: { lte: now } },
      orderBy: { scheduledAt: 'asc' },
      take: 50,
    }).catch(() => []) as PostRow[];

    const { send, expired } = dueNow(rows ?? [], now);
    for (const e of expired) {
      await this.posts?.update({
        where: { id: e.id },
        data: { status: 'expired', lastError: 'Quá hạn đăng — hệ thống không đăng bài cũ vào ngày khác.' },
      }).catch(() => undefined);
    }

    let sent = 0; let failed = 0;
    for (const p of send) {
      const full = (rows ?? []).find((r) => r.id === p.id)!;
      // rt335: "Mây · Luôn hỏi" — a post the salon has not approved waits.
      const level = this.autonomy ? await this.autonomy.levelFor(full.tenantId, 'may').catch(() => null) : null;
      // rt357: a post the autopilot planned waits for the week's yes (or "Tự làm hết").
      if (!autopilotMayPublish(full as { autopilot?: boolean | null; approvedAt?: Date | null })) {
        const why = 'Chờ chủ tiệm duyệt tuần — bài do Lumio tự lên lịch.';
        if (full.lastError !== why) await this.posts?.update({ where: { id: full.id }, data: { lastError: why } }).catch(() => undefined);
        continue;
      }
      if (!postMayPublish(level, full.approvedAt ?? null)) {
        const why = 'Chờ tiệm duyệt — Văn phòng AI: Mây đang ở mức "Luôn hỏi".';
        if (full.lastError !== why) await this.posts?.update({ where: { id: full.id }, data: { lastError: why } }).catch(() => undefined);
        continue;
      }
      const out = await this.deliver(full, true).catch(() => ({ ok: false, error: 'lỗi không xác định', results: [] }));
      if (out.ok) sent += 1; else failed += 1;
    }
    if (sent || failed || expired.length) {
      this.log.log(`Scheduled posts: ${sent} sent, ${failed} failed, ${expired.length} expired`);
    }
    return { sent, failed, expired: expired.length };
  }

  // ---- storage retention ----------------------------------------------------

  /**
   * Delete the uploaded pictures of posts that went out long enough ago.
   *
   * Cross-tenant by nature, like the publish sweep. Runs on the slow clock: this
   * is housekeeping, and a day late costs nothing.
   *
   * The decision of WHAT may go lives in media-retention.ts and is tested there
   * — it is the part where a mistake deletes a salon's picture before their post
   * has run, or deletes a file that was never ours.
   */
  async purgeOldMedia(now = new Date()): Promise<{ files: number; posts: number }> {
    const publicBase = await basesOf(this.uploads).catch(() => [] as string[]);
    if (!publicBase.length) return { files: 0, posts: 0 };

    const days = Number(process.env.MEDIA_RETENTION_DAYS || DEFAULT_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS;
    const rows = await this.posts?.findMany({
      // Everything still holding a claim on a file has to be in this set, not
      // just the expired rows: the plan keeps any file another post still needs.
      where: { OR: [{ mediaPurgedAt: null }, { status: { not: 'posted' } }] },
      orderBy: { postedAt: 'asc' },
      take: 2000,
      select: { id: true, status: true, postedAt: true, mediaPurgedAt: true, media: true, imageUrl: true, designSpec: true },
    }).catch(() => []) as (PostRow & { media: unknown })[];

    const forPlan: RetentionPost[] = (rows ?? []).map((r) => ({
      id: r.id,
      status: r.status,
      postedAt: r.postedAt ?? null,
      mediaPurgedAt: r.mediaPurgedAt ?? null,
      // rt596: the wide cover drawn for Google goes when the post's own pictures go
      mediaUrls: [...this.mediaOf(r).map((m) => m.url), ...sizedUrls(r.designSpec)],
    }));

    const plan = planPurge(forPlan, publicBase, now, days);
    if (!plan.postIds.length) return { files: 0, posts: 0 };

    // rt364: a file that belongs to another part of Lumio — the salon's photo
    // library, an AI-video upload, an autopilot item imported from either — is
    // never deleted just because a post used it.
    const db = this.prisma as unknown as Record<string, { findMany: (a: unknown) => Promise<{ url: string }[]> } | undefined>;
    const owned = await Promise.all([
      db.mediaLibraryItem?.findMany({ where: { url: { in: plan.urls } }, select: { url: true } }).catch(() => []) ?? [],
      db.avFootage?.findMany({ where: { url: { in: plan.urls } }, select: { url: true } }).catch(() => []) ?? [],
      db.autopilotAsset?.findMany({ where: { url: { in: plan.urls }, source: { in: ['library', 'footage', 'shop_sent'] } }, select: { url: true } }).catch(() => []) ?? [],
    ]);
    const keep = new Set(owned.flat().map((r) => r.url));
    const paths = plan.urls
      .filter((u) => !keep.has(u))
      .map((u) => storagePathOf(u, publicBase))
      .filter((p): p is string => Boolean(p));
    const out = await this.uploads.deletePaths(paths).catch(() => ({ deleted: 0, failed: paths.length }));

    await this.posts?.updateMany({
      where: { id: { in: plan.postIds } },
      data: { mediaPurgedAt: now },
    }).catch(() => undefined);

    if (out.deleted || plan.postIds.length) {
      this.log.log(`Media retention: ${out.deleted} file(s) deleted, ${plan.postIds.length} post(s) marked, ${out.failed} failed.`);
    }
    return { files: out.deleted, posts: plan.postIds.length };
  }

  // ---- delivery -------------------------------------------------------------

  private async deliver(saved: PostRow, /** rt709: sent by the clock, nobody at the screen */ unattended = false): Promise<{ ok: boolean; error: string | null; results: PublishResult[] }> {
    // rt601: and again where it is sent, so a post written before the rule (or by any other path) carries none either
    const row: PostRow = { ...saved, message: stripFlags(saved.message) };
    const asked = this.channelsOf(row);
    const media = this.mediaOf(row);
    const ttText = await this.ttText(row.tenantId, row.message, asked);
    const look = async () => {
      const [conn, gbp, tt, igd] = [await this.pageFor(row.tenantId), await this.googleFor(row.tenantId), await this.tiktokFor(row.tenantId), await this.igdFor(row.tenantId)];
      return { conn, gbp, plan: planPublish({ channels: asked, message: row.message, media, tiktok: this.tiktokOf(row), tiktokText: ttText, unattended }, conn?.page ?? null, gbp, tt, igd) };
    };
    let seen = await look();
    // rt709: a channel about to be left out is looked up once more — a lookup that failed reads the same as "not connected", and a post is sent only once
    if (seen.plan.skipped.length) seen = await look();
    const { conn, gbp } = seen; const plan: PublishPlan = seen.plan;
    const channels = asked.filter((c) => !plan.skipped.some((x) => x.channel === c));
    if (plan.ready && plan.skipped.length) this.log.log(`Post ${row.id}: left out ${plan.skipped.map((x) => `${x.channel} (${x.reason})`).join(', ')}`);
    // A Meta channel that planned OK has a Page behind it (the planner refuses
    // otherwise); the second clause only keeps the compiler honest about `conn`.
    // rt500: an Instagram on Instagram Login needs no Page.
    const needsMeta = plan.plans.some((p) => p.channel === 'facebook' || (p.channel === 'instagram' && !String(p.targetId ?? '').startsWith(IG_DIRECT_PREFIX)));
    if (!plan.ready || (needsMeta && !conn)) {
      const error = plan.problems.join(' ') || 'Chưa kết nối Trang.';
      await this.fail(row, error);
      return { ok: false, error, results: [] };
    }
    // Google's file gate runs again at send time — the picture's host may
    // have changed the file since a person last looked. The MODEL's opinion
    // does not run again as a refusal: this post has already passed a person
    // and the word list, and a second thought from a vision model at 5pm is
    // not worth a silent failure nobody is watching (see gbp-screen).
    // rt596: Google shows a post's picture landscape, so it is sent the cover drawn wide for it (when one was).
    const gMedia = mediaForChannel('google', media, row.designSpec);
    if (channels.includes('google')) {
      const g = await this.googleGate(row.tenantId, row.message, gMedia, { ack: this.gbpOf(row)?.ack ?? null, enforceAi: false });
      if (g) { await this.fail(row, g); return { ok: false, error: g, results: [] }; }
    }

    // rt500: the same post twice on the same network — the same caption or the
    // same first picture already went out this week — is refused here, before
    // anything is claimed, with the day of the one already live.
    const dup = await this.duplicateLive(row, channels, media);
    if (dup) { await this.fail(row, dup, Array.isArray(row.results) ? row.results as PublishResult[] : [], true); return { ok: false, error: dup, results: [] }; }

    // Claim it first. Two scheduler instances running the same minute must not
    // both publish: a duplicate post is visible to every follower the salon has.
    //
    // 'cancelled' and 'expired' are claimable because publishNow() deliberately
    // moves a row back into 'scheduled' before calling here — a human pressing
    // "Post now" on a cancelled post means exactly "send this anyway". They stay
    // OUT of the scheduler's own sweep (see dueNow), which only ever takes
    // 'scheduled'. Only 'posted' and 'publishing' are never claimable: one has
    // already gone out, the other is going out right now.
    const claimed = await this.posts?.updateMany({
      where: { id: row.id, status: { in: ['draft', 'scheduled', 'failed', 'cancelled', 'expired'] } },
      data: { status: 'publishing', attempts: { increment: 1 } },
    }).catch(() => ({ count: 0 })) as { count: number };
    if (!claimed?.count) return { ok: false, error: 'Bài đang được đăng ở tiến trình khác.', results: [] };

    // What an earlier attempt already got through to is not sent again. A
    // Facebook post that went live on the try whose Instagram half failed
    // stays exactly one Facebook post; only Instagram is tried now.
    const prior = priorSuccesses(row.results) as PublishResult[];
    const fresh: PublishResult[] = [];
    // rt679: each channel gets its own text from the one stored post — layout, contact lines and hashtags that fit it
    const cctx = await this.captionCtx(row.tenantId);
    const say = (ch: CaptionChannel) => (cctx ? channelCaption(ch, row.message, cctx) : row.message);
    for (const p of stillDue(plan.plans, prior)) {
      const r = p.channel === 'google'
        ? await this.toGoogle(row.tenantId, say('google'), gMedia, this.googleOf(row))
        : p.channel === 'tiktok'
          ? await this.toTikTok(row.tenantId, say('tiktok'), media, this.tiktokOf(row))
          : p.channel === 'facebook'
            ? await this.toFacebook(p.targetId!, conn!.token, say('facebook'), media, await this.forFacebookGrid(row, media))
            : await this.toInstagramGuarded(row, p.targetId!, conn?.token ?? null, instagramMedia(media), say('instagram'));
      fresh.push(r);
    }
    const results = [...prior, ...fresh];

    const bad = fresh.filter((r) => r.error);
    this.notePageHealth(row.tenantId, fresh, conn?.page.pageName ?? null);
    if (bad.length) {
      // Partial delivery is recorded exactly as it happened. Rewriting it as a
      // clean failure would hide a post that really is live on Facebook.
      const error = bad.map((b) => `${b.channel}: ${b.error}`).join(' · ');
      await this.fail(row, error, results, !retryable(fresh));
      return { ok: false, error, results };
    }

    const postedAt = new Date();
    await this.posts?.update({
      where: { id: row.id },
      data: { status: 'posted', postedAt, results: results as never, lastError: null },
    }).catch(() => undefined);
    await this.recordSocialPosts(row, fresh, postedAt, media);
    await this.queueComments(row, fresh, postedAt);
    return { ok: true, error: null, results };
  }

  /**
   * The month's report counts posts from social_posts (marketing/social-posts.ts).
   * A post Lumio just put up is written there NOW, under this tenant, so the
   * count includes it before any channel sync runs. Best-effort: publishing
   * never fails over bookkeeping.
   */
  private async recordSocialPosts(row: PostRow, fresh: PublishResult[], postedAt: Date, media: MediaItem[]): Promise<void> {
    try {
      const db = this.prisma as unknown as {
        tenant: { findUnique: (a: unknown) => Promise<{ timezone?: string | null } | null> };
        socialPost?: { count: (a: unknown) => Promise<number>; create: (a: unknown) => Promise<unknown>; updateMany: (a: unknown) => Promise<unknown> };
      };
      if (!db.socialPost) return;
      const tenant = await db.tenant.findUnique({ where: { id: row.tenantId }, select: { timezone: true } }).catch(() => null);
      const thumb = media.find((m) => m && typeof (m as { url?: unknown }).url === 'string')?.url ?? row.imageUrl ?? null;
      for (const r of fresh) {
        if (!r || r.error || r.unsure || !r.id) continue;
        const post = lumioPostRow({ channel: r.channel, id: r.id, url: r.url, postedAt, caption: row.message, thumbnail: thumb, tz: tenant?.timezone ?? null, type: r.channel === 'tiktok' ? 'video' : null });
        if (!post) continue;
        const where = { tenantId: row.tenantId, platform: post.platform, externalId: post.externalId };
        if (await db.socialPost.count({ where })) {
          await db.socialPost.updateMany({ where, data: { publishedVia: 'lumio', scheduledPostId: row.id } });
        } else {
          await db.socialPost.create({ data: { tenantId: row.tenantId, ...post, publishedVia: 'lumio', scheduledPostId: row.id } });
        }
      }
    } catch (e) {
      this.log.warn(`social_posts bookkeeping for ${row.id}: ${(e as Error).message}`);
    }
  }

  /**
   * A Meta error that means "this Page token is dead" (role lost, Business
   * 2FA, expired, revoked) is recorded as the Page's health; a Meta post that
   * went through clears a stale "lost". Fire-and-forget — bookkeeping never
   * decides the post's fate — and scoped to this row's tenant only.
   */
  private notePageHealth(tenantId: string, fresh: PublishResult[], pageName: string | null): void {
    if (!this.messenger) return;
    const meta = fresh.filter((r) => r.channel === 'facebook' || r.channel === 'instagram');
    if (!meta.length) return;
    const dead = meta.find((r) => r.error && classifyPageError({ message: r.error }).lost);
    if (dead) {
      this.messenger.recordPageHealth(tenantId, { message: dead.error ?? '' }, pageName).catch(() => undefined);
    } else if (meta.some((r) => !r.error && !r.unsure)) {
      this.messenger.recordPageHealth(tenantId, null, pageName).catch(() => undefined);
    }
  }

  private async fail(row: PostRow, error: string, results: PublishResult[] = [], stop = false) {
    const attempts = (row.attempts ?? 0) + 1;
    await this.posts?.update({
      where: { id: row.id },
      data: {
        // Back to 'scheduled' while retries remain, so the next sweep picks it
        // up; 'failed' only when we have stopped trying, so the word on screen
        // means "this needs you" rather than "it may still fix itself".
        // `stop` is the network-did-not-answer case: retrying blind is how a
        // post goes up twice, so it waits for a person.
        status: stop || attempts >= MAX_ATTEMPTS ? 'failed' : 'scheduled',
        lastError: error.slice(0, 500),
        results: results as never,
      },
    }).catch(() => undefined);
  }

  // ---- Google policy ----------------------------------------------------------

  /**
   * What the composer asks while the writer types: the text Google would get,
   * what was stripped, and every word-list finding. No network, no model —
   * cheap enough to call on every pause. `ai: true` adds the model's look at
   * the photo and the caption, for the "Kiểm duyệt" button.
   */
  async googleCheck(
    user: AuthenticatedUser,
    body: { message?: string; media?: { url?: string; kind?: string }[]; ai?: boolean; ack?: unknown },
  ): Promise<GbpCheck & { ai: ScreenVerdict | null; aiCode: string | null; openRisks: Issue[]; aiOff: boolean }> {
    const tenantId = this.tenantId(user);
    const media = this.mediaOf({ media: body.media ?? [] });
    const check = checkGbpPost(body.message ?? '', media);
    const ack = Array.isArray(body.ack) ? body.ack.filter((c): c is string => typeof c === 'string') : [];
    let ai: ScreenVerdict | null = null;
    if (body.ai && check.blockers.length === 0) {
      const photo = media.find((m) => m.kind === 'image')?.url ?? null;
      if (photo) {
        const p = await this.googleImageProblem(photo);
        if (p) check.blockers.push({ code: 'file', level: 'hard', vi: p, en: p });
      }
      if (check.blockers.length === 0) ai = await this.googleScreen(tenantId, check.summary, photo);
    }
    // What still stands in the way, after what the team has already accepted.
    const open = unacceptedRisks(check.risks, ack);
    // Filed under the POST, so the acceptance survives the model rewording
    // its objection at lock and send time. See postAckCode. A hard finding is
    // an acceptable objection too now — shown as high risk, with the button
    // (see the note on screenHardRefusal in ./gbp-screen).
    const aiCode = ai && (ai.blockers.length || ai.hard.length) ? postAckCode(check.summary, media.find((m) => m.kind === 'image')?.url ?? null) : null;
    const aiText = ai ? screenRefusal(ai) ?? '' : '';
    return {
      ...check,
      ai,
      /** The code to send back in `ack` to accept the model's objection. */
      aiCode,
      /** Risks nobody has accepted yet — what the composer must still ask about. */
      openRisks: aiCode && !ack.includes(aiCode) ? [...open, { code: aiCode, level: 'risky' as const, vi: aiText, en: aiText }] : open,
      aiOff: !process.env.ANTHROPIC_API_KEY,
    };
  }

  /**
   * The gate every Google post passes before it is locked and again before
   * it is sent: the file's headers, then the model's look. The refusal, or
   * null. The word list ran already inside planPublish.
   */
  private async googleGate(
    tenantId: string,
    message: string,
    media: MediaItem[],
    opts: { ack: readonly string[] | null; enforceAi: boolean },
  ): Promise<string | null> {
    const photo = gbpPhotoOf(media);
    if (photo) {
      const p = await this.googleImageProblem(photo);
      if (p) return `Google Business: ${p}`;
    }
    const summary = checkGbpPost(message, media).summary;
    const ack = opts.ack ?? [];
    const v = await this.googleScreen(tenantId, summary, photo);
    // A hard finding used to be refused before any acceptance was looked at.
    // It is now an acceptable objection like the rest — flagged high risk in
    // the composer, and logged here so a suspension can be traced to the
    // acceptance that let it through.
    const hard = screenHardRefusal(v);
    if (hard) this.log.warn(`gbp hard finding for ${tenantId} (${opts.enforceAi ? 'lock' : 'send'} time, acceptable): ${hard}`);
    if (!v || v.ok) return null;
    // The team's acceptance is keyed to the post, so it survives the model
    // rewording its objection at lock and send time.
    if (ack.includes(postAckCode(summary, photo))) return null;
    const said = screenRefusal(v);
    if (!said) return null;
    const legacy = screenAckCode(v);
    if (legacy && ack.includes(legacy)) return null;
    if (!opts.enforceAi) {
      // Send time: the model's word is a note in the log, never the reason a
      // salon's post did not go out while nobody was at the screen.
      this.log.warn(`gbp screen at send time for ${tenantId} (not enforced): ${said}`);
      return null;
    }
    return `${said} — team Lumio có thể bấm "Tôi hiểu, vẫn đăng" nếu bài này thật sự ổn.`;
  }

  /** The post's stored Google options, validated. */
  private gbpOf(row: { google?: unknown }): GbpPostOptions | null {
    return cleanGbpOptions(row.google);
  }

  /**
   * Ask the picture's host what it is. Google fetches the file itself and
   * refuses anything but a JPG/PNG of 10 KB – 5 MB, an hour after the writer
   * has left — so the same question is asked here first. Null when the host
   * will not say (a CDN that answers HEAD with nothing): not proof of a
   * problem, so not a refusal.
   */
  private async googleImageProblem(url: string): Promise<string | null> {
    try {
      let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8_000) }).catch(() => null);
      if (!res || !res.ok || !res.headers.get('content-type')) {
        res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8_000) }).catch(() => null);
        if (!res) return null;
        void res.body?.cancel().catch(() => undefined);
        if (!res.ok) return `Google sẽ không tải được ảnh này (link trả về HTTP ${res.status}). Tải lại bằng "Tải ảnh lên".`;
      }
      const len = Number(res.headers.get('content-length') || 0) || null;
      return gbpImageHeaderProblem({ contentType: res.headers.get('content-type'), contentLength: len });
    } catch {
      return null;
    }
  }

  /** Verdicts by (text, photo), for a day: a post locked at 9 and sent at 5 is screened once. */
  private screenCache = new Map<string, { at: number; v: ScreenVerdict }>();

  /**
   * The model reads the photo and the caption against Google's policy.
   * Null when there is no key or the call failed — "could not tell", which
   * the callers treat as "no refusal from here"; the word list still stands.
   */
  async googleScreen(tenantId: string, summary: string, photoUrl: string | null): Promise<ScreenVerdict | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    const hash = createHash('sha1').update(`${tenantId}\n${summary}\n${photoUrl ?? ''}`).digest('hex');
    const hit = this.screenCache.get(hash);
    if (hit && Date.now() - hit.at < 24 * 60 * 60 * 1000) return hit.v;

    const [t, profRow] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true } }).catch(() => null) as Promise<{ name?: string; businessType?: string } | null>,
      this.prisma.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } }).catch(() => null),
    ]);
    const prof = (profRow?.value ?? {}) as { trade?: string; whatWeDo?: string };
    const trade = prof.whatWeDo?.trim() || prof.trade || t?.businessType || 'SALON';
    // rt318b: through common/llm — a second try after an overload, the other
    // provider after an outage, and the failure counted by its kind (it used
    // to be one bare fetch: 9% of these came back with nothing).
    const ask = async (withPhoto: boolean) => {
      const { system, user } = gbpScreenPrompt({ summary, hasPhoto: withPhoto, shopName: t?.name ?? '', trade });
      const content: ContentBlock[] = [];
      if (withPhoto && photoUrl) content.push({ type: 'image', source: { type: 'url', url: photoUrl } });
      content.push({ type: 'text', text: user });
      const out = await llmChat({ system, messages: [{ role: 'user', content }], max_tokens: 700, timeoutMs: 45_000 }).catch(() => null);
      this.usage?.record({
        feature: 'gbp-screen', tenantId,
        model: out?.ok ? out.reply.usage?.model ?? agentModel() : 'unknown',
        input: out?.ok ? out.reply.usage?.input ?? 0 : 0, output: out?.ok ? out.reply.usage?.output ?? 0 : 0,
        cacheRead: out?.ok ? out.reply.usage?.cacheRead ?? 0 : 0, cacheWrite: out?.ok ? out.reply.usage?.cacheWrite ?? 0 : 0,
        failed: !out?.ok,
      });
      return out;
    };
    let photoRead = Boolean(photoUrl);
    let out = await ask(photoRead);
    // The model could not open the photo (a 400 about the image): screen the
    // words alone rather than nothing — "could not tell" lets everything through.
    if (out && !out.ok && photoRead && imageUnreadable(out.status, out.body)) {
      this.log.warn(`gbp screen: photo unreadable for ${tenantId} — screening the text alone`);
      photoRead = false;
      out = await ask(false);
    }
    if (!out || !out.ok) {
      this.log.warn(`gbp screen: model call failed for ${tenantId} (${out ? `${out.kind} ${out.status ?? ''}` : 'threw'})`);
      return null;
    }
    const text = out.reply.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text || '').join('');
    const v = parseScreenVerdict(text, photoRead);
    if (!v) { this.log.warn(`gbp screen: unusable answer for ${tenantId}`); return null; }
    if (this.screenCache.size > 500) this.screenCache.clear();
    this.screenCache.set(hash, { at: Date.now(), v });
    return v;
  }

  // ---- TikTok -----------------------------------------------------------------

  /**
   * The post's one video to the client's TikTok. The token never passes
   * through here — TikTokService holds it and makes every call. TikTok
   * finishes processing in the background: a "pending" answer is still a
   * success, recorded with the publish id so the row is never sent twice.
   */
  private async toTikTok(tenantId: string, message: string, media: MediaItem[], opts: TikTokPostOptions | null): Promise<PublishResult> {
    const fail = (e: string): PublishResult => ({ channel: 'tiktok', id: null, url: null, error: e });
    if (!this.tiktok) return fail('TikTok chưa được bật trên máy chủ.');
    const video = media.find((m) => m.kind === 'video');
    if (!video || !opts) return fail('Bài thiếu video hoặc chưa chọn quyền riêng tư TikTok.');
    try {
      const out = await this.tiktok.publish(tenantId, { caption: message, videoUrl: video.url, opts });
      return {
        channel: 'tiktok', id: out.postId ?? out.publishId, url: out.url, error: null,
        ...(out.urlKind ? { urlKind: out.urlKind } : {}),
      };
    } catch (e) {
      return fail(e instanceof Error ? e.message.replace(/^Bad Request Exception:?\s*/i, '') : 'lỗi mạng');
    }
  }

  // ---- Google Business Profile ----------------------------------------------

  /**
   * One "What's new" post on the shop's Business Profile: the caption, the
   * FIRST photo, and a Book button pointing at the shop's own booking page.
   *
   * The token never passes through here — GoogleReviewsService holds the
   * grant and makes the call, so a post row can no more carry a Google token
   * than it can carry a Page token.
   */
  private async toGoogle(tenantId: string, message: string, media: MediaItem[], opts: GbpPostOptions | null = null): Promise<PublishResult> {
    const fail = (e: string): PublishResult => ({ channel: 'google', id: null, url: null, error: e });
    if (!this.google) return fail('Google Business chưa được bật trên máy chủ.');
    try {
      // The button the writer chose, resolved into what Google accepts — and
      // a button that cannot be honoured (Book with no link anywhere) is
      // dropped rather than sent, because a post without a button goes live
      // and a post with a linkless button never does. See ./gbp-cta.
      const cta = resolveGbpCta(opts, await this.gbpLinksFor(tenantId));
      // A video post carries the video's still frame as its picture.
      const photo = gbpPhotoOf(media);
      const video = media.find((m) => m.kind === 'video')?.url ?? null;
      // What Google receives is the caption minus the contact block — the
      // same text the composer previewed and the gate approved.
      const summary = gbpSummary(message).text;
      const out = await this.google.createLocalPost(tenantId, {
        summary,
        languageCode: gbpLanguage(summary),
        photoUrl: photo,
        videoUrl: video,
        cta,
      });
      // The post is live. A video Google would not take inside it goes on the
      // profile's Photos & videos, where Google's API does accept video. That
      // step failing never fails the post — it is said in the note instead.
      let note: string | undefined;
      if (video && !out.videoInPost) {
        try {
          await this.google.addLocationVideo(tenantId, video);
          const fromFrame = Boolean(photo) && !media.some((m) => m.kind === 'image');
          note = 'Video đã được thêm vào mục Ảnh & video của hồ sơ Google (Google không cho gắn video vào bài đăng qua API); bài đăng lên kèm chữ' + (fromFrame ? ' và ảnh bìa lấy từ video.' : photo ? ' và ảnh.' : '.');
        } catch (e) {
          note = `Bài đã lên Google, nhưng chưa thêm được video vào hồ sơ: ${e instanceof Error ? e.message.replace(/^Bad Request Exception:?\s*/i, '') : 'lỗi mạng'}`;
        }
      }
      return { channel: 'google', id: out.name, url: out.url, error: null, ...(note ? { note } : {}) };
    } catch (e) {
      return fail(e instanceof Error ? e.message.replace(/^Bad Request Exception:?\s*/i, '') : 'lỗi mạng');
    }
  }

  // ---- Facebook -------------------------------------------------------------

  private async post(url: string, body: URLSearchParams | FormData, timeoutMs = 30_000) {
    try {
      const res = await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(timeoutMs) });
      const json = await res.json().catch(() => null) as
        { id?: string; post_id?: string; error?: { message?: string } } | null;
      return { ok: res.ok && !json?.error, status: res.status, json, timedOut: false };
    } catch (e) {
      // No answer is not "no". Meta may have created the post and lost the
      // reply; the caller marks the result unsure so nothing retries it blind.
      const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return { ok: false, status: 0, json: null, timedOut, netError: e instanceof Error ? e.message : 'lỗi mạng' };
    }
  }

  /** The error to record for a Graph reply — or for the absence of one. */
  private graphError(r: { status: number; json: { error?: { message?: string } } | null; timedOut?: boolean; netError?: string }, network: string): string {
    if (r.timedOut) return `${network} không trả lời kịp — bài CÓ THỂ đã lên trang. Mở trang kiểm tra trước khi bấm "Đăng ngay"; hệ thống sẽ chỉ gửi lại mạng chưa có bài.`;
    return metaErrorText(r.json?.error, r.status ? `${network} ${r.status}` : `${network}: ${r.netError ?? 'lỗi mạng'}`);
  }

  /** rt717: set by AutopilotService — a designed post's pictures laid out for Facebook, from that salon's own originals. */
  layoutForFacebook?: (post: { tenantId: string; media: unknown; designSpec?: unknown }) => Promise<(Buffer | string)[] | null>;
  /**
   * What Facebook is sent for an album: its pictures laid out for the grid (a
   * file, or the address of a stored picture that goes as it is), or null for
   * the post's own pictures. Worked out as the post goes out, so it holds
   * whenever the post was designed; nothing is stored, and nothing here can
   * stop a post.
   */
  private async forFacebookGrid(row: { tenantId: string; media: unknown; designSpec?: unknown }, media: MediaItem[]): Promise<(Buffer | string)[] | null> {
    if (media.length < 1 || media.length > 6 || media.some((m) => m.kind !== 'image')) return null;
    try { return (await this.layoutForFacebook?.({ tenantId: row.tenantId, media, designSpec: row.designSpec })) ?? null; }
    catch (e) { this.log.warn(`facebook grid: could not lay the post out, sending it as it is (${e instanceof Error ? e.message : String(e)})`); return null; }
  }

  /**
   * rt717: one post as Facebook will show it — for the person approving it.
   * This salon's post only. Each picture is a small copy of what will be sent,
   * or the stored picture's address when that is what goes. `whole`: the grid
   * will show every picture uncut.
   */
  async facebookView(user: AuthenticatedUser, id: string): Promise<{ pictures: string[]; whole: boolean }> {
    const tenantId = this.tenantId(user);
    const row = await this.posts?.findFirst({ where: { id: String(id), tenantId } }).catch(() => null) as PostRow | null;
    if (!row) throw new NotFoundException('Không tìm thấy bài này.');
    const media = this.mediaOf(row); const laid = await this.forFacebookGrid(row, media);
    if (!laid) return { pictures: media.map((m) => m.url), whole: media.length === 1 };
    const pictures: string[] = [];
    for (const p of laid) pictures.push(typeof p === 'string' ? p : `data:image/jpeg;base64,${(await this.smaller(p).catch(() => p)).toString('base64')}`);
    return { pictures, whole: laid.every((p) => typeof p !== 'string') };
  }
  private async smaller(b: Buffer): Promise<Buffer> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const lib = require('@napi-rs/canvas') as CanvasLib; const img = await lib.loadImage(b); const k = Math.min(1, 720 / img.width);
    const c = lib.createCanvas(Math.round(img.width * k), Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toBuffer('image/jpeg', 85) as Buffer;
  }

  private async toFacebook(pageId: string, token: string, message: string, media: MediaItem[], laid: (Buffer | string)[] | null = null): Promise<PublishResult> {
    const fail = (e: string, unsure = false): PublishResult => ({ channel: 'facebook', id: null, url: null, error: e, ...(unsure ? { unsure: true } : {}) });
    const done = (id: string | null): PublishResult =>
      ({ channel: 'facebook', id, url: id ? `https://www.facebook.com/${id}` : null, error: null });
    try {
      const vid = media.find((m) => m.kind === 'video');
      if (vid) {
        const r = await this.post(`${GRAPH}/${pageId}/videos`, new URLSearchParams({
          file_url: vid.url, description: message, access_token: token,
        }), 60_000);
        if (!r.ok) return fail(this.graphError(r, 'Facebook'), r.timedOut);
        // /videos answers with the VIDEO id, which is not a post URL:
        // facebook.com/<video id> is "content isn't available". Ask Graph for
        // the permalink; failing that, the watch URL opens the video.
        const vidId = r.json?.id ?? null;
        if (!vidId) return done(null);
        let url = `https://www.facebook.com/watch/?v=${vidId}`;
        try {
          const pr = await fetch(`${GRAPH}/${vidId}?fields=permalink_url&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000) });
          const pj = (await pr.json().catch(() => null)) as { permalink_url?: string } | null;
          if (pj?.permalink_url) url = pj.permalink_url.startsWith('http') ? pj.permalink_url : `https://www.facebook.com${pj.permalink_url}`;
        } catch { /* the watch URL stands */ }
        return { channel: 'facebook', id: vidId, url, error: null };
      }

      if (media.length === 0) {
        const r = await this.post(`${GRAPH}/${pageId}/feed`, new URLSearchParams({ message, access_token: token }));
        if (!r.ok) return fail(this.graphError(r, 'Facebook'), r.timedOut);
        return done(r.json?.post_id ?? r.json?.id ?? null);
      }

      if (media.length === 1) {
        // rt721: a picture brought to the feed's shape goes as a file. Refused → the post's own picture below; no answer
        // in time → it may be live already, so it is never sent twice.
        if (laid?.length === 1 && typeof laid[0] !== 'string') {
          const body = new FormData(); body.set('caption', message); body.set('access_token', token); body.set('source', new Blob([new Uint8Array(laid[0])], { type: 'image/jpeg' }), 'photo-1.jpg');
          const f = await this.post(`${GRAPH}/${pageId}/photos`, body, 60_000);
          if (f.ok) return done(f.json?.post_id ?? f.json?.id ?? null);
          if (f.timedOut || !f.status) return fail(this.graphError(f, 'Facebook'), f.timedOut);
          this.log.warn(`facebook: the reshaped picture was refused, sending the post's own (${this.graphError(f, 'Facebook')})`);
        }
        // /photos rather than /feed with a link: posting the URL as a link gives
        // a small grey preview card, not the salon's photograph.
        const r = await this.post(`${GRAPH}/${pageId}/photos`, new URLSearchParams({
          url: media[0].url, caption: message, access_token: token,
        }));
        if (!r.ok) return fail(this.graphError(r, 'Facebook'), r.timedOut);
        return done(r.json?.post_id ?? r.json?.id ?? null);
      }

      // Several photos: upload each UNPUBLISHED, then attach the ids to one
      // feed post. Uploading them published instead would put every photo on
      // the Page as its own post — the salon's followers would see five.
      const upload = async (pictures: readonly (Buffer | string)[]): Promise<{ ids: string[]; error: string | null }> => {
        const got: string[] = [];
        for (const [i, p] of pictures.entries()) {
          let body: FormData | URLSearchParams;
          if (typeof p === 'string') body = new URLSearchParams({ url: p, published: 'false', access_token: token });
          else { body = new FormData(); body.set('published', 'false'); body.set('access_token', token); body.set('source', new Blob([new Uint8Array(p)], { type: 'image/jpeg' }), `photo-${i + 1}.jpg`); }
          const r = await this.post(`${GRAPH}/${pageId}/photos`, body, typeof p === 'string' ? 30_000 : 60_000);
          if (!r.ok || !r.json?.id) return { ids: got, error: this.graphError(r, 'Facebook') };
          got.push(r.json.id);
        }
        return { ids: got, error: null };
      };
      let up = laid ? await upload(laid) : null;
      // the set laid out for the grid did not go through: the post's own pictures go instead (nothing is live yet, so nothing shows twice)
      if (up?.error) this.log.warn(`facebook grid: the laid-out set was refused, sending the post's own pictures (${up.error})`);
      if (!up || up.error) up = await upload(media.map((m) => m.url));
      if (up.error) return fail(up.error);   // unpublished uploads: nothing is live yet
      const ids = up.ids;
      const body = new URLSearchParams({ message, access_token: token });
      ids.forEach((id, i) => body.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
      const r = await this.post(`${GRAPH}/${pageId}/feed`, body);
      if (!r.ok) return fail(this.graphError(r, 'Facebook'), r.timedOut);
      return done(r.json?.post_id ?? r.json?.id ?? null);
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'lỗi mạng');
    }
  }

  // ---- Instagram ------------------------------------------------------------

  /**
   * Wait for a container to finish before publishing it.
   *
   * A photo container is ready immediately. A VIDEO container has to be
   * transcoded, and publishing before that finishes returns an error that looks
   * exactly like a flaky API — which is how this gets misdiagnosed. Polling
   * status_code is the documented way, and the only reliable one.
   */
  private async awaitContainer(id: string, token: string, tries = 20, gapMs = 3000, host = GRAPH): Promise<string | null> {
    for (let i = 0; i < tries; i += 1) {
      // A photo is normally FINISHED on the first poll, so the first check must
      // happen BEFORE any sleep — otherwise every photo post pays three seconds
      // it does not need.
      const res = await fetch(
        `${host}/${id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(15_000) },
      ).catch(() => null);
      const j = await res?.json().catch(() => null) as { status_code?: string; status?: string } | null;
      const code = j?.status_code;
      if (code === 'FINISHED') return null;
      if (code === 'ERROR' || code === 'EXPIRED') return j?.status || `Instagram xử lý file thất bại (${code}).`;
      // No status_code at all, but the container answered: photo containers do
      // not always report one. Waiting sixty seconds for a field that will never
      // arrive, then blaming the video, would be worse than proceeding — the
      // publish call itself is the real check.
      if (res?.ok && j && code === undefined) return null;
      await new Promise((r) => setTimeout(r, gapMs));
    }
    return 'Instagram xử lý file quá lâu. Với video, thử file nhẹ hơn; với ảnh, kiểm tra link mở được từ trình duyệt lạ.';
  }

  /** One container. `child` marks it as part of a carousel rather than a post. */
  private async igContainer(igId: string, token: string, m: MediaItem, caption: string | null, child: boolean, host = GRAPH) {
    const body = new URLSearchParams({ access_token: token });
    if (m.kind === 'video') {
      body.set('video_url', m.url);
      // A standalone video on a professional account publishes as a Reel; a
      // carousel item must NOT carry media_type, or the parent is rejected.
      if (!child) body.set('media_type', 'REELS');
    } else {
      body.set('image_url', m.url);
    }
    if (child) body.set('is_carousel_item', 'true');
    if (caption !== null) body.set('caption', caption);
    return this.post(`${host}/${igId}/media`, body, 60_000);
  }

  /**
   * rt500 — Instagram, either through the Page or through Instagram Login, and
   * never twice. On a retry (the post was tried before), the account's latest
   * media is read first: a post that went live while its answer was lost is
   * recorded as posted, and a container the last try finished is published
   * instead of making a new one.
   */
  private async toInstagramGuarded(row: PostRow, target: string, pageToken: string | null, media: MediaItem[], /** rt679: Instagram's own text; the stored one when absent */ caption: string = row.message): Promise<PublishResult> {
    const direct = target.startsWith(IG_DIRECT_PREFIX);
    const igId = direct ? target.slice(IG_DIRECT_PREFIX.length) : target;
    const host = direct ? IG_GRAPH : GRAPH;
    const token = direct ? await this.igDirect?.tokenFor(row.tenantId).catch(() => null) ?? null : pageToken;
    const tag = direct ? { via: 'ig_direct' as const } : {};
    if (!token) return { channel: 'instagram', id: null, url: null, error: 'Kết nối Instagram đã hết hạn hoặc bị gỡ. Vào Kết nối kênh để kết nối lại.', ...tag };
    if ((row.attempts ?? 0) > 0) {
      const since = new Date(Math.max(new Date(row.createdAt ?? row.scheduledAt).getTime() - 3_600_000, Date.now() - 3 * 86_400_000));
      // rt679: an earlier try may have gone out with the stored text (before channel texts) — both count as this post
      const live = await recentIgMedia(host, igId, token);
      const hit = alreadyLive(live, caption, since) ?? alreadyLive(live, row.message, since);
      if (hit) {
        this.log.log(`Post ${row.id}: already live on Instagram (${hit.id}) — recorded, not posted again`);
        return { channel: 'instagram', id: hit.id, url: hit.permalink ?? null, error: null, recovered: true, ...tag };
      }
    }
    const lastTry = (Array.isArray(row.results) ? row.results as PublishResult[] : []).filter((r) => r?.channel === 'instagram' && r.error && r.containerId).pop();
    const r = await this.toInstagram(igId, token, media, caption, host, lastTry?.containerId ?? null);
    return { ...r, ...tag };
  }

  /** rt500: the same caption or first picture already went out on one of these networks this week → the sentence that says so. */
  private async duplicateLive(row: PostRow, channels: string[], media: MediaItem[]): Promise<string | null> {
    const others = await this.posts?.findMany({
      where: { tenantId: row.tenantId, id: { not: row.id }, status: { in: ['posted', 'publishing'] }, scheduledAt: { gte: new Date(Date.now() - 8 * 86_400_000) } },
      select: { id: true, message: true, media: true, channels: true, status: true, scheduledAt: true, postedAt: true }, take: 100,
    }).catch(() => []) as PostRow[];
    const cand = (r: PostRow): DupCandidate => ({ id: r.id, message: r.message, firstMedia: this.mediaOf(r)[0]?.url ?? null, channels: this.channelsOf(r), status: r.status, when: new Date(r.postedAt ?? r.scheduledAt) });
    const me: DupCandidate = { id: row.id, message: row.message, firstMedia: media[0]?.url ?? null, channels, status: row.status, when: new Date() };
    const hit = duplicateOf(me, (others ?? []).map(cand));
    if (!hit) return null;
    const d = new Date(hit.when);
    return `Bài này trùng với bài đã đăng ngày ${d.getUTCDate()}/${d.getUTCMonth() + 1} (cùng caption hoặc cùng ảnh/video) — không đăng lần 2. Đổi caption hoặc ảnh nếu muốn đăng lại.`;
  }

  private async toInstagram(igId: string, token: string, media: MediaItem[], caption: string, host = GRAPH, reuse: string | null = null): Promise<PublishResult> {
    let made: string | null = null;
    const fail = (e: string, unsure = false): PublishResult => ({ channel: 'instagram', id: null, url: null, error: e, ...(unsure ? { unsure: true } : {}), ...(made ? { containerId: made } : {}) });
    try {
      let creationId = '';

      // rt500: a container an earlier attempt finished is published as it is — never a second one.
      if (reuse) {
        const st = await fetch(`${host}/${reuse}?fields=status_code&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).catch(() => null) as { status_code?: string } | null;
        if (st?.status_code === 'FINISHED') creationId = reuse;
      }
      if (creationId) { /* reused */ } else if (media.length === 1) {
        const c = await this.igContainer(igId, token, media[0], caption, false, host);
        if (!c.ok || !c.json?.id) return fail(metaErrorText(c.json?.error, `Instagram ${c.status}`));
        creationId = c.json.id;
      } else {
        // Children first, each waited on: a carousel whose third video is still
        // transcoding fails the parent, and the salon sees "unknown error".
        const children: string[] = [];
        for (const m of media) {
          const c = await this.igContainer(igId, token, m, null, true, host);
          if (!c.ok || !c.json?.id) return fail(metaErrorText(c.json?.error, `Instagram ${c.status}`));
          if (m.kind === 'video') {
            const err = await this.awaitContainer(c.json.id, token, 20, 3000, host);
            if (err) return fail(err);
          }
          children.push(c.json.id);
        }
        const parent = await this.post(`${host}/${igId}/media`, new URLSearchParams({
          media_type: 'CAROUSEL', children: children.join(','), caption, access_token: token,
        }), 60_000);
        if (!parent.ok || !parent.json?.id) return fail(metaErrorText(parent.json?.error, `Instagram ${parent.status}`));
        creationId = parent.json.id;
      }

      // ---- always wait, photos included ----
      //
      // I skipped this for a single photo on the reasoning that a photo
      // container is ready the moment it exists. Usually true; not always. When
      // it is not, media_publish answers "Media ID is not available" — a message
      // that names the container and says nothing about timing, so it reads like
      // a broken id rather than one that simply is not finished yet.
      //
      // The saving was one status call of a few hundred milliseconds, on a job
      // that runs in the background. The cost was an intermittent failure that
      // looks like a different bug every time it appears.
      made = creationId;
      const err = await this.awaitContainer(creationId, token, 20, 3000, host);
      if (err) return fail(err);

      const p = await this.post(`${host}/${igId}/media_publish`, new URLSearchParams({
        creation_id: creationId, access_token: token,
      }), 60_000);
      // The one call that makes the post live: no answer here is "unsure".
      if (!p.ok || !p.json?.id) return fail(this.graphError(p, 'Instagram publish'), p.timedOut);

      // instagram.com/p/{...} takes the post's SHORTCODE, not this numeric
      // Graph id — a link built from the id opens "Post isn't available" even
      // though the post is live. The real address is the permalink field, one
      // read away; if that read fails the post still succeeded, so answer
      // with no link rather than a broken one.
      let permalink: string | null = null;
      try {
        const pl = await fetch(
          `${host}/${p.json.id}?fields=permalink&access_token=${encodeURIComponent(token)}`,
          { signal: AbortSignal.timeout(15_000) },
        );
        const j = await pl.json().catch(() => null) as { permalink?: string } | null;
        if (pl.ok && j?.permalink) permalink = j.permalink;
      } catch { /* the post is up; only the pretty link is missing */ }
      return { channel: 'instagram', id: p.json.id, url: permalink, error: null };
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'lỗi mạng');
    }
  }
}
