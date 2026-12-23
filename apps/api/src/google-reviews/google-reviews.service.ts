import { draftReplyVi, homeLang, languageRule, originalText, replyLanguage } from './reply-language';
import { googleMapsUrl } from '../common/social-links';
import { PERSPECTIVE_RULES, rememberEdit, ownNames, voiceBlock, type ReplyExample } from './review-voice';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { NotificationChannel, Prisma, UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AiAutonomyService } from '../ai-office/ai-autonomy.service';
import { reviewAutoMinStars } from '../ai-office/autonomy';
import { AiUsageService } from '../common/ai-usage.service';
import { chosenIndustry, personaFor } from '../common/business-persona';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { explainLocalPost404, bareLocationId } from './gbp-post-404';
import { bareLocation, pickLocation, takenLocationLinks, takenLocations } from './location-match';
import { oauthBase } from '../common/public-url.util';

// Status is a Prisma enum ('NEW' | 'DRAFTED' | ...). We use plain string literals
// (assignable to the enum) so this file doesn't hard-depend on the generated enum.
/**
 * rt402: Google refused a reply. Carries Google's status so the caller can
 * tell "this review is gone" from "this account lost access", and a sentence
 * the salon can read instead of Google's raw JSON.
 */
export class ReplyRefused extends BadRequestException {
  constructor(public readonly googleStatus: number, raw: string) {
    super(replyRefusedMessage(googleStatus, raw));
  }
}
export function replyRefusedMessage(status: number, raw: string): string {
  if (status === 404) return 'Google không tìm thấy đánh giá này (404). Có thể khách đã xoá hoặc Google đã gỡ.';
  if (status === 401 || status === 403) return `Google từ chối quyền trả lời (${status}). Vào Cài đặt đánh giá và kết nối lại Google.`;
  if (status === 429) return 'Google đang giới hạn số lần gọi (429). Thử lại sau ít phút.';
  return `Google chưa nhận câu trả lời (${status}). ${String(raw || '').replace(/\s+/g, ' ').slice(0, 120)}`;
}

type GStatus = 'NEW' | 'DRAFTED' | 'REPLIED' | 'NEEDS_ATTENTION' | 'SKIPPED';

const GBR_KEY = 'googleReviews';
import { isDeadToken, poolKey, tokenCandidates } from './account-tokens';
import { otherBookingLinks, placeActionsError, planBookingLink, type PlaceLink } from './place-action-links';
import { reviewModel, forModel } from '../common/ai-model';
const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const STAR_MAP: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

/** The salon's listing as Google Business Information returns it (see fetchProfile). */
export interface GbpProfile {
  title: string; website: string | null; phone: string | null; lat: number | null; lng: number | null;
  address: { country: string; locality: string; region: string | null; postalCode: string; street: string } | null;
  placeId: string | null; mapsUri: string | null; fetchedAt: string;
}

export interface GbrSettings {
  enabled: boolean; // master switch for auto-processing
  connected: boolean; // OAuth granted
  refreshToken: string; // secret (never sent to the client)
  accountId: string; // "accounts/123"
  locationId: string; // "locations/456"
  locationTitle: string; // friendly name of the chosen location (shown in the UI)
  connectedEmail: string;
  autoMinStars: number; // >= this → draft/auto reply (default 4)
  alertMaxStars: number; // <= this → alert manager, no auto reply (default 3)
  /**
   * true = every reply waits for a human tap. false = 4-5 star reviews with no
   * complaint in them post themselves after AUTO_REPLY_DELAY_MIN.
   *
   * This field existed for months and NOTHING READ IT. It was stored, returned
   * to the settings screen and rendered as a switch, so a salon could turn
   * "approve first" off, believe replies were going out, and have a Google
   * profile full of unanswered five-star reviews. A switch that does nothing is
   * worse than no switch: it converts a missing feature into a false belief.
   */
  approveFirst: boolean;
  alertEmail: string; // where bad-review alerts go (falls back to salon email)
  tone: 'warm' | 'professional' | 'short';
  aiInstruction: string; // optional brand-voice guidance for the AI replies
  /** rt246: the owner's last rewrites of AI drafts, used as examples (newest first). */
  replyExamples?: ReplyExample[];
  lastSyncAt: string | null;
  /**
   * What GOOGLE says this location has — the number under the salon's name on
   * Maps, and the star average beside it.
   *
   * Kept because the inbox could not answer the first question an owner asks:
   * "I have 187 reviews, why does this say 53?". The screen was counting the
   * rows Lumio had mirrored and calling that the total, which is a different
   * number and was silently smaller — the sync only ever read the newest fifty.
   * Both numbers are now shown side by side, so a gap is visible instead of
   * being mistaken for a wrong count.
   */
  googleTotal: number | null;
  googleRating: number | null;
  googleStatsAt: string | null;
  /**
   * The chosen location's Place ID and Google's own "write a review" link,
   * read from the Business Profile the salon connected. This is what makes
   * the review QR on the customer screen work WITHOUT the owner pasting a
   * Place ID by hand: connecting Google once is enough.
   */
  placeId: string;
  newReviewUri: string;
}

const DEFAULTS: GbrSettings = {
  enabled: false, connected: false, refreshToken: '', accountId: '', locationId: '', locationTitle: '',
  connectedEmail: '', autoMinStars: 4, alertMaxStars: 3, approveFirst: false,
  alertEmail: '', tone: 'warm', aiInstruction: '', lastSyncAt: null,
  googleTotal: null, googleRating: null, googleStatsAt: null,
  placeId: '', newReviewUri: '',
};

/**
 * How long a happy review sits before its reply goes up.
 *
 * A five-star review answered eight seconds after it was written reads as a
 * machine to every person who sees it, and the reply is public. Half an hour
 * reads as a busy owner who checks their phone — and it leaves the salon a
 * window to stop a reply it does not like before any customer sees it.
 */
export const AUTO_REPLY_DELAY_MIN = 30;

/**
 * The most auto-replies one salon can post in a day.
 *
 * Not a product limit — a blast radius. If a token goes bad, a status is
 * mis-decided, or this loop is ever wrong in a way nobody predicted, it is
 * wrong twenty times and then stops, on one salon's profile, instead of
 * posting all day across fifty-five of them.
 */
export const AUTO_REPLY_DAILY_CAP = 20;

/** rt402: extra rows read per tick, so a few failing ones do not use it up. */
export const AUTO_REPLY_SPARE = 10;

/**
 * How many missing suggestions one sync will write.
 *
 * Each one is a model call. A salon that arrives with a long unanswered
 * backlog should not turn a single fifteen-minute tick into two hundred of
 * them; it drains a few at a time instead, which nobody notices and nothing
 * has to wait for.
 */
export const DRAFT_BACKFILL_PER_SYNC = 10;

/**
 * How old a review may be and still get a suggestion written for it by itself.
 *
 * Every suggestion is a model call, and on 17 September one day's meter read
 * 1,713 of them — $1.49 — with nobody in any salon having asked for one. They
 * were the first sync of freshly-connected locations: a salon that has never
 * replied to anything arrives with hundreds of unanswered reviews going back
 * years, and the "new row" path drafted a reply for every one of them, unbounded
 * (only the backfill path had a cap). Nobody answers a review from 2023, and a
 * suggestion nobody reads is money spent on nothing.
 *
 * So a review older than this gets its status and its place in the list, but no
 * automatic draft. The "↻ Regenerate" button on the card still writes one on
 * demand — one call, for one review, because a person asked.
 */
export const DRAFT_MAX_AGE_DAYS = 45;
/** rt414: suggestions written in one go when the owner asks for the old, empty ones. */
export const DRAFT_ON_REQUEST_MAX = 30;

/** True when a review is recent enough to be worth a draft nobody asked for.
 *  No creation date → no automatic draft: an age that cannot be checked is
 *  treated as old, never as new (that is the direction the money flows). */
export function draftWorthWriting(reviewCreatedAt: Date | null | undefined, now = new Date()): boolean {
  if (!reviewCreatedAt) return false;
  const t = reviewCreatedAt.getTime();
  if (Number.isNaN(t)) return false;
  return now.getTime() - t <= DRAFT_MAX_AGE_DAYS * 86_400_000;
}

/** What Google hands back in one page of reviews. Its own maximum is 50. */
export const GBR_PAGE_SIZE = 50;

/**
 * The most pages one sync will walk. 20 x 50 = 1000 reviews.
 *
 * A bound rather than a target: a salon with three thousand reviews catches up
 * a thousand at a time across successive ticks instead of holding one request
 * open for sixty calls.
 */
export const GBR_MAX_PAGES = 20;

/**
 * How many pages to pull this time.
 *
 * The sync read ONE page of fifty, ordered newest-updated first, and called it
 * the salon's reviews. Everything older than the newest fifty was therefore
 * invisible for ever: never mirrored, never counted, and — the part that
 * actually hurt — never given a suggested reply, because the backfill only
 * looks at rows it saw in the page. Both one-star reviews a salon was staring
 * at were from June, well past the fiftieth row.
 *
 * So: while Lumio has fewer reviews than Google says exist, walk far enough to
 * close the gap. Once it has them all, one page a tick is plenty — the ordering
 * puts anything new or newly-edited on that first page by definition.
 */
export function pagesToWalk(mirrored: number, totalOnGoogle: number | null): number {
  if (!totalOnGoogle || totalOnGoogle <= mirrored) return 1;
  return Math.min(GBR_MAX_PAGES, Math.max(1, Math.ceil(totalOnGoogle / GBR_PAGE_SIZE)));
}

/**
 * When a reply that was ALREADY on Google went up.
 *
 * This used to be `new Date()` — the moment Lumio first happened to see it. On
 * the first sync of a salon with fifty answered reviews, all fifty were stamped
 * with the same instant, every one of them lit up the "just replied" badge, and
 * the inbox claimed a morning's work that was really three years of the owner's.
 * Google tells us when the reply was written; if it does not, the review's own
 * date is closer to the truth than today is.
 */
