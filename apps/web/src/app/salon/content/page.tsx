'use client';

/**
 * "Nội dung hôm nay" — what this salon should film today.
 *
 * Read on a phone, standing up, between customers. That single fact drives
 * every layout choice here: one card per idea, the shot list before the
 * caption (you film first, you write later), a copy button instead of asking
 * anyone to retype an English caption, and buttons big enough for a thumb.
 *
 * The "vì sao gợi ý" line is never hidden behind a tap. It is the whole reason
 * an owner believes the idea is worth 15 minutes — it quotes their own numbers
 * back at them.
 */

import { directPaused } from '../../../lib/store-direct';
import { approvalQueue, hoursLeft, leftText, needsApproval } from '../../../lib/approval';
import { useDesignFonts } from '../../../lib/design-fonts';
import { clientProgress } from '../../../components/plan-sheet';
import { PlanLinkButton } from '../../../components/PlanLinkButton';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SalonShell } from '../../../components/SalonShell';
import dynamic from 'next/dynamic';
// TABS LOAD WHEN OPENED. This page statically imported every tab's component
// — about 330 KB of source on top of its own 420 KB — so opening "Hôm nay"
// downloaded the plan board, the trend feed, the SEO roadmap and the
// onboarding report the person might never look at. Each is now its own
// chunk, fetched the first time its tab is shown.
const lazyTab = () => <div style={{ padding: 24, color: 'var(--c94a3b8)', fontSize: 13 }}>…</div>;
const SeoRoadmap = dynamic(() => import('../../../components/SeoRoadmap').then((m) => m.SeoRoadmap), { ssr: false, loading: lazyTab });
const OnboardingReport = dynamic(() => import('../../../components/OnboardingReport').then((m) => m.OnboardingReport), { ssr: false, loading: lazyTab });
const WeekPlanBoard = dynamic(() => import('../../../components/WeekPlanBoard').then((m) => m.WeekPlanBoard), { ssr: false, loading: lazyTab });
const PlanSheet = dynamic(() => import('../../../components/PlanSheet').then((m) => m.PlanSheet), { ssr: false, loading: lazyTab });
const PlanIdeas = dynamic(() => import('../../../components/PlanIdeas').then((m) => m.PlanIdeas), { ssr: false, loading: lazyTab });
const TrendsTab = dynamic(() => import('../../../components/TrendsTab').then((m) => m.TrendsTab), { ssr: false, loading: lazyTab });
const SuggestionInbox = dynamic(() => import('../../../components/SuggestionInbox').then((m) => m.SuggestionInbox), { ssr: false, loading: lazyTab });
const PostDetailModal = dynamic(() => import('../../../components/PostDetailModal').then((m) => m.PostDetailModal), { ssr: false, loading: () => null });
import { Panel } from '../../../components/Panel';
import { CardHead } from '../../../components/CardHead';
import { isNorthAmerica } from '../../../lib/markets';
import { checkPost, applyFix } from '../../../lib/post-check';
import { uiMarket } from '../../../lib/ui-market';
import { useAuth } from '../../../lib/auth';
import { apiFetch, apiUpload, UPLOAD_CANCELLED } from '../../../lib/api';
import { swapFooter, hasFooter } from '../../../lib/post-footer';
import { notify } from '../../../lib/feedback';
import { ui } from '../../../lib/ui';
import { useLang } from '../../../lib/i18n';
import { useIsMobile } from '../../../lib/responsive';
import { wallToInstantISO, instantToWall, wallTomorrowAt, fmtInTz, salonTz } from '../../../lib/datetime';
import { ItemComments, TeamChatDock, TeamChatWindow } from '../../../components/ContentChat';
import { MonthCalendar, IgGrid, PostPreview, MediaList, ChannelChips, CHANNEL_NAME, TONES, postTone, approvedLine, type MediaItem, type Channel } from '../../../components/PostStudio';
import type { OfferForm } from '../../../components/WeekPlanBoard';
import { addDays, type AheadBlock } from '../../../components/plan-grid';
import type { DayIdeas } from '../../../components/PlanSheet';
import { PlanWeekApprove } from '../../../components/PlanWeekApprove';
import { TopicResults } from '../../../components/TopicResults';
import type { DayWorkApi, DayWorkView } from '../../../components/PlanDayWork';
import { MachinePost } from '../../../components/MachinePost';
import { PromoRunWindow, PromoStrip } from '../../../components/PromoRun';
import type { PromoState } from '../../../lib/promo-run';
import { todayIn } from '../../../components/PlanDayRequest';
import type { RouteNoteView } from '../../../components/RouteNote';
import { entryToDraft, entryFromIdea, mergeIdeaInto, entryHasContent, nextMonth, monthTitle, shiftMonth, monthInRange, type PlanEntry, type PlanPatch, type PlanTags } from '../../../components/plan-sheet';
import { MonthBriefEditor, type MonthBriefData } from '../../../components/MonthBrief';
import type { TeamSuggestion } from '../../../components/SuggestionInbox';
import { SendSuggestion, type SuggestionDraft } from '../../../components/SendSuggestion';
import type { TrendCard } from '../../../components/TrendsTab';
import { fitForSocial, videoPosterDataUrl } from '../../../lib/image';
import { phashOfUrl } from '../../../lib/media-hash';
import { guardLines, mergeGuards, type MediaGuardView } from '../../../lib/media-guard-view';
import { PromoStrategyCard, type StrategyView } from '../../../components/PromoStrategyCard';
import { ind } from '../../../lib/ui-industry';
import { DesignTemplates } from '../../../components/DesignTemplates';
import { ShopStart } from '../../../components/ShopStart';
import { AutoCommentsSettings, CommentOutcome, PostCommentsPicker, type AutoCommentsView, type CommentJob, type PostCommentOverride } from '../../../components/AutoCommentsBox';

interface Idea {
  id: string;
  rank: number;
  status: string;
  /** Where it went up. Empty until somebody pastes it. */
  postedUrl?: string | null;
  formatName: string | null;
  title: string;
  hook: string | null;
  shotList: string | null;
  caption: string | null;
  hashtags: string | null;
  bestTime: string | null;
  reason: string | null;
  /** The generation snapshot — carries the trend the idea adapted and today's pillar. */
  signals?: {
    trend?: { title: string; source: string; thumbUrl: string | null; url: string | null } | null;
    pillar?: { vi: string; en: string } | null;
  } | null;
}
interface TrendNote { id: string; title: string; body: string }
interface Payload { forDate: string; ideas: Idea[]; trendNotes: TrendNote[] }
interface SeasonEvent {
  name: string; daysAway: number; note: string;
  /** The calendar date itself, ISO. Sent all along; the screen never printed it. */
  date?: string;
  spanDays?: number; precision?: 'exact' | 'approximate'; scope?: string; caveat?: string;
}

/**
 * A holiday's own date, read off the digits.
 *
 * Deliberately not put through a timezone: these are calendar dates, not
 * instants. `2026-04-26` parsed as UTC midnight and rendered in Austin is the
 * 25th — which is how a shop ends up posting its Labor Day content on Sunday.
 * The weekday comes from a UTC date built from the same three numbers, so it
 * cannot drift either.
 */
function holidayDate(iso: string | undefined, vi: boolean, now = new Date()): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const W = vi ? ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dm = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  // The year only when it is not this one — otherwise every row carries a
  // number that never changes and stops being read.
  return `${W[dow]} ${dm}${y === now.getFullYear() ? '' : `/${y}`}`;
}
interface Offer { kind: string; headline: string; detail: string; discountPct: number; protect: string[]; basis: string }
interface Job { kind: string; text: string; why: string; when?: string }
interface ContentSource { label: string; when: string; why: string }
interface FeedLink { key: string; title: string; url: string; what: string; how: string; source: string }
interface Segment {
  key: string; label: string; count: number; sharePct: number;
  avgTicketCents: number; medianGapDays: number | null; favouriteTime: string | null; topService: string | null;
}
interface AudienceTarget { segment: string; label: string; why: string; action: string; prize: string }
interface AdAudience { name: string; who: string; why: string; how: string; order: number; blockedBy?: string }
interface Ads {
  ceiling: { strictCents: number | null; withRepeatCents: number | null; visitsPerYear: number | null; plain: string };
  budget: { dailyCents: number; days: number; totalCents: number; bookingsToBreakEven: number | null; openSlots: number | null; feasible: string; plain: string };
  window: { runDays: number[]; pauseDays: number[]; labels: { run: string[]; pause: string[] }; why: string };
  lead: { medianDays: number | null; sample: number; basis: string };
  channels: { reports: ChannelReport[]; coverage: { total: number; attributed: number; pct: number; unknown: number; ownedDoor: number }; caveat: string | null };
  /**
   * The review the ads card promised the shop — day 7 and day 14.
   *
   * Optional: an older API sends nothing and the block simply does not render,
   * rather than the page dying on a salon whose server has not caught up.
   */
  review?: AdsReview | null;
  plans: PlatformPlan[];
  audiences: AdAudience[];
  money: { ceilingStrict: string | null; ceilingRepeat: string | null; daily: string; total: string };
  /** The year's rhythm: the same money placed against the dates people book for. */
  calendar?: AdsCalendar | null;
  /** Who else the customer sees. Absent when no Places key is configured. */
  competition?: Competition | null;
}
/**
 * WHAT THE TEAM OWES THIS SALON TODAY.
 *
 * The card promises a review on day 7 and day 14 and a message with three
 * numbers. Until this shipped, nothing recorded that a campaign existed — so
 * nothing was ever due, and the promise above the owner's yes button had never
 * once been kept. `started: false` is the loudest state here: the shop agreed
 * and nobody switched it on.
 */
interface AdsReview {
  started: boolean;
  days: number;
  startedAt?: string;
  salon: string;
  reviews: { dayNumber: number; dueDate: string; lateDays: number; done: boolean; doneAt?: string | null }[];
  next: { dayNumber: number; dueDate: string; lateDays: number; done: boolean } | null;
  job?: string | null;
  report: {
    dayNumber: number;
    verdict: 'too-early' | 'winning' | 'tight' | 'losing' | 'no-ceiling';
    perCustomerCents: number | null;
    figures: { value: string; label: string }[];
    message: string;
    doNext: string;
  } | null;
}
interface AdsCalendar {
  baseDaily: string;
  plain: string;
  periods: { from: string; to: string; kind: 'push' | 'base' | 'cut'; days: number; daily: string; total: string; label: string | null; why: string }[];
  months: { month: string; total: string; flat: string; days: number }[];
  diary: { on: string; label: string; line: string }[];
}
interface Competition {
  rivals: number; myReviews: number | null; myRating: number | null;
  top: { name: string; rating: number | null; reviews: number }[];
  gapToTop3: number | null; medianRivalReviews: number | null;
  density: 'quiet' | 'busy' | 'crowded'; weeksAtTwoADay: number | null;
  headline: string; soWhat: string;
}
interface ChannelReport {
  channel: string; label: string; platform: string;
  bookings: number; sharePct: number; revenue: string; avgTicket: string;
  acquired: number; repeatPct: number | null; visitsPerAcquired: number | null;
  valuePerAcquired: string | null;
  last90: number; prior90: number; trend: 'up' | 'flat' | 'down' | 'unknown';
  verdict: 'builds' | 'convenience' | 'fading' | 'weak' | 'unproven';
  says: string;
}
interface AdSetSpec { name: string; who: string; where: string; when: string; exclude: string | null }
interface CampaignSpec {
  name: string; objective: string;
  adSets: AdSetSpec[];
  creative: { headlines: string[]; descriptions: string[]; cta: string; landing: string; visual: string };
  budgetLine: string; before: string[]; measure: string[]; warnings: string[];
}
interface PlatformPlan {
  platform: string; label: string; rank: number;
  status: 'spend' | 'later' | 'hold' | 'unproven';
  evidence: string;
  ceiling: string | null; daily: string | null; total: string | null;
  days: number; bookingsToBreakEven: number | null;
  how: string[]; watch: string;
  /** The build sheet, only for the campaign we are telling them to run. */
  spec: CampaignSpec | null;
}
interface TargetSegment { key: string; label: string; size: number; basis: string; why: string; targeting: string[] }
interface WeekOutcome {
  plannedJobs: number; doneJobs: number; posted: number; postedWithLink: number;
  bookings: number; newCustomers: number; revenueCents: number; reviews: number;
}
interface WeekRow {
  weekKey: string; label: string; startDate: string;
  stageKey: string | null; stageStep: number | null;
  focus: string; edited: boolean; editedByName: string | null; editedAt: string | null;
  approvedAt: string | null; approvedByName: string | null;
  outcome: WeekOutcome | null; outcomeLine: string | null; deltaLine: string | null;
}
interface PlainStep { key: string; icon: string; title: string; line: string; action: string | null; why: string }
interface MarketPlan {
  adults: number | null;
  segments: TargetSegment[];
  primary: TargetSegment | null;
  affordable: { usd: number; households: number; pct: number } | null;
  capacity: number | null;
  penetrationPct: number | null;
  penetrationVerdict: string;
  maxSpend: string | null;
  steps: PlainStep[];
  reasoning: string[];
  limits: string[];
}
interface BriefStep { key: string; order: number; title: string; finding: string; basis: string; confidence: string; soWhat: string }
interface MissingLink { key: string; what: string; unlocks: string; how: string }
interface Brief { headline: string; steps: BriefStep[]; missing: MissingLink[]; complete: boolean; limits: string[] }
interface SeoCheck { key: string; title: string; state: 'pass' | 'warn' | 'fail' | 'unknown'; finding: string; action: string; why: string }
interface Seo { checks: SeoCheck[]; failing: number; unknown: number; measured: number; headline: string; blindSpots: string[] }
interface PromoPlay { key: string; name: string; offer: string; why: string; useWhen: string; avoidWhen: string; cost: 'low' | 'medium' | 'high' }
interface Promo {
  margin: { commissionPct: number | null; grossMarginPct: number | null; source: string; note?: string };
  ceiling: number | null;
  proposed: { discountPct: number; liftNeededPct: number | null; impossible: boolean; verdict: string; plain: string } | null;
  plays: PromoPlay[];
  tryFirst: string[];
  note: string;
}
interface KwAdGroup { name: string; intent: 'book-now' | 'service' | 'design' | 'brand'; keywords: string[]; note: string }
interface KwSeoTopic { title: string; kind: 'money' | 'service' | 'guide' | 'local'; targets: string[]; why: string }
interface KeywordPlan { adGroups: KwAdGroup[]; seoTopics: KwSeoTopic[] }
interface DayPlan { weekday: number; label: string; jobs: Job[] }
interface TrendTopic { label: string; why: string; from: 'salon' | 'region' | 'trade' }
interface TrendLink { key: string; title: string; url: string; what: string; how: string; source: string; topics?: TrendTopic[] }
interface Plan {
  region: { label: string; known: boolean; market: string; source?: string | null; fix?: string | null };
  industry: { code: string; trade: string };
  identity: {
    label: string; declared: boolean; filled: number;
    profile: { whatWeDo: string; whoWeServe: string; languages: string; serviceArea: string; edge: string; avoid: string; trade?: string };
    provenance: string[];
    gaps: { field: string; label: string; cost: string }[];
  };
  events: SeasonEvent[];
  week: {
    days: DayPlan[]; focus: string; basis: string; report?: string | null; daily: Job[]; sources: ContentSource[];
    trade: string; dataThin: boolean; week: number;
    /** What to walk in carrying, summed from the week's own jobs. */
    prep?: { label: string; detail: string }[];
    /** What the week is supposed to move, in numbers next week can check. */
    targets?: { label: string; target: number; unit: string }[];
    stage: { key: string; step: number; title: string; goal: string; why: string; exitWhen: string; progress: { done: number; need: number; label: string } | null } | null;
    teamNote?: string;
  };
  /** Language the AI writes the plan in. Null = decide from the market. */
  contentLang?: string | null;
  weekMeta: {
    weekKey: string; label: string; edited: boolean; editedByName: string | null; editedAt: string | null;
    canEdit: boolean; approvedAt: string | null; approvedByName: string | null;
    ticks?: Record<string, number[]>;
    /** Is the salon seeing this plan on its own screen yet? (See agency-work.) */
    shopSees?: boolean;
  } | null;
  /** The offer form as the team set it (the plan is built from it). */
  offerForm?: OfferForm | null;
  currencySign?: string;
  calendar: SeasonEvent[];
  videoFeeds: FeedLink[];
  productWatch: FeedLink[];
  trends: { weekly: TrendLink[]; monthly: TrendLink[]; regionKnown: boolean };
  audience: { totalCustomers: number; segments: Segment[]; targets: AudienceTarget[]; thin: boolean; basis: string };
  promo: Promo;
  /** This shop's own promotion plan; null for trades it does not cover. */
  strategy?: StrategyView | null;
  area: { ok: boolean; lines: string[]; year: number | null; totalPopulation: number | null; error?: string } | null;
  market: MarketPlan | null;
  ads: Ads | null;
  brief: Brief | null;
  seo: Seo | null;
  keywordPlan: KeywordPlan | null;
  offer: Offer;
  lapsed: { count: number; medianDaysAway: number | null };
  quietSlots: { label: string; fillIndex: number }[];
  thin: boolean;
}

/**
 * What `/content/plan` actually returns.
 *
 * The server writes every phrase it owns in both languages and renders the
 * whole plan twice: Vietnamese at the top level (the shape this page has always
 * read) and English under `en`. The EN/VI switch therefore picks a rendering
 * rather than asking the server to redo the work, which also means switching
 * language costs no round trip and cannot leave half the screen in the other
 * language while a request is in flight.
 */
type PlanEnvelope = Plan & { en?: Plan };

/** What a blank profile field is called on screen, so "cannot check" names the
 *  thing somebody has to go and fill in. */
const MISSING_LABEL: Record<string, string> = {
  phone: 'số điện thoại', address: 'địa chỉ', instagram: 'Instagram', website: 'website',
};

type TabId = 'today' | 'week' | 'trends' | 'calendar' | 'audience' | 'ads' | 'start' | 'map' | 'queue' | 'templates';

/** One post waiting to go out on the salon's own Page / Instagram. */
interface QueuedPost {
  id: string;
  ideaId: string | null;
  channels: Channel[];
  message: string;
  /** Photos and videos in DISPLAY ORDER. Item one is the cover. */
  media: MediaItem[];
  shape: 'text' | 'image' | 'video' | 'carousel';
  scheduledAt: string;
  status: 'draft' | 'scheduled' | 'publishing' | 'posted' | 'failed' | 'expired' | 'cancelled';
  attempts: number;
  lastError: string | null;
  /** Meta's error turned into the one action that fixes it. */
  fix: string | null;
  /** Files removed from storage after the post had been live a while. */
  mediaPurged?: boolean;
  /** TikTok's per-post decisions, when the post goes there. */
  tiktok?: TikTokOpts | null;
  /** The Google post's button, when the post goes there. */
  google?: GbpOpts | null;
  /** The first comments: this post's own say (null = shop templates) and what became of them. */
  comments?: PostCommentOverride | null;
  commentLog?: CommentJob[];
  /** The saved error is about a permission the connection now has. */
  errorIsStale: boolean;
  /** Due, not sent, no error: why, in words. Null otherwise. */
  waiting?: { vi: string; en: string } | null;
  results: { channel: string; id: string | null; url: string | null; error: string | null; urlKind?: 'post' | 'profile'; note?: string; removedAt?: string | null; removedBy?: string | null; removeError?: string | null }[];
  postedAt: string | null;
  createdByName: string | null;
  /** Why it cannot go out as it stands. Empty when it is fine. */
  blockers: string[];
  /**
   * The client wrote on this post and nobody has said the request is done.
   *
   * Set means red, everywhere, and the post does not publish. Replying does
   * not clear it — only marking it handled, editing the post, or the client
   * signing it off. The colour and the publish-hold are the same field on
   * purpose: a red card that quietly published anyway would be worse than no
   * colour at all.
   */
  held?: { at: string; by: string | null; note: string | null } | null;
  /** The team's path — writing → design → ready. See api post-workflow.ts. */
  stage?: 'writing' | 'design' | 'ready';
  writerName?: string | null;
  designerName?: string | null;
  /** Team-only note. Never shown to the client. */
  teamNote?: string | null;
  /** Where this post's files were filed on Drive, for reuse on Google Business / TikTok. */
  driveFolderUrl?: string | null;
  /** The client's sign-off — cleared by the server whenever the post is edited. */
  approvedAt?: string | null;
  approvedByName?: string | null;
}
/** TikTok's per-post decisions — mirrors api tiktok/tiktok.ts TikTokPostOptions. */
/** The button on a Google Business Profile post — see api content/gbp-cta.ts. */
type GbpButton = 'book' | 'call' | 'learn' | 'none';
interface GbpOpts {
  button: GbpButton;
  url: string | null;
  /**
   * Policy risks the team has read and accepted, by code. Google RESTRICTS a
   * few things rather than forbidding them (medical services, alcohol
   * pricing, politics); a licensed med-spa must be able to post about what
   * it does, so the team accepts the risk once per post instead of being
   * stopped for ever. The salon's own screen never shows this.
   */
  ack?: string[];
}
const GBP_BUTTONS: { k: GbpButton; vi: string; en: string; hint: { vi: string; en: string } }[] = [
  { k: 'book', vi: 'Đặt lịch', en: 'Book', hint: { vi: 'mở trang đặt lịch của tiệm', en: 'opens the shop’s booking page' } },
  { k: 'call', vi: 'Gọi ngay', en: 'Call now', hint: { vi: 'gọi số điện thoại trên hồ sơ Google', en: 'dials the phone on the Google profile' } },
  { k: 'learn', vi: 'Tìm hiểu thêm', en: 'Learn more', hint: { vi: 'mở website của tiệm', en: 'opens the shop’s website' } },
  { k: 'none', vi: 'Không nút', en: 'No button', hint: { vi: 'chỉ đăng bài', en: 'just the post' } },
];
const httpsOk = (u: string) => /^https:\/\/[^/\s]+\.[a-z]{2,}(\/|$)/i.test(u.trim());

interface TikTokOpts {
  privacy?: '' | 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY';
  allowComment?: boolean; allowDuet?: boolean; allowStitch?: boolean;
  disclose?: boolean; yourBrand?: boolean; brandedContent?: boolean; aigc?: boolean;
  /** rt269: TikTok policy risks accepted by code, and the video checklist (tied to one video). */
  policyAck?: string[]; confirmed?: boolean; confirmedFor?: string;
}
/** What /content/posts/tiktok-check answers — see api tiktok/tiktok-policy.ts. */
interface TtPolicyIssue { code: string; level: 'hard' | 'risky' | 'warn'; vi: string; en: string; match?: string }
interface TtPolicy {
  blockers: TtPolicyIssue[]; risks: TtPolicyIssue[]; warnings: TtPolicyIssue[];
  openRisks: TtPolicyIssue[]; checklist: { code: string; vi: string; en: string }[]; refusal: string | null;
}
interface TikTokCreator { privacyOptions: string[]; maxDurationSec: number; commentDisabled: boolean; duetDisabled: boolean; stitchDisabled: boolean; checkedAt: string; nickname?: string; username?: string; avatarUrl?: string }
const TT_PRIVACY: { k: NonNullable<TikTokOpts['privacy']>; vi: string; en: string }[] = [
  { k: 'PUBLIC_TO_EVERYONE', vi: 'Công khai', en: 'Everyone' },
  { k: 'MUTUAL_FOLLOW_FRIENDS', vi: 'Bạn bè (theo dõi lẫn nhau)', en: 'Friends' },
  { k: 'FOLLOWER_OF_CREATOR', vi: 'Người theo dõi', en: 'Followers' },
  { k: 'SELF_ONLY', vi: 'Chỉ mình tôi (riêng tư)', en: 'Only me (private)' },
];

/**
 * What still stops this post from reaching TikTok.
 *
 * TikTok's Content Sharing Guidelines are checked by a person watching a
 * screen recording, and the thing they are checking is that the app cannot
 * publish until the creator has made every choice themselves. So the reasons
 * are computed once, here, and used twice: the panel lists them, and the
 * publish button refuses while any of them stand. One source, so the screen
 * and the button can never tell the person two different stories.
 */
function tiktokGate(
  draft: { channels: string[]; media: { kind: string; url: string }[]; tiktok?: TikTokOpts | null },
  tt: { needsReconnect: boolean; creator: TikTokCreator | null } | null,
  clipSec: number | null,
  vi: boolean,
  pol: TtPolicy | null = null,
): string[] {
  if (!draft.channels.includes('tiktok')) return [];
  const o = draft.tiktok ?? null;
  const cr = tt?.creator ?? null;
  const out: string[] = [];
  const say = (a: string, b: string) => { out.push(vi ? a : b); };

  // rt709: a TikTok that is not connected is left out of a post that also goes elsewhere — it does not hold the post
  if ((!tt || tt.needsReconnect) && draft.channels.some((c) => c !== 'tiktok')) return [];
  if (!tt) say('Chưa kết nối TikTok.', 'TikTok is not connected.');
  else if (tt.needsReconnect) say('Kết nối TikTok đã hết hạn — bấm "Kết nối lại TikTok".', 'The TikTok connection has expired — press "Reconnect TikTok".');

  const videos = draft.media.filter((m) => m.kind === 'video');
  if (videos.length === 0) say('Chưa có video — TikTok cần đúng một video.', 'No video yet — TikTok needs exactly one.');
  else if (videos.length > 1) say(`Đang gắn ${videos.length} video — TikTok chỉ nhận một.`, `${videos.length} videos attached — TikTok takes one.`);

  if (!o?.privacy) say('Chưa chọn "Ai xem được bài này" — TikTok bắt buộc người đăng tự chọn.', 'No audience chosen — TikTok requires the creator to pick one.');
  else if (cr?.privacyOptions?.length && !cr.privacyOptions.includes(o.privacy)) say('Tài khoản TikTok không cho phép mức riêng tư đang chọn.', 'This TikTok account does not allow the chosen audience.');

  if (o?.disclose && !o.yourBrand && !o.brandedContent) say('Đã bật "Tiết lộ nội dung thương mại" nhưng chưa chọn loại nào.', 'Commercial disclosure is on but neither kind is chosen.');
  if (o?.brandedContent && o.privacy === 'SELF_ONLY') say('"Nội dung được tài trợ" không đăng ở chế độ "Chỉ mình tôi".', 'Branded content cannot be posted as "Only me".');

  if (cr?.commentDisabled && o?.allowComment) say('Tài khoản đã tắt bình luận trong app TikTok — bỏ tick "Bình luận".', 'Comments are off in the TikTok app — untick "Comment".');
  if (cr?.duetDisabled && o?.allowDuet) say('Tài khoản đã tắt Duet trong app TikTok — bỏ tick "Duet".', 'Duet is off in the TikTok app — untick "Duet".');
  if (cr?.stitchDisabled && o?.allowStitch) say('Tài khoản đã tắt Stitch trong app TikTok — bỏ tick "Stitch".', 'Stitch is off in the TikTok app — untick "Stitch".');

  if (cr?.maxDurationSec && clipSec && clipSec > cr.maxDurationSec + 1) {
    say(`Video dài ${Math.round(clipSec)} giây — tài khoản này chỉ đăng được tối đa ${cr.maxDurationSec} giây.`,
        `The clip runs ${Math.round(clipSec)}s — this account allows ${cr.maxDurationSec}s.`);
  }
  // rt269: TikTok's Community Guidelines — the same reasons the server refuses for (tiktok-policy.ts).
  if (pol) {
    for (const b of pol.blockers) say(`⛔ ${b.vi}${b.match ? ` (từ "${b.match}")` : ''}`, `⛔ ${b.en}${b.match ? ` ("${b.match}")` : ''}`);
    for (const r of pol.openRisks) say(`⚠️ Chưa xác nhận rủi ro: ${r.vi}`, `⚠️ Risk not accepted: ${r.en}`);
    if (pol.checklist.length) say('Chưa xác nhận danh sách kiểm tra video TikTok.', 'The TikTok video checklist is not confirmed.');
  }
  return out;
}

/** What /content/posts/google-check answers — see api content/gbp-policy.ts. */
interface GbpCheckResult {
  summary: string;
  removed: ('phone' | 'link' | 'email' | 'handle' | 'hashtag')[];
  /** Words changed for the Google copy only — "sexy" → "gorgeous". */
  softened?: { vi: string; en: string }[];
  /** Forbidden. No override exists. */
  blockers: { code: string; vi: string; en: string; match?: string }[];
  /** Restricted by Google — the team may accept them. */
  risks?: { code: string; vi: string; en: string; match?: string }[];
  warnings: { code: string; vi: string; en: string; match?: string }[];
  /** `hard`: the six findings nobody may accept — they also arrive inside `blockers` as ⛔ rows. */
  ai: { ok: boolean; hard?: string[]; blockers: string[]; warnings: string[]; sawImage: boolean } | null;
  /** The code to put in `ack` to accept the model's objection. */
  aiCode?: string | null;
  aiOff: boolean;
}

interface QueuePayload {
  connected: {
    pageName: string | null; igUsername: string | null; hasInstagram: boolean; enabled: boolean;
    /** Permissions the stored Page token does NOT carry. Null = we could not ask. */
    missingScopes: string[] | null;
    /** Why, and whether reconnecting is the fix. See api messenger/publish-grant. */
    publishGap?: { cause: 'declined' | 'not-offered' | 'not-requested' | 'stale' | 'unknown'; reconnectHelps: boolean } | null;
  } | null;
  /** The Google Business Profile location, when connected under Đánh giá Google. */
  google?: {
    title: string | null;
    /** What the button points at unless the writer types a link. */
    defaultButton?: GbpButton; bookingUrl?: string | null; website?: string | null;
  } | null;
  /** The TikTok account, when connected: name and what it may post. */
  tiktok?: { displayName: string | null; username?: string | null; avatarUrl?: string | null; needsReconnect: boolean; creator: TikTokCreator | null } | null;
  posts: QueuedPost[];
  /** The shop's first-comment templates, filled for today (components/AutoCommentsBox). */
  autoComments?: AutoCommentsView | null;
  /** Advice, never a refusal: where a month of posts fights itself. */
  crowding: { id: string; minutesApart: number; message: string }[];
  /** Lumio support session: may delete published rows too. */
  canDeletePosted?: boolean;
  /** The owner or the Lumio team may take a published post down from Facebook / Instagram / Google. */
  canTakeDown?: boolean;
  /** What a new post opens with, and the facts a draft is checked against. */
  postKit?: PostKit;
  /** When the server last swept the queue; stale = it had been asleep. */
  sweep?: { lastAt: string | null; stale: boolean };
}

interface ShopFacts {
  name: string; phone?: string | null; address?: string | null;
  city?: string | null; instagram?: string | null;
  website?: string | null; bookingUrl?: string | null;
}
interface PostKit {
  contactBlock: string;
  hashtags: string[];
  starter: string;
  /** The shop saved its own footer; `starter` is that text. */
  custom?: boolean;
  autoStarter?: string;
  missing: ('phone' | 'address' | 'instagram' | 'website')[];
  shop: ShopFacts;
}

/** One icon per kind of job, so the week reads at a glance on a phone. */
const JOB_ICON: Record<string, string> = {
  film: '🎬', photo: '📷', post: '📤', story: '📸', offer: '🏷️',
  winback: '💬', engage: '💚', gbp: '📍', event: '🎪', rest: '·',
};


/**
 * One piece of advice, in the order a person reads it.
 *
 * What it IS, then what to DO, and the working only if they ask. The old
 * version put the derivation inside the same sentence as the finding, so every
 * line carried its own methodology — five dense paragraphs where an owner
 * wanted five short answers. They run a shop; they are not marketing people,
 * and a dashboard that has to be studied is a dashboard nobody opens twice.
 */

/**
 * One week in the archive strip.
 *
 * A horizontal scroller rather than a dropdown: on a phone a dropdown hides
 * how many weeks there are, and how many there are is the point — it is the
 * visible proof that the plan has a past.
 */
function WeekChip({ active, onClick, children }: {
  active: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: '0 0 auto', fontSize: 12, padding: '6px 13px', borderRadius: 999,
        cursor: 'pointer', whiteSpace: 'nowrap', fontWeight: active ? 700 : 500,
        border: `1px solid ${active ? '#6366f1' : 'var(--c334155)'}`,
        background: active ? '#6366f1' : 'transparent',
        color: active ? 'var(--cf8fafc)' : 'var(--c94a3b8)',
      }}
    >{children}</button>
  );
}


function StepCard({ step, T }: { step: PlainStep; T: (vi: string, en: string) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{
      padding: '11px 13px', marginBottom: 8, borderRadius: 10,
      background: 'var(--c1e293b)', border: '1px solid var(--c334155)',
    }}>
      <div style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>
        <span style={{ fontSize: 15 }}>{step.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--c64748b)', textTransform: 'uppercase', letterSpacing: 0.3 }}>
            {step.title}
          </div>
          <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.5, marginTop: 2 }}>
            {step.line}
          </div>
          {step.action && (
            <div style={{
              fontSize: 13, color: 'var(--cbbf7d0)', lineHeight: 1.55, marginTop: 7,
              padding: '7px 10px', borderRadius: 8, background: 'var(--c14532d)',
            }}>
              <b>{T('Làm gì', 'Do this')}:</b> {step.action}
            </div>
          )}
          {step.why && (
            <>
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                style={{
                  marginTop: 6, padding: 0, border: 'none', background: 'transparent',
                  color: 'var(--c64748b)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                {open ? T('Ẩn cách tính', 'Hide the working') : T('Vì sao?', 'Why?')}
              </button>
              {open && (
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6, marginTop: 5 }}>
                  {step.why}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}



/** One link of the strategy chain: the finding, what follows, working on demand. */
function BriefStepRow({ step: st, index: i, T }: {
  step: BriefStep; index: number; T: (vi: string, en: string) => string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 11, padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 'none' }}>
      <div style={{
        flex: '0 0 26px', height: 26, borderRadius: '50%', background: 'var(--c1e293b)',
        color: 'var(--ca5b4fc)', fontSize: 13, fontWeight: 600, display: 'flex',
        alignItems: 'center', justifyContent: 'center',
      }}>{i + 1}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{st.title}</span>
          {st.confidence === 'assumed' && (
            <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--c451a03)', color: 'var(--cfde68a)' }}>
              {T('ước tính', 'estimate')}
            </span>
          )}
        </div>
        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.6, marginTop: 2 }}>{st.finding}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-good)', lineHeight: 1.55, marginTop: 4 }}>→ {st.soWhat}</div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            marginTop: 5, padding: 0, border: 'none', background: 'transparent',
            color: 'var(--c64748b)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline',
          }}
        >
          {open ? T('Ẩn cách tính', 'Hide the working') : T('Vì sao?', 'Why?')}
        </button>
        {open && (
          <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.55, marginTop: 4 }}>
            {T('Căn cứ', 'Basis')}: {st.basis}
          </div>
        )}
      </div>
    </div>
  );
}



/** Which salon's which post a kept file belongs to: it is never offered on another's. */
const draftKey = (tenantId: string | null | undefined, postId: string | null | undefined) => `${tenantId ?? ''}|${postId ?? 'new'}`;
/** While the media store cannot be reached directly (lib/store-direct), a clip over this is offered Google Drive (see bigVideo). */
const DRIVE_FIRST_BYTES = 15 * 1024 * 1024;

/** rt276: a post holds up to 30 photos/videos (Facebook all, Instagram the first 10). */
const POST_MEDIA_MAX = 30;
const IG_MEDIA_MAX = 10;

export default function ContentTodayPage() {
  return <SalonShell><Inner /></SalonShell>;
}

/**
 * One labelled line of the campaign build sheet.
 *
 * A build sheet is read while looking at another screen — Ads Manager on one
 * side, this on the other — so the label has to be findable at a glance rather
 * than buried in a paragraph.
 */
function SpecRow({ k, vi, children }: { k: string; vi: boolean; children: React.ReactNode }) {
  void vi;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 3 }}>{k}</div>
      <div>{children}</div>
    </div>
  );
}

function Inner() {
  const { token, user } = useAuth();
  const { lang } = useLang();
  const vi = lang === 'vi';
  const T = (v: string, e: string) => ind(vi ? v : e);

  const [data, setData] = useState<Payload | null>(null);
  // Both renderings are held; `plan` below is whichever one the language switch
  // is pointing at right now.
  const [planRaw, setPlanRaw] = useState<PlanEnvelope | null>(null);
  // The rendering on screen. `en` is missing only when the server is older than
  // this page, in which case the Vietnamese one is still better than nothing.
  const plan: Plan | null = useMemo(
    () => (planRaw ? (vi ? planRaw : (planRaw.en ?? planRaw)) : null),
    [planRaw, vi],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('queue');
  // rt529: "Lịch content" = the old Plan and Lịch đăng bài on one page — the calendar of days, or the list of posts by step.
  const [planView, setPlanView] = useState<'cal' | 'list'>('list'); // rt541: the post schedule opens first again (team asked)
  useEffect(() => { if (tab === 'week') { setTab('queue'); setPlanView('cal'); } }, [tab]);
  // A notification that says "your post failed" has to LAND on the queue. Read
  // once on mount, not on every render: after that the tabs are the user's.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const want = q.get('tab');
    const known: TabId[] = ['today', 'week', 'trends', 'calendar', 'audience', 'ads', 'start', 'map', 'queue', 'templates'];
    if (want && (known as string[]).includes(want)) setTab(want as TabId);
    if (want === 'queue' && q.get('view') === 'list') setPlanView('list');
    if (want === 'queue' && q.get('promo') === '1') setPromoOpen(true); // rt722: an event of the nail program opens its promotion here
    // rt504: a link to one plan day (from Việc của team or the work board) opens its panel.
    const fd = q.get('day');
    if (want === 'week' && fd && /^\d{4}-\d{2}-\d{2}$/.test(fd)) setPlanFocusDay(fd);
    // Back from TikTok's consent screen: say how it went, once.
    const tt = q.get('tiktok');
    if (tt === 'connected') notify('success', 'Đã kết nối TikTok. Chọn "TikTok" khi tạo bài để đăng.');
    else if (tt === 'error') notify('error', `Kết nối TikTok không thành công (${q.get('msg') || 'lỗi'}). Thử lại, hoặc báo đội Lumio nếu lặp lại.`);
    if (tt) window.history.replaceState({}, '', window.location.pathname + (want ? `?tab=${want}` : ''));
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);
  const [editProfile, setEditProfile] = useState(false);
  const [pf, setPf] = useState({ whatWeDo: '', whoWeServe: '', languages: '', serviceArea: '', edge: '', avoid: '', trade: '' });
  const [savingPf, setSavingPf] = useState(false);
  const [scanningPf, setScanningPf] = useState(false);
  const [pfScan, setPfScan] = useState<{ sources: string[]; warnings: string[]; saved?: boolean; locationSaved?: string | null } | null>(null);
  const [pfNote, setPfNote] = useState('');
  // The archive, and which week is on screen. Null = this week (live).
  const [weeksRaw, setWeeksRaw] = useState<(WeekRow & { en?: WeekRow })[]>([]);
  // The archive strip, in the language on screen — same envelope as the plan.
  const weeks: WeekRow[] = useMemo(
    () => weeksRaw.map((w) => (vi ? w : (w.en ?? w))),
    [weeksRaw, vi],
  );
  const [viewWeek, setViewWeek] = useState<string | null>(null);
  /**
   * The plan as a week (the working sheet, one day at a time) or as the next
   * thirty days on one grid. The grid is where scheduling happens; the week
   * view is where the how of each job lives. Both read the same plans.
   */
  /** On the Ideas tab: the suggestions list, or the full weekly working sheet. */
  // The Ideas tab shows ONE thing at a time. Five sources of raw material
  // stacked on one page was "quá rối"; a segmented control with five short
  // labels puts each source on its own quiet screen.
  const [ideasView, setIdeasView] = useState<'ideas' | 'videos' | 'keywords' | 'lookup' | 'sheet'>('ideas');
  /** The month brief the team writes and the shop reads. */
  const [brief, setBrief] = useState<{ current: string; next: string; month: string; brief: MonthBriefData } | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [ahead, setAhead] = useState<AheadBlock[] | null>(null);
  /** The plan sheet: one slot per day, the team's working document. */
  const [sheet, setSheet] = useState<{ tz: string; today: string; from: string; days: number; month: string; ahead?: { month: string; filled: number }; entries: Record<string, PlanEntry>; tags?: PlanTags; route?: RouteNoteView | null } | null>(null);
  /** The month the plan shows; empty = the salon's current month. */
  const [planMonth, setPlanMonth] = useState<string>('');
  /** The day the plan should open on next — set when an idea is sent there. */
  const [planFocusDay, setPlanFocusDay] = useState<string | null>(null);
  // rt684: the day the "Làm bài trong ngày" window is open for (null = closed)
  const [machineDay, setMachineDay] = useState<string | null>(null);
  // rt711: the salon's promotion (null = not read, or this person has no part in it) and its window
  const [promo, setPromo] = useState<PromoState | null>(null); const [promoOpen, setPromoOpen] = useState(false);
  const [aheadTz, setAheadTz] = useState<string>('');
  const [aheadBusy, setAheadBusy] = useState(false);
  /** The post open in the reading view — never the editor — on the schedule. */
  const [detailId, setDetailId] = useState<string | null>(null);
  // rt710: approving one after another — the posts left for later in this round, or null when not in a round
  const [round, setRound] = useState<{ later: string[]; done: number } | null>(null);
  /**
   * The zone the composer's digits belong to. Salon time by default — the
   * one a shop owner means — and switchable, because a writer in Vietnam
   * scheduling an Austin evening needs to see both and choose one.
   */
  const [postTz, setPostTz] = useState<string>('');
  const [past, setPast] = useState<{
    label: string; week: Plan['week']; editedByName: string | null;
    startDate?: string | null; edited?: boolean;
  } | null>(null);
  const [approving, setApproving] = useState(false);
  // The publishing queue. Loaded on demand: most visits never open this tab,
  // and it is one more round trip on a phone that is already waiting.
  const [queue, setQueue] = useState<QueuePayload | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  /** Suggestions the shop has answered and nobody has turned into a post yet. */
  const [readyFiles, setReadyFiles] = useState(0);
  /** The trend card being written up for the shop, if any. */
  const [sending, setSending] = useState<TrendCard | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  /** rt278: photo addresses that no longer load (hosted copy swept after posting). */
  const [deadPics, setDeadPics] = useState<Set<string>>(() => new Set());
  const [postDraft, setPostDraft] = useState<{
    id?: string; channels: Channel[]; message: string; media: MediaItem[]; at: string;
    stage?: 'writing' | 'design' | 'ready'; writerName?: string; designerName?: string; teamNote?: string;
    tiktok?: TikTokOpts;
    google?: GbpOpts;
    /** The first comments for this post: null = the shop's templates. */
    comments?: PostCommentOverride | null;
    /** The plan-sheet day this post came from — linked back once saved. */
    planDay?: string;
  } | null>(null);
  /** The TikTok connection, as the connect/disconnect buttons need it. */
  /** The composer folded down to its title bar. A month plan is the thing
      being worked ON; an open editor covering it is the thing in the way. */
  const [composerOpen, setComposerOpen] = useState(true);
  // The screen's three folds: the tools menu in the header, the connection
  // details under the one-line strip, and the composer's "advanced" section.
  const [toolsOpen, setToolsOpen] = useState(false);
  const [connOpen, setConnOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);
  const [ttBusy, setTtBusy] = useState(false);
  /** Re-reading what the TikTok account allows, on demand. */
  const [ttCreatorBusy, setTtCreatorBusy] = useState(false);
  /** The attached clip, measured in the browser, so a too-long video is
      caught here rather than by TikTok after the upload finishes. */
  const [ttClip, setTtClip] = useState<{ url: string; sec: number } | null>(null);
  // rt269: TikTok policy check of the draft, asked while it is written.
  const [ttPol, setTtPol] = useState<TtPolicy | null>(null);
  const [ttTicks, setTtTicks] = useState<Record<string, boolean>>({});
  // TikTok's rule: read the LATEST creator info whenever the Post-to-TikTok
  // screen is shown — privacy options, max length, interaction settings and
  // whether the account may post right now. Once per post opened with
  // TikTok ticked (and again when TikTok is ticked later), not on every key.
  const ttPanelKey = postDraft && postDraft.channels.includes('tiktok') && queue?.tiktok && !queue.tiktok.needsReconnect
    ? `${postDraft.id ?? 'new'}` : null;
  useEffect(() => {
    if (!ttPanelKey) return;
    void refreshTikTokCreator();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ttPanelKey]);
  const [mediaInput, setMediaInput] = useState('');
  /**
   * The caption box. A NEW post opens with the shop's footer already typed
   * at the bottom and the caret at the TOP — the writer's words go above the
   * address, so the cursor must start there, not after the hashtags.
   */
  const captionRef = useRef<HTMLTextAreaElement | null>(null);
  const openedDraftRef = useRef<string | null>(null);
  useEffect(() => {
    const key = postDraft ? (postDraft.id ?? 'new') : null;
    if (key === openedDraftRef.current) return;
    openedDraftRef.current = key;
    if (key !== 'new' || !composerOpen) return;
    const el = captionRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(0, 0);
    el.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postDraft, composerOpen]);
  /** The footer editor under the caption: null = closed, else the text being edited. */
  const [footerDraft, setFooterDraft] = useState<string | null>(null);
  /** The shop's auto-comment templates editor, open under the caption. */
  const [commentsPanel, setCommentsPanel] = useState(false);
  const [commentRetryBusy, setCommentRetryBusy] = useState<string | null>(null);
  const [footerBusy, setFooterBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** "3/5" while a batch of photos is going up, so the wait has a shape. */
  const [uploadStep, setUploadStep] = useState<{ done: number; total: number } | null>(null);
  /** A clip on its way up — percent, because a phone clip on shop wifi is a minute of nothing otherwise. */
  const [videoPct, setVideoPct] = useState<number | null>(null);
  // rt293: "Huỷ" while uploading — the clip's request is aborted; the photos
  // stop after the one in flight (which is then not added either).
  const videoAbort = useRef<AbortController | null>(null);
  const photoStop = useRef(false);
  const [photoStopping, setPhotoStopping] = useState(false);
  /** A Drive file being pulled onto the host by the server — what the poll last said. */
  const [driveJob, setDriveJob] = useState<{ pct: number | null; loadedMb: number; sizeMb: number | null } | null>(null);
  /** What the fitter did to the last upload — crop, padding, or nothing. */
  const [fitNote, setFitNote] = useState<string | null>(null);
  /**
   * A heavy clip held back from the direct upload. The road from Vietnam to
   * the API server measured 130–280 KB/s (14/11/2026): a 50 MB clip sat at
   * 98% for minutes. Google Drive takes it fast from here, and the server
   * pulls it from Drive in seconds — so a big clip goes that way.
   */
  const [bigVideo, setBigVideo] = useState<{ file: File; mb: number } | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  // Wrong-salon check on each uploaded file, by its url. `ok` = the person
  // looked and confirmed it IS this salon's (audited on the server).
  const [mediaGuards, setMediaGuards] = useState<Record<string, { g: MediaGuardView; ok: boolean }>>({});
  const noteGuard = (url: string, g: unknown) => {
    const v = g as MediaGuardView | undefined;
    if (!v || !Array.isArray(v.warnings) || !v.warnings.length) return;
    setMediaGuards((m) => ({ ...m, [url]: { g: mergeGuards(m[url]?.g, v), ok: false } }));
  };
  /**
   * Post now, or put it on the calendar.
   *
   * Scheduling was the only way in: write the post, pick a date, save, find the
   * row, press "Post now". Five steps for the commonest thing a salon does —
   * something happened in the shop and they want it up.
   */
  const [postWhen, setPostWhen] = useState<'now' | 'later'>('later');
  // Three views over one queue: a list reads, a calendar plans, a grid judges.
  const [view, setView] = useState<'board' | 'calendar' | 'grid' | 'list'>('calendar');
  /**
   * One filter over every view — set by the counters at the top of the tab.
   * "Show me what is stuck" is the question a person opens this tab with,
   * and a month grid cannot answer it without hiding the rest.
   */
  const [workFilter, setWorkFilter] = useState<'all' | 'held' | 'problem' | 'writing' | 'design' | 'ready' | 'approved' | 'today'>('all');
  // From the agency list's "✏️ N sửa bài" badge: land on the held posts only.
  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get('work');
    if (w === 'held' || w === 'approved' || w === 'ready') setWorkFilter(w);
  }, []);
  /**
   * A bell row or a push said "the shop wrote on THIS": ?post=<id> opens the
   * queue as a list with that post's thread unfolded and scrolled to;
   * ?chat=<subject> unfolds that thread (general / ads / week:… / idea:…) on
   * its tab. Read once; after that the page is the user's.
   */
  const [focusPost, setFocusPost] = useState<string | null>(null);
  const [focusChat, setFocusChat] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const post = q.get('post');
    const chat = q.get('chat');
    if (post) { setFocusPost(post); setView('list'); setWorkFilter('all'); }
    // rt710: a link from the unapproved list opens the post itself, ready to approve
    if (post && q.get('approve') === '1') { setTab('queue'); setDetailId(post); }
    if (chat) setFocusChat(chat);
  }, []);
  /** The shop's raw files — folded away unless something new arrived. */
  const [inboxOpen, setInboxOpen] = useState<boolean | null>(null);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [showPosted, setShowPosted] = useState(true);
  const [postErr, setPostErr] = useState<string | null>(null);
  /** rt742: the clip that did not go up, kept for one press of "send again" — for this salon's this post only. */
  const [failedVideo, setFailedVideo] = useState<{ file: File; of: string } | null>(null);
  useEffect(() => { if (!postErr) setFailedVideo(null); }, [postErr]);
  const [postNote, setPostNote] = useState<string | null>(null);
  // rt603: "Thiết kế lại" on the post being looked at
  const [redo, setRedo] = useState<{ busy: boolean; id?: string; ok?: boolean; text?: string }>({ busy: false });
  // Set only when a person has looked at the warnings and said "post it anyway"
  // — a shop really can mention a partner's number. Cleared whenever the draft
  // closes, so the next post starts guarded again.
  const [contactOverride, setContactOverride] = useState(false);

  /**
   * Google's rules against the draft, live.
   *
   * Asked of the server on every pause in typing while Google Business is a
   * chosen channel: the text Google would receive (the contact block is
   * stripped, not typed twice), what was stripped, and every policy finding.
   * The word list is the server's — one copy, tested there — so the screen
   * never disagrees with the refusal at save time. The model's look at the
   * photo is a button, not a keystroke: it costs a call.
   */
  const [gbp, setGbp] = useState<GbpCheckResult | null>(null);
  const [gbpAi, setGbpAi] = useState<'idle' | 'running'>('idle');
  const [gbpPx, setGbpPx] = useState<{ url: string; w: number; h: number } | null>(null);
  const gbpWanted = Boolean(postDraft?.channels.includes('google'));
  const gbpMessage = postDraft?.message ?? '';
  // The video's still frame is part of what Google gets, so it is part of what is checked.
  const gbpMediaKey = JSON.stringify((postDraft?.media ?? []).map((m) => [m.url, m.kind, m.poster ?? '']));
  // Only the agency may accept a Google risk on a salon's behalf: it is the
  // agency that knows whether the shop is licensed for what it wrote.
  const canEditPlan = Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN';
  const gbpAck = postDraft?.google?.ack ?? [];
  const gbpAckKey = gbpAck.join(',');
  useEffect(() => {
    if (!token || !gbpWanted) { setGbp(null); return; }
    const media = JSON.parse(gbpMediaKey) as [string, string, string][];
    const timer = setTimeout(() => {
      apiFetch<GbpCheckResult>('/content/posts/google-check', {
        method: 'POST', token, body: { message: gbpMessage, media: media.map(([url, kind, poster]) => ({ url, kind, ...(poster ? { poster } : {}) })), ack: gbpAck },
      }).then(setGbp).catch(() => setGbp(null));
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, gbpWanted, gbpMessage, gbpMediaKey, gbpAckKey]);
  // rt269: TikTok's rules against the draft — words, disclosure, the video checklist.
  const ttWanted = Boolean(postDraft?.channels.includes('tiktok'));
  const ttVideoUrl = postDraft?.media.find((m) => m.kind === 'video')?.url ?? '';
  const ttOptsKey = JSON.stringify(postDraft?.tiktok ?? {});
  useEffect(() => {
    if (!token || !ttWanted) { setTtPol(null); return; }
    const timer = setTimeout(() => {
      apiFetch<TtPolicy>('/content/posts/tiktok-check', {
        method: 'POST', token, body: { message: gbpMessage, tiktok: JSON.parse(ttOptsKey), videoUrl: ttVideoUrl },
      }).then(setTtPol).catch(() => setTtPol(null));
    }, 450);
    return () => clearTimeout(timer);
  }, [token, ttWanted, gbpMessage, ttOptsKey, ttVideoUrl]);
  // A new video needs the checklist ticked again.
  useEffect(() => { setTtTicks({}); }, [ttVideoUrl]);
  // The first photo's pixels, measured in the browser — Google wants 250×250
  // at least, and a link's headers never say.
  useEffect(() => {
    if (!gbpWanted) { setGbpPx(null); return; }
    const first = (JSON.parse(gbpMediaKey) as [string, string][]).find(([, kind]) => kind === 'image')?.[0];
    if (!first) { setGbpPx(null); return; }
    const im = new Image();
    im.onload = () => setGbpPx({ url: first, w: im.naturalWidth, h: im.naturalHeight });
    im.onerror = () => setGbpPx(null);
    im.src = first;
  }, [gbpWanted, gbpMediaKey]);

  async function runGbpAi() {
    if (!postDraft || !token || gbpAi === 'running') return;
    setGbpAi('running');
    try {
      const r = await apiFetch<GbpCheckResult>('/content/posts/google-check', {
        method: 'POST', token, body: { message: postDraft.message, media: postDraft.media.map((m) => ({ url: m.url, kind: m.kind, ...(m.poster ? { poster: m.poster } : {}) })), ai: true, ack: postDraft.google?.ack ?? [] },
      });
      setGbp(r);
      if (r.ai && r.ai.ok && r.blockers.length === 0) notify('success', T('Google Business: ảnh và chữ đạt policy.', 'Google Business: photo and text pass policy.'));
    } catch (e) {
      setPostErr(e instanceof Error ? e.message : 'error');
    } finally { setGbpAi('idle'); }
  }
  /**
   * How many queued posts need a human.
   *
   * A post that failed to publish is otherwise invisible: nobody opens this tab
   * to check on something they believe is handled. It is loaded on EVERY visit
   * to the page, not only when the tab is open, because the whole point of the
   * number is to be seen by someone who was not going to look.
   */
  const [postAlerts, setPostAlerts] = useState(0);
  /**
   * Which ideas are open. Absent means "whatever the default is" — the job
   * that is next up opens itself, the rest stay folded — so an empty map is
   * the right first render and a person's click is remembered from then on.
   */
  const [openIdea, setOpenIdea] = useState<Record<string, boolean>>({});
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [unread, setUnread] = useState<{ total: number; bySubject: Record<string, number> }>({ total: 0, bySubject: {} });
  const isMobile = useIsMobile(900);
  /** Tabs that are a calendar: they get the full width, the sidebar folds. */
  const wideTab = tab === 'week' || tab === 'queue';

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      // The plan is computed live and can be slower than the ideas; letting it
      // fail on its own means a slow booking query never blanks the whole page.
      const [today, p] = await Promise.all([
        apiFetch<Payload>('/content/today', { token }),
        apiFetch<PlanEnvelope>('/content/plan', { token }).catch(() => null),
      ]);
      setData(today); setPlanRaw(p);
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // The archive list, loaded once. Cheap, and it is what turns "this week" into
  // a plan with a past rather than a screen that forgets every Monday.
  useEffect(() => {
    if (!token) return;
    apiFetch<(WeekRow & { en?: WeekRow })[]>('/content/weeks', { token })
      .then(setWeeksRaw).catch(() => setWeeksRaw([]));
    apiFetch<{ total: number; bySubject: Record<string, number> }>('/content/chat/unread', { token })
      .then(setUnread).catch(() => undefined);
  }, [token]);

  // Opening an older week fetches it as the team left it.
  useEffect(() => {
    if (!token || !viewWeek) { setPast(null); return; }
    type PastWeek = {
      label: string; week: Plan['week']; editedByName: string | null;
      startDate?: string | null; edited?: boolean;
    };
    apiFetch<PastWeek & { en?: PastWeek }>(
      `/content/weeks/${encodeURIComponent(viewWeek)}`, { token },
    ).then((r) => setPast(vi ? r : (r.en ?? r))).catch(() => setPast(null));
  }, [token, viewWeek, vi]);
  useEffect(() => {
    if (plan?.identity?.profile) setPf({ ...plan.identity.profile, trade: plan.identity.profile.trade ?? '' });
  }, [plan?.identity?.profile]);

  const loadQueue = useCallback(async () => {
    if (!token) return;
    try {
      setQueue(await apiFetch<QueuePayload>('/content/posts', { token }));
    } catch { setQueue({ connected: null, posts: [], crowding: [] }); }
  }, [token]);
  useEffect(() => { if (tab === 'queue') loadQueue(); }, [tab, loadQueue]);
  const loadPromo = useCallback(async () => {
    if (!token) return;
    try { setPromo(await apiFetch<PromoState>('/content/promo-run', { token, quiet: true })); } catch { setPromo(null); }
  }, [token]);
  useEffect(() => { if (tab === 'queue') void loadPromo(); }, [tab, loadPromo]);
  // rt611: posts waiting to be designed are drawn here, quietly, whenever the team has this page open — no machine has to be left on
  useDesignFonts();
  const waitingDesign = (queue?.posts ?? []).some((p) => (p as { designing?: boolean }).designing);
  useEffect(() => {
    if (!token || !canEditPlan || !waitingDesign) return;
    let off = false;
    void import('../../../lib/design-run').then(({ drawWaiting }) => drawWaiting(token)).then((n) => { if (n && !off) void loadQueue(); });
    return () => { off = true; };
  }, [token, canEditPlan, waitingDesign, loadQueue]);
  // The grid needs both halves: the plans (five weeks, drafted on demand) and
  // the schedule (the same posts the queue tab shows). Loaded when the grid is
  // first looked at, refreshed whenever a post is saved from it.
  const loadAhead = useCallback(async () => {
    if (!token) return;
    setAheadBusy(true);
    try {
      const r = await apiFetch<{ tz: string; blocks: AheadBlock[] }>('/content/weeks-ahead?blocks=5', { token });
      setAhead(r.blocks ?? []);
      setAheadTz(r.tz ?? '');
    } catch { setAhead([]); }
    finally { setAheadBusy(false); }
  }, [token]);
  const loadSheet = useCallback(async (month?: string) => {
    if (!token) return;
    const m = month ?? planMonth;
    try { setSheet(await apiFetch(`/content/plan-sheet${m ? `?month=${m}` : ''}`, { token })); } catch { /* the sheet stays as it was */ }
  }, [token, planMonth]);
  const loadBrief = useCallback(async (month?: string) => {
    if (!token) return;
    try { setBrief(await apiFetch(`/content/month-brief${month ? `?month=${month}` : ''}`, { token })); } catch { /* card stays empty */ }
  }, [token]);
  // ONE month for the whole tab. The brief and the plan used to carry a
  // chip row each, and a person who turned one to October read September's
  // plan under October's brief without noticing. Now the bar above both
  // turns both, and the shop's screen turns the same way (ShopWeek).
  //
  // Arrows rather than two fixed chips: nothing carries from one month to the
  // next, so on the 1st every salon starts at an empty calendar — and with
  // two chips alone, the month that just ended became unreachable the moment
  // it ended. A client asking "what did you post for us in November" had to
  // be answered from memory.
  const todayMonth = sheet?.today.slice(0, 7) || brief?.current || '';
  const shownMonth = sheet?.month || brief?.month || '';
  const quickMonths: string[] = todayMonth ? [todayMonth, nextMonth(todayMonth)] : [];
  const canStep = (n: number) => Boolean(sheet?.today && shownMonth && monthInRange(sheet.today, shiftMonth(shownMonth, n)));
  function pickMonth(m: string) {
    setPlanMonth(m);
    void loadBrief(m);
    void loadSheet(m);
  }
  // The month after today's, wherever the person has browsed to: what the
  // shop will be looking at on the 1st.
  const monthAhead = sheet?.ahead ?? null;
  const daysLeftInMonth = (() => {
    if (!sheet?.today) return 99;
    const [y, m, d] = sheet.today.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate() - d;
  })();
  useEffect(() => {
    // Refetched on every visit: a post scheduled from the grid is saved on
    // the queue tab and must show on the grid the moment the person is back.
    if (tab === 'queue') { loadBrief(); loadSheet(planFocusDay ? planFocusDay.slice(0, 7) : undefined); }
    if (tab === 'trends') loadAhead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  async function saveBrief(draft: { month: string; focus: string; goals: string; direction: string; needs: string[] }) {
    if (!token) return;
    setBriefBusy(true);
    try {
      await apiFetch('/content/month-brief', { method: 'POST', token, body: draft });
      await loadBrief(draft.month);
      notify('success', vi ? 'Đã lưu kế hoạch tháng — tiệm thấy ngay.' : 'Month plan saved — the shop sees it now.');
    } catch (e) {
      notify('error', e instanceof Error ? e.message : String(e));
    } finally { setBriefBusy(false); }
  }
  /** The shop's own footer — saved once, under every new post from then on. Empty = back to the built block. */
  async function saveFooter(text: string) {
    if (!token) return;
    setFooterBusy(true);
    try {
      const r = await apiFetch<{ ok: boolean; postKit?: { starter: string; contactBlock: string } }>('/content/post-footer', { method: 'POST', token, body: { text } });
      // The post on screen still carries the OLD footer. Swap it in place —
      // appending would send two addresses under one caption.
      const oldKit = queue?.postKit;
      if (postDraft && oldKit) {
        const oldFooter = oldKit.custom ? oldKit.contactBlock : oldKit.starter;
        const next = text.trim() || r?.postKit?.starter || '';
        setPostDraft({ ...postDraft, message: swapFooter(postDraft.message, oldFooter, oldKit.contactBlock, next) });
      }
      await loadQueue();
      setFooterDraft(null);
      notify('success', text.trim() ? (vi ? 'Đã lưu chân bài cho tiệm — bài mới sẽ mở sẵn với mẫu này.' : 'Footer saved — new posts open with it.') : (vi ? 'Đã về chân bài mặc định.' : 'Back to the built footer.'));
    } catch (e) { notify('error', e instanceof Error ? e.message : String(e)); }
    finally { setFooterBusy(false); }
  }
  /** One cell of the sheet, saved as the person leaves it. Throws so the cell can show "not saved". */
  async function savePlanEntry(day: string, patch: PlanPatch) {
    if (!token) return;
    const r = await apiFetch<{ ok: boolean; day: string; entry: PlanEntry | null }>('/content/plan-sheet', { method: 'POST', token, body: { day, patch } });
    setSheet((cur) => {
      if (!cur) return cur;
      const entries = { ...cur.entries };
      if (r.entry) entries[day] = r.entry; else delete entries[day];
      return { ...cur, entries };
    });
  }
  /**
   * An idea goes onto the PLAN, not into the composer. The team edits it
   * there — pillar, topic, caption, networks — and schedules from there.
   * The idea fills only what the day still lacks; a planned day is never
   * overwritten by a suggestion.
   */
  /**
   * rt683 — "Máy tự làm bài": from the new-post window (or the button beside "+ Bài mới") straight to that day's
   * "Làm bài của ngày này" on the Plan, where the staff ask the machine for the post. Team only; the day's own shop.
   */
  function askMachineFor(dayKey: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return;
    setPostDraft(null); setPostErr(null);
    setMachineDay(dayKey);
  }

  /** The plan day's tools (make, redo, design, approve) — one object for the plan's day panel and the "Làm bài trong ngày" window. */
  function planWorkApi(): DayWorkApi & { onChanged: () => void } {
    return {
                      load: (day) => apiFetch<DayWorkView>(`/content/plan-sheet/draft/${day}`, { token }),
                      draft: (day) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/${day}`, { method: 'POST', token }),
                      finish: (day, body) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/${day}/finish`, { method: 'POST', token, body }),
                      redesign: (day) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/${day}/redesign`, { method: 'POST', token }),
                      choose: (day, opt) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/${day}/choose`, { method: 'POST', token, body: { opt } }),
                      // rt681: "Máy tự làm bài này" — any day from today on; new uploads are filed in the shop's library too
                      request: (day, body) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/${day}/request`, { method: 'POST', token, body }),
                      keep: async (media) => { await apiFetch('/autopilot/assets', { method: 'POST', token, quiet: true, body: { items: media.map((m) => ({ url: m.url, mediaType: m.kind === 'video' ? 'video' : 'photo', ...(m.poster ? { posterUrl: m.poster } : {}) })) } }); },
                      // rt542: the same uploads the post composer uses — the photo fitted for Instagram, the clip streamed.
                      upload: async (file) => {
                        if (file.type.startsWith('video/')) {
                          const { url } = await apiUpload('/uploads/post-video', file, token);
                          return { url, kind: 'video' as const };
                        }
                        if (!file.type.startsWith('image/')) throw new Error(T('không phải ảnh hay clip', 'not a photo or clip'));
                        const { dataUrl } = await fitForSocial(file, { maxChars: 1_600_000 });
                        const phash = await phashOfUrl(dataUrl);
                        const { url } = await apiFetch<{ url: string }>('/uploads/service-photo', { method: 'POST', token, body: { dataUrl, check: true, ...(phash ? { phash } : {}) } });
                        return { url, kind: 'image' as const };
                      },
                      onChanged: () => { void loadQueue(); void loadSheet(sheet?.month); },
      openMachine: (day) => setMachineDay(day),
      // rt698: correct one detail of a post's design (the design is kept), then draw the corrected design at once in this browser
      fix: async (postId, prompt) => {
        const r = await apiFetch<import('../../../lib/design-fix').FixResult>(`/content/plan-sheet/draft/post/${postId}/fix`, { method: 'POST', token, body: { prompt } });
        if (!r.ok) return r;
        const { drawPostNow } = await import('../../../lib/design-run');
        return { ...r, draw: await drawPostNow(token, postId) };
      },
      // rt688: a hint (words, sample pictures, a clip) learned into THIS shop's style memory before a design is done again
      learnHint: async (body) => { const r = await apiFetch<{ learned?: { recipe?: string } }>('/ai-video/brain/learn', { method: 'POST', token, body }); return { recipe: r.learned?.recipe ?? '' }; },
      // rt686: a draft with words only gets a design; and a queued design is drawn at once in this browser
      design: (postId) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/post/${postId}/design`, { method: 'POST', token }),
      // rt762: a video template chosen by name, then drawn at once in this browser
      videos: (postId) => apiFetch(`/content/plan-sheet/draft/post/${postId}/video-templates`, { token }),
      video: async (postId, key) => { try { await apiFetch(`/content/plan-sheet/draft/post/${postId}/redesign`, { method: 'POST', token, body: { tpl: key } }); } catch (e) { return e instanceof Error ? e.message : 'error'; } const { drawPostNow } = await import('../../../lib/design-run'); return drawPostNow(token, postId); },
      drawNow: async (postId) => { const { drawPostNow } = await import('../../../lib/design-run'); await drawPostNow(token, postId); },
      // rt685: "Viết lại content" — the words again, pictures and design kept
      rewrite: (postId, ask) => apiFetch<{ view: DayWorkView }>(`/content/plan-sheet/draft/post/${postId}/rewrite`, { method: 'POST', token, body: ask ? { ask } : {} }),
    };
  }

  async function sendIdeaToPlan(job: { kind: string; text: string; why?: string; brief?: { caption?: string; hashtags?: string[]; channel?: string } | null }, dayKey: string) {
    if (!token) return;
    try {
      let cur = sheet;
      if (!cur) { cur = await apiFetch('/content/plan-sheet', { token }); setSheet(cur); }
      const patch = mergeIdeaInto(cur?.entries[dayKey], entryFromIdea(job));
      if (Object.keys(patch).length) await savePlanEntry(dayKey, patch);
      setPlanFocusDay(dayKey);
      setTab('week');
      notify('success', vi ? 'Đã đưa vào Plan — sửa lại rồi bấm "Lên lịch đăng" khi xong.' : 'On the plan — edit it, then "Schedule" when ready.');
    } catch (e) { notify('error', e instanceof Error ? e.message : String(e)); }
  }
  /** A trend card goes onto the plan too — on the first empty day from today. */
  async function sendTrendToPlan(card: TrendCard) {
    if (!token) return;
    let cur = sheet;
    if (!cur) { try { cur = await apiFetch('/content/plan-sheet', { token }); setSheet(cur); } catch { return; } }
    if (!cur) return;
    let day = cur.today;
    for (let i = 0; i < 30; i++) {
      const k = addDays(cur.today, i);
      if (!entryHasContent(cur.entries[k])) { day = k; break; }
    }
    const tag = card.via && card.via.startsWith('#') ? card.via : '';
    await sendIdeaToPlan({ kind: 'film', text: card.title, brief: { caption: '', hashtags: tag ? [tag] : [] } }, day);
  }
  /**
   * Drag a slot to another day. The grid moves at once; the server's answer
   * (which also handles a swap with a planned day) then replaces both days.
   * On failure the two days go back to what they were, and the sheet says so.
   */
  async function movePlanEntry(from: string, to: string) {
    if (!token || !sheet) return;
    const before = { from: sheet.entries[from], to: sheet.entries[to] };
    const place = (a: PlanEntry | null | undefined, b: PlanEntry | null | undefined) => setSheet((cur) => {
      if (!cur) return cur;
      const entries = { ...cur.entries };
      if (a) entries[from] = a; else delete entries[from];
      if (b) entries[to] = b; else delete entries[to];
      return { ...cur, entries };
    });
    place(before.to ? { ...before.to, day: from } : null, before.from ? { ...before.from, day: to } : null);
    try {
      const r = await apiFetch<{ ok: boolean; from: PlanEntry | null; to: PlanEntry | null }>('/content/plan-sheet/move', { method: 'POST', token, body: { from, to } });
      place(r.from, r.to);
    } catch (e) {
      place(before.from, before.to);
      throw e;
    }
  }
  /** Empty one day of the sheet. */
  async function clearPlanEntry(day: string) {
    if (!token) return;
    await apiFetch('/content/plan-sheet', { method: 'POST', token, body: { day, clear: true } });
    setSheet((cur) => { if (!cur) return cur; const entries = { ...cur.entries }; delete entries[day]; return { ...cur, entries }; });
  }
  /**
   * A filled slot becomes a post on its day. The composer opens with the
   * caption, the networks and the date from the sheet; the person reads,
   * adds the picture, and schedules. Saving links the post back to the slot.
   */
  function scheduleFromEntry(e: PlanEntry) {
    const d = entryToDraft(e, {
      facebook: Boolean(queue?.connected),
      instagram: Boolean(queue?.connected?.hasInstagram),
      google: Boolean(queue?.google),
      tiktok: Boolean(queue?.tiktok && !queue.tiktok.needsReconnect),
    });
    setPostWhen('later');
    setComposerOpen(true);
    setPostDraft({
      channels: d.channels, message: d.message, media: [], at: d.at,
      stage: 'writing', writerName: '', designerName: '', teamNote: d.teamNote, planDay: e.day,
    });
    setTab('queue');
  }
  useEffect(() => { if (postDraft && composerOpen) setPlanView('list'); }, [postDraft, composerOpen]);
  useEffect(() => { if (!postTz) setPostTz(salonTz() || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '')); }, [postTz]);

  // Counted from the same payload the tab renders, so the badge and the list can
  // never disagree about how many things are wrong.
  useEffect(() => {
    if (!token) return;
    apiFetch<QueuePayload>('/content/posts', { token })
      .then((q) => setPostAlerts(q.posts.filter(
        // A client waiting on an answer counts the same as a failed post: both
        // are things somebody has to touch before the week moves on.
        (p) => p.status === 'failed' || p.status === 'expired' || p.blockers.length > 0 || Boolean(p.held),
      ).length))
      .catch(() => setPostAlerts(0));
  }, [token, queue]);

  /**
   * Save the open draft. `status` decides whether it joins the queue or waits.
   *
   * `now` saves and publishes in one press. If the publish call fails the row is
   * still saved and scheduled for this minute, so the sweeper picks it up within
   * sixty seconds — a half-finished press leaves work queued, never lost.
   */
  async function savePost(status: 'draft' | 'scheduled', now = false, stageOverride?: 'writing' | 'design' | 'ready') {
    if (!postDraft || queueBusy) return;
    // A slot in the past cannot be posted "on time" — the sweeper would send
    // it the next minute, which is never what a person choosing a date meant.
    // Said here, while they are looking at the picker, not by the server.
    if (status === 'scheduled' && !now) {
      const instant = postDraft.at && postDraft.at.length >= 16 ? wallToInstantISO(postDraft.at, postTz || undefined) : null;
      if (!instant || new Date(instant).getTime() < Date.now() - 60_000) {
        setPostErr(vi ? 'Giờ đăng đã qua — chọn một giờ trong tương lai, hoặc bấm "Đăng ngay".' : 'That time has passed — pick a future time, or press "Post now".');
        return;
      }
    }
    setQueueBusy(true); setPostErr(null);
    try {
      // The stage travels with every save. "Schedule it" locks the post
      // (ready); a draft keeps whichever step the team put it on, and a
      // brand-new draft starts at "writing" unless it already has a picture.
      const stage = stageOverride
        ?? (status === 'scheduled' ? 'ready' : (postDraft.stage ?? (postDraft.media.length ? 'design' : 'writing')));
      const r = await apiFetch<{ id: string }>('/content/posts', {
        method: 'POST', token,
        body: {
          id: postDraft.id,
          channels: postDraft.channels,
          message: postDraft.message,
          media: postDraft.media,
          stage,
          writerName: postDraft.writerName ?? '',
          designerName: postDraft.designerName ?? '',
          teamNote: postDraft.teamNote ?? '',
          ...(postDraft.channels.includes('tiktok') && postDraft.tiktok ? { tiktok: postDraft.tiktok } : {}),
          ...(postDraft.channels.includes('google') && postDraft.google ? { google: postDraft.google } : {}),
          // The first comments: null = the shop's templates (the server keeps
          // a row's value only when the key is absent, so it is always sent).
          comments: postDraft.comments ?? null,
          // The picker gives a wall-clock string that means SALON time; the
          // server stores an instant. The conversion has to say whose wall the
          // digits belong to — an owner reading from Vietnam still schedules
          // the Austin evening, not their own.
          scheduledAt: now ? new Date().toISOString() : wallToInstantISO(postDraft.at, postTz || undefined),
          // "Post now" saves a DRAFT and then publishes it. Saved as
          // 'scheduled' for this minute, the sweeper could take it in the gap
          // before the publish call — and the press would answer "already
          // being posted" for a post that was going out fine. publishNow
          // itself moves the row to scheduled and claims it.
          status: now ? 'draft' : status,
        },
      });
      if (now && r?.id) {
        await apiFetch(`/content/posts/${r.id}/publish`, { method: 'POST', token });
      }
      // A post born on the plan sheet is written back onto its day, so the
      // sheet shows "scheduled" where it showed a button. Best effort: the
      // post is saved either way, and the sheet's own refresh will catch up.
      if (postDraft.planDay && r?.id) {
        await apiFetch('/content/plan-sheet', { method: 'POST', token, body: { day: postDraft.planDay, patch: { postId: r.id } } }).catch(() => null);
        void loadSheet();
      }
      setPostDraft(null);
      await loadQueue();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'error';
      setPostErr(msg);
      // Refused by the AI screen at lock time: bring the objection into the
      // composer as a risk row, where "Tôi hiểu, vẫn đăng" lives, instead of
      // leaving a message that names a button the person cannot see.
      if (/AI kiểm duyệt/.test(msg) && gbpAi !== 'running') void runGbpAi();
    }
    finally { setQueueBusy(false); }
  }

  /** Add one pasted link to the draft, guessing photo vs video from the URL. */
  /**
   * Upload a picture and use the URL we get back.
   *
   * Videos are not offered here: the existing upload path takes a compressed
   * base64 image, and a phone video is tens of megabytes. Pretending otherwise
   * would fail at a size limit after the salon had waited for it.
   */
  async function uploadMedia(picked: File[]) {
    if (!postDraft || uploading) return;
    // A carousel holds ten. Picking fifteen in the dialog is not an error,
    // it is a person choosing a folder — take the first ten that fit and say so.
    const room = Math.max(0, POST_MEDIA_MAX - postDraft.media.length);
    const files = picked.filter((f) => f && f.type.startsWith('image/')).slice(0, room);
    if (!files.length) {
      if (picked.length) setPostErr(T(`Bài đã đủ ${POST_MEDIA_MAX} ảnh/video.`, `The post already holds ${POST_MEDIA_MAX} items.`));
      return;
    }
    setUploading(true); setPostErr(null); setUploadStep({ done: 0, total: files.length });
    photoStop.current = false; setPhotoStopping(false);
    const notes: string[] = [];
    const failed: string[] = [];
    let storageOff = false;
    try {
      // One after another, each landing on the draft the moment it is up, in
      // the order they were picked — the order IS the carousel. Firing all
      // ten at once would finish them in whatever order the network chose and
      // put picture seven on the cover.
      for (let i = 0; i < files.length; i += 1) {
        if (photoStop.current) break;
        const file = files[i];
        try {
          // ---- fit the SHAPE, not just the size ----
          //
          // Instagram takes 4:5 to 1.91:1. A photo taken holding a phone upright is
          // 3:4 — already outside — so this is not an edge case, it is most of what
          // a salon shoots. Left alone, the Graph API answers "Media ID is not
          // available", which names a container id and says nothing about the
          // picture.
          //
          // maxChars 1.6M ≈ 1.2MB decoded. The server refuses over 3MB, and a feed
          // picture needs nothing like that: past this the upload is slower and
          // nothing on screen looks better.
          const { dataUrl, note } = await fitForSocial(file, { maxChars: 1_600_000 });
          const phash = await phashOfUrl(dataUrl);
          const { url, guard } = await apiFetch<{ url: string; guard?: unknown }>('/uploads/service-photo', {
            method: 'POST', token, body: { dataUrl, check: true, ...(phash ? { phash } : {}) },
          });
          if (photoStop.current) break;
          noteGuard(url, guard);
          setPostDraft((d) => (d ? { ...d, media: [...d.media, { url, kind: 'image' }] } : d));
          if (note) notes.push(files.length > 1 ? `${file.name}: ${note}` : note);
        } catch (e) {
          const raw = e instanceof Error ? e.message : '';
          if (/STORAGE_NOT_CONFIGURED/i.test(raw)) { storageOff = true; break; }
          failed.push(`${file.name}${raw ? ` (${raw})` : ''}`);
        } finally {
          setUploadStep({ done: i + 1, total: files.length });
        }
      }
      // A tool that silently reshapes somebody's photograph and posts the result
      // is one they stop trusting the first time they notice. Say it, and let
      // the preview below show the picture that will actually go out.
      setFitNote(notes.length ? notes.join(' · ') : null);
      // The server answers with a code here, not a sentence. Passing that
      // through would tell a salon owner "STORAGE_NOT_CONFIGURED", which is a
      // message for whoever set up the platform, not for them.
      if (storageOff) {
        setPostErr(T('Chưa bật kho lưu ảnh trên hệ thống. Báo Lumio bật giúp, hoặc tạm thời dán link ảnh từ website của tiệm.',
                     'Image storage is not switched on yet. Ask Lumio to enable it, or paste a link from your own website for now.'));
      } else if (failed.length) {
        setPostErr(`${T('Tải ảnh lên không được', 'Upload failed')}: ${failed.join(', ')}`);
      } else if (picked.length > files.length) {
        setPostErr(T(`Chỉ thêm được ${files.length} ảnh — bài tối đa ${POST_MEDIA_MAX} ảnh/video.`, `Only ${files.length} added — a post holds at most ${POST_MEDIA_MAX} items.`));
      }
    } finally { setUploading(false); setUploadStep(null); setPhotoStopping(false); }
  }

  /**
   * One clip, straight to the public host, as the post's video.
   *
   * Not the photo path: photos are shrunk in the browser and sent as a data
   * URL, a video is tens of megabytes and goes up as multipart with a
   * progress bar. Facebook posts it as a video, Instagram as a Reel, TikTok
   * as the post itself — one MP4 serves all three.
   */
  async function uploadVideo(file: File, direct = false) {
    if (!postDraft || videoPct !== null) return;
    if (postDraft.media.length >= POST_MEDIA_MAX) { setPostErr(T(`Bài đã đủ ${POST_MEDIA_MAX} ảnh/video.`, `The post already holds ${POST_MEDIA_MAX} items.`)); return; }
    // rt751: 100 MB goes straight to the media store in about ten seconds; Drive is offered only while that way is shut
    if (!direct && file.size > DRIVE_FIRST_BYTES && directPaused()) {
      setBigVideo({ file, mb: Math.round(file.size / 1048576) });
      setPostErr(null);
      setTimeout(() => mediaInputRef.current?.focus(), 0);
      return;
    }
    setBigVideo(null);
    const MAX = 120 * 1024 * 1024;
    if (file.size > MAX) {
      setPostErr(T(`Video nặng ${(file.size / 1048576).toFixed(0)} MB — tối đa 120 MB. Xuất lại 1080p (H.264) hoặc cắt ngắn.`, `Video is ${(file.size / 1048576).toFixed(0)} MB — 120 MB max. Export at 1080p (H.264) or trim it.`));
      return;
    }
    setVideoPct(0); setPostErr(null); setFailedVideo(null);
    const ctl = new AbortController();
    videoAbort.current = ctl;
    try {
      // The still frame first: its picture hash goes with the clip, so the
      // same video uploaded to another salon is recognised even re-exported.
      const frame = await videoPosterDataUrl(file).catch(() => null);
      const phash = frame ? await phashOfUrl(frame) : null;
      if (ctl.signal.aborted) return;
      const { url, guard } = await apiUpload('/uploads/post-video', file, token, setVideoPct, { phash }, ctl.signal);
      if (ctl.signal.aborted) return;
      noteGuard(url, guard);
      // A still frame for Google: its post API takes no video, and without a
      // picture the Google post goes up as bare text. Best effort — a video
      // whose frame cannot be read still uploads and posts everywhere else.
      // Checked too: what the frame SHOWS (a sign, a phone) is read by the AI.
      let poster: string | undefined;
      try {
        if (frame) {
          const up = await apiFetch<{ url: string; guard?: unknown }>('/uploads/service-photo', { method: 'POST', token, body: { dataUrl: frame, check: true, ...(phash ? { phash } : {}) } });
          if (up?.url) poster = up.url;
          noteGuard(url, up?.guard);
        }
      } catch { /* no poster — the video itself is fine */ }
      if (ctl.signal.aborted) return;
      setPostDraft((d) => (d ? { ...d, media: [...d.media, { url, kind: 'video', ...(poster ? { poster } : {}) }] } : d));
      setFitNote(null);
    } catch (e) {
      const raw = e instanceof Error ? e.message : '';
      if (ctl.signal.aborted || raw === UPLOAD_CANCELLED) return;
      setPostErr(/STORAGE_NOT_CONFIGURED/i.test(raw)
        ? T('Chưa bật kho lưu file trên hệ thống. Báo Lumio bật giúp.', 'File storage is not switched on yet. Ask Lumio to enable it.')
        : `${T('Tải video lên không được', 'Video upload failed')}${raw ? `: ${raw}` : ''}`);
      setFailedVideo({ file, of: draftKey(user?.tenantId, postDraft.id) });
    } finally { if (videoAbort.current === ctl) { videoAbort.current = null; setVideoPct(null); } }
  }

  /**
   * A Google Drive link, made into a file the platforms can fetch.
   *
   * The server pulls it — the agency's Drive first, then "anyone with the
   * link" — and streams it to the public host, so a clip too big for the
   * browser upload still gets in. The screen polls until the job is done
   * and then adds the hosted address, never the Drive page.
   */
  async function importDrive(url: string) {
    if (!postDraft || !token || driveJob) return;
    setDriveJob({ pct: null, loadedMb: 0, sizeMb: null }); setPostErr(null); setBigVideo(null);
    try {
      const { jobId } = await apiFetch<{ jobId: string }>('/uploads/import-drive', { method: 'POST', token, body: { url } });
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000));
        const j = await apiFetch<{ state: 'running' | 'done' | 'error'; pct: number | null; loadedMb: number; sizeMb: number | null; url: string | null; kind: 'image' | 'video' | null; error: string | null; guard?: unknown }>(`/uploads/import-drive/${jobId}`, { token });
        setDriveJob({ pct: j.pct, loadedMb: j.loadedMb, sizeMb: j.sizeMb });
        if (j.state === 'error') throw new Error(j.error || 'error');
        if (j.state === 'done' && j.url) {
          const kind = j.kind ?? 'video';
          noteGuard(j.url, j.guard);
          setPostDraft((d) => (d ? { ...d, media: [...d.media, { url: j.url as string, kind }] } : d));
          setMediaInput('');
          notify('success', T(`Đã lấy ${kind === 'video' ? 'video' : 'ảnh'} từ Google Drive (${j.sizeMb ?? j.loadedMb} MB).`, `Fetched the ${kind} from Google Drive (${j.sizeMb ?? j.loadedMb} MB).`));
          return;
        }
      }
    } catch (e) {
      const raw = e instanceof Error ? e.message : '';
      setPostErr(/STORAGE_NOT_CONFIGURED/i.test(raw)
        ? T('Chưa bật kho lưu file trên hệ thống. Báo Lumio bật giúp.', 'File storage is not switched on yet. Ask Lumio to enable it.')
        : `${T('Không lấy được file từ Google Drive', 'Could not fetch the file from Google Drive')}${raw ? `: ${raw}` : ''}`);
    } finally { setDriveJob(null); }
  }

  function addMedia() {
    const url = mediaInput.trim();
    if (!postDraft || !url || postDraft.media.length >= POST_MEDIA_MAX) return;
    // A Drive share link is a web page to Facebook and TikTok — but it is a
    // file to our server. Import it instead of refusing it.
    if (/drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com/i.test(url)) { void importDrive(url); return; }
    // A guess from the extension, not a decision: a signed CDN path has no
    // extension, so the row carries a picker the salon can correct.
    const kind: MediaItem['kind'] = /\.(mp4|mov|m4v|avi|webm|mkv)(\?|#|$)/i.test(url) ? 'video' : 'image';
    setComposerOpen(true);
    setPostDraft({ ...postDraft, media: [...postDraft.media, { url, kind }] });
    setMediaInput('');
  }

  /** Drop a post on another day. Keeps the hour it already had. */
  async function movePost(id: string, day: Date) {
    const p = queue?.posts.find((x) => x.id === id);
    if (!p) return;
    // Keep the SALON hour when the post hops days. Reading getHours() here
    // would take the viewer's hour instead — dragging from another timezone
    // used to walk the post's time with every drop.
    const hm = instantToWall(p.scheduledAt).slice(11, 16) || '10:00';
    const pad = (n: number) => String(n).padStart(2, '0');
    const dayStr = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    setQueueBusy(true); setPostErr(null);
    try {
      await apiFetch(`/content/posts/${id}/when`, { method: 'PATCH', token, body: { scheduledAt: wallToInstantISO(`${dayStr}T${hm}`) } });
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /**
   * Mark a client's request handled, which is what takes the post out of the red.
   *
   * Deliberately its own button rather than a side effect of replying: the
   * team writing "vâng em sửa ngay" is an answer, not the fix, and a queue
   * that went green on it would hand the post back to the clock with the
   * client's correction still unmade. Pressing this says the work is done.
   */
  /**
   * "Đã sửa xong" is not a private tick — it hands the post BACK to the shop:
   * the hold comes off, the earlier approval is cleared, the shop gets a push
   * plus a bell entry and the post shows "updated, please review again" on
   * their approve screen. The fallback (just resolving the thread) is for a
   * post that is not scheduled, where there is nothing for the shop to re-approve.
   */
  async function clearHold(id: string) {
    setQueueBusy(true); setPostErr(null);
    try {
      try {
        const r = await apiFetch<{ ok: true; notified: boolean }>(`/content/posts/${id}/request-review`, { method: 'POST', token, body: {} });
        notify('success', r.notified
          ? T('Đã gửi tiệm duyệt lại — tiệm nhận thông báo đẩy và chuông.', 'Sent back to the shop — they got a push and a bell entry.')
          : T('Đã gửi tiệm duyệt lại (tiệm chưa bật thông báo đẩy — họ sẽ thấy ở chuông).', 'Sent back to the shop (no push enabled — they will see it in the bell).'));
      } catch {
        await apiFetch('/content/chat/state', {
          method: 'PATCH', token, body: { subject: `post:${id}`, resolved: true },
        });
      }
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /**
   * Move a post along the team's path from the board, without opening it.
   * The server keeps the one rule (not ready → not scheduled) and answers
   * with what still blocks a lock, which is shown instead of swallowed.
   */
  async function changeStage(id: string, stage: 'writing' | 'design' | 'ready') {
    if (queueBusy) return;
    setQueueBusy(true); setPostErr(null);
    try {
      const r = await apiFetch<{ ok: boolean; stage: string; status: string; blockers: string[] }>(`/content/posts/${id}/stage`, {
        method: 'PATCH', token, body: { stage },
      });
      if (r.blockers?.length) setPostErr(`${T('Chưa chốt lịch được', 'Could not lock it yet')}: ${r.blockers.join(' ')}`);
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /** The posts a view shows once the work filter is applied. */
  function workPosts(): QueuedPost[] {
    const all = queue?.posts ?? [];
    const open = (p: QueuedPost) => p.status !== 'posted' && p.status !== 'cancelled';
    const todayKey = instantToWall(new Date().toISOString()).slice(0, 10);
    switch (workFilter) {
      case 'held': return all.filter((p) => p.held);
      case 'problem': return all.filter((p) => open(p) && !p.held && (p.status === 'failed' || p.status === 'expired' || p.blockers.length > 0));
      case 'writing': return all.filter((p) => open(p) && p.stage === 'writing' && !needsApproval(p));
      case 'design': return all.filter((p) => open(p) && p.stage === 'design');
      case 'ready': return all.filter((p) => p.status === 'scheduled' && !p.held && !p.approvedAt);
      case 'approved': return all.filter((p) => p.status === 'scheduled' && !p.held && Boolean(p.approvedAt));
      case 'today': return all.filter((p) => instantToWall(p.scheduledAt).slice(0, 10) === todayKey);
      default: return all;
    }
  }

  function editPost(id: string) {
    // Opening a row that already has a slot is a scheduling act, whatever the
    // toggle was left on last time. Inheriting 'now' from a previous composer
    // would publish a queued post the moment somebody pressed save.
    setPostWhen('later');
    // The note describes ONE upload. Carried into the next post it would claim
    // a crop that never happened.
    setFitNote(null);
    const p = queue?.posts.find((x) => x.id === id);
    // A published post opens too. The fields cannot be saved — the server
    // refuses that — but the person clicking it wants to see where it went,
    // and a click that does nothing at all reads as a broken calendar.
    if (!p) return;
    setComposerOpen(true);
    setPostDraft({
      id: p.id, channels: p.channels, message: p.message, media: p.media,
      at: instantToWall(p.scheduledAt, postTz || undefined),
      stage: p.stage ?? 'ready', writerName: p.writerName ?? '', designerName: p.designerName ?? '', teamNote: p.teamNote ?? '',
      tiktok: p.tiktok ?? undefined,
      google: p.google ?? undefined,
      comments: p.comments ?? null,
    });
  }

  /** Re-queue a posted row's failed comments (after reconnecting the Page). */
  async function retryComments(postId: string) {
    if (!token) return;
    setCommentRetryBusy(postId);
    try {
      await apiFetch(`/content/posts/${postId}/comments/retry`, { method: 'POST', token });
      notify('success', vi ? 'Đã xếp lại — bình luận sẽ gửi trong vòng một phút.' : 'Re-queued — the comments go out within a minute.');
      await loadQueue();
    } catch (e) { notify('error', e instanceof Error ? e.message : 'error'); }
    finally { setCommentRetryBusy(null); }
  }

  /** Start or end the TikTok connection. Connecting leaves for TikTok's consent screen. */
  async function tiktokConnect(disconnect = false) {
    if (ttBusy) return;
    setTtBusy(true); setPostErr(null);
    try {
      if (disconnect) {
        if (!window.confirm(T('Ngắt kết nối TikTok? Bài đã chốt lịch lên TikTok sẽ không đăng được nữa.', 'Disconnect TikTok? Posts locked for TikTok will no longer go out.'))) return;
        await apiFetch('/tiktok/disconnect', { method: 'POST', token });
        await loadQueue();
      } else {
        const r = await apiFetch<{ url: string }>('/tiktok/connect', { token });
        window.location.href = r.url;
      }
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setTtBusy(false); }
  }

  /**
   * Ask TikTok again what this account may post. TikTok requires the app to
   * honour the account's own settings rather than cache them forever, and a
   * person who has just changed a setting in the TikTok app needs a way to
   * pull it through without disconnecting.
   */
  async function refreshTikTokCreator() {
    if (ttCreatorBusy) return;
    setTtCreatorBusy(true); setPostErr(null);
    try {
      await apiFetch('/tiktok/creator', { method: 'POST', token });
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setTtCreatorBusy(false); }
  }

  async function postAction(id: string, action: 'publish' | 'cancel', without?: string[]) {
    if (queueBusy) return;
    setQueueBusy(true); setPostErr(null);
    try {
      if (action === 'publish') await apiFetch(`/content/posts/${id}/publish`, { method: 'POST', token, body: without?.length ? { without } : undefined });
      else await apiFetch(`/content/posts/${id}`, { method: 'DELETE', token });
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /**
   * Take a post off the calendar for good.
   *
   * rt247: for an ALREADY PUBLISHED post, Xoá takes it down from the networks
   * first and erases the row only once nothing is left up — the calendar and
   * the Page never disagree. A network that refuses keeps the row, with why.
   */
  async function removePost(id: string) {
    if (queueBusy) return;
    const p = queue?.posts.find((x) => x.id === id);
    // The server refuses this for a salon too. Stopping here keeps them from
    // meeting an error message for something the screen should never offer.
    if (p?.status === 'posted' && !queue?.canDeletePosted) return;
    // rt247: Xoá a post that went up takes it DOWN from the networks first, then erases it.
    const up = p?.status === 'posted' ? p.results.filter((r) => r.id && !r.error && !r.removedAt) : [];
    const names = up.map((r) => CHANNEL_NAME[r.channel as Channel] ?? r.channel).join(', ');
    const msg = p?.status === 'posted'
      ? (up.length
        ? T(`Xoá bài này?\n\nLumio sẽ GỠ bài khỏi ${names} trước, rồi xoá khỏi lịch. Khách hàng sẽ không còn thấy bài. KHÔNG hoàn tác được.${up.some((r) => r.channel === 'tiktok') ? '\n\nTikTok không cho phần mềm khác gỡ — Lumio sẽ đưa link để xoá trong TikTok, và giữ bài trên lịch tới khi xoá xong.' : ''}`,
            `Delete this post?\n\nLumio will TAKE IT DOWN from ${names} first, then remove it from the calendar. Customers will no longer see it. This cannot be undone.`)
        : T('Bài này không còn trên kênh nào. Xoá khỏi lịch Lumio?', 'This post is no longer up anywhere. Remove it from the calendar?'))
      : T('Xoá hẳn bài này khỏi lịch? Không khôi phục lại được.',
          'Delete this post from the calendar? This cannot be undone.');
    if (!window.confirm(msg)) return;
    setQueueBusy(true); setPostErr(null); setPostNote(null);
    try {
      const r = await apiFetch<{ ok: boolean; removed?: string[]; failed?: { channel: string; error: string; url: string | null }[] }>(`/content/posts/${id}/remove`, { method: 'DELETE', token });
      const ok = (r.removed ?? []).map((c) => CHANNEL_NAME[c as Channel] ?? c).join(', ');
      if (r.ok) {
        setPostDraft((d) => (d?.id === id ? null : d));
        setPostNote(ok ? T(`Đã gỡ khỏi ${ok} và xoá khỏi lịch.`, `Taken down from ${ok} and removed from the calendar.`) : T('Đã xoá khỏi lịch.', 'Removed from the calendar.'));
      } else {
        if (ok) setPostNote(T(`Đã gỡ khỏi ${ok}.`, `Taken down from ${ok}.`));
        setPostErr(T('Chưa xoá hẳn — bài vẫn còn trên: ', 'Not fully deleted — still up on: ') + (r.failed ?? []).map((f) => `${CHANNEL_NAME[f.channel as Channel] ?? f.channel}: ${f.error}${f.url ? ` — ${f.url}` : ''}`).join('\n'));
      }
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /**
   * GỠ KHỎI TRANG: take a published post down from the networks it is still
   * up on (or only the ones named) — from Lumio, without logging in to the
   * client's Facebook / Instagram / Google. TikTok cannot be deleted through
   * its API; the answer says so with the link. The record stays, marked.
   */
  async function takeDownPost(id: string, channels?: string[]) {
    if (queueBusy) return;
    const p = queue?.posts.find((x) => x.id === id);
    if (!p || !queue?.canTakeDown) return;
    const up = p.results.filter((r) => r.id && !r.error && !r.removedAt && (!channels || channels.includes(r.channel)));
    if (!up.length) return;
    const names = up.map((r) => CHANNEL_NAME[r.channel as Channel] ?? r.channel).join(', ');
    const hasTikTok = up.some((r) => r.channel === 'tiktok');
    const msg = T(`Gỡ bài này khỏi ${names}?\n\nKhách hàng sẽ không còn thấy bài trên trang. KHÔNG hoàn tác được — muốn có lại phải đăng lại.${hasTikTok ? '\n\nTikTok không cho gỡ từ phần mềm khác — Lumio sẽ đưa link để xoá trong TikTok.' : ''}\nBài vẫn còn trên lịch Lumio, ghi “Đã gỡ”.`,
      `Take this post down from ${names}?\n\nCustomers will no longer see it. This CANNOT be undone — to have it back, post it again.${hasTikTok ? '\n\nTikTok does not allow other apps to delete — Lumio will give you the link to delete it in TikTok.' : ''}\nThe post stays on Lumio's calendar, marked “Taken down”.`);
    if (!window.confirm(msg)) return;
    setQueueBusy(true); setPostErr(null); setPostNote(null);
    try {
      const r = await apiFetch<{ removed: string[]; failed: { channel: string; error: string; url: string | null }[] }>(`/content/posts/${id}/take-down`, { method: 'POST', token, body: channels ? { channels } : {} });
      const ok = r.removed.map((c) => CHANNEL_NAME[c as Channel] ?? c).join(', ');
      if (ok) setPostNote(T(`Đã gỡ bài khỏi ${ok}.`, `Taken down from ${ok}.`));
      if (r.failed.length) setPostErr(r.failed.map((f) => `${CHANNEL_NAME[f.channel as Channel] ?? f.channel}: ${f.error}${f.url ? ` — ${f.url}` : ''}`).join('\n'));
      await loadQueue();
    } catch (e) { setPostErr(e instanceof Error ? e.message : 'error'); }
    finally { setQueueBusy(false); }
  }

  /** Open the composer prefilled from a drafted idea — the whole point of the plan. */
  function scheduleFromIdea(idea: Idea) {
    const local = wallTomorrowAt('10:00'); // tomorrow morning AT THE SALON
    setPostWhen('later');
    setComposerOpen(true);
    setPostDraft({
      channels: ['facebook'],
      message: [idea.caption, idea.hashtags].filter(Boolean).join('\n\n'),
      media: [],
      at: local,
    });
    setTab('queue');
  }

  /**
   * Open the composer from a trend card.
   *
   * The caption STARTS from the trend, it is not the trend: the title becomes
   * the first line to rewrite in the salon's own words, and a hashtag that
   * surfaced the item comes along because it is what made it findable. The
   * source link is deliberately not put in the message — a salon's post that
   * links to someone else's video is a post for someone else.
   */
  /**
   * The shop sent footage; build the post from it.
   *
   * The files go straight into the composer's media list — the point of the
   * whole loop is that nobody has to go and find them. The card is marked used
   * on the way, so the inbox above drains as the work is done rather than
   * waiting for somebody to tidy it.
   */
  function postFromSuggestion(s: TeamSuggestion) {
    setPostWhen('later');
    setFitNote(null);
    setContactOverride(false);
    setComposerOpen(true);
    setPostDraft({
      channels: ['facebook'],
      message: [queue?.postKit?.starter ?? ''].filter(Boolean).join(''),
      media: s.media.map((m) => ({ url: m.url, kind: m.kind })),
      at: wallTomorrowAt('10:00'),
    });
    setTab('queue');
    // The card stays IN PROGRESS (the inbox claimed it). It is put away when
    // the person says the post exists — raw footage and the post made from it
    // are two different things, and only they know when the second is real.
  }

  /**
   * Hand one trend to the salon as something to film.
   *
   * The card the staff member is looking at carries where it came from — which
   * feed, which hashtag. That travels to the server so the team's own list can
   * say where a suggestion came from, and stops there: the salon's payload is
   * rebuilt without it (see the API's client-view). The shop gets an
   * instruction; nobody gets the method.
   */
  async function sendSuggestion(d: SuggestionDraft) {
    if (!token) return;
    setSendBusy(true);
    try {
      await apiFetch('/content/suggestions', { method: 'POST', token, body: d });
      setError(null);
      setSending(null);
      notify('success', T('Đã gửi cho tiệm. Tiệm thấy ngay ở tab "Việc của tiệm".',
                          'Sent. The shop sees it on its own screen.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'error');
    } finally { setSendBusy(false); }
  }

  async function mark(id: string, status: string, postedUrl?: string) {
    setBusy(id);
    try {
      await apiFetch(`/content/ideas/${id}/status`, {
        method: 'POST', token, body: postedUrl === undefined ? { status } : { status, postedUrl },
      });
      // Update in place: a full reload would scroll a phone back to the top,
      // losing the card the person was standing in front of.
      setData((d) => (d ? {
        ...d,
        ideas: d.ideas.map((i) => (i.id === id
          ? { ...i, status, ...(postedUrl === undefined ? {} : { postedUrl }) }
          : i)),
      } : d));
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setBusy(null); }
  }

  /**
   * The salon says "yes, run this week".
   *
   * Written on the week row, not sent as a chat message: an approval that lives
   * in a thread is an approval nobody can find on the Friday somebody asks
   * whether the budget was agreed.
   */
  async function approveWeek() {
    const key = plan?.weekMeta?.weekKey;
    if (!key || approving) return;
    setApproving(true);
    try {
      const r = await apiFetch<{ approvedAt: string }>(
        `/content/weeks/${encodeURIComponent(key)}/approve`, { method: 'POST', token },
      );
      // Both renderings carry the same weekMeta, so the approval is written to
      // each — otherwise switching language would un-approve the week on screen.
      setPlanRaw((p) => (p && p.weekMeta
        ? {
          ...p,
          weekMeta: { ...p.weekMeta, approvedAt: r.approvedAt, approvedByName: T('Tiệm', 'Salon') },
          ...(p.en?.weekMeta
            ? { en: { ...p.en, weekMeta: { ...p.en.weekMeta, approvedAt: r.approvedAt, approvedByName: T('Tiệm', 'Salon') } } }
            : {}),
        }
        : p));
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setApproving(false); }
  }

  /**
   * Redraft on demand instead of waiting for the 6am run.
   *
   * Capped server-side at five a day per salon — every press is a real API call
   * — and the remaining count comes back with the response so the button can
   * say how many are left rather than failing silently on the sixth press.
   */
  async function refreshIdeas() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const r = await apiFetch<{ created: number; left: number; skipped?: string }>(
        '/content/refresh', { method: 'POST', token },
      );
      await load();
      setTab('today');
      setRefreshMsg(r.created
        ? T(`Đã tạo ${r.created} ý tưởng mới · còn ${r.left} lượt hôm nay`, `${r.created} new ideas · ${r.left} refreshes left today`)
        : T('Chưa tạo được ý tưởng mới — thử lại sau ít phút', 'Could not draft new ideas — try again shortly'));
      setTimeout(() => setRefreshMsg(null), 6000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'error');
    } finally { setRefreshing(false); }
  }

  /**
   * Save what the business says it is.
   *
   * This is the field that decides everything else on the page. A four-value
   * industry code cannot describe a marketing agency serving Vietnamese
   * families, and while that code was the only input the advice came out
   * fluent and wrong.
   */
  async function saveProfile() {
    if (savingPf) return;
    setSavingPf(true);
    try {
      await apiFetch('/settings/business-profile', { method: 'PATCH', token, body: pf });
      setEditProfile(false);
      await load();
      setRefreshMsg(T('Đã lưu mô tả doanh nghiệp. Bấm "Cập nhật ngay" để gợi ý viết lại theo mô tả mới.',
                      'Saved. Press "Refresh now" to redraft against it.'));
      setTimeout(() => setRefreshMsg(null), 8000);
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setSavingPf(false); }
  }

  /**
   * Read the business's own website and Facebook Page instead of asking.
   *
   * The six-field form was the wrong answer to a real problem: the business had
   * already published all of this, and both sources were already connected to
   * this platform. The result lands in the form as a DRAFT — a model's reading
   * of a marketing page is a proposal to correct, not a fact to save silently,
   * because everything downstream is derived from these sentences.
   */
  async function scanProfile() {
    if (scanningPf) return;
    setScanningPf(true); setPfScan(null); setError(null);
    try {
      type Scan = {
        draft: Record<string, string>; sources: string[]; warnings: string[];
        saved: boolean; locationSaved: string | null;
      };
      // Same envelope as the plan: Vietnamese in place, English under `en`.
      // Note that `draft` is NOT part of that — it is the AI's description of
      // the business, and which language the AI writes in is its own setting.
      const raw = await apiFetch<Scan & { en?: Scan }>(
        '/content/profile/scan', { method: 'POST', token, body: { note: pfNote } },
      );
      const r = vi ? raw : (raw.en ?? raw);
      setPfScan({ sources: r.sources ?? [], warnings: r.warnings ?? [], saved: r.saved, locationSaved: r.locationSaved });
      if (r.saved) {
        setPfNote('');
        setEditProfile(false);
      } else {
        // Nothing was saved, so the fields are the only way forward — open them
        // with whatever was read, rather than leaving a dead end.
        setPf((cur) => {
          const next = { ...cur };
          for (const k of Object.keys(next) as (keyof typeof next)[]) {
            if (!next[k] && r.draft?.[k]) next[k] = r.draft[k];
          }
          return next;
        });
        setEditProfile(true);
      }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
    finally { setScanningPf(false); }
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1800);
    } catch { /* clipboard blocked — the text is on screen to select by hand */ }
  }

  const rankLabel = (r: number) => (r === 1 ? T('Bài chính hôm nay', "Today's main post")
    : r === 2 ? T('Quay nhanh 2 phút', 'Quick 2-minute clip')
    : T('Đăng bù khi bận', 'Fallback if busy'));
  const rankColor = (r: number) => (r === 1 ? '#6366f1' : r === 2 ? '#8b5cf6' : '#22c55e');

  /**
   * Where we think the salon is.
   *
   * A wrong guess about the neighbourhood quietly skews every suggestion on
   * this page, and the person reading it is the one who can correct it in a
   * sentence. Defined once and placed twice: in the sidebar on a desktop,
   * above the tabs on a phone. An earlier draft of this layout put it in the
   * sidebar only, which dropped the "we do not know your city" warning on
   * exactly the device most people read this on.
   */
  const regionCard = plan?.region ? (
    <div style={{
      display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap',
      fontSize: 12, marginBottom: 14, padding: '10px 12px', borderRadius: 9,
      background: plan.region.known ? 'var(--c1e293b)' : 'var(--c451a03)',
      border: `1px solid ${plan.region.known ? 'var(--c334155)' : 'var(--c92400e)'}`,
      color: plan.region.known ? 'var(--c94a3b8)' : 'var(--cfde68a)',
      lineHeight: 1.5,
    }}>
      <span>📍</span>
      {/* The trade is shown even when the region is not, because a business set
          to the wrong industry gets nail advice forever and nothing on screen
          would have said so. */}
      {/* The business's OWN sentence, not the four-value enum.
          An enum printed as a heading is what let "ngành nail" sit on top of a
          marketing agency's screen while every suggestion below it came out
          wrong and nothing on the page showed why. */}
      {plan.identity?.declared ? (
        <span style={{
          fontSize: 12, padding: '2px 8px', borderRadius: 20,
          background: 'var(--c1e293b)', color: 'var(--ca5b4fc)', border: '1px solid var(--c334155)',
        }}>
          {plan.identity.label}
        </span>
      ) : (
        <span style={{
          fontSize: 12, padding: '2px 8px', borderRadius: 20,
          background: 'var(--c451a03)', color: 'var(--cfde68a)', border: '1px solid var(--c92400e)',
        }}>
          {T('Chưa khai báo ngành nghề', 'Business not described yet')}
        </span>
      )}
      {plan.region.known ? (
        <span>
          {T('Gợi ý theo khu vực', 'Tailored for')} <strong style={{ color: 'var(--ce2e8f0)' }}>{plan.region.label}</strong>
          {/* Where it came from. A location the shop can see the source of is
              one the shop can correct; an unattributed one is one nobody can
              argue with. */}
          {plan.region.source ? (
            <span style={{ color: 'var(--c64748b)' }}> · {T('lấy từ', 'from')} {plan.region.source}</span>
          ) : null}
        </span>
      ) : (
        <span style={{ flex: 1, minWidth: 0 }}>
          {T('Chưa xác định được tiệm ở đâu nên lịch sự kiện chỉ có các dịp chung. ',
             'We cannot place this business yet, so only nationwide dates are shown. ')}
          {plan.region.fix ?? T('Thêm địa chỉ ở Cài đặt tiệm → Thông tin công ty.',
                                'Add the address in Salon settings → Company info.')}
        </span>
      )}
    </div>
  ) : null;

  /**
   * Nine tabs in one scrolling row asked the person to remember an order they
   * were never told. Two named groups answer the question the row could not:
   * the left half is the work that goes out this week, the right half is the
   * work that decides where the shop stands in six months. Nothing here changes
   * what any tab contains — it changes whether someone can find it.
   *
   * `map` and `queue` both carried 🚀, which is how two unrelated tabs came to
   * look like the same tab twice.
   */
  /**
   * The one door to the composer, from the header and from an empty day on
   * the calendar. The post opens already carrying this salon's contact block
   * and hashtags — nobody types an address, so nobody types the wrong
   * salon's address.
   */
  function newPost(at?: string) {
    setContactOverride(false);
    setAdvOpen(false);
    setComposerOpen(true);
    if (tab !== 'queue') setTab('queue');
    setPostDraft({ channels: ['facebook'], message: queue?.postKit?.starter ?? '', media: [], at: at ?? wallTomorrowAt('10:00') });
  }

  /** One line under the title: how the month stands. */
  const queueSummary = queue ? (() => {
    const n = (f: (p: QueuedPost) => boolean) => queue.posts.filter(f).length;
    const posted = n((p) => p.status === 'posted');
    const waiting = n((p) => p.status === 'scheduled' || p.status === 'publishing');
    const drafts = n((p) => p.status === 'draft');
    const broken = n((p) => p.status === 'failed' || p.status === 'expired');
    return [
      `${posted} ${T('đã đăng', 'posted')}`,
      `${waiting} ${T('đang chờ', 'waiting')}`,
      drafts ? `${drafts} ${T('nháp', drafts === 1 ? 'draft' : 'drafts')}` : null,
      broken ? `${broken} ${T('lỗi', 'failed')}` : null,
    ].filter(Boolean).join(' · ');
  })() : null;

  /**
   * Healthy connections fold to one line; anything that needs a hand (missing
   * publish permission, no Page, TikTok expired) keeps the full card open.
   */
  const connScopes = queue?.connected?.missingScopes;
  const connHealthy = Boolean(queue?.connected) && (connScopes == null || connScopes.length === 0) && !queue?.tiktok?.needsReconnect;

  // rt710: finished drafts waiting for a yes — one line, one button, soonest first
  const approvals = approvalQueue(queue?.posts ?? []);
  const approvalStrip = canEditPlan && (approvals.ahead.length > 0 || approvals.missed.length > 0) ? (() => {
    const first = approvals.ahead[0]; const soon = approvals.missed.length > 0 || (first ? hoursLeft(first.scheduledAt) < 24 : false); const ink = soon ? 'var(--ink-bad)' : 'var(--ink-warn)';
    return (
      <div style={{ ...ui.card, marginBottom: 12, padding: '12px 14px', border: `1.5px solid ${ink}`, display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: ink }}>
            {[approvals.ahead.length ? T(`${approvals.ahead.length} bài chờ duyệt`, `${approvals.ahead.length} to approve`) : '', approvals.missed.length ? T(`${approvals.missed.length} bài lỡ giờ vì chưa duyệt`, `${approvals.missed.length} missed`) : ''].filter(Boolean).join(' · ')}
          </div>
          <div style={{ fontSize: 13, color: 'var(--c94a3b8)', marginTop: 2 }}>
            {first ? T(`Bài gần nhất ${leftText(first.scheduledAt)}. Không duyệt thì bài không đăng.`, `The next is due with ${leftText(first.scheduledAt, false)}. Unapproved posts do not go out.`) : T('Bài chưa đăng. Mở bài, chọn giờ mới rồi duyệt.', 'They did not go out. Open one, choose a new time, then approve.')}
          </div>
        </div>
        {approvals.missed.length > 0 && <button type="button" onClick={() => { setRound(null); setDetailId(approvals.missed[0].id); }} style={{ minHeight: 44, padding: '0 14px', borderRadius: 9, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Xem bài lỡ giờ', 'See missed')}</button>}
        {first && <button type="button" onClick={() => { setRound({ later: [], done: 0 }); setDetailId(first.id); }} style={{ minHeight: 44, padding: '0 18px', borderRadius: 9, border: '1px solid transparent', background: '#15803d', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Duyệt lần lượt', 'Approve one by one')}</button>}
      </div>
    );
  })() : null;

  // rt529: the work board sits on top of Lịch content, in both views; a tile filters the list.
  const workStrip = queue && (() => {
                const all = queue.posts;
                const open = (p: QueuedPost) => p.status !== 'posted' && p.status !== 'cancelled';
                const todayKey = instantToWall(new Date().toISOString()).slice(0, 10);
                const counts = {
                  held: all.filter((p) => p.held).length,
                  problem: all.filter((p) => open(p) && !p.held && (p.status === 'failed' || p.status === 'expired' || p.blockers.length > 0)).length,
                  writing: all.filter((p) => open(p) && p.stage === 'writing' && !needsApproval(p)).length,
                  design: all.filter((p) => open(p) && p.stage === 'design').length,
                  ready: all.filter((p) => p.status === 'scheduled' && !p.held && !p.approvedAt).length,
                  approved: all.filter((p) => p.status === 'scheduled' && !p.held && Boolean(p.approvedAt)).length,
                  today: all.filter((p) => instantToWall(p.scheduledAt).slice(0, 10) === todayKey).length,
                };
                const chips: { k: typeof workFilter; icon: string; label: string; n: number; color: string }[] = [
                  { k: 'held', icon: '🔴', label: T('Khách yêu cầu sửa', 'Client changes'), n: counts.held, color: 'var(--ink-bad)' },
                  { k: 'problem', icon: '⚠', label: T('Lỗi / thiếu điều kiện', 'Failed / blocked'), n: counts.problem, color: 'var(--ink-warn)' },
                  { k: 'writing', icon: '✍', label: T('Đang viết', 'Writing'), n: counts.writing, color: 'var(--c60a5fa)' },
                  { k: 'design', icon: '🎨', label: T('Đang thiết kế', 'In design'), n: counts.design, color: '#c084fc' },
                  { k: 'ready', icon: '⏳', label: T('Chờ khách duyệt', 'Awaiting client'), n: counts.ready, color: 'var(--ink-good)' },
                  { k: 'approved', icon: '✅', label: T('Khách đã duyệt', 'Client approved'), n: counts.approved, color: '#14b8a6' },
                  { k: 'today', icon: '⏰', label: T('Đăng hôm nay', 'Going out today'), n: counts.today, color: 'var(--ca5b4fc)' },
                ];
                
                return (
                  <div style={{ ...ui.card, marginBottom: 14, padding: '12px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                      <b style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>🧭 {T('Việc cần làm', 'Work board')}</b>
                      <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                        {T('Bấm một ô để lọc lịch & bảng. Đỏ và vàng là việc có người đang chờ.', 'Click a tile to filter the calendar and board. Red and amber mean somebody is waiting.')}
                      </span>
                      {workFilter !== 'all' && (
                        <button onClick={() => setWorkFilter('all')} style={{ marginLeft: 'auto', background: 'none', border: '1px solid var(--c334155)', color: 'var(--c94a3b8)', borderRadius: 7, padding: '3px 9px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>
                          ✕ {T('Bỏ lọc', 'Clear filter')}
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(128px, 100%), 1fr))', gap: 8 }}>
                      {chips.map((c) => {
                        const on = workFilter === c.k;
                        const urgent = (c.k === 'held' || c.k === 'problem') && c.n > 0;
                        return (
                          <button
                            key={c.k}
                            onClick={() => { setWorkFilter(on ? 'all' : c.k); if (!on && c.k !== 'today') { setView('board'); setPlanView('list'); } }}
                            style={{
                              textAlign: 'left', padding: '9px 11px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
                              border: `1px solid ${on ? c.color : urgent ? c.color : 'var(--c334155)'}`,
                              background: on ? 'var(--c1e293b)' : 'transparent',
                              opacity: c.n === 0 && !on ? 0.55 : 1,
                            }}
                          >
                            <div style={{ fontSize: 20, fontWeight: 700, color: urgent || on ? c.color : 'var(--ce2e8f0)', lineHeight: 1.1 }}>{c.n}</div>
                            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.icon} {c.label}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })();

  const TABS: { id: TabId; label: string; icon: string; group: 'content' | 'growth' }[] = [
    { id: 'today', label: T('Hôm nay', 'Today'), icon: '✍️', group: 'content' },
    { id: 'trends', label: T('Ý tưởng', 'Ideas'), icon: '💡', group: 'content' },
    // NOT "Calendar". Three things on this one screen were called that: this
    // tab, the Post schedule tab, and the month view inside it — so "go to the
    // calendar" meant nothing. This tab is the list of holidays worth posting
    // about, and that is what it is now called.
    { id: 'calendar', label: T('Dịp lễ', 'Holidays'), icon: '🎉', group: 'content' },
    { id: 'queue', label: T('Lịch đăng bài', 'Post schedule'), icon: '🚀', group: 'content' },
    { id: 'templates', label: T('Kho mẫu', 'Templates'), icon: '🎨', group: 'content' },
    { id: 'audience', label: T('Khách & ưu đãi', 'Customers & offers'), icon: '🎯', group: 'growth' },
    { id: 'ads', label: T('Quảng cáo & SEO', 'Ads & SEO'), icon: '📣', group: 'growth' },
    { id: 'start', label: T('Đánh giá khởi đầu', 'Opening assessment'), icon: '🧭', group: 'growth' },
    { id: 'map', label: T('Lộ trình SEO', 'SEO roadmap'), icon: '🛣️', group: 'growth' },
  ];

  const TAB_GROUPS: { id: 'content' | 'growth'; label: string; hint: string }[] = [
    { id: 'content', label: T('Sản xuất nội dung', 'Content production'), hint: T('hằng ngày: ý tưởng → viết → thiết kế → đăng', 'daily: ideas → write → design → publish') },
    { id: 'growth', label: T('Chiến lược & tăng trưởng', 'Strategy & growth'), hint: T('hằng tháng: khách, quảng cáo, SEO', 'monthly: customers, ads, SEO') },
  ];

  /**
   * Where each roadmap stage's work is done.
   *
   * The stage card used to end with a sentence like "mở tab Quảng cáo & SEO" —
   * an instruction to navigate, printed on a screen that could simply navigate.
   */
  const STAGE_TAB: Record<string, { tab: TabId; label: string }> = {
    foundation: { tab: 'today', label: T('Làm nội dung hôm nay', 'Today’s content') },
    reactivate: { tab: 'audience', label: T('Xem khách lâu chưa quay lại', 'See the customers to win back') },
    'fill-gap': { tab: 'audience', label: T('Xem khung trống & ưu đãi', 'Quiet slots and offers') },
    acquire: { tab: 'ads', label: T('Xem kế hoạch quảng cáo', 'Open the ads plan') },
    keep: { tab: 'audience', label: T('Xem cách giữ khách', 'How to keep them coming back') },
  };

  const STATE_STYLE: Record<string, { bg: string; fg: string; text: string }> = {
    pass: { bg: 'var(--c14532d)', fg: 'var(--cbbf7d0)', text: T('Đạt', 'Pass') },
    warn: { bg: 'var(--c451a03)', fg: 'var(--cfde68a)', text: T('Cần siết', 'Tighten') },
    fail: { bg: 'var(--c450a0a)', fg: 'var(--cfca5a5)', text: T('Đang chặn', 'Blocking') },
    unknown: { bg: 'var(--c1e293b)', fg: 'var(--c94a3b8)', text: T('Chưa đo được', 'No data') },
  };

  const money = (c: number) => `$${Math.round(c / 100).toLocaleString('en-US')}`;
  const COST_LABEL: Record<string, { text: string; color: string }> = {
    low: { text: T('rẻ', 'cheap'), color: 'var(--ink-good)' },
    medium: { text: T('vừa', 'medium'), color: 'var(--ink-warn)' },
    high: { text: T('đắt', 'expensive'), color: 'var(--ink-bad)' },
  };

  return (
    <section style={{ maxWidth: 1180, margin: '0 auto', width: '100%' }}>
      {/* On a phone there is no sidebar to dock into, so the shared thread is
          a button that opens full screen. On a desktop it lives in the sidebar
          instead — see the aside below. */}
      {/* The reading view of one post — opened from the grid and from the
          schedule. The editor is a button inside it, never the door. */}
      {promoOpen && promo && token && (
        <PromoRunWindow token={token} state={promo} setState={setPromo} drawNow={async (id) => { const { drawPostNow } = await import('../../../lib/design-run'); return drawPostNow(token, id); }}
          onOpenPost={(id) => { void loadQueue(); setPromoOpen(false); setDetailId(id); }} onClose={() => setPromoOpen(false)} onChanged={() => { void loadQueue(); }} />
      )}
      {machineDay && token && (
        <MachinePost day={machineDay} tz={sheet?.tz || salonTz() || 'UTC'} today={todayIn(sheet?.tz || salonTz() || 'UTC')} api={planWorkApi()}
          onDay={(d) => setMachineDay(d)} onClose={() => setMachineDay(null)} onChanged={() => { void loadQueue(); void loadSheet(sheet?.month); }} />
      )}
      {detailId && (() => {
        const p = queue?.posts.find((x) => x.id === detailId);
        if (!p) return null;
        return (
          <PostDetailModal
            key={p.id}
            post={p}
            vi={vi}
            salonTz={aheadTz || salonTz()}
            busy={queueBusy}
            onClose={() => { setDetailId(null); setRound(null); }}
            onFacebookView={() => apiFetch<{ pictures: string[]; whole: boolean }>(`/content/posts/${p.id}/facebook-view`)}
            onApprove={canEditPlan && p.status === 'draft' ? async () => {
              try {
                const res = await apiFetch<{ skipped?: { channel: string; why: string }[] }>(`/content/plan-sheet/draft/post/${p.id}/approve`, { method: 'POST', token });
                void res;
                const next = round ? approvalQueue(queue?.posts ?? []).ahead.find((x) => x.id !== p.id && !round.later.includes(x.id)) : null;
                setDetailId(next?.id ?? null); setRound(next && round ? { ...round, done: round.done + 1 } : null);
                setPostNote(next ? null : T('Đã duyệt. Bài sẽ tự đăng đúng giờ.', 'Approved. It will go out on time.'));
                await loadQueue(); void loadSheet(sheet?.month);
                return null;
              } catch (e) { return e instanceof Error ? e.message : 'error'; }
            } : null}
            turn={round ? (() => { const left = approvalQueue(queue?.posts ?? []).ahead.filter((x) => !round.later.includes(x.id)); return left.some((x) => x.id === p.id) ? { n: round.done + round.later.length + 1, of: round.done + round.later.length + left.length } : null; })() : null}
            onSkip={round ? () => {
              const later = [...round.later, p.id]; const next = approvalQueue(queue?.posts ?? []).ahead.find((x) => !later.includes(x.id));
              setDetailId(next?.id ?? null); setRound(next ? { ...round, later } : null);
            } : null}
            onEdit={() => {
              setDetailId(null);
              // rt544: Edit always opens the full composer — its footer and its "not this salon's details" check
              // are the rules a post must pass. The plan's day panel is reached from the plan, not from here.
              editPost(p.id);
            }}
            onPublish={() => { setDetailId(null); void postAction(p.id, 'publish'); }}
            onPublishWithout={(ch) => { setDetailId(null); void postAction(p.id, 'publish', [ch]); }}
            onCancel={() => { setDetailId(null); void postAction(p.id, 'cancel'); }}
            onChoose={canEditPlan ? async (opt) => {
              try { await apiFetch(`/content/plan-sheet/draft/post/${p.id}/choose`, { method: 'POST', token, body: { opt } }); await loadQueue(); return null; }
              catch (e) { return e instanceof Error ? e.message : 'error'; }
            } : null}
            onFix={canEditPlan ? async (prompt) => {
              // rt698: the wrong detail is corrected on the API (the design kept), then the same design is drawn again here
              const r = await apiFetch<import('../../../lib/design-fix').FixResult>(`/content/plan-sheet/draft/post/${p.id}/fix`, { method: 'POST', token, body: { prompt } });
              if (!r.ok) return r;
              const { drawPostNow } = await import('../../../lib/design-run');
              const draw = await drawPostNow(token, p.id);
              await loadQueue();
              return { ...r, draw };
            } : null}
            onHint={canEditPlan ? async (body) => {
              const r = await apiFetch<{ learned?: { recipe?: string } }>('/ai-video/brain/learn', { method: 'POST', token, body });
              return { recipe: r.learned?.recipe ?? '' };
            } : null}
            onDesign={canEditPlan ? async () => {
              // rt686: the draft is made again with a design (a new post id), then drawn at once in THIS browser
              let made: { id: string };
              try { made = await apiFetch<{ id: string }>(`/content/plan-sheet/draft/post/${p.id}/design`, { method: 'POST', token }); }
              catch (e) { return e instanceof Error ? e.message : 'error'; }
              const { drawPostNow } = await import('../../../lib/design-run');
              const why = await drawPostNow(token, made.id);
              await loadQueue(); void loadSheet(sheet?.month);
              setDetailId(made.id);
              return why;
            } : null}
            onRewrite={canEditPlan ? async (ask) => {
              try { await apiFetch(`/content/plan-sheet/draft/post/${p.id}/rewrite`, { method: 'POST', token, body: ask ? { ask } : {} }); await loadQueue(); return null; }
              catch (e) { return e instanceof Error ? e.message : 'error'; }
            } : null}
            onVideos={canEditPlan ? () => apiFetch(`/content/plan-sheet/draft/post/${p.id}/video-templates`, { token }) : null}
            onVideo={canEditPlan ? async (key) => {
              try { await apiFetch(`/content/plan-sheet/draft/post/${p.id}/redesign`, { method: 'POST', token, body: { tpl: key } }); }
              catch (e) { return e instanceof Error ? e.message : 'error'; }
              const { drawPostNow } = await import('../../../lib/design-run');
              const why = await drawPostNow(token, p.id);
              await loadQueue();
              return why;
            } : null}
            onRedesign={canEditPlan ? async () => {
              // rt605: queued, then drawn at once in THIS browser — no waiting on the designer machine
              try { await apiFetch(`/content/plan-sheet/draft/post/${p.id}/redesign`, { method: 'POST', token }); }
              catch (e) { return e instanceof Error ? e.message : 'error'; }
              const { drawPostNow } = await import('../../../lib/design-run');
              const why = await drawPostNow(token, p.id);
              await loadQueue();
              return why;
            } : null}
          />
        );
      })()}
      {(isMobile || wideTab) && <TeamChatWindow token={token} unread={unread.total} vi={vi} />}

      <div style={{
        display: 'flex', gap: 12, alignItems: 'flex-start',
        justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 12,
      }}>
        <div style={{ minWidth: 0 }}>
          {/* The schedule IS the page now; every other screen is a tool reached
              from the menu beside the one button that matters, and the heading
              names whichever one is open. */}
          <h1 style={{ fontSize: isMobile ? 20 : 22, margin: '0 0 3px', color: 'var(--ce2e8f0)' }}>
            {tab === 'queue' ? T('Lịch đăng bài', 'Post schedule') : (TABS.find((t) => t.id === tab)?.label ?? T('Kế hoạch & bài đăng', 'Marketing plan & posts'))}
          </h1>
          <p style={{ color: 'var(--c94a3b8)', margin: 0, fontSize: 13 }}>
            {tab === 'queue' && queueSummary
              ? queueSummary
              : tab === 'today' && data?.forDate
              ? `${new Date(`${data.forDate}T00:00:00`).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' })}${plan?.region?.known ? ` · ${plan.region.label}` : ''}`
              : plan?.region?.known ? plan.region.label : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', position: 'relative' }}>
          {tab === 'today' && (
            <button
              onClick={refreshIdeas}
              disabled={refreshing}
              style={{
                minHeight: 40, padding: '0 14px', borderRadius: 9, cursor: refreshing ? 'wait' : 'pointer', fontFamily: 'inherit',
                border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 14, fontWeight: 600,
                opacity: refreshing ? 0.6 : 1,
              }}
            >
              {refreshing ? T('Đang tạo lại…', 'Drafting…') : `↻ ${T('Cập nhật ngay', 'Refresh now')}`}
            </button>
          )}
          <button
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen}
            style={{
              minHeight: 40, padding: '0 14px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
              border: `1px solid ${toolsOpen ? '#6366f1' : 'var(--c475569)'}`, background: toolsOpen ? 'var(--c0f172a)' : 'transparent',
              color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 7,
            }}
          >
            ☰ {T('Công cụ', 'Tools')}
            {/* The red count follows the person to whichever tool they are in:
                a broken post finds them instead of waiting to be found. */}
            {tab !== 'queue' && (postAlerts + readyFiles) > 0 && (
              <span style={{
                minWidth: 19, height: 19, padding: '0 5px', borderRadius: 20,
                background: postAlerts > 0 ? '#ef4444' : '#22c55e', color: postAlerts > 0 ? '#fff' : '#052e16',
                fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              }}>{(postAlerts + readyFiles) > 9 ? '9+' : (postAlerts + readyFiles)}</span>
            )}
          </button>
          {canEditPlan && (
            <button type="button" onClick={() => askMachineFor(todayIn(sheet?.tz || salonTz() || 'UTC'))}
              title={T('Máy viết content, chọn ảnh trong kho và thiết kế bài cho hôm nay; nhân viên xem rồi duyệt', 'The machine writes, picks photos and designs today\'s post; staff review and approve')}
              style={{ minHeight: 40, padding: '0 16px', borderRadius: 10, border: '1px solid #6366f1', background: 'rgba(99,102,241,.14)', color: 'var(--cf1f5f9)', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
              {T('Máy tự làm bài hôm nay', 'Machine makes today\'s post')}
            </button>
          )}
          <button
            onClick={() => newPost()}
            style={{ ...ui.primaryBtn, minHeight: 40, padding: '0 16px', fontSize: 14, fontWeight: 600 }}
          >
            + {T('Bài mới', 'New post')}
          </button>
          {canEditPlan && promo && (
            <button type="button" onClick={() => { void loadPromo(); setPromoOpen(true); }}
              style={{ minHeight: 40, padding: '0 16px', borderRadius: 10, border: '1px solid #15803d', background: '#15803d', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
              {T('Chạy khuyến mãi', 'Run a promotion')}
            </button>
          )}
          {toolsOpen && (<>
            <div onClick={() => setToolsOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
            <div style={{
              // rt393k: on a phone the buttons sit on the left, so a menu hung from the
              // right edge ran off the screen; it opens from the left there.
              ...ui.card, padding: 8, position: 'absolute', ...(isMobile ? { left: 0 } : { right: 0 }), top: 'calc(100% + 6px)', zIndex: 41,
              width: 330, maxWidth: 'calc(100vw - 32px)', boxShadow: '0 18px 40px rgba(0,0,0,.4)', maxHeight: '70vh', overflowY: 'auto',
            }}>
              {[{ id: 'queue' as TabId, label: T('Lịch đăng bài', 'Post schedule'), icon: '🚀' }].map((t) => (
                <button
                  key={t.id}
                  onClick={() => { setTab(t.id); setToolsOpen(false); }}
                  style={{
                    width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'inherit', cursor: 'pointer',
                    padding: '9px 10px', borderRadius: 9, border: 'none', fontSize: 14, fontWeight: tab === t.id ? 700 : 500,
                    background: tab === t.id ? 'var(--c0f172a)' : 'transparent', color: tab === t.id ? 'var(--ce2e8f0)' : 'var(--c94a3b8)',
                  }}
                ><span>{t.icon}</span>{t.label}</button>
              ))}
              {TAB_GROUPS.map((g) => (
                <div key={g.id}>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--c64748b)', padding: '10px 10px 4px' }}>
                    {g.label}
                  </div>
                  {TABS.filter((t) => t.group === g.id && t.id !== 'queue').map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { setTab(t.id); setToolsOpen(false); }}
                      style={{
                        width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'inherit', cursor: 'pointer',
                        padding: '9px 10px', borderRadius: 9, border: 'none', fontSize: 14, fontWeight: tab === t.id ? 700 : 500,
                        background: tab === t.id ? 'var(--c0f172a)' : 'transparent', color: tab === t.id ? 'var(--ce2e8f0)' : 'var(--c94a3b8)',
                      }}
                    ><span>{t.icon}</span>{t.label}</button>
                  ))}
                </div>
              ))}
              <div style={{ borderTop: '1px solid var(--c334155)', margin: '8px 0 4px' }} />
              <a
                href="/salon/channels"
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 9,
                  fontSize: 14, color: 'var(--c94a3b8)', textDecoration: 'none',
                }}
              ><span>🔌</span>{T('Kết nối kênh (Facebook · Instagram · Google · TikTok)', 'Channel connections (Facebook · Instagram · Google · TikTok)')}</a>
            </div>
          </>)}
        </div>
      </div>

      {refreshMsg && (
        <div style={{ background: 'var(--c14532d)', color: 'var(--cbbf7d0)', padding: '9px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
          {refreshMsg}
        </div>
      )}

      {error && <div style={{ ...ui.banner, marginBottom: 12 }}>{error}</div>}

      {isMobile && regionCard}

      {/* Inside a tool, one way back — and the count of broken posts, so the
          schedule's problems do not wait for somebody to finish planning. */}
      {tab !== 'queue' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <button
            onClick={() => { setTab('queue'); setPlanView('list'); }}
            style={{
              minHeight: 32, padding: '0 11px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
              border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ca5b4fc)', fontSize: 12, fontWeight: 600,
            }}
          >← {T('Lịch đăng bài', 'Post schedule')}</button>
          <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
            {TAB_GROUPS.find((g) => g.id === TABS.find((t) => t.id === tab)?.group)?.label}
          </span>
        </div>
      )}

      {loading && <p style={{ color: 'var(--c94a3b8)', fontSize: 14 }}>{T('Đang tải…', 'Loading…')}</p>}

      {/* Desktop keeps a standing summary beside the work, so the region, the
          week's aim and the discount verdict never scroll out of sight. A phone
          has no room for two columns, so that summary folds back into the tabs
          it was drawn from. */}
      {/* THE PLAN AND THE SCHEDULE TAKE THE WHOLE WIDTH.
          Seven columns of days beside a 300px sidebar left each day the width
          of a chip — the reason a job read as "Đăng bộ ảnh –…". On those two
          tabs the sidebar folds away and the chat becomes the same floating
          window a phone uses; the summary cards it carried are the plan's own
          screen anyway. */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: isMobile || wideTab ? '1fr' : 'minmax(0, 1fr) 300px',
        gap: 16, alignItems: 'start',
      }}>
        <div style={{ minWidth: 0 }}>
          {tab === 'today' && (
            <>
              {/* ---- what this business is ----
                  Shown first and loudly while it is missing, because every
                  other suggestion on this screen is derived from it. The system
                  used to fall back to a four-value industry code, which cannot
                  express "marketing for Vietnamese-owned businesses in the US"
                  — so it silently produced nail-salon advice instead. */}
              {/* ---- learn the business, without asking it to type ----
                  Everything here already exists in the shop's own setup: the
                  website, the connected Page, 36 services with descriptions. A
                  six-field form is asking someone to re-enter data we hold. So
                  the default is one button and one optional note; the fields
                  stay available behind "Sửa" for the corrections a machine
                  cannot make. */}
              {!plan?.identity?.declared && !editProfile && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16, borderColor: '#f59e0b' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
                    🏷️ {T('Học về doanh nghiệp này', 'Learn this business')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6, marginBottom: 10 }}>
                    {T('Hệ thống đọc website, trang Facebook đã kết nối và toàn bộ dịch vụ đã khai trong tiệm, rồi tự học. Anh không cần nhập lại gì.',
                       'Reads the website, the connected Facebook Page and every service already in the system, then learns from them. Nothing to re-enter.')}
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>
                    {T('Lưu ý thêm trước khi quét (tuỳ chọn)', 'Anything to note first (optional)')}
                  </div>
                  <textarea
                    value={pfNote}
                    rows={2}
                    placeholder={T('VD: đây KHÔNG phải tiệm nail, chúng tôi làm marketing cho các tiệm nail',
                                   'e.g. this is NOT a nail salon — we do marketing FOR nail salons')}
                    onChange={(e) => setPfNote(e.target.value)}
                    style={{ ...ui.input, resize: 'vertical', fontFamily: 'inherit', marginBottom: 10 }}
                  />
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.5, marginBottom: 10 }}>
                    {T('Đây là điều máy không tự biết được: thứ website không nói ra, hoặc điều website khiến người ta hiểu nhầm. Nó được giữ lại qua mọi lần quét sau.',
                       'The one thing a machine cannot produce: what the website does not say, or what it wrongly implies. Kept across every future scan.')}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={scanProfile} disabled={scanningPf} style={{ ...ui.primaryBtn, opacity: scanningPf ? 0.6 : 1 }}>
                      {scanningPf ? T('Đang đọc & học…', 'Reading & learning…') : `↻ ${T('Quét & học tự động', 'Scan & learn')}`}
                    </button>
                    <button onClick={() => setEditProfile(true)} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)' }}>
                      {T('Nhập tay', 'Type it instead')}
                    </button>
                  </div>

                  {pfScan && (
                    <div style={{ marginTop: 12 }}>
                      {!!pfScan.sources.length && (
                        <div style={{ fontSize: 12, color: 'var(--cbbf7d0)', lineHeight: 1.5 }}>
                          {T('Đã đọc', 'Read from')}: {pfScan.sources.join(' · ')}
                        </div>
                      )}
                      {pfScan.warnings.map((w, i) => (
                        <div key={i} style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.5, marginTop: 2 }}>⚠ {w}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {editProfile && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16, borderColor: 'var(--c334155)' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
                    🏷️ {T('Sửa mô tả doanh nghiệp', 'Edit the description')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6, marginBottom: 10 }}>
                    {T('Mọi gợi ý bên dưới đều dựa vào phần này. Chưa điền thì hệ thống chỉ còn một mã ngành bốn giá trị để đoán — và gợi ý sẽ nghe hợp lý nhưng sai nghề.',
                       'Everything below is derived from this. Without it the system has only a four-value industry code to reason from, and the advice comes out fluent and wrong.')}
                  </div>

                  {/* Read what the business already published, rather than
                      asking it to type what it already said. */}
                  <div style={{ marginBottom: 12 }}>
                    <button onClick={scanProfile} disabled={scanningPf} style={{ ...ui.primaryBtn, opacity: scanningPf ? 0.6 : 1 }}>
                      {scanningPf
                        ? T('Đang đọc website & fanpage…', 'Reading website & page…')
                        : `↻ ${T('Tự điền từ website & fanpage', 'Fill from website & page')}`}
                    </button>
                    <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 5, lineHeight: 1.5 }}>
                      {T('Đọc website trong cài đặt tiệm và trang Facebook đã kết nối. Kết quả điền vào ô bên dưới dạng NHÁP — anh đọc lại rồi mới lưu.',
                         'Reads the website in your settings and the connected Facebook Page. The result lands below as a draft to review before saving.')}
                    </div>
                  </div>

                  {pfScan && (
                    <div style={{ marginBottom: 12 }}>
                      {!!pfScan.sources.length && (
                        <div style={{ fontSize: 12, color: 'var(--cbbf7d0)', lineHeight: 1.5, marginBottom: 3 }}>
                          {T('Đã đọc', 'Read from')}: {pfScan.sources.join(' · ')}
                        </div>
                      )}
                      {pfScan.warnings.map((w, i) => (
                        <div key={i} style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.5 }}>⚠ {w}</div>
                      ))}
                    </div>
                  )}

                  {/* The one structured field on this form. Everything else here
                      is prose for the AI to read; this is a key the trends
                      engine looks up, which is why it is a list and not a box. */}
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 3 }}>
                      {T('Nghề chính của tiệm', 'Your main trade')}
                    </div>
                    <select
                      value={pf.trade}
                      onChange={(e) => setPf({ ...pf, trade: e.target.value })}
                      style={{ ...ui.input, fontFamily: 'inherit' }}
                    >
                      <option value="">{T('— Theo phân loại chung —', '— Use the general category —')}</option>
                      <option value="NAIL">{T('Nail / móng', 'Nails')}</option>
                      <option value="HAIR">{T('Tóc', 'Hair')}</option>
                      <option value="LASH">{T('Nối mi', 'Lashes')}</option>
                      <option value="BROW">{T('Chân mày', 'Brows')}</option>
                      <option value="SPA">{T('Spa / chăm sóc da', 'Spa / skincare')}</option>
                      <option value="MASSAGE">{T('Massage / gội đầu dưỡng sinh', 'Massage')}</option>
                      <option value="PMU">{T('Phun xăm thẩm mỹ', 'Permanent makeup')}</option>
                      {/* Food is four trades, not one. A café and a bakery both
                          used to answer "Nhà hàng", which sent the trends board
                          and the keyword list looking for chefs plating dinner —
                          and sent the AI hotline offering a table reservation to
                          somebody who wanted a cake for Saturday. */}
                      <option value="RESTAURANT">{T('Nhà hàng / quán ăn', 'Restaurant')}</option>
                      <option value="CAFE">{T('Quán cà phê', 'Café / coffee shop')}</option>
                      <option value="BAKERY">{T('Tiệm bánh / bánh mì', 'Bakery / banh mi')}</option>
                      <option value="BUBBLE_TEA">{T('Trà sữa / đồ uống', 'Bubble tea / drinks')}</option>
                      <option value="FAST_FOOD">{T('Quán ăn nhanh / mang đi', 'Takeaway / quick service')}</option>
                      <option value="REAL_ESTATE">{T('Bất động sản', 'Real estate')}</option>
                      <option value="SERVICE">{T('Dịch vụ / sửa chữa / bán hàng khác', 'Services / repairs / other retail')}</option>
                    </select>
                    <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 4, lineHeight: 1.5 }}>
                      {T('Quyết định bảng Xu hướng, kế hoạch tuần và caption viết cho nghề nào. "Quét lại" tự nhận nghề từ mô tả nếu chưa ai chọn; đã chọn tay thì hệ thống không đổi nữa. Tiệm làm nhiều nghề thì chọn nghề muốn đẩy mạnh.',
                         'Decides which trade the Trends board, the weekly plan and the captions are written for. "Rescan" fills it from the description when nobody has chosen; a hand-picked trade is never moved. A shop doing several picks the one it wants to grow.')}
                    </div>
                  </div>

                  {([
                    ['whatWeDo', T('Doanh nghiệp làm gì', 'What you do'), T('VD: Dịch vụ marketing cho doanh nghiệp của người Việt tại Mỹ', 'e.g. Marketing services for Vietnamese-owned businesses in the US')],
                    ['whoWeServe', T('Phục vụ ai', 'Who you serve'), T('VD: Chủ tiệm nail, nhà hàng người Việt ở Texas và California', 'e.g. Vietnamese salon and restaurant owners in TX and CA')],
                    ['languages', T('Ngôn ngữ', 'Languages'), T('VD: Tiếng Việt, English', 'e.g. Vietnamese, English')],
                    ['serviceArea', T('Khu vực phục vụ', 'Service area'), T('VD: Toàn nước Mỹ, làm từ xa — hoặc: bán kính 5 dặm quanh tiệm', 'e.g. Nationwide, remote — or: 5-mile radius')],
                    ['edge', T('Điểm khác biệt', 'What sets you apart'), T('Vì sao khách chọn mình thay vì chỗ khác', 'Why customers choose you')],
                    ['avoid', T('KHÔNG được giả định điều gì', 'Never assume'), T('VD: Đây KHÔNG phải tiệm nail — đừng gợi ý nội dung ngành nail', 'e.g. This is NOT a nail salon')],
                  ] as const).map(([k, label, ph]) => (
                    <div key={k} style={{ marginBottom: 9 }}>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 3 }}>{label}</div>
                      <textarea
                        value={pf[k]}
                        placeholder={ph}
                        rows={k === 'whatWeDo' || k === 'whoWeServe' ? 2 : 1}
                        onChange={(e) => setPf({ ...pf, [k]: e.target.value })}
                        style={{ ...ui.input, resize: 'vertical', fontFamily: 'inherit' }}
                      />
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                    <button onClick={saveProfile} disabled={savingPf} style={{ ...ui.primaryBtn, opacity: savingPf ? 0.6 : 1 }}>
                      {savingPf ? T('Đang lưu…', 'Saving…') : T('Lưu mô tả', 'Save')}
                    </button>
                    {plan?.identity?.declared && (
                      <button onClick={() => setEditProfile(false)} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)' }}>
                        {T('Đóng', 'Close')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Declared: a quiet summary with the provenance, and a way back in. */}
              {plan?.identity?.declared && !editProfile && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 14 }}>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--c64748b)', marginBottom: 3 }}>
                        {T('Hệ thống đang hiểu doanh nghiệp này là', 'The system understands this business as')}
                      </div>
                      <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.55 }}>{plan.identity.profile.whatWeDo}</div>
                      {plan.identity.profile.whoWeServe && (
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 2 }}>
                          {T('Phục vụ', 'Serving')}: {plan.identity.profile.whoWeServe}
                        </div>
                      )}
                      {pfScan?.locationSaved && (
                        <div style={{ fontSize: 12, color: 'var(--cbbf7d0)', marginTop: 4 }}>
                          {T('Đã tự điền vị trí tiệm', 'Location filled in')}: {pfScan.locationSaved}
                        </div>
                      )}
                      {!!plan.identity.provenance.length && (
                        <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 4 }}>
                          {T('Nguồn', 'From')}: {plan.identity.provenance.join(' · ')}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button onClick={scanProfile} disabled={scanningPf} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)', whiteSpace: 'nowrap', opacity: scanningPf ? 0.6 : 1 }}>
                        {scanningPf ? T('Đang đọc…', 'Reading…') : T('Quét lại', 'Rescan')}
                      </button>
                      <button onClick={() => setEditProfile(true)} style={{ ...ui.primaryBtn, background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)', whiteSpace: 'nowrap' }}>
                        {T('Sửa', 'Edit')}
                      </button>
                    </div>
                  </div>

                  {/* ---- which language the PLAN is written in ----
                       Deliberately separate from the EN/VI switch at the top of
                       the app. A Vietnamese owner running a salon in Texas wants
                       the plan explained in Vietnamese and the captions written
                       in English, because her customers are American. One toggle
                       cannot serve both, so there are two. */}
                  <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--line)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                      {T('AI viết kế hoạch bằng', 'The AI writes the plan in')}
                    </span>
                    {([
                      [null, T('Tiếng Việt · caption tiếng Anh', 'Vietnamese · English captions')],
                      ['en', T('Tất cả tiếng Anh', 'All English')],
                    ] as const).map(([code, label]) => {
                      const on = (plan.contentLang ?? null) === code;
                      return (
                        <button
                          key={String(code)}
                          onClick={async () => {
                            try {
                              await apiFetch('/content/language', { method: 'PATCH', token, body: { lang: code ?? 'auto' } });
                              await load();
                            } catch (e) { setError(e instanceof Error ? e.message : 'error'); }
                          }}
                          style={{
                            fontSize: 12, padding: '4px 10px', borderRadius: 20, cursor: 'pointer',
                            border: `1px solid ${on ? '#6366f1' : 'var(--c334155)'}`,
                            background: on ? '#6366f1' : 'transparent',
                            color: on ? '#fff' : 'var(--c94a3b8)', fontWeight: on ? 700 : 500,
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                    <span style={{ fontSize: 11, color: 'var(--c64748b)', width: '100%', lineHeight: 1.5 }}>
                      {T('Đổi xong bấm "Cập nhật ngay" để soạn lại bài của hôm nay.',
                         'After changing this, press “Refresh now” to redraft today’s ideas.')}
                    </span>
                  </div>

                  {/* The profile as a checklist, not a wall of warnings: a
                      salon owner reads "4/6 done, two to go", not two orange
                      paragraphs of consequences. The consequence text is still
                      there — one line per gap — but it reads as a to-do. */}
                  {!!plan.identity.gaps.length && (
                    <div style={{ marginTop: 9, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                          {T('Hồ sơ tiệm', 'Shop profile')}: {6 - plan.identity.gaps.length}/6
                        </span>
                        <div style={{ flex: 1, maxWidth: 120, height: 5, borderRadius: 3, background: 'var(--c1e293b)', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.round(((6 - plan.identity.gaps.length) / 6) * 100)}%`, height: '100%', background: plan.identity.gaps.length > 2 ? '#f59e0b' : '#22c55e' }} />
                        </div>
                        <button onClick={() => setEditProfile(true)} style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: 'var(--ca5b4fc)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                          {T('Bổ sung →', 'Fill in →')}
                        </button>
                      </div>
                      {plan.identity.gaps.slice(0, 2).map((g) => (
                        <div key={g.field} style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginBottom: 2 }}>
                          <span style={{ color: 'var(--ink-warn)' }}>○</span> <b style={{ color: 'var(--ccbd5e1)' }}>{g.label}</b> — {g.cost}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {data?.trendNotes?.map((n) => (
                <div key={n.id} style={{ background: 'var(--c451a03)', border: '1px solid var(--c92400e)', borderRadius: 10, padding: '11px 14px', marginBottom: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cfcd34d)', marginBottom: 3 }}>🔥 {n.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--cfde68a)', lineHeight: 1.55 }}>{n.body}</div>
                </div>
              ))}
              {!loading && !data?.ideas?.length && (
                <div style={{ ...ui.card, textAlign: 'center', padding: '28px 20px' }}>
                  <div style={{ fontSize: 15, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    {T('Hôm nay chưa có gợi ý', 'No plan for today yet')}
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
                    {T('Gợi ý không còn tự tạo mỗi ngày. Bí ý tưởng cho ngày nào, mở Plan, bấm vào ngày đó rồi bấm "💡 Gợi ý 3 ý tưởng" — hoặc bấm "Cập nhật ngay" để soạn cho hôm nay.',
                       'Ideas are no longer drafted every day. Stuck for a day? Open the Plan, tap that day and press “💡 Suggest 3 ideas” — or press “Refresh now” to draft today’s.')}
                  </div>
                </div>
              )}
              {!!data?.ideas?.length && (() => {
                const all = data.ideas;
                const finished = all.filter((i) => i.status === 'filmed' || i.status === 'posted').length;
                const left = all.filter((i) => i.status !== 'filmed' && i.status !== 'posted' && i.status !== 'skipped').length;
                return (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
                    marginBottom: 14, padding: '12px 16px', borderRadius: 10,
                    background: 'var(--c0f172a)', border: '1px solid var(--c334155)',
                  }}>
                    <div style={{ flex: '0 0 auto' }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--cf1f5f9)' }}>
                        {finished}/{all.length} {T('việc xong', finished === 1 ? 'done' : 'done')}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 2 }}>
                        {left === 0
                          ? T('Xong hết hôm nay', 'Everything done today')
                          : `${T('Còn', 'Still to do')} ${left} ${T('việc trong hôm nay', left === 1 ? 'job today' : 'jobs today')}`}
                      </div>
                    </div>
                    <div style={{ flex: '1 1 140px', minWidth: 110, height: 7, borderRadius: 20, background: 'var(--c111827)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.round((finished / all.length) * 100)}%`, height: '100%', background: '#22c55e' }} />
                    </div>
                  </div>
                );
              })()}

              {/* ---- today, in the order somebody does it ----
                  The old screen gave every idea the same full card, all open at
                  once: four identical walls of shot list and caption, and no
                  answer to "which one am I doing right now". So: the first
                  unfinished job opens in full and carries the badge; everything
                  else is one line until it is that job's turn; finished work
                  drops to the bottom. Nothing is hidden — the click that opens
                  a folded idea is the click that used to be scrolling. */}
              {(() => {
                const list = data?.ideas ?? [];
                const rank = (i: Idea) => (i.status === 'filmed' || i.status === 'posted' ? 2 : i.status === 'skipped' ? 3 : 1);
                return [...list].sort((a, b) => rank(a) - rank(b));
              })().map((idea, ideaPos, ordered) => {
                const leadId = ordered.find((x) => x.status !== 'filmed' && x.status !== 'posted' && x.status !== 'skipped')?.id ?? null;
                const lead = idea.id === leadId;
                const expanded = idea.id in openIdea ? openIdea[idea.id] : lead;
                const toggle = () => setOpenIdea((o) => ({ ...o, [idea.id]: !(idea.id in o ? o[idea.id] : lead) }));
                const done = idea.status === 'filmed' || idea.status === 'posted';
                const skipped = idea.status === 'skipped';
                return (
                  <div key={idea.id} style={{
                    ...ui.card,
                    marginBottom: expanded ? 14 : 8,
                    padding: expanded ? 16 : '11px 14px',
                    opacity: skipped ? 0.55 : 1,
                    borderColor: lead ? '#4f46e5' : done ? '#22c55e' : 'var(--c334155)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: expanded ? 9 : 0 }}>
                      {lead ? (
                        <span style={{ background: '#4f46e5', color: '#fff', fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 6 }}>
                          {T('LÀM NGAY', 'DO THIS NOW')}
                        </span>
                      ) : (
                        <span style={{ background: rankColor(idea.rank), color: '#fff', fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 6 }}>
                          {rankLabel(idea.rank)}
                        </span>
                      )}
                      {idea.formatName && (
                        <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{idea.formatName}</span>
                      )}
                      {idea.signals?.pillar && (
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--ca5b4fc)', background: 'var(--c1e1b4b)', border: '1px solid var(--c312e81)', padding: '2px 8px', borderRadius: 20 }}>
                          {vi ? idea.signals.pillar.vi : idea.signals.pillar.en}
                        </span>
                      )}
                      {idea.bestTime && (
                        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--c94a3b8)' }}>
                          🕐 {idea.bestTime}
                        </span>
                      )}
                    </div>

                    {/* The title is the control. A folded idea is one line and a
                        tap on that line opens it — there is no separate "expand"
                        chevron to find on a phone held in one hand. */}
                    <button
                      onClick={toggle}
                      aria-expanded={expanded}
                      style={{
                        display: 'flex', alignItems: 'baseline', gap: 9, width: '100%', textAlign: 'left',
                        background: 'transparent', border: 'none', padding: 0, margin: 0, cursor: 'pointer',
                        font: 'inherit', marginBottom: expanded ? 8 : 0, minHeight: expanded ? 0 : 34,
                      }}
                    >
                      <span style={{
                        fontSize: expanded ? 16 : 14, fontWeight: 600, lineHeight: 1.4, minWidth: 0, flex: 1,
                        color: done || skipped ? 'var(--c94a3b8)' : 'var(--ce2e8f0)',
                        textDecoration: skipped ? 'line-through' : 'none',
                      }}>
                        {idea.title}
                      </span>
                      <span style={{ flex: '0 0 auto', fontSize: 12, fontWeight: 600, color: 'var(--ca5b4fc)' }}>
                        {expanded ? T('Thu lại', 'Close') : T('Mở ra', 'Open')}
                      </span>
                    </button>

                    {expanded && (<>
                      {/* The trend this idea adapted — with the reference clip, so
                          the salon SEES what is working instead of taking our word. */}
                      {idea.signals?.trend && (
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', background: 'var(--c0f172a)', border: '1px solid var(--c334155)', borderRadius: 9, padding: 8, marginBottom: 10 }}>
                          {idea.signals.trend.thumbUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={idea.signals.trend.thumbUrl} alt="" style={{ width: 64, height: 44, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'var(--ink-good)' }}>
                              📈 {T('Phỏng theo trend đang chạy', 'Adapted from a live trend')} · {idea.signals.trend.source === 'youtube' ? 'YouTube' : 'Instagram'}
                            </div>
                            {idea.signals.trend.url ? (
                              <a href={idea.signals.trend.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--ccbd5e1)', textDecoration: 'none', display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {idea.signals.trend.title} ↗
                              </a>
                            ) : (
                              <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{idea.signals.trend.title}</div>
                            )}
                          </div>
                        </div>
                      )}

                      {idea.hook && (
                        <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6, marginBottom: 10 }}>
                          <b style={{ color: 'var(--ca5b4fc)' }}>{T('Mở đầu 3 giây', 'First 3 seconds')}:</b> {idea.hook}
                        </div>
                      )}

                      {idea.shotList && (
                        <div style={{ background: 'var(--c1e293b)', borderRadius: 8, padding: '9px 12px', marginBottom: 10 }}>
                          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>
                            {T('Cần quay', 'Shots')}
                          </div>
                          {/* One scene per line. A shot list is read with a
                              phone in one hand between two customers; a
                              paragraph of scenes joined by dots is not. */}
                          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.65 }}>
                            {idea.shotList.split(/\s+·\s+|\s*\n+\s*/).map((sc) => sc.trim()).filter(Boolean).map((sc, k) => (
                              <li key={k}>{sc}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {idea.caption && (
                        <div style={{ marginBottom: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 12, color: 'var(--c94a3b8)', textTransform: 'uppercase', letterSpacing: 0.6 }}>Caption</span>
                            <button
                              onClick={() => copy(idea.id, `${idea.caption}${idea.hashtags ? `\n\n${idea.hashtags}` : ''}`)}
                              style={{ marginLeft: 'auto', padding: '4px 10px', borderRadius: 6, border: '1px solid var(--c334155)', background: 'transparent', color: copied === idea.id ? 'var(--ink-good)' : 'var(--ca5b4fc)', fontSize: 12, cursor: 'pointer' }}
                            >
                              {copied === idea.id ? T('✓ Đã chép', '✓ Copied') : T('Chép', 'Copy')}
                            </button>
                          </div>
                          <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{idea.caption}</div>
                          {idea.hashtags && (
                            <div style={{ fontSize: 12, color: 'var(--c60a5fa)', marginTop: 5, lineHeight: 1.5 }}>{idea.hashtags}</div>
                          )}
                        </div>
                      )}

                      {idea.reason && (
                        <div style={{ borderLeft: '2px solid var(--c334155)', padding: '2px 0 2px 11px', marginBottom: 12 }}>
                          <span style={{ fontSize: 12, color: 'var(--c64748b)', fontWeight: 600 }}>{T('VÌ SAO GỢI Ý', 'WHY THIS')}{' '}</span>
                          <span style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>{idea.reason}</span>
                        </div>
                      )}

                      {/* ---- the quality bar ----
                          The same four checks every time. They are what turns a
                          clip that was filmed into a clip a client is glad to
                          have, and they are the part a new member of staff has
                          no way to know. Not generated, not per-idea: a bar that
                          moves every day is a bar nobody learns. */}
                      {!done && !skipped && (
                        <div style={{
                          marginBottom: 12, padding: '10px 12px', borderRadius: 9,
                          background: 'var(--c0f172a)', border: '1px solid var(--c334155)',
                        }}>
                          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.6, color: 'var(--cfcd34d)', marginBottom: 7 }}>
                            {T('TRƯỚC KHI BẤM ĐĂNG — KIỂM 4 Ý NÀY', 'BEFORE YOU POST — CHECK THESE 4')}
                          </div>
                          <div style={{ display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))' }}>
                            {[
                              T('Clip dọc, không lọt tay người quay vào khung', 'Shot vertical, no camera hand in frame'),
                              T('Tên tiệm hiện trong 3 giây đầu', 'The salon’s name shows in the first 3 seconds'),
                              T('Có câu mời đặt lịch ở cuối caption', 'The caption ends with an invitation to book'),
                              T('Đã trả lời hết bình luận bài hôm trước', 'Yesterday’s comments are all answered'),
                            ].map((line, k) => (
                              <div key={k} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                                <span style={{ flex: '0 0 auto', width: 14, height: 14, marginTop: 2, borderRadius: 4, border: '1.5px solid var(--c475569)' }} />
                                <span style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.45 }}>{line}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          onClick={() => mark(idea.id, done ? 'published' : 'posted')}
                          disabled={busy === idea.id}
                          style={{
                            flex: '1 1 auto', minHeight: 42, padding: '10px 14px', borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: 'pointer',
                            border: done ? '1px solid #22c55e' : 'none',
                            background: done ? 'transparent' : '#6366f1',
                            color: done ? 'var(--ink-good)' : '#fff',
                          }}
                        >
                          {done ? T('✓ Đã đăng', '✓ Posted') : T('Đánh dấu đã đăng', 'Mark as posted')}
                        </button>
                        {/* The step the plan used to stop short of. Copying text
                            into Facebook is what a technician with both hands wet
                            does not do — so the schedule is the product, not the
                            text. */}
                        <button
                          onClick={() => scheduleFromIdea(idea)}
                          style={{
                            minHeight: 42, padding: '10px 14px', borderRadius: 9, cursor: 'pointer',
                            border: '1px solid #6366f1', background: 'transparent', color: 'var(--ca5b4fc)',
                            fontSize: 14, fontWeight: 600,
                          }}
                        >
                          🚀 {T('Hẹn giờ đăng', 'Schedule it')}
                        </button>
                        {!done && (
                          <button
                            onClick={() => mark(idea.id, skipped ? 'published' : 'skipped')}
                            disabled={busy === idea.id}
                            style={{ minHeight: 42, padding: '10px 14px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 14, cursor: 'pointer' }}
                          >
                            {skipped ? T('Bỏ qua ✓', 'Skipped ✓') : T('Bỏ qua', 'Skip')}
                          </button>
                        )}
                      </div>

                      {/* ---- where it went up ----
                          A post nobody can open is a post nobody can check. The
                          link is what turns "we posted 8 things" into 8 things a
                          client can click, and it is the only field in the weekly
                          record that is verifiable from outside this system. */}
                      {done && (
                        <div style={{ marginTop: 9 }}>
                          {idea.postedUrl && linkFor !== idea.id ? (
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                              <a
                                href={idea.postedUrl} target="_blank" rel="noopener noreferrer"
                                style={{ fontSize: 12, color: 'var(--c60a5fa)', wordBreak: 'break-all' }}
                              >
                                🔗 {T('Xem bài đã đăng', 'Open the post')}
                              </a>
                              <button
                                onClick={() => { setLinkFor(idea.id); setLinkDraft(idea.postedUrl ?? ''); }}
                                style={{ fontSize: 12, background: 'transparent', border: 'none', color: 'var(--c64748b)', cursor: 'pointer', padding: 0 }}
                              >
                                {T('sửa', 'edit')}
                              </button>
                            </div>
                          ) : linkFor === idea.id ? (
                            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                              <input
                                value={linkDraft}
                                onChange={(e) => setLinkDraft(e.target.value)}
                                placeholder="https://facebook.com/..."
                                autoFocus
                                style={{
                                  flex: '1 1 200px', minHeight: 40, padding: '9px 11px', borderRadius: 8, fontSize: 13,
                                  border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                                }}
                              />
                              <button
                                onClick={async () => {
                                  await mark(idea.id, 'posted', linkDraft.trim());
                                  setLinkFor(null);
                                }}
                                disabled={busy === idea.id || !/^https:\/\//i.test(linkDraft.trim())}
                                style={{
                                  minHeight: 40, padding: '9px 15px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                                  border: 'none', cursor: 'pointer',
                                  background: /^https:\/\//i.test(linkDraft.trim()) ? '#6366f1' : 'var(--c334155)',
                                  color: /^https:\/\//i.test(linkDraft.trim()) ? '#fff' : 'var(--c64748b)',
                                }}
                              >
                                {T('Lưu link', 'Save link')}
                              </button>
                              <button
                                onClick={() => setLinkFor(null)}
                                style={{ minHeight: 40, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 13, cursor: 'pointer' }}
                              >
                                {T('Huỷ', 'Cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setLinkFor(idea.id); setLinkDraft(''); }}
                              style={{
                                fontSize: 12, padding: '7px 12px', borderRadius: 8, cursor: 'pointer',
                                border: '1px dashed var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)',
                              }}
                            >
                              🔗 {T('Dán link bài đã đăng', 'Paste the link to the post')}
                            </button>
                          )}
                        </div>
                      )}

                    </>)}

                    {/* Folding an idea must never fold away a message from the
                        salon. The thread rides with the open card; on a folded
                        one it appears only while something is unread, so an
                        answer waiting for us is still impossible to miss. */}
                    {(expanded || (unread.bySubject[`idea:${idea.id}`] ?? 0) > 0) && (
                      <ItemComments
                        token={token}
                        subject={`idea:${idea.id}`}
                        unread={unread.bySubject[`idea:${idea.id}`] ?? 0}
                        vi={vi}
                        defaultOpen={focusChat === `idea:${idea.id}`}
                      />
                    )}
                  </div>
                );
              })}
            </>
          )}
          {tab === 'queue' && (
            <div style={{ ...ui.card, marginBottom: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div role="tablist" aria-label={T('Cách xem', 'View')} style={{ display: 'inline-flex', background: 'var(--c0f172a)', borderRadius: 10, padding: 3, gap: 3 }}>
                {([['list', '🚀', T('Đăng bài', 'Posts')], ['cal', '🗓️', T('Plan tháng', 'Month plan')]] as const).map(([k, icon, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={planView === k} onClick={() => setPlanView(k)}
                    style={{ minHeight: 34, padding: '0 14px', borderRadius: 8, border: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, background: planView === k ? '#6366f1' : 'transparent', color: planView === k ? '#fff' : 'var(--c94a3b8)' }}>{icon} {label}</button>
                ))}
              </div>
              <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>{planView === 'cal' ? T('Mỗi ngày một thẻ: ý tưởng → đang làm → hoàn tất → khách duyệt → lên lịch → đã đăng.', 'One card a day: idea → in progress → finished → approved → scheduled → posted.') : T('Cùng các bài, xếp theo việc cần làm.', 'The same posts, by what needs doing.')}</span>
              <button type="button" onClick={() => newPost()} style={{ marginLeft: 'auto', minHeight: 34, padding: '0 14px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--cf1f5f9)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>＋ {T('Bài mới', 'New post')}</button>
            </div>
          )}
          {tab === 'queue' && canEditPlan && <ShopStart token={token} vi={vi} onStarted={() => { void loadQueue(); void loadSheet(); }} onOpenPlan={() => setPlanView('cal')} />}
          {tab === 'queue' && <div style={{ marginBottom: 12 }}><PromoStrip state={promo} onOpen={() => { void loadPromo(); setPromoOpen(true); }} />{approvalStrip}{workStrip}</div>}
          {tab === 'queue' && planView === 'cal' && (
            <>
              {/* ---- the month, in the owner's words ----
                   Written here by the team; read verbatim on the shop's own
                   screen. The calendar below is what the team schedules by
                   hand; the system's suggestions moved to the Ideas tab. */}
              {/* ---- the salon's own line to us ----
                   The same `general` thread the shop sees at the top of its
                   screen (SalonWorkspace). It is mirrored here so whoever is
                   working on this salon's month answers in the place they are
                   already standing, rather than in the Super Admin inbox with
                   the plan on another tab. One thread, two doors. */}
              <div style={{ ...ui.card, marginBottom: 12, padding: 14 }}>
                <ItemComments
                  token={token}
                  subject="general"
                  unread={unread.bySubject.general ?? 0}
                  labelVi={ind(vi ? 'Trao đổi với tiệm' : 'Talk to the shop')}
                  vi={vi}
                  defaultOpen={focusChat === 'general'}
                />
              </div>

              {shownMonth && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .7, textTransform: 'uppercase', color: 'var(--c94a3b8)' }}>
                      {T('Tháng đang xem', 'Month')}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button" disabled={!canStep(-1)} onClick={() => pickMonth(shiftMonth(shownMonth, -1))}
                        title={T('Tháng trước', 'Previous month')}
                        style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', fontFamily: 'inherit', fontSize: 15, cursor: canStep(-1) ? 'pointer' : 'default', color: canStep(-1) ? 'var(--c94a3b8)' : 'var(--c475569)' }}
                      >‹</button>
                      <div style={{ minWidth: 132, textAlign: 'center', padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, border: '1px solid #6366f1', background: 'rgba(99,102,241,.16)', color: 'var(--ink-link)' }}>
                        {monthTitle(shownMonth, vi)}
                      </div>
                      <button
                        type="button" disabled={!canStep(1)} onClick={() => pickMonth(shiftMonth(shownMonth, 1))}
                        title={T('Tháng sau', 'Next month')}
                        style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', fontFamily: 'inherit', fontSize: 15, cursor: canStep(1) ? 'pointer' : 'default', color: canStep(1) ? 'var(--c94a3b8)' : 'var(--c475569)' }}
                      >›</button>
                    </div>
                    {quickMonths.filter((m) => m !== shownMonth).map((m) => (
                      <button key={m} type="button" onClick={() => pickMonth(m)} style={{ padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)' }}>
                        {m === todayMonth ? T('Về tháng này', 'This month') : monthTitle(m, vi)}
                      </button>
                    ))}
                    <div style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                      {T('Kế hoạch tháng và Plan bên dưới đổi cùng nhau.', 'The month plan and the calendar below turn together.')}
                    </div>
                    {/* The month as a link the salon opens without an account: it
                        approves each day's idea there, and each finished post. */}
                    {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {sheet && (() => {
                          const c = clientProgress(sheet.entries, sheet.today);
                          return c.asked > 0 ? (
                            <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
                              {T('Khách đã duyệt', 'Client approved')} <b style={{ color: 'var(--ce2e8f0)' }}>{c.approved}/{c.asked}</b> {T('ngày', 'days')}
                              {c.change > 0 && <span style={{ color: 'var(--ink-warn)', fontWeight: 700 }}> · {c.change} {T('góp ý', 'change requests')}</span>}
                            </span>
                          ) : null;
                        })()}
                        <PlanLinkButton token={token} vi={vi} label={T('Gửi link cho khách duyệt plan', 'Send the client the plan link')} />
                      </span>
                    )}
                  </div>

                  {/* The 1st of the month is a cliff: nothing carries over, so a
                      salon whose next month nobody has touched wakes up to an
                      empty calendar and "chưa viết". Said here while there is
                      still time to do something about it. */}
                  {monthAhead && monthAhead.filled === 0 && daysLeftInMonth <= 12 && (
                    <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 9, fontSize: 12, lineHeight: 1.5, background: 'rgba(245,158,11,.12)', border: '1px solid #f59e0b', color: 'var(--cfde68a)' }}>
                      ⚠ {T(
                        `Còn ${daysLeftInMonth} ngày nữa sang ${monthTitle(monthAhead.month, true)} — tháng đó chưa có ngày nào và chưa có kế hoạch tháng. Sang ngày 1, tiệm sẽ mở app và thấy lịch trống.`,
                        `${daysLeftInMonth} days until ${monthTitle(monthAhead.month, false)} — that month has no days planned and no month brief. On the 1st the shop opens the app to an empty calendar.`,
                      )}
                      {' '}
                      <button type="button" onClick={() => pickMonth(monthAhead.month)} style={{ padding: 0, background: 'none', border: 'none', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'var(--ink-link)', cursor: 'pointer', textDecoration: 'underline' }}>
                        {T('Lên plan tháng đó ngay', 'Plan it now')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {brief && (
                <MonthBriefEditor
                  brief={brief.brief}
                  months={[]}
                  vi={vi}
                  canEdit={Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN'}
                  busy={briefBusy}
                  onPickMonth={pickMonth}
                  onSave={saveBrief}
                />
              )}

              {/* ---- the plan sheet ----
                   The agency's Google Sheet, kept: a band per week, six rows
                   per day, typed in place. A filled day is one press from a
                   scheduled post; a scheduled day shows the post's state. */}
              <div style={{ ...ui.card, padding: isMobile ? 10 : 14, marginBottom: 14 }}>
                {!sheet ? (
                  <div style={{ color: 'var(--c94a3b8)', fontSize: 13, padding: 8 }}>{T('Đang tải plan…', 'Loading the plan…')}</div>
                ) : (
                  <>
                  {/* rt499: the plan is the one place a day is planned. Empty days can take the agency's
                      suggestion (rotation + the salon's problems); the client's document reads this plan. */}
                  {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                    <PlanFillBar month={sheet.month} token={token} vi={vi} onDone={() => void loadSheet(sheet.month)} />
                  )}
                  {/* rt672: which subject of the plan brought bookings — the team's own reading, shown before the month is planned */}
                  {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && <TopicResults token={token} vi={vi} />}
                  {/* rt595: the week's drafts side by side, one approval for all that are finished */}
                  {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                    <PlanWeekApprove token={token} vi={vi} onDone={() => void loadSheet(sheet.month)} />
                  )}
                  <PlanSheet
                    month={sheet.month}
                    today={sheet.today}
                    tz={sheet.tz || salonTz()}
                    entries={sheet.entries}
                    posts={queue?.posts ?? []}
                    vi={vi}
                    isMobile={isMobile}
                    canEdit={Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN'}
                    connected={{
                      facebook: Boolean(queue?.connected),
                      instagram: Boolean(queue?.connected?.hasInstagram),
                      google: Boolean(queue?.google),
                      tiktok: Boolean(queue?.tiktok && !queue.tiktok.needsReconnect),
                    }}
                    onSave={savePlanEntry}
                    onClear={clearPlanEntry}
                    onMoveDay={movePlanEntry}
                    onIdeas={(day, again) => apiFetch<DayIdeas>('/content/ideas/for-day', { method: 'POST', token, body: { day, again } })}
                    work={planWorkApi()}
                    tags={sheet.tags}
                    route={sheet.route ?? null}
                    onSaveTags={async (tags) => {
                      const r = await apiFetch<{ ok: boolean; tags: PlanTags }>('/content/plan-tags', { method: 'POST', token, body: tags });
                      setSheet((cur) => (cur ? { ...cur, tags: r.tags } : cur));
                    }}
                    focusDay={planFocusDay}
                    onSchedule={scheduleFromEntry}
                    onOpenPost={(id) => { setDetailId(id); }}
                    onStage={async (id, stage) => {
                      const r = await apiFetch<{ ok: boolean; stage: string; status: string; blockers: string[] }>(`/content/posts/${id}/stage`, { method: 'PATCH', token, body: { stage } });
                      void loadQueue(); void loadSheet(sheet.month);
                      return { blockers: r.blockers ?? [] };
                    }}
                  />
                  </>
                )}
              </div>
            </>
          )}

          {tab === 'trends' && (
            <>
              {/* ---- ideas: five sources of raw material, one at a time ----
                   Suggestions by day, videos on the rise, keywords, the
                   look-it-up tools, and the weekly working sheet. Each is one
                   tap from a scheduled post; none shares a screen with another. */}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12, overflowX: 'auto', paddingBottom: 2 }}>
                {([
                  ['ideas', '💡', T('Gợi ý theo ngày', 'By day')],
                  ['videos', '📈', T('Video đang lên', 'Rising videos')],
                  ['keywords', '🔑', T('Từ khoá', 'Keywords')],
                  ['lookup', '🔎', T('Tra cứu', 'Look up')],
                  ['sheet', '📋', T('Phiếu việc', 'Weekly sheet')],
                ] as const).map(([k, icon, label]) => (
                  <button
                    key={k}
                    onClick={() => setIdeasView(k)}
                    style={{
                      minHeight: 36, padding: isMobile ? '0 10px' : '0 14px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
                      fontSize: 13, fontWeight: ideasView === k ? 700 : 500,
                      border: `1px solid ${ideasView === k ? '#6366f1' : 'var(--c334155)'}`,
                      background: ideasView === k ? 'rgba(99,102,241,.16)' : 'transparent',
                      color: ideasView === k ? 'var(--ink-link)' : 'var(--c94a3b8)',
                    }}
                  >{icon} {label}</button>
                ))}
              </div>

              {ideasView === 'ideas' && (
                <div style={{ ...ui.card, padding: isMobile ? 10 : 14, marginBottom: 14 }}>
                  {!ahead ? (
                    <div style={{ color: 'var(--c94a3b8)', fontSize: 13, padding: 8 }}>{aheadBusy ? T('Đang dựng gợi ý 30 ngày…', 'Drafting 30 days of suggestions…') : T('Chưa tải được gợi ý.', 'Suggestions not loaded.')}</div>
                  ) : (
                    <PlanIdeas blocks={ahead} tz={aheadTz || salonTz()} vi={vi} onPlan={sendIdeaToPlan} onOpenSheet={() => setIdeasView('sheet')} />
                  )}
                </div>
              )}

              {(ideasView === 'videos' || ideasView === 'keywords' || ideasView === 'lookup') && (
                <TrendsTab
                  section={ideasView}
                  token={token}
                  vi={vi}
                  isMobile={isMobile}
                  extraLinks={[...(plan?.videoFeeds ?? []), ...(plan?.productWatch ?? [])]}
                  canRefresh={Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN'}
                  onMakePost={sendTrendToPlan}
                  onSendToSalon={(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') ? setSending : null}
                />
              )}

              {ideasView === 'sheet' && <>
              {/* ---- the week as work, not as advice ----
                   Days come from this salon's own book: it films on its quietest open
                   day and posts the offer two days before its emptiest block. When the
                   book is too thin to say that, the card says so instead of dressing a
                   default up as analysis. */}
              {/* ---- the archive ----
                   The plan used to be recomputed on every read and kept
                   nowhere, so last week's plan ceased to exist on Monday. Now
                   every week is frozen and reachable, and the salon and the
                   team can point at what was actually agreed. */}
              {weeks.length > 1 && (
                <div style={{ display: 'flex', gap: 7, overflowX: 'auto', paddingBottom: 4, marginBottom: 10 }}>
                  <WeekChip active={!viewWeek} onClick={() => setViewWeek(null)}>
                    {T('Tuần này', 'This week')}
                  </WeekChip>
                  {weeks.filter((w) => w.weekKey !== plan?.weekMeta?.weekKey).map((w) => (
                    <WeekChip key={w.weekKey} active={viewWeek === w.weekKey} onClick={() => setViewWeek(w.weekKey)}>
                      {w.label}{w.edited ? ' ✎' : ''}
                    </WeekChip>
                  ))}
                </div>
              )}

              {/* ---- what the last weeks produced ----
                   The archive used to hold intentions and nothing else: open
                   week 35 and you saw what was meant to happen, never what did.
                   The work and the numbers sit side by side with no arrow drawn
                   between them — nothing in this data can prove the post caused
                   the booking, and a figure that looks like proof and is not is
                   the one a client spends money on. */}
              {weeks.some((w) => w.outcome) && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    📊 {T('Các tuần đã qua làm được gì', 'What the past weeks produced')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10, lineHeight: 1.5 }}>
                    {T('Việc đã làm và số liệu của tiệm đặt cạnh nhau. Hệ thống KHÔNG kết luận bài đăng tạo ra booking — không dữ liệu nào chứng minh được điều đó.',
                       'Work done and the salon’s numbers, side by side. The system does not claim the posts caused the bookings — nothing here can prove that.')}
                  </div>
                  {weeks.filter((w) => w.outcome).slice(0, 6).map((w) => (
                    <div key={w.weekKey} style={{
                      display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap',
                      padding: '10px 12px', marginBottom: 7, borderRadius: 9,
                      background: 'var(--c1e293b)', border: '1px solid var(--c334155)',
                    }}>
                      <button
                        onClick={() => setViewWeek(w.weekKey)}
                        style={{
                          fontSize: 12, fontWeight: 600, color: 'var(--ca5b4fc)', cursor: 'pointer',
                          background: 'transparent', border: 'none', padding: 0, flex: '0 0 92px', textAlign: 'left',
                        }}
                      >{w.label}</button>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.5 }}>{w.outcomeLine}</div>
                        {w.deltaLine && (
                          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 2 }}>{w.deltaLine}</div>
                        )}
                        {w.focus && (
                          <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 3, lineHeight: 1.45 }}>
                            {T('Trọng tâm', 'Focus')}: {w.focus}
                          </div>
                        )}
                      </div>
                      {w.outcome && w.outcome.plannedJobs > 0 && (
                        <div style={{ flex: '0 0 74px' }}>
                          <div style={{ height: 6, borderRadius: 20, background: 'var(--c0f172a)', overflow: 'hidden' }}>
                            <div style={{
                              width: `${Math.min(100, Math.round((w.outcome.doneJobs / w.outcome.plannedJobs) * 100))}%`,
                              height: '100%',
                              background: w.outcome.doneJobs >= w.outcome.plannedJobs * 0.7 ? '#22c55e' : '#f59e0b',
                            }} />
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--c64748b)', marginTop: 3 }}>
                            {w.outcome.doneJobs}/{w.outcome.plannedJobs} {T('việc', 'jobs')}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {viewWeek && !past && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16, color: 'var(--c94a3b8)', fontSize: 13 }}>
                  {T('Đang mở tuần cũ…', 'Opening that week…')}
                </div>
              )}

              {/* ---- the week, as a document somebody hands over ----
                   Layout and the editor both live in WeekPlanBoard: the row you
                   read is the row you change, because a separate edit form means
                   writing the plan in one shape and checking it in another. */}
              {(() => {
                const shown = viewWeek ? past?.week : plan?.week;
                const isPast = Boolean(viewWeek);
                if (!shown?.days?.length) return null;
                const meta = isPast
                  ? { weekKey: viewWeek!, label: past?.label ?? '', startDate: past?.startDate ?? null,
                      edited: Boolean(past?.edited), editedByName: past?.editedByName ?? null,
                      canEdit: false, approvedAt: null, approvedByName: null }
                  : plan?.weekMeta ?? null;
                const go = shown.stage ? STAGE_TAB[shown.stage.key] : null;
                return (
                  <>
                    {/* Whether the SALON is seeing this plan, said out loud.
                        The rule is deliberate — a plan is generated for every
                        tenant, and a shop that bought a booking system must not
                        be handed marketing homework — but it was invisible from
                        this screen, so "why can't my client see it" could only
                        be answered by logging in as the client. */}
                    {!isPast && plan?.weekMeta?.canEdit && (
                      <div style={{
                        ...ui.card, marginBottom: 12, padding: '11px 14px',
                        borderColor: plan.weekMeta.shopSees ? '#22c55e' : '#f59e0b',
                        background: plan.weekMeta.shopSees ? 'rgba(34,197,94,.07)' : 'rgba(245,158,11,.07)',
                      }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                          {plan.weekMeta.shopSees
                            ? T('👁 Tiệm đang thấy kế hoạch này', '👁 The salon can see this plan')
                            : T('🔒 Tiệm chưa thấy kế hoạch này', '🔒 The salon cannot see this plan yet')}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginTop: 3 }}>
                          {plan.weekMeta.shopSees
                            ? T('Tiệm mở "Duyệt bài → Việc của tiệm" là thấy đủ kế hoạch tuần, sửa được từng dòng, tích từng bước, và trao đổi ngay dưới kế hoạch.',
                                'The salon opens "Approve → Your jobs" and sees the whole week — editable line by line, tickable step by step, with the thread underneath.')
                            : T('Kế hoạch được sinh cho mọi tiệm, kể cả tiệm chỉ mua phần đặt lịch — nên màn hình của tiệm chỉ mở khi bên em thật sự bắt đầu làm. Mở nó bằng bất kỳ việc nào: sửa một dòng trong kế hoạch, đặt ưu đãi tuần, gửi một đề xuất quay chụp, hoặc lên lịch một bài.',
                                'A plan is generated for every salon, including ones that only bought booking — so the salon\u2019s screen opens once the team actually starts work. Any of these opens it: edit a line of the plan, set the week\u2019s offer, send a filming suggestion, or schedule a post.')}
                        </div>
                      </div>
                    )}
                    <WeekPlanBoard
                      week={shown}
                      meta={meta}
                      isPast={isPast}
                      vi={vi}
                      salonName={plan?.identity?.label ?? null}
                      salonCity={plan?.region?.label ?? null}
                      currencySign={plan?.currencySign}
                      offer={isPast ? null : plan?.offerForm ?? null}
                      onSaveOffer={async (o) => {
                        try {
                          await apiFetch('/content/offer', { method: 'POST', token, body: o });
                          await load();
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'Không lưu được ưu đãi');
                          throw e;
                        }
                      }}
                      onTick={async (jobId, step, done) => {
                        if (!plan?.weekMeta) return;
                        await apiFetch(`/content/weeks/${encodeURIComponent(plan.weekMeta.weekKey)}/tick`, {
                          method: 'POST', token, body: { jobId, step, done },
                        });
                      }}
                      approving={approving}
                      // The salon's half of the bar: it cannot rewrite the plan,
                      // but it can say yes to it — and an approval written on the
                      // week row is one somebody can still find on the Friday the
                      // budget is questioned.
                      onApprove={!isPast && plan?.weekMeta && !plan.weekMeta.canEdit && !plan.weekMeta.approvedAt ? approveWeek : null}
                      onOpenToday={() => setTab('today')}
                      hasTodayDraft={!!data?.ideas?.length}
                      stageAction={go ? { label: go.label, onGo: () => setTab(go.tab) } : null}
                      onSave={async (patch) => {
                        if (!plan?.weekMeta) return;
                        try {
                          await apiFetch(`/content/weeks/${encodeURIComponent(plan.weekMeta.weekKey)}`, {
                            method: 'PATCH', token, body: patch,
                          });
                          await load();
                          apiFetch<(WeekRow & { en?: WeekRow })[]>('/content/weeks', { token }).then(setWeeksRaw).catch(() => undefined);
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'Không lưu được');
                          throw e;
                        }
                      }}
                    />
                    {/* Trao đổi về đúng tuần này. The address carries the week,
                        so a comment written in September is still attached to
                        September when it is read in October. */}
                    {plan?.weekMeta?.weekKey && (
                      <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                        <ItemComments
                          token={token}
                          subject={`week:${viewWeek ?? plan.weekMeta.weekKey}`}
                          unread={unread.bySubject[`week:${viewWeek ?? plan.weekMeta.weekKey}`] ?? 0}
                          labelVi={vi ? 'Trao đổi về tuần này' : 'Discuss this week'}
                          vi={vi}
                          defaultOpen={focusChat === `week:${viewWeek ?? plan.weekMeta.weekKey}`}
                        />
                      </div>
                    )}
                  </>
                );
              })()}

              {/* ---- the discount decision, straight from the booking book ---- */}
              {plan?.offer && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: 16,
                  borderColor: plan.offer.kind === 'raise-price' ? '#22c55e' : plan.offer.kind === 'hold' ? 'var(--c334155)' : '#6366f1',
                }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    💰 {T('Kéo khách & doanh thu', 'Fill the book')}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: plan.offer.kind === 'raise-price' ? 'var(--ink-good)' : 'var(--ca5b4fc)', marginBottom: 5, lineHeight: 1.45 }}>
                    {plan.offer.headline}
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>{plan.offer.detail}</div>

                  {!!plan.offer.protect?.length && (
                    <div style={{ background: 'var(--c450a0a)', border: '1px solid var(--c991b1b)', borderRadius: 8, padding: '8px 11px', marginTop: 9 }}>
                      <span style={{ fontSize: 12, color: 'var(--cfca5a5)' }}>
                        <b>{T('Không giảm giá', 'Do not discount')}:</b> {plan.offer.protect.join(' · ')} — {T('đang gần kín, giảm là mất lãi', 'nearly full; discounting here just costs margin')}
                      </span>
                    </div>
                  )}

                  {!!plan.quietSlots?.length && (
                    <div style={{ marginTop: 9 }}>
                      <div style={{ fontSize: 12, color: 'var(--c64748b)', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 }}>
                        {T('Khung trống nhất', 'Quietest slots')}
                      </div>
                      {plan.quietSlots.map((q) => (
                        <div key={q.label} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0' }}>
                          <span style={{ fontSize: 13, color: 'var(--ccbd5e1)', flex: '0 0 128px' }}>{q.label}</span>
                          <span style={{ flex: 1, height: 7, background: 'var(--c1e293b)', borderRadius: 4, overflow: 'hidden' }}>
                            <span style={{ display: 'block', height: '100%', width: `${Math.max(3, q.fillIndex)}%`, background: q.fillIndex <= 30 ? '#f59e0b' : '#6366f1' }} />
                          </span>
                          <span style={{ fontSize: 12, color: 'var(--c94a3b8)', flex: '0 0 34px', textAlign: 'right' }}>{q.fillIndex}%</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {!!plan.lapsed?.count && (
                    <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 9, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                      {T(`${plan.lapsed.count} khách lâu chưa quay lại`, `${plan.lapsed.count} customers overdue`)}
                      {plan.lapsed.medianDaysAway ? ` · ${T('trung bình', 'median')} ${plan.lapsed.medianDaysAway} ${T('ngày', 'days')}` : ''}
                    </div>
                  )}
                </div>
              )}
                          </>}
            </>
          )}

          {/* Writing the line the shop will read, with the reference on screen.
              A one-line browser prompt made rewriting feel optional, and what
              reached the salon was the original creator's caption. */}
          {sending && (
            <SendSuggestion
              vi={vi}
              seedTitle={sending.title}
              refUrl={sending.url}
              refThumbUrl={sending.thumbUrl}
              refCount={sending.count}
              refCountKind={sending.source === 'youtube' ? 'views' : sending.source === 'instagram' ? 'likes' : null}
              refPublishedAt={sending.publishedAt}
              sourceUrl={sending.url}
              sourceLabel={sending.via ?? sending.source}
              busy={sendBusy}
              onSend={sendSuggestion}
              onClose={() => setSending(null)}
            />
          )}
          {tab === 'audience' && (
            <>
              {/* First on the tab: "what promotion should we run?" is the
                  question a salon asks, and this is the answer for THIS shop. */}
              {plan?.strategy && <PromoStrategyCard s={plan.strategy} vi={vi} />}
              {/* ---- who the customers actually are ----
                  Read from the salon's own book, because the people in it are
                  the ones who live within the catchment and chose this shop.
                  Nothing here describes a person the platform has not seen. */}
              {plan?.audience && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    🎯 {T('Tệp khách của tiệm', 'Your customer base')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10, fontStyle: 'italic' }}>{plan.audience.basis}</div>

                  {plan.audience.segments.map((sg) => (
                    <div key={sg.key} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{sg.label}</span>
                        <span style={{ fontSize: 13, color: 'var(--ca5b4fc)' }}>{sg.count} {T('người', 'people')} · {sg.sharePct}%</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                        {T('Trung bình', 'Avg')} {money(sg.avgTicketCents)}/{T('lần', 'visit')}
                        {sg.medianGapDays ? ` · ${T('quay lại mỗi', 'returns every')} ~${sg.medianGapDays} ${T('ngày', 'days')}` : ''}
                        {sg.favouriteTime ? ` · ${T('hay đi', 'usually')} ${sg.favouriteTime}` : ''}
                        {sg.topService ? ` · ${sg.topService}` : ''}
                      </div>
                    </div>
                  ))}

                  {!!plan.audience.targets.length && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                        {T('Nên nhắm vào ai trước', 'Aim here first')}
                      </div>
                      {plan.audience.targets.map((t, i) => (
                        <div key={t.segment} style={{
                          padding: '9px 11px', marginBottom: 7, borderRadius: 9,
                          background: 'var(--c1e293b)', border: `1px solid ${i === 0 ? '#6366f1' : 'var(--c334155)'}`,
                        }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: i === 0 ? 'var(--ink-link)' : 'var(--ce2e8f0)' }}>
                            {i + 1}. {t.label}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.5, marginTop: 3 }}>
                            <strong style={{ color: 'var(--ink-good)' }}>{T('Làm', 'Do')}:</strong> {t.action}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 2 }}>{t.why}</div>
                          <div style={{ fontSize: 12, color: 'var(--cfde68a)', marginTop: 3 }}>{t.prize}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ---- the arithmetic that decides a discount ----
                  A break-even is one line of maths nobody does, so the screen
                  does it. Without the commission rate it says so instead of
                  guessing: an assumed margin makes a fake break-even, and a
                  fake break-even looks exactly like a real one. */}
              {/* The shop's own plan (top of this tab) replaces the generic
                  list of plays: the same eight plays for every salon was
                  exactly what the team could not hand to a client. This card
                  stays only for trades the plan does not cover. */}
              {plan?.promo && !plan?.strategy && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: 16,
                  borderColor: plan.promo.proposed?.impossible ? '#ef4444' : 'var(--c334155)',
                }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    🧮 {T('Giảm bao nhiêu thì còn lãi', 'What a discount really costs')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginBottom: 8 }}>{plan.promo.note}</div>

                  {plan.promo.margin.grossMarginPct !== null && (
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)', textTransform: 'uppercase' }}>{T('Biên lãi gộp', 'Gross margin')}</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: plan.promo.margin.source === 'assumed' ? 'var(--ink-warn)' : 'var(--ink-good)' }}>
                          {plan.promo.margin.grossMarginPct}%
                          {plan.promo.margin.source === 'assumed' && (
                            <span style={{ fontSize: 10, marginLeft: 5, padding: '1px 6px', borderRadius: 20, background: 'var(--c451a03)', color: 'var(--cfde68a)', verticalAlign: 'middle' }}>
                              {T('ước tính', 'estimate')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)', textTransform: 'uppercase' }}>{T('Giảm tối đa nên dùng', 'Safe ceiling')}</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ca5b4fc)' }}>{plan.promo.ceiling}%</div>
                      </div>
                    </div>
                  )}

                  {plan.promo.proposed && (
                    <div style={{
                      padding: '9px 11px', borderRadius: 8, marginBottom: 8,
                      background: plan.promo.proposed.impossible ? 'var(--c450a0a)' : 'var(--c1e293b)',
                      border: `1px solid ${plan.promo.proposed.impossible ? 'var(--c991b1b)' : 'var(--c334155)'}`,
                      color: plan.promo.proposed.impossible ? 'var(--cfca5a5)' : 'var(--ccbd5e1)',
                      fontSize: 12, lineHeight: 1.55,
                    }}>
                      {plan.promo.proposed.plain}
                    </div>
                  )}

                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 8 }}>
                    {T('Thử theo thứ tự rẻ nhất trước', 'Cheapest tools first')}: {plan.promo.tryFirst.join(' → ')}
                  </div>

                  {plan.promo.plays.map((pl) => (
                    <div key={pl.key} style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{pl.name}</span>
                        <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 20, background: 'var(--c1e293b)', color: COST_LABEL[pl.cost]?.color }}>
                          {T('chi phí', 'cost')} {COST_LABEL[pl.cost]?.text}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.5, marginTop: 2 }}>{pl.offer}</div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 2 }}>{pl.why}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-warn)', lineHeight: 1.45, marginTop: 2 }}>
                        {T('Tránh khi', 'Avoid when')}: {pl.avoidWhen}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* ---- the neighbourhood ----
                  Census figures per ZIP. Labelled as ZIPs, never as a radius:
                  ZIP boundaries follow postal routes, and calling them a
                  five-mile circle would be a claim nothing here measured.

                  North America only. The source is the US Census, which has no
                  Vietnamese figures at all — so a Hanoi salon read "no area
                  data yet, the system pulls it from the shop's ZIP hourly", a
                  promise that could never come true. Worse, feed it digits and
                  it reported a median household income in US DOLLARS and
                  compared it to the Vietnamese average. A card that cannot be
                  right here does not belong here. */}
              {isNorthAmerica(uiMarket()) && (
              <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                  🗺️ {T('Khu vực quanh tiệm', 'Around the shop')}
                </div>
                {plan?.area?.ok ? (
                  <>
                    {plan.area.lines.map((l, i) => (
                      <div key={i} style={{
                        fontSize: 13, color: i === plan.area!.lines.length - 1 ? 'var(--c64748b)' : 'var(--ccbd5e1)',
                        lineHeight: 1.6, marginBottom: 5, fontStyle: i === plan.area!.lines.length - 1 ? 'italic' : 'normal',
                      }}>{l}</div>
                    ))}
                    <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 6 }}>
                      {T('Nguồn: Cục Thống kê Mỹ, khảo sát ACS 5 năm', 'Source: US Census ACS 5-year')} {plan.area.year ?? ''}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--cfde68a)', lineHeight: 1.6 }}>
                    {plan?.area?.error
                      ?? T('Chưa có số liệu khu vực — hệ thống tự lấy theo ZIP của tiệm, chạy nền mỗi giờ.',
                           'No area data yet — the system pulls it from the shop’s ZIP hourly.')}
                  </div>
                )}
              </div>
              )}
            </>
          )}

          {/* ---- the publishing queue ----
               The plan drafted a week of posts and then asked the owner to open
               Facebook and paste them, which is the step that does not happen.
               This is where a post stops being advice and becomes something
               that goes out on a Tuesday morning while she is doing a fill. */}
          {tab === 'queue' && planView === 'list' && (
            <>

              {/* What the shop sent back — folded away unless something new
                  arrived, because a staff member opening this tab is here to
                  work the queue, and a wall of raw footage above it pushed the
                  queue below the fold. Kept mounted while folded so the count
                  in the heading stays live. Team only: a salon account has no
                  suggestions of its own to read. */}
              {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (() => {
                const open = inboxOpen ?? readyFiles > 0;
                return (
                  <div style={{ marginBottom: 14 }}>
                    <button
                      onClick={() => setInboxOpen(!open)}
                      style={{
                        width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit',
                        padding: '10px 14px', borderRadius: open ? '10px 10px 0 0' : 10, cursor: 'pointer',
                        border: `1px solid ${readyFiles > 0 ? '#22c55e' : 'var(--c334155)'}`, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600,
                      }}
                    >
                      <span style={{ display: 'inline-block', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', fontSize: 11 }}>▶</span>
                      📥 {T('Tiệm đã gửi ảnh/clip', 'Files from the shop')}
                      {readyFiles > 0 && <span style={{ fontSize: 12, padding: '1px 8px', borderRadius: 20, background: 'var(--c14532d)', color: 'var(--cbbf7d0)', border: '1px solid #22c55e' }}>{readyFiles} {T('mới', 'new')}</span>}
                      <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 400, color: 'var(--c64748b)' }}>{open ? T('Thu gọn', 'Collapse') : T('Mở', 'Open')}</span>
                    </button>
                    <div style={{ display: open ? 'block' : 'none' }}>
                      <SuggestionInbox
                        token={token}
                        vi={vi}
                        onCount={setReadyFiles}
                        onMakePost={postFromSuggestion}
                        canDelete={user?.role === 'SUPER_ADMIN' || user?.supportLevel === 'full'}
                      />
                    </div>
                  </div>
                );
              })()}

              <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                {/* ---- one line: where posts go ----
                     Four pills, a tick or a "connect" each. The explanations,
                     the permission check and the TikTok buttons live under
                     "Chi tiết" — and come out by themselves when something
                     is wrong, because that is the only time they are read. */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: 'var(--c64748b)', fontWeight: 600 }}>{T('Đăng lên', 'Publishing to')}</span>
                  {([
                    { icon: '📘', label: queue?.connected?.pageName ?? 'Facebook', ok: Boolean(queue?.connected) && (connScopes == null || connScopes.length === 0), href: '/salon/messenger' },
                    { icon: '📸', label: queue?.connected?.hasInstagram ? `@${queue?.connected?.igUsername}` : 'Instagram', ok: Boolean(queue?.connected?.hasInstagram), href: '/salon/messenger' },
                    { icon: '📍', label: queue?.google?.title ?? 'Google Business', ok: Boolean(queue?.google), href: '/salon/reviews-replies' },
                    { icon: '🎵', label: queue?.tiktok?.displayName ?? 'TikTok', ok: Boolean(queue?.tiktok) && !queue?.tiktok?.needsReconnect, href: null },
                  ] as { icon: string; label: string; ok: boolean; href: string | null }[]).map((c) => (
                    <span
                      key={c.icon}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5, height: 28, padding: '0 10px', borderRadius: 20,
                        fontSize: 12, fontWeight: 600, maxWidth: 220, whiteSpace: 'nowrap',
                        border: `1px ${c.ok ? 'solid' : 'dashed'} var(--c334155)`,
                        color: c.ok ? 'var(--ce2e8f0)' : 'var(--c64748b)', background: c.ok ? 'var(--c0f172a)' : 'transparent',
                      }}
                    >
                      {c.icon}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.label}</span>
                      {c.ok
                        ? <span style={{ color: 'var(--ink-good)' }}>✓</span>
                        : c.href
                          ? <a href={c.href} style={{ color: 'var(--ca5b4fc)', textDecoration: 'none' }}>{T('Kết nối', 'Connect')}</a>
                          : <button onClick={() => setConnOpen(true)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--ca5b4fc)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Kết nối', 'Connect')}</button>}
                    </span>
                  ))}
                  {queue?.autoComments !== undefined && (
                    <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                      💬 {T('Bình luận tự động', 'Auto-comments')}: <b style={{ color: queue?.autoComments?.settings.enabled ? 'var(--ink-good)' : 'var(--c94a3b8)' }}>{queue?.autoComments?.settings.enabled ? T('Bật', 'On') : T('Tắt', 'Off')}</b>
                    </span>
                  )}
                  <span style={{ flex: 1 }} />
                  {/* Team only: the client's plan link (month view, approve / ask for a change). */}
                  {/* On the calendar it sits over the month itself (below). */}
                  {view !== 'calendar' && (Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                    <PlanLinkButton token={token} vi={vi} />
                  )}
                  <button
                    onClick={() => setConnOpen(!(connOpen || !connHealthy))}
                    disabled={!connHealthy}
                    title={connHealthy ? undefined : T('Có việc cần xử lý — chi tiết luôn mở', 'Something needs a hand — details stay open')}
                    style={{
                      minHeight: 30, padding: '0 11px', borderRadius: 8, fontFamily: 'inherit',
                      border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, cursor: connHealthy ? 'pointer' : 'default',
                      opacity: connHealthy ? 1 : 0.6,
                    }}
                  >
                    {(connOpen || !connHealthy) ? `▾ ${T('Thu gọn', 'Less')}` : `▸ ${T('Chi tiết', 'Details')}`}
                  </button>
                </div>

                {(connOpen || !connHealthy) && (<div style={{ marginTop: 10 }}>
                {queue?.connected ? (
                  <>
                    <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55 }}>
                      {T('Đăng lên', 'Publishing to')}{' '}
                      <b style={{ color: 'var(--ce2e8f0)' }}>{queue.connected.pageName ?? T('Trang Facebook của tiệm', 'your Page')}</b>
                      {queue.connected.hasInstagram
                        ? <> {T('và Instagram', 'and Instagram')} <b style={{ color: 'var(--ce2e8f0)' }}>@{queue.connected.igUsername}</b></>
                        : <> · {T('Trang này chưa liên kết Instagram', 'no Instagram linked to this Page')}</>}
                    </div>

                    {/* ---- can this connection publish at all? ----
                        Asked of Meta before anything is attempted. Without it
                        the only way to find out whether a reconnect worked is to
                        publish and read a Graph error about Facebook Groups. */}
                    {queue.connected.missingScopes === null ? null
                      : queue.connected.missingScopes.length === 0 ? (
                        <div style={{ fontSize: 12, color: 'var(--ink-good)', marginTop: 6 }}>
                          ✓ {T('Kết nối có đủ quyền đăng bài.', 'This connection can publish.')}
                        </div>
                      ) : (
                        <div style={{
                          marginTop: 9, padding: '10px 12px', borderRadius: 9,
                          background: 'var(--c451a03)', border: '1px solid #f59e0b',
                        }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cfde68a)', marginBottom: 4 }}>
                            {T('Kết nối hiện tại chưa có quyền đăng bài', 'This connection cannot publish yet')}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.6 }}>
                            {T('Thiếu', 'Missing')}: <code>{queue.connected.missingScopes.join(', ')}</code>.{' '}
                            {/* The cause decides the sentence. "Reconnect" is only
                                said when reconnecting can work — a fix message that
                                cannot work is how fix messages stop being believed. */}
                            {queue.connected.publishGap?.cause === 'not-offered' ? T(
                              'Lần kết nối gần nhất, bên em có xin quyền này nhưng Facebook KHÔNG hiện ô đó trong hộp thoại. Đây là chuyện phía ứng dụng Lumio với Meta (quyền chưa được Meta duyệt ở mức Advanced Access), không phải do tick thiếu — kết nối lại sẽ không sửa được. Bên em sẽ xử lý với Meta.',
                              'On the last connect we asked for this permission and Facebook did NOT show it in the dialog. That is between the Lumio app and Meta (the permission lacks Advanced Access), not a missed tick — reconnecting will not fix it. Lumio will take it up with Meta.')
                            : queue.connected.publishGap?.cause === 'not-requested' ? T(
                              'Ứng dụng Lumio hiện chưa xin quyền đăng bài khi kết nối. Kết nối lại chưa sửa được — bên em cần bật quyền này phía Lumio trước.',
                              'The Lumio app is not currently requesting the publishing permission at connect time. Reconnecting will not fix it yet — Lumio has to switch it on first.')
                            : queue.connected.publishGap?.cause === 'declined' ? T(
                              'Lần kết nối gần nhất ô này đã bị bỏ tick. Kết nối lại Trang và tick tất cả các ô Facebook hỏi — lần này sẽ được.',
                              'This box was unticked on the last connect. Reconnect the Page and tick every box Facebook asks about — it will work this time.')
                            : queue.connected.publishGap?.cause === 'stale' ? T(
                              'Facebook đã cấp quyền này nhưng token đang lưu là bản cũ. Kết nối lại Trang một lần nữa để lấy token mới.',
                              'Facebook granted this, but the stored token predates it. Reconnect the Page once more to pick up the new token.')
                            : T('Token của Trang chỉ mang những quyền được cấp đúng lúc kết nối. Kết nối lại Trang và tick tất cả các ô Facebook hỏi.',
                                'A Page token only carries the permissions granted when it was issued. Reconnect the Page and tick every box Facebook asks about.')}
                          </div>
                          {queue.connected.publishGap?.reconnectHelps !== false && (
                            <a
                              href="/salon/messenger"
                              style={{
                                display: 'inline-block', marginTop: 9, padding: '9px 15px', borderRadius: 9,
                                background: '#f59e0b', color: '#451a03', fontSize: 13, fontWeight: 600, textDecoration: 'none',
                              }}
                            >
                              {T('Kết nối lại Trang Facebook →', 'Reconnect the Page →')}
                            </a>
                          )}
                        </div>
                      )}
                  </>
                ) : (
                  <div style={{
                    fontSize: 12, lineHeight: 1.55, padding: '9px 11px', borderRadius: 8,
                    background: 'var(--c451a03)', border: '1px solid #f59e0b', color: 'var(--cfde68a)',
                  }}>
                    {T('Tiệm chưa kết nối Trang Facebook. Vào Cài đặt → Messenger để kết nối, rồi quay lại đây.',
                       'No Facebook Page connected yet. Connect one in Settings → Messenger, then come back.')}
                  </div>
                )}

                {/* ---- Google Business Profile ----
                     Rides the grant the reviews screen holds, so there is
                     nothing new to connect: a shop that answers Google reviews
                     through Lumio can post to Maps from the same calendar. */}
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginTop: 8 }}>
                  📍 Google Business:{' '}
                  {queue?.google ? (
                    <>
                      <b style={{ color: 'var(--ce2e8f0)' }}>{queue.google.title ?? T('địa điểm đã chọn', 'chosen location')}</b>
                      {' · '}{T('bài chọn "Google Business" sẽ lên mục Cập nhật trên Google Maps đúng giờ đã hẹn.', 'posts marked "Google Business" go to the Updates tab on Google Maps at the set time.')}
                    </>
                  ) : (
                    <>
                      {T('chưa kết nối.', 'not connected.')}{' '}
                      <a href="/salon/reviews-replies" style={{ color: 'var(--ca5b4fc)' }}>
                        {T('Kết nối ở mục Trả lời đánh giá Google →', 'Connect under Google review replies →')}
                      </a>
                    </>
                  )}
                </div>

                {/* ---- TikTok ----
                     The client authorises once from their own phone; Lumio
                     holds the token. Nobody logs into the client's TikTok
                     from an agency laptop again — which is what gets those
                     accounts locked. Owner-only buttons: STAFF have no
                     /tiktok routes. */}
                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>
                    🎵 TikTok:{' '}
                    {queue?.tiktok ? (
                      <>
                        <b style={{ color: 'var(--ce2e8f0)' }}>{queue.tiktok.displayName ?? T('đã kết nối', 'connected')}</b>
                        {queue.tiktok.needsReconnect
                          ? <span style={{ color: 'var(--cfde68a)' }}> · {T('quyền đã hết hạn (1 năm) — kết nối lại', 'permission expired (1 year) — reconnect')}</span>
                          : queue.tiktok.creator && queue.tiktok.creator.privacyOptions.length === 1 && queue.tiktok.creator.privacyOptions[0] === 'SELF_ONLY'
                            ? <span style={{ color: 'var(--cfde68a)' }}> · {T('app chưa được TikTok duyệt: bài chỉ đăng riêng tư (Chỉ mình tôi) cho tới khi duyệt xong', 'app not yet audited by TikTok: posts go out private (Only me) until the audit passes')}</span>
                            : <span> · {T('bài chọn "TikTok" tự đăng đúng giờ, không ai cần đăng nhập tài khoản của tiệm.', 'posts marked "TikTok" go out on time; nobody logs into the shop’s account.')}</span>}
                      </>
                    ) : T('chưa kết nối.', 'not connected.')}
                  </span>
                  {(user?.role === 'SALON_ADMIN' || user?.role === 'SUPER_ADMIN' || Boolean(user?.supportSession)) && (
                    queue?.tiktok ? (
                      <>
                        {queue.tiktok.needsReconnect && (
                          <button onClick={() => tiktokConnect(false)} disabled={ttBusy} style={{ padding: '4px 10px', borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                            {T('Kết nối lại TikTok', 'Reconnect TikTok')}
                          </button>
                        )}
                        <button onClick={() => tiktokConnect(true)} disabled={ttBusy} style={{ padding: '4px 10px', borderRadius: 7, fontSize: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontFamily: 'inherit' }}>
                          {T('Ngắt', 'Disconnect')}
                        </button>
                      </>
                    ) : (
                      <button onClick={() => tiktokConnect(false)} disabled={ttBusy} style={{ padding: '4px 10px', borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                        {ttBusy ? T('Đang mở TikTok…', 'Opening TikTok…') : T('Kết nối TikTok →', 'Connect TikTok →')}
                      </button>
                    )
                  )}
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  <a href="/salon/channels" style={{ color: 'var(--ca5b4fc)' }}>{T('Quản lý tất cả kết nối kênh (Facebook · Instagram · Google · TikTok · Zalo · Website) →', 'Manage every channel connection (Facebook · Instagram · Google · TikTok · Zalo · Website) →')}</a>
                </div>
                {!queue?.tiktok && (
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 3, lineHeight: 1.5 }}>
                    {T('Cách làm: bấm "Kết nối TikTok" trên máy/điện thoại của CHỦ tài khoản (hoặc gửi link màn hình này cho họ) → đăng nhập TikTok → Cho phép. Nhân viên không bao giờ cần mật khẩu TikTok của khách.',
                       'How: press "Connect TikTok" on the account OWNER’s device (or send them this screen) → sign in to TikTok → Allow. Staff never need the client’s TikTok password.')}
                  </div>
                )}
                </div>)}
              </div>

              {postNote && !(postDraft && composerOpen) && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: '11px 14px', borderColor: '#22c55e',
                  fontSize: 13, color: 'var(--c86efac)', lineHeight: 1.55, display: 'flex', gap: 10, alignItems: 'flex-start',
                }}><span style={{ flex: 1 }}>⤓ {postNote}</span><button type="button" onClick={() => setPostNote(null)} style={{ border: 0, background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button></div>
              )}
              {postErr && !(postDraft && composerOpen) && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: '11px 14px', borderColor: '#ef4444',
                  fontSize: 13, color: 'var(--cfca5a5)', lineHeight: 1.55, whiteSpace: 'pre-line', wordBreak: 'break-word',
                }}>{postErr}</div>
              )}

              {/* ---- what the client is waiting on ----
                   Above the composer and above the calendar, because it is the
                   only thing on this screen with a person on the other end of
                   it. A red square somewhere in a month grid is easy to scroll
                   past; a list at the top with the words they typed is not. */}
              {(() => {
                const held = (queue?.posts ?? []).filter((p) => p.held);
                if (!held.length) return null;
                const isTeam = Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN';
                return (
                  <div style={{
                    ...ui.card, marginBottom: 14, padding: 14,
                    borderColor: '#ef4444', background: 'var(--c450a0a)',
                  }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cfecaca)', marginBottom: 3 }}>
                      🔴 {held.length} {T('bài khách đang yêu cầu sửa', held.length === 1 ? 'post the client asked to change' : 'posts the client asked to change')}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--cfca5a5)', lineHeight: 1.55, marginBottom: 9 }}>
                      {T('Những bài này DỪNG lại, không tự đăng. Sửa xong bấm "Đã sửa xong — gửi tiệm duyệt lại": tiệm nhận thông báo và duyệt lại, bài mới đăng. Trả lời khách thôi thì bài vẫn đỏ — trả lời không phải là đã sửa.',
                         'These posts are STOPPED — they will not publish. When fixed, press “Fixed — send back for approval”: the shop is notified and approves again. Replying alone leaves them red: a reply is not a fix.')}
                    </div>
                    {held.map((p) => (
                      <div key={p.id} style={{
                        padding: '9px 11px', borderRadius: 9, marginBottom: 7,
                        background: 'var(--c0f172a)', border: '1px solid #7f1d1d',
                      }}>
                        <div style={{ fontSize: 12, color: 'var(--cfca5a5)', marginBottom: 3 }}>
                          {fmtInTz(new Date(p.scheduledAt), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          {p.held?.by ? ` · ${p.held.by}` : ''}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--ce2e8f0)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                          {p.held?.note
                            ? `“${p.held.note}”`
                            : T('Khách có yêu cầu trên bài này — mở phần trao đổi để xem.',
                                'The client wrote on this post — open the conversation to read it.')}
                        </div>
                        <div style={{ display: 'flex', gap: 7, marginTop: 8, flexWrap: 'wrap' }}>
                          <button
                            onClick={() => editPost(p.id)}
                            style={{
                              minHeight: 34, padding: '7px 12px', borderRadius: 8, cursor: 'pointer',
                              border: '1px solid var(--c475569)', background: 'transparent',
                              color: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 600,
                            }}
                          >
                            ✎ {T('Mở bài để sửa', 'Open the post')}
                          </button>
                          {isTeam && (
                            <button
                              onClick={() => clearHold(p.id)}
                              disabled={queueBusy}
                              style={{
                                minHeight: 34, padding: '7px 12px', borderRadius: 8,
                                cursor: queueBusy ? 'not-allowed' : 'pointer', border: 'none',
                                background: '#22c55e', color: '#052e16', fontSize: 12, fontWeight: 600,
                              }}
                            >
                              ✓ {T('Đã sửa xong — gửi tiệm duyệt lại', 'Fixed — send back for approval')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {!(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                      <div style={{ fontSize: 12, color: 'var(--cfca5a5)', lineHeight: 1.5 }}>
                        {T('Đội Lumio sẽ xử lý và đóng yêu cầu này.', 'The Lumio team closes these off.')}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ---- the composer ---- */}
              {postDraft && (() => {
              const kit = queue?.postKit;
              const check = kit ? checkPost(postDraft.message, kit.shop) : { findings: [], unchecked: [] };
              const ttGate = tiktokGate(postDraft, queue?.tiktok ?? null, ttClip && ttClip.url === postDraft.media.find((m) => m.kind === 'video')?.url ? ttClip.sec : null, vi, ttPol);
              const flagged = postDraft.media.filter((m) => mediaGuards[m.url] && !mediaGuards[m.url].ok);
              const blocked = (check.findings.length > 0 && !contactOverride) || ttGate.length > 0 || flagged.length > 0;
              const staffView = Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN';
              const recentPics = (queue?.posts ?? [])
                .filter((p) => p.id !== postDraft.id && (p.status === 'posted' || p.status === 'scheduled'))
                .flatMap((p) => p.media.map((m) => (m.kind === 'image' ? m.url : m.poster)).filter((u): u is string => Boolean(u)))
                .filter((u) => !postDraft.media.some((m) => m.url === u))
                // rt278: a posted photo's hosted copy is swept a month after it
                // went out (SuggestionsService.sweepStaged — the original stays
                // on Drive), so old addresses 404. Skip the ones that failed to
                // load and let the next photo take the place.
                .filter((u) => !deadPics.has(u))
                .slice(0, 6);
              return (
                /* A POPUP over the calendar, not a card above it. The person
                   picked a day on the calendar and wants the calendar back when
                   they are done; a card pushed the calendar below a very tall
                   form. "Thu gọn" docks it bottom-right with the draft intact,
                   so nothing is lost by going to look at the month. On a phone
                   it is the whole screen. Above the shell's bars (≤60), below
                   its drawer (70). */
                <div
                  style={composerOpen ? {
                    position: 'fixed', inset: 0, zIndex: 65, background: 'rgba(2,6,23,.62)',
                    display: 'flex', alignItems: isMobile ? 'stretch' : 'center', justifyContent: 'center',
                    padding: isMobile ? 0 : 24,
                  } : {
                    position: 'fixed', right: 16, bottom: isMobile ? 72 : 16, zIndex: 65, width: isMobile ? 'calc(100vw - 32px)' : 420,
                  }}
                  onMouseDown={(e) => { if (composerOpen && e.target === e.currentTarget) setComposerOpen(false); }}
                >
                <div style={{
                  ...ui.card, padding: 16, borderColor: '#6366f1', position: 'relative',
                  width: composerOpen ? 'min(1180px, 100%)' : '100%',
                  maxHeight: composerOpen ? (isMobile ? '100%' : 'calc(100vh - 48px)') : '60vh',
                  height: composerOpen && isMobile ? '100%' : undefined,
                  overflowY: 'auto', borderRadius: composerOpen && isMobile ? 0 : 14,
                  boxShadow: '0 30px 80px rgba(0,0,0,.45)',
                }}>
                  {/* Which salon this post is for, in that salon's own colour.
                      The line used to be small grey text among other small grey
                      text, which is nothing to somebody with eight tabs open —
                      and eight tabs open is exactly the situation that puts one
                      shop's phone number on another shop's post. */}
                  {/* Sticky, so the way out is never a scroll away. The editor
                      is tall by nature — caption, four channels, ten media rows,
                      the team's step — and somebody who opened it from the
                      calendar wants the calendar back, not a trip to the bottom
                      of a form to find the button that gives it back. */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '11px 16px', borderRadius: composerOpen ? '12px 12px 0 0' : '10px 10px 0 0',
                    background: 'var(--c0f172a)', border: '1px solid #6366f1', borderLeft: '4px solid #6366f1',
                    position: 'sticky', top: -16, zIndex: 5, margin: composerOpen ? '-16px -16px 12px' : '-16px -16px 0',
                  }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ce2e8f0)', minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {postDraft.id ? T('Sửa bài · ', 'Edit post · ') : T('Bài mới · ', 'New post · ')}
                      <span style={{ color: 'var(--ca5b4fc)' }}>{kit?.shop.name ?? queue?.connected?.pageName ?? '—'}</span>
                    </span>
                    {kit?.shop.city && !isMobile && (
                      <span style={{ fontSize: 12, color: 'var(--c64748b)', fontFamily: 'ui-monospace, Menlo, monospace', whiteSpace: 'nowrap' }}>
                        {kit.shop.city}{kit.shop.instagram ? ` · @${kit.shop.instagram}` : ''}
                      </span>
                    )}
                    <button
                      onClick={() => setComposerOpen((v) => !v)}
                      title={composerOpen ? T('Thu gọn — vẫn giữ nguyên bài đang sửa', 'Collapse — keeps what you are editing') : T('Mở ra để sửa tiếp', 'Open it again')}
                      style={{
                        flexShrink: 0, minHeight: 30, padding: '0 11px', borderRadius: 8, cursor: 'pointer',
                        border: '1px solid var(--c475569)', background: 'transparent',
                        color: 'var(--c94a3b8)', fontSize: 12, fontFamily: 'inherit',
                      }}
                    >
                      {composerOpen ? `▾ ${T('Thu gọn', 'Collapse')}` : `▸ ${T('Mở ra', 'Open')}`}
                    </button>
                    <button
                      onClick={() => { setPostDraft(null); setPostErr(null); setContactOverride(false); }}
                      title={T('Đóng — bỏ những thay đổi chưa lưu', 'Close — drops unsaved changes')}
                      style={{
                        flexShrink: 0, width: 30, height: 30, borderRadius: 8, cursor: 'pointer',
                        border: '1px solid var(--c334155)', background: 'transparent',
                        color: 'var(--c64748b)', fontSize: 14, lineHeight: 1, fontFamily: 'inherit',
                      }}
                    >✕</button>
                  </div>

                  {/* Folded: one line saying what is still open, so nobody
                      forgets a half-written post sitting under the calendar. */}
                  {postErr && composerOpen && (
                    <div style={{
                      marginBottom: 12, padding: '10px 12px', borderRadius: 9, border: '1px solid #ef4444',
                      background: 'var(--c0f172a)', fontSize: 13, color: 'var(--cfca5a5)', lineHeight: 1.55,
                    }}>
                      {postErr}
                      {failedVideo && failedVideo.of === draftKey(user?.tenantId, postDraft.id) && (
                        <div style={{ marginTop: 8 }}>
                          <button type="button" disabled={videoPct !== null} onClick={() => void uploadVideo(failedVideo.file, true)} style={{
                            fontFamily: 'inherit', minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid #6366f1', background: 'transparent', color: 'var(--ca5b4fc)', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                          }}>{T(`Gửi lại "${failedVideo.file.name}"`, `Send "${failedVideo.file.name}" again`)}</button>
                        </div>
                      )}
                    </div>
                  )}

                  {!composerOpen && (
                    <div
                      onClick={() => setComposerOpen(true)}
                      style={{
                        marginTop: 8, padding: '8px 11px', borderRadius: 9, cursor: 'pointer',
                        background: 'var(--c0f172a)', border: '1px dashed var(--c334155)',
                        fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}
                    >
                      {postDraft.channels.length > 0 && (
                        <b style={{ color: 'var(--ce2e8f0)' }}>{postDraft.channels.map((c) => CHANNEL_NAME[c]).join(' + ')} · </b>
                      )}
                      {postDraft.media.length > 0 && `🖼 ${postDraft.media.length} · `}
                      {postDraft.message.trim().slice(0, 90) || T('(chưa có caption)', '(no caption yet)')}
                    </div>
                  )}

                  {composerOpen && (<>
                  {/* rt683: a new post can be handed to the machine from here — the one place staff open to make a post */}
                  {canEditPlan && !postDraft.id && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14, padding: '10px 14px', borderRadius: 10, border: '1px solid #6366f1', background: 'rgba(99,102,241,.10)' }}>
                      <div style={{ flex: '1 1 260px', minWidth: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--cf1f5f9)' }}>
                        <b>{T('Không muốn tự làm?', 'Rather not make it by hand?')}</b>{' '}
                        {T('Máy viết content, lấy ảnh/clip trong kho (hoặc file anh/chị chọn) và thiết kế. Anh/chị xem, sửa rồi duyệt lịch đăng.', 'The machine writes it, takes photos or clips from the library (or the ones you pick) and designs it. You review, edit and approve.')}
                      </div>
                      <button type="button" onClick={() => askMachineFor(postDraft.at.slice(0, 10))}
                        style={{ minHeight: 44, padding: '0 18px', borderRadius: 10, border: '1px solid #6366f1', background: '#6366f1', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
                        {T('Máy tự làm bài ngày ', 'Machine makes the post for ')}{postDraft.at.slice(8, 10)}/{postDraft.at.slice(5, 7)}
                      </button>
                    </div>
                  )}
                  {/* Two columns: the post itself on the left, where and when it goes
                      on the right. Everything channel-specific or team-only folds under
                      "Nâng cao" unless that channel is picked or the post already exists. */}
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) 360px', gap: isMobile ? 14 : 24, alignItems: 'start' }}>
                  <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 2 }}>{T('Đăng lên', 'Publish to')}</div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, marginBottom: 12 }}>
                    {(['facebook', 'instagram', 'google', 'tiktok'] as const).map((c) => {
                      const on = postDraft.channels.includes(c);
                      const absent = c === 'google' ? !queue?.google : c === 'tiktok' ? !queue?.tiktok : c === 'instagram' ? queue?.connected ? !queue.connected.hasInstagram : false : false;
                      return (
                        <button
                          key={c}
                          onClick={() => setPostDraft({
                            ...postDraft,
                            channels: on ? postDraft.channels.filter((x) => x !== c) : [...postDraft.channels, c],
                          })}
                          title={absent ? T('Chưa kết nối', 'Not connected') : undefined}
                          style={{
                            minHeight: 40, padding: '9px 15px', borderRadius: 9, cursor: 'pointer', fontSize: 14, fontWeight: 600,
                            border: `1px ${absent && !on ? 'dashed' : 'solid'} ${on ? '#6366f1' : 'var(--c334155)'}`,
                            background: on ? '#6366f1' : 'transparent',
                            color: on ? '#fff' : absent ? 'var(--c64748b)' : 'var(--c94a3b8)',
                          }}
                        >
                          {c === 'google' ? '📍 ' : c === 'tiktok' ? '🎵 ' : ''}{CHANNEL_NAME[c]}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 6 }}>{T('Nội dung', 'Caption')}</div>
                  <textarea
                    ref={captionRef}
                    value={postDraft.message}
                    onChange={(e) => setPostDraft({ ...postDraft, message: e.target.value })}
                    rows={9}
                    placeholder={T('Nội dung bài đăng…', 'What the post says…')}
                    style={{
                      width: '100%', padding: '12px 13px', borderRadius: 9, fontSize: 14, lineHeight: 1.7,
                      // The salon's own text, in the salon's own typeface. The
                      // browser default for a textarea is monospace, which made
                      // a caption look like a config file.
                      fontFamily: 'inherit',
                      border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                      resize: 'vertical', boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 5, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, color: 'var(--c64748b)' }}>
                      {postDraft.message.length} {T('ký tự', 'characters')}
                      {postDraft.channels.includes('instagram') && ` · ${T('Instagram tối đa 2.200', 'Instagram max 2,200')}`}
                      {postDraft.channels.includes('google') && ` · ${T('Google Business tối đa 1.500', 'Google Business max 1,500')}`}
                    </span>
                    {/* Deleting the block by accident is one keystroke; putting
                        it back by hand is where the wrong address comes from. */}
                    {kit?.starter && !hasFooter(postDraft.message, kit.contactBlock) && kit.contactBlock && (
                      <button
                        onClick={() => setPostDraft({ ...postDraft, message: swapFooter(postDraft.message, kit.starter, kit.contactBlock, kit.starter) })}
                        style={{
                          background: 'transparent', border: '1px solid var(--c334155)', color: 'var(--ca5b4fc)',
                          borderRadius: 7, padding: '3px 9px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                        }}
                      >＋ {T('Chèn lại thông tin tiệm', 'Re-insert shop details')}</button>
                    )}
                    {kit && (
                      <button
                        onClick={() => setFooterDraft(footerDraft === null ? (kit.custom ? kit.contactBlock : kit.starter.trim()) : null)}
                        title={T('Sửa phần chân bài (địa chỉ, SĐT, hashtag) và lưu làm mẫu cho tiệm', 'Edit the footer (address, phone, hashtags) and save it as this shop’s template')}
                        style={{
                          background: 'transparent', border: `1px solid ${footerDraft !== null ? '#6366f1' : 'var(--c334155)'}`, color: footerDraft !== null ? 'var(--ink-link)' : 'var(--c94a3b8)',
                          borderRadius: 7, padding: '3px 9px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                        }}
                      >✎ {T('Chân bài', 'Footer')}{kit.custom ? ` · ${T('mẫu riêng', 'custom')}` : ''}</button>
                    )}
                  </div>

                  {/* ---- the footer, as a template ----
                       The block under every post used to be built and only
                       built: right for a shop that never thinks about it,
                       wrong for one that wants "Walk-ins welcome" above the
                       address or its own hashtags. Edited here once, saved
                       for the shop; every new post opens with it. */}
                  {footerDraft !== null && kit && (
                    <div style={{ marginTop: 8, padding: 10, borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)' }}>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 6, lineHeight: 1.5 }}>
                        {T('Mẫu chân bài của tiệm — dòng địa chỉ, SĐT, Instagram, web và hashtag. Lưu một lần, bài mới nào cũng mở sẵn với mẫu này. SĐT/handle lạ vẫn bị hệ thống chặn như thường.',
                           'The shop’s footer template — address, phone, Instagram, site and hashtags. Save once; every new post opens with it. A foreign phone or handle is still caught.')}
                      </div>
                      <textarea
                        value={footerDraft}
                        onChange={(e) => setFooterDraft(e.target.value)}
                        rows={7}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 8, fontSize: 13, lineHeight: 1.6, fontFamily: 'inherit', border: '1px solid var(--c334155)', background: 'var(--c111827)', color: 'var(--ce2e8f0)', resize: 'vertical' }}
                      />
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
                        <button
                          disabled={footerBusy || !footerDraft.trim()}
                          onClick={() => saveFooter(footerDraft)}
                          style={{ ...ui.primaryBtn, minHeight: 34, padding: '0 14px', fontSize: 12, opacity: footerBusy || !footerDraft.trim() ? .6 : 1 }}
                        >💾 {T('Lưu làm mẫu cho tiệm', 'Save as the shop’s template')}</button>
                        <button
                          onClick={() => {
                            const oldFooter = kit.custom ? kit.contactBlock : kit.starter;
                            setPostDraft({ ...postDraft, message: swapFooter(postDraft.message, oldFooter, kit.contactBlock, footerDraft) });
                            setFooterDraft(null);
                          }}
                          style={{ minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ca5b4fc)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}
                        >↧ {T('Chỉ dùng cho bài này', 'Use on this post only')}</button>
                        {kit.custom && (
                          <button
                            disabled={footerBusy}
                            onClick={() => saveFooter('')}
                            style={{ minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}
                          >↺ {T('Về mặc định (tự dựng)', 'Back to the built footer')}</button>
                        )}
                        <button onClick={() => setFooterDraft(null)} style={{ marginLeft: 'auto', minHeight: 34, padding: '0 10px', borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--c64748b)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>{T('Đóng', 'Close')}</button>
                      </div>
                    </div>
                  )}

                  {/* ---- media, in the order they will appear ----
                       Order is the whole feature for a carousel: item one is
                       the thumbnail in the feed AND the square on the profile
                       grid, and it is the only one most people ever see. */}
                  <div style={{ marginTop: 13 }}>
                    <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 5 }}>
                      {T('Ảnh & video (link https công khai)', 'Photos & video (public https links)')}
                      {postDraft.channels.includes('instagram') && ` — ${T('Instagram bắt buộc có ít nhất 1', 'Instagram needs at least one')}`}
                      {postDraft.channels.includes('google') && ` — ${T('Google Business: Google không cho gắn video vào bài qua hệ thống — bài lên kèm chữ + ảnh bìa cắt từ video, còn video được thêm vào mục Ảnh & video của hồ sơ', 'Google Business: Google does not let apps attach a video to a post — the post goes out with the text and a cover frame from the video, and the video is added to the profile\u2019s Photos & videos')}`}
                      {postDraft.channels.includes('tiktok') && ` — ${T('TikTok cần 1 video .mp4', 'TikTok needs one .mp4 video')}`}
                    </div>

                    {/* Which salon these files go to — big, before anything is
                        picked — with the photos this salon already posted, so
                        a picture from another shop stands out by eye. */}
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                      padding: '9px 12px', marginBottom: 8, borderRadius: 10,
                      background: 'var(--c0f172a)', border: '1px solid #6366f1', borderLeft: '5px solid #6366f1',
                    }}>
                      <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Đang tải ảnh / video cho tiệm', 'Uploading photos / video for')}</div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ce2e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {kit?.shop.name ?? queue?.connected?.pageName ?? '—'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                          {recentPics.length ? T('Ảnh tiệm đã đăng — đối chiếu trước khi tải:', 'This salon’s recent photos — compare before uploading:') : T('Kiểm tra đúng file của tiệm này trước khi tải.', 'Make sure the files belong to this salon.')}
                        </div>
                      </div>
                      {recentPics.length > 0 && (
                        <div style={{ display: 'flex', gap: 5 }}>
                          {recentPics.map((u) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={u} src={u} alt="" loading="lazy" onError={() => setDeadPics((d) => new Set(d).add(u))} style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 7, border: '1px solid var(--c334155)' }} />
                          ))}
                        </div>
                      )}
                    </div>

                    {flagged.length > 0 && (
                      <div role="alert" style={{ margin: '0 0 8px', padding: '10px 12px', borderRadius: 10, background: 'rgba(239,68,68,.12)', border: '1px solid #ef4444' }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink-bad)', marginBottom: 6 }}>
                          ⚠️ {T(`Có ${flagged.length} file có thể KHÔNG phải của tiệm ${kit?.shop.name ?? 'này'}`, `${flagged.length} file(s) may NOT belong to ${kit?.shop.name ?? 'this salon'}`)}
                        </div>
                        {flagged.map((m) => (
                          <div key={m.url} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '7px 0', borderTop: '1px solid rgba(239,68,68,.25)' }}>
                            {m.kind === 'image' || m.poster
                              // eslint-disable-next-line @next/next/no-img-element
                              ? <img src={m.kind === 'image' ? m.url : m.poster} alt="" style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 7, flexShrink: 0 }} />
                              : <div style={{ width: 54, height: 54, borderRadius: 7, background: 'var(--c1e293b)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>🎬</div>}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              {guardLines(mediaGuards[m.url].g, vi, staffView).map((line, i) => (
                                <div key={i} style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.5 }}>• {line}</div>
                              ))}
                              <div style={{ display: 'flex', gap: 7, marginTop: 6, flexWrap: 'wrap' }}>
                                <button
                                  onClick={() => {
                                    setPostDraft((d) => (d ? { ...d, media: d.media.filter((x) => x.url !== m.url) } : d));
                                    setMediaGuards((g) => { const n = { ...g }; delete n[m.url]; return n; });
                                  }}
                                  style={{ minHeight: 32, padding: '0 12px', borderRadius: 8, border: 'none', background: '#ef4444', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                                >🗑 {T('Bỏ file này', 'Remove this file')}</button>
                                <button
                                  onClick={() => {
                                    setMediaGuards((g) => ({ ...g, [m.url]: { ...g[m.url], ok: true } }));
                                    void apiFetch('/uploads/guard/ack', { method: 'POST', token, body: { sha256: mediaGuards[m.url].g.sha256 } }).catch(() => undefined);
                                  }}
                                  style={{ minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}
                                >✓ {T(`Đúng là của ${kit?.shop.name ?? 'tiệm này'} — giữ lại`, `It IS ${kit?.shop.name ?? 'this salon'}’s — keep it`)}</button>
                              </div>
                            </div>
                          </div>
                        ))}
                        <div style={{ fontSize: 12, color: 'var(--ink-bad)', marginTop: 4 }}>
                          {T('Chưa xử lý xong thì chưa lên lịch / đăng được bài (lưu nháp vẫn được).', 'The post cannot be scheduled or published until these are resolved (saving a draft still works).')}
                        </div>
                      </div>
                    )}

                    <MediaList
                      media={postDraft.media}
                      onChange={(m) => setPostDraft({ ...postDraft, media: m })}
                      vi={vi}
                    />

                    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: postDraft.media.length ? 4 : 0 }}>
                      <input
                        ref={mediaInputRef}
                        value={mediaInput}
                        onChange={(e) => setMediaInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          addMedia();
                        }}
                        placeholder="https://…"
                        style={{
                          flex: '1 1 200px', minHeight: 42, padding: '10px 12px', borderRadius: 9, fontSize: 14,
                          border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                        }}
                      />
                      <button
                        onClick={addMedia}
                        disabled={postDraft.media.length >= POST_MEDIA_MAX || driveJob !== null}
                        style={{
                          minHeight: 42, padding: '0 16px', borderRadius: 9, fontSize: 14, fontWeight: 600,
                          cursor: postDraft.media.length >= POST_MEDIA_MAX ? 'not-allowed' : 'pointer', border: '1px solid var(--c475569)',
                          background: 'transparent', color: postDraft.media.length >= POST_MEDIA_MAX ? 'var(--c64748b)' : 'var(--ca5b4fc)',
                        }}
                      >
                        {driveJob
                          ? (driveJob.pct !== null ? T(`Đang lấy từ Drive ${driveJob.pct}%…`, `Fetching from Drive ${driveJob.pct}%…`) : T(`Đang lấy từ Drive… ${driveJob.loadedMb} MB`, `Fetching from Drive… ${driveJob.loadedMb} MB`))
                          : `+ ${T('Thêm link', 'Add link')}`}
                      </button>
                      {/* The way out of the link problem entirely.
                          Asking a salon for a "public https link to the file"
                          is asking them to understand hosting; the answer they
                          reach for is a Google Drive share link, which is a web
                          page and can never work. Uploading is the path that
                          does not require them to know any of that. */}
                      <label style={{
                        minHeight: 42, padding: '0 16px', borderRadius: 9, fontSize: 14, fontWeight: 600,
                        display: 'inline-flex', alignItems: 'center', cursor: uploading ? 'wait' : 'pointer',
                        border: 'none', background: '#6366f1', color: '#fff',
                      }}>
                        {uploading
                          ? (uploadStep && uploadStep.total > 1
                            ? T(`Đang tải ${Math.min(uploadStep.done + 1, uploadStep.total)}/${uploadStep.total}…`, `Uploading ${Math.min(uploadStep.done + 1, uploadStep.total)}/${uploadStep.total}…`)
                            : T('Đang tải…', 'Uploading…'))
                          : `📷 ${T('Tải ảnh lên', 'Upload photos')}`}
                        {/* `multiple`: a carousel is picked in one go, not ten
                            trips through the file dialog. */}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={uploading || postDraft.media.length >= POST_MEDIA_MAX}
                          onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) uploadMedia(fs); }}
                          style={{ display: 'none' }}
                        />
                      </label>
                      {uploading && (
                        <button type="button" disabled={photoStopping} onClick={() => { photoStop.current = true; setPhotoStopping(true); }} style={cancelUploadBtn}>
                          {photoStopping ? T('Đang dừng…', 'Stopping…') : `✕ ${T('Huỷ tải', 'Cancel')}`}
                        </button>
                      )}
                      {/* The clip. One file, multipart, with a number on it —
                          the photo path's data-URL trick would make a 60 MB
                          clip 80 MB and time out. */}
                      <label style={{
                        minHeight: 42, padding: '0 16px', borderRadius: 9, fontSize: 14, fontWeight: 600,
                        display: 'inline-flex', alignItems: 'center', cursor: videoPct !== null ? 'wait' : 'pointer',
                        border: '1px solid #6366f1', background: 'transparent', color: 'var(--ca5b4fc)',
                      }}>
                        {videoPct !== null ? T(`Đang tải video ${videoPct}%…`, `Uploading video ${videoPct}%…`) : `🎬 ${T('Tải video lên', 'Upload a video')}`}
                        <input
                          type="file"
                          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                          disabled={videoPct !== null || uploading || postDraft.media.length >= POST_MEDIA_MAX}
                          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadVideo(f); }}
                          style={{ display: 'none' }}
                        />
                      </label>
                      {videoPct !== null && (
                        <button type="button" onClick={() => { videoAbort.current?.abort(); setVideoPct(null); }} style={cancelUploadBtn}>
                          ✕ {T('Huỷ tải', 'Cancel')}
                        </button>
                      )}
                    </div>
                    {bigVideo && (
                      <div style={{
                        marginTop: 7, padding: '10px 12px', borderRadius: 8,
                        background: 'var(--c1e293b)', border: '1px solid #6366f1',
                        fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.6,
                      }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>
                          {T(`Video "${bigVideo.file.name}" nặng ${bigVideo.mb} MB — dùng Google Drive cho nhanh.`, `"${bigVideo.file.name}" is ${bigVideo.mb} MB — use Google Drive, it is much faster.`)}
                        </div>
                        <div>{T('1. Mở drive.google.com và tải video này lên.', '1. Open drive.google.com and upload this video.')}</div>
                        <div>{T('2. Bấm chuột phải vào video → Chia sẻ → chọn "Bất kỳ ai có đường liên kết" → Sao chép đường liên kết.', '2. Right-click it → Share → set "Anyone with the link" → Copy link.')}</div>
                        <div>{T('3. Dán link vào ô https://… phía trên rồi bấm "Thêm link".', '3. Paste the link in the https://… box above and press "Add link".')}</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                          <button
                            onClick={() => { const f = bigVideo.file; setBigVideo(null); void uploadVideo(f, true); }}
                            style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)' }}
                          >
                            {T('Vẫn tải trực tiếp (chậm)', 'Upload directly anyway (slow)')}
                          </button>
                          <button
                            onClick={() => setBigVideo(null)}
                            style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)' }}
                          >
                            {T('Đóng', 'Close')}
                          </button>
                        </div>
                      </div>
                    )}
                    {fitNote && (
                      <div style={{
                        marginTop: 7, padding: '8px 11px', borderRadius: 8,
                        background: 'var(--c1e293b)', border: '1px solid var(--c475569)',
                        fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55,
                      }}>
                        ✂︎ {fitNote}
                      </div>
                    )}
                    {postDraft.id && canEditPlan && (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                        <button type="button" disabled={redo.busy}
                          onClick={async () => {
                            const id = postDraft.id as string;
                            setRedo({ busy: true, id });
                            try {
                              await apiFetch(`/content/plan-sheet/draft/post/${id}/redesign`, { method: 'POST', token });
                              setRedo({ busy: false, id, ok: true, text: T('Đã gửi máy dựng lại. Vài phút sau mở lại bài sẽ thấy ảnh mới.', 'Sent to the designer. The old picture stays until the new one is ready; close this post and open it again in a few minutes.') });
                            } catch (e) { setRedo({ busy: false, id, ok: false, text: e instanceof Error ? e.message : 'error' }); }
                          }}
                          style={{ fontFamily: 'inherit', minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 14, fontWeight: 600, cursor: redo.busy ? 'default' : 'pointer', opacity: redo.busy ? 0.6 : 1 }}>
                          {redo.busy ? T('Đang gửi…', 'Sending…') : T('Thiết kế lại bài này', 'Design this post again')}
                        </button>
                        {redo.text && redo.id === postDraft.id
                          ? <span role="status" style={{ fontSize: 13, lineHeight: 1.5, flex: '1 1 240px', color: redo.ok ? 'var(--ink-good)' : 'var(--ink-bad)' }}>{redo.text}</span>
                          : <span style={{ fontSize: 12, lineHeight: 1.5, flex: '1 1 240px', color: 'var(--c94a3b8)' }}>{T('Chỉ dựng lại ảnh/video của bài này.', 'Only this post is drawn again.')}</span>}
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: 'var(--c64748b)', marginTop: 4, lineHeight: 1.5 }}>
                      {postDraft.media.length >= 2
                        ? (postDraft.media.length > IG_MEDIA_MAX && postDraft.channels.includes('instagram')
                          ? T(`Bài nhiều ảnh (${postDraft.media.length}/${POST_MEDIA_MAX}) — Facebook đăng đủ ${postDraft.media.length} ảnh; Instagram chỉ nhận tối đa ${IG_MEDIA_MAX} nên đăng ${IG_MEDIA_MAX} ảnh đầu (kéo thả để chọn ảnh nào lên trước).`,
                              `Multi-photo post (${postDraft.media.length}/${POST_MEDIA_MAX}) — Facebook posts all ${postDraft.media.length}; Instagram takes at most ${IG_MEDIA_MAX}, so it gets the first ${IG_MEDIA_MAX} (drag to choose which come first).`)
                          : T(`Bài nhiều ảnh (${postDraft.media.length}/${POST_MEDIA_MAX}) — vuốt ngang trên Facebook và Instagram.`, `Multi-photo post (${postDraft.media.length}/${POST_MEDIA_MAX}) — swipeable on Facebook and Instagram.`))
                        : postDraft.media.some((m) => m.kind === 'video')
                          ? T('Video — Instagram đăng dạng Reels, Facebook đăng video thường.', 'Video — published as a Reel on Instagram, a video post on Facebook.')
                          : (
                            <>
                              {T('Ảnh đầu là ảnh bìa · kéo thả để đổi thứ tự · video .mp4/.mov dưới 15 MB tải thẳng, nặng hơn thì dán link Google Drive cho nhanh.', 'First photo is the cover · drag to reorder · video .mp4/.mov up to 120 MB, bigger clips by Google Drive link.')}{' '}
                              <details style={{ display: 'inline' }}>
                                <summary style={{ display: 'inline', cursor: 'pointer', color: 'var(--ca5b4fc)', fontWeight: 600 }}>{T('Hướng dẫn ›', 'How-to ›')}</summary>
                                <div style={{ marginTop: 4 }}>{T('Ảnh: bấm "Tải ảnh lên" — chọn được nhiều ảnh một lần (giữ Ctrl/Shift), thứ tự chọn là thứ tự trong bài. Video: bấm "Tải video lên" (MP4/MOV, tối đa 120 MB) — Facebook đăng video, Instagram đăng Reels, TikTok đăng bài. Video nặng hơn (tới 1 GB): tải lên Google Drive, chia sẻ "Bất kỳ ai có đường liên kết", dán link vào ô trên rồi bấm "Thêm link" — hệ thống tự kéo file về máy chủ.',
                                  'Photos: use Upload — pick several at once (hold Ctrl/Shift); the order you pick is the order in the post. Video: press "Upload a video" (MP4/MOV, 120 MB max) — a video post on Facebook, a Reel on Instagram, the post itself on TikTok. Bigger clips (up to 1 GB): put it on Google Drive, share as "Anyone with the link", paste the link above and press "Add link" — the server fetches it.')}</div>
                              </details>
                            </>
                          )}
                    </div>
                  </div>

                  {/* Hidden once it has published: the server refuses the save,
                      and a button whose only outcome is an error message is a
                      button that should not be there. */}
                  {/* ---- what in this draft is not this salon's ----
                      One writer, eight salons, eight tabs. Last week's post
                      from another shop gets copied, the caption rewritten, and
                      the contact block left behind — so the post goes out on
                      this Page telling these customers to ring a shop two
                      hundred miles away. This is the gate that catches it.

                      It blocks rather than warns. A yellow banner that lets the
                      button work is read for two weeks and then never again,
                      and this is a public, permanent mistake. The override
                      exists because a shop really can name a partner's number —
                      but somebody has to say so on purpose. */}
                  {kit && check.findings.length > 0 && (
                    <div style={{
                      marginTop: 12, padding: '12px 13px', borderRadius: 10,
                      background: 'rgba(239,68,68,.10)', border: '1px solid #ef4444',
                    }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-bad)' }}>
                        ⚠ {check.findings.length} {T('thông tin không thuộc về', 'details that do not belong to')} {kit.shop.name}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginTop: 8 }}>
                        {check.findings.map((f, i) => (
                          <div key={i} style={{
                            display: 'flex', gap: 9, alignItems: 'flex-start', padding: '7px 0',
                            borderTop: i ? '1px solid rgba(239,68,68,.25)' : 'none',
                          }}>
                            <code style={{
                              fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12,
                              background: 'rgba(239,68,68,.16)', color: 'var(--cfecaca)',
                              borderRadius: 5, padding: '1px 6px', flexShrink: 0, maxWidth: 220,
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>{f.found}</code>
                            <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                              {f.expected
                                ? <>{T('nên là', 'should be')} <b style={{ color: 'var(--ink-bad)' }}>{f.expected}</b></>
                                : T('không khớp hồ sơ tiệm này', 'does not match this salon')}
                            </span>
                            {f.expected && (
                              <button
                                onClick={() => setPostDraft({ ...postDraft, message: applyFix(postDraft.message, f) })}
                                style={{
                                  background: 'transparent', border: '1px solid #ef4444', color: 'var(--ink-bad)',
                                  borderRadius: 7, padding: '3px 9px', fontSize: 12, cursor: 'pointer',
                                  whiteSpace: 'nowrap', fontFamily: 'inherit',
                                }}
                              >{T('Sửa', 'Fix')}</button>
                            )}
                          </div>
                        ))}
                      </div>
                      {!contactOverride && (
                        <div style={{ marginTop: 10, display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => setContactOverride(true)}
                            style={{
                              background: 'transparent', border: '1px solid #f59e0b', color: 'var(--cfcd34d)',
                              borderRadius: 7, padding: '4px 10px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                            }}
                          >{T('Tôi biết, vẫn đăng', 'I know — post anyway')}</button>
                          <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                            {T('bài sẽ ghi tên người mở khoá', 'the post records who unlocked it')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* A check that cannot run must say so. Silence here reads
                      exactly like "nothing wrong", and that is how a salon with
                      no phone number on file publishes a rival's for a year. */}
                  {kit && kit.missing.length > 0 && (
                    <div style={{
                      marginTop: 10, padding: '10px 12px', borderRadius: 10,
                      background: 'rgba(245,158,11,.08)', border: '1px solid #f59e0b',
                      fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.6,
                    }}>
                      {T('Chưa đối chiếu được', 'Cannot check')}: <b style={{ color: 'var(--cfcd34d)' }}>{kit.missing.map((m) => MISSING_LABEL[m]).join(', ')}</b>
                      {' — '}{T('hồ sơ tiệm còn trống mục này, nên phần đó không được kiểm.',
                                'the salon profile is blank there, so that part is not checked.')}
                    </div>
                  )}

                  {/* ---- the first comments under this post ----
                       Booking link, today's offer, phone — written by the Page
                       a few minutes after publishing, the way the team used to
                       type them by hand. The shop's templates by default; this
                       post may say none, or its own. Only for Meta channels. */}
                  {(postDraft.channels.includes('facebook') || postDraft.channels.includes('instagram')) && queue?.autoComments !== undefined && (
                    <PostCommentsPicker
                      view={queue?.autoComments}
                      value={postDraft.comments}
                      onChange={(comments) => setPostDraft({ ...postDraft, comments })}
                      vi={vi}
                      onOpenSettings={() => setCommentsPanel(!commentsPanel)}
                    />
                  )}
                  {commentsPanel && token && (
                    <AutoCommentsSettings
                      token={token}
                      vi={vi}
                      initial={queue?.autoComments ?? null}
                      onSaved={(v) => { setQueue((q) => (q ? { ...q, autoComments: v } : q)); notify('success', vi ? 'Đã lưu mẫu bình luận cho tiệm.' : 'Comment templates saved.'); }}
                      onClose={() => setCommentsPanel(false)}
                    />
                  )}


                  {/* ---- advanced: Google's extras, TikTok's decisions, the team's hand-off ----
                       Folded for a plain new post. Open by itself when a channel that needs
                       decisions is picked, or when the post already exists (its stage matters). */}
                  {(() => {
                    const advAuto = postDraft.channels.includes('google') || postDraft.channels.includes('tiktok') || Boolean(postDraft.id);
                    const advShow = advOpen || advAuto;
                    return (
                      <div style={{ marginTop: 13 }}>
                        <button
                          onClick={() => setAdvOpen(!advShow)}
                          style={{
                            width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit', cursor: 'pointer',
                            padding: '9px 11px', borderRadius: 9, border: '1px solid var(--c334155)', background: 'var(--c0f172a)',
                            color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600,
                          }}
                        >
                          <span style={{ display: 'inline-block', transform: advShow ? 'rotate(90deg)' : 'none', transition: 'transform .15s', fontSize: 11 }}>▶</span>
                          {T('Nâng cao', 'Advanced')}
                          <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--c64748b)' }}>· {T('Google · TikTok · nhóm & duyệt', 'Google · TikTok · team & approval')}</span>
                        </button>
                        {advShow && (<>
                  {postDraft.channels.includes('google') && (() => {
                    const pxProblem = gbpPx && (gbpPx.w < 250 || gbpPx.h < 250)
                      ? T(`Ảnh ${gbpPx.w}×${gbpPx.h} px — Google yêu cầu ít nhất 250×250 px (nên 720×720 trở lên).`, `Photo is ${gbpPx.w}×${gbpPx.h} px — Google needs at least 250×250 (720×720 or more is best).`)
                      : null;
                    // Three kinds of finding, three different answers — see
                    // api content/gbp-policy.ts. FORBIDDEN stops the post and
                    // nothing unlocks it. RESTRICTED stops it until the team
                    // says "we know, this shop really does that". The rest is
                    // advice. The model's opinion is a restriction, never a
                    // forbidding: a vision model is a second reader, not a court.
                    const ackList = postDraft.google?.ack ?? [];
                    const aiOpen = Boolean(gbp?.ai && !gbp.ai.ok && gbp.aiCode && !ackList.includes(gbp.aiCode));
                    const forbidden = [
                      ...(gbp?.blockers ?? []).map((b) => ({ text: vi ? b.vi : b.en, match: b.match })),
                      ...(pxProblem ? [{ text: pxProblem, match: undefined }] : []),
                    ];
                    const restricted = [
                      ...(gbp?.risks ?? []).filter((r) => !ackList.includes(r.code)).map((r) => ({ code: r.code, text: vi ? r.vi : r.en, match: r.match })),
                      ...(aiOpen ? [{ code: gbp!.aiCode!, text: `🤖 ${gbp!.ai!.blockers.join(' ')}`, match: undefined }] : []),
                    ];
                    const accepted = (gbp?.risks ?? []).filter((r) => ackList.includes(r.code));
                    const accept = (code: string) => setPostDraft({
                      ...postDraft,
                      google: { ...(postDraft.google ?? { button: queue?.google?.defaultButton ?? 'book', url: null }), ack: Array.from(new Set([...ackList, code])) },
                    });
                    const undoAccept = () => setPostDraft({
                      ...postDraft,
                      google: { ...(postDraft.google ?? { button: queue?.google?.defaultButton ?? 'book', url: null }), ack: [] },
                    });
                    const blockers = forbidden;
                    const warnings = [
                      ...(gbp?.warnings ?? []).map((w) => (vi ? w.vi : w.en)),
                      ...((gbp?.ai?.warnings ?? []).map((t) => `🤖 ${t}`)),
                    ];
                    const removedLabel: Record<string, [string, string]> = {
                      phone: ['số điện thoại', 'phone number'], link: ['link', 'links'], email: ['email', 'email'],
                      handle: ['tên Instagram', 'Instagram handle'], hashtag: ['hashtag', 'hashtags'],
                    };
                    return (
                      <div style={{
                        marginTop: 8, padding: '10px 12px', borderRadius: 9, fontSize: 12, lineHeight: 1.55,
                        background: 'var(--c1e293b)', border: `1px solid ${blockers.length ? '#ef4444' : restricted.length ? '#f59e0b' : warnings.length ? '#f59e0b' : 'var(--c334155)'}`,
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <b style={{ color: 'var(--ce2e8f0)' }}>📍 {T('Kiểm soát policy Google Business', 'Google Business policy check')}</b>
                          <span style={{ fontSize: 12, color: blockers.length ? 'var(--cfca5a5)' : restricted.length || warnings.length ? 'var(--cfde68a)' : 'var(--ink-good)' }}>
                            {!queue?.google
                              ? T('chưa kết nối', 'not connected')
                              : blockers.length
                                ? T(`${blockers.length} điều Google cấm — phải sửa`, `${blockers.length} forbidden — must change`)
                                : restricted.length
                                  ? T(`${restricted.length} mục cần xác nhận`, `${restricted.length} to confirm`)
                                  : warnings.length
                                    ? T(`đạt, ${warnings.length} lưu ý`, `passes, ${warnings.length} note(s)`)
                                    : gbp ? T('✓ chữ đạt policy', '✓ text passes policy') : T('đang kiểm…', 'checking…')}
                          </span>
                          <button
                            onClick={runGbpAi}
                            disabled={gbpAi === 'running' || !gbp || gbp.aiOff}
                            title={gbp?.aiOff ? T('Chưa bật AI trên máy chủ', 'AI is not enabled on the server') : undefined}
                            style={{
                              marginLeft: 'auto', padding: '5px 11px', borderRadius: 7, fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
                              cursor: gbpAi === 'running' ? 'wait' : 'pointer', border: '1px solid var(--c475569)', background: 'transparent',
                              color: gbp?.aiOff ? 'var(--c64748b)' : 'var(--ca5b4fc)',
                            }}
                          >
                            {gbpAi === 'running' ? T('🤖 Đang xem ảnh + chữ…', '🤖 Reviewing photo + text…') : gbp?.ai ? T('🤖 Kiểm duyệt lại', '🤖 Re-check with AI') : T('🤖 Kiểm duyệt AI ảnh + chữ', '🤖 AI check photo + text')}
                          </button>
                        </div>

                        {!queue?.google && (
                          <div style={{ marginTop: 6, color: 'var(--cfde68a)' }}>
                            {T('Chưa kết nối Google Business — vào mục Trả lời đánh giá Google, kết nối và chọn địa điểm, rồi bài này mới chốt lịch được.',
                               'Google Business is not connected — open Google review replies, connect and choose the location before this post can be scheduled.')}
                          </div>
                        )}

                        {blockers.map((b, i) => (
                          <div key={`b${i}`} style={{ marginTop: 6, color: 'var(--cfca5a5)' }}>
                            ⛔ {b.text}{b.match && <> — {T('từ', 'word')}: <code style={{ background: 'var(--c0f172a)', padding: '0 4px', borderRadius: 4 }}>{b.match}</code></>}
                            {b.text.startsWith('🤖') && <span style={{ display: 'block', marginTop: 2, fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Lỗi này không bỏ qua được — đổi ảnh hoặc sửa caption, hoặc bỏ chọn Google Business (Facebook/Instagram vẫn đăng bình thường).', 'This one cannot be waved through — change the photo or caption, or untick Google Business (Facebook/Instagram still post as usual).')}</span>}
                          </div>
                        ))}
                        {restricted.map((r, i) => (
                          <div key={`r${i}`} style={{ marginTop: 6, color: 'var(--cfde68a)', display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                            <span style={{ flex: 1, minWidth: 220 }}>
                              ⚠ {r.text}{r.match && <> — {T('từ', 'word')}: <code style={{ background: 'var(--c0f172a)', padding: '0 4px', borderRadius: 4 }}>{r.match}</code></>}
                            </span>
                            {canEditPlan && (
                              <button type="button" onClick={() => accept(r.code)} style={{ padding: '4px 10px', borderRadius: 7, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', border: '1px solid #f59e0b', background: 'transparent', color: 'var(--cfde68a)', whiteSpace: 'nowrap' }}>
                                {T('Tôi hiểu, vẫn đăng', 'I understand — post anyway')}
                              </button>
                            )}
                          </div>
                        ))}
                        {accepted.length > 0 && (
                          <div style={{ marginTop: 6, color: 'var(--c94a3b8)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>☑︎ {T('Team đã chấp nhận rủi ro', 'Team accepted the risk')}: {accepted.map((a) => a.match || a.code).join(', ')}</span>
                            <button type="button" onClick={undoAccept} style={{ padding: 0, background: 'none', border: 'none', fontFamily: 'inherit', fontSize: 12, color: 'var(--ink-link)', cursor: 'pointer' }}>{T('bỏ', 'undo')}</button>
                          </div>
                        )}
                        {warnings.map((w, i) => (
                          <div key={`w${i}`} style={{ marginTop: 6, color: 'var(--c94a3b8)' }}>💡 {w}</div>
                        ))}

                        {gbp && (gbp.softened?.length ?? 0) > 0 && (
                          <div style={{ marginTop: 6, color: 'var(--c94a3b8)' }}>
                            ↻ {T('Bản gửi Google tự đổi từ', 'The Google copy swaps')}: {gbp.softened!.map((x) => (vi ? x.vi : x.en)).join(' · ')}
                            {' — '}{T('Facebook/Instagram vẫn giữ nguyên chữ chị viết.', 'Facebook/Instagram keep the caption exactly as written.')}
                          </div>
                        )}
                        {gbp && gbp.removed.length > 0 && (
                          <div style={{ marginTop: 6, color: 'var(--c94a3b8)' }}>
                            ✂︎ {T('Bản gửi Google tự bỏ', 'The Google copy drops')}: {gbp.removed.map((r) => (vi ? removedLabel[r]?.[0] : removedLabel[r]?.[1]) ?? r).join(', ')}
                            {' — '}{T('Google cấm số điện thoại trong bài và tự có nút Gọi / Đặt lịch. Facebook/Instagram vẫn giữ nguyên.', 'Google forbids phone numbers in posts and adds its own Call / Book buttons. Facebook/Instagram keep the full caption.')}
                          </div>
                        )}
                        {gbp?.ai && gbp.ai.ok && gbp.blockers.length === 0 && (
                          <div style={{ marginTop: 6, color: 'var(--ink-good)' }}>
                            🤖 {gbp.ai.sawImage ? T('AI đã xem ảnh và chữ: đạt policy Google.', 'AI reviewed the photo and text: passes Google policy.') : T('AI đã xem chữ: đạt policy Google.', 'AI reviewed the text: passes Google policy.')}
                          </div>
                        )}

                        <div style={{ marginTop: 7, fontSize: 12, color: 'var(--c64748b)' }}>
                          {T('⛔ Google CẤM (không có cách nào đăng): nội dung người lớn, thù ghét/đe doạ, vũ khí, chất cấm, cờ bạc ăn tiền, hứa chữa khỏi bệnh · ảnh không phải JPG/PNG. ⚠ Google HẠN CHẾ (team xác nhận là đăng được): y tế/tiêm, tài chính, chính trị, CBD, cam kết giảm cân, rượu bia + thuốc lá kèm giá. 💡 Còn lại chỉ là góp ý. Hệ thống tự bỏ số điện thoại/link/hashtag và tự đổi vài từ (sexy → gorgeous) cho bản gửi Google; trước giờ đăng chỉ kiểm lại file ảnh, không chặn bài vì AI đổi ý.',
                             '⛔ Google FORBIDS (nothing unlocks these): adult content, hate or threats, weapons, illegal drugs, gambling for money, promises to cure · a photo that is not JPG/PNG. ⚠ Google RESTRICTS (the team may confirm and post): medical/injections, finance, politics, CBD, promised weight loss, alcohol and tobacco with a price. 💡 Everything else is advice. The system strips the phone number, links and hashtags and swaps a few words (sexy → gorgeous) in the Google copy; before sending it re-checks the photo file only, and never stops a post because the model changed its mind.')}
                        </div>
                      </div>
                    );
                  })()}

                  {/* ---- The button on the Google post ----
                       Google used to get a hard-wired Book button with a link
                       the code chose, and refused the post when that link was
                       missing — "A link is required for this button", hours
                       later, in a scheduler run nobody watched. The writer now
                       picks the button and sees the exact link it will carry;
                       Book defaults to the shop's own booking page and can be
                       overridden. Call never carries a link (Google dials the
                       profile's phone); Book and Learn more never go without. */}
                  {postDraft.channels.includes('google') && (() => {
                    const gg = queue?.google ?? null;
                    const o: GbpOpts = postDraft.google ?? { button: gg?.defaultButton ?? 'book', url: null };
                    const set = (patch: Partial<GbpOpts>) => setPostDraft({ ...postDraft, google: { ...o, ...patch } });
                    const fallback = o.button === 'book' ? (gg?.bookingUrl ?? null) : o.button === 'learn' ? (gg?.website ?? gg?.bookingUrl ?? null) : null;
                    const typed = o.url?.trim() ?? '';
                    const typedBad = typed !== '' && !httpsOk(typed);
                    const effective = typed && !typedBad ? typed : fallback;
                    const needsLink = o.button === 'book' || o.button === 'learn';
                    const problem = typedBad
                      ? T('Link phải bắt đầu bằng https:// và không có khoảng trắng.', 'The link must start with https:// and contain no spaces.')
                      : needsLink && !effective
                        ? T('Nút này cần link mà tiệm chưa có sẵn — dán link vào, hoặc chọn Gọi ngay.', 'This button needs a link and the shop has none on file — paste one, or choose Call now.')
                        : null;
                    return (
                      <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 9, fontSize: 12, lineHeight: 1.55, background: 'var(--c1e293b)', border: `1px solid ${problem ? '#f59e0b' : 'var(--c334155)'}` }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                          <b style={{ color: 'var(--ce2e8f0)' }}>📍 {T('Nút trên bài Google', 'Button on the Google post')}</b>
                          {gg?.title && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{gg.title}</span>}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                          {GBP_BUTTONS.map((b) => {
                            const on = o.button === b.k;
                            return (
                              <button
                                key={b.k}
                                type="button"
                                onClick={() => set({ button: b.k, url: b.k === 'call' || b.k === 'none' ? null : o.url })}
                                title={vi ? b.hint.vi : b.hint.en}
                                style={{
                                  padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                                  border: `1px solid ${on ? '#34a853' : 'var(--c475569)'}`,
                                  background: on ? 'rgba(52,168,83,.16)' : 'transparent',
                                  color: on ? 'var(--ink-good)' : 'var(--ccbd5e1)',
                                }}
                              >
                                {vi ? b.vi : b.en}
                              </button>
                            );
                          })}
                        </div>
                        {needsLink && (
                          <div style={{ marginTop: 9 }}>
                            <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>
                              {T('Link của nút', 'Button link')}
                              {fallback && !typed && <span> · {T('mặc định', 'default')}: <span style={{ color: 'var(--ccbd5e1)', wordBreak: 'break-all' }}>{fallback}</span></span>}
                            </div>
                            <input
                              id="gbp-cta-url"
                              value={o.url ?? ''}
                              onChange={(e) => set({ url: e.target.value || null })}
                              placeholder={fallback ?? 'https://…'}
                              spellCheck={false}
                              style={{
                                width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, fontSize: 12, fontFamily: 'inherit',
                                background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', border: `1px solid ${typedBad ? '#f59e0b' : 'var(--c334155)'}`,
                              }}
                            />
                            {typed && !typedBad && fallback && (
                              <button type="button" onClick={() => set({ url: null })} style={{ marginTop: 6, padding: 0, border: 'none', background: 'none', fontSize: 12, color: 'var(--ink-link)', cursor: 'pointer', fontFamily: 'inherit' }}>
                                {T('↺ Dùng lại link mặc định của tiệm', '↺ Use the shop’s default link')}
                              </button>
                            )}
                          </div>
                        )}
                        <div style={{ marginTop: 8, fontSize: 12, color: problem ? 'var(--ink-warn)' : 'var(--c94a3b8)' }}>
                          {problem
                            ? problem
                            : o.button === 'none'
                              ? T('Bài đăng không có nút.', 'The post goes out without a button.')
                              : o.button === 'call'
                                ? T('Google sẽ gọi số điện thoại đang có trên hồ sơ — không cần link.', 'Google dials the number on the profile — no link needed.')
                                : <>{T('Khách bấm nút sẽ mở', 'Tapping the button opens')}: <span style={{ color: 'var(--ccbd5e1)', wordBreak: 'break-all' }}>{effective}</span></>}
                        </div>
                      </div>
                    );
                  })()}

                  {/* ---- TikTok's decisions for this post ----
                       Everything TikTok's Content Sharing Guidelines require
                       an app to show before it may publish for a person: the
                       creator's name, a privacy level THEY choose (no
                       default), comment/duet/stitch toggles greyed when the
                       account has them off, the commercial-content
                       disclosure with its labels, the consent line, and the
                       note that the post takes a few minutes to appear. Not
                       decoration — the audit checks for each of these. */}
                  {postDraft.channels.includes('tiktok') && (() => {
                    const tt = queue?.tiktok ?? null;
                    const cr = tt?.creator ?? null;
                    // Every interaction box starts UNTICKED. TikTok's Content
                    // Sharing Guidelines say so in as many words — "none
                    // checked by default" — and a reviewer watching the demo
                    // sees a pre-ticked Comment box the moment the panel
                    // opens. Comment used to default to on, which is the
                    // friendlier default and the one that fails the audit.
                    const o: TikTokOpts = postDraft.tiktok ?? { privacy: '', allowComment: false, allowDuet: false, allowStitch: false, disclose: false, yourBrand: false, brandedContent: false };
                    const set = (patch: Partial<TikTokOpts>) => setPostDraft({ ...postDraft, tiktok: { ...o, ...patch } });
                    const allowed = cr?.privacyOptions?.length ? cr.privacyOptions : TT_PRIVACY.map((x) => x.k);
                    const onlyPrivate = allowed.length === 1 && allowed[0] === 'SELF_ONLY';
                    const video = postDraft.media.find((m) => m.kind === 'video');
                    const clipSec = ttClip && video && ttClip.url === video.url ? ttClip.sec : null;
                    const gate = tiktokGate(postDraft, tt, clipSec, vi, ttPol);
                    // Only the owner or the Lumio team may accept a TikTok risk — staff may not.
                    const canAcceptTt = canEditPlan || user?.role === 'SALON_ADMIN';
                    const ttAck = o.policyAck ?? [];
                    const allTicked = (ttPol?.checklist ?? []).every((c) => ttTicks[c.code]);
                    const checkedAt = cr?.checkedAt ? new Date(cr.checkedAt) : null;
                    const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`;
                    const Toggle = ({ k, label, off }: { k: 'allowComment' | 'allowDuet' | 'allowStitch'; label: string; off: boolean }) => (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: off ? 'var(--c64748b)' : 'var(--ce2e8f0)', cursor: off ? 'not-allowed' : 'pointer' }} title={off ? T('Tài khoản đã tắt mục này trong app TikTok', 'Switched off in the TikTok app settings') : undefined}>
                        <input type="checkbox" disabled={off} checked={!off && Boolean(o[k])} onChange={(e) => set({ [k]: e.target.checked } as Partial<TikTokOpts>)} style={{ width: 15, height: 15, accentColor: '#69c9d0' }} />
                        {label}{off && ` (${T('đã tắt trong TikTok', 'off in TikTok')})`}
                      </label>
                      // Called as a function, not rendered as <Toggle/>: a component
                      // defined inside render is a NEW type every render, so React
                      // threw the checkbox away and remounted it on each click.

                    );
                    return (
                      <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 9, fontSize: 12, lineHeight: 1.55, background: 'var(--c1e293b)', border: `1px solid ${gate.length ? '#f59e0b' : 'var(--c334155)'}` }}>

                        {/* Who this is going to. TikTok's reviewer looks for the
                            creator's own name and picture on the screen that
                            publishes for them — an app that posts to "an
                            account" without naming it is what they reject. */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                          <b style={{ color: 'var(--ce2e8f0)' }}>🎵 {T('Bài đăng TikTok', 'TikTok post')}</b>
                          {tt ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '3px 9px 3px 3px', borderRadius: 999, background: 'var(--c0f172a)', border: '1px solid var(--c334155)' }}>
                              {tt.avatarUrl
                                ? <img src={tt.avatarUrl} alt="" width={22} height={22} style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover' }} />
                                : <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--c334155)', display: 'inline-block' }} />}
                              {/* The creator's nickname — the guidelines want
                                  the person to see WHICH account is about to
                                  publish. "TikTok" answered that with the name
                                  of the platform, which answers nothing. */}
                              {/* displayName already prefers the creator card
                                  server-side; this keeps working if an older
                                  server sends only the card. */}
                              {(() => {
                                const who = tt.displayName || cr?.nickname || null;
                                return (
                                  <span style={{ fontSize: 12, color: who ? 'var(--ce2e8f0)' : 'var(--ink-warn)', fontWeight: 600 }}>
                                    {who ?? T('Chưa đọc được tên tài khoản', 'Account name unavailable')}
                                  </span>
                                );
                              })()}
                              {tt.username && <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>@{tt.username}</span>}
                            </span>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--cfde68a)' }}>{T('chưa kết nối TikTok — bài bỏ qua TikTok, các kênh khác vẫn đăng', 'TikTok not connected — left out, the other channels still post')}</span>
                          )}
                          {tt && (
                            <button
                              onClick={refreshTikTokCreator}
                              disabled={ttCreatorBusy}
                              title={T('Đọc lại cài đặt từ tài khoản TikTok (quyền riêng tư, bình luận, Duet, Stitch, độ dài tối đa)', 'Re-read this account’s settings from TikTok (privacy, comments, Duet, Stitch, max length)')}
                              style={{ marginLeft: 'auto', padding: '5px 11px', borderRadius: 7, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: ttCreatorBusy ? 'wait' : 'pointer', border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--ca5b4fc)' }}
                            >
                              {ttCreatorBusy ? T('↻ Đang đọc cài đặt…', '↻ Reading settings…') : T('↻ Đọc lại cài đặt tài khoản', '↻ Re-read account settings')}
                            </button>
                          )}
                        </div>

                        {/* Where these controls came from. Saying it out loud is
                            half of what the audit is looking for: the options
                            below are the account's, not Lumio's. */}
                        {cr && (
                          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--c94a3b8)' }}>
                            {T('Các lựa chọn bên dưới lấy từ chính tài khoản TikTok này', 'The options below come from this TikTok account')}
                            {checkedAt ? ` · ${T('đọc lúc', 'read at')} ${checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${checkedAt.toLocaleDateString()}` : ''}
                            {cr.maxDurationSec ? ` · ${T('video tối đa', 'max video')} ${Math.round(cr.maxDurationSec / 60)} ${T('phút', 'min')}` : ''}
                          </div>
                        )}

                        {!tt && (
                          <div style={{ marginTop: 6, color: 'var(--cfde68a)' }}>{T('Bấm "Kết nối TikTok" ở đầu tab này trước. Bài vẫn lưu nháp được.', 'Press "Connect TikTok" at the top of this tab first. The draft still saves.')}</div>
                        )}
                        {onlyPrivate && (
                          <div style={{ marginTop: 6, color: 'var(--cfde68a)' }}>{T('App Lumio chưa được TikTok duyệt (Content Posting audit) nên tài khoản này chỉ cho đăng "Chỉ mình tôi". Đăng thử được ngay; bài công khai sau khi TikTok duyệt app.', 'Lumio’s app has not passed TikTok’s Content Posting audit yet, so this account only allows "Only me". Test posts work now; public posts after the audit.')}</div>
                        )}

                        {/* The clip itself, on the same screen as the choices —
                            nobody should have to scroll away to check what they
                            are about to publish, and the reviewer wants to see
                            the content preview beside the settings. */}
                        <div style={{ display: 'flex', gap: 11, marginTop: 9, alignItems: 'flex-start', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                          <div style={{ width: 84, flex: '0 0 auto' }}>
                            {video ? (
                              <video
                                src={video.url}
                                muted
                                playsInline
                                preload="metadata"
                                onLoadedMetadata={(e) => {
                                  const sec = e.currentTarget.duration;
                                  if (Number.isFinite(sec) && (!ttClip || ttClip.url !== video.url || Math.abs(ttClip.sec - sec) > 0.5)) setTtClip({ url: video.url, sec });
                                }}
                                style={{ width: 84, height: 112, borderRadius: 8, objectFit: 'cover', background: 'var(--c0f172a)', border: '1px solid var(--c334155)' }}
                              />
                            ) : (
                              <div style={{ width: 84, height: 112, borderRadius: 8, background: 'var(--c0f172a)', border: '1px dashed #f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--cfde68a)', textAlign: 'center', padding: 6, lineHeight: 1.35 }}>
                                {T('chưa có video', 'no video yet')}
                              </div>
                            )}
                            {video && (
                              <div style={{ fontSize: 11, color: clipSec && cr?.maxDurationSec && clipSec > cr.maxDurationSec + 1 ? 'var(--cfca5a5)' : 'var(--c94a3b8)', marginTop: 4, textAlign: 'center' }}>
                                {clipSec ? mmss(clipSec) : T('…', '…')}
                              </div>
                            )}
                          </div>

                          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                            {!video && (
                              <div style={{ marginBottom: 8, color: 'var(--cfde68a)' }}>{T('TikTok cần đúng một video MP4 (dọc 9:16 là đẹp nhất). Dùng "Tải video lên" hoặc dán link Google Drive ở phần bên dưới; ảnh không đăng lên TikTok được.', 'TikTok needs exactly one MP4 video (9:16 portrait looks best). Use "Upload a video" or paste a Google Drive link below; photos do not go to TikTok.')}</div>
                            )}
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
                              <label style={{ display: 'block' }}>
                                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>{T('Ai xem được bài này', 'Who can view this video')} <span style={{ color: 'var(--ink-warn)' }}>*</span></div>
                                <select
                                  value={o.privacy ?? ''}
                                  onChange={(e) => set({ privacy: e.target.value as TikTokOpts['privacy'] })}
                                  style={{ width: '100%', minHeight: 38, padding: '7px 10px', borderRadius: 8, border: `1px solid ${o.privacy ? 'var(--c334155)' : '#f59e0b'}`, background: 'var(--c0f172a)', color: 'var(--ce2e8f0)', fontSize: 13, fontFamily: 'inherit' }}
                                >
                                  <option value="">{T('— Chọn (TikTok bắt buộc tự chọn) —', '— Choose (TikTok requires a choice) —')}</option>
                                  {TT_PRIVACY.filter((x) => allowed.includes(x.k)).map((x) => (
                                    <option key={x.k} value={x.k} disabled={x.k === 'SELF_ONLY' && Boolean(o.brandedContent)} title={x.k === 'SELF_ONLY' && o.brandedContent ? 'Branded content visibility cannot be set to private' : undefined}>
                                      {vi ? x.vi : x.en}{x.k === 'SELF_ONLY' && o.brandedContent ? T(' — không dùng được với nội dung tài trợ', ' — not available for branded content') : ''}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <div>
                                <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginBottom: 4 }}>{T('Cho phép người xem', 'Allow viewers to')}</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                                  {Toggle({ k: 'allowComment', label: T('Bình luận', 'Comment'), off: Boolean(cr?.commentDisabled) })}
                                  {Toggle({ k: 'allowDuet', label: 'Duet', off: Boolean(cr?.duetDisabled) })}
                                  {Toggle({ k: 'allowStitch', label: 'Stitch', off: Boolean(cr?.stitchDisabled) })}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--c334155)' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--ce2e8f0)', cursor: 'pointer' }}>
                            <input type="checkbox" checked={Boolean(o.disclose)} onChange={(e) => set({ disclose: e.target.checked, ...(e.target.checked ? {} : { yourBrand: false, brandedContent: false }) })} style={{ width: 15, height: 15, accentColor: '#69c9d0' }} />
                            {T('Tiết lộ nội dung thương mại', 'Disclose commercial content')}
                          </label>
                          <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 2 }}>
                            {T('Bật khi video quảng bá tiệm hoặc một thương hiệu khác. TikTok yêu cầu.', 'Turn on when the video promotes the shop or another brand. Required by TikTok.')}
                          </div>
                          {o.disclose && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 7, paddingLeft: 4 }}>
                              <label style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 7, fontSize: 12, color: 'var(--ce2e8f0)', cursor: 'pointer' }}>
                                <input type="checkbox" checked={Boolean(o.yourBrand)} onChange={(e) => set({ yourBrand: e.target.checked })} style={{ width: 15, height: 15, accentColor: '#69c9d0', marginTop: 2 }} />
                                <span>{T('Thương hiệu của tiệm', 'Your brand')}<br /><span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{T('Video sẽ được gắn nhãn "Promotional content".', 'Your video will be labeled as "Promotional content".')}</span></span>
                              </label>
                              <label
                                title={o.privacy === 'SELF_ONLY' ? T('Nội dung được tài trợ không đặt được ở chế độ riêng tư.', 'Branded content visibility cannot be set to private') : undefined}
                                style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 7, fontSize: 12, color: o.privacy === 'SELF_ONLY' ? 'var(--c64748b)' : 'var(--ce2e8f0)', cursor: o.privacy === 'SELF_ONLY' ? 'not-allowed' : 'pointer' }}
                              >
                                <input type="checkbox" disabled={o.privacy === 'SELF_ONLY'} checked={Boolean(o.brandedContent)} onChange={(e) => set({ brandedContent: e.target.checked })} style={{ width: 15, height: 15, accentColor: '#69c9d0', marginTop: 2 }} />
                                <span>{T('Nội dung được tài trợ', 'Branded content')}<br /><span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
                                  {o.privacy === 'SELF_ONLY'
                                    ? T('Nội dung được tài trợ không đặt được ở chế độ riêng tư ("Chỉ mình tôi").', 'Branded content visibility cannot be set to private.')
                                    : T('Video sẽ được gắn nhãn "Paid partnership".', 'Your video will be labeled as "Paid partnership".')}
                                </span></span>
                              </label>
                              {!o.yourBrand && !o.brandedContent && (
                                <div style={{ fontSize: 12, color: 'var(--cfde68a)' }}>
                                  {T('Cần chọn video quảng bá cho tiệm, cho bên thứ ba, hay cả hai.', 'You need to indicate if your content promotes yourself, a third party, or both.')}
                                </div>
                              )}
                              {(o.yourBrand || o.brandedContent) && (
                                <div style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>
                                  {T('Nhãn hiện trên TikTok:', 'The label shown on TikTok:')}{' '}
                                  <b style={{ color: 'var(--ce2e8f0)' }}>{o.brandedContent ? 'Paid partnership' : 'Promotional content'}</b>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* rt269: TikTok's Community Guidelines, checked as the post is written. */}
                        {ttPol && (
                          <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--c334155)' }}>
                            <div style={{ fontWeight: 700, color: 'var(--ce2e8f0)' }}>🛡️ {T('Kiểm tra chính sách TikTok', 'TikTok policy check')}</div>
                            {ttPol.blockers.map((b) => (
                              <div key={`tb${b.code}`} style={{ marginTop: 6, padding: '6px 9px', borderRadius: 7, background: 'rgba(239,68,68,.12)', border: '1px solid #ef4444', color: 'var(--cfca5a5)' }}>
                                ⛔ <b>{T('Vi phạm — không đăng được', 'Violation — cannot post')}</b>{b.match ? <> · <code>{b.match}</code></> : null}<br />{vi ? b.vi : b.en}
                              </div>
                            ))}
                            {ttPol.risks.map((r) => {
                              const ok = ttAck.includes(r.code);
                              return (
                                <div key={`tr${r.code}`} style={{ marginTop: 6, padding: '6px 9px', borderRadius: 7, background: 'rgba(245,158,11,.10)', border: `1px solid ${ok ? 'var(--c334155)' : '#f59e0b'}`, color: ok ? 'var(--c94a3b8)' : 'var(--cfde68a)' }}>
                                  ⚠️ <b>{T('Nội dung TikTok hạn chế', 'Restricted by TikTok')}</b>{r.match ? <> · <code>{r.match}</code></> : null}<br />{vi ? r.vi : r.en}
                                  <div style={{ marginTop: 5 }}>
                                    {ok ? (
                                      <span>✓ {T('Đã xác nhận rủi ro', 'Risk accepted')} {canAcceptTt && <button type="button" onClick={() => set({ policyAck: ttAck.filter((c) => c !== r.code) })} style={{ marginLeft: 6, fontSize: 12, background: 'none', border: 0, color: 'var(--ca5b4fc)', cursor: 'pointer' }}>{T('Bỏ xác nhận', 'Undo')}</button>}</span>
                                    ) : canAcceptTt ? (
                                      <button type="button" onClick={() => set({ policyAck: [...ttAck, r.code] })} style={{ fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid #f59e0b', background: 'transparent', color: 'var(--cfde68a)', cursor: 'pointer' }}>
                                        {T('Tôi đã đọc, chắc chắn đúng — vẫn đăng', 'I have read it and it is correct — post anyway')}
                                      </button>
                                    ) : (
                                      <span style={{ fontSize: 12 }}>{T('Sửa lại nội dung, hoặc nhờ chủ tiệm / team Lumio xác nhận.', 'Rewrite it, or ask the owner / the Lumio team to accept it.')}</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            {ttPol.warnings.map((w) => (
                              <div key={`tw${w.code}`} style={{ marginTop: 6, fontSize: 12, color: 'var(--cfde68a)' }}>💡 {vi ? w.vi : w.en}{w.match ? ` ("${w.match}")` : ''}</div>
                            ))}
                            {ttPol.blockers.length === 0 && ttPol.risks.length === 0 && ttPol.warnings.length === 0 && (
                              <div style={{ marginTop: 5, color: 'var(--ink-good)' }}>✓ {T('Caption không có từ vi phạm chính sách TikTok.', 'The caption breaks no TikTok policy rule.')}</div>
                            )}

                            {/* What a word list cannot see: the video itself. */}
                            <div style={{ marginTop: 9, padding: '8px 10px', borderRadius: 8, background: 'var(--c0f172a)', border: `1px solid ${o.confirmed && o.confirmedFor === video?.url ? 'var(--c334155)' : '#f59e0b'}` }}>
                              <div style={{ fontWeight: 600, color: 'var(--ce2e8f0)' }}>🎬 {T('Xác nhận nội dung video trước khi đăng', 'Confirm the video before posting')}</div>
                              {o.confirmed && o.confirmedFor === video?.url ? (
                                <div style={{ marginTop: 5, color: 'var(--ink-good)' }}>
                                  ✓ {T('Đã xác nhận cho video này.', 'Confirmed for this video.')}
                                  <button type="button" onClick={() => { set({ confirmed: false, confirmedFor: undefined }); setTtTicks({}); }} style={{ marginLeft: 8, fontSize: 12, background: 'none', border: 0, color: 'var(--ca5b4fc)', cursor: 'pointer' }}>{T('Xác nhận lại', 'Redo')}</button>
                                </div>
                              ) : !video ? (
                                <div style={{ marginTop: 5, color: 'var(--c94a3b8)' }}>{T('Gắn video trước, rồi xác nhận.', 'Attach the video first, then confirm.')}</div>
                              ) : (
                                <>
                                  {(ttPol.checklist.length ? ttPol.checklist : []).map((c) => (
                                    <label key={`tc${c.code}`} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 6, cursor: 'pointer', color: 'var(--ce2e8f0)' }}>
                                      <input type="checkbox" checked={Boolean(ttTicks[c.code])} onChange={(e) => setTtTicks({ ...ttTicks, [c.code]: e.target.checked })} style={{ width: 15, height: 15, marginTop: 2, accentColor: '#69c9d0' }} />
                                      <span>{vi ? c.vi : c.en}</span>
                                    </label>
                                  ))}
                                  <button type="button" disabled={!allTicked} onClick={() => set({ confirmed: true, confirmedFor: video.url })}
                                    style={{ marginTop: 8, fontSize: 12, padding: '5px 12px', borderRadius: 7, border: 0, background: allTicked ? '#69c9d0' : 'var(--c334155)', color: allTicked ? '#0f172a' : 'var(--c94a3b8)', fontWeight: 700, cursor: allTicked ? 'pointer' : 'not-allowed' }}>
                                    {T('Tôi xác nhận video đúng tất cả các mục trên', 'I confirm the video meets every item above')}
                                  </button>
                                  <div style={{ marginTop: 5, fontSize: 12, color: 'var(--c94a3b8)' }}>
                                    {T('Vi phạm có thể làm TikTok gỡ video, cảnh cáo hoặc khoá tài khoản của tiệm. Xem ', 'Violations can get the video removed and the shop’s account struck or banned. See ')}
                                    <a href="https://www.tiktok.com/community-guidelines" target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>{T('Tiêu chuẩn cộng đồng TikTok', 'TikTok Community Guidelines')}</a>.
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        {/* The consent line TikTok requires, worded the way it
                            requires: Branded Content Policy joins it only when
                            the post is actually branded content. */}
                        <div style={{ marginTop: 9, fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>
                          {T('Khi đăng, tiệm đồng ý với', 'By posting, you agree to TikTok’s')}{' '}
                          {o.brandedContent && <><a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>Branded Content Policy</a> {T('và', 'and')} </>}
                          <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>Music Usage Confirmation</a>
                          {T(' của TikTok. Sau khi đăng, TikTok cần vài phút xử lý trước khi video hiện trên trang cá nhân.', '. After publishing, TikTok may take a few minutes to process the video before it appears on the profile.')}
                        </div>

                        {/* Everything still standing in the way, in one place,
                            in the order a person would fix it. The publish
                            button is refusing for exactly these reasons. */}
                        {gate.length > 0 ? (
                          <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--c334155)' }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cfde68a)' }}>
                              {T(`Chưa đăng lên TikTok được — còn ${gate.length} việc:`, `Not ready for TikTok — ${gate.length} thing(s) left:`)}
                            </div>
                            {gate.map((g, i) => (
                              <div key={`tg${i}`} style={{ marginTop: 5, color: 'var(--cfde68a)' }}>• {g}</div>
                            ))}
                          </div>
                        ) : (
                          <div style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--c334155)', color: 'var(--ink-good)', fontWeight: 600 }}>
                            ✓ {T('Đủ điều kiện đăng lên TikTok.', 'Ready to publish to TikTok.')}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ---- the team's path: who writes, who designs, where it stands ----
                       Three people touch a post and Meta's scheduler knows
                       nothing about it. This is the hand-off: the writer saves
                       "in design", the designer adds the picture and locks the
                       slot, and the calendar colours by that — so a glance at
                       the month says what is waiting on whom. */}
                  {(() => {
                    const live = postDraft.id ? queue?.posts.find((x) => x.id === postDraft.id) : null;
                    if (live?.status === 'posted') {
                      // Published: nothing to move, but the archive and the
                      // caption are exactly what somebody opens an old post
                      // for — to put the same picture on Google Maps or TikTok.
                      const files = postDraft.media.filter((m) => m.driveUrl);
                      return (
                        <div style={{ marginTop: 14, padding: '11px 12px', borderRadius: 10, background: 'var(--c0f172a)', border: '1px solid var(--line)', fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
                          <div style={{ fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>📁 {T('Ảnh/clip của bài đã đăng', 'This post’s files')}</div>
                          {live.driveFolderUrl ? (
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <a href={live.driveFolderUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>{T('Mở thư mục Drive', 'Open the Drive folder')}</a>
                              {files.map((m, i) => (
                                <a key={m.url} href={m.driveUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>{m.kind === 'video' ? '🎬' : '🖼'} {i + 1}</a>
                              ))}
                              <button
                                onClick={() => { try { void navigator.clipboard.writeText(postDraft.message); } catch { /* selectable anyway */ } }}
                                style={{ padding: '3px 9px', borderRadius: 7, fontSize: 12, cursor: 'pointer', border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)' }}
                              >⧉ {T('Chép caption', 'Copy caption')}</button>
                              <span style={{ color: 'var(--c64748b)' }}>{T('— đăng lại lên Google Maps, TikTok', '— reuse on Google Maps, TikTok')}</span>
                            </div>
                          ) : (
                            <div>{postDraft.media.length
                              ? T('Chưa có bản lưu trên Drive — đội Lumio chưa kết nối Google Drive, hoặc bài này đăng trước khi có tính năng lưu.', 'No Drive copy — the Lumio team has not connected Google Drive yet, or this post predates the archive.')
                              : T('Bài này không có ảnh/clip.', 'This post has no files.')}</div>
                          )}
                          {(live.teamNote || live.writerName || live.designerName) && (
                            <div style={{ marginTop: 6 }}>
                              {live.writerName ? `✍ ${live.writerName}  ` : ''}{live.designerName ? `🎨 ${live.designerName}  ` : ''}{live.teamNote ? `📝 ${live.teamNote}` : ''}
                            </div>
                          )}
                        </div>
                      );
                    }
                    const stage = postDraft.stage ?? (postDraft.media.length ? 'design' : 'writing');
                    const STEP: { k: 'writing' | 'design' | 'ready'; icon: string; vi: string; en: string; color: string }[] = [
                      { k: 'writing', icon: '✍', vi: 'Đang viết content', en: 'Writing', color: 'var(--c60a5fa)' },
                      { k: 'design', icon: '🎨', vi: 'Đang thiết kế', en: 'In design', color: '#c084fc' },
                      { k: 'ready', icon: '📅', vi: 'Đã chốt lịch', en: 'Ready', color: 'var(--ink-good)' },
                    ];
                    const driveFiles = postDraft.media.filter((m) => m.driveUrl);
                    return (
                      <div style={{ marginTop: 14, padding: '11px 12px', borderRadius: 10, background: 'var(--c0f172a)', border: '1px solid var(--line)' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--c64748b)', marginRight: 4 }}>{T('Việc của team', 'Team workflow')}</span>
                          {STEP.map((st) => {
                            const on = st.k === stage;
                            return (
                              <button
                                key={st.k}
                                onClick={() => setPostDraft({ ...postDraft, stage: st.k })}
                                title={st.k === 'ready'
                                  ? T('Chốt lịch: bài sẽ tự đăng đúng giờ (cần đủ ảnh/điều kiện)', 'Lock it: publishes on time (needs its media in place)')
                                  : T('Bài ở bước này KHÔNG tự đăng', 'A post at this step never publishes')}
                                style={{
                                  padding: '5px 11px', borderRadius: 999, fontSize: 12, cursor: 'pointer', fontWeight: on ? 700 : 500,
                                  border: `1px solid ${on ? st.color : 'var(--c334155)'}`,
                                  background: on ? 'var(--c1e293b)' : 'transparent',
                                  color: on ? st.color : 'var(--c94a3b8)',
                                }}
                              >{st.icon} {T(st.vi, st.en)}</button>
                            );
                          })}
                          {stage !== 'ready' && (
                            <button
                              onClick={() => setPostDraft({ ...postDraft, stage: stage === 'writing' ? 'design' : 'ready' })}
                              style={{ marginLeft: 'auto', padding: '5px 11px', borderRadius: 8, fontSize: 12, cursor: 'pointer', border: 'none', background: '#6366f1', color: '#fff', fontWeight: 600 }}
                            >
                              {stage === 'writing' ? T('→ Chuyển cho thiết kế', '→ Hand to design') : T('→ Chốt lịch đăng', '→ Lock the slot')}
                            </button>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 8, marginBottom: 8 }}>
                          <input
                            value={postDraft.writerName ?? ''}
                            placeholder={T('✍ Người viết content', '✍ Writer')}
                            onChange={(e) => setPostDraft({ ...postDraft, writerName: e.target.value })}
                            style={{ ...ui.input, fontSize: 12 }}
                          />
                          <input
                            value={postDraft.designerName ?? ''}
                            placeholder={T('🎨 Người thiết kế', '🎨 Designer')}
                            onChange={(e) => setPostDraft({ ...postDraft, designerName: e.target.value })}
                            style={{ ...ui.input, fontSize: 12 }}
                          />
                        </div>
                        <textarea
                          value={postDraft.teamNote ?? ''}
                          placeholder={T('📝 Ghi chú nội bộ cho nhau (khách không thấy): cần ảnh gì, deadline, chỗ nào cần sửa…', '📝 Note for the team (the client never sees it): what picture, deadline, what to fix…')}
                          onChange={(e) => setPostDraft({ ...postDraft, teamNote: e.target.value })}
                          rows={2}
                          style={{ ...ui.input, fontSize: 12, resize: 'vertical' }}
                        />
                        {(live?.driveFolderUrl || driveFiles.length > 0) && (
                          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--c94a3b8)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                            {live?.driveFolderUrl && (
                              <a href={live.driveFolderUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)', fontWeight: 600 }}>
                                📁 {T('Thư mục Drive của bài này', 'This post’s Drive folder')}
                              </a>
                            )}
                            {driveFiles.map((m, i) => (
                              <a key={m.url} href={m.driveUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--ca5b4fc)' }}>
                                {m.kind === 'video' ? '🎬' : '🖼'} {T('File', 'File')} {i + 1}
                              </a>
                            ))}
                            <button
                              onClick={() => { try { void navigator.clipboard.writeText(postDraft.message); } catch { /* selectable anyway */ } }}
                              style={{ padding: '3px 9px', borderRadius: 7, fontSize: 12, cursor: 'pointer', border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)' }}
                            >
                              ⧉ {T('Chép caption', 'Copy caption')}
                            </button>
                            <span style={{ color: 'var(--c64748b)' }}>{T('— dùng lại cho Google Maps, TikTok', '— reuse on Google Maps, TikTok')}</span>
                          </div>
                        )}
                        {postDraft.id && !live?.driveFolderUrl && postDraft.media.length > 0 && (
                          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--c64748b)' }}>
                            {T('Ảnh/clip sẽ được lưu vào thư mục Drive của tiệm sau khi lưu bài (Bài đăng / ngày + tên bài).', 'Files are filed into the salon’s Drive after saving (Bài đăng / day + title).')}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                        </>)}
                      </div>
                    );
                  })()}

                  </div>
                  <div style={{ minWidth: 0 }}>
                  {/* ---- now, or on the calendar ----
                       Scheduling used to be the only way in: write it, pick a
                       date, save, find the row, press Post now. Five steps for
                       the commonest thing a salon does — something happened in
                       the shop and they want it up. */}
                  <div style={{ marginTop: isMobile ? 13 : 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 8 }}>{T('Khi nào đăng', 'When')}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 9 }}>
                      {([
                        ['now', `🚀 ${T('Đăng ngay', 'Post now')}`],
                        ['later', `🗓️ ${T('Hẹn giờ', 'Schedule')}`],
                      ] as const).map(([k, label]) => (
                        <button
                          key={k}
                          onClick={() => setPostWhen(k)}
                          style={{
                            minHeight: 42, padding: '0 12px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
                            fontSize: 14, fontWeight: postWhen === k ? 700 : 500,
                            border: `1px solid ${postWhen === k ? '#6366f1' : 'var(--c334155)'}`,
                            background: postWhen === k ? '#6366f1' : 'transparent',
                            color: postWhen === k ? '#fff' : 'var(--c94a3b8)',
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {postWhen === 'later' ? (() => {
                      /* THE ZONE THE DIGITS BELONG TO, SAID OUT LOUD.
                         The picker used to be a bare datetime box whose digits
                         silently meant salon time. A writer in Vietnam typing
                         "20:00" for a Texas shop had no way to see whether that
                         was Texas 20:00 or Vietnam 20:00 — the difference is a
                         post at 8 in the morning. So the zone is a control next
                         to the digits, salon time by default, and the same
                         instant is echoed in the other zone underneath. */
                      const shopTz = salonTz();
                      const mine = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '';
                      const options = Array.from(new Set([
                        shopTz, mine, 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Phoenix', 'Pacific/Honolulu', 'Asia/Ho_Chi_Minh',
                      ].filter(Boolean)));
                      const zoneName = (z: string) => z === shopTz && z ? `${T('Giờ tiệm', 'Salon time')} · ${z}` : z === mine ? `${T('Giờ máy anh', 'Your time')} · ${z}` : z;
                      const instant = postDraft.at && postDraft.at.length >= 16 ? wallToInstantISO(postDraft.at, postTz || undefined) : null;
                      const echo = instant && shopTz && postTz !== shopTz ? `${instantToWall(instant, shopTz).replace('T', ' ')} ${T('giờ tiệm', 'salon time')}` : instant && mine && postTz !== mine ? `${instantToWall(instant, mine).replace('T', ' ')} ${T('giờ máy anh', 'your time')}` : null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {/* Date and time are two boxes, because a single
                              datetime-local box is the browser's narrowest
                              control and the one people mistype most. Both
                              write the same wall string. */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 108px', gap: 8 }}>
                            <input
                              id="post-at"
                              type="date"
                              min={instantToWall(new Date(), postTz || undefined).slice(0, 10)}
                              value={postDraft.at.slice(0, 10)}
                              onChange={(e) => setPostDraft({ ...postDraft, at: `${e.target.value}T${postDraft.at.slice(11, 16) || '10:00'}` })}
                              style={{
                                minHeight: 44, padding: '10px 12px', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', minWidth: 0,
                                border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                              }}
                            />
                            <input
                              id="post-at-time"
                              type="time"
                              value={postDraft.at.slice(11, 16)}
                              onChange={(e) => setPostDraft({ ...postDraft, at: `${postDraft.at.slice(0, 10)}T${e.target.value || '10:00'}` })}
                              style={{
                                minHeight: 44, padding: '10px 10px', borderRadius: 9, fontSize: 14, fontFamily: 'inherit', minWidth: 0,
                                border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                              }}
                            />
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--c94a3b8)' }}>
                            <span style={{ flexShrink: 0 }}>{T('Tính theo', 'Read in')}</span>
                            <select
                              id="post-tz"
                              value={postTz}
                              onChange={(e) => setPostTz(e.target.value)}
                              title={T('Múi giờ mà giờ ở trên được hiểu theo', 'The zone the time above is read in')}
                              style={{
                                minHeight: 32, padding: '0 8px', borderRadius: 8, fontSize: 12, fontFamily: 'inherit', minWidth: 0, flex: 1,
                                border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--ce2e8f0)',
                              }}
                            >
                              {options.map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}
                            </select>
                          </label>
                          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', padding: '7px 10px', borderRadius: 8, background: 'var(--c0f172a)' }}>
                            {echo ? <>= <b style={{ color: 'var(--ccbd5e1)', fontVariantNumeric: 'tabular-nums' }}>{echo}</b></> : T('Giờ đăng tính theo múi giờ đã chọn.', 'Posts at that time in the chosen zone.')}
                          </div>
                        </div>
                      );
                    })() : (
                      <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.55 }}>
                        {T('Bài sẽ lên trang ngay khi bấm. Vẫn được lưu vào lịch để xem lại sau.',
                           'Goes up the moment you press. Still recorded on the calendar afterwards.')}
                      </div>
                    )}
                  </div>

                  {/* ---- an existing post: its state, and what can be done to it ----
                       "Post now" and "Cancel" used to live ONLY in the list view,
                       so opening a post from the calendar or the grid gave you a
                       composer with no way to send it. The composer is the one
                       place every view leads to, so the actions belong here. */}
                  {(() => {
                    const live = postDraft.id ? queue?.posts.find((x) => x.id === postDraft.id) : null;
                    if (!live) return null;
                    const S: Record<string, { fg: string; text: string }> = {
                      draft: { fg: 'var(--c94a3b8)', text: T('Nháp', 'Draft') },
                      scheduled: { fg: '#6366f1', text: T('Đã đặt lịch', 'Scheduled') },
                      publishing: { fg: '#f59e0b', text: T('Đang đăng', 'Publishing') },
                      posted: { fg: '#22c55e', text: T('Đã đăng', 'Posted') },
                      failed: { fg: '#ef4444', text: T('Lỗi', 'Failed') },
                      expired: { fg: '#f59e0b', text: T('Quá hạn', 'Missed') },
                      cancelled: { fg: 'var(--c64748b)', text: T('Đã huỷ', 'Cancelled') },
                    };
                    const st = live.held
                      ? { fg: '#ef4444', text: T('Khách yêu cầu sửa', 'Change requested') }
                      : S[live.status] ?? S.draft;
                    return (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--c334155)' }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                          <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>{T('Trạng thái', 'Status')}</span>
                          <span style={{ fontSize: 12, padding: '2px 9px', borderRadius: 20, border: `1px solid ${st.fg}`, color: st.fg, fontWeight: 600 }}>
                            {live.held ? '🔴 ' : ''}{st.text}
                          </span>
                          {live.attempts > 0 && (
                            <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                              {T('đã thử', 'tried')} {live.attempts}×
                            </span>
                          )}
                        </div>

                        {/* What the client actually asked for, sitting next to
                            the box where the fix gets typed. Saving the post
                            clears the red on its own — an edit IS the answer —
                            so the button below is for the requests that were
                            handled somewhere else: a phone call, a new photo,
                            or a question that turned out to need no change. */}
                        {live.held && (
                          <div style={{ padding: '10px 12px', borderRadius: 8, marginBottom: 9, background: 'var(--c450a0a)', border: '1px solid #ef4444' }}>
                            <div style={{ fontSize: 12, color: 'var(--cfca5a5)', marginBottom: 3 }}>
                              {live.held.by ? `${live.held.by} · ` : ''}
                              {T('bài này đang dừng, không tự đăng', 'this post is stopped and will not publish')}
                            </div>
                            {live.held.note && (
                              <div style={{ fontSize: 13, color: 'var(--ce2e8f0)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                                “{live.held.note}”
                              </div>
                            )}
                            {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                              <button
                                onClick={() => clearHold(live.id)}
                                disabled={queueBusy}
                                style={{
                                  marginTop: 8, minHeight: 34, padding: '7px 12px', borderRadius: 8,
                                  cursor: queueBusy ? 'not-allowed' : 'pointer', border: 'none',
                                  background: '#22c55e', color: '#052e16', fontSize: 12, fontWeight: 600,
                                }}
                              >
                                ✓ {T('Đã xử lý xong — cho bài chạy lại', 'Handled — let it publish')}
                              </button>
                            )}
                          </div>
                        )}

                        {/* The reason, verbatim from Meta. Paraphrasing it would
                            hide the one string that says what to fix. */}
                        {!!live.blockers.length && (
                          <div style={{ padding: '9px 11px', borderRadius: 8, marginBottom: 9, background: 'var(--c451a03)', border: '1px solid #f59e0b' }}>
                            {live.blockers.map((b) => (
                              <div key={b} style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.55 }}>⚠︎ {b}</div>
                            ))}
                          </div>
                        )}
                        {live.lastError && !live.blockers.length && (
                          <div style={{
                            padding: '10px 12px', borderRadius: 8, marginBottom: 9,
                            background: live.errorIsStale ? 'var(--c1e293b)' : 'var(--c450a0a)',
                            border: `1px solid ${live.errorIsStale ? 'var(--c334155)' : 'var(--c991b1b)'}`,
                          }}>
                            {/* The permission has since been granted, so this is
                                history rather than an instruction. Telling
                                somebody to reconnect a Page they just
                                reconnected is how a fix message stops being
                                believed. */}
                            {live.errorIsStale && (
                              <div style={{ fontSize: 13, color: 'var(--ink-good)', fontWeight: 600, lineHeight: 1.55, marginBottom: 6 }}>
                                ✓ {T('Đã xử lý rồi (kết nối / quyền Facebook đang hoạt động) — lỗi bên dưới là của lần thử trước. Bấm "Đăng ngay" để đăng lại.',
                                     'Fixed since (the Facebook connection / permission works now) — the error below is from the earlier attempt. Press “Post now” to post it.')}
                              </div>
                            )}
                            {live.fix && (
                              <div style={{ fontSize: 13, color: 'var(--cfecaca)', fontWeight: 600, lineHeight: 1.55, marginBottom: 6 }}>
                                → {live.fix}
                              </div>
                            )}
                            {/* Meta's own words, kept whole. It is the only
                                precise string anybody can search for later. */}
                            <details>
                              <summary style={{ fontSize: 12, color: 'var(--cfca5a5)', cursor: 'pointer' }}>
                                {T('Nguyên văn lỗi từ Facebook', 'Facebook’s exact error')}
                              </summary>
                              <div style={{ fontSize: 12, color: 'var(--cfca5a5)', lineHeight: 1.5, marginTop: 5, wordBreak: 'break-word' }}>
                                {live.lastError}
                              </div>
                            </details>
                          </div>
                        )}

                        {/* Every channel the post ASKED for, with what became of
                            it — not only the ones that worked. A list of
                            successes reads as a complete list, which is how a
                            Facebook-only post gets mistaken for one that also
                            reached Instagram. */}
                        {live.status === 'posted' && (
                          <div style={{ marginBottom: 9 }}>
                            {(['facebook', 'instagram', 'google', 'tiktok'] as const).map((c) => {
                              const asked = live.channels.includes(c);
                              const r = live.results.find((x) => x.channel === c);
                              const name = CHANNEL_NAME[c];
                              const connected = c === 'facebook' ? Boolean(queue?.connected) : c === 'instagram' ? queue?.connected?.hasInstagram : c === 'google' ? Boolean(queue?.google) : Boolean(queue?.tiktok);
                              if (!asked && !connected) return null;
                              return (
                                <div key={c} style={{ fontSize: 12, lineHeight: 1.7 }}>
                                  {asked && r?.removedAt
                                    ? <span style={{ color: 'var(--c94a3b8)' }}>⤓ {name} — {T('đã gỡ khỏi trang', 'taken down')} · {new Date(r.removedAt).toLocaleString(vi ? 'vi-VN' : 'en-US', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}{r.removedBy ? ` · ${r.removedBy}` : ''}</span>
                                    : !asked
                                    ? <span style={{ color: 'var(--c64748b)' }}>○ {name} — {T('không chọn đăng', 'not selected')}</span>
                                    : r?.url
                                      ? <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--c60a5fa)' }}>
                                        ✓ {name} — {r.urlKind === 'profile'
                                          ? T('bài riêng tư, mở trang tài khoản', 'private post — open the profile')
                                          : T('xem bài', 'view the post')}
                                      </a>
                                      : <span style={{ color: 'var(--ink-good)' }}>✓ {name}</span>}
                                  {asked && r?.note && <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>ⓘ {r.note}</div>}
                                  {asked && r?.id && !r.error && !r.removedAt && queue?.canTakeDown && (
                                    <button type="button" onClick={() => { void takeDownPost(live.id, [c]); }} disabled={queueBusy}
                                      style={{ marginLeft: 8, padding: '1px 9px', borderRadius: 7, border: '1px solid #ef4444', background: 'transparent', color: 'var(--ink-bad)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                                      ⤓ {T('Gỡ', 'Take down')}
                                    </button>
                                  )}
                                  {asked && r?.removeError && !r.removedAt && <div style={{ fontSize: 12, color: 'var(--cfca5a5)', lineHeight: 1.45 }}>⚠ {T('Chưa gỡ được', 'Not taken down')}: {r.removeError}</div>}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {live.status !== 'posted' && live.results.filter((r) => r.url).map((r) => (
                          <a
                            key={r.channel} href={r.url!} target="_blank" rel="noopener noreferrer"
                            style={{ display: 'inline-block', marginRight: 12, marginBottom: 8, fontSize: 12, color: 'var(--c60a5fa)' }}
                          >
                            🔗 {T('Xem trên', 'View on')} {CHANNEL_NAME[r.channel as Channel] ?? r.channel}
                          </a>
                        ))}

                        {/* A published row is the record of what really went up:
                            it carries the publish time and the links, and the
                            weekly results count it. It is not deletable, so no
                            button pretends otherwise. */}
                        {live.status === 'posted' ? (
                          <div>
                            <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.6 }}>
                              {queue?.canTakeDown
                                ? T('“Xoá bài” = gỡ bài khỏi mọi trang đã đăng (Facebook / Instagram / Google) rồi xoá khỏi lịch. Chỉ muốn gỡ một kênh thì bấm “Gỡ” cạnh kênh đó. TikTok phải xoá trong app.',
                                    '“Delete post” = take it down from every network it went to (Facebook / Instagram / Google), then remove it from the calendar. To take down one channel only, press “Take down” next to it. TikTok: delete in the app.')
                                : T('Bài đã đăng được giữ lại làm sổ ghi. Muốn gỡ bài thì nhờ chủ tiệm bấm “Gỡ”, hoặc xoá trực tiếp trên Facebook/Instagram; muốn lịch gọn hơn thì bỏ tick "Hiện bài đã đăng".',
                                    'Published posts are kept as the record. To take one down, ask the owner to press “Take down”, or delete it on Facebook/Instagram; to tidy the calendar, untick “Show published posts”.')}
                            </div>
                            {queue?.canDeletePosted && (
                              <button
                                onClick={() => removePost(live.id)}
                                disabled={queueBusy}
                                style={{
                                  marginTop: 9, minHeight: 38, padding: '0 14px', borderRadius: 9, cursor: 'pointer', fontSize: 12,
                                  border: '1px solid #ef4444', background: 'transparent', color: 'var(--ink-bad)', fontWeight: 600,
                                }}
                              >
                                🗑 {T('Xoá bài (gỡ khỏi trang + xoá khỏi lịch)', 'Delete post (take down + remove)')}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              onClick={() => removePost(live.id)}
                              disabled={queueBusy}
                              style={{
                                minHeight: 42, padding: '0 16px', borderRadius: 9, cursor: 'pointer', fontSize: 14,
                                border: '1px solid #ef4444', background: 'transparent', color: 'var(--ink-bad)', fontWeight: 600,
                              }}
                            >
                              🗑 {T('Xoá bài', 'Delete')}
                            </button>
                          </div>
                        )}
                        {live.status !== 'posted' && (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            <button
                              onClick={() => postAction(live.id, 'publish')}
                              disabled={queueBusy || live.blockers.length > 0}
                              style={{
                                minHeight: 42, padding: '0 18px', borderRadius: 9, fontSize: 14, fontWeight: 600,
                                cursor: live.blockers.length ? 'not-allowed' : 'pointer', border: 'none',
                                background: live.blockers.length ? 'var(--c334155)' : '#6366f1',
                                color: live.blockers.length ? 'var(--c64748b)' : '#fff',
                              }}
                            >
                              🚀 {queueBusy ? T('Đang đăng…', 'Publishing…') : T('Đăng ngay', 'Post now')}
                            </button>
                            <button
                              onClick={() => { postAction(live.id, 'cancel'); setPostDraft(null); }}
                              disabled={queueBusy}
                              title={T('Giữ lại bài nhưng không đăng nữa', 'Keeps the post but stops it going out')}
                              style={{
                                minHeight: 42, padding: '0 16px', borderRadius: 9, cursor: 'pointer', fontSize: 14,
                                border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c64748b)',
                              }}
                            >
                              {T('Tạm dừng', 'Pause it')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {/* ---- what the follower will actually meet ---- */}
                  {(postDraft.message.trim() || postDraft.media.length > 0) && (
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 14 }}>
                      {postDraft.channels.map((c) => (
                        <div key={c}>
                          <div style={{ fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 5 }}>
                            {T('Xem trước', 'Preview')} · {CHANNEL_NAME[c]}
                          </div>
                          <PostPreview
                            channel={c}
                            message={c === 'google' && gbp ? gbp.summary : postDraft.message}
                            media={postDraft.media}
                            pageName={c === 'google' ? (queue?.google?.title ?? kit?.shop.name ?? null) : c === 'tiktok' ? (queue?.tiktok?.displayName ?? null) : (queue?.connected?.pageName ?? null)}
                            igUsername={queue?.connected?.igUsername ?? null}
                            vi={vi}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ---- what this post will and will NOT do ----
                       The channel buttons show their own state, but a salon that
                       meant to reach Instagram and left it untoggled published to
                       Facebook believing otherwise, and nothing on the screen
                       contradicted them until afterwards. The absence has to be
                       stated, not merely not-stated. */}
                  {(() => {
                    const on = postDraft.channels;
                    const igReady = queue?.connected?.hasInstagram;
                    const missingIg = igReady && !on.includes('instagram');
                    const missingFb = !on.includes('facebook');
                    const missingGg = Boolean(queue?.google) && !on.includes('google');
                    if (!missingIg && !missingFb && !missingGg) return null;
                    return (
                      <div style={{
                        marginTop: 9, padding: '9px 11px', borderRadius: 8,
                        background: 'var(--c1e293b)', border: '1px dashed var(--c475569)',
                        fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55,
                      }}>
                        {on.length === 0
                          ? T('Chưa chọn nơi đăng — bài này sẽ không đi đâu cả.', 'No channel picked — this post goes nowhere.')
                          : <>
                            {T('Chỉ đăng lên', 'Publishing to')} <b style={{ color: 'var(--ce2e8f0)' }}>{on.map((c) => CHANNEL_NAME[c]).join(' + ')}</b>.{' '}
                            {missingIg && (
                              <>
                                {T('KHÔNG lên Instagram', 'NOT to Instagram')} (@{queue?.connected?.igUsername}).{' '}
                                <button
                                  onClick={() => setPostDraft({ ...postDraft, channels: [...on, 'instagram'] })}
                                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ca5b4fc)', fontSize: 12, fontWeight: 600, textDecoration: 'underline' }}
                                >
                                  {T('Thêm Instagram', 'Add Instagram')}
                                </button>
                                {postDraft.media.length === 0 && (
                                  <span> — {T('nhớ thêm ảnh, Instagram không nhận bài chỉ có chữ.', 'you will need a photo; Instagram takes no text-only post.')}</span>
                                )}
                              </>
                            )}
                            {missingFb && !missingIg && T('KHÔNG lên Facebook.', 'NOT to Facebook.')}
                            {missingGg && (
                              <>
                                {' '}{T('KHÔNG lên Google Business.', 'NOT to Google Business.')}{' '}
                                <button
                                  onClick={() => setPostDraft({ ...postDraft, channels: [...on, 'google'] })}
                                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ca5b4fc)', fontSize: 12, fontWeight: 600, textDecoration: 'underline' }}
                                >
                                  {T('Thêm Google Business', 'Add Google Business')}
                                </button>
                              </>
                            )}
                          </>}
                      </div>
                    );
                  })()}

                  </div>
                  </div>
                  <div style={{
                    display: postDraft.id && queue?.posts.find((x) => x.id === postDraft.id)?.status === 'posted' ? 'none' : 'flex',
                    gap: 9, flexWrap: 'wrap',
                    position: 'sticky', bottom: -16, zIndex: 4, margin: '14px -16px -16px', padding: '12px 16px 16px',
                    background: 'var(--c1e293b)', borderTop: '1px solid var(--c334155)',
                  }}>
                    <button
                      onClick={() => savePost('scheduled', postWhen === 'now')}
                      disabled={queueBusy || blocked || (!postDraft.message.trim() && !postDraft.media.length)}
                      style={{
                        // Draft on the left, Close and the one green button on the
                        // right — the button names what it does and when, and no
                        // longer stretches across the whole popup.
                        order: 3, flex: isMobile ? '1 1 160px' : '0 0 auto', padding: '0 22px',
                        minHeight: 44, borderRadius: 9, border: 'none', cursor: 'pointer',
                        background: blocked ? 'var(--c334155)' : (postDraft.message.trim() || postDraft.media.length) ? '#22c55e' : 'var(--c334155)',
                        color: blocked ? 'var(--c64748b)' : (postDraft.message.trim() || postDraft.media.length) ? '#052e16' : 'var(--c64748b)',
                        fontSize: 14, fontWeight: 600,
                      }}
                    >
                      {queueBusy
                        ? (postWhen === 'now' ? T('Đang đăng…', 'Publishing…') : T('Đang lưu…', 'Saving…'))
                        : blocked ? T('Đang bị chặn — xem cảnh báo ở trên', 'Blocked — see the warnings above')
                          : postWhen === 'now' ? T('🚀 Đăng lên ngay', '🚀 Publish now')
                            : `✓ ${T('Chốt lịch', 'Lock & schedule')}${/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(postDraft.at) ? ` · ${new Date(postDraft.at).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { weekday: 'short' })} ${postDraft.at.slice(11, 16)}` : ''}`}
                    </button>
                    <button
                      onClick={() => savePost('draft')}
                      disabled={queueBusy}
                      title={T('Lưu ở bước hiện tại (viết / thiết kế) — chưa tự đăng', 'Save at the current step (writing / design) — will not publish')}
                      style={{
                        order: 1, marginRight: 'auto',
                        minHeight: 44, padding: '0 16px', borderRadius: 9, cursor: 'pointer',
                        border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 14,
                      }}
                    >
                      {(postDraft.stage ?? (postDraft.media.length ? 'design' : 'writing')) === 'ready' ? T('Lưu nháp', 'Save draft') : (postDraft.stage ?? (postDraft.media.length ? 'design' : 'writing')) === 'design' ? T('💾 Lưu — đang thiết kế', '💾 Save — in design') : T('💾 Lưu — đang viết', '💾 Save — writing')}
                    </button>
                    <button
                      onClick={() => { setPostDraft(null); setPostErr(null); setContactOverride(false); }}
                      style={{
                        order: 2,
                        minHeight: 44, padding: '0 16px', borderRadius: 9, cursor: 'pointer',
                        border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c64748b)', fontSize: 14,
                      }}
                    >
                      {T('Đóng', 'Close')}
                    </button>
                  </div>
                  </>)}
                </div>
                </div>
              );
              })()}

              {/* ---- three views over one queue ----
                   A list is fine for three posts and useless for thirty.
                   Laying out a month needs to see which days are EMPTY, and
                   what the profile will look like when it is all up. */}
              {!!queue?.posts.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 14 }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                    {([
                      ['calendar', '🗓️', T('Lịch tháng', 'Calendar')],
                      ['board', '🧩', T('Bảng việc', 'Board')],
                      ['grid', '▦', T('Lưới Instagram', 'IG grid')],
                      ['list', '☰', T('Danh sách', 'List')],
                    ] as const).map(([k, icon, label]) => (
                      <button
                        key={k}
                        onClick={() => setView(k)}
                        style={{
                          padding: '7px 13px', borderRadius: 8, cursor: 'pointer', fontSize: 13,
                          fontWeight: view === k ? 700 : 500,
                          border: `1px solid ${view === k ? '#6366f1' : 'var(--c334155)'}`,
                          background: view === k ? '#6366f1' : 'transparent',
                          color: view === k ? '#fff' : 'var(--c94a3b8)',
                        }}
                      >
                        <span style={{ marginRight: 5 }}>{icon}</span>{label}
                      </button>
                    ))}
                  </div>

                  {view === 'calendar' && (
                    <>
                      {/* Published posts are a record, not a queue item — they
                          cannot be deleted, so the only way to keep a busy month
                          readable is to stop drawing them. */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                      <label style={{
                        display: 'inline-flex', alignItems: 'center', gap: 7,
                        fontSize: 12, color: 'var(--c94a3b8)', cursor: 'pointer',
                      }}>
                        <input
                          type="checkbox"
                          checked={showPosted}
                          onChange={(e) => setShowPosted(e.target.checked)}
                          style={{ width: 16, height: 16, accentColor: '#6366f1' }}
                        />
                        {T('Hiện bài đã đăng', 'Show published posts')}
                        <span style={{ color: 'var(--c64748b)' }}>
                          ({queue.posts.filter((p) => p.status === 'posted').length})
                        </span>
                      </label>
                      {/* The month, as a link the client opens without an account. */}
                      {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                        <span style={{ marginLeft: 'auto' }}><PlanLinkButton token={token} vi={vi} /></span>
                      )}
                      </div>
                      <MonthCalendar
                        posts={(showPosted && workFilter === 'all' ? workPosts() : workPosts().filter((p) => p.status !== 'posted'))}
                        month={month}
                        onMonth={setMonth}
                        onPick={(id) => setDetailId(id)}
                        onDrop={movePost}
                        onDelete={removePost}
                        onTakeDown={queue.canTakeDown ? (id) => { void takeDownPost(id); } : undefined}
                        onNew={(k) => newPost(`${k}T10:00`)}
                        vi={vi}
                        compact={isMobile}
                        canDeletePosted={Boolean(queue.canDeletePosted)}
                      />
                    </>
                  )}
                  {view === 'board' && (() => {
                    /**
                     * The team's path as columns: who is holding what, and
                     * the one action each card wants. Same rules as the
                     * calendar (postTone), so a colour means the same thing
                     * on both screens; published posts are history and stay
                     * off the board.
                     */
                    const rows = workPosts().filter((p) => p.status !== 'posted' && p.status !== 'cancelled');
                    const cols: { key: string; title: string; hint: string; color: string; pick: (p: QueuedPost) => boolean }[] = [
                      { key: 'stuck', title: T('🔴 Cần xử lý', '🔴 Needs attention'), hint: T('khách yêu cầu sửa · đăng lỗi · thiếu điều kiện', 'client change · failed · blocked'), color: 'var(--ink-bad)', pick: (p) => Boolean(p.held) || p.status === 'failed' || p.status === 'expired' || (p.blockers.length > 0 && p.stage === 'ready') },
                      { key: 'writing', title: T('✍ Đang viết', '✍ Writing'), hint: T('content viết caption', 'writer drafts the caption'), color: 'var(--c60a5fa)', pick: (p) => p.stage === 'writing' },
                      { key: 'design', title: T('🎨 Đang thiết kế', '🎨 In design'), hint: T('thiết kế đưa ảnh/clip vào', 'designer adds the visuals'), color: '#c084fc', pick: (p) => p.stage === 'design' },
                      { key: 'ready', title: T('📅 Đã chốt lịch', '📅 Locked'), hint: T('tự đăng đúng giờ', 'publishes on time'), color: 'var(--ink-good)', pick: (p) => p.status === 'scheduled' },
                    ];
                    const placed = new Set<string>();
                    const byCol = cols.map((c) => {
                      const items = rows.filter((p) => !placed.has(p.id) && c.pick(p)).sort((a, b) => (a.scheduledAt < b.scheduledAt ? -1 : 1));
                      items.forEach((p) => placed.add(p.id));
                      return { ...c, items };
                    });
                    const leftovers = rows.filter((p) => !placed.has(p.id));
                    if (leftovers.length) byCol[1].items.push(...leftovers);
                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                        {byCol.map((c) => (
                          <div key={c.key} style={{ borderRadius: 10, border: '1px solid var(--line)', background: 'var(--c0f172a)', padding: 8, minHeight: isMobile ? undefined : 220 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '2px 4px 8px', borderBottom: `2px solid ${c.color}`, marginBottom: 8 }}>
                              <b style={{ fontSize: 13, color: 'var(--ce2e8f0)' }}>{c.title}</b>
                              <span style={{ fontSize: 12, color: 'var(--c94a3b8)' }}>{c.items.length}</span>
                              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--c64748b)', textAlign: 'right' }}>{c.hint}</span>
                            </div>
                            {c.items.length === 0 && <div style={{ fontSize: 12, color: 'var(--c64748b)', padding: '6px 4px' }}>{T('Trống', 'Nothing here')}</div>}
                            {c.items.map((p) => {
                              const tone = postTone(p);
                              const owner = p.stage === 'design' ? p.designerName : p.writerName;
                              return (
                                <div
                                  key={p.id}
                                  onClick={() => editPost(p.id)}
                                  style={{
                                    padding: '8px 9px', borderRadius: 8, marginBottom: 7, cursor: 'pointer',
                                    background: TONES[tone].bg, border: `1px solid ${TONES[tone].border}`, borderLeftWidth: 3,
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--c94a3b8)' }}>
                                    <ChannelChips channels={p.channels} />
                                    <span>{fmtInTz(new Date(p.scheduledAt), { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                                    {p.media.length > 0 && <span style={{ marginLeft: 'auto' }}>🖼 {p.media.length}</span>}
                                    {p.driveFolderUrl && <a href={p.driveFolderUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={T('Thư mục Drive', 'Drive folder')} style={{ textDecoration: 'none' }}>📁</a>}
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.4, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {p.message || T('(chưa có caption)', '(no caption yet)')}
                                  </div>
                                  {(owner || p.writerName || p.designerName) && (
                                    <div style={{ fontSize: 11, color: 'var(--c94a3b8)', marginTop: 4 }}>
                                      {p.writerName && <span>✍ {p.writerName}</span>}{p.writerName && p.designerName && ' · '}{p.designerName && <span>🎨 {p.designerName}</span>}
                                    </div>
                                  )}
                                  {p.held && (
                                    <div style={{ fontSize: 12, color: 'var(--cfecaca)', marginTop: 4 }}>🔴 {p.held.by ? `${p.held.by}: ` : ''}“{p.held.note ?? T('khách yêu cầu sửa', 'client asked for a change')}”</div>
                                  )}
                                  {!p.held && p.blockers.length > 0 && tone !== 'writing' && tone !== 'design' && (
                                    <div style={{ fontSize: 11, color: 'var(--cfde68a)', marginTop: 4 }}>⚠ {p.blockers[0]}</div>
                                  )}
                                  {p.status === 'scheduled' && !p.held && (
                                    p.approvedAt
                                      ? <div style={{ fontSize: 12, color: '#14b8a6', fontWeight: 600, marginTop: 4 }}>✅ {T('Khách đã duyệt', 'Client approved')}{approvedLine(p, vi)}</div>
                                      : <div style={{ fontSize: 11, color: 'var(--c94a3b8)', marginTop: 4 }}>⏳ {T('Chờ khách duyệt', 'Awaiting client approval')}</div>
                                  )}
                                  {p.teamNote && <div style={{ fontSize: 11, color: 'var(--c94a3b8)', marginTop: 4 }}>📝 {p.teamNote}</div>}
                                  <div style={{ display: 'flex', gap: 6, marginTop: 7, flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                                    {p.held && (
                                      <button onClick={() => clearHold(p.id)} disabled={queueBusy} style={{ padding: '4px 9px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', background: '#22c55e', color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>✓ {T('Đã xử lý xong', 'Handled')}</button>
                                    )}
                                    {!p.held && p.stage === 'writing' && (
                                      <button onClick={() => changeStage(p.id, 'design')} disabled={queueBusy} style={{ padding: '4px 9px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: '1px solid #c084fc', background: 'transparent', color: 'var(--ce2e8f0)', cursor: 'pointer', fontFamily: 'inherit' }}>→ {T('Chuyển thiết kế', 'To design')}</button>
                                    )}
                                    {!p.held && p.stage === 'design' && (
                                      <button onClick={() => changeStage(p.id, 'ready')} disabled={queueBusy} style={{ padding: '4px 9px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: '1px solid #22c55e', background: 'transparent', color: 'var(--ce2e8f0)', cursor: 'pointer', fontFamily: 'inherit' }}>✓ {T('Chốt lịch', 'Lock it')}</button>
                                    )}
                                    {!p.held && (p.status === 'failed' || p.status === 'expired') && (
                                      <button onClick={() => postAction(p.id, 'publish')} disabled={queueBusy || p.blockers.length > 0} style={{ padding: '4px 9px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>🚀 {T('Đăng lại', 'Retry')}</button>
                                    )}
                                    <button onClick={() => editPost(p.id)} style={{ padding: '4px 9px', borderRadius: 6, fontSize: 12, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer', fontFamily: 'inherit' }}>✎ {T('Mở', 'Open')}</button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  {view === 'grid' && (
                    <IgGrid
                      posts={queue.posts
                        .filter((p) => p.channels.includes('instagram') && p.media.length > 0)
                        .filter((p) => p.status !== 'cancelled' && p.status !== 'expired')
                        .sort((a, b) => (a.scheduledAt < b.scheduledAt ? 1 : -1))}
                      onPick={(id) => setDetailId(id)}
                      vi={vi}
                    />
                  )}
                </div>
              )}

              {/* Crowding is advice, kept away from the blockers that really
                  stop a post — mixing them trains the salon to ignore both. */}
              {!!queue?.crowding?.length && view !== 'grid' && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: '11px 14px',
                  borderColor: '#f59e0b', background: 'var(--c451a03)',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cfde68a)', marginBottom: 3 }}>
                    {T('Vài bài đăng quá sát nhau', 'Some posts are bunched together')}
                  </div>
                  {queue.crowding.slice(0, 4).map((c) => (
                    <div key={`${c.id}-${c.minutesApart}`} style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.55 }}>
                      · {c.message}
                    </div>
                  ))}
                </div>
              )}

              {/* ---- the queue ---- */}
              {queue && !queue.posts.length && !postDraft && (
                <div style={{ ...ui.card, padding: 20, textAlign: 'center' }}>
                  <div style={{ fontSize: 14, color: 'var(--c94a3b8)', lineHeight: 1.6 }}>
                    {/* There is no "Today" tab on this screen any more — point at the button that is here. */}
                    {T('Chưa có bài nào trong hàng đợi. Bấm “+ Bài mới” ở trên, hoặc chọn một ngày trong plan để lên lịch bài đầu tiên.',
                       'Nothing queued yet. Press “+ New post” above, or pick a day in the plan, to schedule the first post.')}
                  </div>
                </div>
              )}

              {view === 'list' && workPosts().map((p) => {
                const S: Record<string, { fg: string; text: string }> = {
                  draft: { fg: 'var(--c94a3b8)', text: T('Nháp', 'Draft') },
                  scheduled: { fg: '#6366f1', text: T('Đã đặt lịch', 'Scheduled') },
                  publishing: { fg: '#f59e0b', text: T('Đang đăng', 'Publishing') },
                  posted: { fg: '#22c55e', text: T('Đã đăng', 'Posted') },
                  failed: { fg: '#ef4444', text: T('Lỗi', 'Failed') },
                  expired: { fg: '#f59e0b', text: T('Quá hạn', 'Missed') },
                  cancelled: { fg: 'var(--c64748b)', text: T('Đã huỷ', 'Cancelled') },
                };
                // The client's open request replaces the status word rather
                // than sitting beside it. "Đã đặt lịch · khách yêu cầu sửa"
                // reads as scheduled-and-fine at a glance, which is the exact
                // misreading this whole feature exists to stop.
                const st = p.held
                  ? { fg: '#ef4444', text: T('Khách yêu cầu sửa', 'Change requested') }
                  : S[p.status] ?? S.draft;
                const when = new Date(p.scheduledAt);
                const open = p.status === 'draft' || p.status === 'scheduled' || p.status === 'failed' || p.status === 'expired';
                return (
                  <div key={p.id} style={{ ...ui.card, marginBottom: 10, padding: 14, borderColor: p.held ? '#ef4444' : p.blockers.length ? '#f59e0b' : 'var(--c334155)' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                        {fmtInTz(when, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, border: `1px solid ${st.fg}`, color: st.fg }}>{p.held ? '🔴 ' : ''}{st.text}</span>
                      <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>
                        {p.channels.map((c) => CHANNEL_NAME[c]).join(' + ')}
                        {p.shape === 'carousel' && ` · ${p.media.length} ${T('ảnh/video', 'items')}`}
                        {p.shape === 'video' && ' · video'}
                      </span>
                    </div>

                    {p.held && (
                      <div style={{
                        marginBottom: 8, padding: '9px 11px', borderRadius: 9,
                        background: 'var(--c450a0a)', border: '1px solid #7f1d1d',
                      }}>
                        <div style={{ fontSize: 12, color: 'var(--cfca5a5)', marginBottom: 3 }}>
                          {p.held.by ? `${p.held.by} · ` : ''}
                          {T('yêu cầu sửa — bài đang dừng, chưa đăng', 'asked for a change — this post is stopped')}
                        </div>
                        {p.held.note && (
                          <div style={{ fontSize: 13, color: 'var(--ce2e8f0)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                            “{p.held.note}”
                          </div>
                        )}
                        {(Boolean(user?.supportSession) || user?.role === 'SUPER_ADMIN') && (
                          <button
                            onClick={() => clearHold(p.id)}
                            disabled={queueBusy}
                            style={{
                              marginTop: 8, minHeight: 34, padding: '7px 12px', borderRadius: 8,
                              cursor: queueBusy ? 'not-allowed' : 'pointer', border: 'none',
                              background: '#22c55e', color: '#052e16', fontSize: 12, fontWeight: 600,
                            }}
                          >
                            ✓ {T('Đã xử lý xong', 'Handled')}
                          </button>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 10 }}>
                      {/* The files were cleaned up after the post had been live
                          a while. Facebook and Instagram kept their own copy, so
                          the post is untouched — but drawing the old URL here
                          would show a broken image and read as a fault. */}
                      {p.mediaPurged && !!p.media.length && (
                        <div style={{
                          width: 46, height: 46, borderRadius: 6, flex: '0 0 46px',
                          background: 'var(--c1e293b)', border: '1px dashed var(--c475569)',
                          display: 'grid', placeItems: 'center', fontSize: 16, color: 'var(--c64748b)',
                        }} title={T('Ảnh đã dọn khỏi kho — bài trên trang vẫn còn', 'Files cleaned from storage — the post itself is unaffected')}>
                          🗄
                        </div>
                      )}
                      {!p.mediaPurged && !!p.media.length && (
                        <div style={{ display: 'flex', gap: 3, flex: '0 0 auto' }}>
                          {p.media.slice(0, 3).map((m, i) => (
                            <span key={`${m.url}-${i}`} style={{
                              width: 46, height: 46, borderRadius: 6, overflow: 'hidden',
                              background: 'var(--c1e293b)', display: 'grid', placeItems: 'center', position: 'relative',
                            }}>
                              {m.kind === 'video'
                                ? <span style={{ fontSize: 15 }}>▶</span>
                                /* eslint-disable-next-line @next/next/no-img-element */
                                : <img src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                              {i === 2 && p.media.length > 3 && (
                                <span style={{
                                  position: 'absolute', inset: 0, background: 'rgba(0,0,0,.6)', color: '#fff',
                                  fontSize: 12, fontWeight: 600, display: 'grid', placeItems: 'center',
                                }}>+{p.media.length - 2}</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6, whiteSpace: 'pre-wrap', minWidth: 0 }}>
                        {p.message.length > 220 ? `${p.message.slice(0, 220)}…` : p.message}
                      </div>
                    </div>

                    {!!p.blockers.length && (
                      <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 8, background: 'var(--c451a03)', border: '1px solid #f59e0b' }}>
                        {p.blockers.map((b) => (
                          <div key={b} style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.55 }}>⚠︎ {b}</div>
                        ))}
                      </div>
                    )}

                    {/* Due, no error, not sent: the reason, because "nothing"
                        here reads as "the scheduler is broken". */}
                    {p.waiting && !p.blockers.length && !p.lastError && (
                      <div style={{ marginTop: 8, fontSize: 12, lineHeight: 1.55, color: 'var(--ink-warn)', fontWeight: 600 }}>
                        ⏳ {vi ? p.waiting.vi : p.waiting.en}
                      </div>
                    )}

                    {p.lastError && !p.blockers.length && (
                      <div style={{ marginTop: 8, fontSize: 12, lineHeight: 1.55 }}>
                        {p.errorIsStale
                          ? <span style={{ color: 'var(--ink-good)', fontWeight: 600 }}>✓ {T('Lỗi cũ, đã xử lý — bấm "Đăng ngay" để đăng lại', 'Old error, fixed since — press “Post now” to post it')}</span>
                          : p.fix
                            ? <span style={{ color: 'var(--cfecaca)', fontWeight: 600 }}>→ {p.fix}</span>
                            : <span style={{ color: 'var(--cfca5a5)' }}>{T('Lỗi', 'Error')}: {p.lastError}</span>}
                        {p.attempts > 0 && (
                          <span style={{ color: 'var(--c94a3b8)' }}> ({T('đã thử', 'tried')} {p.attempts}×)</span>
                        )}
                      </div>
                    )}

                    {/* Where it actually landed — the verifiable half. */}
                    {p.results.filter((r) => r.url).map((r) => (
                      <a
                        key={r.channel} href={r.url!} target="_blank" rel="noopener noreferrer"
                        style={{ display: 'inline-block', marginTop: 7, marginRight: 12, fontSize: 12, color: 'var(--c60a5fa)' }}
                      >
                        🔗 {T('Xem trên', 'View on')} {r.channel === 'facebook' ? 'Facebook' : 'Instagram'}
                      </a>
                    ))}

                    {p.status === 'posted' && (
                      <CommentOutcome log={p.commentLog} vi={vi} busy={commentRetryBusy === p.id} onRetry={() => retryComments(p.id)} />
                    )}
                    {p.status === 'posted' && (
                      <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 8, lineHeight: 1.5 }}>
                        {T('Giữ lại làm sổ ghi — bài đã đăng không xoá được ở đây.',
                           'Kept as the record — a published post cannot be deleted here.')}
                      </div>
                    )}
                    {open && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        <button
                          onClick={() => editPost(p.id)}
                          style={{ minHeight: 38, padding: '8px 13px', borderRadius: 8, cursor: 'pointer', border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)', fontSize: 13 }}
                        >
                          ✎ {T('Sửa', 'Edit')}
                        </button>
                        <button
                          onClick={() => postAction(p.id, 'publish')}
                          disabled={queueBusy || p.blockers.length > 0}
                          style={{
                            minHeight: 38, padding: '8px 13px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                            cursor: p.blockers.length ? 'not-allowed' : 'pointer', border: 'none',
                            background: p.blockers.length ? 'var(--c334155)' : '#6366f1',
                            color: p.blockers.length ? 'var(--c64748b)' : '#fff',
                          }}
                        >
                          {T('Đăng ngay', 'Post now')}
                        </button>
                        <button
                          onClick={() => postAction(p.id, 'cancel')}
                          disabled={queueBusy}
                          style={{ minHeight: 38, padding: '8px 13px', borderRadius: 8, cursor: 'pointer', border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--c64748b)', fontSize: 13 }}
                        >
                          {T('Tạm dừng', 'Pause')}
                        </button>
                        <button
                          onClick={() => removePost(p.id)}
                          disabled={queueBusy}
                          style={{ minHeight: 38, padding: '8px 13px', borderRadius: 8, cursor: 'pointer', border: '1px solid #ef4444', background: 'transparent', color: 'var(--ink-bad)', fontSize: 13 }}
                        >
                          🗑 {T('Xoá', 'Delete')}
                        </button>
                      </div>
                    )}

                    <ItemComments token={token} subject={`post:${p.id}`} unread={unread.bySubject[`post:${p.id}`] ?? 0} vi={vi} defaultOpen={focusPost === p.id} />
                  </div>
                );
              })}
            </>
          )}
          {/* Fenced: a panel that cannot render is a broken panel, not a broken
              page. Without this, one field the API has not shipped yet replaces
              the ideas, the calendar and the queue with a stack trace. */}
          {tab === 'templates' && <Panel name="Kho mẫu"><DesignTemplates token={token} /></Panel>}
          {tab === 'start' && <Panel name="Đánh giá khởi đầu"><OnboardingReport token={token} /></Panel>}
          {tab === 'map' && <Panel name="Lộ trình SEO"><SeoRoadmap token={token} /></Panel>}

          {tab === 'ads' && (
            <>
              {/* ---- the market, first ----
                  Before anything derived from the booking book. "Who should I
                  target?" is a question about the tens of thousands of people
                  who have never been in the book — and a shop with twenty-two
                  bookings has almost no history to reason from anyway. Sizes
                  here come from the US Census, not from this shop. */}
              {/* Sized from the US Census too — same reason, same gate. It
                  renders empty for a Vietnamese salon today only because the
                  ZIP field happens to be blank, which is an accident of data
                  rather than a decision. */}
              {plan?.market && isNorthAmerica(uiMarket()) && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16, borderColor: '#6366f1' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
                    🎯 {T('Tệp khách mục tiêu trong khu vực', 'Who to target in this area')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 12, lineHeight: 1.5 }}>
                    {T('Đo từ dân cư thật quanh tiệm (Cục Thống kê Mỹ), không phải từ lịch sử booking của tiệm.',
                       'Sized from the real population around the shop (US Census), not from this shop’s booking history.')}
                  </div>

                  {plan.market.primary && (
                    <div style={{
                      padding: '12px 14px', borderRadius: 10, marginBottom: 12,
                      background: 'var(--c1e293b)', border: '1px solid #6366f1',
                    }}>
                      <div style={{ fontSize: 11, color: 'var(--c64748b)', marginBottom: 2 }}>
                        {T('NHẮM VÀO', 'PRIMARY TARGET')}
                      </div>
                      <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ca5b4fc)' }}>{plan.market.primary.label}</div>
                      <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--ce2e8f0)', margin: '2px 0' }}>
                        {plan.market.primary.size.toLocaleString('en-US')} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--c94a3b8)' }}>{T('người', 'people')}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginTop: 4 }}>{plan.market.primary.basis}</div>
                      <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55, marginTop: 6 }}>{plan.market.primary.why}</div>
                      <div style={{ marginTop: 8 }}>
                        {plan.market.primary.targeting.map((t2, i) => (
                          <div key={i} style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55, padding: '2px 0' }}>▸ {t2}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  {plan.market.steps.map((st) => <StepCard key={st.key} step={st} T={T} />)}

                  {plan.market.maxSpend && (
                    <div style={{
                      display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 10,
                      padding: '10px 12px', borderRadius: 9, background: 'var(--c0f172a)',
                    }}>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('Trần chi cả đợt', 'Spend ceiling')}</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink-warn)' }}>{plan.market.maxSpend}</div>
                      </div>
                      {plan.market.penetrationPct !== null && (
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('Cần chiếm', 'Share needed')}</div>
                          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{plan.market.penetrationPct}%</div>
                        </div>
                      )}
                      {plan.market.capacity !== null && (
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('Chỗ trống lấp được', 'Seats to fill')}</div>
                          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{plan.market.capacity}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {plan.market.segments.length > 1 && (
                    <div style={{ marginTop: 12 }}>
                      <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 6 }}>
                        {T('Tệp cân nhắc khác', 'Other segments considered')}
                      </div>
                      {plan.market.segments.slice(1).map((s2) => (
                        <div key={s2.key} style={{
                          padding: '8px 10px', marginBottom: 6, borderRadius: 8,
                          background: 'var(--c1e293b)', border: '1px solid var(--c334155)',
                        }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                            {s2.label} — {s2.size.toLocaleString('en-US')}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 2 }}>{s2.why}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                    {plan.market.limits.map((l, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.5, marginBottom: 3 }}>• {l}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* ---- the brief ----
                  First, and above the modules, because the modules were the
                  problem: each correct on its own and together not an argument.
                  A consultant delivers a chain — this many people, this many
                  are yours, they behave like this, they arrive through that
                  door, therefore spend this on those days. Break it anywhere
                  and the number at the end is just an assertion. */}
              {plan?.brief && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: 16,
                  borderColor: plan.brief.complete ? '#6366f1' : '#f59e0b',
                }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 4 }}>
                    🧭 {T('Phân tích chiến lược', 'The strategy')}
                  </div>
                  <div style={{
                    fontSize: 13, lineHeight: 1.6, marginBottom: 12,
                    color: plan.brief.complete ? 'var(--ink-link)' : 'var(--cfde68a)',
                  }}>{plan.brief.headline}</div>

                  {/* The finding and what follows from it stay visible; the
                      derivation moves behind "Vì sao?". Three lines per item on
                      a phone is a wall, and the middle one — what to DO — was
                      the line getting lost in it. */}
                  {plan.brief.steps.map((st, i) => (
                    <BriefStepRow key={st.key} step={st} index={i} T={T} />
                  ))}

                  {!!plan.brief.missing.length && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-warn)', marginBottom: 6 }}>
                        {T('Còn thiếu để hoàn chỉnh phân tích', 'Missing links in the chain')}
                      </div>
                      {plan.brief.missing.map((m) => (
                        <div key={m.key} style={{ padding: '7px 10px', marginBottom: 6, borderRadius: 8, background: 'var(--c451a03)' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cfde68a)' }}>{m.what}</div>
                          <div style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.5, marginTop: 2, opacity: 0.85 }}>{m.unlocks}</div>
                          <div style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.5, marginTop: 3 }}>
                            <strong style={{ color: 'var(--ink-good)' }}>{T('Cách lấy', 'How')}:</strong> {m.how}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Stated, not buried. A brief that quietly slides from what
                      a household earns to who lives there reads authoritative
                      and is the reason nobody should trust the rest of it. */}
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                    <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--c64748b)', marginBottom: 5 }}>
                      {T('Phân tích này KHÔNG bao gồm', 'Out of scope')}
                    </div>
                    {plan.brief.limits.map((l, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.55, marginBottom: 3 }}>• {l}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* ---- the ceiling, first ----
                  Everything else on this tab is worthless without it: the one
                  number that says when to stop. Deliberately above the budget,
                  because a budget read before a ceiling becomes a target. */}
              {/* ---- what to write, and what to bid on ----
                  The market card above sizes the audience; this one says what
                  to actually publish and pay for. Ordered by intent, not by
                  volume: a phrase with a customer at the end of it beats a
                  phrase with a hundred thousand idle searches. */}
              {plan?.keywordPlan && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <CardHead
                    icon="🔑"
                    title={T('Từ khóa theo nghề — viết gì, chạy gì', 'Keywords for your trade — what to write, what to bid on')}
                    note={T('Theo nghề tiệm đã khai và thị trường của tiệm. Xếp theo Ý ĐỊNH của người tìm, không theo lượng tìm — câu ít người gõ mà sắp đặt lịch đáng tiền hơn câu nhiều người gõ để xem cho vui.',
                            'Based on the trade you declared and your market. Ordered by INTENT, not volume — a phrase with a customer at the end of it beats one with a hundred thousand idle searches.')}
                    alsoIn={T('🛣️ Lộ trình SEO', '🛣️ SEO roadmap')}
                  />

                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', marginBottom: 8, letterSpacing: 0.3 }}>
                    {T('NHÓM QUẢNG CÁO', 'AD GROUPS')}
                  </div>
                  {plan.keywordPlan.adGroups.map((g) => {
                    const tone = g.intent === 'book-now' ? '#22c55e' : g.intent === 'service' ? '#6366f1' : 'var(--c64748b)';
                    const badge = g.intent === 'book-now' ? T('đặt lịch ngay', 'ready to book')
                      : g.intent === 'service' ? T('theo dịch vụ', 'by service')
                      : g.intent === 'brand' ? T('tên tiệm', 'brand') : T('chọn mẫu', 'browsing');
                    return (
                      <div key={g.name} style={{ padding: '11px 12px', borderRadius: 9, background: 'var(--c0f172a)', border: `1px solid ${tone}`, marginBottom: 9 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{g.name}</span>
                          <span style={{ fontSize: 11, fontWeight: 600, color: tone, border: `1px solid ${tone}`, borderRadius: 20, padding: '1px 8px' }}>{badge}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 7 }}>
                          {g.keywords.map((k) => (
                            <span key={k} style={{ fontSize: 12, color: 'var(--ccbd5e1)', background: 'var(--c1e293b)', borderRadius: 6, padding: '3px 8px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{k}</span>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55 }}>{g.note}</div>
                      </div>
                    );
                  })}

                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--c94a3b8)', margin: '16px 0 8px', letterSpacing: 0.3 }}>
                    {T('BÀI SEO NÊN VIẾT', 'ARTICLES TO WRITE')}
                  </div>
                  {plan.keywordPlan.seoTopics.map((t2) => {
                    const kindLabel = t2.kind === 'money' ? T('trang ra tiền', 'money page')
                      : t2.kind === 'service' ? T('trang dịch vụ', 'service page')
                      : t2.kind === 'local' ? T('trang địa phương', 'local page') : T('bài giải đáp', 'guide');
                    return (
                      <div key={t2.title} style={{ padding: '11px 12px', borderRadius: 9, background: 'var(--c0f172a)', border: '1px solid var(--c334155)', marginBottom: 9 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 5 }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{t2.title}</span>
                          <span style={{ fontSize: 11, color: 'var(--c64748b)' }}>{kindLabel}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginBottom: 6 }}>{t2.why}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {t2.targets.map((k) => (
                            <span key={k} style={{ fontSize: 12, color: 'var(--c94a3b8)', background: 'var(--c1e293b)', borderRadius: 6, padding: '2px 7px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{k}</span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {plan?.ads?.review && (
                <CampaignReview review={plan.ads.review} token={token} vi={vi} onDone={load} />
              )}

              {plan?.ads && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    🎚️ {T('Một khách mới đáng chi tối đa bao nhiêu', 'The most a booking may cost')}
                  </div>
                  {plan.ads.money.ceilingStrict ? (
                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 8 }}>
                      <div>
                        <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Ngưỡng an toàn', 'Hard ceiling')}</div>
                        <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--ink-good)' }}>{plan.ads.money.ceilingStrict}</div>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('mỗi booking', 'per booking')}</div>
                      </div>
                      {plan.ads.money.ceilingRepeat && (
                        <div>
                          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Nếu khách quay lại đều', 'If they return')}</div>
                          <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--c94a3b8)' }}>{plan.ads.money.ceilingRepeat}</div>
                          <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>~{plan.ads.ceiling.visitsPerYear} {T('lần/năm', 'visits/yr')}</div>
                        </div>
                      )}
                    </div>
                  ) : null}
                  <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>{plan.ads.ceiling.plain}</div>
                  <div style={{ background: 'var(--c1e293b)', borderRadius: 8, padding: '8px 11px', marginTop: 9, fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55 }}>
                    <b>{T('Luật dừng', 'Stop rule')}:</b>{' '}
                    {T('Ngày thứ 3, lấy tiền đã chi chia cho số booking thu được. Vượt ngưỡng trên thì TẮT — đừng chờ hết tháng.',
                       'On day 3, divide spend by bookings. Above the ceiling, switch it off — do not wait for the month to end.')}
                  </div>
                </div>
              )}

              {/* ---- budget as a test ---- */}
              {plan?.ads?.budget && (
                <div style={{
                  ...ui.card, marginBottom: 14, padding: 16,
                  borderColor: plan.ads.budget.feasible === 'no' ? '#ef4444' : plan.ads.budget.feasible === 'tight' ? '#f59e0b' : 'var(--c334155)',
                }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    💵 {T('Ngân sách thử', 'The test budget')}
                  </div>
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Mỗi ngày', 'Daily')}</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{plan.ads.money.daily}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Trong', 'For')}</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{plan.ads.budget.days} {T('ngày', 'days')}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Tổng', 'Total')}</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ca5b4fc)' }}>{plan.ads.money.total}</div>
                    </div>
                    {plan.ads.budget.bookingsToBreakEven !== null && (
                      <div>
                        <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--c64748b)' }}>{T('Cần để hoà vốn', 'Break-even')}</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink-warn)' }}>{plan.ads.budget.bookingsToBreakEven} {T('booking', 'bookings')}</div>
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>{plan.ads.budget.plain}</div>
                </div>
              )}

              {/* ---- where this salon stands among the shops beside it ----
                   Read from Google's own index once a month. Absent entirely
                   when no key is configured, because "the area is competitive"
                   with an invented number attached is worse than silence. */}
              {plan?.ads?.competition && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16, borderColor: '#a5b4fc' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    🏁 {T('Đối thủ quanh tiệm', 'The shops beside this one')}
                    <span style={{
                      marginLeft: 8, fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
                      background: plan.ads.competition.density === 'crowded' ? 'rgba(239,68,68,.16)' : plan.ads.competition.density === 'busy' ? 'rgba(245,158,11,.16)' : 'rgba(34,197,94,.16)',
                      color: plan.ads.competition.density === 'crowded' ? 'var(--ink-bad)' : plan.ads.competition.density === 'busy' ? 'var(--ink-warn)' : 'var(--ink-good)',
                    }}>
                      {plan.ads.competition.density === 'crowded' ? T('ĐÔNG ĐỐI THỦ', 'CROWDED')
                        : plan.ads.competition.density === 'busy' ? T('CẠNH TRANH', 'BUSY') : T('ÍT ĐỐI THỦ', 'QUIET')}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--ce2e8f0)', lineHeight: 1.6 }}>{plan.ads.competition.headline}</div>
                  <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                    {plan.ads.competition.top.map((t, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13 }}>
                        <span style={{ width: 18, color: 'var(--c64748b)', fontWeight: 700 }}>{i + 1}</span>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ccbd5e1)' }}>{t.name}</span>
                        {t.rating !== null && <span style={{ color: 'var(--ink-warn)', fontSize: 12 }}>★ {t.rating.toFixed(1)}</span>}
                        <span style={{ fontWeight: 700, color: 'var(--ce2e8f0)', minWidth: 46, textAlign: 'right' }}>{t.reviews}</span>
                      </div>
                    ))}
                    {plan.ads.competition.myReviews !== null && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, borderTop: '1px solid var(--c1f2937)', paddingTop: 7, marginTop: 2 }}>
                        <span style={{ width: 18 }}>👉</span>
                        <span style={{ flex: 1, color: 'var(--ink-link)', fontWeight: 600 }}>{T('Tiệm mình', 'This salon')}</span>
                        {plan.ads.competition.myRating !== null && <span style={{ color: 'var(--ink-warn)', fontSize: 12 }}>★ {plan.ads.competition.myRating.toFixed(1)}</span>}
                        <span style={{ fontWeight: 700, color: 'var(--ink-link)', minWidth: 46, textAlign: 'right' }}>{plan.ads.competition.myReviews}</span>
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.6, marginTop: 10 }}>{plan.ads.competition.soWhat}</div>
                </div>
              )}

              {/* ---- the year's rhythm ----
                   The same money placed against the dates people book for.
                   Every month still costs what a flat budget cost, which is
                   what makes this advice something a client can check. */}
              {plan?.ads?.calendar && plan.ads.calendar.periods.length > 0 && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    🗓 {T('Lịch ngân sách 90 ngày', 'The next 90 days of budget')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.6, marginBottom: 10 }}>{plan.ads.calendar.plain}</div>

                  {/* Month totals beside what flat would have cost — the proof
                      that this is a reallocation and not an upsell. */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    {plan.ads.calendar.months.map((m) => (
                      <div key={m.month} style={{ background: 'var(--c0f172a)', border: '1px solid var(--c1f2937)', borderRadius: 9, padding: '7px 11px' }}>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)', fontWeight: 600 }}>{m.month}</div>
                        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ce2e8f0)' }}>{m.total}</div>
                        <div style={{ fontSize: 11, color: 'var(--ink-faint)' }}>{T('chia đều', 'flat')} {m.flat}</div>
                      </div>
                    ))}
                  </div>

                  {/* The diary: the days somebody actually changes a number. */}
                  {!!plan.ads.calendar.diary.length && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 5 }}>{T('NGÀY CẦN CHỈNH', 'DAYS TO CHANGE A NUMBER')}</div>
                      {plan.ads.calendar.diary.map((d, i) => (
                        <div key={i} style={{ display: 'flex', gap: 9, fontSize: 13, padding: '3px 0', color: 'var(--ccbd5e1)' }}>
                          <span style={{ fontWeight: 700, color: 'var(--ink-warn)', flex: '0 0 auto', fontFamily: 'ui-monospace, monospace' }}>{d.on}</span>
                          <span>{d.line}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* The shape itself, one row per stretch. */}
                  <div style={{ display: 'grid', gap: 4 }}>
                    {plan.ads.calendar.periods.filter((p) => p.kind !== 'base' || p.days >= 5).map((p, i) => (
                      <div key={i} style={{
                        display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 12, padding: '5px 9px', borderRadius: 8,
                        background: p.kind === 'push' ? 'rgba(34,197,94,.09)' : p.kind === 'cut' ? 'rgba(239,68,68,.07)' : 'var(--c0f172a)',
                      }}>
                        <span style={{ fontFamily: 'ui-monospace, monospace', color: 'var(--c64748b)', flex: '0 0 auto', fontSize: 12 }}>
                          {p.from.slice(5)}→{p.to.slice(5)}
                        </span>
                        <span style={{ fontWeight: 700, color: p.kind === 'push' ? 'var(--ink-good)' : p.kind === 'cut' ? 'var(--ink-bad)' : 'var(--c94a3b8)', flex: '0 0 auto', minWidth: 64 }}>
                          {p.daily}/{T('ngày', 'day')}
                        </span>
                        <span style={{ color: 'var(--ccbd5e1)', minWidth: 0 }}>
                          {p.label ? <b>{p.label} · </b> : null}{p.why}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ---- run days ---- */}
              {plan?.ads?.window && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 6 }}>
                    📅 {T('Ngày nào bật, ngày nào tắt', 'Days on, days off')}
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 4 }}>{T('BẬT', 'ON')}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {plan.ads.window.labels.run.map((d) => (
                        <span key={d} style={{ fontSize: 13, padding: '4px 10px', borderRadius: 20, background: 'var(--c14532d)', color: 'var(--cbbf7d0)' }}>{d}</span>
                      ))}
                    </div>
                  </div>
                  {!!plan.ads.window.labels.pause.length && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 4 }}>{T('TẮT', 'OFF')}</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {plan.ads.window.labels.pause.map((d) => (
                          <span key={d} style={{ fontSize: 13, padding: '4px 10px', borderRadius: 20, background: 'var(--c450a0a)', color: 'var(--cfca5a5)' }}>{d}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55 }}>{plan.ads.window.why}</div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.5, marginTop: 4 }}>{plan.ads.lead.basis}</div>
                </div>
              )}

              {/* ---- how each channel is actually performing ----
                  Judged on who a channel BRINGS, not on how busy it is. Two
                  channels with the same booking count can be opposite things,
                  and the count alone hides which. */}
              {!!plan?.ads?.channels?.reports?.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    📊 {T('Từng kênh đang hiệu quả tới đâu', 'How each channel is performing')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10, lineHeight: 1.5 }}>
                    {T('Đo bằng số khách MỚI kênh đó mang về và tỷ lệ họ quay lại — không phải bằng số booking. Một kênh đông khách cũ đặt lại thì không phải kênh đáng chạy quảng cáo.',
                       'Measured by the new customers a channel brings and how many return — not by booking count.')}
                  </div>
                  {plan.ads.channels.caveat && (
                    <div style={{
                      fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.55, marginBottom: 10,
                      padding: '8px 10px', borderRadius: 8, background: 'var(--c451a03)', border: '1px solid var(--c92400e)',
                    }}>⚠ {plan.ads.channels.caveat}</div>
                  )}
                  {plan.ads.channels.reports.map((c) => {
                    const V: Record<string, { bg: string; fg: string; text: string }> = {
                      builds: { bg: 'var(--c14532d)', fg: 'var(--cbbf7d0)', text: T('Mang khách mới', 'Brings new') },
                      convenience: { bg: 'var(--c1e293b)', fg: 'var(--c94a3b8)', text: T('Khách cũ đặt lại', 'Rebooking') },
                      fading: { bg: 'var(--c451a03)', fg: 'var(--cfde68a)', text: T('Đang giảm', 'Declining') },
                      weak: { bg: 'var(--c451a03)', fg: 'var(--cfde68a)', text: T('Giữ khách kém', 'Poor retention') },
                      unproven: { bg: 'var(--c1e293b)', fg: 'var(--c64748b)', text: T('Chưa đủ số liệu', 'Not enough data') },
                    };
                    const v = V[c.verdict] ?? V.unproven;
                    return (
                      <div key={c.channel} style={{
                        padding: '10px 12px', marginBottom: 8, borderRadius: 9,
                        background: 'var(--c1e293b)',
                        border: `1px solid ${c.verdict === 'builds' ? '#22c55e' : 'var(--c334155)'}`,
                      }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{c.label}</span>
                          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: v.bg, color: v.fg }}>{v.text}</span>
                          {c.trend !== 'unknown' && (
                            <span style={{ fontSize: 12, color: c.trend === 'up' ? 'var(--ink-good)' : c.trend === 'down' ? 'var(--cfca5a5)' : 'var(--c64748b)' }}>
                              {c.trend === 'up' ? '↑' : c.trend === 'down' ? '↓' : '→'} {c.last90} {T('vs', 'vs')} {c.prior90} {T('(90 ngày)', '(90d)')}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 6 }}>
                          {[
                            { k: T('Booking', 'Bookings'), v: `${c.bookings} (${c.sharePct}%)` },
                            { k: T('Khách lần đầu', 'New customers'), v: String(c.acquired) },
                            { k: T('Quay lại', 'Return rate'), v: c.repeatPct !== null ? `${c.repeatPct}%` : '—' },
                            { k: T('Hoá đơn TB', 'Avg ticket'), v: c.avgTicket },
                            { k: T('Giá trị mỗi khách', 'Value per customer'), v: c.valuePerAcquired ?? '—' },
                          ].map((m) => (
                            <div key={m.k}>
                              <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{m.k}</div>
                              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{m.v}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55 }}>{c.says}</div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ---- what to do on each platform ---- */}
              {!!plan?.ads?.plans?.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    💸 {T('Chạy gì, bao nhiêu, trên từng nền tảng', 'What to run on each platform')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10, lineHeight: 1.5 }}>
                    {T('Ngân sách tính từ ngưỡng chi mỗi booking của chính kênh đó — không phải một con số chung. Chỉ nền tảng số 1 có ngân sách: mở hai kênh cùng lúc thì không biết kênh nào tạo ra kết quả.',
                       'Budget derived from each platform’s own break-even, not a flat number. Only rank 1 gets a budget.')}
                  </div>
                  <ItemComments
                    token={token}
                    subject="ads"
                    unread={unread.bySubject.ads ?? 0}
                    labelVi={vi ? 'Trao đổi về quảng cáo' : 'Discuss the ads plan'}
                    vi={vi}
                    defaultOpen={focusChat === 'ads'}
                  />
                  {plan.ads.plans.map((p) => {
                    const S: Record<string, { fg: string; text: string }> = {
                      spend: { fg: '#22c55e', text: T('Chạy ngay', 'Run now') },
                      later: { fg: '#a5b4fc', text: T('Chạy sau', 'Later') },
                      hold: { fg: '#f59e0b', text: T('Chưa nên chạy', 'Hold') },
                      unproven: { fg: 'var(--c94a3b8)', text: T('Chưa có số liệu', 'Unproven') },
                    };
                    const s2 = S[p.status] ?? S.unproven;
                    return (
                      <div key={p.platform} style={{
                        padding: '11px 13px', marginBottom: 9, borderRadius: 9,
                        background: 'var(--c1e293b)',
                        border: `1px solid ${p.status === 'spend' ? '#22c55e' : 'var(--c334155)'}`,
                      }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 5 }}>
                          <span style={{ fontSize: 12, color: 'var(--c64748b)' }}>#{p.rank}</span>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{p.label}</span>
                          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: 'var(--c0f172a)', color: s2.fg, border: `1px solid ${s2.fg}` }}>{s2.text}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.55, marginBottom: 7 }}>{p.evidence}</div>
                        {p.total && (
                          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
                            {[
                              { k: T('Mỗi ngày', 'Per day'), v: p.daily, c: 'var(--ce2e8f0)' },
                              { k: T('Trong', 'For'), v: `${p.days} ${T('ngày', 'days')}`, c: 'var(--ce2e8f0)' },
                              { k: T('Tổng', 'Total'), v: p.total, c: '#a5b4fc' },
                              { k: T('Ngưỡng/booking', 'Ceiling per booking'), v: p.ceiling, c: '#22c55e' },
                              { k: T('Hoà vốn ở', 'Break-even at'), v: p.bookingsToBreakEven !== null ? `${p.bookingsToBreakEven} booking` : null, c: '#f59e0b' },
                            ].filter((m) => m.v).map((m) => (
                              <div key={m.k}>
                                <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{m.k}</div>
                                <div style={{ fontSize: 16, fontWeight: 700, color: m.c }}>{m.v}</div>
                              </div>
                            ))}
                          </div>
                        )}
                        {p.how.map((h, i) => (
                          <div key={i} style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55, padding: '3px 0' }}>• {h}</div>
                        ))}
                        <div style={{
                          fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55, marginTop: 8,
                          padding: '7px 9px', borderRadius: 8, background: 'var(--c0f172a)',
                        }}>
                          <b style={{ color: 'var(--ink-warn)' }}>{T('Đo thế nào', 'How to check')}:</b> {p.watch}
                        </div>

                        {/* ---- the form, filled in ----
                            The plan above says where to spend, how much, and
                            when to stop. This is what a person types into Ads
                            Manager: the campaign name, the objective, who goes
                            in each ad set, the words in the ad. Only rendered
                            for the campaign we are telling them to run — a
                            build sheet under a "hold" is how a hold gets built
                            by mistake. */}
                        {p.spec && (
                          <details style={{ marginTop: 9 }}>
                            <summary style={{
                              cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--ca5b4fc)',
                              padding: '8px 10px', borderRadius: 8, background: 'var(--c0f172a)',
                              border: '1px solid #6366f1', listStyle: 'none',
                            }}>
                              🛠️ {T('Dựng chiến dịch này — từng bước', 'Build this campaign — step by step')}
                            </summary>
                            <div style={{ padding: '10px 2px 2px' }}>
                              <SpecRow k={T('Tên chiến dịch', 'Campaign name')} vi={vi}>
                                <code style={{
                                  fontSize: 12, color: 'var(--c6ee7b7)', background: 'var(--c0f172a)',
                                  padding: '4px 8px', borderRadius: 6, wordBreak: 'break-all',
                                }}>{p.spec.name}</code>
                                <button
                                  onClick={() => { navigator.clipboard?.writeText(p.spec!.name); setCopied(p.spec!.name); setTimeout(() => setCopied(null), 1500); }}
                                  style={{ marginLeft: 8, fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid var(--c475569)', background: 'transparent', color: 'var(--c94a3b8)', cursor: 'pointer' }}
                                >
                                  {copied === p.spec.name ? T('Đã chép', 'Copied') : T('Chép', 'Copy')}
                                </button>
                              </SpecRow>

                              <SpecRow k={T('Mục tiêu chiến dịch', 'Objective')} vi={vi}>
                                <span style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55 }}>{p.spec.objective}</span>
                              </SpecRow>

                              <SpecRow k={T('Ngân sách', 'Budget')} vi={vi}>
                                <span style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55 }}>{p.spec.budgetLine}</span>
                              </SpecRow>

                              {p.spec.adSets.map((a, ai) => (
                                <div key={a.name} style={{
                                  marginTop: 8, padding: '9px 11px', borderRadius: 8,
                                  background: 'var(--c0f172a)', border: '1px solid var(--c334155)',
                                }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-link)' }}>
                                    {T('Nhóm quảng cáo', 'Ad set')} {ai + 1}: <code style={{ color: 'var(--ink-good)' }}>{a.name}</code>
                                  </div>
                                  {[[T('Ai', 'Who'), a.who], [T('Ở đâu', 'Where'), a.where], [T('Khi nào', 'When'), a.when], [T('Loại trừ', 'Exclude'), a.exclude]]
                                    .filter(([, v]) => v)
                                    .map(([k, v]) => (
                                      <div key={k as string} style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55, marginTop: 3 }}>
                                        <b style={{ color: 'var(--c94a3b8)' }}>{k}:</b> {v}
                                      </div>
                                    ))}
                                </div>
                              ))}

                              <div style={{ marginTop: 8, padding: '9px 11px', borderRadius: 8, background: 'var(--c0f172a)', border: '1px solid var(--c334155)' }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-link)', marginBottom: 4 }}>
                                  {T('Nội dung quảng cáo', 'The ad itself')}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 6, lineHeight: 1.5 }}>
                                  {T('Chỉ dùng những gì tiệm khai và sổ ghi được. Không có câu "tốt nhất", "uy tín nhất" — mình bịa ra thì tiệm là người chịu trách nhiệm.',
                                     'Built only from what the salon declared and the book recorded. No “best in town” — an invented claim becomes the salon’s claim.')}
                                </div>
                                {p.spec.creative.headlines.map((h) => (
                                  <div key={h} style={{ fontSize: 13, color: 'var(--ce2e8f0)', padding: '2px 0' }}>
                                    ▸ {h} <span style={{ color: 'var(--c64748b)', fontSize: 11 }}>({h.length})</span>
                                  </div>
                                ))}
                                {p.spec.creative.descriptions.map((d) => (
                                  <div key={d} style={{ fontSize: 12, color: 'var(--ccbd5e1)', padding: '2px 0', lineHeight: 1.5 }}>
                                    · {d} <span style={{ color: 'var(--c64748b)', fontSize: 11 }}>({d.length})</span>
                                  </div>
                                ))}
                                <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', marginTop: 5, lineHeight: 1.55 }}>
                                  <b style={{ color: 'var(--c94a3b8)' }}>{T('Nút', 'CTA')}:</b> {p.spec.creative.cta}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55 }}>
                                  <b style={{ color: 'var(--c94a3b8)' }}>{T('Bấm vào đi đâu', 'Landing')}:</b> {p.spec.creative.landing}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.55 }}>
                                  <b style={{ color: 'var(--c94a3b8)' }}>{T('Hình/clip', 'Visual')}:</b> {p.spec.creative.visual}
                                </div>
                              </div>

                              <SpecRow k={T('Làm trước khi bật', 'Before you turn it on')} vi={vi}>
                                <div>
                                  {p.spec.before.map((b) => (
                                    <div key={b} style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55, padding: '2px 0' }}>☐ {b}</div>
                                  ))}
                                </div>
                              </SpecRow>

                              <SpecRow k={T('Đo vào ngày nào', 'When to check')} vi={vi}>
                                <div>
                                  {p.spec.measure.map((m) => (
                                    <div key={m} style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.55, padding: '2px 0' }}>• {m}</div>
                                  ))}
                                </div>
                              </SpecRow>

                              {!!p.spec.warnings.length && (
                                <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 8, background: 'var(--c451a03)', border: '1px solid #f59e0b' }}>
                                  {p.spec.warnings.map((w) => (
                                    <div key={w} style={{ fontSize: 12, color: 'var(--cfde68a)', lineHeight: 1.55 }}>⚠︎ {w}</div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ---- audiences ---- */}
              {!!plan?.ads?.audiences?.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    👥 {T('Nhắm vào ai', 'Who to target')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 10 }}>
                    {T('Xếp từ rẻ nhất tới đắt nhất. Tệp mà nền tảng nào cũng gợi ý đầu tiên nằm ở CUỐI.',
                       'Cheapest first. The one every platform suggests first is last here.')}
                  </div>
                  {plan.ads.audiences.map((a) => (
                    <div key={a.name} style={{
                      padding: '9px 11px', marginBottom: 7, borderRadius: 9,
                      background: 'var(--c1e293b)',
                      border: `1px solid ${a.name.includes('LOẠI TRỪ') ? '#ef4444' : a.blockedBy ? 'var(--c334155)' : '#6366f1'}`,
                      opacity: a.blockedBy ? 0.75 : 1,
                    }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: a.name.includes('LOẠI TRỪ') ? 'var(--cfca5a5)' : 'var(--ce2e8f0)' }}>{a.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', marginTop: 1 }}>{a.who}</div>
                      <div style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.5, marginTop: 4 }}>
                        <strong style={{ color: 'var(--ink-good)' }}>{T('Cách nhắm', 'Targeting')}:</strong> {a.how}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5, marginTop: 2 }}>{a.why}</div>
                      {a.blockedBy && (
                        <div style={{ fontSize: 12, color: 'var(--ink-warn)', marginTop: 3 }}>⚠ {a.blockedBy}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* ---- local SEO ---- */}
              {plan?.seo && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <CardHead
                    icon="🔍"
                    title={T('SEO địa phương', 'Local SEO')}
                    alsoIn={T('🧭 Đánh giá khởi đầu', '🧭 Opening assessment')}
                  />
                  {/* Green is a claim. It is only earned when something was
                      actually measured and came back clean — a report that
                      graded nothing gets amber, not a pat on the back. */}
                  <div style={{
                    fontSize: 13, marginBottom: 10,
                    color: plan.seo.failing ? 'var(--cfca5a5)'
                      : plan.seo.unknown ? '#f59e0b'
                        : '#22c55e',
                  }}>{plan.seo.headline}</div>

                  {plan.seo.checks.map((c) => {
                    const st = STATE_STYLE[c.state];
                    return (
                      <div key={c.key} style={{ padding: '9px 0', borderTop: '1px solid var(--line)' }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>{c.title}</span>
                          <span style={{ fontSize: 10, padding: '1px 7px', borderRadius: 20, background: st.bg, color: st.fg }}>{st.text}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ccbd5e1)', lineHeight: 1.5, marginTop: 2 }}>{c.finding}</div>
                        {c.action && (
                          <div style={{ fontSize: 12, color: 'var(--ce2e8f0)', lineHeight: 1.5, marginTop: 3 }}>
                            <strong style={{ color: 'var(--ink-good)' }}>{T('Làm', 'Do')}:</strong> {c.action}
                          </div>
                        )}
                        {c.why && <div style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.45, marginTop: 2 }}>{c.why}</div>}
                      </div>
                    );
                  })}

                  {/* Said out loud rather than quietly folded into a score. */}
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--c334155)' }}>
                    <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--c64748b)', marginBottom: 5 }}>
                      {T('Phần này KHÔNG đo được', 'What this cannot see')}
                    </div>
                    {plan.seo.blindSpots.map((b, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--c64748b)', lineHeight: 1.55, marginBottom: 3, fontStyle: 'italic' }}>{b}</div>
                    ))}
                  </div>
                </div>
              )}

              {!plan?.ads && !plan?.seo && (
                <div style={{ ...ui.card, textAlign: 'center', padding: '26px 20px', color: 'var(--c94a3b8)', fontSize: 14, lineHeight: 1.6 }}>
                  {T('Chưa tính được kế hoạch quảng cáo. Cần tỷ lệ ăn chia thợ và ít nhất vài chục lịch hẹn.',
                     'No ad plan yet — needs the commission rate and a few dozen bookings.')}
                </div>
              )}
            </>
          )}

          {tab === 'calendar' && (
            <>
              {/* ---- what is coming, and what to prepare ---- */}
              {!!plan?.events?.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 10 }}>
                    📅 {T('Sắp tới', 'Coming up')}
                  </div>
                  {plan.events.slice(0, 4).map((e) => (
                    <div key={e.name} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '7px 0', borderTop: '1px solid var(--line)' }}>
                      <div style={{ flex: '0 0 66px' }}>
                        <div style={{ fontSize: e.daysAway < 0 ? 13 : 16, fontWeight: 700, color: e.daysAway <= 14 ? 'var(--ink-warn)' : 'var(--ca5b4fc)', lineHeight: 1.1 }}>
                          {e.daysAway < 0 ? T('Đang diễn ra', 'On now') : e.daysAway}
                        </div>
                        {e.daysAway >= 0 && <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>{T('ngày nữa', 'days')}</div>}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
                          {e.name}
                          {/* The day it lands on. "2 ngày nữa" is a countdown;
                              a person schedules against a date. */}
                          {holidayDate(e.date, vi) && (
                            <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--c64748b)', marginLeft: 8 }}>
                              {holidayDate(e.date, vi)}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.5 }}>{e.note}</div>
                        {e.daysAway <= 21 && e.daysAway >= 0 && (
                          <div style={{ fontSize: 12, color: 'var(--ink-warn)', marginTop: 2 }}>
                            {T('Nên bắt đầu đăng bài từ bây giờ', 'Start posting about this now')}
                          </div>
                        )}
                        {/* An approximate date must never be read as a fact — school
                            start weeks differ by district, not just by state. */}
                        {e.precision === 'approximate' && e.caveat && (
                          <div style={{ fontSize: 12, color: 'var(--c64748b)', marginTop: 3, fontStyle: 'italic' }}>
                            {T('Ngày ước lượng', 'Approximate')} — {e.caveat}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* ---- the six-month calendar ----
                   Separate from "Sắp tới" on purpose: that card is what to act on this
                   month, this one is what to order stock and book staff for. */}
              {!!plan?.calendar?.length && (
                <div style={{ ...ui.card, marginBottom: 14, padding: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)', marginBottom: 2 }}>
                    📆 {T('Lịch ngày lễ 6 tháng tới', 'Next six months')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c64748b)', marginBottom: 8, lineHeight: 1.5 }}>
                    {plan.region?.known
                      ? T(`Đã lọc theo ${plan.region.label} — ngày lễ riêng của bang cũng nằm trong này`, `Filtered for ${plan.region.label}`)
                      : T('Chỉ gồm dịp áp dụng ở mọi nơi, vì chưa biết tiệm ở bang nào', 'Nationwide dates only — state unknown')}
                  </div>
                  {plan.calendar.map((e) => (
                    <div key={`${e.name}-${e.daysAway}`} style={{
                      display: 'flex', gap: 10, alignItems: 'baseline', padding: '6px 0',
                      borderTop: '1px solid var(--line)',
                    }}>
                      {/* The date is what a person plans around; the countdown
                          is only how far off it is. So the date leads. */}
                      <div style={{ flex: '0 0 104px' }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: e.daysAway <= 30 ? 'var(--ink-warn)' : 'var(--ccbd5e1)' }}>
                          {holidayDate(e.date, vi) || (e.daysAway < 0 ? T('đang diễn ra', 'on now') : '')}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--c64748b)' }}>
                          {e.daysAway < 0 ? T('đang diễn ra', 'on now') : `${T('còn', 'in')} ${e.daysAway} ${T('ngày', 'days')}`}
                          {!!e.spanDays && e.spanDays > 0 && ` · ${e.spanDays} ${T('ngày', 'days')}`}
                        </div>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, color: 'var(--ce2e8f0)' }}>
                          {e.name}
                          {e.scope === 'regional' && (
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 6px', borderRadius: 20, background: 'var(--c451a03)', color: 'var(--cfde68a)' }}>
                              {T('riêng khu vực', 'local')}
                            </span>
                          )}
                          {e.scope === 'cultural' && (
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 6px', borderRadius: 20, background: 'var(--c1e293b)', color: 'var(--c94a3b8)' }}>
                              {T('tuỳ tệp khách', 'if it fits')}
                            </span>
                          )}
                          {e.precision === 'approximate' && (
                            <span style={{ fontSize: 10, marginLeft: 6, color: 'var(--c64748b)' }}>{T('· ngày ước lượng', '· approx')}</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--c94a3b8)', lineHeight: 1.45 }}>{e.note}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {!isMobile && !wideTab && (
          <aside style={{
            position: 'sticky', top: 8, display: 'flex', flexDirection: 'column', gap: 12,
            // Bounded to the viewport so the column cannot outgrow the screen —
            // a sticky element taller than the window scrolls away, taking the
            // chat with it, which is the one thing a docked chat must not do.
            // The summary cards scroll inside their own strip; the thread keeps
            // its height, because reading three messages at a time is what made
            // the first version useless.
            height: 'calc(100dvh - 16px)',
            overflow: 'hidden',
          }}>
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 12,
              overflowY: 'auto', flex: '0 1 auto', minHeight: 0,
            }}>
            {regionCard}
            {plan?.week && (
              <div style={{ ...ui.card, padding: 14 }}>
                <div style={{ fontSize: 12, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 5 }}>
                  {T('Trọng tâm tuần', 'This week’s aim')}
                </div>
                <div style={{ fontSize: 14, color: 'var(--ca5b4fc)', lineHeight: 1.5 }}>{plan.week.focus}</div>
                <button
                  onClick={() => setTab('week')}
                  style={{ ...ui.primaryBtn, marginTop: 10, width: '100%', background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)' }}
                >
                  {T('Xem kế hoạch tuần', 'Open the week')}
                </button>
              </div>
            )}
            {!!plan?.events?.length && (
              <div style={{ ...ui.card, padding: 14 }}>
                <div style={{ fontSize: 12, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 6 }}>
                  {T('Sắp tới', 'Coming up')}
                </div>
                {plan.events.slice(0, 3).map((e) => (
                  <div key={e.name} style={{ display: 'flex', gap: 8, padding: '4px 0', fontSize: 13 }}>
                    <span style={{ flex: '0 0 60px', color: e.daysAway <= 14 ? 'var(--ink-warn)' : 'var(--c64748b)', fontSize: 12 }}>
                      {e.daysAway < 0 ? T('đang có', 'on now') : `${e.daysAway} ${T('ngày', 'd')}`}
                    </span>
                    <span style={{ color: 'var(--ce2e8f0)', minWidth: 0 }}>{e.name}</span>
                  </div>
                ))}
                <button
                  onClick={() => setTab('calendar')}
                  style={{ ...ui.primaryBtn, marginTop: 8, width: '100%', background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)' }}
                >
                  {T('Xem dịp lễ 6 tháng tới', 'Holidays — next six months')}
                </button>
              </div>
            )}
            {/* The same discount headline used to sit here AND on Today AND
                above the break-even sums — three copies of one sentence, which
                reads as three separate recommendations. It stays where the work
                is, and this rail only carries it on the tabs that do not. */}
            {plan?.offer && tab !== 'today' && tab !== 'audience' && (
              <div style={{ ...ui.card, padding: 14, borderColor: plan.offer.kind === 'raise-price' ? '#22c55e' : 'var(--c334155)' }}>
                <div style={{ fontSize: 12, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--c64748b)', marginBottom: 5 }}>
                  {T('Khuyến mãi', 'Discount call')}
                </div>
                <div style={{ fontSize: 14, color: plan.offer.kind === 'raise-price' ? 'var(--ink-good)' : 'var(--ca5b4fc)', lineHeight: 1.5 }}>
                  {plan.offer.headline}
                </div>
                <button
                  onClick={() => setTab('audience')}
                  style={{ ...ui.primaryBtn, marginTop: 10, width: '100%', background: 'transparent', border: '1px solid var(--c475569)', color: 'var(--c94a3b8)' }}
                >
                  {T('Xem tính lãi & cách làm', 'See the maths and the plays')}
                </button>
              </div>
            )}

            </div>

            {/* The shared thread, docked. Last in the column so the plan's own
                cards stay at the top where the eye starts, and it takes the rest
                of the height — which on this screen was empty anyway. */}
            <TeamChatDock token={token} unread={unread.total} vi={vi} salonName={plan?.identity?.label} />
          </aside>
        )}
      </div>
    </section>
  );
}

/**
 * THE CAMPAIGN REVIEW, ON THE TEAM'S SCREEN.
 *
 * WHAT THIS REPLACES: nothing. That is the point.
 *
 * The salon's ads card promises a review on day 7 and day 14 and a short
 * message with three numbers in it. There was no record that a campaign
 * existed, so nothing was ever due, so a staff member covering a dozen shops
 * had no way of knowing which one she owed a report to — and the promise
 * printed above the owner's yes button had never once been kept.
 *
 * Three states, and the first is the one that matters most:
 *   - agreed but never switched on: the loudest box on the page, with the
 *     number of days it has been sitting there;
 *   - running, review not due yet: one quiet line saying which day it falls on;
 *   - review due or overdue: the numbers, what to do about them BEFORE
 *     sending, and the message already written.
 *
 * The message has exactly one blank — "bên em đã đổi ___" — and the box that
 * fills it is required before the review can be ticked. A review that changed
 * nothing says we watched, and watching is not what the shop is paying for.
 */
function CampaignReview({ review, token, vi, onDone }: {
  review: AdsReview; token: string | null; vi: boolean; onDone: () => void | Promise<void>;
}) {
  const T = (v: string, e: string) => ind(vi ? v : e);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const post = async (path: string, body: Record<string, unknown>) => {
    if (!token) return;
    setBusy(true); setErr(null);
    try { await apiFetch(path, { method: 'POST', token, body }); await onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : T('Không lưu được', 'Could not save')); }
    finally { setBusy(false); }
  };

  const ghost = {
    padding: '9px 14px', borderRadius: 8, border: '1px solid var(--c475569)',
    background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  } as const;
  const box = (bg: string, bd: string) => ({
    ...ui.card, marginBottom: 14, padding: 16, background: bg, borderColor: bd,
  });

  // ---- agreed, never started ------------------------------------------------
  if (!review.started) {
    return (
      <div style={box('rgba(239,68,68,.07)', '#ef4444')}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-bad)' }}>
          ⚠️ {T('Tiệm đã duyệt ngân sách — chưa ai bật chiến dịch', 'The shop approved the budget — nobody has switched it on')}
        </div>
        <div style={{ fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.6, marginTop: 6 }}>
          {T(`Đợt chạy ${review.days} ngày. Mọi mốc soi lại đếm từ ngày bật, nên trước khi bấm nút này thì lời hứa "ngày thứ 7 bên em báo tiệm" chưa có ngày nào để đếm.`,
             `A ${review.days}-day run. Every review date counts from the day it goes live, so until this is pressed the "day 7" promise has no day to count from.`)}
        </div>
        <button
          disabled={busy || !token}
          onClick={() => post('/content/ads-campaign/start', {})}
          style={{ ...ui.primaryBtn, marginTop: 11 }}
        >{busy ? '…' : T('Chiến dịch đã chạy — bắt đầu tính từ hôm nay', 'It is live — start counting from today')}</button>
        {err && <div style={{ fontSize: 12, color: 'var(--ink-bad)', marginTop: 7 }}>{err}</div>}
      </div>
    );
  }

  const r = review.report;

  // ---- running, nothing due yet --------------------------------------------
  if (!r) {
    const next = review.next;
    return (
      <div style={box('var(--c0f172a)', 'var(--c334155)')}>
        <div style={{ fontSize: 14, color: 'var(--ccbd5e1)', lineHeight: 1.6 }}>
          {next
            ? T(`Chiến dịch đang chạy. Lần soi tiếp theo: ngày thứ ${next.dayNumber} — ${next.dueDate} (còn ${Math.abs(next.lateDays)} ngày).`,
                `Campaign running. Next review: day ${next.dayNumber} — ${next.dueDate}, in ${Math.abs(next.lateDays)} days.`)
            : T('Chiến dịch đã soi đủ cả hai lần. Không còn gì đến hạn.', 'Both reviews are done. Nothing outstanding.')}
        </div>
      </div>
    );
  }

  const late = review.next?.lateDays ?? 0;
  const bad = r.verdict === 'losing';
  const tone = bad ? '#ef4444' : late > 0 ? '#f59e0b' : 'var(--c334155)';

  return (
    <div style={box(bad ? 'rgba(239,68,68,.06)' : late > 0 ? 'rgba(245,158,11,.06)' : 'var(--c0f172a)', tone)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ce2e8f0)' }}>
          📊 {T(`Đến hạn soi — ngày thứ ${r.dayNumber}/${review.days}`, `Review due — day ${r.dayNumber} of ${review.days}`)}
        </div>
        {late > 0 && (
          <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 9px', borderRadius: 999, background: 'rgba(245,158,11,.18)', color: 'var(--ink-warn)' }}>
            {T(`trễ ${late} ngày`, `${late} days late`)}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', marginTop: 10 }}>
        {r.figures.map((f, i) => (
          <div key={i}>
            <div style={{ fontSize: 24, fontWeight: 700, color: i === 2 && bad ? 'var(--ink-bad)' : 'var(--ce2e8f0)' }}>{f.value}</div>
            <div style={{ fontSize: 12, color: 'var(--c64748b)' }}>{f.label}</div>
          </div>
        ))}
      </div>

      {/* What to DO, above the message — because a report sent before the fix
          is a report that says we watched. */}
      <div style={{
        marginTop: 11, padding: '9px 11px', borderRadius: 8,
        background: bad ? 'rgba(239,68,68,.12)' : 'rgba(99,102,241,.12)',
        border: `1px solid ${bad ? 'rgba(239,68,68,.5)' : 'rgba(99,102,241,.45)'}`,
      }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: bad ? 'var(--ink-bad)' : 'var(--ink-link)' }}>
          {T('Làm cái này trước khi gửi', 'Do this before you send')}
        </div>
        <div style={{ fontSize: 13, color: 'var(--ce2e8f0)', lineHeight: 1.55, marginTop: 3 }}>{r.doNext}</div>
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: 'var(--ink-faint)', marginTop: 12 }}>
        {T('Tin nhắn gửi tiệm', 'The message to send')}
      </div>
      <div style={{
        fontSize: 13, color: 'var(--ccbd5e1)', lineHeight: 1.65, marginTop: 4, whiteSpace: 'pre-line',
        padding: '9px 11px', borderRadius: 8, background: 'var(--c0b1120)', border: '1px solid var(--line-strong)',
      }}>{r.message.replace('___', note.trim() || '___')}</div>

      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={T('Tuần này bên em đã đổi gì? (bắt buộc)', 'What did you change this week? (required)')}
        style={{ ...ui.input, marginTop: 9, width: '100%' }}
      />

      <div style={{ display: 'flex', gap: 8, marginTop: 9, flexWrap: 'wrap' }}>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(r.message.replace('___', note.trim() || '___'));
            setCopied(true); window.setTimeout(() => setCopied(false), 1600);
          }}
          style={ghost}
        >{copied ? T('✓ Đã sao chép', '✓ Copied') : T('Sao chép tin nhắn', 'Copy the message')}</button>
        <button
          disabled={busy || !token || !note.trim()}
          title={!note.trim() ? T('Phải ghi đã đổi gì — "bên em có nhìn" không phải dịch vụ tiệm trả tiền', 'Say what you changed — "we watched it" is not the service') : ''}
          onClick={() => post(`/content/ads-campaign/review/${r.dayNumber}`, { note: note.trim() })}
          style={{ ...ui.primaryBtn, opacity: note.trim() ? 1 : .5 }}
        >{busy ? '…' : T('Đã gửi tiệm — đánh dấu xong', 'Sent — mark it done')}</button>
      </div>
      {err && <div style={{ fontSize: 12, color: 'var(--ink-bad)', marginTop: 7 }}>{err}</div>}
    </div>
  );
}

/** rt293: stop an upload in progress. */
const cancelUploadBtn: React.CSSProperties = {
  minHeight: 42, padding: '0 14px', borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: 'pointer',
  border: '1px solid var(--ink-bad)', background: 'transparent', color: 'var(--ink-bad)', fontFamily: 'inherit',
};


/** rt499 — "Điền gợi ý": fill the EMPTY days of the month from the agency's rotation and the salon's problems; link the posts already scheduled. */
function PlanFillBar({ month, token, vi, onDone }: { month: string; token: string | null; vi: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const T = (v: string, e: string) => (vi ? v : e);
  // rt547: posts a month follow the salon's package.
  // rt550: a package is sold by the month ("m:15") or by the week ("w:3:2" = 3 photo posts + 2 videos a week)
  const [per, setPer] = useState<string | null>(null);
  const keyOf = (r: { perMonth: number; week?: { photos: number; videos: number } | null }) => (r.week ? `w:${r.week.photos}:${r.week.videos}` : `m:${r.perMonth}`);
  useEffect(() => {
    if (!token) return;
    apiFetch<{ perMonth: number; week?: { photos: number; videos: number } | null }>('/growth/posts-per-month', { token }).then((r) => setPer(keyOf(r))).catch(() => setPer('m:15'));
  }, [token]);
  async function changePer(key: string) {
    if (!token || key === per) return;
    if (key === 'w:0:0') { setMsg(T('⚠ Cần ít nhất 1 bài hoặc 1 video mỗi tuần.', '⚠ At least 1 post or video a week.')); return; }
    { const [k0, p0, v0] = key.split(':'); if (k0 === 'w' && Number(p0) + Number(v0) > 7) { setMsg(T('⚠ Tối đa 7 bài mỗi tuần (bài post + video).', '⚠ At most 7 a week (posts + videos).')); return; } }
    setBusy(true); setMsg(null);
    const [kind, a, b] = key.split(':');
    const body = kind === 'w' ? { perMonth: 15, week: { photos: Number(a), videos: Number(b) }, month } : { perMonth: Number(a), week: null, month };
    try {
      const r = await apiFetch<{ perMonth: number; week?: { photos: number; videos: number } | null; fill?: { added: number; refreshed?: number } }>('/growth/posts-per-month', { method: 'PATCH', token, body });
      setPer(keyOf(r));
      const label = r.week ? T(`${r.week.photos} bài + ${r.week.videos} video mỗi tuần`, `${r.week.photos} posts + ${r.week.videos} videos a week`) : T(`${r.perMonth} bài/tháng`, `${r.perMonth} posts a month`);
      setMsg(T(`Đã đổi sang ${label}. Plan đã sắp lại đúng số bài mỗi tuần; ngày đã có bài, khách đã duyệt hoặc team tự viết ý riêng được giữ.`, `Now ${label}. Untouched auto days were rearranged; days the team edited are kept.`));
      onDone();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'error'); }
    finally { setBusy(false); }
  }
  async function go() {
    if (!token) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch<{ added: number; linked: number; refreshed?: number; blocked?: string | null }>('/growth/plan-fill', { method: 'POST', token, body: { month } });
      if (r.blocked) { setMsg(`⚠ ${r.blocked}`); onDone(); return; }
      setMsg(T(`Đã sắp lại theo gói: ${r.added} ngày mới, ${r.refreshed ?? 0} ngày viết lại hoặc bỏ cho đúng số bài, nối ${r.linked} bài đã lên lịch. Ngày đã có bài, khách đã duyệt hoặc team tự viết ý riêng được giữ.`, `Laid out to the package: ${r.added} new, ${r.refreshed ?? 0} rewritten or removed, ${r.linked} linked. Days with a post, a client answer or the team's own idea are kept.`));
      onDone();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'error'); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10, fontSize: 12, color: 'var(--c94a3b8)' }}>
      <button type="button" disabled={busy} onClick={() => void go()}
        style={{ fontFamily: 'inherit', minHeight: 32, padding: '0 12px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'transparent', color: 'var(--ce2e8f0)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
        {busy ? T('Đang sắp…', 'Laying out…') : T('Sắp lại theo gói', 'Lay out to the package')}
      </button>
      {(() => {
        // rt570: the package is set as posts a week + videos a week; the plan is spread over each Mon–Sun week from these two numbers.
        const [kind, a1, b1] = (per ?? 'm:15').split(':');
        const photos = kind === 'w' ? Number(a1) : Math.max(1, Math.round(Number(a1) / 4.3) - 1);
        const videos = kind === 'w' ? Number(b1) : 1;
        const sel = { minHeight: 36, padding: '0 8px', borderRadius: 8, border: '1px solid var(--c334155)', background: 'var(--c0f172a)', color: 'var(--cf1f5f9)', fontSize: 13, fontFamily: 'inherit' } as const;
        const opts = [0, 1, 2, 3, 4, 5, 6, 7];
        return (
          <>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              {T('Bài post/tuần', 'Posts a week')}
              <select value={photos} disabled={busy || per === null} onChange={(e) => void changePer(`w:${e.target.value}:${videos}`)} style={sel}>
                {opts.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              {T('Video/tuần', 'Videos a week')}
              <select value={videos} disabled={busy || per === null} onChange={(e) => void changePer(`w:${photos}:${e.target.value}`)} style={sel}>
                {opts.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <span>{kind === 'w'
              ? T(`Mỗi tuần (thứ 2–CN) đúng ${photos} bài post + ${videos} video, rải đều theo ngành. Tuần lẻ đầu/cuối tháng chia theo số ngày. Chỉ điền ngày trống, không đè ngày team đã sửa; ngày team xoá không bị điền lại.`, `Each Mon–Sun week gets exactly ${photos} posts + ${videos} videos, spread by trade. Partial weeks get a share by days. Only empty days; never over the team's edits.`)
              : T(`Gói đang tính theo tháng (${a1} bài/tháng). Chọn số bài và video mỗi tuần để máy chia đúng gói.`, `The package is monthly (${a1} a month). Pick posts and videos a week so the plan follows it exactly.`)}</span>
          </>
        );
      })()}
      {msg && <span style={{ color: msg.startsWith('⚠') ? 'var(--ink-warn)' : 'var(--ink-good)' }}>{msg}</span>}
    </div>
  );
}