export function replyTimeOf(r: { reviewReply?: { updateTime?: string }; createTime?: string }): Date | null {
  for (const raw of [r.reviewReply?.updateTime, r.createTime]) {
    if (!raw) continue;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

/**
 * Does this review, already on file, still need a suggestion written for it?
 *
 * Pulled out of the sync loop because the dangerous half of this decision is
 * the NO: a yes writes a sentence nobody had, a wrong yes overwrites what the
 * owner typed at midnight about a customer who was bleeding. So the rule is
 * tested on its own, and it says no to everything that has been touched —
 * replied, skipped, or already carrying any draft at all, whoever wrote it.
 */
export function needsDraftBackfill(
  row: { status?: string | null; draftReply?: string | null; repliedAt?: Date | string | null },
  repliedOnGoogle = false,
): boolean {
  if (repliedOnGoogle) return false;
  if (row.repliedAt) return false;
  if (String(row.draftReply ?? '').trim()) return false;
  return row.status === 'DRAFTED' || row.status === 'NEEDS_ATTENTION';
}

/** A blank or masked ("••••") secret must never overwrite the stored one. */
function cleanSecret(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t) return null;
  if (/^[•*·.\s]+$/.test(t)) return null;
  return t;
}

@Injectable()
export class GoogleReviewsService {
  private readonly logger = new Logger('GoogleReviews');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly usage?: AiUsageService,
    // rt335: the AI office's "Vy" level, when the salon's office is open.
    @Optional() private readonly autonomy?: AiAutonomyService,
  ) {}

  // ---- helpers -------------------------------------------------------------
  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private apiBase(): string {
    return (process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || 'https://lumio-api-uqm6.onrender.com').replace(/\/$/, '');
  }
  private webBase(): string {
    const cors = (process.env.CORS_ORIGINS || '').split(',')[0].trim();
    return (process.env.PUBLIC_WEB_URL || cors || 'https://lumiobooking.com').replace(/\/$/, '');
  }
  private redirectUri(): string {
    // OAuth redirects follow what is REGISTERED with the provider, not where
    // the API happens to live — see oauthBase().
    return `${oauthBase()}/api/google-reviews/callback`;
  }
  private clientId(): string {
    return process.env.GBP_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
  }
  private clientSecret(): string {
    return process.env.GBP_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '';
  }
  private signingSecret(): string {
    return process.env.JWT_SECRET || process.env.APP_SECRET || 'lumio-gbp-signing-dev';
  }
  private signState(tenantId: string): string {
    const payload = Buffer.from(JSON.stringify({ t: tenantId, exp: Date.now() + 600_000 })).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  private verifyState(state: string): string | null {
    const [payload, sig] = (state || '').split('.');
    if (!payload || !sig) return null;
    const expect = crypto.createHmac('sha256', this.signingSecret()).update(payload).digest('base64url');
    if (sig !== expect) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { t: string; exp: number };
      if (!data.exp || Date.now() > data.exp) return null;
      return data.t;
    } catch {
      return null;
    }
  }

  // ---- settings ------------------------------------------------------------
  async getSettings(tenantId: string): Promise<GbrSettings> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: GBR_KEY } } });
    const stored = (row?.value ?? {}) as Partial<GbrSettings>;
    return { ...DEFAULTS, ...stored };
  }
  private async writeSettings(tenantId: string, patch: Partial<GbrSettings>): Promise<GbrSettings> {
    const cur = await this.getSettings(tenantId);
    const next = { ...cur, ...patch };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: GBR_KEY } },
      update: { value: next as unknown as Prisma.InputJsonValue },
      create: { tenantId, key: GBR_KEY, value: next as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  /** Client-safe view of the settings (no secret) + inbox counts. */
  async get(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    const grouped = await this.prisma.googleReview.groupBy({ by: ['status'], where: { tenantId }, _count: true });
    const counts: Record<string, number> = {};
    for (const g of grouped) counts[g.status as string] = g._count;
    /**
     * THE NUMBER THE OWNER IS ACTUALLY LOOKING AT.
     *
     * The tabs count rows Lumio holds, and one of them was labelled "replied"
     * — so a salon with 187 reviews on Maps read "53" and concluded the system
     * was broken. Two different numbers were being conflated: what exists on
     * Google, and what Lumio has mirrored. Both are sent now, plus how many of
     * the mirrored ones carry a reply, so the screen can state the gap instead
     * of printing one figure that is wrong from either direction.
     */
    const mirrored = Object.values(counts).reduce((a, b) => a + b, 0);
    const answered = await this.prisma.googleReview.count({
      where: { tenantId, NOT: { replyText: null } },
    }).catch(() => counts.REPLIED ?? 0);
    // rt414: waiting reviews with no suggestion yet (older than the automatic window) — the screen offers to write them.
    const emptyDrafts = await this.prisma.googleReview.count({
      where: { tenantId, status: { in: ['DRAFTED', 'NEEDS_ATTENTION'] }, repliedAt: null, OR: [{ draftReply: null }, { draftReply: '' }] },
    }).catch(() => 0);
    const vyLvl = await this.vyLevel(tenantId);
    const autoMin = reviewAutoMinStars(vyLvl, s.autoMinStars, !!s.approveFirst);
    return {
      emptyDrafts,
      enabled: s.enabled,
      connected: s.connected,
      connectedEmail: s.connectedEmail,
      accountId: s.accountId,
      locationId: s.locationId,
      locationTitle: s.locationTitle,
      hasLocation: Boolean(s.accountId && s.locationId),
      /** Google's own review link for the chosen location — feeds the review QR. */
      reviewLink: s.newReviewUri || (s.placeId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(s.placeId)}` : ''),
      /** The listing on Google Maps — "Open on Google Maps" on Social channels. */
      mapsUrl: googleMapsUrl(s.placeId),
      autoMinStars: s.autoMinStars,
      alertMaxStars: s.alertMaxStars,
      approveFirst: s.approveFirst,
      alertEmail: s.alertEmail,
      tone: s.tone,
      aiInstruction: s.aiInstruction,
      replyExamples: (s.replyExamples ?? []).map((x) => ({ stars: x.stars, review: x.review, draft: x.draft, final: x.final, at: x.at })),
      aiEnabled: Boolean(process.env.ANTHROPIC_API_KEY),
      lastSyncAt: s.lastSyncAt,
      clientConfigured: Boolean(this.clientId() && this.clientSecret()),
      redirectUri: this.redirectUri(),
      counts,
      /**
       * What Google itself reports for this location, and what Lumio holds.
       *
       * `total` is the figure under the salon's name on Maps. `mirrored` is how
       * many of those Lumio has pulled down; while the two differ the sync is
       * still catching up (see pagesToWalk) and the screen says so rather than
       * letting the smaller number pass as the answer.
       */
      google: {
        total: s.googleTotal,
        rating: s.googleRating,
        at: s.googleStatsAt,
        mirrored,
        answered,
        waiting: Math.max(0, mirrored - answered),
      },
      // Reviews on file with no live connection behind them: leftovers of an
      // earlier connection (possibly another location's). The screen offers
      // to clear them instead of presenting them as this salon's.
      stale: !(s.connected && s.refreshToken) && mirrored > 0,
      /**
       * WHICH BUILD IS ANSWERING.
       *
       * There was no way to tell from the outside whether a deploy carrying
       * auto-reply had actually landed, so the only way to find out was to wait
       * and see whether anything got posted — which is indistinguishable from
       * the feature being broken. This block is absent on every build before
       * auto-reply existed, so the screen can say plainly which one it is
       * talking to, and it reports the rule AS THE SERVER HOLDS IT rather than
       * as anyone remembers it.
       */
      autoReply: {
        live: true,
        delayMinutes: AUTO_REPLY_DELAY_MIN,
        dailyCap: AUTO_REPLY_DAILY_CAP,
        /** True for THIS salon right now: 4-5 star, no complaint, posts itself. rt514: the same rule autoPostDue uses. */
        onForThisSalon: autoMin !== null,
        /** rt514: the lowest star that posts itself (4 or 5), or null when a person approves every reply. */
        minStars: autoMin,
        /** rt514: who decided — the AI office's level for Vy, or this screen's own switch. */
        decidedBy: vyLvl === null ? 'salon' : 'office',
        officeLevel: vyLvl,
      },
    };
  }

  async updateSettings(
    user: AuthenticatedUser,
    dto: {
      enabled?: boolean; autoMinStars?: number; alertMaxStars?: number;
      approveFirst?: boolean; alertEmail?: string; tone?: string; aiInstruction?: string;
      forgetExample?: number;
      accountId?: string; locationId?: string; refreshToken?: string;
    },
  ) {
    const tenantId = this.tenantId(user);
    const cur = await this.getSettings(tenantId);
    const clampStar = (v: unknown, d: number) => (typeof v === 'number' ? Math.min(5, Math.max(1, Math.round(v))) : d);
    const patch: Partial<GbrSettings> = {
      enabled: typeof dto.enabled === 'boolean' ? dto.enabled : cur.enabled,
      autoMinStars: clampStar(dto.autoMinStars, cur.autoMinStars),
      alertMaxStars: clampStar(dto.alertMaxStars, cur.alertMaxStars),
      approveFirst: typeof dto.approveFirst === 'boolean' ? dto.approveFirst : cur.approveFirst,
      alertEmail: typeof dto.alertEmail === 'string' ? dto.alertEmail.trim() : cur.alertEmail,
      tone: dto.tone === 'professional' || dto.tone === 'short' || dto.tone === 'warm' ? dto.tone : cur.tone,
      aiInstruction: typeof dto.aiInstruction === 'string' ? dto.aiInstruction.slice(0, 2000) : cur.aiInstruction,
      accountId: typeof dto.accountId === 'string' ? dto.accountId.trim() : cur.accountId,
      locationId: typeof dto.locationId === 'string' ? dto.locationId.trim() : cur.locationId,
      // Secret only overwritten when a real (non-masked) value is provided.
      refreshToken: cleanSecret(dto.refreshToken) ?? cur.refreshToken,
    };
    if (typeof dto.forgetExample === 'number') {
      patch.replyExamples = dto.forgetExample < 0 ? [] : (cur.replyExamples ?? []).filter((_, i) => i !== dto.forgetExample);
    }
    await this.writeSettings(tenantId, patch);
    await this.audit(tenantId, user.userId, 'google_reviews.settings_updated');
    return this.get(user);
  }

  // ---- OAuth ---------------------------------------------------------------
  async authUrl(user: AuthenticatedUser): Promise<{ url: string }> {
    const tenantId = this.tenantId(user);
    if (!this.clientId() || !this.clientSecret()) {
      throw new BadRequestException('The platform Google OAuth client is not configured yet. Contact Lumio support.');
    }
    const params = new URLSearchParams({
      client_id: this.clientId(),
      redirect_uri: this.redirectUri(),
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'select_account consent', // rt376: always let them pick the Google account
      state: this.signState(tenantId),
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  }

  /** Google redirects here with ?code&state. Returns a URL to redirect the browser to. */
  async callback(code: string, state: string): Promise<string> {
    const web = this.webBase();
    const back = (q: string) => `${web}/salon/reviews-replies?${q}`;
    const tenantId = this.verifyState(state);
    if (!tenantId || !code) return back('gbp=error&msg=invalid_state');
    try {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: this.clientId(),
          client_secret: this.clientSecret(),
          redirect_uri: this.redirectUri(),
          grant_type: 'authorization_code',
        }).toString(),
      });
      const data = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; error?: string };
      if (!res.ok || !data.refresh_token) {
        return back(`gbp=error&msg=${encodeURIComponent(data.error || 'no_refresh_token')}`);
      }
      let email = '';
      if (data.access_token) {
        const me = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { authorization: `Bearer ${data.access_token}` },
        }).then((r) => r.json()).catch(() => ({}));
        email = (me as { email?: string }).email || '';
      }
      await this.writeSettings(tenantId, { connected: true, refreshToken: data.refresh_token, connectedEmail: email });
      // The newest token of this Google account now serves every salon it manages (./account-tokens).
      if (email) {
        await this.remember(email, data.refresh_token);
        this.accessCache.delete(email.trim().toLowerCase());
        for (const k of [...this.deadUntil.keys()]) if (k.startsWith(`${email.trim().toLowerCase()}|`)) this.deadUntil.delete(k);
      }
      await this.audit(tenantId, null, 'google_reviews.connected');
      // Best-effort: auto-detect the first account+location so the salon is ready.
      await this.detectLocation(tenantId).catch(() => undefined);
      return back('gbp=connected');
    } catch (err) {
      this.logger.error(`GBP callback failed: ${String(err)}`);
      return back('gbp=error&msg=exception');
    }
  }

  async disconnect(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    await this.writeSettings(tenantId, { connected: false, refreshToken: '', accountId: '', locationId: '', connectedEmail: '' });
    // The reviews, the totals and the review link all belong to the LOCATION
    // that was connected, not to the salon. They used to stay behind: a salon
    // whose screen said "not connected" still showed three hundred reviews of
    // whichever location somebody had connected before — somebody else's
    // customers, read as this salon's. Reconnecting pulls the right ones back.
    await this.purgeMirrored(tenantId);
    await this.audit(tenantId, user.userId, 'google_reviews.disconnected');
    return this.get(user);
  }

  /**
   * Drop everything mirrored from a Google location: the reviews, the "N
   * reviews · 4.5★" totals, the write-a-review link, the sync marker.
   * Nothing of the salon's own settings (tone, rules, alert email) is touched.
   */
  private async purgeMirrored(tenantId: string): Promise<number> {
    const r = await this.prisma.googleReview.deleteMany({ where: { tenantId } });
    await this.writeSettings(tenantId, { lastSyncAt: null, placeId: '', newReviewUri: '', locationTitle: '', googleTotal: null, googleRating: null, googleStatsAt: null });
    return r.count;
  }

  /**
   * "Xoá đánh giá của kết nối cũ": the salon is not connected, yet reviews from
   * an earlier connection are still on the screen. One press clears them.
   * Refused while connected — there, "Xoá & đồng bộ lại" is the right button,
   * because an empty inbox would be refilled by the next sync anyway.
   */
  async purgeStale(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    if (s.connected && s.refreshToken) throw new BadRequestException('Google is connected — use "Reset & re-sync" instead.');
    const removed = await this.purgeMirrored(tenantId);
    await this.audit(tenantId, user.userId, 'google_reviews.stale_purged');
    return { ...(await this.get(user)), removed };
  }

  /** Access tokens already minted, per Google account (or per token when no email), kept 50 minutes. */
  private readonly accessCache = new Map<string, { token: string; until: number }>();
  /** Accounts whose every token just failed: not retried for 10 minutes (no storm of refreshes). */
  private readonly deadUntil = new Map<string, number>();

  private async pooled(email: string): Promise<string | null> {
    const key = poolKey(email);
    if (!key) return null;
    const row = await this.prisma.platformConfig.findUnique({ where: { key } }).catch(() => null);
    return row?.value || null;
  }

  private async remember(email: string, token: string): Promise<void> {
    const key = poolKey(email);
    if (!key || !token) return;
    await this.prisma.platformConfig.upsert({ where: { key }, create: { key, value: token }, update: { value: token } }).catch(() => undefined);
  }

  /** One refresh-token exchange. ok → the access token; dead → invalid_grant; else a passing failure. */
  private async exchange(refreshToken: string): Promise<{ ok: true; token: string } | { ok: false; dead: boolean; status: number; body: string }> {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId(), client_secret: this.clientSecret(), refresh_token: refreshToken, grant_type: 'refresh_token' }).toString(),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, dead: isDeadToken(res.status, body), status: res.status, body };
    }
    const data = (await res.json().catch(() => ({}))) as { access_token?: string };
    return data.access_token ? { ok: true, token: data.access_token } : { ok: false, dead: false, status: res.status, body: 'no access_token' };
  }

  /**
   * An access token for this salon's Google connection — see ./account-tokens:
   * the account's newest token first, the salon's own second, then (both dead)
   * the newest working token of another salon connected with the SAME account.
   */
  private async accessToken(s: GbrSettings): Promise<string> {
    if (!s.refreshToken) throw new BadRequestException('Google account is not connected.');
    const email = String(s.connectedEmail ?? '').trim().toLowerCase();
    const cacheKey = email || `t:${s.refreshToken.slice(-24)}`;
    const hit = this.accessCache.get(cacheKey);
    if (hit && hit.until > Date.now()) return hit.token;
    const deadKey = `${cacheKey}|${s.refreshToken.slice(-24)}`;
    const keep = (token: string) => { this.accessCache.set(cacheKey, { token, until: Date.now() + 50 * 60_000 }); this.deadUntil.delete(deadKey); return token; };
    if ((this.deadUntil.get(deadKey) ?? 0) > Date.now()) {
      throw new BadRequestException('Google auth failed (400). Reconnect the account. {"error":"invalid_grant","error_description":"Token has been expired or revoked."}');
    }

    const pool = email ? await this.pooled(email) : null;
    let last: { status: number; body: string } | null = null;
    let allDead = true;
    for (const t of tokenCandidates(pool, s.refreshToken)) {
      const r = await this.exchange(t);
      if (r.ok) {
        if (email && t !== pool) await this.remember(email, t);
        return keep(r.token);
      }
      last = r; if (!r.dead) allDead = false;
    }
    // Every token this salon knows is dead: borrow the newest live one of the same Google account.
    if (email && allDead) {
      const tried = new Set(tokenCandidates(pool, s.refreshToken));
      const rows = await this.prisma.setting.findMany({ where: { key: GBR_KEY }, select: { value: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 500 }).catch(() => [] as { value: unknown; updatedAt: Date }[]);
      const same = rows
        .map((r) => r.value as Partial<GbrSettings>)
        .filter((v) => v?.connected && v.refreshToken && String(v.connectedEmail ?? '').trim().toLowerCase() === email && !tried.has(v.refreshToken))
        .map((v) => v.refreshToken as string);
      for (const t of [...new Set(same)].slice(0, 10)) {
        const r = await this.exchange(t);
        if (r.ok) {
          await this.remember(email, t);
          this.logger.log(`Google token for ${email}: healed from another salon connected with the same account`);
          return keep(r.token);
        }
        last = r; if (!r.dead) allDead = false;
      }
    }
    if (allDead) this.deadUntil.set(deadKey, Date.now() + 10 * 60_000);
    throw new BadRequestException(`Google auth failed (${last?.status ?? 400}). Reconnect the account. ${(last?.body ?? '').slice(0, 120)}`);
  }

  // ---- location discovery (best-effort) ------------------------------------
  /** List the connected account's locations so the salon can pick the right one. */
  async listLocations(user: AuthenticatedUser): Promise<{ accountId: string; canRelease: boolean; locations: { name: string; title: string; address: string; takenByOther?: boolean; takenBy?: string | null; takenBySlug?: string | null; takenTitle?: string | null }[] }> {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    const token = await this.accessToken(s);
    // Surface the real Google error (e.g. 403 SERVICE_DISABLED / quota) instead of
    // silently returning an empty list, so setup problems are easy to diagnose.
    const accRes = await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!accRes.ok) {
      const t = await accRes.text().catch(() => '');
      throw new BadRequestException(`Google accounts call failed (${accRes.status}). ${t.slice(0, 240)}`);
    }
    const accounts = (await accRes.json()) as { accounts?: { name?: string }[] };
    const accountId = accounts.accounts?.[0]?.name || s.accountId || '';
    if (!accountId) {
      throw new BadRequestException('This Google login manages no Business Profile. Sign in with the account that owns the salon on Google.');
    }
    const locRes = await fetch(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${accountId}/locations?readMask=name,title,storefrontAddress&pageSize=100`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    if (!locRes.ok) {
      const t = await locRes.text().catch(() => '');
      throw new BadRequestException(`Google locations call failed (${locRes.status}). ${t.slice(0, 240)}`);
    }
    const data = (await locRes.json()) as {
      locations?: { name?: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string } }[];
    };
    // A location another salon already holds is listed but marked: picking
    // it would print that salon's reviews, numbers and keywords under this one.
    const links = await this.locationLinksOtherThan(tenantId);
    const owners = new Map(Array.from(links.entries()).map(([k, v]) => [k, v.tenantId]));
    // rt251: WHICH salon holds it — named for the Lumio team (platform admin or a
    // support session working in this salon) who manage many salons' profiles on
    // one Google login. A salon owner is told only that another salon holds it:
    // one salon's name is not another salon's business.
    const lumioTeam = user.role === UserRole.SUPER_ADMIN || user.supportSession === true;
    const otherIds = lumioTeam ? Array.from(new Set(owners.values())) : [];
    const named = otherIds.length ? await this.prisma.tenant.findMany({ where: { id: { in: otherIds } }, select: { id: true, name: true, slug: true } }).catch(() => [] as { id: string; name: string; slug: string }[]) : [];
    const nameOf = new Map(named.map((t) => [t.id, t.name]));
    const slugOf = new Map(named.map((t) => [t.id, t.slug]));
    const locations = (data.locations || [])
      .map((l) => {
        const own = owners.get(bareLocation(l.name));
        const link = links.get(bareLocation(l.name));
        return {
          name: l.name || '', title: l.title || l.name || '', address: shortAddress(l.storefrontAddress), takenByOther: !!own,
          takenBy: own && lumioTeam ? nameOf.get(own) ?? null : null,
          // rt252: which account (slug — two salons can share a name) and the location name
          // THAT salon saved: when it differs from this location's own name, the link is stale.
          takenBySlug: own && lumioTeam ? slugOf.get(own) ?? null : null,
          takenTitle: own && lumioTeam ? link?.savedTitle || null : null,
        };
      })
      .filter((l) => l.name)
      .sort((a, b) => Number(a.takenByOther) - Number(b.takenByOther) || a.title.localeCompare(b.title));
    return { accountId, canRelease: lumioTeam, locations };
  }

  /**
   * rt252 — "The Hanoi Vietnamese Eatery báo đã gắn vào Lux Nail Spa trong khi Lux
   * vẫn đúng". A location can be held by a salon through an old, wrong link (the
   * first-location-of-the-account linking before location-match.ts, or a duplicate
   * account with the same name). The Lumio team frees it from that salon so the
   * right one can take it: only the location fields of THAT salon are cleared
   * (its Google login stays), its mirrored reviews of the wrong place go, and both
   * salons get an audit line. Lumio team only (platform admin or support session).
   */
  async releaseLocation(user: AuthenticatedUser, locationId: string) {
    const tenantId = this.tenantId(user);
    const lumioTeam = user.role === UserRole.SUPER_ADMIN || user.supportSession === true;
    if (!lumioTeam) throw new ForbiddenException('Chỉ team Lumio được gỡ địa điểm khỏi tiệm khác.');
    const loc = bareLocation(locationId);
    if (!loc || loc === 'locations/') throw new BadRequestException('Thiếu địa điểm.');
    const links = await this.locationLinksOtherThan(tenantId);
    const link = links.get(loc);
    if (!link) return { released: false, from: null };
    const other = await this.getSettings(link.tenantId);
    if (bareLocation(other.locationId) !== loc) return { released: false, from: null };
    await this.writeSettings(link.tenantId, { locationId: '', locationTitle: '', lastSyncAt: null, placeId: '', newReviewUri: '' });
    await this.prisma.googleReview.deleteMany({ where: { tenantId: link.tenantId } }).catch(() => undefined);
    const from = await this.prisma.tenant.findUnique({ where: { id: link.tenantId }, select: { name: true, slug: true } }).catch(() => null);
    await this.audit(link.tenantId, user.userId, 'google_reviews.location_released_by_lumio');
    await this.audit(tenantId, user.userId, 'google_reviews.location_freed_for_this_salon');
    return { released: true, from: from ? { name: from.name, slug: from.slug } : null };
  }

  /** Google locations linked to any OTHER salon (bare "locations/…" ids). */
  /**
   * rt251/252: Google location (bare id) → the OTHER salon holding it, and the name it saved.
   * rt253: only salons that still exist. A deleted salon's settings row stays until the
   * hard purge, and its old link kept a location "taken" — The Hanoi Vietnamese Eatery
   * showed as linked to a deleted "Lux Nail Spa" while the live Lux sat on its own place.
   */
  private async locationLinksOtherThan(tenantId: string) {
    const rows = await this.prisma.setting.findMany({ where: { key: GBR_KEY, tenant: { deletedAt: null } }, select: { tenantId: true, value: true } }).catch(() => [] as { tenantId: string; value: unknown }[]);
    return takenLocationLinks(rows, tenantId);
  }

  private async locationsTakenByOthers(tenantId: string): Promise<Set<string>> {
    const rows = await this.prisma.setting.findMany({ where: { key: GBR_KEY, tenant: { deletedAt: null } }, select: { tenantId: true, value: true } }).catch(() => [] as { tenantId: string; value: unknown }[]);
    return takenLocations(rows, tenantId);
  }

  /**
   * After the OAuth callback: link the salon's location ONLY when there is no
   * doubt (location-match.ts) — the login manages exactly one profile, or
   * exactly one whose name is this salon's. It used to take the first
   * location of the first account, which, on the agency's login that manages
   * dozens of profiles, tied salons to another business. When in doubt
   * nothing is linked and the reviews screen asks a person to choose.
   */
  private async detectLocation(tenantId: string): Promise<void> {
    const s = await this.getSettings(tenantId);
    const token = await this.accessToken(s);
    const accounts = await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', {
      headers: { authorization: `Bearer ${token}` },
    }).then((r) => r.json()).catch(() => ({}));
    const accountId = (accounts as { accounts?: { name?: string }[] }).accounts?.[0]?.name || '';
    if (!accountId) return;
    const locRes = await fetch(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${accountId}/locations?readMask=name,title&pageSize=100`,
      { headers: { authorization: `Bearer ${token}` } },
    ).then((r) => r.json()).catch(() => ({}));
    const list = ((locRes as { locations?: { name?: string; title?: string }[] }).locations ?? [])
      .map((l) => ({ name: l.name || '', title: l.title || '' }))
      .filter((l) => l.name);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }).catch(() => null);
    const res = pickLocation(list, tenant?.name ?? '', await this.locationsTakenByOthers(tenantId));
    if (!res.pick) {
      // Keep the account so the picker can list its locations; no location.
      await this.writeSettings(tenantId, { accountId, locationId: '', locationTitle: '' });
      this.logger.log(`GBP location for ${tenantId} left to a person (${res.why}, ${list.length} location(s))`);
      return;
    }
    await this.writeSettings(tenantId, { accountId, locationId: res.pick.name, locationTitle: res.pick.title });
    await this.learnReviewLink(tenantId, token);
  }

  /**
   * The listing as Google has it — name, address, coordinates, phone, website,
   * place id — for the salon's own linked location. Read on demand by the
   * Google "Book online" feed (google-book), which must hand Google exactly
   * the facts that match the Maps listing. Null when not linked or unreachable.
   */
  /**
   * rt460 — what Google Maps did for the salon between two days (inclusive):
   * calls and direction requests customers started from the listing, website
   * clicks, and how often the listing was shown. Business Profile Performance
   * API, with the salon's own consented connection. Null when not linked or
   * Google refuses (the report then says "chưa đo được").
   */
  async fetchPerformance(tenantId: string, since: string, until: string): Promise<{ calls: number; directions: number; website: number; views: number } | null> {
    try {
      const s = await this.getSettings(tenantId);
      if (!s.connected || !s.locationId) return null;
      const tok = await this.accessToken(s);
      const metrics = ['CALL_CLICKS', 'BUSINESS_DIRECTION_REQUESTS', 'WEBSITE_CLICKS', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH'];
      const [sy, sm, sd] = since.split('-').map(Number); const [uy, um, ud] = until.split('-').map(Number);
      const q = metrics.map((m) => `dailyMetrics=${m}`).join('&')
        + `&dailyRange.start_date.year=${sy}&dailyRange.start_date.month=${sm}&dailyRange.start_date.day=${sd}`
        + `&dailyRange.end_date.year=${uy}&dailyRange.end_date.month=${um}&dailyRange.end_date.day=${ud}`;
      const r = await fetch(`https://businessprofileperformance.googleapis.com/v1/${bareLocationId(s.locationId)}:fetchMultiDailyMetricsTimeSeries?${q}`, {
        headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) { this.logger.warn(`GBP performance ${tenantId}: ${r.status}`); return null; }
      const j = (await r.json().catch(() => ({}))) as { multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: { dailyMetric?: string; timeSeries?: { datedValues?: { value?: string }[] } }[] }[] };
      const sum: Record<string, number> = {};
      for (const g of j.multiDailyMetricTimeSeries ?? []) for (const t of g.dailyMetricTimeSeries ?? []) {
        const v = (t.timeSeries?.datedValues ?? []).reduce((n, d) => n + (Number(d.value) || 0), 0);
        sum[t.dailyMetric ?? ''] = (sum[t.dailyMetric ?? ''] ?? 0) + v;
      }
      return {
        calls: sum.CALL_CLICKS ?? 0, directions: sum.BUSINESS_DIRECTION_REQUESTS ?? 0, website: sum.WEBSITE_CLICKS ?? 0,
        views: (sum.BUSINESS_IMPRESSIONS_MOBILE_MAPS ?? 0) + (sum.BUSINESS_IMPRESSIONS_DESKTOP_MAPS ?? 0) + (sum.BUSINESS_IMPRESSIONS_MOBILE_SEARCH ?? 0) + (sum.BUSINESS_IMPRESSIONS_DESKTOP_SEARCH ?? 0),
      };
    } catch (e) {
      this.logger.warn(`GBP performance ${tenantId}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  async fetchProfile(tenantId: string): Promise<GbpProfile | null> {
    try {
      const s = await this.getSettings(tenantId);
      if (!s.connected || !s.locationId) return null;
      const tok = await this.accessToken(s);
      const r = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${bareLocationId(s.locationId)}?readMask=name,title,storefrontAddress,latlng,phoneNumbers,websiteUri,metadata`, {
        headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) return null;
      const loc = (await r.json().catch(() => ({}))) as {
        title?: string; websiteUri?: string; latlng?: { latitude?: number; longitude?: number };
        phoneNumbers?: { primaryPhone?: string };
        storefrontAddress?: { regionCode?: string; locality?: string; administrativeArea?: string; postalCode?: string; addressLines?: string[] };
        metadata?: { placeId?: string; mapsUri?: string };
      };
      const a = loc.storefrontAddress;
      return {
        title: (loc.title ?? '').trim(),
        website: (loc.websiteUri ?? '').trim() || null,
        phone: (loc.phoneNumbers?.primaryPhone ?? '').trim() || null,
        lat: typeof loc.latlng?.latitude === 'number' ? loc.latlng.latitude : null,
        lng: typeof loc.latlng?.longitude === 'number' ? loc.latlng.longitude : null,
        address: a && a.regionCode && a.locality && a.postalCode && (a.addressLines ?? []).length
          ? { country: a.regionCode, locality: a.locality, region: a.administrativeArea ?? null, postalCode: a.postalCode, street: (a.addressLines ?? []).join(', ') }
          : null,
        placeId: (loc.metadata?.placeId ?? '').trim() || null,
        mapsUri: (loc.metadata?.mapsUri ?? '').trim() || null,
        fetchedAt: new Date().toISOString(),
      };
    } catch (e) {
      this.logger.warn(`Could not read the Google profile for tenant ${tenantId}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  /**
   * THE "BOOK" LINK ON THE SALON'S GOOGLE PROFILE (place-action-links.ts).
   *
   * Makes `uri` the preferred appointment link of the location linked to THIS
   * salon — the same thing the owner would add under Business Profile →
   * Bookings — through the Place Actions API, with the salon's own consented
   * connection. Reads and writes only that one location: every link it
   * changes came from that location's own list and is checked to belong to
   * it. Throws, in words the agency can act on, when Google refuses.
   */
  async syncBookingActionLink(tenantId: string, uri: string, ownHosts: string[], wanted = true): Promise<{ steps: string[]; others: number }> {
    const s = await this.getSettings(tenantId);
    if (!s.connected || !s.refreshToken || !s.locationId) throw new BadRequestException('Tiệm chưa nối hồ sơ Google.');
    const tok = await this.accessToken(s);
    const root = 'https://mybusinessplaceactions.googleapis.com/v1';
    const location = bareLocationId(s.locationId);
    const base = `${root}/${location}/placeActionLinks`;
    const call = async (method: string, url: string, body?: unknown): Promise<Record<string, unknown>> => {
      const r = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${tok}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      });
      const text = await r.text().catch(() => '');
      if (!r.ok) throw new BadRequestException(placeActionsError(r.status, text));
      try { return text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { return {}; }
    };
    const existing: PlaceLink[] = [];
    let page = '';
    for (let i = 0; i < 5; i += 1) {
      const j = await call('GET', `${base}?pageSize=100${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
      existing.push(...((j.placeActionLinks as PlaceLink[] | undefined) ?? []));
      page = String(j.nextPageToken ?? '');
      if (!page) break;
    }
    const steps = planBookingLink(existing, uri, ownHosts, wanted);
    for (const st of steps) {
      if (st.op === 'create') { await call('POST', base, { uri: st.uri, placeActionType: 'APPOINTMENT', isPreferred: true }); continue; }
      // Never a link of another location, whatever came back.
      if (!st.name.startsWith(`${location}/`)) continue;
      if (st.op === 'delete') {
        // rt587: Google answers 400 "invalid argument" when asked to delete the link that is
        // still the preferred one. Un-prefer it first, then delete; if Google still refuses,
        // say so in words the agency can act on.
        try { await call('DELETE', `${root}/${st.name}`); } catch (e) {
          if (!/Google 400/.test(String((e as Error).message))) throw e;
          try {
            await call('PATCH', `${root}/${st.name}?updateMask=isPreferred`, { isPreferred: false });
            await call('DELETE', `${root}/${st.name}`);
          } catch (e2) {
            if (!/Google 400/.test(String((e2 as Error).message))) throw e2;
            throw new BadRequestException('Google không cho gỡ link Lumio bằng API (400). Vào Google Business Profile của tiệm → Đặt lịch (Bookings) → xoá link lumiobooking.com bằng tay.');
          }
        }
      } else await call('PATCH', `${root}/${st.name}?updateMask=isPreferred`, { isPreferred: true });
    }
    return { steps: steps.map((x) => x.op), others: otherBookingLinks(existing, ownHosts) };
  }

  /**
   * Read the location's Place ID + Google's "write a review" link and keep
   * them with the connection. Best-effort: a failure leaves the fields empty
   * and the next sync tries again. With `force` the values are refreshed
   * even when already known (a location switch).
   */
  async learnReviewLink(tenantId: string, token?: string, force = false): Promise<{ placeId: string; newReviewUri: string } | null> {
    try {
      const s = await this.getSettings(tenantId);
      if (!s.connected || !s.locationId) return null;
      if (!force && (s.placeId || s.newReviewUri)) return { placeId: s.placeId, newReviewUri: s.newReviewUri };
      const tok = token ?? (await this.accessToken(s));
      const r = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${bareLocationId(s.locationId)}?readMask=name,metadata`, {
        headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) return null;
      const loc = (await r.json().catch(() => ({}))) as { metadata?: { placeId?: string; newReviewUri?: string } };
      const placeId = (loc.metadata?.placeId ?? '').trim();
      const newReviewUri = (loc.metadata?.newReviewUri ?? '').trim();
      if (!placeId && !newReviewUri) return null;
      await this.writeSettings(tenantId, { placeId, newReviewUri });
      return { placeId, newReviewUri };
    } catch (e) {
      this.logger.warn(`Could not read the review link for tenant ${tenantId}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  async setLocation(user: AuthenticatedUser, accountId: string, locationId: string, locationTitle?: string) {
    const tenantId = this.tenantId(user);
    // One Google location, one salon: the same profile under two salons
    // puts one business's reviews, numbers and keywords in the other's report.
    if ((await this.locationsTakenByOthers(tenantId)).has(bareLocation(locationId))) {
      throw new BadRequestException('Địa điểm Google này đã gắn cho một tiệm khác. Chọn đúng địa điểm của tiệm này, hoặc gỡ địa điểm khỏi tiệm kia trước. / This Google location is already linked to another salon.');
    }
    const cur = await this.getSettings(tenantId);
    const changed = cur.locationId !== locationId.trim();
    await this.writeSettings(tenantId, {
      accountId: accountId.trim(), locationId: locationId.trim(), locationTitle: (locationTitle || '').trim(),
      ...(changed ? { lastSyncAt: null, placeId: '', newReviewUri: '' } : {}),
    });
    await this.learnReviewLink(tenantId, undefined, changed);
    if (changed) {
      // Switched to a DIFFERENT Google location: drop the previous location's
      // mirrored reviews so the inbox shows only the newly-selected salon.
      await this.prisma.googleReview.deleteMany({ where: { tenantId } });
    }
    await this.audit(tenantId, user.userId, 'google_reviews.location_set');
    return this.get(user);
  }

  // ---- sync + routing ------------------------------------------------------
  // The v4 reviews path: an account + location, then its /reviews collection.
  private reviewsParent(s: GbrSettings): string {
    // locationId may be stored as "locations/456" or "accounts/1/locations/456".
    const loc = s.locationId.includes('/locations/') ? s.locationId : `${s.accountId}/${s.locationId}`;
    return loc.startsWith('accounts/') ? loc : `${s.accountId}/${s.locationId}`;
  }

  // ---- posting to the Business Profile --------------------------------------

  /**
   * The location the content calendar may post to, or null when the shop has
   * not connected Google / not chosen a location yet.
   *
   * Posting needs the account + location and the refresh token, and nothing
   * else: the reviews `enabled` switch is about auto-replies and must not
   * gate posts — a shop that answers reviews by hand still wants its offers
   * on Maps.
   */
  async postingLocation(tenantId: string): Promise<{ parent: string; title: string | null } | null> {
    const s = await this.getSettings(tenantId).catch(() => null);
    if (!s || !s.connected || !s.refreshToken || !s.accountId || !s.locationId) return null;
    return { parent: this.reviewsParent(s), title: s.locationTitle || null };
  }

  /**
   * Create one local post ("What's new") on the shop's Business Profile.
   *
   * Only the v4 endpoint exists for this; Google never moved local posts to
   * the newer APIs. One photo, up to 1,500 characters, an optional button —
   * and no scheduling of its own, which is why Lumio's sweep calls it at the
   * moment the post is due. Returns the post's resource name and the Maps
   * link Google hands back, or throws with Google's own words.
   */
  /**
   * Add a video to the profile's "Photos & videos".
   *
   * The one place Google's API still takes a video. A local post cannot carry
   * one (see createLocalPost), so a post with a video puts the video HERE —
   * it shows on Maps and Search under the business — and the text goes out
   * as the post. Google fetches the file from the URL itself.
   */
  async addLocationVideo(tenantId: string, videoUrl: string): Promise<{ name: string | null }> {
    const s = await this.getSettings(tenantId);
    const where = await this.postingLocation(tenantId);
    if (!where) throw new BadRequestException('Tiệm chưa kết nối Google Business hoặc chưa chọn địa điểm.');
    const token = await this.accessToken(s);
    const res = await fetch(`https://mybusiness.googleapis.com/v4/${where.parent}/media`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ mediaFormat: 'VIDEO', locationAssociation: { category: 'ADDITIONAL' }, sourceUrl: videoUrl }),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      let msg = text.slice(0, 200);
      try { msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message || msg; } catch { /* keep raw */ }
      throw new BadRequestException(`Google ${res.status}: ${msg}`);
    }
    let out: { name?: string } = {};
    try { out = JSON.parse(text) as typeof out; } catch { /* empty body */ }
    return { name: out.name ?? null };
  }

  /**
   * Take one of the shop's own local posts down ("Gỡ bài"). The name must sit
   * under THIS salon's connected location — a name from anywhere else is
   * refused before Google is asked. Already gone (404) counts as done.
   */
  async deleteLocalPost(tenantId: string, name: string): Promise<void> {
    const s = await this.getSettings(tenantId);
    const where = await this.postingLocation(tenantId);
    if (!where) throw new BadRequestException('Tiệm chưa kết nối Google Business hoặc chưa chọn địa điểm.');
    const clean = String(name ?? '').trim();
    if (!/^accounts\/[^/]+\/locations\/[^/]+\/localPosts\/[^/?#]+$/.test(clean) || !clean.startsWith(`${where.parent}/localPosts/`)) {
      throw new BadRequestException('Bài Google này không thuộc địa điểm đang kết nối của tiệm.');
    }
    const token = await this.accessToken(s);
    const res = await fetch(`https://mybusiness.googleapis.com/v4/${clean}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok || res.status === 404) return;
    const text = await res.text().catch(() => '');
    let msg = text.slice(0, 200);
    try { msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message || msg; } catch { /* keep raw */ }
    throw new BadRequestException(`Google ${res.status}: ${msg}`);
  }

  async createLocalPost(tenantId: string, body: {
    summary: string; languageCode: 'vi' | 'en'; photoUrl: string | null;
    /** A video to TRY in the post itself. Google's post API has refused video
     *  for years; if it still does, the post goes out without it and the
     *  caller adds the video to the profile instead (videoInPost: false). */
    videoUrl?: string | null;
    /** The button. CALL carries no url — Google dials the profile's own phone
     *  and rejects a url on that action type. Every other type needs one. */
    cta: { actionType: 'BOOK' | 'LEARN_MORE' | 'CALL' | 'ORDER' | 'SHOP' | 'SIGN_UP'; url?: string } | null;
  }): Promise<{ name: string | null; url: string | null; videoInPost?: boolean }> {
    const s = await this.getSettings(tenantId);
    const where = await this.postingLocation(tenantId);
    if (!where) throw new BadRequestException('Tiệm chưa kết nối Google Business hoặc chưa chọn địa điểm.');
    const token = await this.accessToken(s);
    const payload: Record<string, unknown> = {
      languageCode: body.languageCode,
      summary: body.summary,
      topicType: 'STANDARD',
    };
    const photoMedia = body.photoUrl ? [{ mediaFormat: 'PHOTO', sourceUrl: body.photoUrl }] : null;
    let videoInPost = false;
    if (body.videoUrl) {
      payload.media = [{ mediaFormat: 'VIDEO', sourceUrl: body.videoUrl }];
      videoInPost = true;
    } else if (photoMedia) {
      payload.media = photoMedia;
    }
    if (body.cta) {
      payload.callToAction = body.cta.actionType === 'CALL' || !body.cta.url
        ? { actionType: body.cta.actionType }
        : { actionType: body.cta.actionType, url: body.cta.url };
    }
    const send = async (parent: string) => {
      const res = await fetch(`https://mybusiness.googleapis.com/v4/${parent}/localPosts`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45_000),
      });
      const text = await res.text().catch(() => '');
      let msg = text.slice(0, 200);
      if (!res.ok) { try { msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message || msg; } catch { /* keep raw */ } }
      return { res, text, msg };
    };

    let { res, text, msg } = await send(where.parent);

    // Google refused the video inside the post (the usual answer): send the
    // same post without it — with the photo when there is one — and let the
    // caller put the video on the profile. The post itself must not be lost
    // over the one part Google will not take.
    //
    // Google does not always say no with a 400: for a VIDEO in localPosts it
    // often answers "500 Internal error encountered". Anything that is not an
    // auth or a not-found problem (those have their own handling below and are
    // not about the video) is treated the same way.
    if (videoInPost && !res.ok && gbpVideoRefused(res.status)) {
      if (photoMedia) payload.media = photoMedia; else delete payload.media;
      videoInPost = false;
      ({ res, text, msg } = await send(where.parent));
    }

    // A 5xx on a post with no video is Google's own hiccup: one more try after
    // a short pause before the salon is shown an error it cannot act on.
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000));
      ({ res, text, msg } = await send(where.parent));
    }

    // A 404 here is three different problems wearing one sentence (see
    // gbp-post-404.ts). Ask Google which, repair the one that is ours, and
    // hand the person the one that is theirs — instead of "Requested entity
    // was not found", which sent a salon to reconnect an account that was
    // never the problem.
    if (res.status === 404) {
      const verdict = await this.diagnoseLocalPost404(s, token).catch(() => null);
      if (verdict?.kind === 'wrong-account') {
        await this.writeSettings(tenantId, { accountId: verdict.fixAccount });
        const fixedParent = `${verdict.fixAccount}/${bareLocationId(s.locationId)}`;
        ({ res, text, msg } = await send(fixedParent));
        if (!res.ok) throw new BadRequestException(`Google ${res.status}: ${msg} ⟶ ${verdict.message}`);
      } else {
        throw new BadRequestException(`Google 404: ${msg}${verdict ? ` ⟶ ${verdict.message}` : ''}`);
      }
    } else if (!res.ok) {
      throw new BadRequestException(`Google ${res.status}: ${msg}`);
    }
    let out: { name?: string; searchUrl?: string } = {};
    try { out = JSON.parse(text) as typeof out; } catch { /* empty body */ }
    return { name: out.name ?? null, url: out.searchUrl ?? null, videoInPost };
  }

  /**
   * The facts behind a localPosts 404: does the saved location still exist,
   * may it post at all, and which account really owns it. Three cheap reads
   * on the newer APIs, run only after a failure — never on the happy path.
   */
  private async diagnoseLocalPost404(s: GbrSettings, token: string) {
    const auth = { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) };
    const locId = bareLocationId(s.locationId);
    const r = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${locId}?readMask=name,title,metadata`, auth).catch(() => null);
    if (!r || r.status === 404) return explainLocalPost404({ locationFound: false });
    const loc = (r.ok ? await r.json().catch(() => ({})) : {}) as { metadata?: { canOperateLocalPost?: boolean; hasVoiceOfMerchant?: boolean } };
    const meta = loc.metadata ?? {};
    if (meta.canOperateLocalPost === false) {
      return explainLocalPost404({ locationFound: true, canOperateLocalPost: false, hasVoiceOfMerchant: meta.hasVoiceOfMerchant });
    }
    // Which account lists this location? The connection flow took accounts[0];
    // a listing that lives in a location group is under a different one.
    let owner: string | null = null;
    const accs = (await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', auth)
      .then((x) => x.json()).catch(() => ({}))) as { accounts?: { name?: string }[] };
    for (const a of (accs.accounts ?? []).slice(0, 10)) {
      if (!a.name) continue;
      const ls = (await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name&pageSize=100`, auth)
        .then((x) => x.json()).catch(() => ({}))) as { locations?: { name?: string }[] };
      if ((ls.locations ?? []).some((l) => l.name === locId)) { owner = a.name; break; }
    }
    return explainLocalPost404({ locationFound: true, canOperateLocalPost: meta.canOperateLocalPost, ownerAccount: owner, storedAccount: s.accountId });
  }

  async syncNow(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    return this.syncReviews(tenantId);
  }

  /** Prove the AI is working: generate a reply for a sample 5-star review and
   *  report whether it came from the AI or fell back to a template. */
  async testAi(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const s = await this.getSettings(tenantId);
    const salonName = await this.salonName(tenantId);
    const sample = "Amazing service! Anna did my gel manicure and it looks perfect — I'll be back!";
    const tpl = () => this.draftReply(5, sample, s.tone, salonName, 'Jessica');
    if (!process.env.ANTHROPIC_API_KEY) {
      return { ok: false, mode: 'template', sample, reply: tpl(), error: 'No ANTHROPIC_API_KEY set on the server.' };
    }
    try {
      const ai = await this.aiReply(5, sample, s, salonName, 'Jessica', tenantId);
      if (ai) return { ok: true, mode: 'ai', sample, reply: ai };
      return { ok: false, mode: 'template', sample, reply: tpl(), error: 'Anthropic returned no text — check the API key and that credits are funded.' };
    } catch (e) {
      return { ok: false, mode: 'template', sample, reply: tpl(), error: String(e).slice(0, 200) };
    }
  }

  /** Wipe this tenant's mirrored reviews and pull them fresh for the CURRENT
   *  location — clears any leftover rows from a previously-selected location. */
  async resync(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    await this.prisma.googleReview.deleteMany({ where: { tenantId } });
    await this.writeSettings(tenantId, { lastSyncAt: null });
    return this.syncReviews(tenantId);
  }

  /** Background auto-sync: for every tenant that has connected Google, picked a
   *  location and turned ON auto-processing, pull new reviews (draft/alert). One
   *  tenant failing (expired token, quota) never blocks the others. */
  async syncAllConnected(): Promise<{ tenants: number; drafted: number; alerted: number; posted: number }> {
    // rt253: a deleted salon is not synced (its rows linger until the hard purge).
    const rows = await this.prisma.setting.findMany({ where: { key: GBR_KEY, tenant: { deletedAt: null } } });
    let tenants = 0, drafted = 0, alerted = 0, posted = 0;
    for (const row of rows) {
      const s = { ...DEFAULTS, ...((row.value ?? {}) as Partial<GbrSettings>) };
      if (!s.enabled || !s.connected || !s.accountId || !s.locationId) continue;
      try {
        const r = await this.syncReviews(row.tenantId);
        tenants++; drafted += r.drafted; alerted += r.alerted; posted += r.posted;
      } catch (e) {
        this.logger.warn(`Auto-sync failed for tenant ${row.tenantId}: ${String(e).slice(0, 120)}`);
      }
    }
    return { tenants, drafted, alerted, posted };
  }

  /** Pull the latest reviews for a tenant, store new ones, and route them. */
  async syncReviews(tenantId: string): Promise<{ fetched: number; drafted: number; alerted: number; posted: number }> {
    const s = await this.getSettings(tenantId);
    if (!s.connected) throw new BadRequestException('Connect your Google Business Profile first.');
    if (!s.accountId || !s.locationId) throw new BadRequestException('Choose which Google location this salon is, then sync.');
    const token = await this.accessToken(s);
    const parent = this.reviewsParent(s);
    if (!s.placeId && !s.newReviewUri) await this.learnReviewLink(tenantId, token);

    // The first page carries the two numbers the whole screen hangs on:
    // how many reviews this location really has, and its star average.
    const first = await this.fetchReviewPage(parent, token);
    const googleTotal = typeof first.totalReviewCount === 'number' ? first.totalReviewCount : null;
    const googleRating = typeof first.averageRating === 'number' ? first.averageRating : null;
    const mirrored = await this.prisma.googleReview.count({ where: { tenantId } }).catch(() => 0);
    const want = pagesToWalk(mirrored, googleTotal);

    const reviews: GoogleApiReview[] = [...(first.reviews || [])];
    let next = first.nextPageToken;
    for (let i = 1; i < want && next; i++) {
      try {
        const page = await this.fetchReviewPage(parent, token, next);
        reviews.push(...(page.reviews || []));
        next = page.nextPageToken;
      } catch (e) {
        // Keep what we already have. A quota refusal on page nine is not a
        // reason to lose pages one to eight, and the next tick resumes.
        this.logger.warn(`Reviews page ${i + 1} failed for ${tenantId}: ${String(e).slice(0, 120)}`);
        break;
      }
    }

    const salonName = await this.salonName(tenantId);
    let drafted = 0;
    let alerted = 0;
    /** Suggestions written this run for reviews that were already on file. */
    let backfilled = 0;
    for (const r of reviews) {
      const gid = (r.reviewId || (r.name || '').split('/').pop() || '').trim();
      if (!gid) continue;
      const stars = STAR_MAP[r.starRating || ''] || 0;
      if (!stars) continue;
      const existing = await this.prisma.googleReview.findUnique({
        where: { tenantId_googleReviewId: { tenantId, googleReviewId: gid } },
      });
      const already = Boolean(r.reviewReply?.comment);
      // Not `new Date()` — see replyTimeOf.
      const repliedOn = already ? replyTimeOf(r) : null;
      const base = {
        reviewerName: r.reviewer?.displayName || null,
        reviewerPhoto: r.reviewer?.profilePhotoUrl || null,
        starRating: stars,
        comment: r.comment || null,
        reviewCreatedAt: r.createTime ? new Date(r.createTime) : null,
      };
      if (!existing) {
        // Decide the status, then draft a reply (AI) only when one is needed.
        const status = this.decide(stars, r.comment || '', s, already);
        // A SUGGESTION FOR THE HARD ONES TOO.
        //
        // Only DRAFTED reviews got a draft, so the reviews that are genuinely
        // difficult to answer — the angry one-star at eleven at night — were
        // the ones handed over with a blank box. That is backwards: a five-star
        // "Loved it" writes itself, and the one that matters is the one an
        // owner stares at and puts off for three days.
        //
        // The status does not change. NEEDS_ATTENTION still never auto-posts;
        // it now arrives with a starting point that a person edits and sends.
        //
        // Recent reviews only, and a bounded number per tick — see
        // DRAFT_MAX_AGE_DAYS. The rest of a backlog is picked up by the
        // backfill below on later ticks, and old ones on demand.
        const wantsNew = (status === 'DRAFTED' || status === 'NEEDS_ATTENTION')
          && draftWorthWriting(base.reviewCreatedAt)
          && backfilled < DRAFT_BACKFILL_PER_SYNC;
        const draft = wantsNew
          ? await this.generateReply(stars, r.comment || '', s, salonName, r.reviewer?.displayName || '', tenantId)
          : null;
        if (wantsNew) backfilled++;
        const created = await this.prisma.googleReview.create({
          data: { tenantId, googleReviewId: gid, ...base, status, draftReply: draft, replyText: already ? r.reviewReply?.comment || null : null, repliedAt: repliedOn },
        });
        if (status === 'DRAFTED') drafted++;
        if (status === 'NEEDS_ATTENTION') {
          await this.alertManager(tenantId, created.id, stars, r, s, salonName).catch(() => undefined);
          alerted++;
        }
      } else {
        // Keep content fresh; never clobber a decision the manager already acted on.
        //
        // AND FILL IN A DRAFT THAT IS MISSING.
        //
        // Drafting only ran for rows being CREATED, so every review already in
        // the database when this shipped kept its empty box for ever — which
        // is every review a salon actually has. The feature was live and
        // invisible, and the only cure was "delete everything and re-sync",
        // by hand, on fifty-five salons.
        //
        // A row that still needs answering and has no suggestion gets one on
        // the next tick. Nothing a person has touched is overwritten: a row
        // that is REPLIED or SKIPPED is left exactly as it is, and an existing
        // draft — including one the salon edited — is never replaced.
        const wantsDraft = needsDraftBackfill(
          existing as unknown as { status?: string | null; draftReply?: string | null; repliedAt?: Date | null },
          already,
        ) && draftWorthWriting(base.reviewCreatedAt);
        // Bounded: a salon arriving with two hundred unanswered reviews would
        // otherwise fire two hundred model calls in one tick. The rest are
        // picked up fifteen minutes later, and the backlog drains on its own.
        const room = backfilled < DRAFT_BACKFILL_PER_SYNC;
        await this.prisma.googleReview.update({
          where: { id: existing.id },
          data: wantsDraft && room
            ? { ...base, draftReply: await this.generateReply(stars, r.comment || '', s, salonName, r.reviewer?.displayName || '', tenantId) }
            : base,
        });
        if (wantsDraft && room) backfilled++;
      }
    }
    await this.writeSettings(tenantId, {
      lastSyncAt: new Date().toISOString(),
      // Only overwritten when Google actually said something. A page that came
      // back without the totals must not erase yesterday's answer and leave the
      // screen saying the salon has no reviews.
      ...(googleTotal === null ? {} : { googleTotal }),
      ...(googleRating === null ? {} : { googleRating }),
      ...(googleTotal === null && googleRating === null ? {} : { googleStatsAt: new Date().toISOString() }),
    });
    // Drafts written on an earlier tick that have now waited long enough.
    const posted = await this.autoPostDue(tenantId, s, salonName).catch((e) => {
      this.logger.warn(`Auto-reply pass failed for ${tenantId}: ${String(e).slice(0, 120)}`);
      return 0;
    });
    if (backfilled) this.logger.log(`Wrote ${backfilled} missing reply suggestion(s) for ${tenantId}.`);
    return { fetched: reviews.length, drafted, alerted, posted };
  }

  /**
   * Post the replies that have waited long enough.
   *
   * Runs on the same tick as the sync, so a review drafted now is posted by a
   * later tick — never in the same breath as the customer pressing submit.
   *
   * FOUR THINGS HAVE TO BE TRUE, and each one is checked here rather than
   * trusted from upstream, because this writes in public under the salon's own
   * name and a wrong reply cannot be taken back quietly:
   *
   *   1. the salon has not asked to approve first
   *   2. the review earns it — 4 stars or better, and `decide` already left it
   *      DRAFTED, which is what rules out a complaint inside a five-star review
   *   3. it is at least AUTO_REPLY_DELAY_MIN old
   *   4. the salon is under its daily cap
   *
   * Google's reply endpoint is a PUT — replacing a reply with the same text is
   * a no-op — so a crash between posting and recording costs nothing worse than
   * one repeated call on the next tick.
   */
  private async autoPostDue(tenantId: string, s: GbrSettings, salonName: string): Promise<number> {
    // rt335: with the AI office open, Vy's level decides; closed, the salon's own switch does.
    const level = await this.vyLevel(tenantId);
    const minStars = reviewAutoMinStars(level, s.autoMinStars, !!s.approveFirst);
    if (minStars === null) return 0;
    const cutoff = new Date(Date.now() - AUTO_REPLY_DELAY_MIN * 60_000);
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);

    const postedToday = await this.prisma.auditLog.count({
      where: { tenantId, action: 'google_reviews.auto_replied', createdAt: { gte: dayStart } },
    }).catch(() => 0);
    let budget = AUTO_REPLY_DAILY_CAP - postedToday;
    if (budget <= 0) {
      this.logger.warn(`Auto-reply: tenant ${tenantId} hit the daily cap of ${AUTO_REPLY_DAILY_CAP}.`);
      return 0;
    }

    const due = await this.prisma.googleReview.findMany({
      where: {
        tenantId,
        status: 'DRAFTED',
        repliedAt: null,
        starRating: { gte: minStars },
        draftReply: { not: null },
        // A review with no create time from Google has no provable age, so it
        // waits for a person rather than being assumed old enough.
        reviewCreatedAt: { not: null, lte: cutoff },
      },
      // rt402: NEWEST FIRST. Oldest-first put a backlog of old drafts ahead of
      // today's review, and a review Google had already removed sat at the head
      // of the queue failing on every tick. A fresh review is the one a quick
      // answer matters for; the backlog drains behind it.
      orderBy: { reviewCreatedAt: 'desc' },
      // A few more than the budget, so rows that fail do not use up the tick.
      take: budget + AUTO_REPLY_SPARE,
    });

    let posted = 0;
    for (const row of due) {
      const text = (row.draftReply || '').trim();
      if (!text) continue;
      // Belt and braces: the query already excludes these, and this is the last
      // line before something public happens.
      if (row.starRating < 4 || this.negativeSignal(row.comment || '')) continue;
      if (budget <= 0) break;
      try {
        await this.postReply(s, row.googleReviewId, text);
        await this.prisma.googleReview.update({
          where: { id: row.id },
          data: { status: 'REPLIED', replyText: text, repliedAt: new Date() },
        });
        await this.audit(tenantId, null, 'google_reviews.auto_replied', row.id);
        posted++; budget--;
      } catch (e) {
        // One bad review must not stop the rest, and must not retry for ever.
        this.logger.warn(`Auto-reply failed for ${row.googleReviewId}: ${String(e).slice(0, 140)}`);
        if (e instanceof ReplyRefused && e.googleStatus === 404) {
          const why = await this.whyReply404(s, row.googleReviewId);
          // Gone from Google: it leaves the queue for good.
          if (why === 'gone') await this.dropGone(tenantId, row.id, null).catch(() => undefined);
          // The location itself is not found: every row would fail the same way.
          if (why === 'location') break;
        }
        // Google refused the account (expired or revoked access): the same for every row.
        if (e instanceof ReplyRefused && (e.googleStatus === 401 || e.googleStatus === 403)) break;
      }
    }
    if (posted) this.logger.log(`Auto-reply: ${posted} for "${salonName}" (${tenantId}).`);
    return posted;
  }

  /** rt514: Vy's level only when the owner chose one; otherwise this screen's switch decides. */
  private async vyLevel(tenantId: string) {
    if (!this.autonomy) return null;
    return this.autonomy.chosenLevelFor(tenantId, 'vy').catch(() => null);
  }

  /** Star + text → status + optional draft reply. */
  private decide(stars: number, comment: string, s: GbrSettings, alreadyReplied: boolean): GStatus {
    if (alreadyReplied) return 'REPLIED';
    if (stars <= s.alertMaxStars) return 'NEEDS_ATTENTION'; // low or neutral → a human handles it
    if (stars >= s.autoMinStars && this.negativeSignal(comment)) return 'NEEDS_ATTENTION'; // high star but complains
    if (stars >= s.autoMinStars) return 'DRAFTED';
    return 'NEEDS_ATTENTION';
  }

  /** Generate a reply: AI (personalised, language-matched) with a template fallback. */
  private async generateReply(stars: number, comment: string, s: GbrSettings, salonName: string, reviewerName: string, tenantId: string | null = null, note?: string): Promise<string> {
    const ai = await this.aiReply(stars, comment, s, salonName, reviewerName, tenantId, note).catch(() => null);
    if (ai) return ai;
    // rt414: the template speaks the reply's language too — a Vietnamese shop is not answered "Hi there".
    const lang = replyLanguage(comment, await this.homeLangOf(tenantId));
    return lang === 'vi'
      ? draftReplyVi(stars, salonName, this.firstName(reviewerName), s.tone, this.hash(comment + salonName))
      : this.draftReply(stars, originalText(comment), s.tone, salonName, this.firstName(reviewerName));
  }

  /** rt414: the language of this shop's own market, for a review that has no words of its own. */
  private async homeLangOf(tenantId: string | null): Promise<'vi' | 'en'> {
    if (!tenantId) return 'en';
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true, timezone: true } }).catch(() => null);
    return homeLang(t as { market?: string | null; timezone?: string | null } | null);
  }

  /** Ask Claude to write ONE short, genuine reply in the review's own language.
   *  Returns null when no API key is configured or the call fails (caller falls
   *  back to a template), so the feature always works. */
  private async aiReply(stars: number, comment: string, s: GbrSettings, salonName: string, reviewerName: string, tenantId: string | null = null, note?: string): Promise<string | null> {
    const key = process.env.ANTHROPIC_API_KEY || '';
    if (!key) return null;
    const first = this.firstName(reviewerName);
    const toneDesc = s.tone === 'professional' ? 'professional and courteous' : s.tone === 'short' ? 'short and sweet (one sentence)' : 'warm and friendly';
    // rt246: the salon's own voice — its rules, its own dish / service names, its past rewrites, a one-off note.
    const extra = voiceBlock({ instruction: s.aiInstruction, examples: s.replyExamples, names: await this.ownNamesFor(tenantId), note });
    const identity = await this.businessIdentity(tenantId);
    // rt414: the customer's own words (not Google's translation of them) decide the language; no words → the shop's own language.
    const lang = replyLanguage(comment, await this.homeLangOf(tenantId));
    const own = originalText(comment);
    const system = `You are the owner of "${salonName}", ${identity}, writing ONE public reply to a Google review. Follow Google's review-reply policy exactly.

STYLE: ${toneDesc}; sound like a real, sincere human — never robotic or templated. Greet by the reviewer's first name if given, otherwise "Hi there,". Thank them, and if they mention something specific (a service, a technician, an experience) acknowledge it naturally. Keep it concise: 1-3 sentences.

${languageRule(lang)}

${PERSPECTIVE_RULES}

IF THE REVIEW IS NEGATIVE (3 stars or fewer, or a complaint inside a higher rating) — this reply is PUBLIC and permanent, and some of what it could say has legal weight:
- Be brief. Two sentences. Thank them for telling you, say you are sorry the visit was not what they wanted, and ask them to contact the salon directly so the owner can speak with them.
- NEVER accept fault, apologise FOR an act, or agree that anything described actually happened. "We're sorry your visit wasn't what you hoped for" — never "we're sorry we hurt you".
- NEVER dispute, correct or explain away what the customer said. Arguing in public loses even when the salon is right.
- NEVER mention anyone's health, injury, pain, infection, scarring, or any medical or legal matter, even to deny it — not one word, whatever the review claims.
- NEVER offer a refund, a free service, a discount or any compensation. That is the owner's decision and Google's policy forbids offers in replies.
- NEVER name a staff member, and never comment on one.
- Do not be defensive, wounded, or sarcastic.

GOOGLE POLICY — never include any of these (they can get the reply or the listing penalized): promotional language, discounts, coupons or offers (e.g. "come back for 10% off"); incentives of any kind; keyword stuffing (cramming service names, city names, or business keywords to game search); phone numbers, emails, URLs, addresses, or any contact info; the customer's last name or private details; opinions on politics, religion, ethics, or social issues. Never be defensive, sarcastic, or argumentative; never invent facts or promise refunds.

If the review is negative or mentions a problem: briefly acknowledge it, apologize sincerely, and warmly invite them to give the salon another chance — WITHOUT posting any contact details.

Output ONLY the final reply text: no quotes, no preamble.${extra}`;
    const userMsg = `Star rating: ${stars}/5\nReviewer first name: ${first || '(unknown)'}\nReview text: "${own || '(no text — rating only)'}"`;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(forModel({
        model: reviewModel(),
        max_tokens: 400, // Haiku 5.5 counts ~30% more tokens for the same text
        system,
        messages: [{ role: 'user', content: userMsg }],
      })),
    });
    if (!res.ok) {
      this.usage?.record({ feature: 'review-reply', tenantId, model: 'unknown', input: 0, output: 0, failed: true });
      return null;
    }
    const data = (await res.json()) as { content?: { text?: string }[]; model?: string; usage?: Record<string, number> };
    this.usage?.record({
      feature: 'review-reply', tenantId,
      model: data.model || reviewModel(),
      input: Number(data.usage?.input_tokens ?? 0) || 0,
      output: Number(data.usage?.output_tokens ?? 0) || 0,
      cacheRead: Number(data.usage?.cache_read_input_tokens ?? 0) || 0,
      cacheWrite: Number(data.usage?.cache_creation_input_tokens ?? 0) || 0,
    });
    const text = data.content?.[0]?.text?.trim();
    return text || null;
  }

  private negativeSignal(comment: string): boolean {
    const c = (comment || '').toLowerCase();
    if (!c) return false;
    const bad = ['wait', 'waited', 'rude', 'dirty', 'unhappy', 'disappoint', 'refund', 'worst', 'never again', 'infection', 'hurt', 'overcharg', 'cold', 'broke', 'bad', 'terrible', 'awful', 'slow', 'expensive'];
    return bad.some((w) => c.includes(w));
  }

  private firstName(name: string | null | undefined): string {
    const n = (name || '').trim();
    if (!n) return '';
    return n.split(/\s+/)[0];
  }

  /** Build a warm, varied reply. Varied by review id so replies aren't identical. */
  private draftReply(stars: number, comment: string, tone: GbrSettings['tone'], salonName: string, first: string): string {
    const hi = first ? `Hi ${first}, ` : 'Hi there, ';
    const salon = salonName || 'our salon';

    // THE TEMPLATE POOL BELOW IS ALL PRAISE, AND IT USED TO BE THE ONLY POOL.
    //
    // Nothing reached it with a low rating because bad reviews were never
    // drafted at all. Now they are, and without this branch a one-star review
    // alleging an injury would have been answered "thank you so much for the
    // kind words and the 1-star review!" — which is the single worst sentence
    // this product could publish in a salon's name.
    //
    // What a reply to a bad review may do: be sorry that the visit was not
    // what the customer wanted, and offer to talk. What it must NOT do, in
    // public, under the salon's name: accept fault, dispute the customer's
    // account, discuss anyone's health or injuries, or promise money. Those
    // are decisions for the owner, and some of them have legal weight.
    if (stars <= 3) {
      const sorry = [
        `${hi}thank you for telling us. We're sorry your visit wasn't what you hoped for. Please contact ${salon} directly so the owner can speak with you personally.`,
        `${hi}we're sorry to hear about your experience. We take this seriously and would like to speak with you — please reach out to ${salon} directly.`,
        `${hi}thank you for taking the time to share this. This is not the experience we want anyone to have. Please get in touch with ${salon} so we can talk it through.`,
      ];
      return sorry[Math.abs(this.hash(comment + salon)) % sorry.length];
    }
    const warm = [
      `${hi}thank you so much for the kind words and the ${stars}-star review! We're so happy you enjoyed your visit and we can't wait to pamper you again at ${salon}. 💅`,
      `${hi}this made our whole team smile — thank you for the ${stars} stars! It means the world to us. See you again soon at ${salon}! 💕`,
      `${hi}we truly appreciate you taking the time to leave ${stars} stars. Thank you for trusting ${salon} — we look forward to your next visit!`,
    ];
    const pro = [
      `${hi}thank you for your ${stars}-star review. We're delighted you had a great experience and we look forward to welcoming you back to ${salon}.`,
      `${hi}we appreciate your feedback and the ${stars} stars. Thank you for choosing ${salon} — see you next time.`,
      `${hi}thank you for the wonderful review. It's a pleasure serving you at ${salon}, and we hope to see you again soon.`,
    ];
    const short = [
      `Thank you for the ${stars} stars! 💛 See you again soon.`,
      `We appreciate your review — thank you! 🌸`,
      `Thank you so much! It was a pleasure taking care of you. 💅`,
    ];
    const pool = tone === 'professional' ? pro : tone === 'short' ? short : warm;
    const idx = Math.abs(this.hash(comment + salon)) % pool.length;
    return pool[idx];
  }
  private hash(str: string): number {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h << 5) - h + str.charCodeAt(i) | 0;
    return h;
  }

  // ---- manager alert -------------------------------------------------------
  /** rt246: this salon's own services and dishes (live ones), to spell them right in replies. */
  private async ownNamesFor(tenantId: string | null): Promise<string[]> {
    if (!tenantId) return [];
    const db = this.prisma as unknown as Record<string, { findMany?: (a: unknown) => Promise<{ name: string }[]> } | undefined>;
    const [svc, menu] = await Promise.all([
      db.service?.findMany?.({ where: { tenantId, isActive: true, archivedAt: null }, select: { name: true }, take: 80 }).catch(() => []) ?? Promise.resolve([]),
      db.menuItem?.findMany?.({ where: { tenantId, isActive: true }, select: { name: true }, take: 80 }).catch(() => []) ?? Promise.resolve([]),
    ]);
    return ownNames([...(menu ?? []), ...(svc ?? [])].map((x) => x.name));
  }

  private async salonName(tenantId: string): Promise<string> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    return t?.name || 'your salon';
  }

  /**
   * What line of business to tell the model this is — "a nail salon",
   * "a bakery", "a real estate team".
   *
   * This prompt opened with "You are the owner of X, a nail salon" for every
   * tenant on the platform, including a Vietnamese restaurant whose replies go
   * out PUBLICLY on Google Maps under the owner's name. It mostly survived
   * because the review text pulls the model back — somebody praising the food
   * gets a reply about the food — but it is a lie in the prompt that only has
   * to bite once, on the one review that says nothing but "5 stars".
   *
   * Same source of truth the hotline and the Messenger bot already use: the
   * business type, refined by the declared trade. Unknown answers SALON, so a
   * tenant that has declared nothing keeps the prompt it has today.
   */
  private async businessIdentity(tenantId: string | null): Promise<string> {
    if (!tenantId) return personaFor(null).identity;
    const [t, row, ind] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } }).catch(() => null),
      this.prisma.setting.findFirst({ where: { tenantId, key: 'industry' }, select: { value: true } }).catch(() => null),
    ]);
    const trade = (row?.value as { trade?: string } | null)?.trade ?? null;
    return personaFor((t as { businessType?: string } | null)?.businessType ?? null, trade, chosenIndustry(ind?.value)).identity;
  }

  private async alertManager(tenantId: string, reviewRowId: string, stars: number, r: GoogleApiReview, s: GbrSettings, salonName: string) {
    const n = await this.settings.getNotificationSettings(tenantId);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { contactEmail: true } });
    const to = (s.alertEmail || tenant?.contactEmail || n.senderEmail || '').trim();
    if (!to) return; // nowhere to send
    const transport = this.buildTransport(n, salonName);
    const who = r.reviewer?.displayName || 'A customer';
    const stded = '★'.repeat(stars) + '☆'.repeat(5 - stars);
    const subject = `⚠️ New ${stars}-star Google review needs your attention`;
    const body = `${who} left a ${stars}-star review for ${salonName}.\n\n"${r.comment || '(no text)'}"\n\nWe did NOT auto-reply. Please respond personally on Google.`;
    const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:560px">
      <h2 style="color:#b91c1c;margin:0 0 6px">⚠️ New ${stars}-star review needs a personal reply</h2>
      <p style="color:#475569;margin:0 0 14px">${salonName}</p>
      <div style="border:1px solid #fee2e2;background:#fef2f2;border-radius:12px;padding:16px">
        <div style="font-size:20px;color:#f59e0b;letter-spacing:2px">${stded}</div>
        <div style="font-weight:700;color:#1e293b;margin:6px 0 4px">${who}</div>
        <div style="color:#334155;line-height:1.5">${(r.comment || '(no text left)').replace(/</g, '&lt;')}</div>
      </div>
      <p style="color:#64748b;font-size:14px;margin:16px 0 0">Lumio did <strong>not</strong> auto-reply to this one — negative and neutral reviews always go to you so you can respond personally and win the customer back.</p>
    </div>`;
    await this.notifications.send({
      tenantId, channel: NotificationChannel.EMAIL, recipient: to, subject, body, html,
      relatedType: 'google_review', relatedId: reviewRowId,
      smtp: transport.smtp, brevo: transport.brevo, gmail: transport.gmail,
      mailService: n.mailService, senderName: transport.senderName, replyTo: transport.replyTo,
    });
    await this.prisma.googleReview.update({ where: { id: reviewRowId }, data: { alertedAt: new Date() } });
  }

  private buildTransport(n: Awaited<ReturnType<SettingsService['getNotificationSettings']>>, salonName: string) {
    const senderName = n.senderName || salonName || 'Our salon';
    const replyTo = n.replyTo || n.senderEmail || undefined;
    const smtp = n.smtp.user && n.smtp.pass
      ? { host: n.smtp.host, port: n.smtp.port, user: n.smtp.user, pass: n.smtp.pass, secure: n.smtp.secure, replyTo: n.replyTo || undefined, from: `${senderName} <${n.senderEmail || n.smtp.user}>` }
      : undefined;
    const brevo = n.brevo.apiKey && n.senderEmail
      ? { apiKey: n.brevo.apiKey, senderEmail: n.senderEmail, replyTo: n.replyTo || undefined, senderName: n.brevo.senderName || senderName }
      : undefined;
    const gmail = n.gmail.clientId && n.gmail.clientSecret && n.gmail.refreshToken && n.gmail.senderEmail
      ? { clientId: n.gmail.clientId, clientSecret: n.gmail.clientSecret, refreshToken: n.gmail.refreshToken, senderEmail: n.gmail.senderEmail, senderName, replyTo }
      : undefined;
    return { smtp, brevo, gmail, senderName, replyTo };
  }

  // ---- inbox actions -------------------------------------------------------
  async list(user: AuthenticatedUser, status?: string) {
    const tenantId = this.tenantId(user);
    const where: { tenantId: string; status?: GStatus } = { tenantId };
    if (status && ['NEW', 'DRAFTED', 'REPLIED', 'NEEDS_ATTENTION', 'SKIPPED'].includes(status)) {
      where.status = status as GStatus;
    }
    const rows = await this.prisma.googleReview.findMany({
      where, orderBy: [{ status: 'asc' }, { reviewCreatedAt: 'desc' }], take: 200,
    });
    // WHEN THIS ONE GOES OUT BY ITSELF.
    //
    // The rule lived only in autoPostDue, where nobody can see it. A salon
    // looking at a drafted reply had no way to know whether it was waiting for
    // them or about to publish on its own — the same card meant two opposite
    // things. The server answers it here rather than the screen guessing,
    // because the screen guessing is how the two drift apart.
    const s2 = await this.getSettings(tenantId);
    const minStars = Math.max(4, s2.autoMinStars);
    return rows.map((r) => {
      const willPost = !s2.approveFirst
        && r.status === 'DRAFTED'
        && !r.repliedAt
        && Boolean(r.draftReply)
        && r.starRating >= minStars
        && !this.negativeSignal(r.comment || '')
        && Boolean(r.reviewCreatedAt);
      return {
        ...r,
        /** When this reply posts itself. Null when a person has to send it. */
        autoPostAt: willPost && r.reviewCreatedAt
          ? new Date(new Date(r.reviewCreatedAt).getTime() + AUTO_REPLY_DELAY_MIN * 60_000).toISOString()
          : null,
      };
    });
  }

  /** Approve (and optionally edit) a drafted reply → post it to Google. */
  async approve(user: AuthenticatedUser, id: string, editedText?: string) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.googleReview.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Review not found');
    const text = (editedText && editedText.trim()) || row.draftReply || '';
    if (!text) throw new BadRequestException('No reply text to post.');
    const s = await this.getSettings(tenantId);
    try {
      await this.postReply(s, row.googleReviewId, text);
    } catch (e) {
      if (e instanceof ReplyRefused && e.googleStatus === 404) {
        const why = await this.whyReply404(s, row.googleReviewId);
        if (why === 'gone') {
          await this.dropGone(tenantId, row.id, user.userId ?? null);
          throw new NotFoundException('Đánh giá này không còn trên Google (khách đã xoá hoặc Google đã gỡ). Lumio đã bỏ nó khỏi danh sách.');
        }
        if (why === 'location') throw new BadRequestException('Google không tìm thấy địa điểm đã kết nối. Vào Cài đặt đánh giá, kết nối lại Google rồi chọn đúng địa điểm.');
      }
      throw e;
    }
    // rt246: the owner rewrote the AI's draft — keep it as an example of this salon's voice.
    const learned = rememberEdit(s.replyExamples, { stars: row.starRating, review: row.comment || '', draft: row.draftReply, final: text }, new Date());
    if (learned[0] && learned[0] !== (s.replyExamples ?? [])[0]) await this.writeSettings(tenantId, { replyExamples: learned }).catch(() => undefined);
    await this.prisma.googleReview.update({ where: { id: row.id }, data: { status: 'REPLIED', replyText: text, repliedAt: new Date() } });
    await this.audit(tenantId, user.userId, 'google_reviews.reply_posted', row.id);
    return { ok: true };
  }

  async skip(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.googleReview.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Review not found');
    await this.prisma.googleReview.update({ where: { id: row.id }, data: { status: 'SKIPPED' } });
    await this.audit(tenantId, user.userId, 'google_reviews.skipped', row.id);
    return { ok: true };
  }

  /** Re-draft the reply for one review (owner wants a fresh AI suggestion). */
  /**
   * rt414 — "SOẠN TRẢ LỜI CHO CÁC ĐÁNH GIÁ CŨ".
   *
   * A review older than DRAFT_MAX_AGE_DAYS gets no suggestion by itself (the
   * money gate), so a shop that connects with a backlog sees empty boxes, and
   * an empty box never posts by itself. The gate stays. This is the owner
   * ASKING: a bounded batch, newest first, for this salon's own rows that
   * still need an answer and have no suggestion.
   */
  async draftMissing(user: AuthenticatedUser): Promise<{ written: number; left: number }> {
    const tenantId = this.tenantId(user);
    const where = { tenantId, status: { in: ['DRAFTED', 'NEEDS_ATTENTION'] as GStatus[] }, repliedAt: null, OR: [{ draftReply: null }, { draftReply: '' }] };
    const rows = await this.prisma.googleReview.findMany({ where, orderBy: { reviewCreatedAt: 'desc' }, take: DRAFT_ON_REQUEST_MAX });
    const s = await this.getSettings(tenantId);
    const salonName = await this.salonName(tenantId);
    let written = 0;
    for (const row of rows) {
      const draft = await this.generateReply(row.starRating, row.comment || '', s, salonName, row.reviewerName || '', tenantId).catch(() => '');
      if (!draft) continue;
      // Only if it is still empty and still unanswered: a person may have typed or answered meanwhile.
      const got = await this.prisma.googleReview.updateMany({ where: { id: row.id, tenantId, repliedAt: null, OR: [{ draftReply: null }, { draftReply: '' }] }, data: { draftReply: draft } });
      written += got.count;
    }
    const left = await this.prisma.googleReview.count({ where }).catch(() => 0);
    await this.audit(tenantId, user.userId, 'google_reviews.drafted_on_request', tenantId);
    return { written, left };
  }

  async regenerate(user: AuthenticatedUser, id: string, note?: string) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.googleReview.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Review not found');
    const s = await this.getSettings(tenantId);
    const salonName = await this.salonName(tenantId);
    const draft = await this.generateReply(row.starRating, row.comment || '', s, salonName, row.reviewerName || '', tenantId, typeof note === 'string' ? note.slice(0, 300) : undefined);
    /**
     * A new suggestion does not change what kind of review this is.
     *
     * This used to force the row to DRAFTED. Asking for a better sentence on an
     * angry one-star therefore moved it out of "needs attention" and into the
     * queue that posts by itself — the auto-post gates would still have refused
     * it, but the salon would have watched the card vanish from the tab it was
     * working through, which is its own kind of broken.
     */
    const status = row.status === 'NEW' ? 'DRAFTED' : row.status;
    await this.prisma.googleReview.update({ where: { id: row.id }, data: { draftReply: draft, status } });
    return { ok: true, draft };
  }

  /**
   * One page of reviews, newest-updated first.
   *
   * Split out of the sync so the walk above reads as a walk, and so the totals
   * Google reports alongside the page have a named home.
   */
  private async fetchReviewPage(parent: string, token: string, pageToken?: string): Promise<{
    reviews?: GoogleApiReview[]; nextPageToken?: string; averageRating?: number; totalReviewCount?: number;
  }> {
    const qs = new URLSearchParams({ pageSize: String(GBR_PAGE_SIZE), orderBy: 'updateTime desc' });
    if (pageToken) qs.set('pageToken', pageToken);
    const res = await fetch(`https://mybusiness.googleapis.com/v4/${parent}/reviews?${qs.toString()}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new BadRequestException(`Google reviews fetch failed (${res.status}). ${t.slice(0, 160)}`);
    }
    return (await res.json()) as { reviews?: GoogleApiReview[]; nextPageToken?: string; averageRating?: number; totalReviewCount?: number };
  }

  private async postReply(s: GbrSettings, googleReviewId: string, text: string) {
    if (!s.accountId || !s.locationId) throw new BadRequestException('No Google location selected.');
    const token = await this.accessToken(s);
    const name = `${this.reviewsParent(s)}/reviews/${googleReviewId}`;
    const res = await fetch(`https://mybusiness.googleapis.com/v4/${name}/reply`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ comment: text }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new ReplyRefused(res.status, t);
    }
  }

  /**
   * rt402 — WHAT A 404 ON A REPLY MEANS. Google says "not found" for two
   * different things: the review is gone (the customer deleted it, or Google
   * took it down), or the saved location is no longer the one this account
   * manages. Ask Google which before touching anything: the review by name,
   * then the list it would be in.
   */
  private async whyReply404(s: GbrSettings, googleReviewId: string): Promise<'gone' | 'location' | 'unknown'> {
    try {
      const token = await this.accessToken(s);
      const parent = this.reviewsParent(s);
      const one = await fetch(`https://mybusiness.googleapis.com/v4/${parent}/reviews/${googleReviewId}`, { headers: { authorization: `Bearer ${token}` } });
      if (one.ok) return 'unknown';
      if (one.status !== 404) return 'unknown';
      const list = await fetch(`https://mybusiness.googleapis.com/v4/${parent}/reviews?pageSize=1`, { headers: { authorization: `Bearer ${token}` } });
      return list.ok ? 'gone' : 'location';
    } catch { return 'unknown'; }
  }

  /** A review Google no longer has leaves this salon's inbox — its own row only. */
  private async dropGone(tenantId: string, rowId: string, userId: string | null) {
    await this.prisma.googleReview.deleteMany({ where: { id: rowId, tenantId } });
    await this.audit(tenantId, userId, 'google_reviews.gone_removed', rowId);
  }

  // ---- audit ---------------------------------------------------------------
  private async audit(tenantId: string, userId: string | null, action: string, resourceId?: string) {
    try {
      await this.prisma.auditLog.create({
        data: { tenantId, userId: userId || null, action, resourceType: 'google_review', resourceId: resourceId || null },
      });
    } catch {
      /* audit must never break the main flow */
    }
  }
}

// Shape of a Google Business Profile v4 review (only the fields we use).
interface GoogleApiReview {
  name?: string;
  reviewId?: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string };
  starRating?: string; // ONE | TWO | THREE | FOUR | FIVE
  comment?: string;
  createTime?: string;
  reviewReply?: { comment?: string; updateTime?: string };
}

/** A short one-line address (street + city + state) to tell same-named salons apart. */
function shortAddress(a?: { addressLines?: string[]; locality?: string; administrativeArea?: string }): string {
  if (!a) return '';
  const line = (a.addressLines || []).join(' ').trim();
  return [line, a.locality, a.administrativeArea].filter(Boolean).join(', ');
}

/**
 * Did Google refuse the VIDEO in a localPost (so the post should go again
 * without it)? 400 is the documented answer; 5xx is what Google often sends in
 * practice. 401/403/404 are about the account or the location, not the video.
 */
export function gbpVideoRefused(status: number): boolean {
  if (status === 401 || status === 403 || status === 404) return false;
  return status === 400 || status >= 500;
}
