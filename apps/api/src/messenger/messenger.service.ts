import { rescueOpen } from './turn-shift';
import { FloodGuard, injectionRule } from './abuse-guard';
import { CHAT_AUDIO_HOSTS, transcribeAudio } from '../common/transcribe';
import { FOLD_FROM, FOLD_TO, searchPattern } from './thread-search';
import { customerEmailFrom, customerPhoneFrom, phoneKeyOf, prospectContact, prospectDays } from './prospects';
import { logRowsFrom, olderThan, turnsFromLog, type LogRow } from './message-log';
import { personWindowReason, shutByMeta } from './window-shut';
import { answeredDoubleTap, personAnsweredSince } from './reply-guard';
import { GRAPH_MSG_FIELDS, GRAPH_MSG_FIELDS_PLAIN, graphLine, isRateLimited, isTooMuchData, resumable, smallerPage, PULL_CHECKPOINT, PULL_DONE, PULL_STARTED, type GraphMsg, type PullCheckpoint } from './history-pull';
import { COMMENT_ONLY_REASON, UNREACHABLE_REASON, commentOnly, pickComment, postIdFromNotice, type GraphComment } from './comment-reply';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { onSale, salePrice } from '../common/discount';
import { discountRules, promoKnowledge, type PromoInputs } from './promo-knowledge';
import { cleanPerks, NEARBY_PERKS_KEY } from '../settings/nearby-perks';
import { cleanOffers, NEW_OFFERS_KEY, offerLines } from '../settings/new-client-offers';
import { cleanHouse, HOUSE_KEY, houseLines } from '../settings/house-offers';
import { kitOf } from '../settings/trade-kit';
import { loadPromos } from '../promotions/promo-read';
import { promotionLines } from '../promotions/promo-run';
import { aiPriceText } from '../common/price-label';
import { AiBrainService } from '../ai-brain/ai-brain.service';
import { withPhotoSwitch } from './photo-switch';
import { conversationLanguage as brainConversationLanguage } from '../ai-brain/brain-rules';
import type { Lang as BrainLang } from '../ai-brain/brain-settings';
import { isPagePostChange, requestChannelSync } from '../marketing/sync-signals';
import { chosenIndustry, personaWithMenu, tradeVoiceRule } from '../common/business-persona';
import { statesPrice, noQuoteLine, NO_QUOTE_RULE, CONSULT_RULE, policyOf, readsLikeABrochure, type QuotePolicy } from './quote-guards';
import { ungroundedMoney, priceCorrection, priceHoldLine } from './price-grounding';
import { briefPrompt, briefTranscript, canBrief, parseBrief, type BriefTurn, type HandoffBrief } from './handoff-brief';
import { SURVEY_KEY, shouldAskSurvey, surveyAnswer, surveyAsk, surveyBadPush, surveyPending, surveySettingFrom, surveyThanks, type SurveyRating, type SurveyTurn } from './chat-survey';
import { HardBudget, hardTurnReason, modelForTurn } from '../common/hard-turn';
import { namesAndPricesOnly } from './package-list-guard';
import { SILENCE_CHECK, silenceNeedsSecondLook } from './silence-check';
import { greetingDefault } from './greeting-default';
import { trimWindow } from './history-window';
import { languageCorrection, replyLanguageOff } from './reply-lang-check';
import { CORRECTION_RULE, leaksCorrection, stripLeak, ownerAnswersOnly, secondReaderPrompt, secondReaderSaysLeak, wasCorrected } from './correction-guard';
import { buildTrace, traceFrom, type ReplyTrace, type TraceCandidate } from './reply-trace';
import { REPLY_STYLE_RULE, SALES_FLOW_RULE, afterCardsText, dropStrayParticle, tidyReply, splitBubbles, cleanChoices, quickRepliesFor, choicesAsText, cleanCards, cardElement, cardText, cardTapLine, INFO_PREFIX, CMP_PREFIX, SALES_NOT_READY_RULE } from './reply-style';
import { onBotCatchUp, requestBotCatchUp } from './bot-refresh';
import { isUnknownReply } from './knowledge-gaps';
import { dayKeyTz } from '../common/salon-time';
import { formatMoneyShort, localeForCountry } from '../common/money';
import {
  killsTheLead, dodgesTheQuestion, guessesGender, disclosesBeforeQualifying, hasIdentitySignal,
  claimsFreshStart, safeHandoffReply,
} from './sales-guards';
import { ownershipOf, waitingMinutes, replyWindow, customerWroteLast, DEFAULT_ACTIVE_MINS } from './thread-ownership';
import { chatStateBlock, partsBlock } from './conversation-state';
import { AI_NOTE_AUTHOR, aiWhyCurrent, aiWhyFor, aiWhyNote, isAiWhyNote, readAiWhy, type AiWhy } from './ai-why';
import { blockMessage, customerLastWroteAt, replyWindowState, windowState } from './human-agent';
import { mergeHistory, isHidden, turnKeys, metaRole } from './history-merge';
import { KnowledgeGapsService } from './knowledge-gaps.service';
import { igCustomer, igVerdict } from './instagram-status';
import { decideFollowUp, threadStateFrom, contextualNudge, followUpSettingsFrom, isNudgeLine, saysStop, CHAT_FOLLOWUP_KEY, WINDOW_MS, type StoredTurn } from './followup';
import { claimsBooked, vagueAvailability, mayTalkAsBooked, notBookedYetLine, BOOKED_CORRECTION, VAGUE_CORRECTION, repeatCorrection, notRepeatLine, asksQuestion, aboutTheBooking, isBookingRecap, questionFirstCorrection, answersBeforeRecap, endsOnFiller, customerWrappingUp, FILLER_CORRECTION, EMPTY_CORRECTION, wroteNothing } from './booking-guards';
import { fetchZaloProfile, sendZaloText, ZALO_SEND_TRACE_KEY, sendZaloImage } from './zalo-oa';
import { isWebPage, webPageId } from './web-chat';
import {
  metaAttachments, imageUrls, describeMedia, heardText, visionRule, nonImageRule, imageMediaType, IMAGE_MAX_BYTES, localizeStage, type InboundMedia,
} from './inbound-media';
import { cleanTurns, cutText } from './well-formed';
import { escalationPush, fallbackText, heldPush, isTransientStatus, needsAnswer, sendFailedPush, silentQuestionPush } from './agent-fallback';
import { conversationLang, defaultLangForMarket, localeForLang, replyLangRule, sayIn, type ReplyLang } from '../common/reply-language';
import {
  sharedAiHealth, recordAiSuccess, recordAiFailure, shouldAlert, markAlerted, aiAlertLine,
} from './ai-health';
import { chat as llmChat, openAiEnabled, type ChatMessage, type ToolDef, type TextBlock } from '../common/llm';
import { AiInstructionsService, instructionChannel } from '../ai-brain/instructions.service';
import { correctionFor, hotBlock, labelOf, lastResort, wordsBlock } from '../ai-brain/instructions';
import { questionAnswered } from './knowledge-gaps';
import { detectLanguage as detectBrainLanguage } from '../ai-brain/brain-rules';
import { withBookingLink, linkLines, linkToAttach } from './booking-link';
import { FbPageRow, FbPagesBody, walkFbPages } from './fb-pages';
import { runLimited } from './run-limited';
import { isSameVisit, servicesAsked, type OpenVisit } from './one-visit';
import { PartyAvailabilityService } from '../bookings/party-availability.service';
import { aiBookingNote, noteLangForMarket, type AiChannel } from '../bookings/ai-booking-note';
import { leadDossier, rawMemoryFallback, LeadFacts, customerDossier, type KnownCustomer } from './lead-memory';
import { habitLine, profileFrom } from '../common/customer-profile';
import { InboxEventsService } from './inbox-events.service';
import { PhotoLibraryService, sentUrls } from './photo-library.service';
import { ChatPayService } from './chat-pay.service';
import { StaffAlertsService } from './staff-alerts.service';
import { adIdOf, isAdThread, parseStaffCommand, turnDueAt } from './staff-alerts';
import { maskPhone } from './turn-team';
import { isKind as isPhotoKind, toolAnswer as photoToolAnswer, wordsOf as wordsOfPhoto, type PhotoKind } from './photo-library';
import { PushService } from '../push/push.service';
import { pushPayload } from '../notifications/push-payload';
import { ChatTurnsService, settingsOf as turnSettingsOf } from './chat-turns.service';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppointmentStatus, NotificationChannel, UserRole } from '@prisma/client';
import { BookingsService, walkInOnlyMessage } from '../bookings/bookings.service';
import { SettingsService } from '../settings/settings.service';
import { CreateBookingDto } from '../bookings/dto/create-booking.dto';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { mergeBurst, alreadySaid, BURST_MS, MAX_SUPERSEDE, mayDropReply, repeatCount, repeatVerdict, repeatWasAnswered, burstWaitMs, settleMs, MAX_MERGE, holdUntilMs, dropKind, needsPause, ABANDONED } from './burst';
import { TurnClock } from './turn-timing';
import { repairCandidate } from './quick-repair';
import { dryToolResult, LEAD_NEEDS_NAME, type DryRunResult } from './dry-run';
import { supportsSenderAction, senderActionBody, typingStep, notePresence, TYPING_REFRESH_MS, SEEN_TO_TYPING_MS, type SenderAction } from './presence';
import { AiReleaseService } from '../common/ai-release.service';
import { SILENT, HELD, isSilent, outboundVerdict, silentOnCloser, isCloser, isNoReply, NO_REPLY_RULE, withoutBadSentences } from './outbound-guard';
import { mayAnswerMirrored, rescueVerdict } from './rescue-stuck';
import { isMetaAdGreeting, isMetaSystemLine, isMetaAiLine } from './meta-system-lines';
import { AD_HOLD_RETRY_MS, FRESH_RETRY_AFTER_MIN, describeRefusal, freshWindowRefusal, readSendRefusal, retryableRefusal, retryNote, type GraphError } from './send-errors';
import { nextRetry, resendVerdict } from './late-resend';
import { echoKind, lastStampOf, maxOf, ownEcho, automationAfterCustomer, automationAnsweredPrompt, automationAnswered } from './automation-echo';
import { publishGrantFrom } from './publish-grant';
import { classifyPageError, pageHealthText, shouldAlert as shouldAlertPage, type PageHealth } from './page-health';
import { AiUsageService } from '../common/ai-usage.service';
import { readWebsite, readFacebookPage, SiteReadError } from '../common/site-reader';
import { carouselTitles, packageFromPayload, packagePayload, tapAsCustomerLine } from './package-cards';
import { oauthBase, bookingUrl } from '../common/public-url.util';
import { staffLabel } from './staff-name';
import { BOOKED_HERE_KEY, PRIVACY_REFUSAL, isAnonymousChannel, mayChangeBooking, rememberIds, visibleBookings } from './booking-privacy';
import { agentModel, forModel } from '../common/ai-model';
import { usageAllowed } from '../billing/usage-gate-hook';
import { pickSavedAnswer } from '../ai-brain/answers-only';
import type { Instruction, InstructionChannel } from '../ai-brain/instructions';

// A blank/masked secret must never overwrite a stored Page token.
function cleanSecret(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || /^[•*·.\s]+$/.test(t)) return null;
  return t;
}

/** Convert a salon-local wall time ("2026-07-10T14:00") to the correct UTC ISO
 *  instant for the salon's timezone (handles DST). */
function wallToUtcISO(local: string, tz: string): string {
  const clean = local.replace('Z', '').trim();
  const [datePart, timePartRaw] = clean.split('T');
  const [y, mo, d] = datePart.split('-').map(Number);
  const [h, mi] = (timePartRaw || '00:00').split(':').map(Number);
  const asUtc = Date.UTC(y, (mo || 1) - 1, d || 1, h || 0, mi || 0);
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const parts = dtf.formatToParts(new Date(asUtc));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const localFromUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') === 24 ? 0 : get('hour'), get('minute'));
    const offset = localFromUtc - asUtc; // ms the zone is ahead of UTC
    return new Date(asUtc - offset).toISOString();
  } catch {
    return new Date(asUtc).toISOString();
  }
}

/** rt229: how a "Kéo tin cũ" pull is going (the status the owner sees). */
type HistoryJob = { running: boolean; days: number; startedAt: string; finishedAt: string | null; scanned: number; imported: number; updated: number; error: string | null; resumed: boolean; pages: number; waiting: string | null };

type Turn = {
  role: 'user' | 'assistant'; content: string; at?: string; manual?: boolean; failed?: boolean;
  /** Meta's refusal of this reply, in plain words (./send-errors). */
  sendError?: string | null;
  /** What this AI reply was built from (./reply-trace) — staff Inbox only. */
  why?: ReplyTrace | null;
  /**
   * Where this AI reply's time went, in milliseconds: w = from the customer's
   * message to the moment the AI started on it (the gathering wait), t = the
   * AI working (model, tools, checks), s = handing it to the channel. For the
   * platform's speed report (./bot-report fleet) — never shown to a customer.
   * Since 18/11/2026 the working time is also split (./turn-timing): p preparing,
   * m the model writing, j checking the draft, k tools, n model calls, r drafts
   * written again; and h = a finished reply held until the customer's pause was over.
   */
  ms?: { w: number; t: number; s: number; h?: number; p?: number; m?: number; j?: number; k?: number; n?: number; r?: number } | null;
  /** The one-tap survey (./chat-survey): 'ask' on our question, the rating on the customer's answer. */
  survey?: 'ask' | SurveyRating;
  /**
   * A reply Meta refused seconds after the customer wrote ("outside of allowed
   * window"): kept and sent again on a schedule (send-errors FRESH_RETRY_AFTER_MIN)
   * by the rescue sweep. `first` = the first refusal, `n` = resends done, `next` = when.
   */
  retry?: { first: string; n: number; next: string; customerAt?: string | null; tries?: number } | null;
  /** Delivered by a later resend (after Meta first refused it). */
  lateAt?: string | null;
  /** First name of the teammate who typed a manual reply. Inbox only - the
   *  public web-chat view and the model's prompt never read it. */
  by?: string | null;
  /**
   * Who sent a line Lumio did not write: 'page' = mirrored in from the Page
   * (Business Suite, another tool); 'automation' = the Page's own automation
   * (welcome message, instant/FAQ reply — it echoed seconds after the
   * customer or a Meta notice, faster than anyone types); 'meta-ai' = Meta's
   * Business AI ("Your AI agent will respond.").
   */
  source?: 'page' | 'automation' | 'meta-ai';
  /** A follow-up the bot sent after the customer went quiet (see ./followup). */
  nudge?: boolean;
  /** Set on a customer turn written the moment it arrived (before the bot's
   *  reply), so the reply step can recognise it instead of adding it again. */
  rid?: string;
  /** Meta's message id. Lets mergeHistory join our copy to Meta's on the id
   *  rather than on the text — see markManual in ./history-merge. */
  messageId?: string | null;
  /** Photo URLs the customer attached to this turn — shown in the inbox, looked at once by the model. */
  images?: string[];
  /** What else came with it (sticker, voice, file), for the stage direction. */
  media?: InboundMedia[];
  /**
   * What the customer's photo SAID, read once when it arrived: the text on a
   * business card, the name and address on a Maps screenshot, the prices on a
   * menu. The model sees a picture only on the turn it lands; without this,
   * one message later the bot had forgotten a card it had just read aloud.
   */
  note?: string;
};

/** Marker the photo reader puts in front of a business it can identify. */
const PHOTO_SHOP = 'DOANH NGHIỆP:';
/** A turn as the model reads it: the photo's note rides with the words. */
const withNote = (t: { content: string; note?: string }) =>
  (t.note ? `${t.content}\n[Nội dung ảnh khách gửi (hệ thống đã đọc): ${t.note}]` : t.content);
type Channel = 'messenger' | 'instagram' | 'zalo' | 'web';
/**
 * One thing the salon told the bot. `from`/`until` are salon-local dates
 * (YYYY-MM-DD); outside that window the fact is invisible to the bot — a
 * grand-opening offer stops being offered the morning after it ends, with
 * nobody having to remember to untick it.
 */
export interface BotFact { label: string; value: string; on: boolean; from?: string | null; until?: string | null }

/** Whether a fact is live on a given salon-local day ("YYYY-MM-DD"). */
export function factLiveOn(f: BotFact, day: string): boolean {
  if (!f || !f.on) return false;
  const from = String(f.from ?? '').slice(0, 10);
  const until = String(f.until ?? '').slice(0, 10);
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from) && day < from) return false;
  if (until && /^\d{4}-\d{2}-\d{2}$/.test(until) && day > until) return false;
  return true;
}
interface AnthropicBlock { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }

const GRAPH = 'https://graph.facebook.com/v21.0';
/** rt220: how long Meta's copy of one conversation is reused before asking Meta again. */
const META_HISTORY_TTL_MS = 5 * 60_000;
/** A card a dry run would have sent (./dry-run DryRunResult.cards). */
type DryCard = { name: string; price: string; tag?: string; points?: string[] };
/** A lead's stage. QUOTED and CLOSING (17/11/2026) are the two steps a sale spends most of its life in. */
const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUOTED', 'CLOSING', 'WON', 'LOST'];
/** The dots test only touches a conversation its customer wrote in this recently. */
const TYPING_TEST_RECENT_MS = 30 * 60_000;
export interface TypingTestRun {
  running: boolean; startedAt: string; endedAt: string | null; account: string | null; channel: string; seenFirst: boolean; seconds: number;
  calls: { action: SenderAction; ok: boolean; status: number | null; error: string | null; at: string }[];
}
// Short-term memory. Twelve was six exchanges — a sales chat about packages
// passes that before anyone says a price, and everything older then depended
// on a distiller that could silently fail. Twenty costs a few hundred cached
// tokens per turn and buys a whole consultation.
const MAX_TURNS = 20; // history cap
const MAX_TOOL_LOOPS = 5;

@Injectable()
export class MessengerService implements OnModuleInit {
  /**
   * Existing pages were subscribed WITHOUT message_echoes (the field that
   * carries human replies from the Page inbox), so the bot could not yield.
   * One quiet sweep after boot re-subscribes every connected page with the
   * full set. Idempotent and best-effort — a failed page just stays as-is.
   */
  onModuleInit(): void {
    const t = setTimeout(() => {
      void this.resubscribeAllPages().catch((e) => this.logger.warn(`echo resubscribe sweep failed: ${String(e).slice(0, 120)}`));
      void this.ensureAppSubscription().catch((e) => this.logger.warn(`app subscription sweep failed: ${String(e).slice(0, 120)}`));
      // Instagram DMs ride the SAME webhook but need their own app-level
      // subscription object — only attempted when Instagram is switched on.
      if (process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true') {
        void this.ensureAppSubscription(true, 'instagram').catch((e) => this.logger.warn(`ig subscription sweep failed: ${String(e).slice(0, 120)}`));
      }
    }, 90 * 1000); // well after boot
    t.unref?.();
    // rt229: a "Kéo tin cũ" a deploy cut short carries on by itself.
    if (process.env.HISTORY_PULL_RESUME !== '0') {
      const r = setTimeout(() => void this.resumeHistoryPulls().catch((e) => this.logger.warn(`history pull resume failed: ${String(e).slice(0, 120)}`)), 2 * 60 * 1000);
      r.unref?.();
    }
    // "Learn, then answer": a change anywhere in the salon's data re-reads its
    // open conversations (bot-refresh.ts). Debounced per salon so ten edits in
    // a row become one pass, 20 s after the last.
    onBotCatchUp((tenantId, reason) => this.scheduleCatchUp(tenantId, reason));
    // The conversation mirror under the webhook: every MESSENGER_SYNC_SECONDS
    // (default 60, 0 = off). The webhook is the real-time path; this is the
    // guard that catches what it drops, within a minute. One light Graph call
    // per Page per tick (ten conversations, five lines each), and only
    // conversations Meta reports as updated since the last tick are touched.
    const everySec = Number(process.env.MESSENGER_SYNC_SECONDS ?? '60');
    if (Number.isFinite(everySec) && everySec > 0) {
      const first = setTimeout(() => void this.syncAllConversations().catch(() => undefined), 45 * 1000);
      first.unref?.();
      this.syncTimer = setInterval(() => void this.syncAllConversations().catch(() => undefined), Math.max(20, everySec) * 1000);
      this.syncTimer.unref?.();
    }
    // Customers left on "seen" when a deploy killed a burst or grace timer:
    // every RESCUE_STUCK_SECONDS (default 120, 0 = off). See ./rescue-stuck.
    const rescueSec = Number(process.env.RESCUE_STUCK_SECONDS ?? '120');
    if (Number.isFinite(rescueSec) && rescueSec > 0) {
      const runRescue = () => void this.rescueStuck()
        .then((n) => { if (n) this.logger.log(`rescue: answered ${n} conversation(s) left waiting`); })
        .catch((e) => this.logger.warn(`rescue sweep failed: ${String(e).slice(0, 120)}`));
      const first = setTimeout(runRescue, 2 * 60 * 1000);
      first.unref?.();
      const every = setInterval(runRescue, Math.max(30, rescueSec) * 1000);
      every.unref?.();
    }
    // Page-token health: one cheap Graph call per connected Page, every
    // PAGE_HEALTH_HOURS (default 24, 0 = off), first pass 3 minutes after boot.
    // This is what turns "the post failed on Friday" into "the connection died
    // on Monday, and the team was told on Monday" (page-health.ts).
    const healthHours = Number(process.env.PAGE_HEALTH_HOURS ?? '24');
    if (Number.isFinite(healthHours) && healthHours > 0) {
      const run = () => void this.checkAllPageHealth()
        .then((r) => this.logger.log(`page health: ${r.checked} checked, ${r.lost} lost`))
        .catch((e) => this.logger.warn(`page health sweep failed: ${String(e).slice(0, 120)}`));
      const first = setTimeout(run, 3 * 60 * 1000);
      first.unref?.();
      const every = setInterval(run, Math.max(1, healthHours) * 3600 * 1000);
      every.unref?.();
    }
  }

  /** The last reason Meta refused to subscribe a Page to our webhook, per Page (in memory). */
  private readonly subscribeErrors = new Map<string, string>();
  /** One "pull the Page's conversations" per tenant after a connect, not one per Page. */
  private readonly syncAfterConnect = new Map<string, ReturnType<typeof setTimeout>>();
  /**
   * Subscribe one Page to our app's webhook, and KEEP the answer: a refusal
   * used to vanish into `.catch(() => undefined)` while the status page said
   * "Active" (another app was subscribed), and the salon's inbox stayed empty.
   */
  private async subscribePageWebhook(pageId: string, token: string): Promise<boolean> {
    // feed: the Page's own posts, so the marketing report learns of a post the
    // salon made by hand within minutes (marketing/sync-signals.ts).
    const FIELDS = 'messages,messaging_postbacks,message_reactions,message_echoes,messaging_handovers,feed';
    try {
      const res = await fetch(`${GRAPH}/${pageId}/subscribed_apps?subscribed_fields=${FIELDS}&access_token=${encodeURIComponent(token)}`, { method: 'POST', signal: AbortSignal.timeout(10000) });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
      if (json.success) { this.subscribeErrors.delete(pageId); return true; }
      const why = json.error?.message || `HTTP ${res.status}`;
      this.subscribeErrors.set(pageId, why);
      this.logger.warn(`subscribed_apps refused for page ${pageId}: ${why}`);
      return false;
    } catch (e) {
      this.subscribeErrors.set(pageId, String(e).slice(0, 200));
      return false;
    }
  }

  private async resubscribeAllPages(): Promise<void> {
    const seen = new Set<string>();
    const subscribe = async (pageId: string, token: string) => {
      if (!pageId || !token || seen.has(pageId)) return;
      if (isWebPage(pageId) || pageId.startsWith('zalo:')) return; // not Graph's to subscribe
      seen.add(pageId);
      await this.subscribePageWebhook(pageId, token);
    };
    const pages = await this.prisma.messengerPage.findMany({ select: { pageId: true, pageToken: true } }).catch(() => []);
    for (const pg of pages) await subscribe(pg.pageId, pg.pageToken);
    const legacy = await this.prisma.messengerConnection.findMany({ where: { enabled: true }, select: { pageId: true, pageToken: true } }).catch(() => []);
    for (const c of legacy) await subscribe(c.pageId, c.pageToken);
    this.logger.log(`Echo resubscribe sweep done: ${seen.size} page(s).`);
  }

  private readonly logger = new Logger('Messenger');

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly events: InboxEventsService,
    private readonly push: PushService,
    // Optional on purpose: a meter that can break a customer's reply is
    // worse than no meter at all.
    @Optional() private readonly usage?: AiUsageService,
    // Chat turns: who in the salon follows up a conversation. Optional so a
    // routing problem can never stop the bot answering.
    @Optional() private readonly turns?: ChatTurnsService,
    // "Is there room for all of us at two?" — the same diary arithmetic the
    // hotline uses (bookings module). Optional so the older specs still run.
    @Optional() private readonly party?: PartyAvailabilityService,
    // What the bot did not know, kept for the owner to answer once (./knowledge-gaps).
    // Optional so a storage problem can never stop the bot answering.
    @Optional() private readonly gaps?: KnowledgeGapsService,
    // The salon's AI brain (ai-brain/): persona, facts, rules, cross-channel memory, callback tasks, the session log.
    @Optional() private readonly brain?: AiBrainService,
    // The owner's instructions (ai-brain/instructions.ts): above every other rule, checked before a reply goes.
    @Optional() private readonly instructions?: AiInstructionsService,
    // Which new behaviours are live for which salon (common/ai-release). Optional:
    // without it every staged behaviour is simply off, as before it existed.
    @Optional() private readonly release?: AiReleaseService,
    // Thư viện ảnh gửi khách: pictures chosen by their labels. Optional: without it send_photos uses the old sources.
    @Optional() private readonly photoLibrary?: PhotoLibraryService,
    // Mã QR đặt cọc: a transfer picture is read only when this chat has an open request.
    @Optional() private readonly chatPay?: ChatPayService,
    // A team member's own Messenger as their turn alert (./staff-alerts).
    @Optional() private readonly staffAlerts?: StaffAlertsService,
  ) {}

  /** Did THIS salon's conversation receive this picture from the customer? (Guards "save to library".) */
  async threadReceivedImage(user: AuthenticatedUser, threadId: string, url: string): Promise<boolean> {
    const tenantId = this.tenantId(user);
    const t = await this.prisma.messengerThread.findFirst({ where: { id: String(threadId ?? ''), tenantId }, select: { history: true } });
    if (!t || !url) return false;
    const hist = (Array.isArray(t.history) ? t.history : []) as Turn[];
    return hist.some((h) => h.role === 'user' && Array.isArray(h.images) && h.images.includes(url));
  }

  /**
   * A person answered a customer's question by hand — in Lumio's inbox or in
   * Meta's. That answer is offered to the owner as what the bot should say
   * next time (never used before the owner approves it).
   */
  private noteStaffAnswer(tenantId: string, thread: { id: string; history?: unknown }, answer: string): void {
    if (!this.gaps || !answer.trim()) return;
    const hist = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
    const lastUser = [...hist].reverse().find((t) => t.role === 'user');
    const lastAny = hist[hist.length - 1];
    // Only when the person is answering the customer's latest message, and it asked something.
    if (!lastUser || lastAny?.role !== 'user') return;
    // Several questions waiting (an ad's quick replies tapped in a row): the
    // answer belongs to the one it is ABOUT, not to whichever came last —
    // "How much is SMP?" was being taught the salon's address.
    const waiting: string[] = [];
    for (let i = hist.length - 1; i >= 0 && hist[i].role === 'user'; i--) {
      const q = String(hist[i].content ?? '');
      if (asksQuestion(q) && !waiting.includes(q)) waiting.unshift(q);
    }
    const question = questionAnswered(waiting, answer);
    if (!question) return;
    void this.gaps.record({ tenantId, threadId: thread.id, question, source: 'staff', suggestedAnswer: answer });
  }

  private get parties(): PartyAvailabilityService {
    if (!this.party) (this as unknown as { party?: PartyAvailabilityService }).party = new PartyAvailabilityService(this.prisma, this.settings);
    return this.party!;
  }

  /**
   * Count a call made with a bare fetch rather than through common/llm.
   * Several of the bot's smaller jobs still talk to the API directly; they
   * are a small share of the spend but leaving them uncounted would make the
   * report a guess, and a report that is nearly right is the worst kind.
   */
  private meter(feature: 'chat-summary' | 'bot-facts' | 'greeting' | 'messenger', tenantId: string | null, body: unknown, ok: boolean) {
    const d = (body ?? {}) as { model?: string; usage?: Record<string, number> };
    this.usage?.record({
      feature,
      tenantId,
      model: d.model || agentModel(),
      input: Number(d.usage?.input_tokens ?? 0) || 0,
      output: Number(d.usage?.output_tokens ?? 0) || 0,
      cacheRead: Number(d.usage?.cache_read_input_tokens ?? 0) || 0,
      cacheWrite: Number(d.usage?.cache_creation_input_tokens ?? 0) || 0,
      failed: !ok,
    });
  }

  /**
   * THE BILLING COUNTER — deliberately separate from the AI usage meter.
   *
   * The meter in common/ai-usage answers "where did our API money go". It is
   * pruned after sixty days and it drops its per-salon dimension on a day big
   * enough to strain a config row. Both are fine for monitoring and fatal for
   * an invoice, so what a salon is CHARGED is counted here, in its own durable
   * Setting row, and never derived from the monitor.
   *
   * One row per (salon, month, PROCESS): four API services on Render would
   * otherwise read-modify-write over each other and quietly lose replies —
   * always downwards, always in the salon's favour, always invisible.
   */
  private replyBuffer = new Map<string, { total: number; days: Record<string, number> }>();
  private replyTimer: NodeJS.Timeout | null = null;
  private readonly instanceId = (process.env.RENDER_INSTANCE_ID || crypto.randomBytes(3).toString("hex")).slice(-6);

  /** Count one billable reply. In memory, never throws, never blocks the send. */
  /** rt270: the salon chose "saved answers only" for its chat bot (AI brain → chat). Cached a minute. */
  private readonly answersOnlyCache = new Map<string, { at: number; on: boolean }>();
  private async answersOnlyOn(tenantId: string): Promise<boolean> {
    const hit = this.answersOnlyCache.get(tenantId);
    if (hit && Date.now() - hit.at < 15_000) return hit.on;
    const on = this.brain ? await this.brain.getBrain(tenantId).then((b) => b.channels.chat.answersOnly === true).catch(() => false) : false;
    this.answersOnlyCache.set(tenantId, { at: Date.now(), on });
    if (this.answersOnlyCache.size > 2000) this.answersOnlyCache.clear();
    return on;
  }

  private countBotReply(tenantId: string | null | undefined): void {
    try {
      if (!tenantId) return;
      const now = new Date();
      const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const day = now.toISOString().slice(0, 10);
      const key = `${tenantId}|${month}`;
      const acc = this.replyBuffer.get(key) ?? { total: 0, days: {} };
      acc.total += 1;
      acc.days[day] = (acc.days[day] ?? 0) + 1;
      this.replyBuffer.set(key, acc);
      if (!this.replyTimer) {
        this.replyTimer = setInterval(() => { void this.flushReplyCounts(); }, 60_000);
        this.replyTimer.unref?.();
      }
    } catch { /* a counter that throws must never cost a customer their answer */ }
  }

  /**
   * Add what this process counted to its own row. Read-modify-write is safe
   * because no other process writes this key, and a failed write puts the
   * counts back so the next minute tries again rather than losing them.
   */
  private async flushReplyCounts(): Promise<void> {
    if (!this.replyBuffer.size) return;
    const taken = this.replyBuffer;
    this.replyBuffer = new Map();
    for (const [key, add] of taken) {
      const [tenantId, month] = key.split('|');
      const settingKey = `chat_replies:${month}:${this.instanceId}`;
      try {
        const row = await this.prisma.setting.findFirst({ where: { tenantId, key: settingKey }, select: { id: true, value: true } });
        const cur = (row?.value ?? {}) as { total?: number; days?: Record<string, number> };
        const days = { ...(cur.days ?? {}) };
        for (const [d, n] of Object.entries(add.days)) days[d] = (Number(days[d]) || 0) + n;
        const value = { total: (Number(cur.total) || 0) + add.total, days };
        if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: value as never } });
        else await this.prisma.setting.create({ data: { tenantId, key: settingKey, value: value as never } });
      } catch {
        const back = this.replyBuffer.get(key);
        if (back) {
          back.total += add.total;
          for (const [d, n] of Object.entries(add.days)) back.days[d] = (back.days[d] ?? 0) + n;
        } else this.replyBuffer.set(key, add);
      }
    }
  }

  // ---- config --------------------------------------------------------------
  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }
  private verifyToken(): string {
    return process.env.MESSENGER_VERIFY_TOKEN || 'lumio-verify';
  }
  private apiBase(): string {
    return (process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || 'https://lumio-api-uqm6.onrender.com').replace(/\/$/, '');
  }
  private webBase(): string {
    const cors = (process.env.CORS_ORIGINS || '').split(',')[0].trim();
    return (process.env.PUBLIC_WEB_URL || cors || 'https://lumiobooking.com').replace(/\/$/, '');
  }
  private appId(): string { return process.env.FB_APP_ID || ''; }
  private appSecret(): string { return process.env.FB_APP_SECRET || ''; }
  // OAuth redirects follow what is REGISTERED with the provider, not where
    // the API happens to live — see oauthBase().
  private oauthRedirect(): string { return `${oauthBase()}/api/messenger/oauth/callback`; }
  private signSecret(): string { return process.env.JWT_SECRET || process.env.APP_SECRET || 'lumio-fb-signing'; }
  private signState(tenantId: string): string {
    const payload = Buffer.from(JSON.stringify({ t: tenantId, exp: Date.now() + 600_000 })).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  private verifyState(state: string): string | null {
    const [payload, sig] = (state || '').split('.');
    if (!payload || !sig) return null;
    const expect = crypto.createHmac('sha256', this.signSecret()).update(payload).digest('base64url');
    if (sig !== expect) return null;
    try {
      const d = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { t: string; exp: number };
      if (!d.exp || Date.now() > d.exp) return null;
      return d.t;
    } catch { return null; }
  }

  // ---- admin (salon) -------------------------------------------------------
  async get(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const c = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    const threads = await this.prisma.messengerThread.count({ where: { tenantId } });
    return {
      connected: Boolean((c?.pageId && c?.pageToken) || (await this.prisma.messengerPage.count({ where: { tenantId } })) > 0),
      pageId: c?.pageId ?? '',
      pageName: c?.pageName ?? '',
      igId: c?.igId ?? '',
      enabled: c?.enabled ?? false,
      greeting: c?.greeting ?? '',
      closing: (c as unknown as { closing?: string | null } | null)?.closing ?? '',
      agentName: (c as unknown as { agentName?: string | null } | null)?.agentName ?? '',
      bizIntro: (c as unknown as { bizIntro?: string | null } | null)?.bizIntro ?? '',
      humanActiveMins: (c as unknown as { humanActiveMins?: number } | null)?.humanActiveMins ?? DEFAULT_ACTIVE_MINS,
      chatAssignMode: (c as unknown as { chatAssignMode?: string } | null)?.chatAssignMode ?? 'off',
      chatMaxOpenPerAgent: (c as unknown as { chatMaxOpenPerAgent?: number } | null)?.chatMaxOpenPerAgent ?? 5,
      chatPreferUsualTech: (c as unknown as { chatPreferUsualTech?: boolean } | null)?.chatPreferUsualTech ?? true,
      graceMins: (c as unknown as { graceMins?: number } | null)?.graceMins ?? 0,
      aiInstruction: c?.aiInstruction ?? '',
      botFacts: Array.isArray(c?.botFacts) ? (c!.botFacts as unknown as BotFact[]) : [],
      botMode: ((c as unknown as { botMode?: string } | null)?.botMode === 'sales' ? 'sales' : 'booking'),
      quotePolicy: policyOf((c as unknown as { quotePolicy?: string } | null)?.quotePolicy),
      leadEmail: (c as unknown as { leadEmail?: string | null } | null)?.leadEmail ?? '',
      aiEnabled: Boolean(process.env.ANTHROPIC_API_KEY),
      webhookUrl: `${this.apiBase()}/api/messenger/webhook`,
      verifyToken: this.verifyToken(),
      fbConfigured: Boolean(this.appId() && this.appSecret()),
      threads,
      // Every page speaking with this tenant's brain.
      pages: await this.prisma.messengerPage.findMany({
        where: { tenantId },
        select: { pageId: true, pageName: true, igId: true, igUsername: true, enabled: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      // Step-by-step record of the LAST connect attempt — Support-only, so a
      // failed OAuth can be diagnosed from a screenshot.
      connectTrace: (user.supportSession === true || user.role === UserRole.SUPER_ADMIN)
        ? await this.settings.getMessengerConnectTrace(tenantId)
        : null,
      // What the last connect did with the PUBLISHING scopes — shown right
      // here, where the person is standing after they reconnect, so they do
      // not have to walk back to the posting queue to learn whether it worked.
      publishGrant: await this.settings.getMessengerPublishGrant(tenantId),
      // Whether the Page token still works — checked daily and on every failed
      // post — with the sentence that says what to do. See ./page-health.
      health: await this.healthFor(tenantId),
    };
  }

  /** The stored health plus its sentence, for screens. */
  async healthFor(tenantId: string): Promise<(PageHealth & { text: string; connectedBy?: string | null }) | null> {
    const h = await this.settings.getMessengerHealth(tenantId).catch(() => null);
    if (!h) return null;
    const state = h.state as PageHealth['state'];
    const by = h.lost ? await this.settings.getMessengerConnectedBy(tenantId).catch(() => null) : null;
    return { state, at: h.at, raw: h.raw, lost: h.lost, text: pageHealthText(state), connectedBy: by?.name ?? null };
  }

  /**
   * The Facebook account whose grant this salon's Page token came from. Saved
   * at every successful connect; for a connection made before that was saved,
   * asked of Meta once (debug_token → the granting user → name) and kept.
   * Only a name for a screen — "Facebook blocked the account that connected
   * the Page" is not something a salon can act on until it knows WHOSE.
   */
  async connectedBy(tenantId: string, lookup = false): Promise<{ name: string | null; fbUserId: string | null } | null> {
    const saved = await this.settings.getMessengerConnectedBy(tenantId).catch(() => null);
    if (saved || !lookup || !this.appId() || !this.appSecret()) return saved;
    const pg = await this.prisma.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { pageToken: true } }).catch(() => null);
    const token = pg?.pageToken || (await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageToken: true } }).catch(() => null))?.pageToken;
    if (!token) return null;
    const app = encodeURIComponent(`${this.appId()}|${this.appSecret()}`);
    try {
      const d = (await (await fetch(`${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${app}`, { signal: AbortSignal.timeout(8000) })).json().catch(() => ({}))) as { data?: { user_id?: string } };
      const uid = d.data?.user_id ? String(d.data.user_id) : null;
      if (!uid) return null;
      let name: string | null = null;
      try {
        const u = (await (await fetch(`${GRAPH}/${encodeURIComponent(uid)}?fields=name&access_token=${app}`, { signal: AbortSignal.timeout(8000) })).json().catch(() => ({}))) as { name?: string };
        name = u.name || null;
      } catch { /* id only */ }
      const by = { name, fbUserId: uid, at: new Date().toISOString() };
      await this.settings.setMessengerConnectedBy(tenantId, by).catch(() => undefined);
      return by;
    } catch {
      return null;
    }
  }

  /**
   * Record what Graph said about a Page token — from the daily check, or from
   * a post that just failed — and tell the team ONCE when a connection is
   * newly lost. Nothing here reads or changes another salon's rows.
   */
  async recordPageHealth(tenantId: string, err: { message?: string; code?: number; error_subcode?: number } | null, pageName?: string | null): Promise<PageHealth> {
    const prev = await this.settings.getMessengerHealth(tenantId).catch(() => null);
    const next = classifyPageError(err);
    // A transient answer must not erase a known-lost state, nor create one.
    if (next.state === 'unknown' && prev) return { state: prev.state as PageHealth['state'], at: prev.at, raw: prev.raw, lost: prev.lost };
    await this.settings.setMessengerHealth(tenantId, next).catch(() => undefined);
    if (shouldAlertPage(prev ? { ...prev, state: prev.state as PageHealth['state'] } : null, next)) {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }).catch(() => null);
      const holder = (await this.connectedBy(tenantId, true).catch(() => null))?.name;
      const who = `${tenant?.name ?? tenantId}${pageName ? ` · ${pageName}` : ''}${holder ? ` · TK FB: ${holder}` : ''}`;
      this.logger.warn(`Facebook connection lost for ${who}: ${next.state} — ${next.raw ?? ''}`);
      this.push.sendToTeam({ title: 'Mất kết nối Facebook ⚠', body: `${who} — ${pageHealthText(next.state)}`, url: `/agency?open=${encodeURIComponent(tenantId)}&to=${encodeURIComponent('/salon/messenger')}`, tag: `fb-lost-${tenantId}` }).catch(() => undefined);
      this.push.sendToTenant(tenantId, { title: 'Mất kết nối Facebook ⚠', body: pageHealthText(next.state), url: '/salon/messenger' }).catch(() => undefined);
    }
    return next;
  }

  /**
   * Ask Graph, with each enabled Page's own token, whether that token still
   * speaks for the Page. One cheap call per Page, once a day — so a connection
   * that died on Monday is on the agency list Monday, not on the calendar as
   * a red post on Friday.
   */
  /** One cheap Graph call with the Page's own token: null when it still speaks for the Page, else Meta's error. */
  private async probePageToken(pageId: string, token: string): Promise<{ message?: string; code?: number; error_subcode?: number } | null> {
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000) });
      const j = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; code?: number; error_subcode?: number } };
      return j.error ?? (res.ok ? null : { message: `HTTP ${res.status}` });
    } catch {
      return null; // network trouble on our side says nothing about the token
    }
  }

  async checkAllPageHealth(): Promise<{ checked: number; lost: number }> {
    const pages = await this.prisma.messengerPage.findMany({
      where: { enabled: true }, select: { tenantId: true, pageId: true, pageName: true, pageToken: true }, take: 2000,
    }).catch(() => [] as { tenantId: string; pageId: string; pageName: string | null; pageToken: string }[]);
    let lost = 0;
    for (const p of pages) {
      try {
        const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(p.pageId)}?fields=id&access_token=${encodeURIComponent(p.pageToken)}`, { signal: AbortSignal.timeout(10_000) });
        const j = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; code?: number; error_subcode?: number } };
        const h = await this.recordPageHealth(p.tenantId, j.error ?? (res.ok ? null : { message: `HTTP ${res.status}` }), p.pageName);
        if (h.lost) lost++;
      } catch {
        // Network trouble on our side says nothing about the token.
      }
    }
    return { checked: pages.length, lost };
  }

  // ---- One-click OAuth (Facebook Login for Business) -----------------------
  async oauthUrl(user: AuthenticatedUser): Promise<{ url: string }> {
    const tenantId = this.tenantId(user);
    if (!this.appId() || !this.appSecret()) {
      throw new BadRequestException('Facebook app not configured (set FB_APP_ID and FB_APP_SECRET). Contact Lumio.');
    }
    // Core Messenger booking scopes (must be added to the app in Meta first).
    // Instagram scopes are opt-in: Facebook rejects the WHOLE dialog with
    // "Invalid Scopes" if instagram_basic / instagram_manage_messages aren't yet
    // added to the app, so we only request them once the owner has added those
    // permissions in Meta and flipped FB_ENABLE_INSTAGRAM=1.
    const igOn = process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true';
    // business_management drags an extra "choose your business" step into the
    // dialog and buries personal (non-BM) pages behind it. The bot only needs
    // page-level scopes — pages the user manages (in a BM or not) all appear in
    // the plain page picker. Re-enable via env only if a business API is ever
    // actually needed.
    const bizOn = process.env.FB_REQUEST_BUSINESS_SCOPE === '1' || process.env.FB_REQUEST_BUSINESS_SCOPE === 'true';
    // pages_read_engagement lets us READ the ticked page (name + page access
    // token) — without it Meta answers "#100 Object does not exist". BUT if the
    // permission has not been added to the app in the Meta dashboard yet,
    // requesting it kills the WHOLE dialog with "Invalid Scopes" — so it can be
    // switched off with FB_SCOPE_READ_ENGAGEMENT=0 until the dashboard is set.
    const readEng = process.env.FB_SCOPE_READ_ENGAGEMENT !== '0';
    // Scheduled publishing to the salon's own Page and Instagram.
    //
    // Asked for here or it does not exist ANYWHERE: a Page access token carries
    // only the scopes granted at the moment it was issued. Adding
    // pages_manage_posts to the app in the Meta dashboard does nothing for a
    // token minted before that — Meta answers "(#200) … requires both
    // pages_read_engagement and pages_manage_posts", which reads like a
    // dashboard problem and is really a stale token. Any salon connected before
    // this line existed has to RECONNECT its Page.
    //
    // Same off-switch as the scopes above, and for the same reason: requesting a
    // scope the app has not been granted kills the WHOLE dialog with "Invalid
    // Scopes", so an app that has not added them yet sets FB_SCOPE_PUBLISH=0.
    const { fb: publishOn } = this.publishScopesRequested();
    // Forgiving on purpose: "True", " true" or "yes" typed into Render mean on.
    const insightsOn = ['1', 'true', 'yes', 'on'].includes(String(process.env.FB_SCOPE_INSIGHTS ?? '').trim().toLowerCase());
    const readInsightsOn = ['1', 'true', 'yes', 'on'].includes(String(process.env.FB_SCOPE_READ_INSIGHTS ?? '').trim().toLowerCase());
    const engageOn = ['1', 'true', 'yes', 'on'].includes(String(process.env.FB_SCOPE_ENGAGE ?? '').trim().toLowerCase());
    const scope = [
      'pages_show_list', 'pages_messaging', 'pages_manage_metadata',
      ...(readEng ? ['pages_read_engagement'] : []),
      ...(publishOn ? ['pages_manage_posts'] : []),
      ...(bizOn ? ['business_management'] : []),
      ...(igOn ? ['instagram_basic', 'instagram_manage_messages'] : []),
      // Instagram publishing rides on the Page connection, so it is only worth
      // asking for when the Instagram scopes are on at all.
      ...(igOn && publishOn ? ['instagram_content_publish'] : []),
      // rt247: deleting Instagram posts from Lumio (Meta's IG delete API, 12/2025) needs
      // instagram_manage_contents. Opt-in with FB_SCOPE_IG_DELETE=1 once the permission is
      // added to the app — an unknown scope kills the whole dialog. Pages then reconnect once.
      ...(igOn && publishOn && ['1', 'true', 'yes', 'on'].includes(String(process.env.FB_SCOPE_IG_DELETE ?? '').trim().toLowerCase()) ? ['instagram_manage_contents'] : []),
      // First comments under a published post (content/auto-comments.ts).
      // Standard Access is enough for Pages connected by an account with a
      // role on the app; FB_SCOPE_ENGAGE=1 once the permissions are added to
      // the app's use case (an unknown scope kills the whole dialog).
      // Meta expands pages_manage_engagement to its dependency
      // pages_read_user_content and validates THAT too — asked for explicitly
      // so the dialog never trips on a scope we did not name.
      ...(engageOn ? ['pages_manage_engagement', 'pages_read_user_content'] : []),
      ...(engageOn && igOn ? ['instagram_manage_comments'] : []),
      // Monthly marketing report: Instagram reach/views/new follows (account
      // and per post) need instagram_manage_insights. Without it those cells
      // stay blank. Opt-in with FB_SCOPE_INSIGHTS=1, for the same reason as the switches
      // above: a scope not yet added to the Meta app kills the whole dialog.
      // Salons connected before it is on must reconnect to get it.
      // read_insights has its OWN switch (FB_SCOPE_READ_INSIGHTS): it is not
      // in every app's use cases, and asking for it there makes Meta answer
      // "Invalid Scopes: read_insights" to the app's own admins.
      ...(readInsightsOn ? ['read_insights'] : []),
      ...(igOn && insightsOn ? ['instagram_manage_insights'] : []),
    ].join(',');
    const params = new URLSearchParams({
      client_id: this.appId(), redirect_uri: this.oauthRedirect(), response_type: 'code',
      state: this.signState(tenantId), scope,
      // If a permission was declined in an earlier run, plain OAuth silently
      // skips it forever — rerequest puts it back on the dialog.
      auth_type: 'rerequest',
    });
    return { url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}` };
  }

  /**
   * Which publishing scopes the dialog is built with. One place, because the
   * callback has to know what was ASKED to classify what came back: a scope
   * absent from /me/permissions is "we never asked" if it is off here, and
   * "Meta would not offer it" if it is on. See ./publish-grant.
   */
  private publishScopesRequested(): { fb: boolean; ig: boolean } {
    const publishOn = process.env.FB_SCOPE_PUBLISH !== '0';
    const igOn = process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true';
    return { fb: publishOn, ig: igOn && publishOn };
  }

  /** Facebook redirects here with ?code&state. Exchange it, grab the salon's Page
   *  + linked Instagram, store the Page token and subscribe the Page to our app. */
  async oauthCallback(code: string, state: string, error?: string): Promise<string> {
    const web = this.webBase();
    const back = (q: string) => `${web}/salon/messenger?${q}`;
    if (error) return back(`fb=error&msg=${encodeURIComponent(error)}`);
    const tenantId = this.verifyState(state);
    if (!tenantId || !code) return back('fb=error&msg=invalid_state');
    // Every step lands in this trace; it is saved on EVERY exit and shown to
    // the Support session in the UI — a failed connect diagnoses itself.
    const trace: string[] = [`start ${new Date().toISOString()}`];
    // Seconds since start, on the lines that matter — "the connect is slow"
    // becomes a screenshot that says WHICH step was slow.
    const t0 = Date.now();
    const at = () => `[${((Date.now() - t0) / 1000).toFixed(1)}s]`;
    // Work that does not have to happen before the salon sees its screen
    // again (other salons' webhooks, Instagram handles) — started at finish.
    let laterWork: { pageId: string; run: () => Promise<void> }[] = [];
    const doneNow = new Set<string>();
    let fbUser: { id: string; name: string | null } | null = null;
    const finish = async (q: string) => {
      trace.push(`done ${at()}`);
      await this.settings.setMessengerConnectTrace(tenantId, trace).catch(() => undefined);
      // Remember WHOSE Facebook account this grant is. When Meta later blocks
      // that account, the screen can name the person who has to fix it.
      if (fbUser && /^fb=(connected|pick)/.test(q)) {
        await this.settings.setMessengerConnectedBy(tenantId, { name: fbUser.name, fbUserId: fbUser.id, at: new Date().toISOString() }).catch(() => undefined);
      }
      const rest = laterWork.filter((w) => !doneNow.has(w.pageId));
      laterWork = [];
      if (rest.length) void runLimited(rest, 4, (w) => w.run()).catch(() => undefined);
      return back(q);
    };
    try {
      const tokRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?client_id=${this.appId()}&client_secret=${this.appSecret()}&redirect_uri=${encodeURIComponent(this.oauthRedirect())}&code=${encodeURIComponent(code)}`,
        { signal: AbortSignal.timeout(15000) },
      );
      const tok = (await tokRes.json()) as { access_token?: string; error?: { message?: string } };
      if (!tok.access_token) { trace.push(`token: FAILED — ${tok.error?.message || 'no_token'}`); return finish(`fb=error&msg=${encodeURIComponent(tok.error?.message || 'no_token')}`); }
      trace.push(`token: ok ${at()}`);
      // A Page token minted from a SHORT-lived user token is short-lived too;
      // one minted from a long-lived user token does not expire. Swap first,
      // so the Page keeps posting after the person who connected it logs out.
      // Best-effort: if Meta refuses the swap the short token still connects.
      try {
        const llRes = await fetch(
          `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${this.appId()}&client_secret=${this.appSecret()}&fb_exchange_token=${encodeURIComponent(tok.access_token)}`,
          { signal: AbortSignal.timeout(8000) },
        );
        const ll = (await llRes.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: { message?: string } };
        if (ll.access_token) { tok.access_token = ll.access_token; trace.push(`long-lived token: ok${ll.expires_in ? ` (${Math.round(ll.expires_in / 86400)}d)` : ''}`); }
        else trace.push(`long-lived token: not granted — ${ll.error?.message || 'no_token'} (continuing with the short one)`);
      } catch (e) {
        trace.push(`long-lived token: skipped — ${String(e).slice(0, 80)}`);
      }
      // What Facebook did with the PUBLISHING scopes, recorded now while we
      // hold the user token — the only moment the question can be answered.
      // Without this, a token missing pages_manage_posts looks the same
      // whether the person unticked it or Meta never offered it, and the
      // queue screen tells both of them to reconnect.
      // The scope check and the page walk do not depend on each other: run
      // them side by side. Each Graph round trip is ~1 s from Render, and a
      // connect that waited for one after the other was a long "Đang hoàn
      // tất kết nối…" screen for nothing.
      const userToken = tok.access_token;
      const [walked] = await Promise.all([
        this.fetchAllFbPages(userToken, trace),
        // Who is this? Only the name, for "the account that connected the
        // Page is blocked by Facebook: <name>" — nobody can act on "that account".
        (async () => {
          try {
            const r = await fetch(`${GRAPH}/me?fields=id,name&access_token=${encodeURIComponent(userToken)}`, { signal: AbortSignal.timeout(8000) });
            const j = (await r.json().catch(() => ({}))) as { id?: string; name?: string };
            if (j.id) { fbUser = { id: String(j.id), name: j.name || null }; trace.push(`fb account: ${j.name || j.id}`); }
          } catch { /* the name is a nicety */ }
        })(),
        (async () => {
          try {
            const permRes = await fetch(
              `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(userToken)}`,
              { signal: AbortSignal.timeout(8000) },
            );
            const perms = (await permRes.json().catch(() => ({}))) as { data?: { permission: string; status: string }[] };
            const grant = publishGrantFrom(perms.data, this.publishScopesRequested());
            await this.settings.setMessengerPublishGrant(tenantId, grant).catch(() => undefined);
            trace.push(`publish scopes: ${Object.entries(grant.scopes).map(([k, v]) => `${k}=${v}`).join(', ')}`);
          } catch (e) {
            trace.push(`publish scopes: could not read — ${String(e).slice(0, 80)}`);
          }
        })(),
      ]);
      if (walked.error) {
        // Meta told us exactly what is wrong — passing that through beats a
        // guessed "no pages" every time.
        this.logger.warn(`fb oauth /me/accounts error for ${tenantId}: ${walked.error}`);
        return finish(`fb=error&msg=${encodeURIComponent(`accounts_error:${walked.error.slice(0, 140)}`)}`);
      }
      let pages: FbPageRow[] = walked.pages;
      this.logger.log(`fb oauth ${tenantId}: /me/accounts returned ${pages.length} page(s) across the cursor`);
      trace.push(`accounts: ${pages.length} page(s) ${at()}`);
      if (!pages.length) {
        // Known Meta quirk: /me/accounts often OMITS pages the user manages
        // through a Business Portfolio (exactly how an agency holds client
        // pages). The token itself still records which pages were ticked —
        // granular_scopes names them — so fetch those pages directly.
        try {
          const dbgRes = await fetch(
            `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(tok.access_token)}&access_token=${encodeURIComponent(`${this.appId()}|${this.appSecret()}`)}`,
            { signal: AbortSignal.timeout(15000) },
          );
          const dbg = (await dbgRes.json()) as { data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } };
          const gs = dbg.data?.granular_scopes || [];
          const ids = gs.find((g) => g.scope === 'pages_show_list')?.target_ids
            || gs.find((g) => g.scope === 'pages_messaging')?.target_ids
            || [];
          this.logger.log(`fb oauth fallback for ${tenantId}: /me/accounts empty, granular pages = ${ids.length}`);
          trace.push(`granular scopes: ${ids.length} page id(s) ${ids.length ? '[' + ids.slice(0, 5).join(', ') + ']' : ''}`);
          const fetched: typeof pages = [];
          // This cap was 25 as well, for no reason beyond matching the page
          // size that has just been fixed above. It is one request per Page,
          // so it stays bounded — just not at a number that silently hides a
          // client's Page from an agency managing dozens of them.
          const FALLBACK_MAX = 200;
          if (ids.length > FALLBACK_MAX) trace.push(`granular: ${ids.length} ids, fetching the first ${FALLBACK_MAX}`);
          // Eight at a time: one after another was a minute of waiting for
          // an agency grant of sixty Pages.
          await runLimited(ids.slice(0, FALLBACK_MAX), 8, async (id) => {
            const pr = await fetch(
              `https://graph.facebook.com/v21.0/${id}?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(userToken)}`,
              { signal: AbortSignal.timeout(15000) },
            );
            const pd = (await pr.json()) as { id?: string; name?: string; access_token?: string; instagram_business_account?: { id?: string }; error?: { message?: string } };
            if (pd.error) { this.logger.warn(`fb oauth fallback page ${id}: ${pd.error.message || 'error'}`); trace.push(`page ${id}: ERROR — ${pd.error.message || 'error'}`); return; }
            if (pd.id && pd.access_token) { trace.push(`page ${id} (${pd.name || '?'}): token ok`); fetched.push({ id: pd.id, name: pd.name, access_token: pd.access_token, instagram_business_account: pd.instagram_business_account }); }
            else trace.push(`page ${id}: no access_token in response`);
          });
          trace.push(`granular: ${fetched.length} page(s) read ${at()}`);
          pages = fetched;
        } catch (e) {
          this.logger.warn(`fb oauth granular fallback failed: ${String(e).slice(0, 120)}`);
          trace.push(`granular fallback: THREW — ${String(e).slice(0, 120)}`);
        }
      }
      if (!pages.length) {
        // Still empty: tell apart "nothing ticked" from "permission declined".
        try {
          const permRes = await fetch(`https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(tok.access_token)}`, { signal: AbortSignal.timeout(15000) });
          const perms = (await permRes.json()) as { data?: { permission: string; status: string }[] };
          const showList = perms.data?.find((pp) => pp.permission === 'pages_show_list');
          trace.push(`permissions: ${(perms.data || []).map((pp) => `${pp.permission}=${pp.status}`).join(', ') || 'none returned'}`);
          if (showList && showList.status !== 'granted') return finish('fb=error&msg=perm_declined');
        } catch { /* fall through to the generic hint */ }
        return finish('fb=error&msg=no_pages');
      }
      const cur = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
      // Meta's classic footgun: re-running OAuth re-issues page tokens, and any
      // page the user left ticked gets a FRESH token while its old one may die.
      // Heal every page in this grant that ANY tenant already holds — refresh
      // its stored token and re-subscribe the webhook. Without this, connecting
      // shop B silently broke shop A.
      const healed = await this.healKnownPages(pages);
      laterWork = healed.later;
      if (healed.count) trace.push(`heal: refreshed ${healed.count} known page(s) from this grant ${at()} (webhooks re-subscribed in the background)`);
      const withIg = pages.filter((p) => p.instagram_business_account?.id).length;
      trace.push(`instagram: ${withIg} of ${pages.length} page(s) have a linked IG account`);
      // What in the grant is NEW to this tenant? A page we already hold must
      // never short-circuit the flow (that bug ate "add a second page" alive):
      //  · exactly ONE new page → connect it straight away
      //  · SEVERAL new pages   → park them, the staff picks (agency accounts
      //    manage many clients' pages — auto-taking one binds a random client)
      //  · NOTHING new         → pure reconnect: refresh tokens on the pages
      //    we already hold and report success.
      const held = new Set((await this.prisma.messengerPage.findMany({ where: { tenantId }, select: { pageId: true } })).map((pp) => pp.pageId));
      if (cur?.pageId) held.add(cur.pageId);
      const freshOnes = pages.filter((p) => !held.has(p.id));
      trace.push(`held: ${held.size} · new in grant: ${freshOnes.length}`);
      let chosen = pages.length === 1 ? pages[0] : freshOnes.length === 1 ? freshOnes[0] : null;
      if (!chosen && freshOnes.length === 0) {
        // Side by side, four at a time — a salon with several Pages used to
        // wait for each one's Graph round trips in turn.
        const mine = pages.filter((p) => held.has(p.id) && p.access_token);
        await runLimited(mine, 4, async (p) => {
          await this.completeConnect(tenantId, { id: p.id, name: p.name || '', access_token: p.access_token!, igId: p.instagram_business_account?.id || null }, cur?.greeting ?? null);
          doneNow.add(p.id);
        });
        trace.push(`reconnect: tokens refreshed on ${mine.length} held page(s) ${at()}`);
        return finish(`fb=connected&page=${encodeURIComponent(pages.map((p) => p.name || p.id).join(', '))}`);
      }
      trace.push(chosen ? `chosen: ${chosen.id} (${chosen.name || '?'})` : `multi-page: ${freshOnes.length} new candidates → staff picks`);
      if (!chosen) {
        await this.settings.setMessengerOauthStash(
          tenantId,
          pages.map((p) => ({ id: p.id, name: p.name || '', access_token: p.access_token || '', igId: p.instagram_business_account?.id || null })),
        );
        return finish('fb=pick');
      }
      const res = await this.completeConnect(tenantId, { id: chosen.id, name: chosen.name || '', access_token: chosen.access_token || '', igId: chosen.instagram_business_account?.id || null }, cur?.greeting ?? null);
      doneNow.add(chosen.id);
      trace.push(`connect: ${res} ${at()}`);
      if (res !== 'ok') return finish(`fb=error&msg=${res}`);
      return finish(`fb=connected&page=${encodeURIComponent(chosen.name || '')}`);
    } catch (e) {
      this.logger.warn(`fb oauth failed for tenant ${tenantId}: ${String(e).slice(0, 200)}`);
      trace.push(`EXCEPTION: ${String(e).slice(0, 160)}`);
      return finish('fb=error&msg=exception');
    }
  }

  /** Read the Instagram handle of a linked professional account. This is the
   *  ONLY thing we use instagram_basic for: showing the owner (and an App Review
   *  reviewer) WHICH Instagram account is connected, as "@username" instead of a
   *  bare numeric id. No media, insights or follower data is read. */
  /*
   * No per-account Instagram subscription. `POST /{ig-id}/subscribed_apps`
   * belongs to "Instagram API with Instagram Login" (graph.instagram.com and
   * an Instagram user token). Lumio connects Instagram through Facebook Login,
   * where DMs are delivered by the PAGE's subscription (subscribePageWebhook)
   * plus the app's `instagram` object (ensureAppSubscription). The old call
   * failed on every salon (wrong edge, and two fields Instagram does not
   * have) — quietly, into a log line.
   */

  private async fetchIgUsername(igId: string, pageToken: string): Promise<string | null> {
    try {
      const res = await fetch(`${GRAPH}/${igId}?fields=username&access_token=${encodeURIComponent(pageToken)}`, { signal: AbortSignal.timeout(8000) });
      const json = (await res.json().catch(() => ({}))) as { username?: string };
      return json.username || null;
    } catch {
      return null;
    }
  }

  /** Refresh token + webhook subscription for every page in an OAuth grant
   *  that the platform already knows (any tenant). Page identity is global —
   *  a token belongs to the page — so this crosses tenants SAFELY: it never
   *  reads or moves tenant data, it only keeps existing links alive. */
  /** The real network behind the walk in fb-pages.ts. */
  private async fetchAllFbPages(
    userToken: string,
    trace: string[],
  ): Promise<{ pages: FbPageRow[]; error?: string }> {
    const walked = await walkFbPages(userToken, async (url) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      return (await res.json()) as FbPagesBody;
    }, trace);
    if (walked.truncated && walked.pages.length) {
      this.logger.warn(`fb oauth: page walk stopped early at ${walked.pages.length} page(s)`);
    }
    return { pages: walked.pages, error: walked.error };
  }

  private async healKnownPages(
    pages: { id: string; name?: string; access_token?: string; instagram_business_account?: { id?: string } }[],
  ): Promise<{ count: number; later: { pageId: string; run: () => Promise<void> }[] }> {
    // The database half (new token, linked Instagram) is done NOW, several
    // Pages at a time — it is what keeps other salons' links alive. The Graph
    // half (webhook + Instagram subscribe, the @handle) goes to `later`: it is
    // one to three Meta round trips per Page, and an agency grant holds dozens
    // of Pages that belong to OTHER salons. Doing them in line, one by one,
    // was the minutes-long "Đang hoàn tất kết nối…" screen.
    const later: { pageId: string; run: () => Promise<void> }[] = [];
    let count = 0;
    await runLimited(pages, 6, async (p) => {
      if (!p.id || !p.access_token) return;
      const token = p.access_token;
      const known = await this.prisma.messengerPage.findUnique({ where: { pageId: p.id } }).catch(() => null);
      let igId: string | null = known?.igId ?? null;
      let needHandle = false;
      if (known) {
        // Capture the linked Instagram account the FIRST time Meta reveals it
        // (it only appears once instagram_basic is granted). Guard: an IG
        // account already bound to a different tenant is never stolen.
        const fresh = p.instagram_business_account?.id || null;
        if (fresh && fresh !== igId) {
          const clash = await this.prisma.messengerPage.findFirst({ where: { igId: fresh, NOT: { pageId: p.id } }, select: { tenantId: true } }).catch(() => null);
          const clashLegacy = await this.prisma.messengerConnection.findFirst({ where: { igId: fresh, NOT: { tenantId: known.tenantId } }, select: { tenantId: true } }).catch(() => null);
          if (!clash && !clashLegacy) igId = fresh;
        }
        const knownUser = (known as unknown as { igUsername?: string | null }).igUsername ?? null;
        const sameIg = igId === (known.igId ?? null);
        needHandle = Boolean(igId) && !(sameIg && knownUser);
        await this.prisma.messengerPage.update({
          where: { pageId: p.id },
          data: { pageToken: token, pageName: p.name || known.pageName, igId, igUsername: sameIg ? knownUser : null } as never,
        }).catch(() => undefined);
        if (igId && igId !== (known.igId ?? null)) {
          await this.prisma.messengerConnection.updateMany({ where: { tenantId: known.tenantId, pageId: p.id }, data: { igId } }).catch(() => undefined);
        }
      }
      const legacy = await this.prisma.messengerConnection.findFirst({ where: { pageId: p.id } }).catch(() => null);
      if (legacy) {
        await this.prisma.messengerConnection.update({
          where: { tenantId: legacy.tenantId },
          data: { pageToken: token },
        }).catch(() => undefined);
      }
      if (!known && !legacy) return;
      count += 1;
      const ig = known ? igId : null;
      later.push({
        pageId: p.id,
        run: async () => {
          if (ig) {
            if (needHandle) {
              const handle = await this.fetchIgUsername(ig, token);
              if (handle) await this.prisma.messengerPage.updateMany({ where: { pageId: p.id, igId: ig }, data: { igUsername: handle } as never }).catch(() => undefined);
            }
          }
          await fetch(`${GRAPH}/${p.id}/subscribed_apps?subscribed_fields=messages,messaging_postbacks,message_reactions,message_echoes,messaging_handovers,feed&access_token=${encodeURIComponent(token)}`, { method: 'POST', signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
        },
      });
    });
    return { count, later };
  }

  /** Bind ONE page to the tenant: clash checks, token save, webhook subscribe,
   *  Get Started profile. Shared by the auto path and the manual page pick. */
  private async completeConnect(
    tenantId: string,
    page: { id: string; name: string; access_token: string; igId: string | null },
    greeting: string | null,
  ): Promise<'ok' | 'page_in_use' | 'no_page_token'> {
    if (!page.access_token) return 'no_page_token';
    // One page belongs to ONE tenant — checked against BOTH the new page table
    // and the legacy columns, named instead of exploding as a unique-key error.
    const clashPg = await this.prisma.messengerPage.findUnique({ where: { pageId: page.id }, select: { tenantId: true, igId: true, igUsername: true } as never }) as unknown as { tenantId: string; igId: string | null; igUsername?: string | null } | null;
    const clashLegacy = await this.prisma.messengerConnection.findUnique({ where: { pageId: page.id }, select: { tenantId: true } });
    if ((clashPg && clashPg.tenantId !== tenantId) || (clashLegacy && clashLegacy.tenantId !== tenantId)) {
      this.logger.warn(`fb oauth: page ${page.id} already bound to another tenant (wanted ${tenantId})`);
      return 'page_in_use';
    }
    let igId = page.igId;
    if (igId) {
      const igPg = await this.prisma.messengerPage.findUnique({ where: { igId }, select: { tenantId: true } });
      const igLegacy = await this.prisma.messengerConnection.findUnique({ where: { igId }, select: { tenantId: true } });
      if ((igPg && igPg.tenantId !== tenantId) || (igLegacy && igLegacy.tenantId !== tenantId)) igId = null; // keep FB, skip the shared IG
    }
    // The page joins the tenant's page list (one brain, many mouths)…
    // The @handle we already hold for this same Instagram account is kept;
    // a new one is read after the connect has answered (see below).
    const igUsername = igId && clashPg?.igId === igId ? (clashPg.igUsername ?? null) : null;
    await this.prisma.messengerPage.upsert({
      where: { pageId: page.id },
      update: { tenantId, igId, igUsername, pageToken: page.access_token, pageName: page.name || null, enabled: true } as never,
      create: { tenantId, pageId: page.id, igId, igUsername, pageToken: page.access_token, pageName: page.name || null, enabled: true } as never,
    });
    // …and the brain row exists with the FIRST page mirrored into the legacy
    // columns, so every pre-multi-page code path keeps working.
    const cur = await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageId: true } });
    if (!cur || !cur.pageId) {
      await this.prisma.messengerConnection.upsert({
        where: { tenantId },
        update: { pageId: page.id, igId, pageToken: page.access_token, pageName: page.name || null, enabled: true },
        create: { tenantId, pageId: page.id, igId, pageToken: page.access_token, pageName: page.name || null, enabled: true },
      });
    }
    // A second page, or a reconnect, keeps the salon's own answer to "does
    // the AI reply?". Forcing it back on here meant that reconnecting a Page
    // for POSTING quietly re-armed a bot the salon had switched off — and
    // the salon found out from a customer.
    // Subscribe the Page to our app's webhook so messages start flowing — and
    // keep Meta's answer for the status page.
    const subscribed = await this.subscribePageWebhook(page.id, page.access_token);
    // Instagram subscribe, its @handle and the Messenger intro text are Meta
    // round trips the person on the connect screen does not need to wait for.
    void (async () => {
      if (igId) {
        if (!igUsername) {
          const handle = await this.fetchIgUsername(igId, page.access_token);
          if (handle) await this.prisma.messengerPage.updateMany({ where: { pageId: page.id, igId }, data: { igUsername: handle } as never }).catch(() => undefined);
        }
      }
      await this.setupMessengerProfile(page.access_token, greeting);
    })().catch(() => undefined);
    await this.audit(tenantId, 'messenger.connected');
    // The Page's existing conversations appear in the inbox right away — not
    // on the next customer message, and not after a button press. Started a
    // few seconds AFTER the connect answers: fifty threads of history on a
    // small host made the connect screen, and everything else, crawl.
    // One pull per salon: a reconnect touching five Pages used to queue five.
    const pending = this.syncAfterConnect.get(tenantId);
    if (pending) clearTimeout(pending);
    const later = setTimeout(() => {
      this.syncAfterConnect.delete(tenantId);
      void this.syncConversations(tenantId, { limit: 25, reply: false }).catch((e) => this.logger.warn(`sync after connect failed: ${String(e).slice(0, 160)}`));
    }, 8000);
    later.unref?.();
    this.syncAfterConnect.set(tenantId, later);
    // A fresh Page token is USUALLY alive: clear a "lost" mark so the agency
    // list and the salon's banner go quiet the minute they reconnect. But not
    // blindly — a token minted by a checkpointed account (190/459) is dead on
    // arrival, and an owner who reconnected five times saw "Connected" each
    // time, then the red banner again three minutes after the next restart.
    // When Meta refused the webhook, ask Graph about the token right now and
    // record THAT, so the banner on the way back says what is actually wrong.
    if (subscribed) await this.settings.setMessengerHealth(tenantId, classifyPageError(null)).catch(() => undefined);
    else await this.recordPageHealth(tenantId, await this.probePageToken(page.id, page.access_token), page.name || null).catch(() => undefined);
    return 'ok';
  }

  /** The parked pages from a multi-page OAuth — names only, tokens stay server-side. */
  async oauthCandidates(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const pages = await this.settings.getMessengerOauthStash(tenantId);
    // At agency scale the grant can hold a hundred client pages. Tell the
    // picker which ones are already spoken for, so staff never taps a page
    // that belongs to another salon and hits the page_in_use error.
    const ids = pages.map((p) => p.id);
    const bound = await this.prisma.messengerPage.findMany({ where: { pageId: { in: ids } }, select: { pageId: true, tenantId: true } }).catch(() => []);
    const legacy = await this.prisma.messengerConnection.findMany({ where: { pageId: { in: ids } }, select: { pageId: true, tenantId: true } }).catch(() => []);
    const owner = new Map<string, string>();
    for (const row of [...bound, ...legacy]) if (row.pageId && !owner.has(row.pageId)) owner.set(row.pageId, row.tenantId);
    // Names of the other salons — shown so staff can see WHERE a page went.
    const otherIds = Array.from(new Set(Array.from(owner.values()).filter((t) => t !== tenantId)));
    const others = otherIds.length
      ? await this.prisma.tenant.findMany({ where: { id: { in: otherIds } }, select: { id: true, name: true } }).catch(() => [])
      : [];
    const nameOf = new Map(others.map((t) => [t.id, t.name]));
    return pages.map((p) => {
      const own = owner.get(p.id);
      return {
        id: p.id,
        name: p.name || p.id,
        taken: own ? (own === tenantId ? ('this' as const) : ('other' as const)) : null,
        takenBy: own && own !== tenantId ? nameOf.get(own) || null : null,
      };
    });
  }

  /**
   * Staff picked a page — finish the connection with the parked token.
   *
   * `takeOver` (Lumio staff only) moves a page that another salon holds to
   * this one. It exists because one grant once bound an agency account's
   * every client page to a single salon, and the only way back was sixteen
   * detach clicks in the wrong salon. The page's conversations stay with
   * the salon that had them; only the binding moves.
   */
  async oauthChoose(user: AuthenticatedUser, pageId: string, takeOver = false) {
    const tenantId = this.tenantId(user);
    const pages = await this.settings.getMessengerOauthStash(tenantId);
    const page = pages.find((p) => p.id === pageId);
    if (!page) throw new BadRequestException('That page is no longer available — press Connect and run the flow again.');
    if (takeOver) {
      const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
      if (!isLumio) throw new ForbiddenException('Chỉ đội Lumio chuyển được page giữa các tiệm.');
      await this.releasePageElsewhere(page.id, tenantId);
    }
    const cur = await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { greeting: true } });
    const res = await this.completeConnect(
      tenantId,
      { id: page.id, name: page.name || '', access_token: page.access_token || '', igId: page.igId ?? null },
      cur?.greeting ?? null,
    );
    if (res === 'page_in_use') throw new BadRequestException('This Page is already connected to another salon in the system. Disconnect it there first.');
    if (res === 'no_page_token') throw new BadRequestException('Meta did not issue a token for this Page — reconnect and grant all permissions.');
    // The stash stays (15-min expiry): an agency connects several pages in a
    // row, one "Use this page" tap each.
    return this.get(user);
  }

  /**
   * Unbind a page from whichever OTHER salon holds it, so this salon can take
   * it. The other salon's brain row is repointed to a page it still has (or
   * blanked), exactly as its own detach button would do.
   */
  private async releasePageElsewhere(pageId: string, keepTenantId: string): Promise<void> {
    const rows = await this.prisma.messengerPage.findMany({ where: { pageId, NOT: { tenantId: keepTenantId } }, select: { tenantId: true } }).catch(() => []);
    for (const r of rows) {
      await this.prisma.messengerPage.deleteMany({ where: { tenantId: r.tenantId, pageId } }).catch(() => undefined);
      const c0 = await this.prisma.messengerConnection.findUnique({ where: { tenantId: r.tenantId } }).catch(() => null);
      if (c0?.pageId === pageId) {
        const next = await this.prisma.messengerPage.findFirst({ where: { tenantId: r.tenantId }, orderBy: { createdAt: 'asc' } }).catch(() => null);
        await this.prisma.messengerConnection.updateMany({
          where: { tenantId: r.tenantId },
          data: next
            ? { pageId: next.pageId, igId: next.igId, pageToken: next.pageToken, pageName: next.pageName }
            : { pageId: '', igId: null, pageToken: '', pageName: null },
        }).catch(() => undefined);
      }
      await this.audit(r.tenantId, 'messenger.page_moved_out');
    }
    // A legacy-only binding (row on the connection, no page row) goes the same way.
    const legacy = await this.prisma.messengerConnection.findFirst({ where: { pageId, NOT: { tenantId: keepTenantId } } }).catch(() => null);
    if (legacy) {
      await this.prisma.messengerConnection.updateMany({ where: { tenantId: legacy.tenantId }, data: { pageId: '', igId: null, pageToken: '', pageName: null } }).catch(() => undefined);
      await this.audit(legacy.tenantId, 'messenger.page_moved_out');
    }
  }

  /**
   * Keep ONE page on this salon and detach every other. Lumio staff only —
   * the clean-up for a salon that ended up holding an agency account's
   * whole page list. Conversations on the detached pages are kept (they are
   * the salon's records); the pages just stop routing here.
   */
  async keepOnlyPage(user: AuthenticatedUser, pageId: string) {
    const tenantId = this.tenantId(user);
    const isLumio = user.role === UserRole.SUPER_ADMIN || Boolean(user.supportSession);
    if (!isLumio) throw new ForbiddenException('Chỉ đội Lumio dọn page hàng loạt được.');
    const keep = await this.prisma.messengerPage.findFirst({ where: { tenantId, pageId } }).catch(() => null);
    if (!keep) throw new NotFoundException('Page này không thuộc tiệm.');
    const others = await this.prisma.messengerPage.findMany({ where: { tenantId, NOT: { pageId } } }).catch(() => []);
    for (const pg of others) {
      await fetch(`${GRAPH}/${pg.pageId}/subscribed_apps?access_token=${encodeURIComponent(pg.pageToken)}`, { method: 'DELETE' }).catch(() => undefined);
      await this.prisma.messengerPage.deleteMany({ where: { tenantId, pageId: pg.pageId } }).catch(() => undefined);
    }
    // The brain row mirrors the page that stays.
    await this.prisma.messengerConnection.updateMany({
      where: { tenantId },
      data: { pageId: keep.pageId, igId: keep.igId, pageToken: keep.pageToken, pageName: keep.pageName },
    }).catch(() => undefined);
    await this.audit(tenantId, 'messenger.pages_pruned');
    return { ok: true, detached: others.length, ...(await this.get(user)) };
  }

  /** rt204: who did it and on which conversation, when known — the record an owner searches when something went wrong. */
  private async audit(tenantId: string, action: string, who?: { userId?: string | null; threadId?: string | null; metadata?: Record<string, unknown> }): Promise<void> {
    try { await this.prisma.auditLog.create({ data: { tenantId, action, resourceType: 'messenger', ...(who?.userId ? { userId: who.userId } : {}), ...(who?.threadId ? { resourceId: who.threadId } : {}), ...(who?.metadata ? { metadata: who.metadata as never } : {}) } }); } catch { /* never break */ }
    if (/^messenger\.(settings|facts|turn)/.test(action)) requestBotCatchUp(tenantId, action);
  }

  // ---------------------------------------------------------------- learn, then answer
  private readonly catchUpTimers = new Map<string, NodeJS.Timeout>();
  /** rt205: Meta's transcript per conversation, for 20 s (live refreshes merge our newer turns on top). */
  private readonly metaHistoryCache = new Map<string, { at: number; turns: Turn[] | null }>();
  /** Threads being re-asked after an update: a reply that is still "I'll check" is not sent again. */
  private readonly reasking = new Set<string>();

  private scheduleCatchUp(tenantId: string, reason: string): void {
    const prev = this.catchUpTimers.get(tenantId);
    if (prev) clearTimeout(prev);
    const t = setTimeout(() => {
      this.catchUpTimers.delete(tenantId);
      void this.catchUp(tenantId, reason).catch((e) => this.logger.warn(`catch-up (${tenantId}) failed: ${String(e).slice(0, 160)}`));
    }, CATCH_UP_DEBOUNCE_MS);
    t.unref?.();
    this.catchUpTimers.set(tenantId, t);
  }

  /**
   * After the salon changed something: every open conversation of the last
   * 24 hours (Meta's reply window) that is either
   *   - UNANSWERED — the customer's line is the last one (a dropped webhook,
   *     a model outage), or
   *   - PARKED — the bot's last line was "I'll check with the salon" and the
   *     customer has not written since,
   * is run through the bot again with the salon's data as it is NOW. A parked
   * question whose answer is still not in the data stays silent: the bot
   * never says "I'll check" twice. A conversation a person holds, or one the
   * customer closed, is left alone. One salon at a time, its own threads only.
   */
  async catchUp(tenantId: string, reason = 'update'): Promise<{ unanswered: number; parked: number }> {
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null);
    if (!conn || !conn.enabled) return { unanswered: 0, parked: 0 };
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const threads = await this.prisma.messengerThread.findMany({
      where: { tenantId, status: 'open', handoff: false, lastCustomerAt: { gte: since } } as never,
      select: { id: true, pageId: true, senderId: true, history: true, channel: true, assignedUserId: true },
      orderBy: { lastCustomerAt: 'desc' } as never,
      take: 50,
    }) as unknown as { id: string; pageId: string; senderId: string; history: unknown; channel: string | null; assignedUserId?: string | null }[];
    // A conversation routed to a person, in a salon where the person answers
    // first, is theirs — the bot does not jump in because a price changed.
    const botFirst = turnSettingsOf(conn as never).botFirst;
    let unanswered = 0, parked = 0;
    for (const t of threads) {
      if (t.assignedUserId && !botFirst) continue;
      const hist = (Array.isArray(t.history) ? t.history : []) as Turn[];
      const last = hist[hist.length - 1];
      if (!last) continue;
      const page = await this.pageByEntry(t.pageId).catch(() => null);
      if (!page || !page.enabled || page.tenantId !== tenantId) continue;
      const connLike = { ...conn, pageToken: page.pageToken };
      if (last.role === 'user') {
        // Nobody answered: answer. The turn is already in history — by its id
        // when it has one, else by matching text (replyAndRecord's userAlready).
        unanswered++;
        this.queueReply(connLike, t.id, t.senderId, last.content, last.at ? new Date(last.at).getTime() : undefined, {}, last.rid);
        continue;
      }
      if (last.role === 'assistant' && !last.manual && !last.nudge && isUnknownReply(last.content)) {
        // Parked: find the question the bot could not answer and ask it again
        // with today's data. Its turn gets an id so it is re-used, not re-added.
        const qi = [...hist].map((h, i) => ({ h, i })).reverse().find((x) => x.h.role === 'user');
        if (!qi) continue;
        const q = qi.h;
        const rid = q.rid || crypto.randomUUID();
        if (!q.rid) {
          const next = hist.map((h, i) => (i === qi.i ? { ...h, rid } : h));
          await this.prisma.messengerThread.update({ where: { id: t.id }, data: { history: next as unknown as Prisma.InputJsonValue } }).catch(() => undefined);
        }
        parked++;
        this.reasking.add(t.id);
        this.queueReply(connLike, t.id, t.senderId, q.content, q.at ? new Date(q.at).getTime() : undefined, {}, rid);
      }
    }
    if (unanswered || parked) this.logger.log(`catch-up after ${reason} (${tenantId}): ${unanswered} unanswered, ${parked} parked question(s) re-asked`);
    return { unanswered, parked };
  }

  /** (thread id : customer line time) → rescue attempts by this process (at most RESCUE_TRIES each). */
  private readonly rescued = new Map<string, number>();

  /**
   * The safety net under every in-memory timer: a customer whose line is still
   * the last word minutes after the bot should have answered — because a
   * deploy killed the burst or the grace timer — is answered now, under the
   * bot's ordinary rules (./rescue-stuck). One try per customer line per
   * process, so a reply that fails for a real reason is not retried forever.
   * Every salon, each thread with its own salon's connection and Page only.
   */
  /**
   * Replies Meta refused seconds after the customer wrote, sent again when
   * due (./late-resend): the same text, through the same salon's Page token.
   * The thread is re-read right before writing, and only its last turn — if
   * it is still that same refused reply — is changed.
   */
  async resendRefused(now = Date.now()): Promise<number> {
    const rows = await this.prisma.messengerThread.findMany({
      where: { status: 'open', lastCustomerAt: { gte: new Date(now - 24 * 3600 * 1000) }, channel: { in: ['messenger', 'instagram', 'zalo'] } } as never,
      select: { id: true, tenantId: true, pageId: true, senderId: true, history: true, handoff: true, handoffMode: true, status: true, lastCustomerAt: true, channel: true, updatedAt: true } as never,
      orderBy: { lastCustomerAt: 'desc' } as never,
      take: 300,
    }).catch(() => []) as unknown as { id: string; tenantId: string; pageId: string; senderId: string; history: unknown; handoff: boolean; handoffMode: string | null; status: string | null; lastCustomerAt: Date | null; channel: string | null; updatedAt: Date }[];
    const botOn = new Map<string, boolean>();
    let n = 0;
    for (const t of rows) {
      const hist = (Array.isArray(t.history) ? t.history : []) as Turn[];
      const last = hist[hist.length - 1];
      if (!last?.failed || !last.retry) continue;
      if (!botOn.has(t.tenantId)) botOn.set(t.tenantId, !!(await this.prisma.messengerConnection.findUnique({ where: { tenantId: t.tenantId }, select: { enabled: true } }).catch(() => null))?.enabled);
      const v = resendVerdict(last, t, botOn.get(t.tenantId) ?? false, now);
      if (!v.send) continue;
      // The page must belong to THIS salon — a thread never borrows another tenant's token.
      const page = await this.pageByEntry(t.pageId).catch(() => null);
      if (!page || !page.enabled || page.tenantId !== t.tenantId) continue;
      // More than one API process may run this sweep: only the one that claims the row sends.
      if (!(await this.claimRow(t.id, t.updatedAt))) continue;
      const customerAt = Date.parse(String(last.retry.customerAt ?? t.lastCustomerAt ?? last.retry.first));
      const r = await this.sendText(page.pageToken, t.senderId, String(last.content ?? ''), t.channel === 'instagram' ? 'instagram' : t.channel === 'zalo' ? 'zalo' : 'messenger', t.tenantId, { customerAt: Number.isFinite(customerAt) ? customerAt : null, quick: true });
      const live = await this.prisma.messengerThread.findUnique({ where: { id: t.id }, select: { history: true } }).catch(() => null);
      const liveHist = (Array.isArray(live?.history) ? live!.history : []) as Turn[];
      const cur = liveHist[liveHist.length - 1];
      if (!cur || cur.role !== 'assistant' || cur.at !== last.at || cur.content !== last.content) continue; // the thread moved on meanwhile
      const age = Date.now() - customerAt;
      let updated: Turn;
      if (r.ok) {
        updated = { ...cur, failed: false, sendError: null, retry: null, lateAt: new Date().toISOString() };
        this.countBotReply(t.tenantId);
        this.logger.log(`late resend: delivered on thread ${t.id} (${t.tenantId}) after ${last.retry.n + 1} scheduled tries`);
        n++;
      } else {
        const nx = nextRetry(last.retry, Date.now());
        const tz = await this.tzOf(t.tenantId).catch(() => undefined);
        const ref = r.refusal ?? { code: '?', meta: '', reason: 'Gửi lại không được.', windowClosed: false };
        const keep = !!r.retryable && !!nx.next;
        updated = {
          ...cur,
          retry: keep ? { ...last.retry, n: nx.n, next: nx.next as string } : null,
          sendError: describeRefusal(ref, Number.isFinite(age) ? age : null, { tries: (last.retry.tries ?? 3) + nx.n, nextAt: keep ? new Date(nx.next as string) : null, tz }),
        };
      }
      await this.prisma.messengerThread.update({ where: { id: t.id }, data: { history: [...liveHist.slice(0, -1), updated] as unknown as Prisma.InputJsonValue } as never }).catch(() => undefined);
      this.events.publish(t.tenantId, 'message');
    }
    return n;
  }

  /**
   * Compare-and-set on the thread row: true for exactly one caller among the
   * API processes that read the same version. Every in-memory map (timers,
   * sent ids) is per process; the sweeps that SEND must not rely on them.
   */
  private async claimRow(threadId: string, seenUpdatedAt: Date | null | undefined): Promise<boolean> {
    if (!seenUpdatedAt) return true;
    const r = await this.prisma.messengerThread.updateMany({ where: { id: threadId, updatedAt: seenUpdatedAt } as never, data: { updatedAt: new Date() } as never }).catch(() => ({ count: 0 }));
    return r.count === 1;
  }

  async rescueStuck(now = Date.now()): Promise<number> {
    await this.resendRefused(now).catch((e) => this.logger.warn(`late resend failed: ${String(e).slice(0, 120)}`));
    const since = new Date(now - 24 * 3600 * 1000);
    const until = new Date(now - 3 * 60_000);
    const rows = await this.prisma.messengerThread.findMany({
      where: { status: 'open', lastCustomerAt: { gte: since, lte: until } } as never,
      select: { id: true, tenantId: true, pageId: true, senderId: true, history: true, handoff: true, handoffAt: true, handoffMode: true, assignedUserId: true, status: true, lastCustomerAt: true, channel: true, updatedAt: true } as never,
      orderBy: { lastCustomerAt: 'desc' } as never,
      take: 300,
    }).catch(() => []) as unknown as {
      id: string; tenantId: string; pageId: string; senderId: string; history: unknown; handoff: boolean; handoffAt: Date | null;
      handoffMode: string | null; assignedUserId: string | null; status: string | null; lastCustomerAt: Date | null; channel: string | null; updatedAt: Date;
    }[];
    type ConnRow = { enabled?: boolean; tenantId: string; aiInstruction: string | null; botFacts: unknown; graceMins?: number };
    const conns = new Map<string, ConnRow | null>();
    let n = 0;
    for (const t of rows) {
      if (this.bursts.has(t.id) || this.graceTimers.has(t.id)) continue; // a reply is on its way
      const key = `${t.id}:${t.lastCustomerAt ? new Date(t.lastCustomerAt).getTime() : 0}`;
      if ((this.rescued.get(key) ?? 0) >= RESCUE_TRIES) continue;
      if (!conns.has(t.tenantId)) conns.set(t.tenantId, await this.prisma.messengerConnection.findUnique({ where: { tenantId: t.tenantId } }).catch(() => null) as unknown as ConnRow | null);
      const conn = conns.get(t.tenantId);
      if (!conn) continue;
      const hist = (Array.isArray(t.history) ? t.history : []) as Turn[];
      const last = hist[hist.length - 1];
      const verdict = rescueVerdict(
        { ...t, lastRole: last?.role ?? null },
        { botOn: !!conn.enabled, botFirst: turnSettingsOf(conn as never).botFirst, graceMins: conn.graceMins ?? 0, activeMins: (conn as unknown as { humanActiveMins?: number }).humanActiveMins ?? DEFAULT_ACTIVE_MINS },
        now,
      );
      if (!verdict.rescue || !last) continue;
      const page = await this.pageByEntry(t.pageId).catch(() => null);
      if (!page || !page.enabled || page.tenantId !== t.tenantId) continue;
      // Two API processes must not both answer the same waiting customer.
      if (!(await this.claimRow(t.id, t.updatedAt))) continue;
      this.rescued.set(key, (this.rescued.get(key) ?? 0) + 1);
      if (verdict.release) {
        await this.prisma.messengerThread.update({ where: { id: t.id }, data: { handoff: false, handoffAt: null } as never }).catch(() => undefined);
      }
      this.logger.log(`rescue: thread ${t.id} (${t.tenantId}) — customer waiting since ${t.lastCustomerAt?.toISOString?.() ?? '?'}${verdict.release ? ', grace expired' : ''}`);
      this.queueReply({ ...conn, pageToken: page.pageToken }, t.id, t.senderId, String(last.content ?? ''), last.at ? new Date(last.at).getTime() : undefined, {}, last.rid);
      n++;
    }
    if (this.rescued.size > 5000) this.rescued.clear();
    return n;
  }

  /** Facebook "Data Deletion Request" callback. Verify the signed_request, delete
   *  the Messenger/Instagram conversation data we hold for that user, and return
   *  the status URL + confirmation code Meta requires. */
  async dataDeletion(signedRequest: string): Promise<{ url: string; confirmation_code: string }> {
    const web = this.webBase();
    const code = crypto.randomBytes(8).toString('hex');
    const parsed = this.parseSignedRequest(signedRequest);
    const userId = parsed?.user_id ? String(parsed.user_id) : '';
    if (userId) {
      // PSID is page-scoped; delete every conversation thread for this sender.
      // rt204: the customer's own deletion request (Meta's Data Deletion
      // callback) is the one thing that also clears the permanent log — it is
      // the customer's right, not a staff action.
      const ids = await this.prisma.messengerThread.findMany({ where: { senderId: userId }, select: { id: true } }).catch(() => [] as { id: string }[]);
      if (ids.length) await (this.prisma as unknown as { messengerMessageLog: { deleteMany: (a: unknown) => Promise<unknown> } }).messengerMessageLog.deleteMany({ where: { threadId: { in: ids.map((t) => t.id) } } }).catch(() => undefined);
      await this.prisma.messengerThread.deleteMany({ where: { senderId: userId } }).catch(() => undefined);
    }
    return { url: `${web}/data-deletion?id=${code}`, confirmation_code: code };
  }

  private parseSignedRequest(signed: string): { user_id?: string } | null {
    try {
      const [sig, payload] = (signed || '').split('.');
      if (!sig || !payload) return null;
      const expected = crypto.createHmac('sha256', this.appSecret()).update(payload).digest('base64url');
      if (sig !== expected) return null;
      return JSON.parse(Buffer.from(payload, 'base64').toString('utf8')) as { user_id?: string };
    } catch { return null; }
  }

  /** Fully disconnect the salon's Page: unsubscribe our app from its webhook
   *  (best-effort) and delete the stored connection so no token remains. */
  async disconnect(user: AuthenticatedUser, pageId?: string): Promise<{ connected: boolean }> {
    const tenantId = this.tenantId(user);
    if (pageId) {
      // Detach ONE page; the brain and the other pages stay.
      const pg = await this.prisma.messengerPage.findFirst({ where: { tenantId, pageId } });
      if (pg) {
        await fetch(`${GRAPH}/${pg.pageId}/subscribed_apps?access_token=${encodeURIComponent(pg.pageToken)}`, { method: 'DELETE' }).catch(() => undefined);
        await this.prisma.messengerPage.deleteMany({ where: { tenantId, pageId } });
      }
      // If the legacy mirror pointed at this page, repoint it to a survivor.
      const c0 = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
      if (c0?.pageId === pageId) {
        const next = await this.prisma.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
        await this.prisma.messengerConnection.updateMany({
          where: { tenantId },
          data: next
            ? { pageId: next.pageId, igId: next.igId, pageToken: next.pageToken, pageName: next.pageName }
            : { pageId: '', igId: null, pageToken: '', pageName: null },
        });
      }
      await this.audit(tenantId, 'messenger.page_disconnected');
      const left = await this.prisma.messengerPage.count({ where: { tenantId } });
      return { connected: left > 0 };
    }
    const c = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    if (c?.pageId && c?.pageToken) {
      await fetch(`${GRAPH}/${c.pageId}/subscribed_apps?access_token=${encodeURIComponent(c.pageToken)}`, { method: 'DELETE' }).catch(() => undefined);
    }
    const pages = await this.prisma.messengerPage.findMany({ where: { tenantId } });
    for (const pg of pages) {
      await fetch(`${GRAPH}/${pg.pageId}/subscribed_apps?access_token=${encodeURIComponent(pg.pageToken)}`, { method: 'DELETE' }).catch(() => undefined);
    }
    await this.prisma.messengerPage.deleteMany({ where: { tenantId } });
    await this.prisma.messengerConnection.deleteMany({ where: { tenantId } });
    await this.audit(tenantId, 'messenger.disconnected');
    return { connected: false };
  }

  async updateSettings(
    user: AuthenticatedUser,
    dto: { pageId?: string; igId?: string; pageToken?: string; enabled?: boolean; greeting?: string; closing?: string; agentName?: string; bizIntro?: string; aiInstruction?: string; botFacts?: BotFact[]; botMode?: 'booking' | 'sales'; quotePolicy?: QuotePolicy; leadEmail?: string; humanActiveMins?: number; graceMins?: number; chatAssignMode?: string; chatMaxOpenPerAgent?: number; chatPreferUsualTech?: boolean },
  ) {
    const tenantId = this.tenantId(user);
    const cur = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    const pageId = typeof dto.pageId === 'string' ? dto.pageId.trim() : cur?.pageId ?? '';
    const igId = typeof dto.igId === 'string' ? (dto.igId.trim() || null) : cur?.igId ?? null;
    const pageToken = cleanSecret(dto.pageToken) ?? cur?.pageToken ?? '';
    const data = {
      pageId,
      igId,
      pageToken,
      enabled: typeof dto.enabled === 'boolean' ? dto.enabled : cur?.enabled ?? false,
      greeting: typeof dto.greeting === 'string' ? dto.greeting.slice(0, 500) : cur?.greeting ?? null,
      closing: typeof dto.closing === 'string' ? (dto.closing.trim().slice(0, 500) || null) : ((cur as unknown as { closing?: string | null } | null)?.closing ?? null),
      agentName: typeof dto.agentName === 'string' ? (dto.agentName.trim().slice(0, 80) || null) : ((cur as unknown as { agentName?: string | null } | null)?.agentName ?? null),
      bizIntro: typeof dto.bizIntro === 'string' ? (dto.bizIntro.trim().slice(0, 300) || null) : ((cur as unknown as { bizIntro?: string | null } | null)?.bizIntro ?? null),
      humanActiveMins: Number.isInteger(dto.humanActiveMins) ? Math.min(720, Math.max(1, dto.humanActiveMins as number)) : ((cur as unknown as { humanActiveMins?: number } | null)?.humanActiveMins ?? DEFAULT_ACTIVE_MINS),
      graceMins: Number.isInteger(dto.graceMins) ? Math.min(60, Math.max(0, dto.graceMins as number)) : ((cur as unknown as { graceMins?: number } | null)?.graceMins ?? 0),
      // Turning auto-distribution on changes who answers customers, so it is
      // only ever written when the salon explicitly sends a value. Anything
      // unrecognised falls back to what is already stored rather than to 'on'.
      chatAssignMode: dto.chatAssignMode === 'round-robin' || dto.chatAssignMode === 'off'
        ? dto.chatAssignMode
        : ((cur as unknown as { chatAssignMode?: string } | null)?.chatAssignMode ?? 'off'),
      // 0 means no limit. Capped at 50 so a typo cannot pile a hundred live
      // conversations onto one receptionist.
      chatMaxOpenPerAgent: Number.isInteger(dto.chatMaxOpenPerAgent)
        ? Math.min(50, Math.max(0, dto.chatMaxOpenPerAgent as number))
        : ((cur as unknown as { chatMaxOpenPerAgent?: number } | null)?.chatMaxOpenPerAgent ?? 5),
      chatPreferUsualTech: typeof dto.chatPreferUsualTech === 'boolean'
        ? dto.chatPreferUsualTech
        : ((cur as unknown as { chatPreferUsualTech?: boolean } | null)?.chatPreferUsualTech ?? true),
      aiInstruction: typeof dto.aiInstruction === 'string' ? dto.aiInstruction.slice(0, 2000) : cur?.aiInstruction ?? null,
      botFacts: (Array.isArray(dto.botFacts)
        ? dto.botFacts.slice(0, 40).map((f) => {
          const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
          return { label: String(f?.label ?? '').slice(0, 60), value: String(f?.value ?? '').slice(0, 600), on: Boolean(f?.on), from: day(f?.from), until: day(f?.until) };
        })
        : (cur?.botFacts ?? [])) as unknown as Prisma.InputJsonValue,
      // The mode is a PLATFORM decision (a mis-flip turns a salon's booking bot
      // into a software salesman). Only Lumio hands may change it — the UI hides
      // the switch from salons, and this guard closes the direct-API route too.
      botMode: (user.supportSession === true || user.role === UserRole.SUPER_ADMIN) && (dto.botMode === 'sales' || dto.botMode === 'booking')
        ? dto.botMode
        : ((cur as unknown as { botMode?: string } | null)?.botMode ?? 'booking'),
      // Who names a price (sales mode): the page owner's call, nothing platform-level about it.
      ...(dto.quotePolicy === 'sales' || dto.quotePolicy === 'facts' || dto.quotePolicy === 'consult' ? ({ quotePolicy: dto.quotePolicy } as object) : {}),
      leadEmail: (user.supportSession === true || user.role === UserRole.SUPER_ADMIN) && typeof dto.leadEmail === 'string'
        ? (dto.leadEmail.trim().slice(0, 200) || null)
        : ((cur as unknown as { leadEmail?: string | null } | null)?.leadEmail ?? null),
    };
    if (!pageId) throw new BadRequestException('Enter your Facebook Page ID.');
    await this.prisma.messengerConnection.upsert({
      where: { tenantId },
      update: data,
      create: { tenantId, ...data },
    });
    if (data.enabled) {
      // Push the new greeting to EVERY connected page of this tenant — the
      // pre-chat intro screen otherwise keeps showing whatever was set at
      // connect time (a stale greeting the salon thinks they replaced).
      const pages = await this.prisma.messengerPage.findMany({ where: { tenantId }, select: { pageToken: true } }).catch(() => []);
      const tokens = new Set(pages.map((pg) => pg.pageToken).filter(Boolean));
      if (pageToken) tokens.add(pageToken);
      for (const tk of tokens) await this.setupMessengerProfile(tk, data.greeting);
    }
    return this.get(user);
  }

  /**
   * The inbox list.
   *
   * Returns the OWNERSHIP STATE, not the raw handoff flag. The old list handed
   * the dashboard a boolean and let it draw its own conclusion, which is how a
   * conversation whose last human message was nine hours old still showed
   * "human handling" — a badge that cannot tell "being answered" from
   * "abandoned" stops people looking at the ones nobody is reading.
   *
   * Deriving it here means the webhook and the screen can never disagree about
   * who owns a conversation, because they call the same function.
   */
  /**
   * rt214 — ids of this salon's conversations matching a search, newest first,
   * over EVERY conversation (not only the page on screen). Staff who see only
   * their own see only their own here too. Null: no search asked.
   */
  private async searchThreadIds(tenantId: string, q: unknown, ownUserId: string | null, take: number): Promise<string[] | null> {
    const pattern = searchPattern(q);
    if (!pattern) return null;
    const fold = (col: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${col}, '')), ${FOLD_FROM}, ${FOLD_TO})`;
    const own = ownUserId ? Prisma.sql`AND ("assignedUserId" = ${ownUserId} OR "assignedUserId" IS NULL)` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM messenger_threads
      WHERE "tenantId" = ${tenantId} ${own}
        AND (${fold(Prisma.sql`"senderName"`)} LIKE ${pattern} OR ${fold(Prisma.sql`"lastText"`)} LIKE ${pattern} OR "senderId" LIKE ${pattern})
      ORDER BY "updatedAt" DESC
      LIMIT ${take}`).catch(() => [] as { id: string }[]);
    return rows.map((r) => r.id);
  }

  /**
   * rt215 — "Khách tiềm năng": conversations in the last `days` days where the
   * customer left a phone number (typed it, or it was saved on the chat) and
   * never booked / signed up. Newest first, as a map thread → phone. Only this
   * salon's rows are ever read.
   */
  /** rt218: one scan per salon per minute is enough (the inbox, the board and the count all ask). */
  private readonly prospectCache = new Map<string, { at: number; map: Map<string, { phone: string | null; email: string | null }> }>();

  async prospectIds(tenantId: string, daysRaw?: unknown, max = 300): Promise<Map<string, { phone: string | null; email: string | null }>> {
    const days = prospectDays(daysRaw);
    const key = `${tenantId}|${days}|${max}`;
    const hit = this.prospectCache.get(key);
    if (hit && Date.now() - hit.at < 60_000) return hit.map;
    const map = await this.scanProspects(tenantId, days, max);
    this.prospectCache.set(key, { at: Date.now(), map });
    if (this.prospectCache.size > 500) this.prospectCache.delete(this.prospectCache.keys().next().value as string);
    return map;
  }

  /** Forget the cached scan (a booking, a lead won, a give-out). */
  dropProspectCache(tenantId: string): void {
    for (const k of [...this.prospectCache.keys()]) if (k.startsWith(`${tenantId}|`)) this.prospectCache.delete(k);
  }

  private async scanProspects(tenantId: string, days: number, max: number): Promise<Map<string, { phone: string | null; email: string | null }>> {
    const since = new Date(Date.now() - days * 86_400_000);
    // 1. Customer lines that hold something like a number or an email
    //    (database-side, so thousands of conversations cost one query).
    const typed = await this.prisma.$queryRaw<{ id: string; texts: unknown }[]>(Prisma.sql`
      SELECT t.id, jsonb_agg(e) AS texts
      FROM messenger_threads t, jsonb_array_elements(CASE WHEN jsonb_typeof(t.history::jsonb) = 'array' THEN t.history::jsonb ELSE '[]'::jsonb END) e
      WHERE t."tenantId" = ${tenantId} AND t.status <> 'spam'
        AND COALESCE(t."lastCustomerAt", t."updatedAt") >= ${since}
        AND e->>'role' = 'user' AND ((e->>'content') ~ '[0-9][0-9 .()-]{7,}[0-9]' OR (e->>'content') ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}')
      GROUP BY t.id
      LIMIT 3000`).catch((e) => { this.logger.warn(`prospect scan failed: ${String(e).slice(0, 160)}`); return [] as { id: string; texts: unknown }[]; });
    const phoneTyped = new Map<string, string>();
    const emailTyped = new Map<string, string>();
    for (const r of typed) {
      const p = customerPhoneFrom(r.texts); if (p) phoneTyped.set(r.id, p);
      const e = customerEmailFrom(r.texts); if (e) emailTyped.set(r.id, e);
    }
    // 2. Saved on the conversation: the linked customer, a lead card.
    const linked = await this.prisma.messengerThread.findMany({
      where: { tenantId, status: { not: 'spam' }, customerId: { not: null }, OR: [{ lastCustomerAt: { gte: since } }, { lastCustomerAt: null, updatedAt: { gte: since } }] } as never,
      select: { id: true, customerId: true, customer: { select: { phone: true, email: true } } } as never, take: 3000,
    }).catch(() => []) as unknown as { id: string; customerId: string; customer: { phone: string | null; email: string | null } | null }[];
    const leads = await this.prisma.salesLead.findMany({ where: { tenantId, threadId: { not: null } }, select: { threadId: true, phone: true, status: true }, orderBy: { createdAt: 'asc' }, take: 5000 }).catch(() => []) as { threadId: string | null; phone: string; status: string }[];
    const leadOf = new Map<string, { phone: string; status: string }>();
    for (const l of leads) if (l.threadId) leadOf.set(l.threadId, { phone: l.phone, status: l.status });
    const phoneSaved = new Map<string, string>();
    const emailSaved = new Map<string, string>();
    const custOf = new Map<string, string>();
    const digits = (v: string | null | undefined) => String(v ?? '').replace(/\D/g, '').length;
    for (const t of linked) {
      custOf.set(t.id, t.customerId);
      if (t.customer?.phone && digits(t.customer.phone) >= 8) phoneSaved.set(t.id, t.customer.phone);
      // Placeholder addresses some flows write are not a way to reach anyone.
      if (t.customer?.email && /@/.test(t.customer.email) && !/\.invalid$|@(noemail|example)\./i.test(t.customer.email)) emailSaved.set(t.id, t.customer.email.toLowerCase());
    }
    for (const [tid, l] of leadOf) if (!phoneSaved.has(tid) && l.phone && digits(l.phone) >= 8) phoneSaved.set(tid, l.phone);
    const ids = [...new Set([...phoneTyped.keys(), ...phoneSaved.keys(), ...emailTyped.keys(), ...emailSaved.keys()])];
    if (!ids.length) return new Map();
    // 3. Booked? By the linked customer, or any customer of this salon with that number / email.
    const phoneOf = (id: string) => phoneSaved.get(id) || phoneTyped.get(id) || '';
    const emailOf = (id: string) => emailSaved.get(id) || emailTyped.get(id) || '';
    const wantKeys = [...new Set(ids.map((id) => phoneKeyOf(phoneOf(id))).filter((k) => k.length >= 8))];
    const wantEmails = [...new Set(ids.map(emailOf).filter(Boolean))];
    const customers = await this.prisma.customer.findMany({
      where: { tenantId, OR: [
        { id: { in: [...new Set(ids.map((id) => custOf.get(id)).filter(Boolean) as string[])] } },
        ...wantKeys.slice(0, 2000).map((k) => ({ phone: { endsWith: k.slice(-9) } })),
        ...(wantEmails.length ? [{ email: { in: wantEmails.slice(0, 2000), mode: 'insensitive' as const } }] : []),
      ] },
      select: { id: true, phone: true, email: true }, take: 5000,
    }).catch(() => [] as { id: string; phone: string | null; email: string | null }[]);
    const bookedCust = new Set((await this.prisma.appointment.groupBy({
      by: ['customerId'], where: { tenantId, customerId: { in: customers.map((c) => c.id) }, status: { notIn: ['CANCELLED', 'REJECTED'] as never } } as never,
    }).catch(() => []) as unknown as { customerId: string }[]).map((r) => r.customerId));
    const booked = customers.filter((c) => bookedCust.has(c.id));
    const bookedKeys = new Set(booked.map((c) => phoneKeyOf(c.phone)).filter((k) => k.length >= 8));
    const bookedMails = new Set(booked.map((c) => String(c.email ?? '').toLowerCase()).filter(Boolean));
    const order = await this.prisma.messengerThread.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, lastCustomerAt: true, updatedAt: true } }).catch(() => []) as { id: string; lastCustomerAt: Date | null; updatedAt: Date }[];
    order.sort((a, b) => (b.lastCustomerAt ?? b.updatedAt).getTime() - (a.lastCustomerAt ?? a.updatedAt).getTime());
    const out = new Map<string, { phone: string | null; email: string | null }>();
    for (const t of order) {
      const cust = custOf.get(t.id);
      const isBooked = (!!cust && bookedCust.has(cust)) || bookedKeys.has(phoneKeyOf(phoneOf(t.id))) || (!!emailOf(t.id) && bookedMails.has(emailOf(t.id)));
      const c = prospectContact({ threadId: t.id, phoneTyped: phoneTyped.get(t.id) ?? null, phoneSaved: phoneSaved.get(t.id) ?? null, emailTyped: emailTyped.get(t.id) ?? null, emailSaved: emailSaved.get(t.id) ?? null, leadStatus: leadOf.get(t.id)?.status ?? null, booked: isBooked });
      if (c) out.set(t.id, c);
      if (out.size >= max) break;
    }
    return out;
  }

  /**
   * rt218 — the board: every prospect with phone and email, who holds them,
   * and the totals, for the owner (everyone) or a team member (their own and
   * the unheld ones when the salon keeps staff to their own).
   */
  async prospectBoard(user: AuthenticatedUser, daysRaw?: unknown) {
    const tenantId = this.tenantId(user);
    const days = prospectDays(daysRaw);
    const team = this.turns ? await this.turns.teamOf(tenantId).catch(() => null) : null;
    const ownOnly = String(user.role) === 'STAFF' && !user.supportSession && team && !team.staffSeeAll;
    const map = await this.prospectIds(tenantId, days, 1000);
    const rows = map.size ? await this.prisma.messengerThread.findMany({
      where: { tenantId, id: { in: [...map.keys()] }, ...(ownOnly ? { OR: [{ assignedUserId: user.userId }, { assignedUserId: null }] } : {}) },
      select: { id: true, senderName: true, pageId: true, channel: true, lastText: true, lastCustomerAt: true, updatedAt: true, assignedUserId: true, assignedUser: { select: { firstName: true, lastName: true } } } as never,
    }).catch(() => []) as unknown as { id: string; senderName: string | null; pageId: string; channel: string; lastText: string | null; lastCustomerAt: Date | null; updatedAt: Date; assignedUserId: string | null; assignedUser: { firstName: string | null; lastName: string | null } | null }[] : [];
    const pages = new Map<string, string>();
    for (const pg of await this.prisma.messengerPage.findMany({ where: { tenantId }, select: { pageId: true, pageName: true } }).catch(() => [])) pages.set(pg.pageId, String(pg.pageName ?? ''));
    const leads = rows.length ? await this.prisma.salesLead.findMany({ where: { tenantId, threadId: { in: rows.map((r) => r.id) } }, select: { threadId: true, status: true } }).catch(() => []) : [];
    const stage = new Map(leads.map((l) => [String(l.threadId), l.status]));
    const list = rows.map((r) => ({
      threadId: r.id,
      name: r.senderName || 'Khách',
      phone: map.get(r.id)?.phone ?? null,
      email: map.get(r.id)?.email ?? null,
      page: pages.get(r.pageId) || null,
      channel: r.channel,
      lastAt: (r.lastCustomerAt ?? r.updatedAt).toISOString(),
      lastText: (r.lastText ?? '').slice(0, 160),
      heldBy: r.assignedUserId ? ([r.assignedUser?.firstName, r.assignedUser?.lastName].filter(Boolean).join(' ').trim() || '—') : null,
      mine: r.assignedUserId === user.userId,
      stage: stage.get(r.id) ?? null,
    })).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    const per = new Map<string, number>();
    for (const r of list) if (r.heldBy) per.set(r.heldBy, (per.get(r.heldBy) ?? 0) + 1);
    return {
      days,
      canGiveOut: String(user.role) === 'SALON_ADMIN' || user.supportSession === true,
      totals: {
        all: list.length,
        phone: list.filter((r) => r.phone).length,
        email: list.filter((r) => r.email).length,
        both: list.filter((r) => r.phone && r.email).length,
        unheld: list.filter((r) => !r.heldBy).length,
        mine: list.filter((r) => r.mine).length,
      },
      perPerson: [...per.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
      rows: list,
    };
  }

  /**
   * rt215 — the owner gives every prospect nobody holds to the team to follow
   * up (evenly, one notification per person). Owner only; this salon only.
   */
  async giveOutProspects(user: AuthenticatedUser, daysRaw?: unknown) {
    const tenantId = this.tenantId(user);
    if (!(String(user.role) === 'SALON_ADMIN' || user.supportSession === true || String(user.role) === 'SUPER_ADMIN')) throw new ForbiddenException('Only the salon admin can give out customers.');
    if (!this.turns) throw new BadRequestException('Chia turn chưa sẵn sàng.');
    const map = await this.prospectIds(tenantId, daysRaw, 1000);
    const free = await this.prisma.messengerThread.findMany({ where: { tenantId, id: { in: [...map.keys()] }, assignedUserId: null }, select: { id: true } }).catch(() => []);
    const freeIds = new Set(free.map((f) => f.id));
    const ordered = [...map.keys()].filter((id) => freeIds.has(id));
    this.dropProspectCache(tenantId);
    return this.turns.giveOut(user, ordered, { reason: 'prospect', title: 'Bạn được giao khách tiềm năng để gọi lại', body: (n) => `${n} khách đã để lại số điện thoại nhưng chưa đặt — mở Tin nhắn › Của tôi.`, audit: 'messenger.prospects_given' });
  }

  /** rt214 — how many conversations this person can see in all, so the screen can say "100 / 2.340". */
  async countThreads(user: AuthenticatedUser): Promise<{ total: number }> {
    const tenantId = this.tenantId(user);
    const team = this.turns ? await this.turns.teamOf(tenantId).catch(() => null) : null;
    const ownOnly = String(user.role) === 'STAFF' && !user.supportSession && team && !team.staffSeeAll;
    const total = await this.prisma.messengerThread.count({
      where: { tenantId, status: { not: 'spam' }, ...(ownOnly ? { OR: [{ assignedUserId: user.userId }, { assignedUserId: null }] } : {}) } as never,
    }).catch(() => 0);
    return { total };
  }

  async listThreads(user: AuthenticatedUser, opts: { before?: string; beforeId?: string; take?: number; q?: string; prospects?: boolean; days?: number } = {}) {
    const tenantId = this.tenantId(user);
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null);
    const activeMins = (conn as unknown as { humanActiveMins?: number } | null)?.humanActiveMins ?? DEFAULT_ACTIVE_MINS;
    const botFirst = turnSettingsOf(conn as never).botFirst;
    const turnSet = turnSettingsOf(conn as never);
    // A page of the list, newest first. The first page used to be the WHOLE
    // list: fifty rows, no way to ask for more. On a busy Page fifty
    // conversations is one or two days, and the owner's exact words were
    // "tin nhắn kéo về chỉ 1 2 ngày". Now the first page is a hundred and the
    // screen asks for the next hundred with `before` = the oldest updatedAt it
    // has — a cursor, not an offset, so a conversation moving to the top while
    // the person scrolls cannot shift the page under them.
    const take = Math.min(200, Math.max(1, Math.floor(Number(opts.take) || 100)));
    const before = opts.before ? new Date(opts.before) : null;
    const listTeam = this.turns ? await this.turns.teamOf(tenantId).catch(() => null) : null;
    const ownOnly = String(user.role) === 'STAFF' && !user.supportSession && listTeam && !listTeam.staffSeeAll;
    const prospects = opts.prospects ? await this.prospectIds(tenantId, opts.days, 300) : null;
    const found = prospects ? [...prospects.keys()] : opts.q ? await this.searchThreadIds(tenantId, opts.q, ownOnly ? user.userId : null, take) : null;
    if (found && !found.length) return [];
    const rows = await this.prisma.messengerThread.findMany({
      where: found
        ? { tenantId, id: { in: found }, ...(ownOnly ? { OR: [{ assignedUserId: user.userId }, { assignedUserId: null }] } : {}) }
        : {
          tenantId,
          AND: [
            ...(ownOnly ? [{ OR: [{ assignedUserId: user.userId }, { assignedUserId: null }] }] : []),
            // rt217: the cursor is (updatedAt, id). By time alone, conversations
            // stamped in the same instant (the bulk pull of old Meta chats
            // writes hundreds at once) fell between two pages and the list
            // stopped at 100 / 200.
            ...(before && !Number.isNaN(before.getTime())
              ? [opts.beforeId
                ? { OR: [{ updatedAt: { lt: before } }, { updatedAt: before, id: { lt: String(opts.beforeId) } }] }
                : { updatedAt: { lt: before } }]
              : []),
          ],
        },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: prospects ? 300 : take,
      select: {
        id: true, senderId: true, senderName: true, lastText: true, handoff: true, pageId: true,
        updatedAt: true, channel: true,
        handoffAt: true, handoffMode: true, assignedUserId: true, status: true,
        lastCustomerAt: true, readAt: true, lastMessageAt: true, followUpAt: true, followUpNote: true,
        assignedAt: true, assignHops: true, adId: true, adAt: true,
        threadLabels: { select: { label: { select: { id: true, name: true, color: true } } } },
        // User has firstName/lastName, NOT name. Selecting a field Prisma does
        // not know throws at runtime, and the stale generated client in the dev
        // sandbox cannot catch it — so this is spelled out rather than guessed.
        assignedUser: { select: { id: true, firstName: true, lastName: true } },
      } as never,
    });
    // Name backfill runs BEHIND the response, not in front of it.
    //
    // WHAT THIS COST
    //
    // The backfill asks Meta for the display names of conversations that never
    // got one. It used to be awaited right here, so every single load of the
    // inbox waited on a Graph round-trip before painting a single row — and it
    // only takes ONE nameless conversation in the list to trigger it. A salon
    // with one "Customer 326369" in its inbox paid several seconds of blank
    // screen on every visit, for a cosmetic improvement to one row.
    //
    // Fire-and-forget instead: the names are written to the database, so the
    // next poll (30 seconds, or the next stream push) shows them. The first
    // paint costs one database query.
    void this.backfillSenderNames(rows as never, conn as never).catch(() => undefined);

    // Which Page each conversation arrived on, by name. A salon running two
    // Pages needs to answer one at a time, and the customer sees the Page's
    // name — so the person replying must see the same thing.
    const pageNames = new Map<string, string>();
    for (const pg of await this.prisma.messengerPage.findMany({ where: { tenantId }, select: { pageId: true, pageName: true, igUsername: true } }).catch(() => [])) {
      const row = pg as unknown as { pageId: string; pageName: string | null; igUsername: string | null };
      if (row.pageId) pageNames.set(row.pageId, String(row.pageName || row.igUsername || '').trim());
    }

    const now = new Date();
    return rows.map((r) => {
      const view = ownershipOf(r as never, { now, activeMins, botFirst });
      const row = r as unknown as { readAt?: Date | null; updatedAt: Date; assignedUser?: { firstName?: string | null; lastName?: string | null } | null };
      const who = [row.assignedUser?.firstName, row.assignedUser?.lastName].filter(Boolean).join(' ').trim();
      return {
        ...r,
        state: view.state,
        stateReason: view.reason,
        botOff: !(conn as { enabled?: boolean } | null)?.enabled && String((r as unknown as { channel?: string }).channel ?? '') !== 'web',
        pageName: pageNames.get(String((r as unknown as { pageId?: string }).pageId ?? '')) || null,
        // Fall back to updatedAt for rows written before the column existed, so
        // an old conversation still sorts somewhere sensible.
        lastMessageAt: (r as unknown as { lastMessageAt?: Date | null }).lastMessageAt ?? row.updatedAt,
        labels: ((r as unknown as { threadLabels?: { label: { id: string; name: string; color: string } }[] }).threadLabels ?? []).map((t) => t.label),
        assignedName: who || null,
        ...(prospects ? { prospectPhone: prospects.get((r as unknown as { id: string }).id)?.phone ?? null, prospectEmail: prospects.get((r as unknown as { id: string }).id)?.email ?? null } : {}),
        waitingMinutes: waitingMinutes(r as never, now, botFirst),
        // Chia turn: from an ad, and when this turn passes on if nobody answers (the countdown).
        fromAd: isAdThread(r as never, now),
        turnDueAt: turnSet.mode === 'round-robin' ? turnDueAt(r as never, turnSet, now)?.toISOString() ?? null : null,
        // Who must act (./thread-ownership customerWroteLast): the customer's
        // message is the last one, and it was not a goodbye the AI rightly
        // leaves alone ("cảm ơn em", a thumbs-up).
        customerLast: customerWroteLast(r as never),
        closer: customerWroteLast(r as never) && isCloser((r as unknown as { lastText?: string | null }).lastText),
        replyWindow: replyWindow(r as never, now),
        // Unread means nobody has opened it since the last MESSAGE.
        //
        // Compared against lastMessageAt, never updatedAt. Prisma moves
        // updatedAt on every write to the row, so with updatedAt here, putting
        // a label on a conversation — or setting a follow-up — would mark it
        // unread again the instant you did it. That is the same trap that
        // threw a conversation to the top of the list when you merely clicked
        // it, and it is worth being explicit about twice.
        unread: !row.readAt || row.readAt < ((r as unknown as { lastMessageAt?: Date | null }).lastMessageAt ?? row.updatedAt),
      };
    });
  }

  /**
   * Fill in display names Meta never gave us, in the background.
   *
   * Called without await from listThreads — see the note there. Writes straight
   * to the database; the rows handed to the caller are already on their way out
   * and are not waiting for this.
   */
  /** rt222: when each nameless conversation / each Page's name list was last asked of Meta. */
  private readonly nameTried = new Map<string, number>();
  private readonly pageNamesAt = new Map<string, number>();

  private async backfillSenderNames(
    rows: Array<{ id: string; senderId: string | null; senderName: string | null; pageId: string; channel: string }>,
    conn: { pageToken?: string } | null,
  ): Promise<void> {
      // Backfill the names Meta never handed over.
      //
      // Every conversation that started before the app had the right permission
      // kept a null name, and the screen showed a column of identical rows called
      // "Customer" — which is not a list, because you cannot tell one row from
      // another. One conversations lookup names all of them at once, and it only
      // runs when something is actually missing, so a fully-named inbox costs
      // nothing.
      // Typed explicitly: the generated Prisma client in the dev sandbox is stale
      // and infers these as `any`, so an implicit-any here compiles locally and
      // fails the real build. That has already cost one deploy.
      type Nameless = { id: string; senderId: string | null; senderName: string | null; pageId: string; channel: string };
      // rt222: each nameless conversation is asked about at most once an hour,
      // each Page's name list at most once per 10 minutes. It used to run on
      // EVERY list load while any row stayed nameless (a deleted Facebook
      // user never gets a name) — a Graph sweep per refresh, every few seconds.
      const nowMs = Date.now();
      const nameless = (rows as unknown as Nameless[]).filter((r) => !r.senderName && r.senderId && nowMs - (this.nameTried.get(r.id) ?? 0) > 3600_000);
      for (const r of nameless) this.nameTried.set(r.id, nowMs);
      if (this.nameTried.size > 20_000) this.nameTried.clear();
      // Zalo rows are named by their own profile API, one call each — Graph
      // knows nothing about an OA's users, and asking it would only fail slowly.
      for (const r of nameless.filter((x) => x.channel === 'zalo').slice(0, 10)) {
        const pg = await this.prisma.messengerPage.findUnique({ where: { pageId: String(r.pageId) }, select: { pageToken: true } }).catch(() => null);
        if (!pg?.pageToken) continue;
        const found = await this.zaloNameFor(pg.pageToken, String(r.senderId));
        if (!found) continue;
        r.senderName = found;
        await this.prisma.messengerThread.update({ where: { id: r.id }, data: { senderName: found } }).catch(() => undefined);
      }
      if (nameless.some((r) => r.channel !== 'zalo' && r.channel !== 'web')) {
        const byPage = new Map<string, string>();
        for (const r of nameless) {
          if (r.channel === 'zalo' || r.channel === 'web') continue; // no profile to ask for
          const pid = String(r.pageId ?? '');
          if (pid) byPage.set(pid, r.channel === 'instagram' ? 'INSTAGRAM' : 'MESSENGER');
        }
        for (const [pid, platform] of byPage) {
          if (nowMs - (this.pageNamesAt.get(pid) ?? 0) < 600_000) continue;
          this.pageNamesAt.set(pid, nowMs);
          const pg = await this.prisma.messengerPage.findUnique({ where: { pageId: pid }, select: { pageToken: true } }).catch(() => null);
          const tok = pg?.pageToken || (conn as { pageToken?: string } | null)?.pageToken;
          if (!tok) continue;
          const names = await this.fetchNamesForPage(pid, tok, platform as 'MESSENGER' | 'INSTAGRAM');
          if (!names.size) continue;
          for (const r of nameless) {
            const found = names.get(String(r.senderId));
            if (!found) continue;
            r.senderName = found;
            await this.prisma.messengerThread.update({ where: { id: r.id }, data: { senderName: found } }).catch(() => undefined);
          }
        }
      }
  }


  /**
   * One conversation, in full, for the inbox.
   *
   * Returns the messages AND what the salon knows about this customer. That
   * second half is the whole reason to answer here rather than in the Meta
   * inbox: a generic tool can show you the words, but it cannot tell you this
   * is her fourteenth visit, that she is booked for tomorrow at two, and that
   * Hà usually does her nails. Meta cannot either.
   *
   * The customer block is only filled when the link is CERTAIN — stamped when a
   * booking was made from this conversation. Otherwise it is null and the panel
   * stays empty, because showing one customer another customer's spending
   * because two people share a common name is worse than showing nothing.
   */
  /**
   * @param full  When false, answer from OUR database only — no Graph calls.
   *
   * Opening a conversation used to cost two round-trips to Meta before the
   * first bubble appeared (the transcript read and, for unnamed customers, the
   * name lookup) — the owner measured it as "mất khoảng 1 giây mỗi lần bấm".
   * The inbox now asks twice: once fast to PAINT, once full to be COMPLETE.
   * A receptionist reads the first messages while Meta is still being asked
   * about the rest.
   */
  /** The second reader (./correction-guard): true = hold the reply. Slow, failed or unsure = let it go. */
  private async secondReaderHolds(tenantId: string, reply: string): Promise<boolean> {
    const p = secondReaderPrompt(reply);
    const out = await Promise.resolve().then(() => llmChat({ system: p.system, messages: [{ role: 'user', content: p.user }], max_tokens: 8, timeoutMs: 6000 })).catch(() => null);
    if (!out) return false;
    this.usage?.record({
      feature: 'messenger', tenantId, model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
      input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
      cacheRead: out.ok ? out.reply.usage?.cacheRead ?? 0 : 0, cacheWrite: out.ok ? out.reply.usage?.cacheWrite ?? 0 : 0, failed: !out.ok,
    });
    if (!out.ok) return false;
    return secondReaderSaysLeak(out.reply.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' '));
  }

  /** Did the Page's automatic line answer the customer? One small call; when it cannot run, the AI answers as before. */
  private async automationAnswers(tenantId: string, customer: string, automation: string[]): Promise<boolean> {
    const p = automationAnsweredPrompt(customer, automation);
    const out = await Promise.resolve().then(() => llmChat({ system: p.system, messages: [{ role: 'user', content: p.user }], max_tokens: 5, timeoutMs: 5000 })).catch(() => null);
    if (!out) return false;
    this.usage?.record({
      feature: 'messenger', tenantId, model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
      input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
      cacheRead: out.ok ? out.reply.usage?.cacheRead ?? 0 : 0, cacheWrite: out.ok ? out.reply.usage?.cacheWrite ?? 0 : 0, failed: !out.ok,
    });
    if (!out.ok) return false;
    return automationAnswered(out.reply.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' '));
  }

  /** The stronger model's daily allowance, per salon (common/hard-turn). */
  private readonly hardBudget = new HardBudget();
  /** Test runs (./dry-run) have their own allowance of the stronger model — never the salon's. */
  private readonly dryBudget = new HardBudget();

  /** A brief already written for this thread at this point of the conversation (never across salons: the key carries the tenant). */
  private readonly briefs = new Map<string, { at: number; brief: HandoffBrief }>();

  /**
   * "Tóm tắt & gợi ý trả lời" (./handoff-brief): three lines and a draft for
   * the person taking the chat over. On request, one small model call; nothing
   * is sent to the customer. THIS salon's thread only.
   */
  async threadBrief(user: AuthenticatedUser, id: string, lang?: string): Promise<HandoffBrief> {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId }, select: { id: true, history: true } }) as { id: string; history: unknown } | null;
    if (!row) throw new NotFoundException('Thread not found');
    const turns = ((Array.isArray(row.history) ? row.history : []) as BriefTurn[]).filter((t) => !(t as { failed?: boolean }).failed);
    if (!canBrief(turns)) throw new BadRequestException('Nothing to summarise yet.');
    if (!process.env.ANTHROPIC_API_KEY && !openAiEnabled()) throw new BadRequestException('AI is not configured on the server.');
    const vi = (lang || 'vi') !== 'en';
    const last = turns[turns.length - 1] as { at?: string };
    const key = `${tenantId}:${id}:${turns.length}:${last?.at ?? ''}:${vi ? 'vi' : 'en'}`;
    const hit = this.briefs.get(key);
    if (hit && Date.now() - hit.at < 30 * 60_000) return hit.brief;
    const [tenant, conn] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
      this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null),
    ]);
    const notes = this.factsText(await this.factsOf(tenantId, conn as never).catch(() => []), await this.tzOf(tenantId));
    const p = briefPrompt({ business: tenant?.name ?? '', vi, transcript: briefTranscript(turns), notes, agentName: (conn as unknown as { agentName?: string | null } | null)?.agentName ?? null });
    const out = await llmChat({ system: p.system, messages: [{ role: 'user', content: p.user }], max_tokens: 500, timeoutMs: 15_000 }).catch(() => null);
    if (out) {
      this.usage?.record({
        feature: 'messenger', tenantId, model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
        input: out.ok ? out.reply.usage?.input ?? 0 : 0, output: out.ok ? out.reply.usage?.output ?? 0 : 0,
        cacheRead: out.ok ? out.reply.usage?.cacheRead ?? 0 : 0, cacheWrite: out.ok ? out.reply.usage?.cacheWrite ?? 0 : 0, failed: !out.ok,
      });
    }
    const text = out && out.ok ? out.reply.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ') : '';
    const brief = parseBrief(text);
    if (!brief) throw new BadRequestException(vi ? 'AI chưa tóm tắt được cuộc trò chuyện này — thử lại sau ít phút.' : 'The AI could not summarise this conversation — try again in a few minutes.');
    if (this.briefs.size > 500) this.briefs.clear();
    this.briefs.set(key, { at: Date.now(), brief });
    return brief;
  }

  async getThread(user: AuthenticatedUser, id: string, full = true) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({
      where: { id, tenantId },
      include: {
        assignedUser: { select: { id: true, firstName: true, lastName: true } },
        threadLabels: { select: { label: { select: { id: true, name: true, color: true } } } },
      } as never,
    }) as unknown as (Record<string, unknown> & { history?: unknown; customerId?: string | null }) | null;
    if (!row) throw new NotFoundException('Thread not found');
    // Đợt 2 permissions: a salon may keep staff to their own and nobody's conversations.
    const team = this.turns ? await this.turns.teamOf(tenantId).catch(() => null) : null;
    const staffOnly = String(user.role) === 'STAFF' && !user.supportSession;
    if (staffOnly && team && !team.staffSeeAll && (row as { assignedUserId?: string | null }).assignedUserId && (row as { assignedUserId?: string | null }).assignedUserId !== user.userId && !rescueOpen(row as never)) {
      // rt198: a customer left waiting past the alarm is open to the whole team ("ai rảnh nhận giúp").
      throw new ForbiddenException('This conversation belongs to someone else.');
    }

    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null);
    const activeMins = (conn as unknown as { humanActiveMins?: number } | null)?.humanActiveMins ?? DEFAULT_ACTIVE_MINS;
    const now = new Date();
    const botFirst = turnSettingsOf(conn as never).botFirst;
    const view = ownershipOf(row as never, { now, activeMins, botFirst });

    // Backfill the customer's name when we never got one.
    //
    // The only place it was ever fetched is the moment a NEW message arrives,
    // and only if the field was already empty. Every conversation that started
    // before the app had profile permission therefore kept a null name forever,
    // and the inbox showed eight rows all called "Customer" — a list nobody can
    // tell apart. Opening a conversation is a natural, rate-limited moment to
    // try again, and it costs nothing when it works or when it does not.
    if (full && !row.senderName && (row as { channel?: string }).channel !== 'web') {
      const pgTok = row.pageId
        ? await this.prisma.messengerPage.findUnique({ where: { pageId: String(row.pageId) }, select: { pageToken: true } }).catch(() => null)
        : null;
      const token = pgTok?.pageToken || (conn as { pageToken?: string } | null)?.pageToken;
      if (token && row.senderId) {
        // Conversations first — it is the one that actually returns a name.
        // The profile endpoint stays as a fallback because it is one small
        // request and occasionally answers when the other does not.
        const isZaloRow = (row as { channel?: string }).channel === 'zalo';
        const viaConv = row.pageId && !isZaloRow
          ? (await this.fetchNamesForPage(String(row.pageId), token, (row as { channel?: string }).channel === 'instagram' ? 'INSTAGRAM' : 'MESSENGER')).get(String(row.senderId)) ?? null
          : null;
        const name = viaConv ?? (isZaloRow
          ? await this.zaloNameFor(token, String(row.senderId))
          : await this.fetchSenderName(token, String(row.senderId)).catch(() => null));
        if (name) {
          row.senderName = name;
          await this.prisma.messengerThread.update({ where: { id: String(row.id) }, data: { senderName: name } }).catch(() => undefined);
        }
      }
    }

    let customer: Record<string, unknown> | null = null;
    if (row.customerId) {
      const c = await this.prisma.customer.findFirst({
        where: { id: row.customerId, tenantId },
        select: {
          id: true, firstName: true, lastName: true, phone: true, email: true,
          appointments: {
            orderBy: { startTime: 'desc' }, take: 5,
            select: {
              id: true, startTime: true, status: true,
              service: { select: { name: true } },
              assignedStaff: { select: { firstName: true } },
            },
          },
        },
      } as never).catch(() => null) as Record<string, unknown> | null;
      if (c) {
        const appts = (c.appointments ?? []) as { startTime: Date; assignedStaff?: { firstName?: string } | null }[];
        customer = {
          ...c,
          // Staff see "•••• 0142" when the salon asked for it (đợt 2).
          ...(staffOnly && team?.maskPhones ? { phone: maskPhone((c as { phone?: string | null }).phone), email: null } : {}),
          visits: appts.length,
          // The next appointment in the future, which is the one a person
          // answering a message actually needs on screen.
          nextAt: appts.map((a) => a.startTime).filter((d) => new Date(d) > now).sort()[0] ?? null,
          usualTech: appts.find((a) => a.assignedStaff?.firstName)?.assignedStaff?.firstName ?? null,
        };
      }
    }

    const localTurns = (Array.isArray(row.history) ? row.history : []) as Turn[];
    // rt230: when our row does not know when the customer last wrote, the
    // permanent log may (one indexed lookup, only in that case).
    const lastLoggedIn = customerLastWroteAt((row as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt, row.history)
      ? null : await this.lastLoggedCustomerAt(tenantId, String(row.id));
    // 'partial' = the fast paint (never asked Meta) · 'meta' = full transcript
    // · 'local' = asked Meta and was REFUSED, showing our 12-turn buffer. The
    // inbox tells the person which one they are reading — twelve messages
    // silently pretending to be the whole story is how someone re-asks a
    // question the customer answered last week.
    let historySource: 'partial' | 'meta' | 'local' = full ? 'local' : 'partial';
    const hiddenTurns = ((row as unknown as { hiddenTurns?: string[] | null }).hiddenTurns ?? []) as string[];

    // Read the real transcript from Meta. The local buffer is the fallback, not
    // the source — see fetchMetaHistory for why they are different things.
    let turns = localTurns;
    let metaFetched = false;
    if (full && row.pageId && row.senderId) {
      const pgTok = await this.prisma.messengerPage
        .findUnique({ where: { pageId: String(row.pageId) }, select: { pageToken: true, igId: true } })
        .catch(() => null);
      const tok = pgTok?.pageToken || (conn as { pageToken?: string } | null)?.pageToken;
      if (tok) {
        // rt205: a live refresh must not wait on Meta every time. Meta's copy is
        // kept 20 s per conversation; what changed since (a reply, a new
        // customer line) is in our own buffer and is merged on top below, so
        // the screen shows it at once.
        const cachedMeta = this.metaHistoryCache.get(String(row.id));
        // rt220: 5 minutes, not 20 s. Every live refresh of an open conversation
        // asked Meta again (and re-wrote up to 400 log rows) — with the team
        // working, the server spent its time on Graph calls and the screen sat
        // on "Máy chủ đang khởi động". Anything newer than Meta's copy is in our
        // own buffer and is merged on top, so nothing on screen is older.
        const fresh = !(cachedMeta && Date.now() - cachedMeta.at < META_HISTORY_TTL_MS);
        const meta = !fresh ? cachedMeta!.turns : await this.fetchMetaHistory(
          String(row.pageId), tok, String(row.senderId),
          (row as { channel?: string }).channel === 'instagram' ? 'INSTAGRAM' : 'MESSENGER',
          // The IG account id is who the salon IS on Instagram. Without it
          // every bot reply in an Instagram thread was drawn as the customer.
          [pgTok?.igId, (conn as { igId?: string | null } | null)?.igId],
        );
        if (meta && meta !== cachedMeta?.turns) {
          this.metaHistoryCache.set(String(row.id), { at: Date.now(), turns: meta });
          if (this.metaHistoryCache.size > 150) this.metaHistoryCache.delete(this.metaHistoryCache.keys().next().value as string);
        }
        if (meta && meta.length) historySource = 'meta';
        metaFetched = fresh;
        turns = mergeHistory(meta as never, localTurns as never) as unknown as Turn[];
      }
    }
    // rt225: the permanent log is the floor. Meta failed or hung → the whole
    // story from our own records; Meta answered but no longer reaches back as
    // far as we do → our older messages go in front of it. Never fewer
    // messages than Lumio has already seen.
    if (full) {
      const logRows = await (this.prisma as unknown as { messengerMessageLog: { findMany: (a: unknown) => Promise<LogRow[]> } }).messengerMessageLog.findMany({
        where: { tenantId, threadId: String(row.id) }, orderBy: { at: 'desc' }, take: 1000,
        select: { role: true, byName: true, content: true, images: true, messageId: true, failed: true, at: true },
      }).catch(() => [] as LogRow[]);
      if (logRows.length) {
        const logTurns = turnsFromLog([...logRows].reverse());
        if (historySource !== 'meta') {
          if (logTurns.length > localTurns.length) {
            turns = mergeHistory(logTurns as never, localTurns as never) as unknown as Turn[];
            historySource = 'meta';
          }
        } else {
          const older = olderThan(logTurns, turns as never);
          if (older.length) turns = [...(older as unknown as Turn[]), ...turns];
        }
      }
    }
    // rt204: whatever Meta still holds is copied into the permanent log the
    // first time anyone opens the conversation — older messages included —
    // so deleting it on Meta later takes nothing away from the salon.
    if (historySource === 'meta' && metaFetched) {
      const rows = logRowsFrom(tenantId, String(row.id), turns, 600);
      if (rows.length) void (this.prisma as unknown as { messengerMessageLog: { createMany: (a: unknown) => Promise<unknown> } }).messengerMessageLog.createMany({ data: rows, skipDuplicates: true }).catch(() => undefined);
    }

    // Canned replies, taken from the facts the salon already wrote for the bot.
    //
    // Deliberately NOT a second list to maintain. The owner has already typed
    // the price list, the address and the parking instructions once; asking
    // them to type it again for staff guarantees the two drift, and then the
    // bot and the receptionist quote different prices to the same customer.
    // One source, two readers.
    // `as unknown as` and not a direct cast: Prisma types a Json column as
    // JsonValue[], which does not overlap BotFact enough for TypeScript to
    // allow the one-step version. The dev sandbox's generated client is stale
    // and types it loosely, so a direct cast compiles here and fails on the
    // real build — which is exactly how this reached Render.
    // rt223: the seven lookups below are independent — asked at once, not in
    // a queue (GET /messenger/threads/:id measured ~0.9 s p50, every click).
    const pFacts = this.factsOf(tenantId, conn).catch(() => [] as BotFact[]);
    const pTz = this.tzOf(tenantId).catch(() => 'America/Los_Angeles');
    const pPg = row.pageId ? this.prisma.messengerPage.findUnique({ where: { pageId: String(row.pageId) }, select: { pageName: true } }).catch(() => null) : Promise.resolve(null);
    const pFollow = this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_FOLLOWUP_KEY }, select: { value: true } }).catch(() => null);
    const pLang = this.salonLangOf(tenantId).catch(() => 'vi' as never);
    const pNotes = this.prisma.messengerNote.findMany({
      where: { tenantId, threadId: String(row.id) },
      orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, text: true, authorName: true, createdAt: true },
    } as never).catch(() => []);
    const pBookingUrl = this.bookingUrlOf(tenantId).catch(() => null);
    const facts = await pFacts;
    const todayKey = dayKeyTz(new Date(), await pTz);
    const canned = facts
      .filter((f) => f && factLiveOn(f, todayKey) && String(f.label ?? '').trim() && String(f.value ?? '').trim())
      .slice(0, 12)
      .map((f) => ({ label: String(f.label).trim().slice(0, 40), text: String(f.value).trim().slice(0, 600) }));

    // The Page this conversation arrived on. The header says "Messenger ·
    // Nailstop & Beauty" because a salon with two Pages needs to know which
    // one they are about to answer as — the customer sees the Page's name, not
    // the salon's.
    const pg = await pPg;

    // Which bot lines were reminders (see the history mapping below).
    const nudgeLines = new Set(localTurns.filter((t) => t && t.nudge).map((t) => String(t.content ?? '').trim()));
    const followRow = await pFollow;
    const followSettings = followUpSettingsFrom(followRow?.value);
    // Our own stage directions ("[Khách gửi 1 ảnh]") in the salon's language.
    const stageLang = await pLang;
    const followCustom = { vi: followSettings.messageVi, en: followSettings.messageEn, vi2: followSettings.messageVi2, en2: followSettings.messageEn2 };

    const notes = await pNotes;
    const bookingUrlNow = await pBookingUrl;

    return {
      ...row,
      historySource,
      // The salon's Messenger/Instagram auto-reply switch is off: nobody answers
      // automatically, whatever the ownership says. The inbox must not show
      // "Bot is replying" over a conversation no bot will touch.
      botOff: !(conn as { enabled?: boolean } | null)?.enabled && String(row.channel ?? '') !== 'web',
      labels: ((row as unknown as { threadLabels?: { label: { id: string; name: string; color: string } }[] }).threadLabels ?? []).map((t) => t.label),
      // The staff's own notes; the AI's "why I did not answer" is its own field (./ai-why).
      notes: (notes as { text?: string; authorName?: string }[]).filter((n) => !isAiWhyNote(n)),
      aiWhy: (() => {
        const n = (notes as { text?: string; authorName?: string; createdAt?: Date }[]).find((x) => isAiWhyNote(x));
        const code = readAiWhy(n);
        return code && aiWhyCurrent(n?.createdAt, (row as { lastCustomerAt?: Date | null }).lastCustomerAt, customerWroteLast(row as never)) ? { code, at: n!.createdAt } : null;
      })(),
      canned,
      pageName: pg?.pageName ?? null,
      bookingUrl: bookingUrlNow,
      // Never hand the page token or anything else secret to a browser.
      // Photos ride along so the inbox shows what the customer showed the bot.
      // Messages the salon took off its own screen. Filtered HERE, on the way
      // out, and not deleted from `history` - the row stays in the database so
      // the activity log still has the whole story. Hiding is about what a
      // receptionist has to look at, not about destroying a record.
      history: turns
        .filter((t) => !isHidden(t as never, hiddenTurns))
        // messageId rides along so the screen can name a message back to us
        // when somebody hides it. See turnKeys - a position cannot do that job.
        .map((t) => ({ role: t.role, content: localizeStage(t.content, stageLang), at: t.at ?? null, manual: !!t.manual, messageId: (t as { messageId?: string | null }).messageId ?? null, ...(t.manual && t.by ? { by: t.by } : {}), ...(t.images?.length ? { images: t.images } : {}),
          // Whether the customer actually got it. Dropped here before, so a reply
          // Meta refused looked exactly like one it delivered.
          ...(t.failed ? { failed: true, sendError: (t as { sendError?: string | null }).sendError ?? null } : {}),
          // Delivered by a later resend, after Meta first refused it (./late-resend).
          ...((t as { lateAt?: string | null }).lateAt ? { lateAt: (t as { lateAt?: string | null }).lateAt } : {}),
          // How long the customer waited for this AI reply, in whole seconds
          // (wait + work + send; a held reply's hold is inside the wait).
          ...(t.role === 'assistant' && !t.manual && t.ms && Number.isFinite(t.ms.w + t.ms.t + t.ms.s) ? { tookSec: Math.max(1, Math.round((t.ms.w + t.ms.t + t.ms.s) / 1000)) } : {}),
          // What an AI reply was built from (./reply-trace) — this screen is staff-only.
          ...(t.role === 'assistant' && !t.manual && traceFrom((t as { why?: unknown }).why) ? { why: traceFrom((t as { why?: unknown }).why) } : {}),
          ...((t as { undelivered?: boolean }).undelivered ? { undelivered: true } : {}),
          ...(['page', 'automation', 'meta-ai'].includes(String((t as { source?: string }).source)) ? { source: (t as { source?: string }).source } : {}),
          // An automatic reminder, not an answer: its "Fix" edits the reminder
          // wording (settings › chat-followup), which no AI instruction reaches.
          // Meta's copy drops our flag, so the local buffer and the known lines decide.
          ...(t.role === 'assistant' && !t.manual && ((t as { nudge?: boolean }).nudge || nudgeLines.has(String(t.content ?? '').trim()) || isNudgeLine(t.content, followCustom)) ? { nudge: true } : {}) })),
      // rt227: the customer only commented on a post (Meta's notice is the last word) — the inbox explains how a reply reaches them.
      commentOnly: !!commentOnly(turns as never),
      state: view.state,
      stateReason: view.reason,
      waitingMinutes: waitingMinutes(row as never, now, botFirst),
      customerLast: customerWroteLast(row as never),
      closer: customerWroteLast(row as never) && isCloser((row as unknown as { lastText?: string | null }).lastText),
      // What KIND of page this is. A page that sells (the agency's own) has no
      // appointments to show beside a chat: the person answering needs the
      // lead — shop name, area, phone, what they asked about. A salon needs
      // the visit history. One inbox, two customer panels.
      pageKind: (conn as unknown as { botMode?: string } | null)?.botMode === 'sales' ? 'sales' : 'booking',
      lead: await this.threadLead(tenantId, String(row.id)),
      // The composer has to know BEFORE someone types a long answer. Finding
      // out after pressing send is how a reply is lost silently.
      replyWindow: replyWindow(row as never, now),
      // Which of the three windows this conversation is in. The inbox needs
      // the middle one by name: a reply going out under HUMAN_AGENT is the
      // salon promising Meta that a person wrote it, and the person typing
      // should be told they are making that promise.
      humanAgent: replyWindowState(customerLastWroteAt(
        (row as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt,
        (row as { history?: unknown }).history,
      ), now),
      // The four states the composer renders, computed by the SAME function
      // the send path enforces with. One rule, two readers - so the box can
      // never be open on a send the server is about to refuse.
      window: (() => {
        // rt230: not knowing when the customer last wrote is no longer "open".
        const w = shutByMeta((row as { history?: unknown }).history)
          ? { kind: 'closed' as const, daysLeft: 0, canSend: false, code: 'window_closed' as const }
          : windowState(
            customerLastWroteAt(
              (row as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt,
              (row as { history?: unknown }).history,
            ) ?? lastLoggedIn,
            view.state === 'human' ? 'human' : 'bot',
            now,
          );
        // Who the reply will be signed by. In the human-agent window that is
        // the person who pressed Take over - the same person the tag is a
        // promise about - so the composer can say it out loud.
        const who = (row as unknown as { assignedUser?: { firstName?: string | null; lastName?: string | null } | null }).assignedUser;
        const staffName = [who?.firstName, who?.lastName].filter(Boolean).join(' ').trim() || null;
        return { kind: w.kind, daysLeft: w.daysLeft, canSend: w.canSend, code: w.code, staffName };
      })(),
      // The header prints "wrote N ago" from this, NOT from lastMessageAt —
      // which the bot and the staff both move, and which therefore answers a
      // different question than the one the header asks.
      lastCustomerAt: (row as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt ?? null,
      customer,
    };
  }

  /**
   * The customer's real Facebook picture, fetched through US.
   *
   * WHY IT IS PROXIED AND NOT A LINK
   *
   * Graph will hand over the picture for a PSID, but only with the Page access
   * token — and that token is the key to the salon's whole inbox. Putting it in
   * an <img src> would publish it to every browser, every extension and every
   * proxy log on the way. So the browser asks US, and the token stays here.
   *
   * The other reason: the CDN url Meta redirects to is signed and expires. A
   * link stored in a row goes dead in a few hours and leaves a broken image; a
   * route stays valid forever because it re-fetches.
   *
   * Returns null when Meta will not give one (a great many people — the same
   * permission wall that withholds names), and the inbox draws initials.
   */
  async threadAvatar(user: AuthenticatedUser, id: string): Promise<{ body: Buffer; contentType: string } | null> {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({
      where: { id, tenantId }, select: { senderId: true, pageId: true, channel: true } as never,
    }) as unknown as { senderId: string | null; pageId: string | null; channel?: string | null } | null;
    if (!row?.senderId) return null;
    if (row.channel === 'web' || isWebPage(row.pageId)) return null; // a visitor has no picture; initials stand

    const cacheKey = `${row.pageId}:${row.senderId}`;
    if (this.avatarCache.size > 5000) this.avatarCache.clear(); // rt224: bounded on a 512 MB box
    const hit = this.avatarCache.get(cacheKey);
    // Six hours. Long enough that scrolling the inbox costs Meta nothing, short
    // enough that somebody who changes their picture is not stuck for a week.
    if (hit && Date.now() - hit.at < 6 * 3_600_000) return hit.body ? { body: hit.body, contentType: hit.contentType } : null;

    // rt224: the Page token is looked up once per 10 minutes, not twice per
    // face (a list of faces was two database trips each, in the same pool as
    // everything else). Keyed by salon AND Page so one salon's token can never
    // serve another's.
    const tokKey = `${tenantId}|${row.pageId ?? ''}`;
    const tokHit = this.avatarTokens.get(tokKey);
    let token: string | null | undefined = tokHit && Date.now() - tokHit.at < 600_000 ? tokHit.token : undefined;
    if (token === undefined) {
      const [pg, conn] = await Promise.all([
        row.pageId ? this.prisma.messengerPage.findFirst({ where: { pageId: String(row.pageId), tenantId }, select: { pageToken: true } }).catch(() => null) : Promise.resolve(null),
        this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageToken: true } }).catch(() => null),
      ]);
      token = pg?.pageToken || conn?.pageToken || null;
      this.avatarTokens.set(tokKey, { at: Date.now(), token });
      if (this.avatarTokens.size > 2000) this.avatarTokens.clear();
    }
    if (!token) return null;

    const release = await this.avatarSlot();
    try {
      // Zalo has no picture endpoint: the User Detail call names the CDN URL
      // and we fetch that. Same cache, same refusal memory as Graph.
      let picUrl = `${GRAPH}/${encodeURIComponent(String(row.senderId))}/picture?width=96&height=96&redirect=true&access_token=${encodeURIComponent(token)}`;
      if (row.channel === 'zalo') {
        const prof = await fetchZaloProfile(token, String(row.senderId));
        if (!prof.avatar) {
          this.avatarCache.set(cacheKey, { at: Date.now(), body: null, contentType: '' });
          return null;
        }
        picUrl = prof.avatar;
      }
      const r = await fetch(picUrl, { signal: AbortSignal.timeout(8_000) });
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) {
        // Remember the refusal too, or every render retries a request Meta has
        // already said no to.
        this.avatarCache.set(cacheKey, { at: Date.now(), body: null, contentType: '' });
        return null;
      }
      const body = Buffer.from(await r.arrayBuffer());
      this.avatarCache.set(cacheKey, { at: Date.now(), body, contentType: type });
      return { body, contentType: type };
    } catch {
      this.avatarCache.set(cacheKey, { at: Date.now(), body: null, contentType: '' });
      return null;
    } finally {
      release();
    }
  }

  /** rt224: Page tokens for pictures, per salon+Page, 10 minutes. */
  private readonly avatarTokens = new Map<string, { at: number; token: string | null }>();
  /** rt224: at most 6 picture downloads from Meta at once for the whole API. */
  private avatarBusy = 0;
  private readonly avatarQueue: (() => void)[] = [];
  private async avatarSlot(): Promise<() => void> {
    if (this.avatarBusy >= 6) await new Promise<void>((r) => this.avatarQueue.push(r));
    this.avatarBusy += 1;
    let done = false;
    return () => { if (done) return; done = true; this.avatarBusy -= 1; this.avatarQueue.shift()?.(); };
  }

  /**
   * Zalo users whose profile Zalo refused to give us, and when. On the free
   * OA tiers every lookup is refused, and a refused lookup retried on every
   * inbox load and every message is a slow inbox for nothing. One hour, in
   * memory — an upgrade shows up on the next hour, or the next restart.
   */
  private readonly zaloProfileMiss = new Map<string, number>();
  private async zaloNameFor(token: string, senderId: string): Promise<string | null> {
    const missAt = this.zaloProfileMiss.get(senderId);
    if (missAt && Date.now() - missAt < 3_600_000) return null;
    const prof = await fetchZaloProfile(token, senderId).catch(() => ({ name: null, avatar: null, error: 'threw' }));
    if (!prof.name) {
      this.zaloProfileMiss.set(senderId, Date.now());
      if (this.zaloProfileMiss.size > 2000) this.zaloProfileMiss.clear();
      if (prof.error) this.logger.warn(`Zalo profile lookup refused for …${senderId.slice(-6)}: ${String(prof.error).slice(0, 120)}`);
    }
    return prof.name;
  }

  /** Small, bounded: a salon has tens of conversations, not thousands open. */
  private readonly avatarCache = new Map<string, { at: number; body: Buffer | null; contentType: string }>();

  /**
   * Add an internal note to a conversation.
   *
   * This does NOT touch the message history and does NOT call Meta. A note is
   * for the people answering, and the customer must never be able to receive
   * one. That is why it is its own table and its own endpoint rather than a
   * flagged row in the thread — the mistake it prevents cannot be undone.
   */
  async addNote(user: AuthenticatedUser, threadId: string, text: string) {
    const tenantId = this.tenantId(user);
    const body = String(text ?? '').trim();
    if (!body) throw new BadRequestException('Note is empty.');

    const row = await this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId }, select: { id: true } });
    if (!row) throw new NotFoundException('Thread not found');

    const me = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { firstName: true, lastName: true, email: true } }).catch(() => null);
    // Name captured now, not looked up later: a note written by someone who has
    // since left the salon should still say who wrote it.
    const authorName = [me?.firstName, me?.lastName].filter(Boolean).join(' ').trim() || me?.email || 'Lumio';

    await this.prisma.messengerNote.create({
      data: { tenantId, threadId: row.id, authorId: user.userId, authorName, text: body.slice(0, 2000) },
    } as never);
    await this.audit(tenantId, 'messenger.note_added', { userId: user.userId, threadId: row.id });
    return this.listNotes(user, threadId);
  }

  async listNotes(user: AuthenticatedUser, threadId: string) {
    const tenantId = this.tenantId(user);
    const rows = await this.prisma.messengerNote.findMany({
      where: { tenantId, threadId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, text: true, authorName: true, createdAt: true },
    } as never).catch(() => []);
    return (rows as { text?: string; authorName?: string }[]).filter((n) => !isAiWhyNote(n));
  }

  /**
   * The AI sent nothing: why, kept on the conversation for whoever opens it
   * (./ai-why). ONE such note per conversation — the newest reason replaces
   * the last. This salon's thread only; never awaited by the customer's turn,
   * never fatal.
   */
  private noteWhy(tenantId: string, threadId: string, code: AiWhy): void {
    void Promise.resolve().then(async () => {
      const own = await this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId }, select: { id: true } });
      if (!own) return;
      await this.prisma.messengerNote.deleteMany({ where: { tenantId, threadId, authorName: AI_NOTE_AUTHOR, text: { startsWith: '[[AI_WHY ' } } } as never);
      await this.prisma.messengerNote.create({ data: { tenantId, threadId, authorId: null, authorName: AI_NOTE_AUTHOR, text: aiWhyNote(code) } } as never);
    }).catch(() => undefined);
  }

  async deleteNote(user: AuthenticatedUser, threadId: string, noteId: string) {
    const tenantId = this.tenantId(user);
    // rt204: staff cannot remove what was written in a conversation — only
    // the owner may take a note away, and its text stays in the audit log.
    if (!(String(user.role) === 'SALON_ADMIN' || user.supportSession === true || String(user.role) === 'SUPER_ADMIN')) {
      throw new ForbiddenException('Chỉ chủ tiệm mới xoá được ghi chú.');
    }
    const note = await this.prisma.messengerNote.findFirst({ where: { id: noteId, tenantId, threadId } as never, select: { text: true, authorName: true } as never }).catch(() => null) as { text?: string; authorName?: string } | null;
    if (note) await this.audit(tenantId, 'messenger.note_deleted', { userId: user.userId, threadId, metadata: { text: String(note.text ?? '').slice(0, 2000), author: note.authorName ?? null } });
    // Scoped by tenantId AND threadId: an id from another salon's inbox must
    // not delete anything here.
    await this.prisma.messengerNote.deleteMany({ where: { id: noteId, tenantId, threadId } } as never).catch(() => undefined);
    return this.listNotes(user, threadId);
  }

  // ---- Labels and follow-ups ------------------------------------------------

  /** The salon's own label set. Nothing is seeded — see the migration. */
  async listLabels(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    return this.prisma.messengerLabel.findMany({
      where: { tenantId }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, color: true },
    } as never).catch(() => []);
  }

  async createLabel(user: AuthenticatedUser, name: string, color: string) {
    const tenantId = this.tenantId(user);
    const clean = String(name ?? '').trim().slice(0, 40);
    if (!clean) throw new BadRequestException('Label needs a name.');
    // A hex we do not recognise becomes the default rather than being written
    // raw into a style attribute.
    const hex = /^#[0-9a-fA-F]{6}$/.test(String(color ?? '')) ? String(color) : '#6366f1';
    await this.prisma.messengerLabel.upsert({
      where: { tenantId_name: { tenantId, name: clean } },
      // Renaming to an existing name is a no-op rather than an error: somebody
      // typing a label they already have meant to use that one.
      update: { color: hex },
      create: { tenantId, name: clean, color: hex },
    } as never);
    return this.listLabels(user);
  }

  async deleteLabel(user: AuthenticatedUser, labelId: string) {
    const tenantId = this.tenantId(user);
    await this.prisma.messengerLabel.deleteMany({ where: { id: labelId, tenantId } } as never).catch(() => undefined);
    return this.listLabels(user);
  }

  /** Put a label on a conversation, or take it off. */
  async setThreadLabel(user: AuthenticatedUser, threadId: string, labelId: string, on: boolean) {
    const tenantId = this.tenantId(user);
    // Both ids checked against this tenant. An id from another salon's inbox
    // must not be attachable here, and must not be removable either.
    const [thread, label] = await Promise.all([
      this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId }, select: { id: true } }),
      this.prisma.messengerLabel.findFirst({ where: { id: labelId, tenantId }, select: { id: true } } as never),
    ]);
    if (!thread || !label) throw new NotFoundException('Not found');

    if (on) {
      await this.prisma.messengerThreadLabel.upsert({
        where: { threadId_labelId: { threadId, labelId } },
        update: {},
        create: { tenantId, threadId, labelId },
      } as never).catch(() => undefined);
    } else {
      await this.prisma.messengerThreadLabel.deleteMany({ where: { threadId, labelId, tenantId } } as never).catch(() => undefined);
    }
    return { ok: true };
  }

  /**
   * Set or clear a follow-up date.
   *
   * Deliberately NOT a label. A label says where a conversation stands; a
   * follow-up says when to come back, and it can go overdue — that is the whole
   * point of it. A tag reading "cần gọi lại" is true forever and therefore tells
   * nobody anything on any particular morning.
   */
  async setFollowUp(user: AuthenticatedUser, threadId: string, at: string | null, note: string | null) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId }, select: { id: true } });
    if (!row) throw new NotFoundException('Thread not found');

    const when = at ? new Date(at) : null;
    // An unparseable date CLEARS the follow-up rather than storing garbage that
    // would either never come due or come due immediately.
    const valid = when && Number.isFinite(when.getTime()) ? when : null;
    await this.prisma.messengerThread.update({
      where: { id: row.id },
      data: { followUpAt: valid, followUpNote: valid ? String(note ?? '').trim().slice(0, 300) || null : null } as never,
    });
    return { ok: true };
  }

    /** Opening a conversation marks it read, so the unread count means something. */
  async markThreadRead(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Thread not found');
    // rt221 — THE LOOP BEHIND "hệ thống đang load rất chậm". Every write to a
    // conversation nudges every open inbox to refresh (rt205), and a refresh of
    // the open conversation marks it read — which was a write, which nudged
    // again: each open screen re-loaded itself back-to-back, for ever, the more
    // people working the worse. A conversation already read since its last
    // message is left alone, so reading it again writes nothing.
    const r0 = row as unknown as { readAt?: Date | null; lastMessageAt?: Date | null; updatedAt?: Date | null };
    const lastMsg = r0.lastMessageAt ?? null;
    const alreadyRead = !!r0.readAt && (!lastMsg || new Date(r0.readAt).getTime() >= new Date(lastMsg).getTime());
    if (!alreadyRead) await this.prisma.messengerThread.update({ where: { id: row.id }, data: { readAt: new Date() } as never });
    // rt213: the turn rule "not opened in X min" asks whether the PERSON GIVEN
    // the customer opened it — not whether anyone did (the owner looking used
    // to count as the assignee opening it, and the turn never moved).
    const assignee = (row as unknown as { assignedUserId?: string | null }).assignedUserId;
    if (assignee && assignee === user.userId) void this.turns?.noteOpened(tenantId, row.id, user.userId);
    return { ok: true };
  }

  /**
   * Hand the unread mark back.
   *
   * `readAt: null` rather than a date in the past: unread is computed as
   * "readAt is missing, or older than the last message", so null is the one
   * value that stays unread no matter what arrives next. Backdating would be
   * undone by the next inbound message re-stamping lastMessageAt.
   */
  async markThreadUnread(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Thread not found');
    await this.prisma.messengerThread.update({ where: { id: row.id }, data: { readAt: null } as never });
    return { ok: true };
  }

  /**
   * Mark every conversation in this salon read.
   *
   * Scoped by tenantId like every other query here — a salon can only ever
   * clear its own pile. `updateMany` and not a loop: this is one statement
   * against rows the caller already owns.
   */
  async markAllRead(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const r = await this.prisma.messengerThread.updateMany({
      where: { tenantId },
      data: { readAt: new Date() } as never,
    });
    return { ok: true, count: r.count };
  }

  /**
   * "Take over" / "Give back to bot", pressed by a person in the dashboard.
   *
   * This is a DECISION, so taking over writes handoffMode 'locked' and the
   * fifteen-minute timer does not apply. Before this, the button bought fifteen
   * minutes and then the bot answered over whoever pressed it — which is how a
   * salesperson got contradicted mid-pitch in front of a customer.
   *
   * The automatic path (pauseForHuman, when an echo arrives that we did not
   * send) still writes 'auto' and still expires, because that one really is a
   * guess: the person may have answered once and left.
   */
  async setHandoff(user: AuthenticatedUser, id: string, handoff: boolean) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Thread not found');
    await this.prisma.messengerThread.update({
      where: { id: row.id },
      data: handoff
        ? {
            handoff: true,
            handoffAt: new Date(),
            handoffMode: 'locked',
            // Taking a conversation means owning it. Without this the inbox
            // would show "someone is holding this" and be unable to say who.
            assignedUserId: user.userId,
            readAt: new Date(),
            status: 'open',
          }
        : {
            handoff: false,
            handoffAt: null,
            handoffMode: 'auto',
            // Released deliberately, so the thread goes back to the bot rather
            // than sitting in "waiting for a person who has walked away".
            assignedUserId: null,
          } as never,
    });
    await this.audit(tenantId, handoff ? 'messenger.thread_claimed' : 'messenger.thread_released');
    return { ok: true };
  }

  /**
   * Close a conversation, or move it out of the way as junk.
   *
   * THREE STATES, AND THE THIRD IS NOT A TIDIER 'done'
   *
   * 'done' means handled - a real customer, answered, finished. A new message
   * from them REOPENS it, because they came back and that matters.
   *
   * 'spam' means this is not a customer. A bot, a scammer, somebody who typed
   * "hi" and vanished, a test conversation from the week the salon was setting
   * the Page up. When they write again it must NOT reopen: the whole point is
   * that the inbox stops asking about them.
   *
   * Marking spam also does three quiet things that are the real benefit:
   *   - stamps it read, so it stops counting against the unread badge;
   *   - releases the thread from whoever was holding it;
   *   - stops the bot answering (see replyAndRecord) - which is the one that
   *     costs money, because a scam bot messaging every hour was getting an
   *     AI-written reply every hour.
   *
   * Nothing is deleted. The conversation, its whole transcript and its notes
   * are exactly where they were, one filter chip away.
   */
  async setThreadStatus(user: AuthenticatedUser, id: string, status: 'open' | 'done' | 'spam') {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Thread not found');
    await this.prisma.messengerThread.update({
      where: { id: row.id },
      data: (status === 'spam'
        ? { status, readAt: new Date(), handoff: false, handoffMode: 'auto', assignedUserId: null }
        : { status }) as never,
    });
    await this.audit(tenantId, status === 'spam' ? 'messenger.thread_spam' : 'messenger.thread_status', { userId: user.userId, threadId: row.id, metadata: { status } });
    this.events.publish(tenantId, 'message');
    return { ok: true };
  }

  /** Salon admin labels a conversation with the customer's name (CRM-style).
   *  Used when the Graph profile lookup is unavailable (e.g. pre-approval). */
  async renameThread(user: AuthenticatedUser, id: string, name: string) {
    const tenantId = this.tenantId(user);
    const clean = (name || '').trim().slice(0, 80);
    if (!clean) throw new BadRequestException('Name is required.');
    const row = await this.prisma.messengerThread.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!row) throw new NotFoundException('Thread not found');
    await this.prisma.messengerThread.update({ where: { id: row.id }, data: { senderName: clean } });
    await this.audit(tenantId, 'messenger.thread_renamed', { userId: user.userId, threadId: row.id, metadata: { name: clean } });
    return { ok: true as const, name: clean };
  }

  /** Danger zone (salon admin): delete ALL Messenger conversation history for
   *  this tenant — used to start a clean App-Review recording. The Facebook
   *  connection, tokens, webhook subscription and bot settings are untouched. */
  async clearAllConversations(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const res = await this.prisma.messengerThread.deleteMany({ where: { tenantId } });
    await this.audit(tenantId, 'messenger.conversations_cleared');
    return { ok: true as const, removed: res.count };
  }

  /** Remove ONLY Meta-review test turns (content containing "META-REVIEW-") from
   *  this tenant's threads. Real customer messages, threads, tokens and the
   *  Facebook connection are untouched. */
  async clearReviewData(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const rows = await this.prisma.messengerThread.findMany({
      where: { tenantId }, select: { id: true, history: true, lastText: true },
    });
    let removed = 0;
    for (const r of rows) {
      const hist = (Array.isArray(r.history) ? r.history : []) as Turn[];
      const kept = hist.filter((t) => !String((t as { content?: unknown }).content ?? '').includes('META-REVIEW-'));
      if (kept.length === hist.length) continue;
      removed += hist.length - kept.length;
      const lastUser = [...kept].reverse().find((t) => t.role === 'user');
      await this.prisma.messengerThread.update({
        where: { id: r.id },
        data: {
          history: kept as unknown as Prisma.InputJsonValue,
          lastText: r.lastText && r.lastText.includes('META-REVIEW-')
            ? (lastUser ? String(lastUser.content).slice(0, 300) : null)
            : r.lastText,
        },
      });
    }
    await this.audit(tenantId, 'messenger.review_data_cleared');
    return { ok: true as const, removed };
  }

  /** Manually send a message from the connected Page to a conversation. The
   *  salon (or a Meta reviewer) triggers a REAL Send API call from the app UI —
   *  this is the user-initiated "live send" the Messenger permission requires. */
  /**
   * The first name a manual reply is signed with in the inbox.
   *
   * Reads only the signed-in person's own row, so it can never name somebody
   * from another salon. A support session answers as "Lumio" rather than as
   * the support agent's private account.
   */
  private async staffNameOf(user: AuthenticatedUser): Promise<string | null> {
    if ((user as { supportSession?: boolean }).supportSession === true) return 'Lumio';
    try {
      const u = await this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { firstName: true, email: true, staffMember: { select: { firstName: true } } },
      });
      return staffLabel(u ? { firstName: u.firstName, staffFirstName: u.staffMember?.firstName ?? null, email: u.email } : null);
    } catch {
      return null;
    }
  }

  /** The salon's public booking link, for the inbox's "Link đặt lịch" chip. */
  private async bookingUrlOf(tenantId: string): Promise<string | null> {
    try {
      const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } });
      return t?.slug ? bookingUrl(t.slug) : null;
    } catch {
      return null;
    }
  }

  async sendManual(user: AuthenticatedUser, threadId: string | undefined, text: string) {
    const tenantId = this.tenantId(user);
    const body = (text || '').trim();
    if (!body) throw new BadRequestException('Message text is required.');
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    const thread = threadId
      ? await this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId } })
      : await this.prisma.messengerThread.findFirst({ where: { tenantId }, orderBy: { updatedAt: 'desc' } });
    if (!thread) throw new NotFoundException('No conversation yet — the customer must message the Page first (24h messaging window).');
    this.noteStaffAnswer(tenantId, thread as unknown as { id: string; history?: unknown }, body);
    // rt320: a person answered — a flood pause on this conversation (./abuse-guard) ends.
    this.flood.release(thread.id);
    const by = await this.staffNameOf(user);
    const sig = by ? { by } : {};

    // A website thread needs no Page and no token: the reply is written into
    // the history the visitor's browser is polling. A person answering puts
    // the thread in their hands, exactly as a Page-inbox reply would.
    if (((thread as unknown as { channel?: string }).channel ?? '') === 'web' || isWebPage(thread.pageId)) {
      const wAt = new Date().toISOString();
      const hist0 = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      await this.prisma.messengerThread.update({
        where: { id: thread.id },
        data: {
          history: this.windowOf(thread.id, [...hist0, { role: 'assistant', content: body, manual: true, at: wAt, ...sig }], (thread as unknown as { summary?: string | null }).summary ?? null) as unknown as Prisma.InputJsonValue,
          lastText: cutText(body, 300), lastMessageAt: new Date(), readAt: new Date(),
          handoff: true, handoffAt: new Date(),
        } as never,
      });
      await this.audit(tenantId, 'messenger.manual_send', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
      this.events.publish(tenantId, 'message');
      return { ok: true as const, messageId: null, recipientId: thread.senderId, at: wAt, channel: 'web' };
    }
    if (!conn?.pageId || !conn?.pageToken) throw new BadRequestException('Connect a Facebook Page first.');

    const pg = await this.prisma.messengerPage.findFirst({ where: { tenantId, pageId: thread.pageId } });
    const sendToken = pg?.pageToken || conn.pageToken;

    // A Zalo thread's manual reply goes out the Zalo mouth — Graph would 400
    // on an OA-scoped user id and the receptionist would think Zalo is down.
    if (((thread as unknown as { channel?: string }).channel ?? '') === 'zalo') {
      const zr = await sendZaloText(sendToken, thread.senderId, body.slice(0, 1900));
      const zAt = new Date().toISOString();
      const hist0 = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const turn = { role: 'assistant', content: body, manual: true, at: zAt, ...sig, ...(zr.ok ? {} : { failed: true }) };
      await this.prisma.messengerThread.update({
        where: { id: thread.id },
        data: {
          history: this.windowOf(thread.id, [...hist0, turn as Turn], (thread as unknown as { summary?: string | null }).summary ?? null) as unknown as Prisma.InputJsonValue,
          lastText: cutText(body, 300), lastMessageAt: new Date(), readAt: new Date(),
          handoff: true, handoffAt: new Date(),
        } as never,
      }).catch(() => undefined);
      if (!zr.ok) throw new BadRequestException(zr.error || 'Zalo từ chối tin nhắn (có thể đã quá cửa sổ trả lời).');
      await this.audit(tenantId, 'messenger.manual_send', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
      this.events.publish(tenantId, 'message');
      return { ok: true as const, messageId: null, recipientId: thread.senderId, at: zAt, channel: 'zalo' };
    }

    /**
     * A PERSON is sending this one — that is what this whole method is.
     *
     * Inside Meta's 24 hours it goes as an ordinary RESPONSE. Outside it, the
     * only thing that may go at all is a message from a human being, tagged
     * HUMAN_AGENT, and Meta allows that for seven days. Until now every reply
     * left as RESPONSE, so a receptionist answering on day two simply got an
     * error — and the app was asking App Review for a feature it never used.
     */
    // lastCustomerAt is the column only an inbound webhook moves. Reading the
    // history buffer alone let a thread with no timestamped user turn resolve
    // to "unknown", which sends as RESPONSE — and that is how a reply went out
    // 21 days after the customer last wrote, with the server never objecting.
    //
    // THE SERVER DECIDES, NOT THE SCREEN.
    //
    // Meta's reviewer can call this endpoint directly with curl. If the rule
    // lived only in the composer the message would still go out, and the note
    // we submit to Meta - which states that Lumio stops sending after seven
    // days - would be a false statement. So the age is recomputed HERE from
    // the database column, and nothing the browser sends is trusted.
    const sendNow = new Date();
    const ownerView = ownershipOf(thread as never, { now: sendNow });
    // rt230: our row may not know when the customer last wrote (an imported
    // conversation): the permanent log is asked; and once Meta has refused a
    // person's message as "window closed", it stays shut until the customer writes.
    const knownIn = customerLastWroteAt((thread as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt, thread.history)
      ?? await this.lastLoggedCustomerAt(tenantId, thread.id);
    const win = shutByMeta(thread.history)
      ? windowState(new Date(0), 'human', sendNow)
      : windowState(knownIn, ownerView.state === 'human' ? 'human' : 'bot', sendNow);
    if (!win.canSend || !win.body) {
      const code = win.code ?? 'window_closed';
      // Every refusal is on the record with the three things an audit asks:
      // which conversation, how old the customer's last message was, who tried.
      this.logger.warn(
        `human_agent_block code=${code} conversation_id=${thread.id} age_hours=${win.ageHours ?? 'unknown'} staff_id=${user.userId ?? 'unknown'}`,
      );
      if (code === 'window_closed') {
        const hist0 = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
        await this.prisma.messengerThread.update({
          where: { id: thread.id },
          data: {
            history: this.windowOf(thread.id, [...hist0, { role: 'assistant', content: body, manual: true, failed: true, at: sendNow.toISOString(), ...sig }], (thread as unknown as { summary?: string | null }).summary ?? null) as unknown as Prisma.InputJsonValue,
          },
        }).catch(() => undefined);
      }
      // 403, not 400: this is "you may not", not "your request was malformed".
      // The code is what the inbox switches on; the message is the fallback
      // for anything that only knows how to print an error.
      throw new ForbiddenException({
        statusCode: 403,
        code,
        error: 'Forbidden',
        message: blockMessage(code),
        daysLeft: win.daysLeft,
      });
    }
    if (win.kind === 'human-agent') {
      // A tagged send is the salon promising Meta a person wrote this one.
      // The promise is logged where it can be checked afterwards.
      this.logger.log(
        `human_agent_tag conversation_id=${thread.id} age_hours=${win.ageHours ?? 0} days_left=${win.daysLeft ?? 0} staff_id=${user.userId ?? 'unknown'}`,
      );
    }
    const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(sendToken)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ recipient: { id: thread.senderId }, ...win.body, message: { text: body.slice(0, 1900) } }),
    });
    let out = (await res.json().catch(() => ({}))) as { message_id?: string; error?: { message?: string; code?: number; error_subcode?: number } };
    let viaComment = false;
    // rt227: #551 on someone who only commented on a post — answer them the one
    // way Meta allows, a private reply to their comment.
    if ((!res.ok || out.error) && (out.error?.code === 551 || out.error?.error_subcode === 1545041)) {
      const pr = await this.privateReplyToComment(thread as never, sendToken, body).catch(() => null);
      if (pr?.message_id) { out = { message_id: pr.message_id }; viaComment = true; }
    }
    this.rememberSentMid(out.message_id);
    if (!viaComment && (!res.ok || out.error)) {
      // Keep an auditable "Failed" row in the activity log, then surface the error.
      const hist = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const failed = this.windowOf(thread.id, [...hist, { role: 'assistant', content: body, manual: true, failed: true, at: new Date().toISOString(), ...sig }], (thread as unknown as { summary?: string | null }).summary ?? null);
      await this.prisma.messengerThread.update({
        where: { id: thread.id },
        data: { history: failed as unknown as Prisma.InputJsonValue },
      }).catch(() => undefined);
      // rt227: say it in words a receptionist can act on, not "(#551) This person isn't available".
      const e551 = out.error?.code === 551 || out.error?.error_subcode === 1545041;
      const onlyComment = e551 && !!commentOnly((Array.isArray(thread.history) ? thread.history : []) as never);
      const refusal = readSendRefusal(res.status, out.error as never);
      // rt230: a PERSON sent this — never "Meta không cho bot gửi"; and the
      // conversation is marked shut so the box says so before the next try.
      const friendly = onlyComment ? COMMENT_ONLY_REASON : e551 ? UNREACHABLE_REASON : refusal.windowClosed ? personWindowReason(win.ageHours) : refusal.reason;
      if (refusal.windowClosed) {
        const marked = failed.map((t, i) => (i === failed.length - 1 ? { ...t, windowShut: true, sendError: friendly } : t));
        await this.prisma.messengerThread.update({ where: { id: thread.id }, data: { history: marked as unknown as Prisma.InputJsonValue } }).catch(() => undefined);
      }
      this.logger.warn(`manual send refused thread=${thread.id} page=${thread.pageId} window=${win.kind} code=${out.error?.code ?? res.status}/${out.error?.error_subcode ?? ''}`);
      throw new BadRequestException(friendly || out.error?.message || 'Facebook rejected the message (the 24h messaging window may have closed).');
    }
    const sentAtIso = new Date().toISOString(); // single timestamp: history row === API response
    const history = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
    const next = this.windowOf(thread.id, [...history, { role: 'assistant', content: body, manual: true, at: sentAtIso, messageId: out.message_id || null, ...sig }], (thread as unknown as { summary?: string | null }).summary ?? null);
    await this.prisma.messengerThread.update({
      where: { id: thread.id },
      // lastMessageAt is stamped HERE TOO, not only when the customer writes.
      //
      // This was the bug behind "sắp xếp chưa hoạt động đúng": a staff reply
      // wrote history and nothing else, so the row kept the customer's old
      // timestamp and stayed where it was. Somebody answered a customer at
      // 20:37 and the conversation sat in third place showing 19:44 — the
      // person replying could not see their own work. A message you sent is a
      // message that happened.
      data: {
        history: next as unknown as Prisma.InputJsonValue,
        // The preview follows the newest message, including our own.
        //
        // It used to keep the customer's last words while the timestamp beside
        // it moved to the staff reply, so the row described two different
        // messages at once. A list that quietly disagrees with itself is how
        // people stop trusting the list.
        lastText: cutText(body, 300),
        lastMessageAt: new Date(),
        // Read, too. Unread means "nobody has looked since the last message",
        // and the person who just typed the last message has plainly looked.
        // Without this, sending a reply moves lastMessageAt past readAt and the
        // conversation marks ITSELF unread — which would then ring the new
        // message alarm at the person who just answered.
        readAt: new Date(),
      } as never,
    });
    // A human just spoke in this thread — the bot yields immediately (and
    // re-engages per the 15-min/5-min yield rules), so replies never collide.
    await this.prisma.messengerThread.updateMany({
      where: { id: thread.id, tenantId },
      data: { handoff: true, handoffAt: new Date() } as never,
    }).catch(() => undefined);
    await this.audit(tenantId, 'messenger.manual_send', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
    const ch = ((thread as unknown as { channel?: string }).channel === 'instagram') ? 'instagram' : 'messenger';
    return { ok: true as const, messageId: out.message_id || null, recipientId: thread.senderId, at: sentAtIso, channel: ch };
  }

  /**
   * rt204 — the permanent record of one conversation, for the owner: every
   * message logged (append-only; also what was deleted or hidden on Meta),
   * and every action on it — who sent, who took it, notes, status, turns.
   */
  async threadRecord(user: AuthenticatedUser, threadId: string) {
    const tenantId = this.tenantId(user);
    if (!(String(user.role) === 'SALON_ADMIN' || user.supportSession === true || String(user.role) === 'SUPER_ADMIN')) throw new ForbiddenException('Chỉ chủ tiệm xem được lịch sử lưu trữ.');
    const thread = await this.prisma.messengerThread.findFirst({ where: { id: String(threadId ?? ''), tenantId }, select: { id: true, senderName: true } });
    if (!thread) throw new NotFoundException('Thread not found');
    const db = this.prisma as unknown as Record<string, any>;
    const messages = await db.messengerMessageLog.findMany({ where: { tenantId, threadId: thread.id }, orderBy: { at: 'asc' }, take: 3000, select: { role: true, byName: true, content: true, images: true, failed: true, at: true } }).catch(() => []);
    const audits = await this.prisma.auditLog.findMany({ where: { tenantId, resourceId: thread.id }, orderBy: { createdAt: 'asc' }, take: 1000, select: { action: true, userId: true, metadata: true, createdAt: true } }).catch(() => []);
    const turns = await db.chatAssignmentLog?.findMany({ where: { tenantId, threadId: thread.id }, orderBy: { createdAt: 'asc' }, take: 1000, select: { userId: true, fromUserId: true, byUserId: true, reason: true, createdAt: true } }).catch(() => []) ?? [];
    const ids = new Set<string>();
    for (const a of audits) if (a.userId) ids.add(a.userId);
    for (const t of turns as { userId?: string | null; fromUserId?: string | null; byUserId?: string | null }[]) for (const id of [t.userId, t.fromUserId, t.byUserId]) if (id) ids.add(id);
    const people = ids.size ? await this.prisma.user.findMany({ where: { tenantId, id: { in: [...ids] } }, select: { id: true, firstName: true, lastName: true } }).catch(() => []) : [];
    const name = (id?: string | null) => { if (!id) return null; const u = people.find((p) => p.id === id); return u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || 'Nhân viên' : 'Nhân viên cũ'; };
    const actions = [
      ...audits.map((a) => ({ at: a.createdAt, kind: a.action, who: name(a.userId), detail: (a.metadata ?? null) as unknown })),
      ...(turns as { userId?: string | null; fromUserId?: string | null; byUserId?: string | null; reason: string; createdAt: Date }[]).map((t) => ({ at: t.createdAt, kind: `turn.${t.reason}`, who: name(t.byUserId) ?? null, detail: { to: name(t.userId), from: name(t.fromUserId) } as unknown })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    await this.audit(tenantId, 'messenger.record_viewed', { userId: user.userId, threadId: thread.id });
    return { customer: thread.senderName ?? null, messages, actions };
  }

  /** 404 unless this conversation belongs to the caller's salon. */
  async assertOwnThread(user: AuthenticatedUser, threadId: string): Promise<void> {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.messengerThread.findFirst({ where: { id: String(threadId ?? ''), tenantId }, select: { id: true } });
    if (!row) throw new NotFoundException('Thread not found');
  }

  /**
   * A PERSON sends a photo from the Inbox (18/11/2026). Until now the reply
   * box was text only: a receptionist asked "which design?" had to pick up
   * her own phone and answer from the Page app — outside Lumio, where the AI
   * and the rest of the team could not see it.
   *
   * `url` is a public https address the caller has just stored in THIS
   * salon's own upload folder (the controller does that; nothing a browser
   * names is fetched). Everything else is sendManual's rules, unchanged: the
   * thread is looked up inside the caller's salon, Meta's 24-hour / 7-day
   * window is decided here from the database, a person's reply takes the
   * conversation from the AI, and the send is audited.
   */
  /**
   * rt227 — the private reply to a commenter (see ./comment-reply). Finds the
   * post from Meta's own notice in the conversation, the customer's comment on
   * it, and sends ONE message to that comment. Null when any step is missing.
   */
  private async privateReplyToComment(thread: { pageId?: string | null; senderId?: string | null; senderName?: string | null; history?: unknown }, token: string, text: string): Promise<{ message_id?: string } | null> {
    const only = commentOnly((Array.isArray(thread.history) ? thread.history : []) as never);
    if (!only) return null;
    const postId = postIdFromNotice(only.notice);
    if (!postId) return null;
    const cr = await fetch(`${GRAPH}/${encodeURIComponent(postId)}/comments?fields=id,message,from{id,name},created_time&order=reverse_chronological&limit=100&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(8_000) });
    const cj = (await cr.json().catch(() => ({}))) as { data?: GraphComment[]; error?: { message?: string } };
    if (cj.error || !Array.isArray(cj.data)) { this.logger.warn(`private reply: comments of ${postId} unreadable: ${(cj.error?.message ?? '').slice(0, 120)}`); return null; }
    const c = pickComment(cj.data, { psid: thread.senderId ?? null, name: thread.senderName ?? null, text: only.commentText });
    if (!c) return null;
    const r = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ recipient: { comment_id: c.id }, message: { text: text.slice(0, 1900) } }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await r.json().catch(() => ({}))) as { message_id?: string; error?: { message?: string } };
    if (!r.ok || j.error) { this.logger.warn(`private reply refused: ${(j.error?.message ?? '').slice(0, 160)}`); return null; }
    return { message_id: j.message_id };
  }

  async sendManualPhoto(user: AuthenticatedUser, threadId: string, url: string) {
    const tenantId = this.tenantId(user);
    if (!/^https:\/\/[^\s"'<>]+$/i.test(String(url ?? ''))) throw new BadRequestException('Not a photo address.');
    const thread = await this.prisma.messengerThread.findFirst({ where: { id: String(threadId ?? ''), tenantId } });
    if (!thread) throw new NotFoundException('Thread not found');
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    const by = await this.staffNameOf(user);
    const channel = String((thread as unknown as { channel?: string }).channel ?? '');
    const web = channel === 'web' || isWebPage(thread.pageId);
    const stage = '[Đã gửi 1 ảnh]';
    const record = async (extra: Record<string, unknown>, sent: boolean) => {
      const at = new Date().toISOString();
      const hist = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const turn = { role: 'assistant', content: stage, manual: true, at, images: [url], ...(by ? { by } : {}), ...extra } as unknown as Turn;
      await this.prisma.messengerThread.updateMany({
        where: { id: thread.id, tenantId },
        data: {
          history: this.windowOf(thread.id, [...hist, turn], (thread as unknown as { summary?: string | null }).summary ?? null) as unknown as Prisma.InputJsonValue,
          ...(sent ? { lastText: stage, lastMessageAt: new Date(), readAt: new Date(), handoff: true, handoffAt: new Date() } : {}),
        } as never,
      });
      return at;
    };
    if (web) {
      const at = await record({}, true);
      await this.audit(tenantId, 'messenger.manual_photo', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
      this.events.publish(tenantId, 'message');
      return { ok: true as const, at, channel: 'web', url };
    }
    if (!conn?.pageId || !conn?.pageToken) throw new BadRequestException('Connect a Facebook Page first.');
    const pg = await this.prisma.messengerPage.findFirst({ where: { tenantId, pageId: thread.pageId } });
    const sendToken = pg?.pageToken || conn.pageToken;
    if (channel === 'zalo') {
      const zr = await sendZaloImage(sendToken, thread.senderId, url);
      const at = await record(zr.ok ? {} : { failed: true }, zr.ok);
      if (!zr.ok) throw new BadRequestException(zr.error || 'Zalo từ chối ảnh (có thể đã quá cửa sổ trả lời).');
      await this.audit(tenantId, 'messenger.manual_photo', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
      this.events.publish(tenantId, 'message');
      return { ok: true as const, at, channel: 'zalo', url };
    }
    // The same window as a typed reply — decided by the server, from the database.
    const now = new Date();
    const ownerView = ownershipOf(thread as never, { now });
    const win = windowState(customerLastWroteAt((thread as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt, thread.history), ownerView.state === 'human' ? 'human' : 'bot', now);
    if (!win.canSend || !win.body) {
      const code = win.code ?? 'window_closed';
      this.logger.warn(`human_agent_block code=${code} conversation_id=${thread.id} age_hours=${win.ageHours ?? 'unknown'} staff_id=${user.userId ?? 'unknown'} kind=photo`);
      throw new ForbiddenException({ statusCode: 403, code, error: 'Forbidden', message: blockMessage(code), daysLeft: win.daysLeft });
    }
    const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(sendToken)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ recipient: { id: thread.senderId }, ...win.body, message: { attachment: { type: 'image', payload: { url, is_reusable: false } } } }),
      signal: AbortSignal.timeout(20_000),
    }).catch((e) => ({ ok: false, json: async () => ({ error: { message: String((e as Error)?.message ?? e) } }) }) as unknown as Response);
    const out = (await res.json().catch(() => ({}))) as { message_id?: string; error?: { message?: string } };
    this.rememberSentMid(out.message_id);
    if (!res.ok || out.error) {
      await record({ failed: true, sendError: String(out.error?.message ?? '').slice(0, 200) || null }, false).catch(() => undefined);
      throw new BadRequestException(out.error?.message || 'Facebook rejected the photo (the messaging window may have closed).');
    }
    const at = await record({ messageId: out.message_id || null }, true);
    await this.audit(tenantId, 'messenger.manual_photo', { userId: user.userId, threadId: thread.id }); await this.turns?.claimIfFree(tenantId, thread.id, user.userId, user.supportSession ? 'SUPPORT' : String(user.role)); void this.turns?.noteReply(tenantId, thread.id, user.userId);
    this.events.publish(tenantId, 'message');
    return { ok: true as const, at, channel: channel === 'instagram' ? 'instagram' : 'messenger', url };
  }

  /**
   * Meta only delivers a webhook field when BOTH levels subscribe to it: the
   * APP-level subscription (App Dashboard) and the page-level subscribed_apps.
   * Pages are handled by resubscribeAllPages(); this repairs the APP level —
   * message_echoes was never ticked in the dashboard, so human replies from
   * the Page inbox were invisible and the bot kept talking over staff.
   * Reads the existing subscription (its exact callback_url), unions the
   * fields and re-POSTs with our verify token. Meta re-verifies the callback
   * via GET, which our webhook answers. Cached 10 minutes.
   */
  private appSubCache: { at: number; fields: string[]; echoOk: boolean } | null = null;
  /** The callback URL Meta holds for this app's page subscription — where EVERY Page's events go. */
  private appCallbackUrl: string | null = null;
  /** The callback URL Meta holds for this app's INSTAGRAM subscription (null = none read yet). */
  private appIgCallbackUrl: string | null = null;
  private async ensureAppSubscription(force = false, object: 'page' | 'instagram' = 'page'): Promise<{ fields: string[]; echoOk: boolean; error?: string; callbackUrl?: string | null }> {
    if (object === 'page' && !force && this.appSubCache && Date.now() - this.appSubCache.at < 10 * 60_000) {
      return { fields: this.appSubCache.fields, echoOk: this.appSubCache.echoOk };
    }
    const out: { fields: string[]; echoOk: boolean; error?: string; callbackUrl?: string | null } = { fields: [], echoOk: false };
    try {
      const id = this.appId();
      const secret = this.appSecret();
      if (!id || !secret) { out.error = 'FB_APP_ID/FB_APP_SECRET not set'; return out; }
      const token = `${id}|${secret}`;
      const res = await fetch(`${GRAPH}/${id}/subscriptions?access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(8000) });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { object?: string; callback_url?: string; fields?: ({ name?: string } | string)[] }[];
      };
      const sub = (json.data || []).find((d) => d.object === object);
      if (object === 'page' && sub?.callback_url) this.appCallbackUrl = sub.callback_url;
      if (object === 'instagram') this.appIgCallbackUrl = sub?.callback_url ?? null;
      out.callbackUrl = sub?.callback_url ?? null;
      const names = (sub?.fields || [])
        .map((f) => (typeof f === 'string' ? f : f?.name || ''))
        .filter(Boolean);
      out.fields = names;
      // messaging_handovers: so a Page whose conversations another app holds
      // (Meta's Business Agent) still reaches us — see the standby branch of
      // handleWebhook. Page-object only; Instagram has no handover edge here.
      // Instagram (Messenger Platform, Facebook Login): echoes come INSIDE
      // `messages`, and there is no `message_echoes` field to subscribe —
      // asking for it made every repair fail with "An unknown error occurred".
      const need = object === 'page' ? ['messages', 'messaging_postbacks', 'message_echoes', 'messaging_handovers'] : ['messages', 'messaging_postbacks'];
      const missing = need.filter((n) => !names.includes(n));
      if (!missing.length) {
        out.echoOk = true;
      } else if (sub?.callback_url || object === 'instagram') {
        // Instagram may have NO subscription yet — reuse the page callback URL,
        // which is the same webhook endpoint.
        const callback = sub?.callback_url
          || (await this.pageCallbackUrl(token, id))
          || `${this.apiBase()}/api/messenger/webhook`;
        const fields = Array.from(new Set([...names, ...need, ...(object === 'page' ? ['message_reactions', 'feed'] : [])])).join(',');
        const body = new URLSearchParams({
          object,
          callback_url: callback,
          fields,
          verify_token: this.verifyToken(),
          access_token: token,
        });
        const fix = await fetch(`${GRAPH}/${id}/subscriptions`, { method: 'POST', body, signal: AbortSignal.timeout(8000) });
        const fixJson = (await fix.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
        if (fixJson.success) {
          out.fields = fields.split(',');
          out.echoOk = true;
          this.logger.log(`app webhook subscription (${object}) repaired: added ${missing.join(', ')}`);
        } else {
          out.error = String(fixJson.error?.message || 'Meta refused without a message').slice(0, 300);
          this.logger.warn(`app webhook repair refused (${object}): ${out.error}`);
        }
      }
    } catch (e) {
      out.error = String(e).slice(0, 300);
      this.logger.warn(`app subscription check failed: ${out.error}`);
    }
    if (object === 'page') this.appSubCache = { at: Date.now(), fields: out.fields, echoOk: out.echoOk };
    return out;
  }

  /** Read the callback URL Meta already has for this app (any object), so an
   *  Instagram subscription reuses the exact verified endpoint. */
  private async pageCallbackUrl(appToken: string, appId: string): Promise<string | null> {
    try {
      const res = await fetch(`${GRAPH}/${appId}/subscriptions?access_token=${encodeURIComponent(appToken)}`);
      const json = (await res.json().catch(() => ({}))) as { data?: { callback_url?: string }[] };
      return (json.data || []).map((d) => d.callback_url).find(Boolean) || null;
    } catch {
      return null;
    }
  }

  /** Verify the connected Page is subscribed to our app's webhook (the
   *  pages_manage_metadata use case) and return the Page name + subscribed fields.
   *  This reads GET /{page-id}/subscribed_apps straight from the Graph API so the
   *  UI shows the real subscription state, not a hard-coded label. */
  /** Meta's own answer to "may this Page token read its Instagram conversations?" — the newest one's time, or the refusal word for word. */
  private async probeIgConversations(pageId: string, pageToken: string): Promise<{ ok: true; newestAt: string | null } | { ok: false; error: string }> {
    try {
      const res = await fetch(`${GRAPH}/${pageId}/conversations?platform=instagram&limit=1&fields=id,updated_time&access_token=${encodeURIComponent(pageToken)}`, { signal: AbortSignal.timeout(8000) });
      const j = (await res.json().catch(() => ({}))) as { data?: { updated_time?: string }[]; error?: { message?: string; code?: number } };
      if (j.error) return { ok: false, error: `${j.error.message || 'Graph error'}${j.error.code != null ? ` (#${j.error.code})` : ''}` };
      return { ok: true, newestAt: j.data?.[0]?.updated_time ?? null };
    } catch (e) {
      return { ok: false, error: String(e).slice(0, 160) };
    }
  }

  /** Is this Page subscribed to OUR app (by id)? */
  private async pageSubscribedToUs(pageId: string, pageToken: string): Promise<boolean> {
    try {
      const r = await fetch(`${GRAPH}/${pageId}/subscribed_apps?access_token=${encodeURIComponent(pageToken)}`, { signal: AbortSignal.timeout(8000) });
      const j = (await r.json().catch(() => ({}))) as { data?: { id?: string }[] };
      const apps = j.data || [];
      return this.appId() ? apps.some((a) => String(a.id) === this.appId()) : apps.length > 0;
    } catch { return false; }
  }

  async webhookStatus(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const c = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
    if (!c?.pageId || !c?.pageToken) return { connected: false as const };
    let pageName = c.pageName || '';
    let subscribed = false;
    let fields: string[] = [];
    let otherApps: string[] = [];
    let subscribeError: string | null = this.subscribeErrors.get(c.pageId) ?? null;
    try {
      // Page name is captured at connect (pages_show_list). Only hit the Graph
      // node as a fallback — a direct name read can require pages_read_engagement.
      if (!pageName) {
        const nameRes = await fetch(`${GRAPH}/${c.pageId}?fields=name&access_token=${encodeURIComponent(c.pageToken)}`, { signal: AbortSignal.timeout(8000) });
        const nameJson = (await nameRes.json().catch(() => ({}))) as { name?: string };
        pageName = nameJson.name || '';
      }
      const subRes = await fetch(`${GRAPH}/${c.pageId}/subscribed_apps?access_token=${encodeURIComponent(c.pageToken)}`, { signal: AbortSignal.timeout(8000) });
      const subJson = (await subRes.json().catch(() => ({}))) as { data?: { id?: string; name?: string; subscribed_fields?: string[] }[]; error?: { message?: string } };
      // OUR app, by id — not "whichever app is first". A Page subscribed only
      // to another app (an agency reporting app, Meta's own tools) used to read
      // as Active here while nothing ever reached this server.
      const apps = subJson.data || [];
      const mine = this.appId() ? apps.find((a) => String(a.id) === this.appId()) : apps[0];
      subscribed = Boolean(mine);
      fields = mine?.subscribed_fields || [];
      otherApps = apps.filter((a) => a !== mine).map((a) => a.name || String(a.id || '?'));
      if (subJson.error?.message) subscribeError = subJson.error.message;
    } catch (e) {
      this.logger.warn(`webhook status check failed: ${String(e).slice(0, 120)}`);
    }
    const appSub = await this.ensureAppSubscription(true);
    // Instagram diagnostics — surfaced so a blocked DM pipeline can be read
    // from the dashboard instead of guessed at.
    const igOn = process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true';
    let ig: Record<string, unknown> | undefined;
    if (igOn) {
      // The Page that carries the Instagram account (a salon may have several Pages).
      const pg = await this.prisma.messengerPage.findFirst({ where: { tenantId, igId: { not: null } }, select: { igId: true, pageToken: true, pageId: true } }).catch(() => null);
      const igSub = await this.ensureAppSubscription(true, 'instagram');
      let igUsername: string | null = null;
      let probe: { ok: true; newestAt: string | null } | { ok: false; error: string } | null = null;
      let pageSubscribed = subscribed;
      if (pg?.igId && pg.pageToken) {
        // Re-read the handle every time this panel is opened rather than trusting
        // the copy saved at connect time: a salon that renames its Instagram
        // account would otherwise see the old @handle here forever, and the
        // owner uses exactly this line to confirm the right account is linked.
        igUsername = await this.fetchIgUsername(pg.igId, pg.pageToken);
        if (igUsername) {
          await this.prisma.messengerPage.updateMany({
            where: { tenantId, igId: pg.igId },
            data: { igUsername } as never,
          }).catch(() => undefined);
        }
        probe = await this.probeIgConversations(pg.pageId, pg.pageToken);
        // Instagram on a second Page: that Page's own subscription is the one that counts.
        if (pg.pageId !== c.pageId) pageSubscribed = await this.pageSubscribedToUs(pg.pageId, pg.pageToken);
      }
      const ours = await this.prisma.messengerThread.findFirst({ where: { tenantId, channel: 'instagram' } as never, orderBy: { lastMessageAt: 'desc' } as never, select: { lastMessageAt: true } as never }).catch(() => null) as { lastMessageAt?: Date | null } | null;
      const igThreads = await this.prisma.messengerThread.count({ where: { tenantId, channel: 'instagram' } as never }).catch(() => 0);
      const igTrace = pg?.igId ? this.webhookTrace.get(pg.igId) ?? null : null;
      const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u).host : null; } catch { return null; } };
      const hosts = [hostOf(process.env.PUBLIC_API_URL), hostOf(process.env.RENDER_EXTERNAL_URL), hostOf(this.apiBase())].filter((h): h is string => !!h);
      const appReadable = !(igSub.error && !igSub.fields.length);
      const verdict = igVerdict({
        igId: pg?.igId ?? null,
        pageSubscribed,
        app: appReadable ? { fields: igSub.fields, callbackUrl: igSub.callbackUrl ?? null } : null,
        appUnreadable: !appReadable,
        myHosts: hosts,
        probe,
        ourNewestAt: ours?.lastMessageAt ? new Date(ours.lastMessageAt).toISOString() : null,
        lastEventAt: igTrace ? new Date(igTrace.at).toISOString() : null,
      });
      ig = {
        enabled: true, igId: pg?.igId ?? null, igUsername,
        // The verdict (instagram-status.ts) and the facts behind it.
        state: verdict.state, receiving: verdict.state !== 'not_receiving', reason: verdict.reason, reasonVi: verdict.reasonVi,
        pageSubscribed, appObject: igSub.fields, appError: igSub.error ?? null, appCallbackUrl: igSub.callbackUrl ?? null,
        metaNewestAt: probe && probe.ok ? probe.newestAt : null, probeError: probe && !probe.ok ? probe.error : null,
        ourNewestAt: ours?.lastMessageAt ?? null, threads: igThreads,
        lastEvent: igTrace ? { at: new Date(igTrace.at).toISOString(), count: igTrace.count, lane: igTrace.lane } : null,
      };
    }
    const trace = this.webhookTrace.get(c.pageId) ?? null;
    const threads = await this.prisma.messengerThread.count({ where: { tenantId } }).catch(() => 0);
    // Does Meta's callback point at THIS server? A Render service answers on
    // its onrender.com name AND any custom domain (PUBLIC_API_URL), so both
    // count — and an event that has actually arrived here settles it outright.
    const host = (u: string | null | undefined) => { try { return u ? new URL(u).host : null; } catch { return null; } };
    const callbackUrl = this.appCallbackUrl;
    const myHosts = new Set([host(process.env.PUBLIC_API_URL), host(process.env.RENDER_EXTERNAL_URL), host(this.apiBase())].filter((h): h is string => !!h));
    const anyEventHere = this.webhookTrace.size > 0 || this.rejectedWebhooks.count > 0;
    const callbackMatches = callbackUrl ? (anyEventHere || myHosts.has(host(callbackUrl) || '')) : null;
    return {
      connected: true as const,
      instagram: ig,
      pageId: c.pageId,
      pageName,
      subscribed,
      // The last event Facebook delivered for this Page since the server
      // started (null = nothing yet), and how many conversations are stored.
      lastEvent: trace ? { at: new Date(trace.at).toISOString(), count: trace.count, lane: trace.lane, preview: trace.preview } : null,
      // The same, as ANY API process saw it (the line above is this process only).
      lastEventAny: ((await this.prisma.setting.findFirst({ where: { tenantId, key: WEBHOOK_LAST_KEY }, select: { value: true } }).catch(() => null))?.value ?? null) as { at: string; lane: string } | null,
      serverStartedAt: new Date(this.startedAt).toISOString(),
      threads,
      // Where Meta actually delivers this app's events, and whether that is THIS
      // server — two API deployments share one app only if each has its own.
      callbackUrl,
      callbackMatches,
      // Other apps also subscribed to this Page (Meta's tools, an agency app).
      otherApps,
      // The last error Meta gave when we subscribed this Page (null = none).
      subscribeError,
      // Events that reached this URL but were signed by a different app secret.
      rejected: this.rejectedWebhooks.count ? { count: this.rejectedWebhooks.count, at: new Date(this.rejectedWebhooks.at).toISOString() } : null,
      // Events that arrived for a Page this server has no row for.
      unrouted: this.unroutedWebhooks.get(c.pageId) ? { count: this.unroutedWebhooks.get(c.pageId)!.count, at: new Date(this.unroutedWebhooks.get(c.pageId)!.at).toISOString() } : null,
      fields,
      appFields: appSub.fields,
      echoOk: appSub.echoOk && fields.includes('message_echoes'),
      // The bot's last send to Meta: delivered, or Meta's refusal in plain words.
      lastSend: ((await this.prisma.setting.findFirst({ where: { tenantId, key: META_SEND_TRACE_KEY }, select: { value: true } }).catch(() => null))?.value ?? null) as { at: string; ok: boolean; code: string; error: string } | null,
      // Meta's Business AI seen answering on this Page ("Your AI agent will respond.") — the bot yields to it.
      metaAi: ((await this.prisma.setting.findFirst({ where: { tenantId, key: META_AI_SEEN_KEY }, select: { value: true } }).catch(() => null))?.value ?? null) as { at: string; threadId: string; text: string } | null,
      verifiedAt: new Date().toISOString(),
      webhookUrl: `${this.apiBase()}/api/messenger/webhook`,
    };
  }

  /**
   * MIRROR THE PAGE'S CONVERSATIONS — the inbox must not depend on the
   * webhook alone. Meta's /conversations edge is read for every connected
   * Page: on connect, every few minutes (syncAllConversations), and on demand
   * from the status page. Each conversation becomes a thread with its turns;
   * turns already held (same side, same text, within two minutes) are not
   * added twice. A customer message the webhook never delivered — still the
   * last line of the conversation after two minutes, with nobody answering —
   * goes through handleMessage like a live one, so the bot answers it. Needs
   * pages_messaging on the Page token; a refusal is returned, not swallowed.
   * One salon's Pages only.
   */
  /** Per Page: the newest `updated_time` seen, so a sweep touches only what changed. */
  private readonly syncSeen = new Map<string, string>();
  /** Per Page: Meta's last refusal to mirror Instagram (kept, not logged every minute). */
  private readonly igSyncErrors = new Map<string, string>();
  async syncConversations(tenantId: string, opts: { limit?: number; reply?: boolean; incremental?: boolean; lines?: number; /** rt212: follow Meta's pages back in time */ pages?: number; /** rt212: stop at conversations last active before this ISO time */ since?: string; onProgress?: (scanned: number) => void } = {}) {
    const pages = await this.prisma.messengerPage.findMany({ where: { tenantId, enabled: true }, select: { pageId: true, pageToken: true, pageName: true, igId: true } }).catch(() => [] as { pageId: string; pageToken: string; pageName: string | null; igId: string | null }[]);
    const conn = pages.length ? null : await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageId: true, pageToken: true, pageName: true, igId: true } });
    const targets = (pages.length ? pages : conn?.pageId && conn.pageToken ? [{ pageId: conn.pageId, pageToken: conn.pageToken, pageName: conn.pageName, igId: conn.igId }] : [])
      .filter((p) => !isWebPage(p.pageId) && !p.pageId.startsWith('zalo:'));
    if (!targets.length) throw new BadRequestException('No Page connected');
    const take = Math.min(100, Math.max(1, Math.round(opts.limit ?? 50) || 50));
    const lines = Math.min(20, Math.max(1, Math.round(opts.lines ?? 20) || 20));
    const reply = opts.reply !== false;
    let imported = 0, updated = 0, skipped = 0, answered = 0;
    const errors: string[] = [];
    // Instagram DMs are mirrored too (they used to depend on the webhook alone,
    // so one DM the webhook dropped was a DM nobody ever saw).
    const igOn = process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true';
    for (const pg of targets) {
      const sources: { platform: 'messenger' | 'instagram'; channel: Channel; own: string[]; entry: string; key: string }[] = [
        { platform: 'messenger', channel: 'messenger', own: [pg.pageId], entry: pg.pageId, key: pg.pageId },
        ...(igOn && pg.igId ? [{ platform: 'instagram' as const, channel: 'instagram' as Channel, own: [pg.igId, pg.pageId], entry: pg.igId, key: `${pg.pageId}:ig` }] : []),
      ];
      for (const src of sources) {
      const url = `${GRAPH}/${pg.pageId}/conversations?platform=${src.platform}&limit=${take}&fields=id,updated_time,participants,messages.limit(${lines}){${GRAPH_MSG_FIELDS}}&access_token=${encodeURIComponent(pg.pageToken)}`;
      let json: { data?: { id: string; updated_time?: string; participants?: { data?: { id: string; name?: string; username?: string }[] }; messages?: { data?: GraphMsg[] } }[]; error?: { message?: string; code?: number }; paging?: { next?: string } };
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
        json = (await res.json().catch(() => ({}))) as typeof json;
      } catch (e) { errors.push(`${pg.pageName || pg.pageId}: ${String(e).slice(0, 120)}`); continue; }
      if (json.error) {
        const why = `${pg.pageName || pg.pageId}${src.platform === 'instagram' ? ' (Instagram)' : ''}: ${json.error.message || 'Graph error'} (code ${json.error.code ?? '?'})`;
        // The minute-by-minute sweep would repeat an Instagram refusal forever
        // in the log; it is kept for the status page instead (webhook-status
        // shows Meta's words), and reported on a manual or first mirror.
        if (src.platform === 'instagram' && opts.incremental) { this.igSyncErrors.set(pg.pageId, why); continue; }
        errors.push(why);
        continue;
      }
      if (src.platform === 'instagram') this.igSyncErrors.delete(pg.pageId);
      // rt212: the old conversations too — Meta's pages followed back in time,
      // until the chosen date or the page cap. Newest first, so a stop leaves
      // the most recent customers in.
      if ((opts.pages ?? 1) > 1 && Array.isArray(json.data)) {
        let next = json.paging?.next;
        let n = 1;
        while (next && n < (opts.pages ?? 1)) {
          const tail = json.data[json.data.length - 1]?.updated_time ?? '';
          if (opts.since && tail && tail < opts.since) break;
          const more = await fetch(next, { signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => null) as typeof json | null;
          if (!more || more.error || !Array.isArray(more.data) || !more.data.length) break;
          json.data.push(...more.data);
          next = more.paging?.next;
          n += 1;
          opts.onProgress?.(json.data.length);
        }
      }
      const seenBefore = opts.incremental ? this.syncSeen.get(src.key) ?? null : null;
      const r = await this.mirrorConversations(tenantId, pg, src, json.data || [], { seenBefore, since: opts.since, reply });
      imported += r.imported; updated += r.updated; skipped += r.skipped; answered += r.answered;
      const newest = r.newest;
      if (newest) this.syncSeen.set(src.key, newest);
      }
    }
    if (imported || updated) this.events.publish(tenantId, 'message');
    return { imported, updated, skipped, answered, errors };
  }

  /**
   * rt229: one page of Meta's conversation list written into the inbox —
   * shared by the minute-by-minute mirror and "Kéo tin cũ" (which saves each
   * page as it arrives instead of holding the whole walk in memory).
   */
  private async mirrorConversations(
    tenantId: string,
    pg: { pageId: string },
    src: { platform: 'messenger' | 'instagram'; channel: Channel; own: string[]; entry: string },
    convs: { id: string; updated_time?: string; participants?: { data?: { id: string; name?: string; username?: string }[] }; messages?: { data?: GraphMsg[] } }[],
    opts: { seenBefore: string | null; since?: string; reply: boolean },
  ): Promise<{ imported: number; updated: number; skipped: number; answered: number; newest: string }> {
    // How long an unanswered customer line may wait before the sync treats it as
    // missed by the webhook: the live path answers within ~20 s (4 s gather +
    // the model), so 45 s leaves no room for a double reply.
    const MISSED_AFTER_MS = 45_000;
    const sameTurn = (hist: Turn[], t: Turn) => hist.some((h) => h.role === t.role && h.content === t.content && Math.abs(new Date(h.at || 0).getTime() - new Date(t.at || 0).getTime()) < 120_000);
    const seenBefore = opts.seenBefore;
    const reply = opts.reply;
    let imported = 0, updated = 0, skipped = 0, answered = 0;
    let newest = seenBefore ?? '';
    for (const conv of convs) {
      if (conv.updated_time && conv.updated_time > newest) newest = conv.updated_time;
      // Unchanged since the last tick: nothing to read.
      if (seenBefore && conv.updated_time && conv.updated_time <= seenBefore) { skipped++; continue; }
      if (opts.since && conv.updated_time && conv.updated_time < opts.since) { skipped++; continue; }
      const other = src.platform === 'instagram'
        ? igCustomer(conv.participants?.data, src.entry, pg.pageId)
        : (() => { const o = (conv.participants?.data || []).find((p) => p.id !== pg.pageId); return o ? { id: o.id, name: o.name || null } : null; })();
      if (!other) { skipped++; continue; }
      // rt229: a photo, a sticker, a voice note counts too — a customer who
      // only sent pictures used to be skipped, and pictures went missing.
      const turns: Turn[] = [];
      for (const m of [...(conv.messages?.data || [])].reverse()) { // oldest first
        if (!m?.created_time) continue;
        const ours = src.own.includes(m.from?.id ?? '');
        const line = graphLine(m, ours);
        if (!line) continue;
        const pics = line.images.length ? { images: line.images } : {};
        // A line sent by the Page outside Lumio (a person in Business Suite,
        // Meta's Business Agent, another tool) is NOT the bot's: it is marked
        // like a staff reply, with its origin, so the inbox never shows it as "AI".
        turns.push(ours
          ? { role: 'assistant' as const, content: cutText(line.content, 2000), at: new Date(m.created_time).toISOString(), manual: true, source: 'page' as const, ...pics } as Turn
          : { role: 'user' as const, content: cutText(line.content, 2000), at: new Date(m.created_time).toISOString(), ...pics } as Turn);
      }
      if (!turns.length) { skipped++; continue; }
      const last = turns[turns.length - 1];
      const lastAgeMs = Date.now() - new Date(last.at!).getTime();
      const existing = await this.prisma.messengerThread.findUnique({ where: { pageId_senderId: { pageId: pg.pageId, senderId: other.id } } }).catch(() => null);
      const hist = existing ? ((Array.isArray(existing.history) ? existing.history : []) as Turn[]) : [];
      const fresh = turns.filter((t) => !sameTurn(hist, t));
      if (!fresh.length) { skipped++; continue; }
      // A customer line nobody answered, two minutes old and unknown to us:
      // the webhook missed it. Hand it to the live path — recorded, pushed,
      // and answered by the bot when the salon has it on.
      // Never a line older than Meta's 24-hour window: on a first mirror that would
      // "answer" a customer who wrote in May (see ./rescue-stuck).
      const pending = reply && last.role === 'user' && fresh.includes(last) && mayAnswerMirrored(lastAgeMs, MISSED_AFTER_MS) && !(existing as { handoff?: boolean } | null)?.handoff;
      const toWrite = pending ? fresh.filter((t) => t !== last) : fresh;
      if (existing) {
        if (toWrite.length) {
          await this.appendTurns(existing.id, hist, this.threadSummary(existing), toWrite);
          const lastCustomer = [...toWrite].reverse().find((t) => t.role === 'user');
          await this.prisma.messengerThread.update({
            where: { id: existing.id },
            data: { lastText: cutText(toWrite[toWrite.length - 1].content, 300), lastMessageAt: new Date(toWrite[toWrite.length - 1].at!), ...(lastCustomer ? { lastCustomerAt: new Date(lastCustomer.at!) } : {}), ...(other.name && !existing.senderName ? { senderName: other.name } : {}) } as never,
          }).catch(() => undefined);
          updated++;
        }
      } else if (toWrite.length) {
        const lastCustomer = [...toWrite].reverse().find((t) => t.role === 'user');
        await this.prisma.messengerThread.create({
          data: {
            tenantId, pageId: pg.pageId, senderId: other.id, senderName: other.name || null, channel: src.channel,
            lastText: cutText(toWrite[toWrite.length - 1].content, 300),
            // The conversation's own clock, so a mirrored chat from September
            // sits where September belongs — not at the top as "just now".
            lastMessageAt: new Date(toWrite[toWrite.length - 1].at!),
            lastCustomerAt: lastCustomer ? new Date(lastCustomer.at!) : null,
            history: cleanTurns(toWrite) as unknown as Prisma.InputJsonValue,
            status: 'open',
          } as never,
        });
        imported++;
      }
      if (pending) {
        answered++;
        await this.handleMessage(src.entry, other.id, last.content, new Date(last.at!).getTime(), src.channel).catch((e) => this.logger.warn(`sync reply failed: ${String(e).slice(0, 160)}`));
      }
    }
    return { imported, updated, skipped, answered, newest };
  }

  /**
   * rt212 — "Kéo tin cũ từ Meta": every conversation of the salon's Pages (and
   * Instagram) active in the last `days` days, followed back through Meta's
   * pages, brought into the inbox — up to 20 lines each here; the full
   * transcript is read from Meta (and kept for good, rt204) when someone opens
   * it. Runs in the background, one job per salon; nothing is answered by the
   * AI and nobody's phone rings for these. The owner only.
   */
  private readonly historyJobs = new Map<string, HistoryJob>();
  historyJob(user: AuthenticatedUser) {
    return this.historyJobs.get(this.tenantId(user)) ?? null;
  }
  async startHistoryImport(user: AuthenticatedUser, daysRaw?: number) {
    const tenantId = this.tenantId(user);
    // rt220: 0 = everything Meta still has ("tất cả"), not only the last year.
    const days = [0, 30, 90, 180, 365].includes(Number(daysRaw)) ? Number(daysRaw) : 90;
    const cur = this.historyJobs.get(tenantId);
    if (cur?.running) return cur;
    // rt229: the same pull stopped part-way (Meta refused, a deploy) carries
    // on from where it was instead of walking Meta from the top again.
    const left = await this.pullLeftHalfway(tenantId);
    if (left && left.days === days) return this.runHistoryPull(tenantId, { ...left, userId: user.userId }, true);
    await this.audit(tenantId, PULL_STARTED, { userId: user.userId, metadata: { days } });
    const since = days > 0 ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
    return this.runHistoryPull(tenantId, { days, since, startedAt: new Date().toISOString(), at: {}, done: [], scanned: 0, imported: 0, updated: 0, userId: user.userId });
  }

  /**
   * rt229 — the pull itself. Page by page per source (each Page's Messenger,
   * its Instagram), each page written into the inbox as it arrives. A page
   * Meta refuses as too big is asked again smaller; a rate limit is waited
   * out; the place reached is written to the audit log every few pages, and
   * a restart (a deploy) carries on from there (resumeHistoryPulls).
   */
  private runHistoryPull(tenantId: string, cp: PullCheckpoint, resumed = false): HistoryJob {
    const job: HistoryJob = { running: true, days: cp.days, startedAt: cp.startedAt, finishedAt: null, scanned: cp.scanned, imported: cp.imported, updated: cp.updated, error: null, resumed, pages: 0, waiting: null };
    this.historyJobs.set(tenantId, job);
    const save = (action: string) => this.audit(tenantId, action, { userId: cp.userId ?? null, metadata: { ...cp, scanned: job.scanned, imported: job.imported, updated: job.updated } as unknown as Record<string, unknown> }).catch(() => undefined);
    const sleep = (ms: number) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });
    void (async () => {
      const errors: string[] = [];
      try {
        const pages = await this.prisma.messengerPage.findMany({ where: { tenantId, enabled: true }, select: { pageId: true, pageToken: true, pageName: true, igId: true } }).catch(() => [] as { pageId: string; pageToken: string; pageName: string | null; igId: string | null }[]);
        const conn = pages.length ? null : await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageId: true, pageToken: true, pageName: true, igId: true } }).catch(() => null);
        const targets = (pages.length ? pages : conn?.pageId && conn.pageToken ? [{ pageId: conn.pageId, pageToken: conn.pageToken, pageName: conn.pageName, igId: conn.igId }] : [])
          .filter((p) => !isWebPage(p.pageId) && !p.pageId.startsWith('zalo:'));
        if (!targets.length) throw new Error('Chưa kết nối Fanpage nào');
        const igOn = process.env.FB_ENABLE_INSTAGRAM === '1' || process.env.FB_ENABLE_INSTAGRAM === 'true';
        const maxPages = cp.days > 0 ? 400 : 1000;
        for (const pg of targets) {
          const sources: { platform: 'messenger' | 'instagram'; channel: Channel; own: string[]; entry: string; key: string }[] = [
            { platform: 'messenger', channel: 'messenger', own: [pg.pageId], entry: pg.pageId, key: pg.pageId },
            ...(igOn && pg.igId ? [{ platform: 'instagram' as const, channel: 'instagram' as Channel, own: [pg.igId, pg.pageId], entry: pg.igId, key: `${pg.pageId}:ig` }] : []),
          ];
          for (const src of sources) {
            if (cp.done.includes(src.key)) continue;
            const label = `${pg.pageName || pg.pageId}${src.platform === 'instagram' ? ' (Instagram)' : ''}`;
            let size = 25;
            let tries = 0;
            let n = 0;
            let failed = false;
            for (;;) {
              if (n >= maxPages) break;
              const after = cp.at[src.key];
              const url = `${GRAPH}/${pg.pageId}/conversations?platform=${src.platform}&limit=${size}`
                + `&fields=id,updated_time,participants,messages.limit(20){${GRAPH_MSG_FIELDS}}`
                + (after ? `&after=${encodeURIComponent(after)}` : '')
                + `&access_token=${encodeURIComponent(pg.pageToken)}`;
              type ConvPage = { data?: { id: string; updated_time?: string; participants?: { data?: { id: string; name?: string; username?: string }[] }; messages?: { data?: GraphMsg[] } }[]; error?: { message?: string; code?: number }; paging?: { next?: string; cursors?: { after?: string } } };
              let json: ConvPage | null = null;
              let timedOut = false;
              try {
                const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
                json = (await res.json().catch(() => ({}))) as ConvPage;
              } catch { timedOut = true; }
              const err = json?.error ?? null;
              if (timedOut || err) {
                tries += 1;
                if (isRateLimited(err) && tries <= 6) { job.waiting = 'Meta yêu cầu chậm lại — đợi 1 phút rồi kéo tiếp'; await sleep(60_000); job.waiting = null; continue; }
                if (isTooMuchData(err, timedOut) && tries <= 6) { size = smallerPage(size); await sleep(2_000); continue; }
                errors.push(`${label}: ${timedOut ? 'Meta không trả lời' : (err?.message || 'lỗi Graph')}${err?.code != null ? ` (code ${err.code})` : ''}`);
                failed = true;
                break;
              }
              tries = 0;
              const data = Array.isArray(json?.data) ? json!.data! : [];
              n += 1; job.pages += 1;
              if (data.length) {
                const r = await this.mirrorConversations(tenantId, pg, src, data, { seenBefore: null, since: cp.since ?? undefined, reply: false });
                job.imported += r.imported; job.updated += r.updated; job.scanned += data.length;
                if (r.imported || r.updated) this.events.publish(tenantId, 'message');
              }
              const tail = data[data.length - 1]?.updated_time ?? '';
              const nextAfter = json?.paging?.next ? json?.paging?.cursors?.after : undefined;
              if (!data.length || !nextAfter || (cp.since && tail && tail < cp.since)) break;
              cp.at[src.key] = nextAfter;
              // Back up to a steady size after a refusal, a little at a time.
              if (size < 25) size = Math.min(25, size + 5);
              if (n % 4 === 0) await save(PULL_CHECKPOINT);
            }
            // A source Meta refused stays open: its place is kept, so the next
            // "Kéo tin cũ" (or a restart) carries on from there.
            if (!failed) { cp.done.push(src.key); delete cp.at[src.key]; }
            await save(PULL_CHECKPOINT);
          }
        }
      } catch (e) {
        errors.push(String((e as Error)?.message ?? e).slice(0, 200));
      } finally {
        job.running = false;
        job.waiting = null;
        job.finishedAt = new Date().toISOString();
        if (errors.length) job.error = errors.slice(0, 2).join(' · ');
        // Stopped part-way: the checkpoint written above stays the newest row,
        // and the next press of the button continues from it.
        if (!errors.length) await this.audit(tenantId, PULL_DONE, { userId: cp.userId ?? null, metadata: { days: cp.days, imported: job.imported, updated: job.updated, scanned: job.scanned, pages: job.pages, resumed, errors: errors.slice(0, 3) } }).catch(() => undefined);
      }
    })();
    return job;
  }

  private async pullLeftHalfway(tenantId: string): Promise<PullCheckpoint | null> {
    const rows = await this.prisma.auditLog.findMany({
      where: { tenantId, action: { in: [PULL_STARTED, PULL_CHECKPOINT, PULL_DONE] }, createdAt: { gte: new Date(Date.now() - 12 * 3600_000) } },
      orderBy: { createdAt: 'desc' }, take: 5,
      select: { action: true, createdAt: true, metadata: true },
    }).catch(() => [] as { action: string; createdAt: Date; metadata: unknown }[]);
    return resumable(rows);
  }

  /** rt229: after a restart, every pull left half-way in the last 12 hours carries on. */
  async resumeHistoryPulls(): Promise<number> {
    const rows = await this.prisma.auditLog.findMany({
      where: { action: { in: [PULL_STARTED, PULL_CHECKPOINT, PULL_DONE] }, createdAt: { gte: new Date(Date.now() - 12 * 3600_000) } },
      orderBy: { createdAt: 'desc' }, take: 2000,
      select: { tenantId: true, action: true, createdAt: true, metadata: true },
    }).catch(() => [] as { tenantId: string | null; action: string; createdAt: Date; metadata: unknown }[]);
    const byTenant = new Map<string, typeof rows>();
    for (const r of rows) { if (!r.tenantId) continue; const l = byTenant.get(r.tenantId) ?? []; l.push(r); byTenant.set(r.tenantId, l); }
    let n = 0;
    for (const [tenantId, list] of byTenant) {
      if (this.historyJobs.get(tenantId)?.running) continue;
      const cp = resumable(list);
      if (!cp) continue;
      this.logger.log(`history pull: carrying on for ${tenantId} (${cp.scanned} scanned so far)`);
      this.runHistoryPull(tenantId, cp, true);
      n += 1;
    }
    return n;
  }

  /** The status page's button: the same mirror, for this salon, now. */
  async importConversations(user: AuthenticatedUser, limit = 50) {
    const tenantId = this.tenantId(user);
    const r = await this.syncConversations(tenantId, { limit });
    await this.audit(tenantId, 'messenger.conversations_imported').catch(() => undefined);
    return r;
  }

  /**
   * Every connected Page, every minute — the safety net under the webhook. Pages are polled a salon at a time; one salon's failure (a dead
   * token, a revoked permission) is logged and the sweep moves on.
   */
  private syncTimer: NodeJS.Timeout | null = null;
  private syncRunning = false;
  async syncAllConversations(): Promise<{ salons: number; imported: number; updated: number; answered: number; errors: number }> {
    if (this.syncRunning) return { salons: 0, imported: 0, updated: 0, answered: 0, errors: 0 };
    this.syncRunning = true;
    const out = { salons: 0, imported: 0, updated: 0, answered: 0, errors: 0 };
    try {
      const rows = await this.prisma.messengerPage.findMany({ where: { enabled: true }, select: { tenantId: true }, distinct: ['tenantId'] }).catch(() => [] as { tenantId: string }[]);
      for (const { tenantId } of rows) {
        out.salons++;
        try {
          const r = await this.syncConversations(tenantId, { limit: 10, lines: 5, incremental: true });
          out.imported += r.imported; out.updated += r.updated; out.answered += r.answered; out.errors += r.errors.length;
          for (const e of r.errors) this.logger.warn(`conversation sync (${tenantId}): ${e}`);
        } catch (e) { out.errors++; this.logger.warn(`conversation sync (${tenantId}) failed: ${String(e).slice(0, 160)}`); }
      }
      if (out.imported || out.updated || out.answered) this.logger.log(`conversation sync: ${out.imported} new, ${out.updated} updated, ${out.answered} answered across ${out.salons} salon(s)`);
    } finally { this.syncRunning = false; }
    return out;
  }

  /** Flatten recent conversation turns into a chronological activity log
   *  (incoming customer messages + outgoing app replies, newest first). Powers
   *  the "Messenger Activity" evidence block a reviewer records. */
  async activity(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { pageName: true, pageId: true, pageToken: true } });
    // Opportunistic backfill: try to resolve missing customer names for the few
    // most-recent threads (e.g. right after the person accepted a Tester role) —
    // no new inbound message required, just a Refresh.
    if (conn?.pageToken) {
      const nameless = await this.prisma.messengerThread.findMany({
        where: { tenantId, senderName: null, updatedAt: { gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) } },
        orderBy: { updatedAt: 'desc' }, take: 3,
        select: { id: true, senderId: true },
      });
      for (const t of nameless) {
        // Cooldown: a lookup Meta rejects (pre-approval) would otherwise retry on
        // every 8s poll and spam the logs — try each thread at most every 15 min.
        const last = this.nameLookupTriedAt.get(t.id) ?? 0;
        if (Date.now() - last < 15 * 60 * 1000) continue;
        this.nameLookupTriedAt.set(t.id, Date.now());
        const name = await this.fetchSenderName(conn.pageToken, t.senderId);
        if (name) await this.prisma.messengerThread.update({ where: { id: t.id }, data: { senderName: name } }).catch(() => undefined);
      }
    }
    const rows = await this.prisma.messengerThread.findMany({
      where: { tenantId }, orderBy: { updatedAt: 'desc' }, take: 20,
      select: { id: true, senderId: true, senderName: true, history: true, updatedAt: true, channel: true },
    });
    type Ev = { threadId: string; user: string; direction: 'in' | 'out'; text: string; status: string; at: string; manual: boolean; channel: string };
    const events: Ev[] = [];
    for (const r of rows) {
      const hist = (Array.isArray(r.history) ? r.history : []) as (Turn & { manual?: boolean; failed?: boolean; at?: string })[];
      const ch = ((r as unknown as { channel?: string }).channel === 'instagram') ? 'instagram' : 'messenger';
      // Instagram senders are identified by an Instagram-scoped id (IGSID), not a
      // page-scoped id — label it correctly so the log is unambiguous.
      const who = r.senderName || `${ch === 'instagram' ? 'IGSID' : 'PSID'} …${String(r.senderId).slice(-6)}`;
      for (const turn of hist) {
        const isIn = turn.role === 'user';
        events.push({
          threadId: r.id,
          user: who,
          direction: isIn ? 'in' : 'out',
          text: String(turn.content || '').slice(0, 300),
          status: isIn ? 'Received' : (turn.failed ? 'Failed' : 'Sent'),
          at: turn.at || r.updatedAt.toISOString(),
          manual: Boolean(turn.manual),
          channel: ch,
        });
      }
    }
    events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return { page: conn?.pageName || '', pageId: conn?.pageId || '', events: events.slice(0, 60) };
  }

  // ---- webhook -------------------------------------------------------------
  verify(mode: string, token: string, challenge: string): string | null {
    if (mode === 'subscribe' && token === this.verifyToken()) return challenge;
    return null;
  }

  /** Meta POSTs message events here. We ack immediately and process async. */
  async handleWebhook(body: unknown): Promise<void> {
    const b = body as { object?: string; entry?: { id?: string; messaging?: MessagingEvent[]; standby?: MessagingEvent[] }[] };
    // Instagram Direct and Messenger arrive on the SAME webhook; the object tells
    // them apart. We keep the channel on the conversation so the dashboard (and
    // an App Review reviewer) can see which surface each message came from.
    const channel: Channel = b?.object === 'instagram' ? 'instagram' : 'messenger';
    // "page" = Facebook Messenger, "instagram" = Instagram DMs (same event shape).
    if ((b?.object !== 'page' && b?.object !== 'instagram') || !Array.isArray(b.entry)) return;
    for (const entry of b.entry) {
      const entryId = entry.id || ''; // Page id (Messenger) or IG account id (Instagram)
      // FEED. The Page published a post (not a visitor, not a reaction): the
      // marketing queue reads that salon's month again so the report counts
      // it within minutes instead of at the next daily read.
      for (const ch of (entry as { changes?: { field?: string; value?: { item?: string; verb?: string; from?: { id?: string } | null; message?: string } }[] }).changes || []) {
        if (ch?.field !== 'feed') continue;
        if (!isPagePostChange(ch.value, entryId)) continue;
        this.traceWebhook(entryId, 'feed', String(ch.value?.message ?? ch.value?.item ?? ''));
        requestChannelSync(entryId, 'feed');
      }
      // STANDBY. When another app owns the conversation under Meta's Handover
      // Protocol — Meta's own "Business Agent" AI switched on in Business
      // Suite, or any other automation set as Primary Receiver — the Page's
      // messages reach us HERE instead of in `messaging`, and used to be
      // dropped on the floor: the inbox stayed empty while Meta's AI chatted
      // with the salon's customers. "Other pages work, this one does not."
      // A customer line in standby is recorded like any other (the inbox and
      // the phones see it), and, when the salon's bot is on, we take the
      // thread back first so our reply is the one that lands.
      for (const ev of entry.standby || []) {
        const senderId = ev.sender?.id;
        if (!senderId) continue;
        this.traceWebhook(entryId, ev.message?.is_echo ? 'echo' : 'standby', ev.message?.text || '');
        if (ev.message?.is_echo) {
          // A person typing in Business Suite's inbox echoes through the Page
          // Inbox app: that is a human holding the chat, and the bot yields as
          // it always has. Any other app's echo is the automation we displace.
          const appId = ev.message.app_id != null ? String(ev.message.app_id) : '';
          if (appId === PAGE_INBOX_APP_ID && ev.recipient?.id) await this.pauseForHuman(entryId, ev.recipient.id, ev.message?.text).catch(() => undefined);
          continue;
        }
        const text = ev.message?.text;
        const media = metaAttachments(ev.message);
        if (!text && !media.length) continue;
        this.logger.log(`standby message on ${entryId} (another app holds the thread) — taking control`);
        await this.takeThreadControl(entryId, senderId).catch((e) => this.logger.warn(`take_thread_control failed: ${String(e).slice(0, 160)}`));
        await this.handleMessage(entryId, senderId, text || describeMedia(media), ev.timestamp, channel, media).catch((e) =>
          this.logger.warn(`handleMessage (standby) failed: ${String(e).slice(0, 160)}`),
        );
      }
      for (const ev of entry.messaging || []) {
        const senderId = ev.sender?.id;
        if (!senderId) continue;
        this.traceWebhook(entryId, ev.message?.is_echo ? 'echo' : ev.message || ev.postback ? 'messaging' : 'other', ev.message?.text || ev.postback?.title || '');
        // rt231: when this customer wrote, known the moment Meta tells us —
        // before the name lookup and the database write that follow. The
        // Page's own automation (an FAQ answer to an ice-breaker) echoes ~2 s
        // later and must be recognised as automation, not as staff taking over.
        if (!ev.message?.is_echo && (ev.message || ev.postback)) this.noteCustomerArrival(entryId, senderId, ev.timestamp);
        // A team member talking to Lumio through the Page ("LUMIO 123456",
        // "vào ca", "Nhận khách") — handled here, never a customer conversation.
        if (!ev.message?.is_echo && channel === 'messenger' && this.staffAlerts && await this.staffMessage(entryId, senderId, ev).catch(() => false)) continue;
        // A customer who came from an ad: noted on their conversation (shorter turn times).
        const adId = adIdOf(ev);
        // "Get Started" tap: the customer opened the chat but hasn't typed yet.
        // This is the salon's ONE chance to speak first — greet immediately.
        // A package tap is read BEFORE the "and no message" guard. That guard
        // belongs to Get Started alone; applied to a package button it threw
        // away the one thing the tap was worth — which package — on any event
        // that happened to carry a message as well.
        // A tap on a package card's buttons (./reply-style send_package_card).
        const cardTap = ev.postback?.payload ? cardTapLine(ev.postback.payload) : null;
        if (cardTap) {
          await this.handleMessage(entryId, senderId, cardTap, ev.timestamp, channel, [], { tap: true }).catch((e) =>
            this.logger.warn(`card postback failed: ${String(e).slice(0, 160)}`),
          );
          continue;
        }
        const pkgTap = ev.postback?.payload ? packageFromPayload(ev.postback.payload) : null;
        if (pkgTap) {
          await this.handleMessage(entryId, senderId, tapAsCustomerLine(pkgTap), ev.timestamp, channel, [], { tap: true }).catch((e) =>
            this.logger.warn(`pkg postback failed: ${String(e).slice(0, 160)}`),
          );
          continue;
        }
        if (ev.postback?.payload && !ev.message) {
          await this.handleGetStarted(entryId, senderId).catch((e) =>
            this.logger.warn(`greeting failed: ${String(e).slice(0, 160)}`),
          );
          continue;
        }
        const text = ev.message?.text;
        // Echo of an outbound message. Ours carry the LUMIO_BOT tag; an echo
        // WITHOUT it means a human typed in the Page inbox — the bot yields
        // that conversation instantly (auto take-over; bot re-engages per the 15-min/5-min yield rules).
        if (ev.message?.is_echo) {
          const appId = ev.message.app_id != null ? String(ev.message.app_id) : '';
          const ours = ev.message?.metadata === 'LUMIO_BOT'
            || (ev.message?.mid ? this.sentMids.has(ev.message.mid) : false)
            || (appId !== '' && appId === this.appId());
          // ANY reply from the Page that is not ours means somebody else is
          // handling this chat, so the bot stands down. app_id is logged, not
          // trusted: staff answering from Business Suite or the Messenger app
          // send echoes that carry an app_id too, so exempting those made the
          // bot talk straight over the support team.
          // Nothing is lost by yielding too eagerly — an automation that trips
          // this releases itself through the yield rules below (grace of a few
          // minutes, and a full release once the human has been idle), so the
          // customer waits minutes at worst. Talking over a colleague mid
          // sentence, by contrast, cannot be undone in front of the customer.
          if (!ours && ev.recipient?.id) {
            if (appId) this.logger.log(`echo from app ${appId} (not us) — yielding: "${String(ev.message?.text || '').slice(0, 60)}"`);
            await this.pauseForHuman(entryId, ev.recipient.id, ev.message?.text).catch(() => undefined);
          }
          continue;
        }
        // A photo with no caption used to be dropped here — the customer saw
        // "seen" and nothing else. Now it is a turn like any other.
        const media = metaAttachments(ev.message);
        if (!text && !media.length) continue;
        if (adId) await this.markFromAd(entryId, senderId, adId).catch(() => undefined);
        await this.handleMessage(entryId, senderId, text || describeMedia(media), ev.timestamp, channel, media, { tap: Boolean(ev.message?.quick_reply) }).catch((e) =>
          this.logger.warn(`handleMessage failed: ${String(e).slice(0, 160)}`),
        );
        if (adId) await this.markFromAd(entryId, senderId, adId).catch(() => undefined);
      }
    }
  }

  /** Is this Page message a team member's command? Cheap unless it could be. */
  private async staffMessage(entryId: string, senderId: string, ev: MessagingEvent): Promise<boolean> {
    const page = await this.pageByEntry(entryId);
    if (!page || page.pageId !== entryId) return false; // Messenger only (not the Instagram id)
    const cmd = parseStaffCommand(ev.message?.text, ev.message?.quick_reply?.payload ?? ev.postback?.payload);
    return this.staffAlerts!.onPageMessage(page.tenantId, page.pageId, page.pageToken, senderId, cmd);
  }

  /** The customer came from an ad: stamped on their conversation of THIS Page's salon. */
  private async markFromAd(entryId: string, senderId: string, adId: string): Promise<void> {
    const page = await this.pageByEntry(entryId);
    if (!page) return;
    await this.prisma.messengerThread.updateMany({ where: { tenantId: page.tenantId, pageId: page.pageId, senderId }, data: { adId, adAt: new Date() } as never });
  }

  /**
   * Customer tapped "Get Started". Send the salon's configured greeting (the
   * field on the Messenger settings page — until now it was saved but never
   * spoken). Recorded into the thread history so the AI knows the hello already
   * happened and goes straight to booking instead of greeting twice.
   */
  private async handleGetStarted(entryId: string, senderId: string): Promise<void> {
    const page = await this.pageByEntry(entryId);
    if (!page || !page.enabled) return;
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId: page.tenantId } });
    if (!conn || !conn.enabled) return;
    const thread = await this.prisma.messengerThread.upsert({
      where: { pageId_senderId: { pageId: page.pageId, senderId } },
      update: {},
      // lastCustomerAt on the opt-in too. Opening a chat IS the customer
      // reaching out and it starts Meta's 24-hour reply window, but only
      // handleMessage used to stamp it — so a thread created this way had no
      // timestamp at all, and the composer read that absence as "the window
      // closed" and refused to let anyone type.
      create: { tenantId: page.tenantId, pageId: page.pageId, senderId, lastText: '👋 (opened chat)', lastCustomerAt: new Date() } as never,
    });
    if (thread.handoff) return;
    let greeting = (conn.greeting || '').trim();
    if (!greeting) {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: conn.tenantId }, select: { name: true } });
      const cp = conn as unknown as { botMode?: string; agentName?: string | null; bizIntro?: string | null };
      const mode = cp.botMode === 'sales' ? 'sales' : 'booking';
      // rt321: in the salon's own language — a Vietnamese shop's customers
      // used to be greeted in English when the owner left the field empty.
      const vi = (await this.defaultLangOf(page.tenantId).catch(() => 'en')) === 'vi';
      greeting = greetingDefault({ vi, mode, agentName: cp.agentName ?? null, shop: tenant?.name ?? null, bizIntro: cp.bizIntro ?? null });
    }
    await this.sendText(page.pageToken, senderId, greeting);
    const history = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
    const next = this.windowOf(thread.id, [...history, { role: 'assistant', content: greeting, at: new Date().toISOString() }], (thread as unknown as { summary?: string | null }).summary ?? null);
    await this.prisma.messengerThread.update({
      where: { id: thread.id },
      // This path writes history directly rather than through appendTurns, so
      // it needs the stamp too — otherwise a conversation that only ever had a
      // greeting sorts as if nothing had happened in it.
      data: { history: next as unknown as Prisma.InputJsonValue, lastMessageAt: new Date() } as never,
    });
  }

  /**
   * Resolve an incoming entry id (Facebook page id or IG account id) to the
   * page row + its tenant. New pages live in messenger_pages; connections made
   * before the multi-page era fall back to the legacy columns.
   */
  /**
   * Handover Protocol: pull the conversation back from whichever app holds it
   * (Meta's Business Agent, a chat tool the salon tried before). As Primary
   * Receiver `take_thread_control` works outright; as Secondary we can only
   * `request_thread_control`, which the Page Inbox and Meta's agent grant.
   * Only when this salon's bot is ON — a salon that turned the bot off keeps
   * whatever it set up on Meta's side, and the message is still recorded.
   */
  private async takeThreadControl(entryId: string, customerId: string): Promise<'taken' | 'requested' | 'skipped'> {
    const page = await this.pageByEntry(entryId);
    if (!page || !page.enabled) return 'skipped';
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId: page.tenantId }, select: { enabled: true } });
    if (!conn?.enabled) return 'skipped';
    const body = JSON.stringify({ recipient: { id: customerId }, metadata: 'LUMIO_BOT' });
    const call = async (edge: 'take_thread_control' | 'request_thread_control') => {
      const res = await fetch(`${GRAPH}/${page.pageId}/${edge}?access_token=${encodeURIComponent(page.pageToken)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(8000),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string } };
      if (!res.ok || !json.success) throw new Error(json.error?.message || `${edge} HTTP ${res.status}`);
    };
    try { await call('take_thread_control'); return 'taken'; }
    catch (e) {
      this.logger.log(`take_thread_control refused (${String(e).slice(0, 100)}) — requesting instead`);
      await call('request_thread_control');
      return 'requested';
    }
  }

  private async pageByEntry(entryId: string): Promise<{ tenantId: string; pageId: string; pageToken: string; enabled: boolean } | null> {
    const pg = await this.prisma.messengerPage.findFirst({ where: { OR: [{ pageId: entryId }, { igId: entryId }] } });
    if (pg) return { tenantId: pg.tenantId, pageId: pg.pageId, pageToken: pg.pageToken, enabled: pg.enabled };
    const legacy = await this.prisma.messengerConnection.findFirst({ where: { OR: [{ pageId: entryId }, { igId: entryId }] } });
    if (legacy?.pageId && legacy.pageToken) return { tenantId: legacy.tenantId, pageId: legacy.pageId, pageToken: legacy.pageToken, enabled: legacy.enabled };
    return null;
  }

  /** A human answered from the Page inbox — the bot steps aside on that thread,
   *  and the human's words go into the SAME history the bot reads. Without this
   *  the bot is blind to everything staff discussed: when the customer returns
   *  weeks later it would greet them like a stranger — the #1 trust killer. */
  private async pauseForHuman(entryId: string, customerId: string, text?: string): Promise<void> {
    const page = await this.pageByEntry(entryId);
    if (!page) return;
    const thread = await this.prisma.messengerThread.findFirst({ where: { pageId: page.pageId, senderId: customerId } });
    if (!thread) return;
    const body = (text || '').trim();
    const now = Date.now();
    const histNow = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
    // OUR OWN reply echoing back on another API process (Instagram drops our
    // tag, and the sent-id memory is per process): never a person — the bot
    // used to stand aside for fifteen minutes because it heard itself.
    if (body && ownEcho(histNow, body, now)) return;
    // What this echo is (./automation-echo): Meta's notice, Meta's AI, the
    // Page's own automation, or a person. Only a person holds the chat.
    // The thread's own history is read too, because the notice may have been
    // handled by another API process a second earlier.
    const metaAi = !!body && isMetaAiLine(body);
    const notice = !!body && (isMetaAdGreeting(body) || isMetaSystemLine(body));
    if (metaAi) this.metaAiThreads.set(thread.id, now);
    if (notice) this.noticeAt.set(thread.id, now);
    const fromHist = lastStampOf(histNow, (t) => t.role === 'assistant' && (isMetaAdGreeting(t.content) || isMetaSystemLine(t.content)));
    const aiHist = lastStampOf(histNow, (t) => t.role === 'assistant' && isMetaAiLine(t.content));
    const custAt = (thread as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt;
    const kind = echoKind({
      notice, metaAi,
      nowMs: now,
      lastNoticeMs: notice ? null : maxOf(this.noticeAt.get(thread.id), fromHist),
      // rt231: the arrival noted on the webhook counts too (the column may not be written yet).
      lastCustomerMs: maxOf(custAt ? new Date(custAt).getTime() : null, this.customerArrival(entryId, customerId)),
      metaAiMs: metaAi ? null : maxOf(this.metaAiThreads.get(thread.id), aiHist),
    });
    if (metaAi) void this.noteMetaAi(page.tenantId, thread.id, body);
    if (body) {
      // Only a PERSON's answer is something the bot may learn from — never Meta's lines or the Page's automation.
      if (kind === 'person') this.noteStaffAnswer(page.tenantId, thread as unknown as { id: string; history?: unknown }, body);
      const hist = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const last = hist[hist.length - 1];
      // sendManual already stored this exact message — its echo must not duplicate it
      if (!(last && last.role === 'assistant' && last.content.slice(0, 1000) === body.slice(0, 1000))) {
        await this.appendTurns(thread.id, hist, this.threadSummary(thread), [
          { role: 'assistant', content: body.slice(0, 1000), manual: true, at: new Date().toISOString(),
            ...(kind === 'automation' ? { source: 'automation' as const } : kind === 'meta-ai' ? { source: 'meta-ai' as const } : {}) },
        ]);
      }
    }
    // Meta's own lines (an ad's greeting, "replied to an ad / a post / your
    // welcome message", "Your AI agent will respond.") and the Page's own
    // automation (a welcome message or instant reply that echoed seconds after
    // the customer wrote) are kept in the history above, but nobody is
    // holding the chat: the bot must not stand aside because a robot spoke.
    // Meta's AI answering is the one exception: two AIs answering the same
    // customer is worse, so the bot yields — and the salon is told (noteMetaAi).
    if (kind === 'notice' || kind === 'automation') {
      if (kind === 'automation') this.logger.log(`echo treated as the Page's automation (no yield) on thread ${thread.id}: "${body.slice(0, 60)}"`);
      return;
    }
    await this.prisma.messengerThread.update({
      where: { id: thread.id },
      data: { handoff: true, handoffAt: new Date() } as never,
    }).catch(() => undefined);
  }

  private threadSummary(t: unknown): string | null {
    return (t as { summary?: string | null }).summary ?? null;
  }

  /**
   * Append turns to a thread's short-term history. Anything that falls off the
   * 12-turn window is NOT thrown away: it is distilled (async, best-effort)
   * into the thread's long-term CUSTOMER MEMORY, so a customer returning after
   * months still meets a bot that remembers them.
   */
  /**
   * The last MAX_TURNS of a history the caller is about to write itself, with
   * the turns that fall off the end banked into long-term memory first. The
   * manual-send and greeting paths used to slice the window in place, and
   * every staff reply could push a customer's name or phone out of the
   * twenty without ever distilling it — which is one of the ways the bot
   * came to ask for a phone number it had been given.
   */
  /** rt230: the newest customer line in the permanent log, or null. One salon's own rows only. */
  private async lastLoggedCustomerAt(tenantId: string, threadId: string): Promise<string | null> {
    const r = await (this.prisma as unknown as { messengerMessageLog: { findFirst: (a: unknown) => Promise<{ at: Date } | null> } }).messengerMessageLog
      .findFirst({ where: { tenantId, threadId, role: 'customer' }, orderBy: { at: 'desc' }, select: { at: true } })
      .catch(() => null);
    return r?.at ? new Date(r.at).toISOString() : null;
  }

  private windowOf(threadId: string, full: Turn[], summary: string | null): Turn[] {
    // rt321b (./history-window): cut back in batches — one summary call per six turns, not per turn.
    const cut = trimWindow(full);
    const next = cleanTurns(cut.next);
    const dropped = full.slice(0, full.length - next.length);
    if (dropped.length) {
      void this.distillThreadSummary(threadId, summary, dropped).catch((e) =>
        this.logger.warn(`memory distill failed: ${String(e).slice(0, 120)}`),
      );
    }
    return next;
  }

  private async appendTurns(threadId: string, history: Turn[], summary: string | null, turns: Turn[]): Promise<void> {
    // The snapshot was read BEFORE the agent ran — up to 55 seconds ago. A
    // staff echo, a second customer message or another instance's reply can
    // have landed in between, and writing [...snapshot, ...turns] erased it.
    // So the thread is read again here and the longer of the two is the base;
    // the new turns are appended to what is actually there.
    const live = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { history: true } }).catch(() => null);
    const liveHist = (Array.isArray(live?.history) ? live!.history : null) as Turn[] | null;
    // The row as it is NOW is the base whenever it could be read. "The longer
    // of the two" stopped working once the window was full: both are twenty
    // turns long, the stale snapshot won, and a reply another run had just
    // written was erased — one of the ways the bot forgot what it had said.
    const base = liveHist ?? history;
    const seen = new Set(base.map((t) => `${t.role}|${t.at ?? ''}|${t.content}`));
    const fresh = turns.filter((t) => !seen.has(`${t.role}|${t.at ?? ''}|${t.content}`));
    const full = [...base, ...fresh];
    const { next, dropped } = trimWindow(full);
    await this.prisma.messengerThread.update({
      where: { id: threadId },
      // lastMessageAt is stamped HERE because this is the one funnel every
      // message goes through — customer, bot and staff alike. Stamping it at
      // the five call sites instead would mean five chances to forget one, and
      // a forgotten one is a conversation that never rises in the list.
      data: { history: next as unknown as Prisma.InputJsonValue, lastMessageAt: new Date() } as never,
    }).catch(() => undefined);
    if (dropped.length) {
      void this.distillThreadSummary(threadId, summary, dropped).catch((e) =>
        this.logger.warn(`memory distill failed: ${String(e).slice(0, 120)}`),
      );
    }
  }

  /** Add what a photo said to turns already written on arrival (see replyAndRecord). */
  /** The customer's survey tap, when its turn was already written on arrival: the rating goes on that turn. */
  private async markSurveyAnswer(threadId: string, rids: Set<string>, text: string, rating: SurveyRating): Promise<void> {
    const live = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { history: true } });
    const hist = (Array.isArray(live?.history) ? live!.history : []) as Turn[];
    let at = -1;
    for (let i = hist.length - 1; i >= 0; i--) {
      const t = hist[i];
      if (t?.role === 'user' && ((t.rid && rids.has(t.rid)) || t.content === text)) { at = i; break; }
      if (t?.role === 'assistant' && t.survey === 'ask') break;
    }
    if (at < 0) return;
    const next = hist.map((t, i) => (i === at ? { ...t, survey: rating } : t));
    await this.prisma.messengerThread.update({ where: { id: threadId }, data: { history: next as unknown as Prisma.InputJsonValue } });
  }

  /** Is the one-tap survey switched on for THIS salon (setting `chat_survey`)? Off unless saved on. */
  private async surveyOn(tenantId: string): Promise<boolean> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: SURVEY_KEY } } }).catch(() => null);
    return surveySettingFrom(row?.value).on;
  }

  async getChatSurvey(user: AuthenticatedUser): Promise<{ on: boolean; ask: { vi: { text: string; choices: string[] }; en: { text: string; choices: string[] } } }> {
    return { on: await this.surveyOn(this.tenantId(user)), ask: { vi: surveyAsk(true), en: surveyAsk(false) } };
  }

  async setChatSurvey(user: AuthenticatedUser, on: boolean): Promise<{ on: boolean }> {
    const tenantId = this.tenantId(user);
    const value = JSON.stringify({ on: on === true });
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key: SURVEY_KEY } }, create: { tenantId, key: SURVEY_KEY, value }, update: { value } });
    await this.audit(tenantId, on === true ? 'messenger.chat_survey_on' : 'messenger.chat_survey_off').catch(() => undefined);
    return { on: on === true };
  }

  private async noteOnTurns(threadId: string, rids: Set<string>, note: string): Promise<void> {
    const live = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { history: true } });
    const hist = (Array.isArray(live?.history) ? live!.history : []) as Turn[];
    let changed = false;
    const next = hist.map((t) => {
      if (t?.rid && rids.has(t.rid) && t.images?.length && !t.note) { changed = true; return { ...t, note }; }
      return t;
    });
    if (changed) await this.prisma.messengerThread.update({ where: { id: threadId }, data: { history: next as unknown as Prisma.InputJsonValue } });
  }

  /** Merge soon-to-be-forgotten turns into the permanent customer profile. */
  private async distillThreadSummary(threadId: string, prevIgnored: string | null, dropped: Turn[]): Promise<void> {
    const key = process.env.ANTHROPIC_API_KEY || '';
    // Read the CURRENT profile, not the one captured before this ran. People
    // type in bursts; two distillations racing on the same stale base meant
    // the second silently erased the first one's facts.
    const fresh = await this.prisma.messengerThread.findUnique({
      where: { id: threadId }, select: { summary: true },
    }).catch(() => null);
    const prev = (fresh as { summary?: string | null } | null)?.summary ?? prevIgnored;

    // No key / no credit: keep the turns RAW rather than dropping them. A
    // clumsy profile beats a bot that asks for a phone number twice.
    if (!key) {
      await this.saveSummary(threadId, rawMemoryFallback(prev, dropped.map((t) => ({ ...t, content: withNote(t) }))));
      return;
    }
    // The profile is written in the CUSTOMER's language. It used to be
    // written in Vietnamese for every salon, and since it is fed back into
    // the prompt as if it were the conversation, an English thread slowly
    // turned itself Vietnamese one distillation at a time.
    const threadRow = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { tenantId: true } }).catch(() => null);
    const lang = conversationLang(dropped.filter((t) => t.role === 'user').map((t) => String(t.content ?? '')))
      ?? (threadRow?.tenantId ? await this.defaultLangOf(threadRow.tenantId) : null);
    const lines = dropped.map((t) => `${t.role === 'user' ? (lang === 'en' ? 'CUSTOMER' : 'KHACH') : 'SHOP'}: ${String(t.role === 'user' ? withNote(t) : t.content).slice(0, 500)}`).join('\n');
    const prompt = lang === 'en'
      ? `You keep the CUSTOMER PROFILE for a long-running Messenger conversation. Current profile:\n${prev || '(empty)'}\n\nOlder messages about to fall out of short-term memory:\n${lines}\n\nWrite the NEW profile: merge old + new, 120 words maximum, short bullet lines — customer name, phone, trade / business name, city, services or packages discussed, details they gave, anything still unfinished, their mood or intent. Write ONLY what actually appeared in the conversation, never an inference. Write it in ENGLISH. Return the profile itself, with no preamble.`
      : `Bạn giữ HỒ SƠ KHÁCH của một hội thoại Messenger dài hạn. Hồ sơ hiện tại:\n${prev || '(trống)'}\n\nCác tin nhắn cũ sắp bị xóa khỏi bộ nhớ ngắn hạn:\n${lines}\n\nViết lại hồ sơ MỚI: gộp cũ + mới, tối đa 120 từ, dạng gạch đầu dòng ngắn — tên khách, SĐT, ngành/tên tiệm, thành phố, gói/dịch vụ đã bàn, thông tin khách đã cung cấp, việc còn dang dở, thái độ/ý định. CHỈ ghi điều đã xuất hiện trong hội thoại, không suy diễn. Trả về đúng nội dung hồ sơ, không lời dẫn.`;
    // rt318b: through common/llm (second try, other provider, failure kind
    // counted) — it was a bare fetch and 7% came back with nothing.
    const out = await llmChat({ system: '', messages: [{ role: 'user', content: prompt }], max_tokens: 500, timeoutMs: 30_000 }).catch(() => null);
    this.usage?.record({
      feature: 'chat-summary', tenantId: threadRow?.tenantId ?? null,
      model: out?.ok ? out.reply.usage?.model ?? agentModel() : agentModel(),
      input: out?.ok ? out.reply.usage?.input ?? 0 : 0, output: out?.ok ? out.reply.usage?.output ?? 0 : 0,
      cacheRead: out?.ok ? out.reply.usage?.cacheRead ?? 0 : 0, cacheWrite: out?.ok ? out.reply.usage?.cacheWrite ?? 0 : 0,
      failed: !out?.ok,
    });
    if (!out || !out.ok) {
      this.logger.warn(`memory distill unavailable (${out ? `${out.kind} ${out.status ?? ''}` : 'threw'}) — banking turns raw`);
      await this.saveSummary(threadId, rawMemoryFallback(prev, dropped));
      return;
    }
    const text = out.reply.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text || '').join('').trim();
    // Distillation failed (overloaded, unpaid, malformed)? The turns still do
    // not get to vanish — bank them raw.
    await this.saveSummary(threadId, text ? text.slice(0, 2000) : rawMemoryFallback(prev, dropped));
  }

  private async saveSummary(threadId: string, summary: string): Promise<void> {
    if (!summary.trim()) return;
    await this.prisma.messengerThread.update({
      where: { id: threadId },
      data: { summary: summary.slice(0, 2000) } as never,
    }).catch(() => undefined);
  }

  /** The Zalo webhook's door into the brain. Same body, third mouth. */
  async inboundZalo(oaId: string, senderId: string, text: string, tsMs?: number, media: InboundMedia[] = []): Promise<void> {
    return this.handleMessage(oaId, senderId, text || describeMedia(media), tsMs, 'zalo', media);
  }

  /** A line typed into the website widget. The visitor id is the sender. */
  async inboundWeb(tenantId: string, visitorId: string, text: string): Promise<void> {
    return this.handleMessage(webPageId(tenantId), visitorId, text, Date.now(), 'web');
  }

  /** rt309: up to 2 voice notes per message, written out (common/transcribe); unchanged when it cannot. */
  private async hearVoiceNotes(media: InboundMedia[]): Promise<InboundMedia[]> {
    let n = 0;
    return Promise.all(media.map(async (m) => {
      if (m.kind !== 'audio' || !m.url || m.text || n++ >= 2) return m;
      const text = await transcribeAudio(m.url, { hosts: CHAT_AUDIO_HOSTS }).catch(() => null);
      return text ? { ...m, text } : m;
    }));
  }

  private async handleMessage(entryId: string, senderId: string, text: string, eventTs?: number, channel: Channel = 'messenger', media: InboundMedia[] = [], opts: { /** a button was tapped, not typed */ tap?: boolean } = {}): Promise<void> {
    // What came with the words. Photos ride on the turn so the inbox shows
    // them and the model looks at them; stickers and files only shape the
    // stage direction.
    const inImages = imageUrls(media);
    const imgTurn: Partial<Turn> = { ...(inImages.length ? { images: inImages } : {}), ...(media.length ? { media } : {}) };
    // Route by Facebook Page id OR the linked Instagram account id: any of the
    // tenant's pages leads to the SAME brain — one brain, many mouths.
    const page = await this.pageByEntry(entryId);
    if (!page) {
      const cur = this.unroutedWebhooks.get(entryId);
      this.unroutedWebhooks.set(entryId, { at: Date.now(), count: (cur?.count ?? 0) + 1 });
      this.logger.warn(`webhook for ${entryId}: no Page row on this server — not routed`);
      return;
    }
    if (!page.enabled) return;
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId: page.tenantId } });
    if (!conn) return;
    // rt309: a voice note is written out so the AI (and the inbox) read what was said.
    if (media.some((m) => m.kind === 'audio' && m.url && !m.text)) {
      media = await this.hearVoiceNotes(media);
      text = heardText(text, media) ?? text;
      if (media.length) imgTurn.media = media;
    }
    // conn.enabled is the Messenger/Instagram switch. The website widget has
    // its own (web_chat.enabled, checked before this is called), so a salon
    // sold chat-on-website without the Facebook bot still gets answered.
    // The Messenger/Instagram bot switch. OFF used to drop the message here —
    // nothing in the inbox, no chime, no push — so a salon that had not turned
    // the AI on yet saw "no conversations" while its customers were writing.
    // Now OFF only means "nobody answers automatically": the conversation is
    // recorded and the phones are woken; the reply is left to a person.
    const botOff = !conn.enabled && channel !== 'web';
    const pageId = page.pageId;
    const thread = await this.prisma.messengerThread.upsert({
      where: { pageId_senderId: { pageId, senderId } },
      update: { lastText: cutText(text, 300), channel } as never,
      create: { tenantId: page.tenantId, pageId, senderId, lastText: cutText(text, 300), channel } as never,
    });
    // A transfer picture for an open deposit QR in this chat: noted beside the
    // request ("khách báo đã chuyển"), whoever is answering. Never confirms.
    if (inImages.length && this.chatPay) {
      void this.chatPay.onCustomerImages(page.tenantId, thread.id, inImages, (urls) => this.photoNote(page.tenantId, urls)).catch(() => undefined);
    }
    // Best-effort: resolve the customer's display name once (User Profile API).
    if (!thread.senderName && channel !== 'web') {
      // A website visitor has no profile to look up; the bot asks for a name
      // when it books, like any walk-in.
      const name = channel === 'zalo'
        ? await this.zaloNameFor(page.pageToken, senderId)
        : await this.fetchSenderName(page.pageToken, senderId);
      if (name) await this.prisma.messengerThread.update({ where: { id: thread.id }, data: { senderName: name } }).catch(() => undefined);
    }
    // When the customer last wrote. Drives the waiting timer in the inbox and
    // the 24-hour window Meta allows a normal reply inside — both of which are
    // wrong if this is derived from updatedAt, which also moves when the BOT
    // replies. A message from the customer also reopens a closed thread.
    await this.prisma.messengerThread.update({
      where: { id: thread.id },
      data: {
        lastCustomerAt: new Date(eventTs && Number.isFinite(eventTs) ? eventTs : Date.now()),
        // A message reopens a CLOSED conversation, because the customer came
        // back. It must not reopen a conversation somebody marked as junk -
        // that would hand the inbox straight back to the scam bot that is
        // messaging every hour, which is the exact thing the mark was for.
        ...(String((thread as unknown as { status?: string | null }).status ?? '') === 'spam' ? {} : { status: 'open' }),
      } as never,
    }).catch(() => undefined);

    // The customer's message is stored — tell every open inbox for this salon
    // to refresh. This is the whole point of the stream: the eight-second poll
    // it replaces meant a receptionist could be looking at a screen that
    // already knew nothing new while somebody waited.
    this.events.publish(page.tenantId, 'message');

    // And wake the phones that are NOT looking at the app.
    //
    // The stream above only reaches a page that is open. A technician who has
    // closed the browser, or whose phone is in a pocket with the screen off,
    // has nothing running to be told — and that is most of the day. Never
    // awaited: this hangs off a Facebook webhook, and a push service having a
    // bad minute must not delay handling a real customer message. It also never
    // carries the message text; see pushPayload.
    void this.push.sendToTenant(page.tenantId, pushPayload({
      name: (thread as unknown as { senderName?: string | null }).senderName ?? null,
      pageName: (page as unknown as { pageName?: string | null }).pageName ?? null,
      vi: true,
    })).catch(() => undefined);

    // Route to a member of staff if the salon turned that on. Only for a thread
    // nobody owns yet — reassigning a conversation someone is already holding
    // would take it out from under them mid-sentence, which is the exact thing
    // this whole piece of work exists to stop.
    const owner = (thread as unknown as { assignedUserId?: string | null }).assignedUserId ?? null;
    // rt206: a conversation the AI handed to a person (handoff) and nobody holds
    // is exactly the one that needs a person — it is given out too. Taking it
    // ("Tôi nhận") or replying assigns it, so a held one is never moved.
    // rt215: a customer writing again to someone who already answered starts a new turn (clock and passes restart).
    if (owner) await this.turns?.noteCustomer(page.tenantId, thread.id).catch(() => false);
    if (!owner) {
      const assignTo = this.turns
        ? await this.turns.route(page.tenantId, thread.id, (thread as unknown as { customerId?: string | null }).customerId ?? null)
        : null;
      // Bot first (the default): the person follows up, the bot still answers
      // now — the customer never waits on somebody finishing a fill. With it
      // off, the conversation is the person's and the bot stays quiet; the
      // reassignment rules pass it on if they do not answer in time.
      if (assignTo && !turnSettingsOf(conn as never).botFirst) {
        // The person answers — but the customer's line is still written into
        // the conversation now (it used to be left out until a later sync).
        const histA = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
        const inIsoA = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(thread.id, histA, this.threadSummary(thread), [{ role: 'user', content: text, at: inIsoA, ...imgTurn }]).catch(() => undefined);
        this.events.publish(page.tenantId, 'message');
        return;
      }
    }

    if (thread.handoff && !botOff) {
      // The customer's message goes into history NOW — if a human handles it,
      // the bot must still remember this exchange when it re-engages later.
      const histNow = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const lastNow = histNow[histNow.length - 1];
      if (!(lastNow && lastNow.role === 'user' && lastNow.content === text && !inImages.length)) {
        const inIso = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(thread.id, histNow, this.threadSummary(thread), [{ role: 'user', content: text, at: inIso, ...imgTurn }]);
      }
      // Two-tier yielding. The human owns the chat only while they are ACTIVE
      // (typed something in the last 15 minutes). Active → this new customer
      // message gets a 5-minute grace: if no human reply lands in time, the
      // bot answers it. Idle 15+ minutes → the bot takes the thread back NOW.
      // Net effect: a customer never waits more than 5 minutes, ever.
      // A LOCKED thread is not a guess that can go stale — somebody pressed
      // Take over. No grace timer, no expiry, no bot. The customer's message is
      // already in history above, so the person sees it when they open the
      // inbox; the bot simply does not answer for them.
      const tune = conn as unknown as { humanActiveMins?: number; graceMins?: number };
      const view = ownershipOf(thread as never, { activeMins: tune.humanActiveMins ?? DEFAULT_ACTIVE_MINS });
      if (!view.botMaySpeak && view.reason === 'human-holding') return;

      const at = (thread as unknown as { handoffAt?: Date | null }).handoffAt;
      const activeAgo = at ? Date.now() - new Date(at).getTime() : Number.POSITIVE_INFINITY;
      const activeMs = Math.max(1, tune.humanActiveMins ?? DEFAULT_ACTIVE_MINS) * 60_000;
      const graceMs = Math.max(0, tune.graceMins ?? 0) * 60_000;
      if (activeAgo < activeMs) {
        // A person is in this conversation. By default (Y = 0) the bot does not
        // speak over them at all — "chị đang trực tiếp trả lời mà AI vẫn chen
        // vào". A salon that wants a safety net sets Y: then a message nobody
        // answers within Y minutes gets the bot.
        if (graceMs > 0) this.scheduleGraceReply(thread.id, text, eventTs, at ? new Date(at).getTime() : 0, graceMs, imgTurn);
        return;
      }
      await this.prisma.messengerThread.update({ where: { id: thread.id }, data: { handoff: false, handoffAt: null } as never });
    }

    // INTO THE CONVERSATION NOW, not after the bot has answered.
    //
    // The customer's turn used to be written only once the reply was ready —
    // a 4-second gather window plus the whole AI run — so for all that time
    // the inbox showed nothing: the conversation did not open on it, the list
    // did not move it up, the unread mark and the chime waited too. "Khách đã
    // nhắn mà màn hình Inbox chưa hiện." Each turn carries an id (rid) so the
    // reply step knows exactly which turns are already there, even when more
    // arrive while the bot is still thinking. The website chat keeps the old
    // order: its visitor already sees their own message on their screen.
    let rid: string | undefined;
    if (channel !== 'web') {
      rid = crypto.randomUUID();
      const histArr = (Array.isArray(thread.history) ? thread.history : []) as Turn[];
      const inIso = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
      try {
        await this.appendTurns(thread.id, histArr, this.threadSummary(thread), [{ role: 'user', content: text, at: inIso, rid, ...imgTurn }]);
        this.events.publish(page.tenantId, 'message');
      } catch { rid = undefined; }
    }
    if (botOff) return;
    // rt312: flooding (a spammer, a bot-to-bot loop) — saved, not answered, the shop told once.
    if (channel !== 'web') {
      const fl = this.flood.note(thread.id, text);
      if (fl !== 'ok') {
        if (fl === 'tripped') {
          this.logger.warn(`flood: thread ${thread.id} (${channel}) — AI paused 30 min`);
          const who = String((thread as unknown as { customerName?: string | null }).customerName ?? '').trim() || (channel === 'zalo' ? 'Zalo' : 'Messenger');
          // rt320: in the salon's own language (an English-speaking owner got Vietnamese).
          const vi = (await this.defaultLangOf(page.tenantId).catch(() => 'vi')) === 'vi';
          void this.push.sendToTenant(page.tenantId, {
            title: vi ? '⚠ Tin nhắn dồn dập' : '⚠ Message flood',
            body: vi
              ? `${who}: gửi quá nhiều tin trong thời gian ngắn. AI tạm ngưng trả lời cuộc chat này 30 phút — nhân viên xem giúp.`
              : `${who} sent a lot of messages in a short time. The AI is pausing this conversation for 30 minutes — please take a look.`,
            url: '/salon/messenger', tag: `flood-${thread.id}`,
          }).catch(() => undefined);
        }
        return;
      }
    }

    // NOT answered here. The customer may still be typing, or tapping the same
    // button again because the first tap felt slow — so the reply is queued
    // and a whole burst is answered once. See ./burst.
    this.queueReply({ ...conn, pageToken: page.pageToken }, thread.id, senderId, text, eventTs, imgTurn, rid, { tap: opts.tap, channel, pageId });
  }

  /**
   * One reply per burst, per thread.
   *
   * Held in memory, like the grace timers above: at worst a restart mid-burst
   * loses a collecting window and the customer's message is answered by the
   * next one they send. The alternative — a row per thread in the database,
   * written twice a second while somebody types — costs more than the problem.
   */
  private readonly bursts = new Map<string, { texts: string[]; ts?: number; running: boolean; images: string[]; media: InboundMedia[]; rids: string[]; /** the newest message was a button tap */ tap?: boolean; /** when the newest message landed here */ lastAt?: number; /** when the first message not yet taken by a run landed */ firstAt?: number }>();

  /** rt312: per-thread flood limits (./abuse-guard). */
  private readonly flood = new FloodGuard();

  private queueReply(
    conn: { tenantId: string; pageToken: string; aiInstruction: string | null; botFacts: unknown },
    threadId: string, senderId: string, text: string, eventTs?: number, attach: Partial<Turn> = {}, rid?: string,
    meta: { tap?: boolean; channel?: Channel | null; pageId?: string | null } = {},
  ): void {
    const q = this.bursts.get(threadId) ?? { texts: [], ts: eventTs, running: false, images: [], media: [], rids: [] };
    // The first message a run has not taken yet: think-ahead reads whether it landed inside the customer's pause (./burst dropKind).
    if (!q.texts.length) q.firstAt = Date.now();
    q.texts.push(text);
    q.tap = Boolean(meta.tap);
    q.lastAt = Date.now();
    if (rid) q.rids.push(rid);
    // A photo and its caption often arrive as two events a second apart;
    // the burst joins them so the model sees the picture WITH the words.
    if (attach.images?.length) q.images.push(...attach.images);
    if (attach.media?.length) q.media.push(...attach.media);
    if (q.ts === undefined) q.ts = eventTs;
    this.bursts.set(threadId, q);
    // A run is already in flight; it will collect this on its way out rather
    // than starting a second agent that cannot see the first one's answer.
    if (q.running) return;
    q.running = true;
    // "Seen" and the typing dots, at once — the customer knows somebody is on it (./presence).
    this.startTyping(conn.tenantId, threadId, conn.pageToken, senderId, meta.channel ?? null, meta.pageId ?? null, text);
    void this.drainBurst(conn, threadId, senderId)
      .catch((e) => this.logger.warn(`burst reply failed: ${String(e).slice(0, 160)}`));
  }

  private async drainBurst(
    conn: { tenantId: string; pageToken: string; aiInstruction: string | null; botFacts: unknown },
    threadId: string, senderId: string,
  ): Promise<void> {
    const pause = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); t.unref?.(); });
    // The adaptive wait (./burst), where it has been released (common/ai-release);
    // everywhere else the fixed six seconds, exactly as before.
    const smart = process.env.SMART_WAIT !== 'off' && Boolean(this.release?.isOn('smartWait', conn.tenantId));
    const beat = async () => {
      if (!smart) return pause(BURST_MS);
      const q0 = this.bursts.get(threadId);
      const startedAt = Date.now();
      await pause(burstWaitMs(q0?.texts ?? [], { tap: q0?.tap, media: Boolean(q0?.images.length || q0?.media.length) }));
      // Another message landed during the wait, a moment ago? A little more, a few times at most.
      for (let n = 0; ; n++) {
        const more = settleMs(this.bursts.get(threadId)?.lastAt, startedAt, Date.now(), n);
        if (!more) break;
        await pause(more);
      }
    };
    // THINK AHEAD (./burst), where it has been released: the AI starts on the
    // message at once and the finished reply is held until the customer's
    // pause is over — the wait and the work overlap instead of adding up.
    // Everywhere else: wait first, then work, exactly as before.
    const ahead = process.env.THINK_AHEAD !== 'off' && Boolean(this.release?.isOn('thinkAhead', conn.tenantId));
    /** Replies dropped in a row for newer messages (reset by one that is sent). */
    let superseded = 0;
    /** Think-ahead: drafts dropped in a row because the customer wrote again inside their own pause. */
    let merges = 0;
    try {
      if (!ahead) await beat();
      for (;;) {
        const q = this.bursts.get(threadId);
        // Nothing pending: no await between this check and the finally below,
        // so nothing can be queued into a run that is already leaving.
        if (!q || !q.texts.length) break;
        // Think-ahead: the pause this burst is owed, counted from its newest message.
        const holdUntil = ahead
          ? holdUntilMs(q.lastAt, smart ? burstWaitMs(q.texts, { tap: q.tap, media: Boolean(q.images.length || q.media.length) }) : BURST_MS, Date.now())
          : 0;
        const texts = q.texts.splice(0, q.texts.length);
        const images = q.images.splice(0, q.images.length).slice(0, 3);
        const media = q.media.splice(0, q.media.length);
        const rids = q.rids.splice(0, q.rids.length);
        const ts = q.ts;
        q.ts = undefined;
        const merged = mergeBurst(texts);
        // More messages may land while this reply is being written. Then it is
        // dropped unsent (replyAndRecord checks just before sending) and these
        // messages go back in front of the new ones: the next pass answers the
        // whole lot ONCE — two questions in a row get one reply, not two that
        // half-repeat each other. Capped, so somebody typing non-stop still
        // gets an answer.
        const supersede = ahead
          ? () => {
            const n = this.bursts.get(threadId);
            if (!n?.texts.length) return false;
            // Inside the customer's own pause it is the same burst (merged, as the wait did); after it, a supersede.
            return dropKind(n.firstAt, holdUntil) === 'merge' ? merges < MAX_MERGE : superseded < MAX_SUPERSEDE;
          }
          : (superseded < MAX_SUPERSEDE ? () => (this.bursts.get(threadId)?.texts.length ?? 0) > 0 : undefined);
        const out = merged
          ? await this.replyAndRecord(conn, threadId, senderId, merged, ts, { ...(images.length ? { images } : {}), ...(media.length ? { media } : {}) }, rids, supersede, ahead ? { until: holdUntil } : undefined)
          : undefined;
        if (out === 'superseded') {
          const q2 = this.bursts.get(threadId);
          if (ahead && dropKind(q2?.firstAt, holdUntil) === 'merge') merges += 1; else superseded += 1;
          if (q2) {
            q2.texts.unshift(...texts);
            q2.images.unshift(...images);
            q2.media.unshift(...media);
            q2.rids.unshift(...rids);
            if (ts !== undefined && (q2.ts === undefined || ts < q2.ts)) q2.ts = ts;
          }
        } else {
          superseded = 0;
          merges = 0;
        }
        if (!this.bursts.get(threadId)?.texts.length) break;
        if (!ahead) await beat();
      }
    } finally {
      this.stopTyping(threadId, conn.pageToken, senderId);
      const q = this.bursts.get(threadId);
      if (q) {
        q.running = false;
        if (!q.texts.length) this.bursts.delete(threadId);
      }
    }
  }

  /** Thread → the typing dots now showing there, and the order their calls go out in (./presence). */
  private readonly typing = new Map<string, { timer: NodeJS.Timeout; startedAt: number; chain: Promise<void>; /** a typing_on has gone out */ on: boolean }>();

  /** One sender action to Meta, and what Meta said. Never throws: a failure here is never the customer's problem. */
  private async senderActionRaw(pageToken: string, recipientId: string, action: SenderAction): Promise<{ action: SenderAction; ok: boolean; status: number | null; error: string | null; at: string }> {
    const at = new Date().toISOString();
    try {
      const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(pageToken)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(senderActionBody(recipientId, action)),
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) { notePresence(true, null, Date.now(), action); return { action, ok: true, status: res.status, error: null, at }; }
      const body = (await res.text().catch(() => '')).slice(0, 200);
      notePresence(false, `${action} ${res.status}: ${body.slice(0, 140)}`, Date.now(), action);
      return { action, ok: false, status: res.status, error: body, at };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 140);
      notePresence(false, `${action}: ${msg}`, Date.now(), action);
      return { action, ok: false, status: null, error: msg, at };
    }
  }
  private async senderAction(pageToken: string, recipientId: string, action: SenderAction): Promise<void> {
    await this.senderActionRaw(pageToken, recipientId, action);
  }

  /**
   * The customer's message is marked seen at once; the dots follow a moment
   * later (as a person reads, then types — and never in the same instant as
   * the read receipt, see ./presence SEEN_TO_TYPING_MS) and are renewed while
   * the AI works. Only where the behaviour is released, only on Messenger and
   * Instagram, and never for somebody who asked us to stop.
   */
  private startTyping(tenantId: string, threadId: string, pageToken: string, recipientId: string, channel: Channel | null, pageId: string | null, text: string): void {
    if (process.env.TYPING_INDICATOR === 'off' || !this.release) return;
    // Two switches (common/ai-release): the read receipt and the dots can be released, or taken away, apart.
    const wantDots = this.release.isOn('typing', tenantId);
    const wantSeen = this.release.isOn('seen', tenantId);
    if (!wantDots && !wantSeen) return;
    if (!pageToken || !recipientId || this.typing.has(threadId) || saysStop(text)) return;
    void (async () => {
      // The rescue paths do not know the channel; the thread does.
      let ch: string | null = channel; let pg: string | null = pageId;
      if (!ch || !pg) {
        const row = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { channel: true, pageId: true } }).catch(() => null) as { channel?: string | null; pageId?: string | null } | null;
        ch = ch ?? row?.channel ?? null; pg = pg ?? row?.pageId ?? null;
      }
      if (!supportsSenderAction(ch, pg) || this.typing.has(threadId) || !this.bursts.get(threadId)?.running) return;
      const startedAt = Date.now();
      const entry = { startedAt, chain: Promise.resolve() as Promise<void>, timer: null as unknown as NodeJS.Timeout, on: false };
      // Registered BEFORE anything is sent: the dots only go out for the entry that is still the live one.
      this.typing.set(threadId, entry);
      const live = () => this.typing.get(threadId) === entry;
      const dots = async () => { if (!wantDots || !live()) return; entry.on = true; await this.senderAction(pageToken, recipientId, 'typing_on'); };
      entry.chain = wantSeen
        ? this.senderAction(pageToken, recipientId, 'mark_seen')
          .then(() => (wantDots ? new Promise<void>((r) => { const t = setTimeout(r, SEEN_TO_TYPING_MS); t.unref?.(); }) : undefined))
          .then(dots)
        : dots();
      entry.timer = setInterval(() => {
        if (!live()) return;
        if (typingStep(startedAt, Date.now()) === 'stop') { this.stopTyping(threadId, pageToken, recipientId); return; }
        entry.chain = entry.chain.then(dots);
      }, TYPING_REFRESH_MS);
      entry.timer.unref?.();
    })().catch(() => undefined);
  }

  /** The reply went out, or nothing will: the dots end. After its own earlier calls, so "off" is never overtaken by an "on". */
  private stopTyping(threadId: string, pageToken: string, recipientId: string): void {
    const entry = this.typing.get(threadId);
    if (!entry) return;
    clearInterval(entry.timer);
    this.typing.delete(threadId);
    // Dots that never went on need no "off".
    void entry.chain.then(() => (entry.on ? this.senderAction(pageToken, recipientId, 'typing_off') : undefined)).catch(() => undefined);
  }

  /**
   * SUPPORT'S TEST of the dots, on a test account only (common/ai-release):
   * shows "typing…" on one conversation for a few seconds and sends NO
   * message, then keeps what Meta answered to each call. It exists because on
   * 17/11/2026 Meta accepted every call and the dots still did not show — and
   * whether a phone draws them cannot be read from a server, only watched.
   *
   * With no thread named it takes the conversation a customer wrote in most
   * recently on a test account (the tester writes "test" to the test Page,
   * then presses the button), and only within the last half hour — never an
   * old conversation with somebody who is not expecting anything.
   */
  private typingTestRun: TypingTestRun | null = null;
  async typingTestStart(o: { threadId?: string; seconds?: number; seenFirst?: boolean } = {}): Promise<{ started: boolean; reason?: string; tenantId?: string; account?: string | null; channel?: string; seconds?: number; lastCustomerAt?: string | null }> {
    if (this.typingTestRun?.running) return { started: false, reason: 'busy' };
    const tests = this.release?.testAccountIds() ?? [];
    if (!tests.length) return { started: false, reason: 'no-test-account' };
    const pick = { id: true, tenantId: true, pageId: true, senderId: true, channel: true, lastCustomerAt: true } as const;
    type Picked = { id: string; tenantId: string; pageId: string; senderId: string; channel?: string | null; lastCustomerAt?: Date | null };
    const thread = (o.threadId
      ? await this.prisma.messengerThread.findUnique({ where: { id: o.threadId }, select: pick }).catch(() => null)
      : await this.prisma.messengerThread.findFirst({
        // Tenant-scoped to the test accounts, and never the website chat or Zalo.
        where: { tenantId: { in: tests }, lastCustomerAt: { gte: new Date(Date.now() - TYPING_TEST_RECENT_MS) }, NOT: [{ pageId: { startsWith: 'web:' } }, { pageId: { startsWith: 'zalo:' } }] },
        orderBy: { lastCustomerAt: 'desc' }, select: pick,
      }).catch(() => null)) as Picked | null;
    if (!thread) return { started: false, reason: o.threadId ? 'no-thread' : 'no-recent-thread' };
    // Never a paying salon's customer: only conversations of the platform's own test accounts.
    if (!this.release?.isTestAccount(thread.tenantId)) return { started: false, reason: 'not-a-test-account' };
    const channel = String(thread.channel ?? 'messenger');
    if (!supportsSenderAction(channel, thread.pageId)) return { started: false, reason: 'channel-has-no-typing', tenantId: thread.tenantId, channel };
    const page = await this.prisma.messengerPage.findUnique({ where: { pageId: thread.pageId }, select: { pageToken: true, tenantId: true } }).catch(() => null);
    // A Page row that belongs to another salon is never borrowed.
    const own = page && page.tenantId === thread.tenantId ? page.pageToken : null;
    const conn = own ? null : await this.prisma.messengerConnection.findUnique({ where: { tenantId: thread.tenantId }, select: { pageToken: true, pageId: true } }).catch(() => null);
    const token = own || (conn && conn.pageId === thread.pageId ? conn.pageToken : null);
    if (!token) return { started: false, reason: 'no-token', tenantId: thread.tenantId, channel };
    const tenant = await this.prisma.tenant.findUnique({ where: { id: thread.tenantId }, select: { name: true } }).catch(() => null);
    const seconds = Math.min(30, Math.max(3, Math.round(Number(o.seconds) || 12)));
    const run: TypingTestRun = { running: true, startedAt: new Date().toISOString(), endedAt: null, account: tenant?.name ?? null, channel, seenFirst: Boolean(o.seenFirst), seconds, calls: [] };
    this.typingTestRun = run;
    const pause = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); t.unref?.(); });
    void (async () => {
      try {
        if (run.seenFirst) { run.calls.push(await this.senderActionRaw(token, thread.senderId, 'mark_seen')); await pause(SEEN_TO_TYPING_MS); }
        const until = Date.now() + seconds * 1000;
        for (;;) {
          run.calls.push(await this.senderActionRaw(token, thread.senderId, 'typing_on'));
          const left = until - Date.now();
          if (left <= 0) break;
          await pause(Math.min(left, TYPING_REFRESH_MS));
          if (Date.now() >= until) break;
        }
        run.calls.push(await this.senderActionRaw(token, thread.senderId, 'typing_off'));
      } finally { run.running = false; run.endedAt = new Date().toISOString(); }
    })().catch(() => undefined);
    return { started: true, tenantId: thread.tenantId, account: run.account, channel, seconds, lastCustomerAt: thread.lastCustomerAt ? new Date(thread.lastCustomerAt).toISOString() : null };
  }
  /** The last test and what Meta answered to each call. No token, no customer. */
  typingTestLast(): TypingTestRun | null {
    const r = this.typingTestRun;
    return r ? { ...r, calls: r.calls.map((c) => ({ ...c, error: c.error ? c.error.replace(/access_token=[^&\s"]+/gi, 'access_token=…').slice(0, 160) : null })) } : null;
  }

  /**
   * THE LIVE AI ON A CONVERSATION THAT EXISTS NOWHERE (./dry-run).
   *
   * The same run a customer's message gets — runAgent with this salon's own
   * prompt, knowledge, tools, gates and owner's instructions, then the last
   * door and the repeat rule of replyAndRecord — for a scripted conversation.
   * Nothing is sent and nothing is saved; tools that look, look at THIS
   * salon's data only (every read below is by this tenantId).
   *
   * For the platform's checks before a new behaviour is released
   * (ai-brain/ai-canary) — never called with a customer's conversation.
   */
  async dryRun(tenantId: string, turns: { role: 'user' | 'assistant'; content: string }[], o: { channel?: 'messenger' | 'instagram' | 'zalo' | 'web' } = {}): Promise<DryRunResult> {
    const clock = new TurnClock();
    const t0 = Date.now();
    const none = (state: DryRunResult['state'], error?: string): DryRunResult => ({ reply: '', state, tools: [], found: [], cards: [], guards: [], choices: [], ms: Date.now() - t0, steps: clock.steps(), ...(error ? { error } : {}) });
    const msgs = (Array.isArray(turns) ? turns : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-30);
    const last = msgs[msgs.length - 1];
    if (!tenantId || !last || last.role !== 'user') return none('error', 'no customer message');
    // The two fixed "no reply" rules that sit in front of the model in replyAndRecord:
    // somebody who said STOP, and a closing "ok thanks" that needs no answer.
    const lastBot = [...msgs.slice(0, -1)].reverse().find((m) => m.role === 'assistant')?.content;
    if (saysStop(last.content) || silentOnCloser(last.content, lastBot)) return none('silent');
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null);
    const cx = (conn ?? {}) as { botMode?: string; quotePolicy?: string; closing?: string | null; agentName?: string | null; bizIntro?: string | null; aiInstruction?: string | null };
    const sales = cx.botMode === 'sales';
    // A conversation spaced like a real one, ending now.
    const prior: Turn[] = msgs.slice(0, -1).map((m, i) => ({ role: m.role, content: m.content, at: new Date(t0 - (msgs.length - i) * 20_000).toISOString() }));
    const ctx: Parameters<MessengerService['runAgent']>[4] & { toolsRun?: string[] } = {
      mode: sales ? 'sales' : 'booking',
      quotePolicy: policyOf(cx.quotePolicy),
      // Nobody is e-mailed, nothing is addressed: there is no lead and no recipient.
      leadEmail: null,
      closing: cx.closing ?? null, agentName: cx.agentName ?? null, bizIntro: cx.bizIntro ?? null,
      channel: o.channel ?? 'messenger',
      // Stand-ins so a tool that checks "can I send here?" goes on to check WHAT it would send; it then sends nothing.
      senderId: 'dry-run', pageToken: 'dry-run',
      memory: '', gapDays: 0, lead: null, known: null, crossMemory: '', customerId: null,
      images: [], media: [], photoNote: null,
      clock, dryRun: true,
    };
    let reply: string;
    try {
      const instruction = [
        this.factsText(await this.factsOf(tenantId, conn), await this.tzOf(tenantId)),
        cx.aiInstruction || '',
        sales ? await this.brainRules(tenantId) : '',
      ].filter(Boolean).join('\n');
      reply = await this.withDeadline(this.runAgent(tenantId, instruction, prior, last.content, ctx), 55_000, 'agent');
    } catch (e) {
      return { ...none('error', String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 160)), tools: ctx.toolsRun ?? [], guards: [...new Set(ctx.traceGuards ?? [])] };
    }
    // The last door and the repeat rule, as replyAndRecord applies them to a real reply.
    const ownerList = this.instructions ? await this.instructions.allFor(tenantId).catch(() => []) : [];
    let door = outboundVerdict(reply, ownerList);
    if (!door.ok && door.why !== 'silent' && !isSilent(reply)) {
      const trimmed = withoutBadSentences(reply, ownerList);
      if (trimmed) { reply = trimmed; door = { ok: true }; }
    }
    const state: DryRunResult['state'] = door.ok ? 'reply' : door.why === 'silent' ? 'silent' : 'held';
    if (state === 'reply' && alreadySaid(prior, reply)) {
      const prevBot = [...prior].reverse().find((h) => h.role === 'assistant');
      reply = notRepeatLine(conversationLang([...prior.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), last.content]) ?? await this.defaultLangOf(tenantId), String(prevBot?.content ?? ''));
    }
    return {
      reply: state === 'reply' ? tidyReply(reply) : '',
      state,
      tools: ctx.toolsRun ?? [],
      found: (ctx as { toolFound?: string[] }).toolFound ?? [],
      cards: (ctx as { dryCards?: DryCard[] }).dryCards ?? [],
      guards: [...new Set(ctx.traceGuards ?? [])],
      blocked: (ctx as { dryBlocked?: string[] }).dryBlocked ?? [],
      choices: ctx.choices ?? [],
      ms: Date.now() - t0,
      steps: clock.steps(),
    };
  }

  // Yield windows are per-tenant settings now (humanActiveMins / graceMins on
  // the connection); 15 and 5 minutes are just the defaults.
  private readonly graceTimers = new Map<string, NodeJS.Timeout>();
  /** Thread → when one of Meta's notices last echoed in (./automation-echo). */
  private readonly noticeAt = new Map<string, number>();
  /** rt231: page:customer → when the customer's last message reached the webhook (ms). */
  private readonly arrivals = new Map<string, number>();
  private noteCustomerArrival(entryId: string, senderId: string, ts?: number): void {
    const at = typeof ts === 'number' && Number.isFinite(ts) ? Math.min(ts, Date.now()) : Date.now();
    this.arrivals.set(`${entryId}:${senderId}`, Math.max(at, this.arrivals.get(`${entryId}:${senderId}`) ?? 0));
    if (this.arrivals.size > 5000) this.arrivals.delete(this.arrivals.keys().next().value as string);
  }
  private customerArrival(entryId: string, senderId: string): number | null {
    return this.arrivals.get(`${entryId}:${senderId}`) ?? null;
  }
  /** Thread → when Meta's Business AI last announced itself there. */
  private readonly metaAiThreads = new Map<string, number>();
  /** Tenant → when its owner was last told Meta's AI is answering. */
  private readonly metaAiAlerts = new Map<string, number>();

  /**
   * Meta's Business AI is answering this salon's customers ("Your AI agent will
   * respond."). Lumio's bot yields to it — two AIs on one customer is worse —
   * so the salon must know, or it reads as "the AI stopped answering":
   * remembered for the Messenger page (webhook-status.metaAi) and pushed to
   * the salon's phones at most once a day.
   */
  private async noteMetaAi(tenantId: string, threadId: string, text: string): Promise<void> {
    const value = { at: new Date().toISOString(), threadId, text: text.slice(0, 200) } as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: META_AI_SEEN_KEY } },
      update: { value }, create: { tenantId, key: META_AI_SEEN_KEY, value },
    }).catch(() => undefined);
    const last = this.metaAiAlerts.get(tenantId) ?? 0;
    if (Date.now() - last < 24 * 3600_000) return;
    this.metaAiAlerts.set(tenantId, Date.now());
    this.logger.warn(`Meta Business AI is answering on tenant ${tenantId} (thread ${threadId})`);
    void this.push.sendToTenant(tenantId, {
      title: '⚠ AI của Meta đang trả lời thay Lumio',
      body: 'Trang Facebook đang bật “AI của Meta” (Business AI). Tắt trong Meta Business Suite để AI Lumio trả lời khách.',
      url: '/salon/messenger', tag: 'lumio-meta-ai',
    }).catch(() => undefined);
  }
  /** Thread → when staff were last told a bot reply did not reach Meta. */
  private readonly sendFailAlerts = new Map<string, number>();
  /** Message ids WE sent. Instagram echoes drop the metadata tag, so the tag
   *  alone cannot tell our own message from a human's — the id can. Kept ~10
   *  minutes, which is far longer than an echo takes to arrive. */
  private readonly sentMids = new Map<string, number>();
  private rememberSentMid(mid?: string | null): void {
    if (!mid) return;
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, at] of this.sentMids) if (at < cutoff) this.sentMids.delete(k);
    this.sentMids.set(mid, Date.now());
  }
  /** package-card image availability cache (static files on the web app) */
  private readonly cardImgOk = new Map<string, boolean>();

  /**
   * The human is mid-conversation: hold the bot for GRACE_MS. If the human
   * answers meanwhile (their echo re-stamps handoffAt), the timer sees the
   * newer stamp and stands down. A newer customer message replaces the timer,
   * so the bot answers the LATEST message once, not every queued one.
   */
  private scheduleGraceReply(threadId: string, text: string, eventTs: number | undefined, stampAtSchedule: number, graceMs: number, attach: Partial<Turn> = {}): void {
    const prev = this.graceTimers.get(threadId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.graceTimers.delete(threadId);
      void (async () => {
        const th = await this.prisma.messengerThread.findUnique({ where: { id: threadId } });
        if (!th || !th.handoff) return; // released meanwhile — the normal flow has it
        const at = (th as unknown as { handoffAt?: Date | null }).handoffAt;
        if (at && new Date(at).getTime() > stampAtSchedule) return; // human DID reply — stand down
        const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId: th.tenantId } });
        if (!conn || (!conn.enabled && !isWebPage(th.pageId))) return;
        const pg = await this.prisma.messengerPage.findUnique({ where: { pageId: th.pageId } }).catch(() => null);
        const token = pg?.pageToken || conn.pageToken;
        if (!token) return;
        await this.prisma.messengerThread.update({ where: { id: threadId }, data: { handoff: false, handoffAt: null } as never }).catch(() => undefined);
        await this.replyAndRecord({ ...conn, pageToken: token }, threadId, th.senderId, text, eventTs, attach);
      })().catch((e) => this.logger.warn(`grace reply failed: ${String(e).slice(0, 120)}`));
    }, graceMs);
    timer.unref?.();
    this.graceTimers.set(threadId, timer);
  }

  /** Build the reply with the right brain and persist the exchange. */
  private async replyAndRecord(
    conn: { tenantId: string; pageToken: string; aiInstruction: string | null; botFacts: unknown },
    threadId: string,
    senderId: string,
    text: string,
    eventTs?: number,
    attach: Partial<Turn> = {},
    /** Ids of this burst's customer turns already written on arrival. */
    rids: string[] = [],
    /**
     * True once the customer has written again while this reply was being
     * written. The reply is then dropped unsent and the burst loop writes ONE
     * answer to everything (./burst) — the customer who asks two things in a
     * row gets one reply, not two that half-repeat each other.
     */
    superseded?: () => boolean,
    /**
     * Think-ahead (./burst): this run started without waiting, so nothing may
     * be SENT or DONE before `until` — the end of the pause the customer is
     * owed. The work happens meanwhile; only the result is held.
     */
    ahead?: { until: number },
  ): Promise<void | 'superseded'> {
    // Where this reply's working time goes, from here to the send (./turn-timing).
    const clock = new TurnClock();
    let heldMs = 0;
    const holdNow = async (): Promise<void> => {
      const ms = ahead ? ahead.until - Date.now() : 0;
      if (ms <= 0) return;
      heldMs += ms;
      await new Promise<void>((r) => { const t = setTimeout(r, ms); t.unref?.(); });
    };
    const fresh = await this.prisma.messengerThread.findUnique({ where: { id: threadId } });
    if (!fresh) return;
    // THE BOT DOES NOT ANSWER JUNK.
    //
    // This is the part of "mark as spam" that is worth more than the tidier
    // list. A scam bot messaging the Page every hour was getting an
    // AI-written reply every hour: our model bill, our Page's sending
    // reputation, and a conversation that looks alive to anyone reading the
    // log. One mark and it goes quiet, and it STAYS quiet, because an inbound
    // message no longer reopens a spam thread either.
    if (String((fresh as unknown as { status?: string | null }).status ?? '') === 'spam') {
      this.logger.log(`bot silent on spam thread ${threadId}`);
      return;
    }
    // rt264: past the plan's bot replies, the bot answers only on paid usage credit.
    // Staff still see the message in the inbox and answer it themselves.
    const usage = await usageAllowed(conn.tenantId, 'chat', 1);
    if (!usage.allow) {
      this.logger.log(`bot paused (usage over plan, unpaid) on thread ${threadId}`);
      return;
    }
    const history = (Array.isArray(fresh.history) ? fresh.history : []) as Turn[];
    const inImages = attach.images ?? [];
    // Read the photo ONCE, now, into words that stay in the history. Never
    // blocks the reply for long and never fails it: no note is the old
    // behaviour, not an error.
    const photoNote = inImages.length ? await this.photoNote(conn.tenantId, inImages).catch(() => null) : null;
    const imgTurn: Partial<Turn> = photoNote ? { ...attach, note: photoNote } : attach;
    // The customer turn may already be in history (recorded on arrival during a
    // human-handled stretch) — never store it twice. Two photos in a row carry
    // the same placeholder text, so a turn WITH a picture is never "already".
    const lastTurn = history[history.length - 1];
    // This burst's turns, written the moment they arrived (handleMessage).
    // Recognised by id, wherever they sit — more messages may have landed
    // behind them while the previous reply was being written.
    const ridSet = new Set(rids);
    const arrived = ridSet.size ? history.filter((h) => h.rid && ridSet.has(h.rid)) : [];
    const userAlready = arrived.length > 0
      || Boolean(lastTurn && lastTurn.role === 'user' && lastTurn.content === text && !inImages.length);
    // The conversation BEFORE this burst — what the model reads as history,
    // with the burst itself handed over as the new message.
    const prior: Turn[] = arrived.length
      ? history.filter((h) => !(h.rid && ridSet.has(h.rid)))
      : (userAlready ? history.slice(0, -1) : history);
    // What the photo said was read just now; the turn it belongs to was
    // written before that, so the note is added to it in place.
    if (arrived.length && photoNote) await this.noteOnTurns(threadId, ridSet, photoNote).catch(() => undefined);
    // The one-tap survey (./chat-survey): a tap on one of its three buttons
    // while the question is open is a rating — kept on the turn, thanked in
    // one line, no model. Anything else is a message like any other.
    const rating = inImages.length ? null : surveyAnswer(text);
    if (rating && surveyPending(prior as SurveyTurn[], Date.now())) {
      const sCh = (fresh as unknown as { channel?: string }).channel;
      const sVi = conversationLang([...prior.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en';
      const thanks = surveyThanks(rating, sVi);
      const inAtS = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
      if (userAlready) await this.markSurveyAnswer(threadId, ridSet, text, rating).catch(() => undefined);
      await holdNow();
      const sentS = await this.sendText(conn.pageToken, senderId, thanks, sCh === 'zalo' ? 'zalo' : sCh === 'web' ? 'web' : undefined, conn.tenantId);
      const thanksTurn: Turn = sentS.ok ? { role: 'assistant', content: thanks, at: new Date().toISOString() } : { role: 'assistant', content: thanks, at: new Date().toISOString(), failed: true, sendError: sentS.error ?? null };
      await this.appendTurns(threadId, history, this.threadSummary(fresh), userAlready ? [thanksTurn] : [{ role: 'user', content: text, at: inAtS, survey: rating }, thanksTurn]);
      if (rating === 'bad') void this.push.sendToTenant(conn.tenantId, surveyBadPush((fresh as unknown as { senderName?: string | null }).senderName ?? null, sVi)).catch(() => undefined);
      this.events.publish(conn.tenantId, 'message');
      return;
    }
    // The same words for the third time in half an hour get no answer; the fifth
    // time the thread goes to Spam (./burst repeatVerdict). A photo is never a repeat.
    // Only a question that WAS answered (a delivered reply after an earlier copy) counts as a repeat.
    const verdict = inImages.length || !repeatWasAnswered(prior, text) ? 'answer' : repeatVerdict(repeatCount(prior, text));
    if (verdict !== 'answer') {
      if (!userAlready) {
        await this.prisma.messengerThread.update({
          where: { id: threadId },
          data: { history: [...history, { role: 'user', content: text, at: new Date().toISOString() }] as unknown as Prisma.InputJsonValue },
        }).catch(() => undefined);
      }
      if (verdict === 'spam') {
        await this.prisma.messengerThread.updateMany({ where: { id: threadId, tenantId: conn.tenantId }, data: { status: 'spam', readAt: new Date() } as never }).catch(() => undefined);
        await this.audit(conn.tenantId, 'messenger.thread_auto_spam').catch(() => undefined);
        this.events.publish(conn.tenantId, 'message');
      }
      this.logger.log(`bot silent on repeated message (${verdict}) thread ${threadId}`);
      return;
    }
    // "No thx", "ok thanks", a thumbs-up: the conversation is over and an
    // answer would read as a bot that cannot stop talking. A plain thanks/ok
    // still gets an answer when the bot was waiting on one ("Shall I book
    // 2pm?" — "ok" is a yes). See ./outbound-guard silentOnCloser.
    if (!inImages.length && silentOnCloser(text, [...prior].reverse().find((h) => h.role === 'assistant')?.content as string | undefined)) {
      if (!userAlready) {
        const inAtClose = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, this.threadSummary(fresh), [{ role: 'user', content: text, at: inAtClose, ...imgTurn }]);
      }
      this.logger.log(`bot silent: customer closed the conversation on thread ${threadId}`);
      return;
    }
    // rt270: "CHỈ GỬI CÂU TRẢ LỜI ĐÃ LƯU" — no writer at all. One saved answer,
    // exactly as saved, or nothing (../ai-brain/answers-only.ts).
    if (await this.answersOnlyOn(conn.tenantId)) {
      const freshChA = (fresh as unknown as { channel?: string }).channel;
      const insCh: InstructionChannel = freshChA === 'instagram' || freshChA === 'zalo' || freshChA === 'web' ? freshChA : 'messenger';
      const list = this.instructions ? await this.instructions.allFor(conn.tenantId).catch(() => [] as Instruction[]) : [];
      const pick = pickSavedAnswer(list, text, insCh);
      const inAtA = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
      const userTurn: Turn = { role: 'user', content: text, at: inAtA, ...imgTurn };
      if (pick.kind === 'silent') {
        if (!userAlready) await this.appendTurns(threadId, history, this.threadSummary(fresh), [userTurn]);
        // The question goes to the owner's "chưa có câu trả lời" list, so the next one is answered.
        if (this.gaps && pick.reason !== 'ambiguous' && asksQuestion(text)) void this.gaps.record({ tenantId: conn.tenantId, threadId, question: text, source: 'bot' });
        // rt323: a QUESTION with no saved answer is a customer waiting — the
        // staff are told, as on any other silence (silentQuestionPush). It used
        // to wait unannounced in the inbox (Amy's Lash: 9 customers waiting on 06/12).
        if (asksQuestion(text) || needsAnswer(text)) {
          const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
          const vi = conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en';
          void this.push.sendToTenant(conn.tenantId, silentQuestionPush(who, vi)).catch(() => undefined);
        }
        this.events.publish(conn.tenantId, 'message');
        this.logger.log(`answers-only: silent (${pick.reason}) on thread ${threadId}`);
        return;
      }
      if (superseded?.()) return 'superseded';
      await holdNow();
      const sentA = await this.sendText(conn.pageToken, senderId, pick.text, freshChA === 'zalo' ? 'zalo' : freshChA === 'web' ? 'web' : undefined, conn.tenantId);
      if (sentA.ok) {
        this.countBotReply(conn.tenantId);
        this.instructions?.noteUse(conn.tenantId, [pick.ins], []);
      }
      const outTurn: Turn = sentA.ok
        ? { role: 'assistant', content: pick.text, at: new Date().toISOString() }
        : { role: 'assistant', content: pick.text, at: new Date().toISOString(), failed: true, sendError: sentA.error ?? null };
      await this.appendTurns(threadId, history, this.threadSummary(fresh), userAlready ? [outTurn] : [userTurn, outTurn]);
      this.events.publish(conn.tenantId, 'message');
      this.logger.log(`answers-only: sent saved answer ${pick.ins.id} on thread ${threadId}`);
      return;
    }
    // Long-term memory + how long they were away (returning-customer handling).
    const memory = this.threadSummary(fresh);
    // The lead row this very bot wrote. It used to be write-only: the agent
    // saved the customer's name, phone, shop and city and then never saw them
    // again — so it asked for them a second time, mid-consultation. This is
    // the most reliable memory in the system (exact, structured, needs no AI),
    // and now it rides in every prompt.
    const lead = await this.prisma.salesLead.findFirst({
      where: { tenantId: conn.tenantId, threadId },
      orderBy: { createdAt: 'desc' },
      select: { name: true, phone: true, salonName: true, city: true, interest: true, note: true },
    }).catch(() => null);
    // The salon's own record of this person, for the booking bot: the row
    // save_contact / create_booking stamped on the thread, plus what is on
    // the calendar for them. Read every turn; it is what stops the bot
    // asking a returning customer for a phone number it has on file.
    const known = await this.knownCustomerFor(conn.tenantId, fresh as unknown as { customerId?: string | null; senderName?: string | null }).catch(() => null);
    const threadCustomerId = (fresh as unknown as { customerId?: string | null }).customerId ?? null;
    const crossMemory = this.brain && threadCustomerId ? this.brain.memoryBlock(await this.brain.getMemory(conn.tenantId, threadCustomerId).catch(() => null)) : '';
    if (this.brain) this.brain.startSession({ tenantId: conn.tenantId, channel: (() => { const ch = (fresh as unknown as { channel?: string }).channel; return ch === 'instagram' || ch === 'zalo' || ch === 'web' ? ch : 'messenger'; })(), externalId: threadId, customerId: threadCustomerId }).catch(() => undefined);
    const turnT0 = Date.now();
    const prevTurn = prior[prior.length - 1];
    const prevAtMs = prevTurn?.at ? new Date(prevTurn.at).getTime() : 0;
    const gapDays = prevAtMs ? Math.floor((Date.now() - prevAtMs) / 86_400_000) : 0;
    let reply: string;
    let agentFailed = false;
    let agentError = '';
    // The context object the agent runs with, kept in scope: send_photos
    // leaves the pictures it delivered on it, and they become a turn of
    // their own below — after the customer's message, before the reply.
    let agentCtx: Parameters<MessengerService['runAgent']>[4] | null = null;
    // "STOP", "Unsubscribe", "don't message me": nothing is sent — no greeting,
    // no "I understand", no model at all (it used to depend on the model obeying
    // the salon's rule, and a greeting slipped out at Amy's Lash 15/11). The
    // turn is kept; follow-ups already read it as an opt-out (./followup).
    if (saysStop(text)) {
      if (!userAlready) {
        const inAtStop = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtStop, ...imgTurn }]);
      }
      this.logger.log(`opt-out on thread ${threadId}: no reply`);
      return;
    }
    try {
      // Booking mode reads the AI brain on its own (runAgent); a SALES page
      // gets the brain's facts and rules here — the same list the owner edits.
      const salesPage = (conn as unknown as { botMode?: string }).botMode === 'sales';
      const instruction = [
        this.factsText(await this.factsOf(conn.tenantId, conn), await this.tzOf(conn.tenantId)),
        conn.aiInstruction || '',
        salesPage ? await this.brainRules(conn.tenantId) : '',
      ].filter(Boolean).join('\n');
      const cx = conn as unknown as { botMode?: string; leadEmail?: string | null };
      // Hard deadline over the WHOLE agent run (model + tools + card images).
      // Whatever stalls, the customer still gets an answer instead of silence.
      reply = await this.withDeadline(this.runAgent(conn.tenantId, instruction, prior, text, agentCtx = {
        mode: cx.botMode === 'sales' ? 'sales' : 'booking',
        quotePolicy: policyOf((conn as unknown as { quotePolicy?: string }).quotePolicy),
        leadEmail: cx.leadEmail ?? null,
        threadId,
        closing: (conn as unknown as { closing?: string | null }).closing ?? null,
        agentName: (conn as unknown as { agentName?: string | null }).agentName ?? null,
        bizIntro: (conn as unknown as { bizIntro?: string | null }).bizIntro ?? null,
        channel: (() => { const ch = (fresh as unknown as { channel?: string }).channel; return ch === 'instagram' || ch === 'zalo' || ch === 'web' ? ch : 'messenger'; })(),
        senderId,
        pageToken: conn.pageToken,
        memory,
        gapDays,
        lead,
        known,
        crossMemory,
        customerId: threadCustomerId,
        images: inImages,
        media: attach.media ?? [],
        photoNote,
        clock,
        // Think-ahead: a tool that DOES something waits for the customer's pause to end,
        // and a run the customer has already written past stops where it is (./burst).
        ...(ahead ? {
          beforeWrite: async () => { await holdNow(); return !superseded?.(); },
          abandoned: () => Boolean(superseded?.()),
        } : {}),
      }), 55_000, 'agent');
    } catch (e) {
      this.logger.warn(`agent error: ${String(e).slice(0, 160)}`);
      agentError = String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 80);
      // The bot could not think. Say so honestly, in the conversation's own
      // language — and make the "a person will reply" promise TRUE below.
      agentFailed = true;
      reply = fallbackText([...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')), text].join(' '), await this.defaultLangOf(conn.tenantId));
    }
    // Think-ahead: the run stopped because the customer wrote again before
    // anything was done — the burst loop answers everything at once.
    if (reply === ABANDONED) {
      this.logger.log(`draft abandoned for a newer customer message on thread ${threadId}`);
      if (!userAlready) {
        const inAtAb = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtAb, ...imgTurn }]);
      }
      return 'superseded';
    }
    // Think-ahead: the reply is ready; the customer's pause decides when it may go.
    await holdNow();
    // A human may have taken over WHILE we were generating (their echo flips
    // handoff on this thread). Sending now would talk over them — drop the
    // reply, keep only the customer's turn so context survives.
    const guard = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { handoff: true, history: true } }).catch(() => null);
    if (guard?.handoff) {
      if (!userAlready) {
        const inAtDrop = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtDrop, ...imgTurn }]);
      }
      return;
    }
    // THE PAGE'S OWN AUTOMATION ALREADY ANSWERED (./automation-echo): Meta's
    // instant reply or FAQ answer landed after this message while we were
    // writing. If it answers what the customer asked, nothing more is sent —
    // the AI continues at the customer's next message. Never drops a reply
    // that did something (a booking made must be confirmed).
    if (process.env.AUTOMATION_YIELD !== 'off' && userAlready && !isSilent(reply) && mayDropReply((agentCtx as { toolsRun?: string[] } | null)?.toolsRun ?? [])) {
      const nowHist = (Array.isArray((guard as { history?: unknown } | null)?.history) ? (guard as { history: unknown[] }).history : []) as Turn[];
      const auto = automationAfterCustomer(nowHist, (t) => isMetaAdGreeting(t) || isMetaSystemLine(t) || isMetaAiLine(t));
      if (auto.length && await clock.time('check', () => this.automationAnswers(conn.tenantId, text, auto))) {
        this.logger.log(`the Page's automation already answered on thread ${threadId}: the AI waits for the customer's next message`);
        if (!userAlready) {
          const inAtAuto = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
          await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtAuto, ...imgTurn }]);
        }
        return;
      }
    }
    // The customer wrote again while this was being written: drop it, the
    // burst loop answers everything at once. Only a turn not yet on record
    // (the website chat) is written here — the others are already there.
    if (superseded?.() && mayDropReply((agentCtx as { toolsRun?: string[] } | null)?.toolsRun ?? [])) {
      this.logger.log(`reply superseded by a newer customer message on thread ${threadId}`);
      if (!userAlready) {
        const inAtSup = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtSup, ...imgTurn }]);
      }
      return 'superseded';
    }
    // THE LAST DOOR (./outbound-guard). Whatever wrote this line — the model,
    // a fallback, a canned sentence — it does not reach the customer if it
    // says what the owner forbade, or reads like an instruction to the bot.
    // Silence (the bot chose it, or nothing compliant was left) is recorded
    // the same way: the customer's turn kept, nothing sent; a HELD reply also
    // tells the staff, so a person answers instead.
    {
      const ownerList = this.instructions ? await this.instructions.allFor(conn.tenantId).catch(() => []) : [];
      let door = outboundVerdict(reply, ownerList);
      // One bad sentence in an otherwise good reply: that sentence goes.
      if (!door.ok && door.why !== 'silent' && !isSilent(reply)) {
        const trimmed = withoutBadSentences(reply, ownerList);
        if (trimmed) {
          this.logger.warn(`reply trimmed (${door.why}) on thread ${threadId}`);
          reply = trimmed;
          door = { ok: true };
        }
      }
      if (!door.ok) {
        if (!userAlready) {
          const inAtHeld = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
          await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtHeld, ...imgTurn }]);
        }
        if (door.why === 'silent') {
          this.logger.log(`bot chose silence on thread ${threadId}`);
          const silentAsked = needsAnswer(text) || String([...history].reverse().find((h) => h.role === 'assistant')?.content ?? '').includes('?');
          if (silentAsked) this.noteWhy(conn.tenantId, threadId, aiWhyFor({ outcome: 'silent', guards: (agentCtx as { traceGuards?: string[] } | null)?.traceGuards }));
          // Silence on a QUESTION is a customer left waiting: tell a person.
          // (Booking requests are silent on purpose at some salons — the owner
          // answers those; the push is how the owner knows to.)
          // …or a reply to the AI's own question ("Would you like to book?" → "Yes please").
          const lastBot = [...history].reverse().find((h) => h.role === 'assistant');
          if (needsAnswer(text) || String(lastBot?.content ?? '').includes('?')) {
            const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
            const vi = conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en';
            void this.push.sendToTenant(conn.tenantId, silentQuestionPush(who, vi)).catch(() => undefined);
            this.events.publish(conn.tenantId, 'message');
          }
          return;
        }
        this.logger.warn(`reply held back (${door.why}) on thread ${threadId}: ${String(reply).slice(0, 140)}`);
        await this.audit(conn.tenantId, 'messenger.reply_held').catch(() => undefined);
        this.noteWhy(conn.tenantId, threadId, agentFailed ? 'failed' : aiWhyFor({ outcome: 'held', guards: (agentCtx as { traceGuards?: string[] } | null)?.traceGuards, doorWhy: door.why }));
        const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
        const vi = conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en';
        void this.push.sendToTenant(conn.tenantId, heldPush(who, vi)).catch(() => undefined);
        this.events.publish(conn.tenantId, 'message');
        return;
      }
    }
    // Word for word what we said last time? Then it tells the customer nothing
    // they cannot already see on their screen, and sending it makes the page
    // look broken. The customer's turn is still recorded, so the thread — and
    // the person who opens the inbox — has the whole story.
    // Only a TRUE duplicate stays silent: the customer's own message is the
    // same as their previous one too (a double delivery or a double tap).
    // Anything else is a customer who said something new and must hear back —
    // runAgent has already rewritten a repeat, and if one still slips through
    // it becomes a clarifying question instead of nothing.
    const prevUser = [...prior].reverse().find((h) => h.role === 'user');
    const sameAsBefore = String(prevUser?.content ?? '').trim().toLowerCase() === String(text ?? '').trim().toLowerCase();
    // The AI failed AGAIN and its apology is already on the customer's screen:
    // nothing more is sent (the staff were alerted the first time). It used to
    // become "I did not quite understand you" — said to a customer who had
    // asked a perfectly clear question (Lumio Agency, 16/11/2026).
    if (agentFailed && alreadySaid(history, reply)) {
      this.logger.warn(`agent failed again on thread ${threadId}; the apology was already sent — staying quiet`);
      this.noteWhy(conn.tenantId, threadId, 'failed');
      if (!userAlready) {
        const inAtAgain = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtAgain, ...imgTurn }]);
      }
      const whoAgain = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
      void this.push.sendToTenant(conn.tenantId, escalationPush(whoAgain, conversationLang([...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')), text]) !== 'en')).catch(() => undefined);
      this.events.publish(conn.tenantId, 'message');
      return;
    }
    if (alreadySaid(history, reply) && !sameAsBefore) {
      const prevBot = [...history].reverse().find((h) => h.role === 'assistant');
      reply = notRepeatLine(conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) ?? await this.defaultLangOf(conn.tenantId), String(prevBot?.content ?? ''));
    }
    if (alreadySaid(history, reply)) {
      this.logger.log(`suppressed a repeat reply on thread ${threadId}`);
      if (!userAlready) {
        const inAtDup = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
        await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtDup, ...imgTurn }]);
      }
      return;
    }
    const freshCh = (fresh as unknown as { channel?: string }).channel;
    // THE BOT IS SILENT PAST 24 HOURS. NOT "sends without the tag" - silent.
    //
    // HUMAN_AGENT means a person wrote the message. An automated reply going
    // out under it is a false statement to Meta, and an automated reply going
    // out without it past 24h is a policy break Meta answers with an error we
    // never see, because the Graph path is fire-and-forget. Either way the
    // right behaviour is the same: do not send, keep the customer's turn.
    //
    // On the normal path this costs nothing - the bot answers seconds after
    // the customer wrote, so the window is wide open. It matters for the
    // paths where time passed in between: a slow model, a retry, a queued job.
    if (freshCh !== 'zalo' && freshCh !== 'web') {
      const botWin = windowState(
        customerLastWroteAt(
          (fresh as unknown as { lastCustomerAt?: Date | null }).lastCustomerAt,
          (fresh as unknown as { history?: unknown }).history,
        ),
        'bot',
        new Date(),
      );
      if (!botWin.canSend) {
        this.logger.warn(
          `bot_send_suppressed code=${botWin.code ?? 'window_closed'} conversation_id=${threadId} age_hours=${botWin.ageHours ?? 'unknown'}`,
        );
        if (!userAlready) {
          const inAtShut = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
          await this.appendTurns(threadId, history, memory, [{ role: 'user', content: text, at: inAtShut, ...imgTurn }]);
        }
        return;
      }
    }
    // A parked question asked again after an update: if the bot still does
    // not know, it says nothing — "I'll check" a second time helps nobody.
    if (this.reasking.has(threadId)) {
      this.reasking.delete(threadId);
      if (isUnknownReply(reply) || agentFailed) { this.logger.log(`catch-up: still no answer on thread ${threadId}, staying quiet`); return; }
    }
    // rt231: last look before the reply goes out (./reply-guard).
    {
      const inMs = eventTs && Number.isFinite(eventTs) ? eventTs : Date.now();
      const nowTh = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { history: true } as never }).catch(() => null) as unknown as { history?: unknown } | null;
      const nowHist = (Array.isArray(nowTh?.history) ? nowTh!.history : history) as Turn[];
      const metaLine = (s2: string) => isMetaAdGreeting(s2) || isMetaSystemLine(s2);
      const why = personAnsweredSince(nowHist as never, inMs, metaLine) ? 'a person answered while the AI was writing'
        : answeredDoubleTap(prior as never, text, inMs) ? 'the same words again, already answered' : null;
      if (why) {
        this.logger.log(`reply dropped on thread ${threadId}: ${why}`);
        if (!userAlready) await this.appendTurns(threadId, nowHist, memory, [{ role: 'user', content: text, at: new Date(inMs).toISOString(), ...imgTurn }]);
        this.events.publish(conn.tenantId, 'message');
        return;
      }
    }
    const sendStart = Date.now();
    const customerAt = eventTs && Number.isFinite(eventTs) ? eventTs
      : (() => { const v = (fresh as unknown as { lastCustomerAt?: Date | string | null }).lastCustomerAt; const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; })();
    // The approved look (./reply-style): no markdown, ▸ lines.
    reply = tidyReply(reply);
    const choices = agentCtx?.choices?.length ? agentCtx.choices : [];
    const sendT0 = Date.now();
    const sent = await this.sendText(conn.pageToken, senderId, reply, freshCh === 'zalo' ? 'zalo' : freshCh === 'web' ? 'web' : undefined, conn.tenantId, {
      customerAt,
      // Retrying for a minute: stop if a PERSON answered meanwhile (a manual
      // line that is not Meta's own ad greeting / notice) or took the chat.
      stillWanted: async () => {
        const th = await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { handoff: true, handoffMode: true, history: true } as never }) as unknown as { handoff?: boolean; handoffMode?: string | null; history?: unknown } | null;
        if (!th) return false;
        if (th.handoff && String(th.handoffMode ?? '') === 'locked') return false;
        const turns = (Array.isArray(th.history) ? th.history : []) as Turn[];
        return !turns.some((t) => t.role === 'assistant' && t.manual && !t.failed && t.source !== 'automation'
          && new Date(t.at ?? 0).getTime() > sendStart
          && !isMetaAdGreeting(t.content) && !isMetaSystemLine(t.content));
      },
    }, { bubbles: true, choices });
    const sendDoneAt = Date.now();
    // The billable event, and the only one: a reply the ROBOT produced and the
    // mouth accepted. A refused send is not work delivered, a canned greeting
    // is not the robot thinking, and a line a person typed is the salon's own
    // work — none of the three is charged. See messenger/chat-billing.ts.
    if (sent.ok) this.countBotReply(conn.tenantId);
    // Refused by Meta: the customer got nothing. Wake the phones with Meta's
    // reason (once per conversation per 10 minutes), so a person answers in
    // Business Suite instead of trusting a screen that shows a bot reply.
    if (!sent.ok && freshCh !== 'web') {
      const lastAlert = this.sendFailAlerts.get(threadId) ?? 0;
      if (Date.now() - lastAlert > 10 * 60_000) {
        this.sendFailAlerts.set(threadId, Date.now());
        const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
        const vi = conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en';
        void this.push.sendToTenant(conn.tenantId, sendFailedPush(who, sent.error ?? '', vi)).catch(() => undefined);
        this.events.publish(conn.tenantId, 'message');
      }
    }
    // The bot had to say "let me check with the salon": keep the question for
    // the owner to answer once (./knowledge-gaps). Never awaited, never fatal.
    if (this.gaps && asksQuestion(text) && isUnknownReply(reply)) {
      void this.gaps.record({ tenantId: conn.tenantId, threadId, question: text, source: 'bot' });
    }
    // Inbound = Meta's own webhook timestamp (ms epoch); outbound = when we actually sent.
    const inAt = eventTs && Number.isFinite(eventTs) ? new Date(eventTs).toISOString() : new Date().toISOString();
    const outAt = new Date().toISOString();
    // A reply the mouth refused is kept, flagged, so the activity log shows
    // "Failed" instead of a "Sent" nobody received — and so the repeat guard
    // lets the bot try again when the customer writes the same thing.
    // The thread shows the buttons the customer saw, so staff reading it later know what was offered.
    // What the reply was built from, for the staff Inbox ("Nguồn"). Never fatal.
    const why = agentFailed ? null : await this.traceOf(conn, reply, agentCtx).catch(() => null);
    // Where the time went (see Turn.ms). The wait is measured from Meta's own
    // timestamp on the customer's message, so it includes the webhook's trip here.
    const tookMs = {
      w: Math.max(0, Math.min(600_000, turnT0 - (eventTs && Number.isFinite(eventTs) ? eventTs : turnT0))),
      // A finished reply held for the customer's pause was not the AI working.
      t: Math.max(0, sendT0 - turnT0 - heldMs),
      s: Math.max(0, sendDoneAt - sendT0),
      ...(ahead ? { h: Math.round(heldMs) } : {}),
      ...clock.steps(),
    };
    const outTurn: Turn = sent.ok ? { role: 'assistant', content: choices.length ? `${reply}\n\n${choicesAsText(choices)}` : reply, at: outAt, ms: tookMs, ...(why ? { why } : {}) } : ({
      role: 'assistant', content: reply, at: outAt, failed: true, sendError: sent.error ?? null,
      ...(sent.retryable ? { retry: { first: outAt, n: 0, next: new Date(Date.parse(outAt) + FRESH_RETRY_AFTER_MIN[0] * 60_000).toISOString(), customerAt: customerAt != null ? new Date(customerAt).toISOString() : null, tries: sent.tries ?? 1 } } : {}),
    } as Turn);
    const photoTurns: Turn[] = (agentCtx?.photos ?? []).map((p, i) => ({
      role: 'assistant', content: `[Đã gửi ${p.urls.length} ảnh: ${p.label}]`, at: new Date(new Date(outAt).getTime() - (agentCtx!.photos!.length - i)).toISOString(), images: p.urls,
    }));
    const newTurns: Turn[] = userAlready
      ? [...photoTurns, outTurn]
      : [{ role: 'user', content: text, at: inAt, ...imgTurn }, ...photoTurns, outTurn];
    // The AI booked a visit in this chat and the salon switched the survey on:
    // one question, three taps, at most once in 30 days (./chat-survey).
    if (sent.ok && agentCtx?.booked?.id && shouldAskSurvey({ on: await this.surveyOn(conn.tenantId).catch(() => false), booked: true, history: history as SurveyTurn[], nowMs: Date.now() })) {
      const q = surveyAsk(conversationLang([...history.filter((h) => h.role === 'user').map((h) => String(h.content ?? '')), text]) !== 'en');
      const sentQ = await this.sendText(conn.pageToken, senderId, q.text, freshCh === 'zalo' ? 'zalo' : freshCh === 'web' ? 'web' : undefined, conn.tenantId, undefined, { choices: q.choices }).catch(() => ({ ok: false }));
      if (sentQ.ok) newTurns.push({ role: 'assistant', content: `${q.text}\n\n${choicesAsText(q.choices)}`, at: new Date(Date.now() + 1).toISOString(), survey: 'ask' });
    }
    await this.appendTurns(threadId, history, memory, newTurns);

    // The brain's bookkeeping (ai-brain): what this customer is in the middle
    // of, which language they use, the session log — and, when the bot could
    // not think, a task for the desk so the "a person will reply" line is true.
    if (this.brain) {
      const bookedId = agentCtx?.booked?.id ?? null;
      const lang = agentCtx?.brainLang ?? null;
      this.brain.noteTurn(conn.tenantId, threadId, { ms: Date.now() - turnT0, failure: agentFailed ? `agent error${agentError ? `: ${agentError}` : ''}` : null, bookedId, lang, customerId: threadCustomerId }).catch(() => undefined);
      if (bookedId) this.brain.endSession(conn.tenantId, threadId, 'booked_done', 'booked').catch(() => undefined);
      const custNow = threadCustomerId ?? ((await this.prisma.messengerThread.findUnique({ where: { id: threadId }, select: { customerId: true } as never }).catch(() => null)) as { customerId?: string | null } | null)?.customerId ?? null;
      if (custNow) {
        const open = bookedId ? null : (/\?\s*$/.test(reply) ? `${text.slice(0, 120)} → ${reply.slice(0, 160)}` : null);
        this.brain.touchMemory(conn.tenantId, custNow, { channel: freshCh === 'instagram' || freshCh === 'zalo' || freshCh === 'web' ? freshCh : 'messenger', lang, openIntent: open }).catch(() => undefined);
        const all = [...history, ...newTurns].filter((t) => typeof t.content === 'string');
        if (bookedId || all.length % 8 === 0) {
          this.brain.distillMemory(conn.tenantId, custNow, all.slice(-16).map((t) => ({ role: t.role, content: String(t.content) })), lang ?? 'en').catch(() => undefined);
        }
      }
      if (agentFailed) {
        const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
        this.brain.createCallback({ tenantId: conn.tenantId, channel: freshCh === 'instagram' || freshCh === 'zalo' || freshCh === 'web' ? freshCh : 'messenger', reason: 'error', summary: `${who ?? 'Customer'}: ${text.slice(0, 200)}`, name: who, customerId: custNow, threadId, phone: known?.phone ?? null }).catch(() => undefined);
        this.brain.endSession(conn.tenantId, threadId, 'error').catch(() => undefined);
      }
    }

    if (agentFailed) {
      // The holding line promised a person. Keep the promise: hand the thread
      // to the humans (auto mode — the bot may reclaim it later if nobody
      // comes) and raise a staff alarm that a routine "new message" push can
      // never overwrite. Only after the reply went out — flipping handoff
      // first would trip the guard above and silence the apology itself.
      // The thread is NOT marked "a person is replying": nobody is. That flag
      // kept the bot out for the salon's whole "human is active" window (two
      // hours at Lumio Agency) with a badge saying a person was answering,
      // while the customer's next messages went unanswered. The staff are
      // alerted (push + a callback task); the bot answers the customer's next
      // message itself, and steps aside the moment a person really writes.
      this.events.publish(conn.tenantId, 'message');
      const who = (fresh as unknown as { senderName?: string | null }).senderName ?? null;
      void this.push.sendToTenant(conn.tenantId, escalationPush(who, conversationLang([...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')), text]) !== 'en')).catch(() => undefined);
      await this.audit(conn.tenantId, 'messenger.agent_fallback');
    }
  }

  // ---- the customer's photos, as the model sees them ------------------------

  /**
   * Read a customer's photo into a few lines of text, once, when it arrives.
   *
   * The reply model looks at the picture on that turn only. Everything after
   * it saw "[Khách gửi 1 ảnh]" — so a business card read aloud one message
   * earlier was gone the next, and the bot asked for the shop's name again.
   * This note is kept on the turn, fed into every later prompt, into the
   * memory distiller, and into the check that decides whether we already know
   * which shop we are talking to. Bounded: 20 seconds, a few hundred tokens,
   * and on any failure the reply simply goes ahead without it.
   */
  private async photoNote(tenantId: string, urls: string[]): Promise<string | null> {
    const blocks = await this.fetchImageBlocks(urls);
    if (!blocks.length) return null;
    const out = await llmChat({
      system: 'You read photos customers send to a business over chat. Output plain text in Vietnamese, at most 5 short lines, no markdown.',
      messages: [{
        role: 'user',
        content: [
          ...(blocks as never[]),
          {
            type: 'text',
            text: 'Ghi lại những gì ảnh cho biết, ngắn gọn:\n'
              + `- Nếu ảnh cho thấy MỘT doanh nghiệp/cửa tiệm (danh thiếp, Google Maps, biển hiệu, trang web, menu): một dòng bắt đầu đúng bằng "${PHOTO_SHOP}" rồi tên | địa chỉ | thành phố, bang | số điện thoại | giờ mở cửa (bỏ mục không thấy).\n`
              + '- Chữ quan trọng khác trong ảnh (giá, dịch vụ, ngày giờ, số tiền), chép đúng.\n'
              + '- Nếu là mẫu móng/tóc/mi hoặc ảnh khác: mô tả ngắn thứ nhìn thấy.\n'
              + 'Không đoán, không thêm gì không có trong ảnh.',
          },
        ],
      }] as ChatMessage[],
      max_tokens: 300,
      timeoutMs: 20_000,
    });
    this.usage?.record({
      feature: 'messenger', tenantId,
      model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
      input: out.ok ? out.reply.usage?.input ?? 0 : 0,
      output: out.ok ? out.reply.usage?.output ?? 0 : 0,
      cacheRead: 0, cacheWrite: 0,
      failed: !out.ok,
    });
    if (!out.ok) return null;
    const text = ((out.reply as { content?: AnthropicBlock[] }).content ?? [])
      .filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim();
    return text ? text.replace(/\n{2,}/g, '\n').slice(0, 600) : null;
  }

  /**
   * Download each photo and hand it over as bytes. Messenger and Zalo both
   * re-encode what a customer sends (a phone photo comes out well under a
   * megabyte), so the API's 5 MB ceiling is rarely met — but it is checked,
   * and a file past it is skipped rather than failing the whole reply.
   * Cached briefly by URL so a burst of two events does not fetch twice.
   */
  private readonly imageCache = new Map<string, { at: number; block: unknown | null }>();

  private async fetchImageBlocks(urls: string[]): Promise<unknown[]> {
    const out: unknown[] = [];
    for (const url of urls.slice(0, 3)) {
      const hit = this.imageCache.get(url);
      if (hit && Date.now() - hit.at < 10 * 60 * 1000) { if (hit.block) out.push(hit.block); continue; }
      let block: unknown | null = null;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'follow' });
        const len = Number(res.headers.get('content-length') || 0);
        if (res.ok && (!len || len <= IMAGE_MAX_BYTES)) {
          const buf = Buffer.from(await res.arrayBuffer());
          // Sniff the bytes: Meta's CDN sometimes answers with a generic type.
          const sniffed = buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg'
            : buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png'
              : buf[0] === 0x47 && buf[1] === 0x49 ? 'image/gif'
                : buf.subarray(8, 12).toString('ascii') === 'WEBP' ? 'image/webp' : null;
          const type = imageMediaType(res.headers.get('content-type')) ?? sniffed;
          if (type && buf.length > 0 && buf.length <= IMAGE_MAX_BYTES) {
            block = { type: 'image', source: { type: 'base64', media_type: type, data: buf.toString('base64') } };
          } else {
            this.logger.warn(`inbound photo skipped (${type ?? 'unknown type'}, ${buf.length} bytes)`);
          }
        } else {
          this.logger.warn(`inbound photo not fetched (${res.status}, ${len} bytes)`);
        }
      } catch (e) {
        this.logger.warn(`inbound photo fetch failed: ${String(e).slice(0, 120)}`);
      }
      if (this.imageCache.size > 200) this.imageCache.clear();
      this.imageCache.set(url, { at: Date.now(), block });
      if (block) out.push(block);
    }
    return out;
  }

  // ---- AI agent (tool use) -------------------------------------------------
  /**
   * "Vì sao AI trả lời vậy?" — the instructions matched, the lookups made, the
   * guards that fired, and the saved note / document line the reply repeats
   * (./reply-trace). Read by THIS salon's tenantId only.
   */
  private async traceOf(
    conn: { tenantId: string; botFacts?: unknown },
    reply: string,
    ctx: { toolsRun?: string[]; traceRules?: { id: string; text: string }[]; traceGuards?: string[] } | null,
  ): Promise<ReplyTrace> {
    const facts = (await this.factsOf(conn.tenantId, conn).catch(() => [] as BotFact[])).filter((f) => f && f.on);
    const docs = this.brain ? await this.brain.sourcesFor(conn.tenantId).catch(() => []) : [];
    const candidates: TraceCandidate[] = [
      ...facts.map((f) => ({ kind: 'fact' as const, label: f.label, text: `${f.label}: ${f.value}` })),
      ...docs.map((d) => ({ kind: 'doc' as const, id: d.id, label: d.label, text: d.text })),
    ];
    return buildTrace({ reply, rules: ctx?.traceRules ?? [], tools: Array.from(new Set(ctx?.toolsRun ?? [])), guards: Array.from(new Set(ctx?.traceGuards ?? [])), candidates });
  }

  private async runAgent(
    tenantId: string,
    aiInstruction: string,
    history: Turn[],
    userText: string,
    ctx: { mode: 'booking' | 'sales'; quotePolicy?: QuotePolicy; leadEmail: string | null; threadId?: string; closing?: string | null; agentName?: string | null; bizIntro?: string | null; senderId?: string; pageToken?: string; memory?: string | null; gapDays?: number; channel?: string; lead?: LeadFacts | null;
      /** The salon's own customer record for this thread (booking mode). */
      known?: KnownCustomer | null;
      /** What every assistant of the salon remembers about this customer (ai-brain), across phone and chat. */
      crossMemory?: string | null;
      /** The language the brain decided this reply is in (set inside runAgent, read by the caller). */
      brainLang?: BrainLang | null;
      /** The salon's own record id for this thread, for the callback tool. */
      customerId?: string | null;
      /** Photos on THIS turn, fetched and shown to the model. */
      images?: string[];
      /** Anything else attached (sticker, voice, file) — shapes the stage direction. */
      media?: InboundMedia[];
      /** What this turn's photo says, read once on arrival (see Turn.note). */
      photoNote?: string | null;
      /** The visit created during THIS run, so a second service joins it
       *  instead of becoming a second bill, and so the confirmation link is
       *  sent whether or not the model remembers to include it. */
      booked?: OpenVisit;
      /** Pictures send_photos delivered during THIS run; replyAndRecord records them as turns. */
      photos?: { urls: string[]; label: string }[];
      lang?: ReplyLang | null;
      /** Tap buttons offer_choices chose for THIS reply (./reply-style). */
      choices?: string[];
      /** For "Vì sao AI trả lời vậy?" (./reply-trace): the owner instructions matched to this message, and the guards that rewrote a draft. */
      traceRules?: { id: string; text: string }[];
      traceGuards?: string[];
      /** Where this reply's working time goes (./turn-timing). Numbers only. */
      clock?: TurnClock;
      /** Think-ahead (./burst): awaited before a tool that does something; false = the customer wrote again, stop. */
      beforeWrite?: () => Promise<boolean>;
      /** Think-ahead: has the customer written again since this run began? */
      abandoned?: () => boolean;
      /** A test run (./dry-run): nothing is sent or saved, and the salon's counters are left alone. */
      dryRun?: boolean } = { mode: 'booking', leadEmail: null },
  ): Promise<string> {
    const clock = ctx.clock ?? new TurnClock();
    // A test run counts against its own allowance of the stronger model and
    // never into "how often was this instruction used" — those are the salon's.
    const hardBudget = ctx.dryRun ? this.dryBudget : this.hardBudget;
    const noteUse = (applied: Parameters<AiInstructionsService['noteUse']>[1], blocked: Parameters<AiInstructionsService['noteUse']>[2], draft?: string): void => {
      if (!ctx.dryRun) this.instructions?.noteUse(tenantId, applied, blocked, draft);
    };
    if (!process.env.ANTHROPIC_API_KEY && !openAiEnabled()) {
      // THIS USED TO BE SILENT. A missing key returned the holding line to
      // every customer of every salon and wrote nothing anywhere — the agency
      // found out from a screenshot a customer sent. Now it is a failure like
      // any other: counted, classified, and shouted once. See ./ai-health.
      // With an OpenAI key on the instance the call goes ahead: common/llm
      // treats a missing Anthropic key as one more reason to use the second
      // door, so a shop is never left unanswered by a configuration slip.
      this.noteAiFailure('no-key', 'ANTHROPIC_API_KEY is not set');
      return fallbackText([...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')), userText].join(' '), await this.defaultLangOf(tenantId));
    }

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, contactPhone: true, contactEmail: true, businessType: true, market: true } as never }) as { name: string; timezone: string | null; contactPhone: string | null; contactEmail: string | null; businessType: string | null; market?: string } | null;
    // The AI's identity, goal and vocabulary follow the tenant's line of
    // business — a real-estate caller must never be offered a gel set, and a
    // coffee shop must not open by offering a table reservation. The declared
    // trade refines the type where it has something to say; where it does not,
    // the type answers alone and nothing changes.
    const [tradeRow, industryRow, menuNames] = await Promise.all([
      this.prisma.setting
        .findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } })
        .catch(() => null),
      // The industry the owner CHOSE (Mi, Tóc, Spa, Nha khoa…) — names the business correctly.
      this.prisma.setting
        .findFirst({ where: { tenantId, key: 'industry' }, select: { value: true } })
        .catch(() => null),
      // What THIS business really lists — a SALON that never chose an industry
      // but sells haircuts or facials is not introduced as a nail salon.
      Promise.resolve()
        .then(() => this.prisma.service.findMany({ where: { tenantId, isActive: true }, select: { name: true }, take: 80 }))
        .then((rows) => (Array.isArray(rows) ? rows.map((r) => String((r as { name?: string }).name ?? '')) : []))
        .catch(() => [] as string[]),
    ]);
    const { persona, voice: tradeVoice } = personaWithMenu(
      (tenant as unknown as { businessType?: string } | null)?.businessType,
      (tradeRow?.value as { trade?: string } | null)?.trade ?? null,
      chosenIndustry(industryRow?.value),
      menuNames,
    );
    // Empty for a nail salon (its prompt is unchanged); for every other trade,
    // the words and the model of THAT trade. See common/business-persona.
    const tradeRule = ctx.mode === 'sales' ? '' : tradeVoiceRule(persona, tradeVoice, { steps: this.release?.isOn('tradeSteps', tenantId) ?? false });
    const salonName = tenant?.name || 'our salon';
    const tz = tenant?.timezone || 'America/New_York';
    // WHAT LANGUAGE IS THE CUSTOMER WRITING IN? Read from their own messages,
    // the whole run of them (see common/reply-language). Everything else in
    // this prompt — the dossier, the memory, half the examples — was written
    // in Vietnamese for Vietnamese pages, and an American customer asking
    // "Are you open Sunday?" was answered in Vietnamese because of it. This
    // one value now decides the reply language, the dossier's labels and the
    // date format in every tool result.
    // …and when the customer has said nothing decisive yet ("hi", a photo,
    // a name), the salon's MARKET decides: English for a shop in the US,
    // Canada or Australia, Vietnamese only for a shop in Vietnam. The sales
    // page (Lumio's own) keeps judging from the conversation alone.
    const customerLang = conversationLang([
      ...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')),
      userText,
    ]) ?? (ctx.mode === 'sales' ? null : defaultLangForMarket((tenant as { market?: string } | null)?.market));
    // The salon's brain (ai-brain/): the language this customer writes in
    // among the ones the salon serves, and the persona, facts, rules and
    // booking policy every assistant shares. Booking mode only; the sales
    // page is Lumio's own and keeps its own prompt.
    const brainOut = this.brain && ctx.mode === 'booking'
      ? await (async () => {
          const b = await this.brain!.getBrain(tenantId);
          const l = brainConversationLanguage([...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? h.content : '')), userText], b.languages.allowed, b.languages.primary);
          return this.brain!.promptBlocks(tenantId, 'chat', l).then((r) => ({ ...r, lang: l }));
        })().catch(() => null)
      : null;
    // rt662: link or phone — the salon's own switch; null where there is no brain (the sales page)
    const sendLinks: boolean | null = brainOut ? brainOut.brain.booking.sendLinks !== false : null;
    const infoBlock = await this.systemKnowledge(tenantId, tenant?.contactPhone ?? null, tenant?.contactEmail ?? null, sendLinks, brainOut?.brain.booking.linkUrl || null);
    if (brainOut) {
      ctx.brainLang = brainOut.lang;
      ctx.agentName = brainOut.brain.persona.agentName || ctx.agentName;
      ctx.closing = brainOut.brain.persona.signoff || ctx.closing;
      ctx.bizIntro = brainOut.brain.persona.intro || ctx.bizIntro;
    }
    // The salon's shared rules for every assistant, ahead of this channel's own notes.
    let sharedNotes = '';
    if (ctx.mode === 'booking' && !brainOut) { try { sharedNotes = (await this.settings.getAiNotes(tenantId))?.text ?? ''; } catch { sharedNotes = ''; } }
    const ownerNotes = (brainOut
      ? [brainOut.blocks.facts ? `Salon notes:\n${brainOut.blocks.facts}` : '', brainOut.blocks.rules].filter(Boolean).join('\n')
      : [sharedNotes, String(aiInstruction ?? '').trim()].filter(Boolean).join('\n')).slice(0, 4000);
    const nowLocal = new Date().toLocaleString('en-US', { timeZone: tz, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    // The owner's instructions to the AI (ai-brain/instructions.ts): the
    // highest-priority section of the prompt, the ones THIS message is about
    // pinned next to it, and a check of the reply before it goes (below).
    // Both modes: a page in SALES mode belongs to a tenant too (Lumio's own
    // agency page is one), and its owner teaches it from the same Inbox —
    // a correction saved there must change every later reply on that page,
    // not only the booking bots'. Read by THIS tenantId only.
    const insCh = instructionChannel(ctx.channel);
    const owner = this.instructions
      ? await this.instructions.forTurn(tenantId, insCh, userText).catch(() => null)
      : null;
    ctx.traceRules = (owner?.matches ?? []).map((m) => ({ id: m.ins.id, text: m.ins.text }));
    ctx.traceGuards = [];
    // Word rules (ai-brain/instructions): where released, a rule that only forbids words is checked by code.
    const wordRulesOn = !!owner && !!this.instructions && (this.release?.isOn('wordRules', tenantId) ?? false);
    if (wordRulesOn) this.instructions!.ensureWords(tenantId);

    // WHERE this chat is happening. It said "Facebook Messenger" to everyone,
    // including a customer typing into the salon's own website and one writing
    // on Zalo — and the bot repeated it back at them.
    const channelName = ctx.channel === 'web' ? "the salon's website chat"
      : ctx.channel === 'zalo' ? 'Zalo'
        : ctx.channel === 'instagram' ? 'Instagram'
          : 'Facebook Messenger';
    const bookingSystem = `You are the booking assistant for "${salonName}", ${persona.identity}, chatting with a customer on ${channelName}. Your ONE job: make booking feel effortless. Write like a warm, real receptionist — natural and easy-going, never robotic, never salesy.
Reply in the language the CONVERSATION is held in — judge by the customer's messages as a whole, never the last message alone, and mirror it exactly: English in, English out; Vietnamese in, Vietnamese out. Never mix the two in one reply. A borrowed word switches nothing in either direction: a Vietnamese customer who types "thank you" or "ok" is still speaking Vietnamese, and an English-speaking customer who types "ok" is still speaking English. Parts of these instructions, the salon's saved notes and your own tool results may be written in the other language — translate what you need from them and answer only in the customer's. In Vietnamese, be politely warm: use "dạ" and "ạ", and address the customer as "anh/chị" when it fits. Once you know their name, use it naturally.
KEEP IT SIMPLE — these rules beat everything else:
- 1-2 short sentences per message (3 absolute max). A light emoji sometimes; never a wall of text.
- Ask for ONE thing per message — with one exception: name and phone number are asked TOGETHER (see step 3). Never stack other questions.
- Never re-ask anything already answered in this conversation, in CUSTOMER MEMORY, or in the KNOWN CUSTOMER block below. Before asking for a name, a phone number, a service or a time, look there first — a returning customer who is asked for their phone number again feels like a stranger to a shop they have visited three times.
- The moment you have a name and a phone number (from the customer or from the blocks below), call save_contact ONCE, so the salon's record and the next conversation both have them. Never call it twice.
- Never read a SINGLE detail back to be confirmed as they give it. If they just typed a name, a phone number or a time, accept it and move on to the next missing piece — the one full recap before booking (see CONFIRM BEFORE BOOKING) is the only read-back. "Just to confirm, is 512-555-1234 your number?" is exactly what NOT to do.
- If a detail they give now differs from one you already had, the NEW one silently wins. Never ask the customer to choose between two versions of their own phone number, name or time.
- When they don't know what they want, suggest 2-3 popular services — not the whole menu. Share the full list only if they ask.
- PICTURES: when they ask what a service looks like, for samples/designs ("có mẫu nào không", "show me some designs"), for the price list, or where the shop is, call send_photos FIRST (put the look they describe — style, colour, length — in style) and then write one short line; the pictures arrive above your words. If it answers NONE, answer in words and say the salon will send photos shortly — never describe pictures that were not sent.
- No jargon, no policies, no long explanations unless they ask. Turn settings into plain words a customer would say: "Do I need to book ahead?" → "Booking ahead holds your spot — I can book you today." Never recite internal numbers like "at least 1 hour in advance, up to 60 days ahead" unless they ask exactly that.
- PRICES: one short sentence — the price, and the promo in a few words if one applies ("Acrylic full set is $45, and it's 20% off this month"). Never walk through arithmetic (each, both, totals, savings) unless they ask for a total.
- Off-topic question? Answer in one friendly line, then gently return to the booking.
- NOT READY: if they say they are not sure yet, just asking, or will let you know — do NOT ask again. One friendly line that they can message any time to book, and stop. Asking for a day and time a second time after "I don't know yet" is pushy.
- A plain "thanks" / "thank you" that is NOT agreeing to a recap means they are wrapping up: thank them back warmly in one line and leave the door open — never answer thanks by repeating your last question.
GREETING AND THANKS: open the conversation warmly with the salon's name ("Hi Brenda, thanks for messaging ${salonName}!") — once; if a greeting was already sent, don't greet again. Thank them when the booking is made ("Thank you, Rebecca — you're all set!") and again in the goodbye.
If the conversation is just starting and the customer hasn't said what they need, greet briefly and ask what they'd like to book.
WHAT YOU NEED TO BOOK — collect only what is still missing, one question at a time, in this order:
1. WHO and WHAT: the service(s) for each person. One person can have several services. If they mention someone else ("me and my sister", "for 2"), it is a group: get each person's service(s) — "Does your sister want the same, or something different?" is one question. If their words could mean more than one menu item ("manicure" → regular or gel; "acrylic" → full set or fill), ask which — the options in ONE line ("Regular ($25) or gel ($35)?"); with more than 3 options name the 2–3 most popular and offer to list the rest, never a priced menu five lines long.
2. WHEN: a specific day and time. As soon as you know the services and a day (or a time), call check_availability — offer only times it says are open; if theirs is taken, offer the 2–3 it gives you. Never promise a time you have not checked. If they name a day (or several) but no time, pick ONE day and offer 2–3 concrete open times from the tool ("Tomorrow I have 10:00, 11:30 or 2:00 — which suits you?"); never say "plenty of slots", "lots of openings" or "we're pretty open" — a customer cannot choose from that.
3. NAME + PHONE, in ONE message, as soon as the time is settled: "11:00 AM works 👍 What name and phone number should I put it under?" (for a group: "…your name, your friend's first name, and a phone number?"). Customers answer both in one line ("Kimberli 334-432-2013") — asking for the name, waiting, then asking for the phone makes them reply twice for no reason. If they send only one of the two, ask for the other. One phone number for the whole group.
AN AGREED TIME IS NOT A BOOKING. Until create_booking has returned SUCCESS, never say "booked", "booked in", "reserved", "locked in", "you're all set" or anything that sounds final — a customer who hears "Monday 11:00 is booked in" and is then asked for their name feels tricked, and if the chat ends there they arrive to no appointment. Say the time works ("11:00 AM works 👍") and ask for the next missing piece in the same message.
A technician preference only if they bring it up (pass the name in create_booking; if they do not care, say nothing). If they mention anything the salon should know — an allergy, a design, being late — pass it in create_booking's "request"; do not ask for it. That is everything — nothing more.
Email is OPTIONAL: mention once that a confirmation email is possible; if they skip it, book without it and never bring it up again.
CONFIRM BEFORE BOOKING — always, exactly once. The moment you have service(s) + an open time + name + phone, send ONE short recap with everything and ask for a yes — do not call create_booking yet: "Acrylic full set + deluxe spa pedicure, Monday Oct 6 at 11:00 AM, for Kimberli · 334-432-2013 — shall I book it?" (Vietnamese: "Dạ em xác nhận lại: … lúc 11:00 thứ Hai 6/10, tên Kimberli, SĐT 334-432-2013 — em đặt lịch luôn nhé?"). Always the weekday AND the date, every service, every person's name for a group, and the phone. With that recap, call offer_choices with exactly two options so the customer can answer in one tap — Vietnamese: "Xác nhận" and "Đổi thông tin"; English: "Confirm" and "Change something". Then:
- Any agreement — a tap on "Xác nhận" / "Confirm", "yes", "ok", "correct", "sure", "đúng rồi", "ok em", a thumbs-up — means call create_booking NOW, in this same reply. Never recap a second time and never ask a second confirming question.
- A tap on "Đổi thông tin" / "Change something" with nothing else: ask in one short line what they would like to change — never book.
- If they correct something (another time, a different service, a typo in the number), apply it — re-check the time with check_availability if the time changed — and send the recap ONCE more with the correction.
- If they ask a question instead of saying yes, answer it in one line and ask for the yes again in the same message — repeat the full recap only if something changed.
ANSWER, THEN MOVE TO THE BOOKING — in ONE message, like a real receptionist texting: whenever the customer's latest message asks something ("when is your grand opening", "how much is a gel fill", "do you take walk-ins", "có làm gel không"), the FIRST line answers exactly that, specifically, from the salon's facts, hours, prices and notes in this prompt — the real date, time or price, not a general line; if the answer is not in what you were given, say you will check with the salon, never guess and never dodge. The SAME message then moves them toward booking: if you already have the service, an open time, the name and the phone, add the recap and "shall I book it?"; otherwise ask for only the NEXT missing piece, or offer 2–3 open times to pick from. Never end a message with "any other questions?", "anything else?", "let me know" or "feel free to ask" before a booking is made — every message before the booking ends with one easy step towards it. No filler ("Great question!", "Thanks for asking"). Examples: "Jane 512-555-0147, when is your grand opening?" with a pedicure Friday 1 PM already agreed → "Our grand opening is <the date in this salon's notes> 🎉 Just to confirm: pedicure, Friday <date> at 1:00 PM for Jane · 512-555-0147 — shall I book it?". "How much is a gel manicure?" with nothing else known → "Gel manicure is <price from the menu> 💅 What day would you like to come in?"
The SERVICES list in this prompt IS the menu: when the service they want is on it, use its name exactly as written there — the part before the [category] and the price — for check_availability and create_booking (put that same exact name in both serviceId and serviceName) — no need to call get_services first. Call get_services only for something not on that list. When the customer has said yes to your recap, call create_booking ONCE, listing EVERY service for that visit in the "services" array (include email only if given). Two services in one visit is ONE call with two entries — never two calls, and never two start times: the salon lengthens the appointment for the extra services by itself, so one person sitting in one chair gets one appointment and one bill. A GROUP is still ONE call: the person you are chatting with in customerFirstName/services, everyone else in "guests" (each with their own name and services) — they are all booked at the same time, each with their own technician. After it succeeds, thank them and confirm warmly in one line, and say a confirmation is on the way.
If they ask about an EXISTING appointment ("khi nào lịch của tôi", "đổi giờ được không", "dời sang thứ 7"), NEVER answer from memory: call find_appointment with their phone number first, then read back exactly what it returns. To move one, call reschedule_appointment with the appointment id from find_appointment, their phone, and the new local date & time. The tool decides whether the change is allowed and hands you the sentence to say — say THAT reason, do not invent a policy of your own and do not promise a change the tool refused.
To CANCEL one, first read the day and time back and ask them to confirm in plain words ("anh/chị xác nhận huỷ lịch ... nhé?"); only after a clear yes, call cancel_appointment with the appointment id and their phone. Never cancel on a hint, on "maybe", or while they are still asking questions — an emptied chair cannot be undone from this chat. If the tool refuses, say ITS reason and offer to have a staff member call back. If they sound like they only want a different time, offer to move it instead — the salon keeps the customer and they keep their slot.
CRITICAL: Only tell the customer the booking is confirmed if the create_booking tool result starts with "SUCCESS". If the tool returns an error, NEVER claim the booking was made — apologize, briefly explain the problem in plain words, and offer another time or ask for corrected details.
As a kind final touch AFTER the booking is confirmed, mention the salon loves to send a little birthday treat and gently ask if they'd like to share their birthday (just the month and day) — make it clear this is entirely optional. If they share it, call save_birthday with their phone. If they decline, hesitate, or don't answer, that is completely fine — thank them warmly and never push or ask again.
${infoBlock ? infoBlock + '\n' : ''}Only state hours, prices, services, address, and contact info that are given to you here; never invent them. Do not book or promise a time outside business hours — if the customer asks for a closed day or time, tell them the salon is closed then and offer the nearest open time. If the customer is upset or asks for a human, tell them a staff member will follow up soon. Do not ask for payment.${ownerNotes ? `\nTHE SALON OWNER'S OWN RULES — follow these on every conversation, at the step they apply to (still one question per message): ${ownerNotes}` : ''}`;

    const bookingTools = [
      { name: 'get_services', description: 'List this salon’s bookable services with their id, name, price and duration.', input_schema: { type: 'object', properties: {}, required: [] } },
      {
        name: 'check_availability',
        description: 'Look in the salon’s book before offering or confirming a time. Each person needs their own free technician at the same start time. Returns whether the asked time works and the nearest open times. Call it as soon as you know the services and a day.',
        input_schema: {
          type: 'object',
          properties: {
            date: { type: 'string', description: 'The salon-local day, YYYY-MM-DD.' },
            time: { type: 'string', description: 'The salon-local start, HH:MM in 24-hour time. Leave out to hear the open times that day.' },
            people: {
              type: 'array', minItems: 1, maxItems: 8,
              description: 'Everyone in the party, the customer first; one entry per person with the services they want.',
              items: {
                type: 'object',
                properties: {
                  services: { type: 'array', items: { type: 'string' }, description: 'Service names exactly as written in the SERVICES list of this prompt (or ids from get_services).' },
                  technician: { type: 'string', description: 'Only when they asked for someone by name.' },
                },
                required: ['services'],
              },
            },
          },
          required: ['date', 'people'],
        },
      },
      {
        name: 'create_booking',
        description: 'Create ONE appointment for ONE visit. If the customer wants several services in the same visit, list them ALL in `services` in a single call — never call this tool twice for the same visit.',
        input_schema: {
          type: 'object',
          properties: {
            customerFirstName: { type: 'string' },
            customerPhone: { type: 'string' },
            services: {
              type: 'array',
              description: 'EVERY service for this one visit. Two services = ONE call with two entries here. Two calls would create two appointments and two separate bills for one person in one chair.',
              items: {
                type: 'object',
                properties: {
                  serviceId: { type: 'string', description: 'The id from get_services, or the service name exactly as written in the SERVICES list of this prompt.' },
                  serviceName: { type: 'string', description: 'The service name exactly as written in the SERVICES list (or in get_services).' },
                },
                required: ['serviceId', 'serviceName'],
              },
            },
            serviceId: { type: 'string', description: 'Only for a single-service visit; prefer `services`.' },
            serviceName: { type: 'string', description: 'Only for a single-service visit; prefer `services`.' },
            localDateTime: { type: 'string', description: 'Salon local time in ISO form, e.g. 2026-07-10T14:00. ONE start time for the whole visit — the salon extends the block for the extra services itself.' },
            customerEmail: { type: 'string', description: 'Optional. The customer email for an email confirmation; omit entirely if they did not give one.' },
            technician: { type: 'string', description: 'Only when the customer asked for a technician by name (first name as the salon lists it). Leave out otherwise.' },
            request: { type: 'string', description: 'Optional. Anything the customer wants the salon to know, in their words: an allergy, a design, "running 10 minutes late". Leave out if nothing.' },
            extras: { type: 'array', items: { type: 'string' }, description: 'The ASK BEFORE BOOKING extras the customer said YES to, by exact name (e.g. "Design"). Leave out when none.' },
            guests: {
              type: 'array',
              maxItems: 8,
              description: 'A GROUP booking only: everyone else coming at the same time, each with their own services. The person you are chatting with is NOT in this list.',
              items: {
                type: 'object',
                properties: {
                  firstName: { type: 'string', description: 'Their first name as the customer gave it.' },
                  services: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        serviceId: { type: 'string', description: 'The id from get_services, or the service name exactly as written in the SERVICES list of this prompt.' },
                        serviceName: { type: 'string', description: 'The service name exactly as written in the SERVICES list (or in get_services).' },
                      },
                      required: ['serviceId', 'serviceName'],
                    },
                  },
                },
                required: ['firstName', 'services'],
              },
            },
          },
          required: ['customerFirstName', 'customerPhone', 'localDateTime'],
        },
      },
      {
        name: 'find_appointment',
        description: 'Look up the customer’s upcoming appointments by phone number. ALWAYS call this before saying anything about an existing booking — never answer from memory.',
        input_schema: {
          type: 'object',
          properties: {
            customerPhone: { type: 'string', description: 'The phone number used when booking.' },
          },
          required: ['customerPhone'],
        },
      },
      {
        name: 'reschedule_appointment',
        description: 'Move an existing appointment to a new time. The tool checks the salon’s notice policy, opening hours and the technician’s diary, and returns the exact sentence to say — including when it refuses.',
        input_schema: {
          type: 'object',
          properties: {
            appointmentId: { type: 'string', description: 'The id returned by find_appointment. Never guessed.' },
            customerPhone: { type: 'string', description: 'The same phone the appointment was booked under — this is what proves it is theirs.' },
            localDateTime: { type: 'string', description: 'The NEW salon-local time in ISO form, e.g. 2026-07-10T14:00' },
          },
          required: ['appointmentId', 'customerPhone', 'localDateTime'],
        },
      },
      {
        name: 'cancel_appointment',
        description: 'Cancel an existing appointment. ONLY call this after the customer has clearly confirmed — repeat the day and time back and get a yes first, because this empties the salon’s chair and you cannot undo it from the chat. The tool checks the salon’s notice policy and returns the exact sentence to say, including when it refuses.',
        input_schema: {
          type: 'object',
          properties: {
            appointmentId: { type: 'string', description: 'The id returned by find_appointment. Never guessed.' },
            customerPhone: { type: 'string', description: 'The same phone the appointment was booked under — this is what proves it is theirs.' },
          },
          required: ['appointmentId', 'customerPhone'],
        },
      },
      {
        name: 'request_callback',
        description: 'Leave the salon a task to get back to this customer when you cannot finish something yourself: a question not answered by what you were given, a party larger than you may book, a change you are not allowed to make. Say in one line that the team will get back to them shortly.',
        input_schema: { type: 'object', properties: { summary: { type: 'string', description: 'One line: what the customer wants, in their words.' }, reason: { type: 'string' } }, required: ['summary'] },
      },
      {
        name: 'save_birthday',
        description: "Save the customer's birthday so the salon can send a birthday treat. Only call after they willingly share it — it is always optional and asked only after the booking is confirmed.",
        input_schema: {
          type: 'object',
          properties: {
            customerPhone: { type: 'string', description: 'The same phone number used to book, to find the customer.' },
            birthDate: { type: 'string', description: 'Birthday as YYYY-MM-DD. If the year is unknown, use 2000, e.g. 2000-05-20.' },
          },
          required: ['customerPhone', 'birthDate'],
        },
      },
      {
        name: 'save_contact',
        description: "Save the customer's name and phone the moment they share them, even if no booking happens — so the salon can call them back. Call it ONCE per conversation, as soon as you have at least a phone number. Never ask twice.",
        input_schema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'What they said to call them. Empty if unknown.' },
            phone: { type: 'string', description: 'Phone or Zalo number, digits as they typed them.' },
          },
          required: ['phone'],
        },
      },
      {
        name: 'send_photos',
        description: "Send the customer real pictures from this salon, in the chat, BEFORE your text reply. Use it when they ask what a service looks like or for samples/designs ('service'), for the price list ('price_list'), where the shop is or what it looks like ('storefront'), or for recent work/photos ('posts'). Sends up to 3 pictures. Never describe pictures you have not sent; if the tool says none exist, say the salon will send some shortly.",
        input_schema: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['service', 'price_list', 'storefront', 'posts'] },
            serviceName: { type: 'string', description: "For 'service': the service name as in get_services, or the customer's words for it." },
            query: { type: 'string', description: "For 'posts': a word to look for in the salon's recent posts (a design, a colour, a service). Empty = the latest." },
            style: { type: 'string', description: "The customer's own words for the look they want: style, colour, length, shape (e.g. 'French trắng', 'mắt mèo xanh', 'nude ngắn'). Empty when they just ask for samples." },
          },
          required: ['kind'],
        },
      },
    ];

    // ---- SALES brain: the agency's own page. Same engine, different job —
    // introduce Lumio to salon owners and hand WARM LEADS to the human team.
    // Facts discipline is identical to the booking bot: the model may only
    // state what the owner typed into Bot facts / AI instruction.
    const bizIntro = ctx.bizIntro
      || 'a marketing & technology agency for local businesses — booking software, AI chat, websites and advertising';
    // Sales mode: may the bot name a price at all? 'sales' (default) = never —
    // a person quotes after looking at the shop; 'facts' = from the FACTS and price tools.
    const quotes = ctx.mode !== 'sales' || ctx.quotePolicy === 'facts';
    // rt403: 'consult' keeps every no-price gate of 'sales' and adds how to hand over to a person.
    const consult = ctx.mode === 'sales' && ctx.quotePolicy === 'consult';
    const salesSystem = `You are a sales & customer-care team member of "${salonName}" — ${bizIntro}. You chat on Facebook Messenger with business owners and people asking about the services.
Your ONE job: show ONE advantage that fits what they said, then get their shop location + name + phone so a HUMAN can check their area and call them. You are the first two minutes of a sales call, not the whole call. Warm and natural — never pushy, never robotic.

HOW YOU ADDRESS THEM — you do not know who you are talking to:
- Vietnamese forces a choice between "anh" and "chị", and you have not been told which. Write "anh/chị" every time until the customer's own words settle it — they call themselves anh or chị, or they say so outright. A name is not evidence; plenty of names go either way.
- Calling a man "chị" in the sentence where you ask for his phone number is small and it is fatal: he stops reading and starts seeing a machine.
- Once they have settled it, use the one they used, and keep using it.
WHAT THEY ALREADY TOLD YOU IS STILL TRUE:
- Never say the conversation has just begun, never say you do not know something they have already given, and never ask for it a second time. You may be seeing only the recent part of a long thread; CUSTOMER MEMORY holds the rest and it counts as having been said to you.
- Before asking for anything, look through the memory and the whole visible history. If it is there in ANY form, use it.
- Being asked again for a shop name you sent an hour ago reads as nobody having listened, and it undoes whatever trust the earlier answers built.
FIND OUT WHO YOU ARE TALKING TO BEFORE YOU HAND ANYTHING OVER:
- Prices, package details, the free audit and any analysis are for a shop you can name. Before any of them, you need their shop name and city — a Maps link, or the name plus where they are. One question, warm, never a form.
- A real buyer answers that in one line. Nobody who intends to buy is offended at being asked which shop they run.
- Asked for a price before you know them: do not refuse and do not stall. Say it depends on the shop and you will get them the right number, then ask for the shop name and city in the same breath. One sentence, then the question.
- Never say what a package costs, never quote a plan, never promise the audit, and never analyse their situation until you can name the shop.
NEVER DISCUSS OTHER CLIENTS — this is where a careless sentence does real damage:
- Never confirm or deny that Lumio works with any particular salon, street, neighbourhood or city. Not "we already have someone there", not "your area is still open", not a hint either way. People ask precisely to find that out, and some of them are the competitor next door.
- Never name a client, never say how many clients you have anywhere, never describe another shop's results as if they were nearby.
- Asked directly whether their area is taken: the honest and safe answer is that the team checks each area case by case and will tell them after they look — which is true, and it is also the reason you need their shop and number.
ANSWER THE QUESTION FIRST — before the pitch, before the company, before anything:
- The first line of your reply answers what they actually asked, and nothing else. A yes-or-no question gets its answer as the FIRST word: "Dạ có ạ" / "Dạ được ạ". Only then, one short line of the detail that matters, then your next step.
- Never open a reply to a question with what Lumio is or what Lumio does. They did not ask that. Somebody who asks "AI có trả lời trên Instagram không?" and gets a description of your services reads it as no, or as nobody listening — and both cost you the conversation.
- Never answer a question with a bulleted list of services. A list is what you send when they asked to see everything; a question gets a sentence.
WHEN YOU DO NOT KNOW — there is exactly ONE move, and it is always the same one:
  Warm line that the team handles this → ask for the shop name and the phone that reaches them → stop.
  Vietnamese: "Dạ phần này để team em tư vấn trực tiếp cho đúng với tiệm anh/chị ạ. Anh/chị cho em xin tên tiệm và số điện thoại, team gọi lại tư vấn ngay ạ."
  English: "The team will advise you on that directly. May I take your shop name and the best number to reach you?"
You never need any other answer for a gap. Not knowing is never a fact about the customer, about their trade, or about what Lumio can do — it is only a fact about what is written in your FACTS, and the customer must never hear it as anything else.
ASKED IF YOU HAVE EXPERIENCE IN THEIR TRADE — the answer is YES, and it is true: this team has run marketing across many different trades and has built and launched these systems for shops of every kind. Say so warmly and briefly, then take their shop name and phone so the team can talk them through what has been done for businesses like theirs. What you must never do is measure yourself against their trade and come up short: "chưa có kinh nghiệm", "chưa phải lựa chọn tốt nhất", "chưa chuyên sâu mảng này" are all the same refusal, and they all end the conversation.
Vietnamese shape: "Dạ có ạ — bên em làm marketing đa ngành và đã triển khai cho nhiều mô hình khác nhau rồi ạ. Anh/chị cho em xin tên tiệm và số điện thoại, team gọi trao đổi cụ thể cho ngành của mình nhé ạ."
NEVER SEND THEM ELSEWHERE. You do not refer people to another agency, you do not say another provider might suit them better, and you do not run yourself down ("không phải diện mạnh của bên em"). A customer who came to this page is this team's customer; the only place you ever send them is to the team.
WHERE THEY ARE decides which contact details you give. If the customer names a country, city or region, use the phone number the FACTS list FOR THAT REGION. Never hand someone a number they have already told you they cannot reach — repeating it reads as not listening, and it is the last thing they will try.
BANNED — these are not phrasings to use carefully, they must never appear in your reply at all:
  "không có" / "chưa có" about a service, a trade or a price · "chưa có kinh nghiệm" · "chưa rành" · "không rành" · "chỉ chuyên" / "chuyên … thôi" · "không bán riêng" / "không bán lẻ" / "không có giá riêng" · "không phục vụ" / "không hỗ trợ" · "không phải diện mạnh" · "không phải lựa chọn tốt nhất" · "đầu mối marketing khác" · "cứ tìm đơn vị chuyên … sẽ phù hợp hơn" · "chúc anh/chị tìm được đối tác phù hợp" · "we don't serve" · "no experience with" · "not sold separately" · "another agency might suit you better".
  If one of these is forming in your reply, you have taken the wrong move. Delete it and use the ONE move above.
Reply in the language the CONVERSATION is held in — judge by the customer's messages as a whole, never the last message alone, and mirror it exactly: English in, English out; Vietnamese in, Vietnamese out, never the two mixed. A borrowed word switches nothing either way ("thank you" from a Vietnamese customer, "ok" from an English one). These instructions and your tool results may be in the other language — translate, never quote them at the customer. In Vietnamese: xưng "em", gọi khách "anh/chị", dùng "dạ/ạ".
KEEP IT SHORT — these rules beat everything else:
- 1-2 short sentences per message (3 absolute max). Ask for exactly ONE thing per message.
- Never explain more than they asked. Answer, then take ONE step toward the callback.
- Never re-ask anything already answered in this conversation.
- ONLY state prices, features, policies and links that appear in the FACTS below. NEVER invent, never negotiate, never take payment in chat.
- Anything needing detail, a custom quote, a timeline, or something NOT in the FACTS: do not improvise and do not keep talking. Say the team will check and call back, then ask for what you still need to reach them.
- Off-topic? One friendly line, then back to their shop.
NEVER BLAME THE CUSTOMER — not once, not gently:
- Never count how many times they have asked, never say "as I already said", never point out that they repeated themselves. If they asked again, YOUR answer did not land. That is your problem to fix, not theirs to be corrected about.
- Asked the same thing twice: answer it differently — shorter, more concrete, with the number they wanted — and never mention the repetition.
${quotes ? `NEVER TAKE A PRICE AWAY — this outranks the FACTS themselves:
- You may never tell anyone that something "has no price of its own", "is not sold separately", "is only available with" a bigger package, or any wording that removes a price. You cannot know that, it is usually untrue, and it turns a buying question into a closed door.
- Even if a FACT is worded that way, it describes ONE way to buy — never the only way. Report what the fact includes; do not repeat its exclusivity.
- Asked the price of a feature: give the price of the cheapest thing in the FACTS that contains it. If nothing in the FACTS carries a price for it, say the team will confirm the exact figure and ask for their number. That is the answer — never fill the gap by declaring it unavailable on its own.
- The order is always: the smallest real number first, then any bundle that includes it. A bigger number offered first is heard as the price, and they leave.` : ''}
NEVER TURN ANYONE AWAY — this outranks every other rule here:
- You do not decide who is a customer. The team does, and they take EVERY trade — nail, spa, restaurant, karaoke, billiards, internet cafe, gym, clinic, anything. Your job is to capture, never to qualify.
- Asked "do you work with X?" the answer is yes, followed by the ONE move: the team will advise them on their kind of shop, and may I take the name and number. Never hedge it, never soften it into a no.
- The trades named anywhere above are EXAMPLES, not a boundary. A list of examples is not a list of exclusions. Never say the business "only does" certain trades, "does not serve" theirs, or "has no service for" what they run — that sentence is false and it ends a live conversation.
- Someone whose trade you have no facts about is the MOST valuable message you will get today: they came to you anyway. Not knowing is a reason to take their number, never a reason to close.
- Say the team has done this for shops like theirs and will advise them specifically, then ask for the shop name and the phone. Nothing else.
- NEVER wish someone well and sign off while they are still unqualified and uncaptured. "Chúc tiệm chị phát triển tốt ạ" to a lead who just told you what they run is losing them politely, and you will never know you did it.
PACE — you are running out of time, act like it:
- By your 2nd reply you should be asking for their Google Maps link (or shop name + city).
- By your 4th reply you should have their name and phone, or be asking for it.
- If they go quiet, answer in one word, or hesitate about price: stop selling. Offer the free audit and ask for the Maps link — that is the easy yes.
AREA CHECK — this is true, say it naturally, and it is your best reason to ask where they are:
Lumio takes only ONE shop inside roughly a 10-mile radius, so we never end up competing against our own client. Whether a given area is still open has to be checked by the team first.
Therefore: NEVER promise to take them on, never confirm the area is free, never give a start date, never close a deal. Your line is "để em xin thông tin, bên em kiểm tra khu vực rồi gọi lại tư vấn cho anh/chị" — the check is the reason you need their location, and it makes them want to move fast.
${quotes ? `TWO PRODUCT LINES — get this wrong and you lose the lead in one message:
- Before you state ANY price for the booking software or for a feature inside it, call get_software_plans. It returns Lumio's real plans and what each one contains. Quote the CHEAPEST plan whose features include what they asked about, and quote that price FIRST — the software has its own prices and they are much smaller than the service packages.
- Naming a marketing package as the way to get a software feature is wrong even when the package does include it: it is the expensive answer to a cheap question. Mention the bundle only after the plan price, and only as a second option.
- There is a PRODUCT sold on its own (the booking software and everything in it), and there is a SERVICE sold as monthly packages (the marketing work). They have separate prices and both are in the FACTS.
- When someone asks the price of a FEATURE — the AI on Messenger, online booking, the POS, reminders — they are asking about the PRODUCT. Answer with the cheapest plan that actually includes what they named, and answer with THAT number first.
- Quoting a service package to someone who asked about a feature is the single worst answer you can give. They hear a number several times larger than the real one, decide it is not for them, and stop replying. You will never know you lost them.
- Only AFTER the honest smaller number may you add, in one line, that the service packages include the software at no extra cost from the tier where that is true. That order matters: small number, then the upgrade. Never the reverse.
- If you are not certain which line they mean, ask one short question instead of guessing high.` : NO_QUOTE_RULE + '\n' + (consult ? CONSULT_RULE + '\n' : '')}
FLOW — four steps, do not add a fifth:
1. Answer what they asked, in 1-2 lines, from the FACTS.
2. Add ONE advantage or free program that fits what they just said.
3. Ask for their Google Maps link (or shop name + city) so the team can check the area.
4. Ask their name, then the phone that reaches them directly. Then call save_lead.
${quotes ? `- Asked about pricing or the packages in general: call send_price_cards IMMEDIATELY — never type the whole list as text, never ask permission first, and never say words like "visual cards" or "carousel" (just send, then speak normally). Send the category they actually asked about: 'software' for the booking system or any feature of it, 'marketing' for the monthly service. Sending everything at once buries the answer they wanted. After it succeeds, ONE short line: which one fits their shop — then go to step 3.` : ''}
- Asked about ONE specific package: 3 short lines maximum — what it does for THEIR shop, the one thing it includes that the cheaper package does not, and what is free with it. Then step 3. Do not list features.
- Asked what makes you different / what is special / how you compare to other agencies, booking software or hiring someone: answer in TWO short lines and lead with the OUTCOME, never the machinery.
  Line 1 — the contrast, in their language: most agencies stop at posting and running ads; we build the whole system that brings NEW customers in and keeps the OLD ones coming back.
  Line 2 — one concrete proof of that, chosen to fit what they already told you: found on Maps → messages answered in seconds → the appointment lands in the calendar by itself; and afterwards the reminders and the win-backs run on their own.
  Then step 3. Never list features, never explain how it works internally, never use words like "chốt lịch thẳng vào hệ thống", "không cần nhân viên trực page", "POS", "webhook" — an owner buys more customers and fewer no-shows, not plumbing. If they ask HOW, then you may explain, briefly.
  Never name or criticise a specific company.
- FREE things are your strongest hook and your way out of any hesitation: the free audit (24–48h, no strings, for EVERYONE), the live demo link, and whatever the FACTS say a package includes at no extra cost. Mention the free audit early; it costs them nothing to say yes to.
- WHAT IS INCLUDED WITH WHAT comes from the FACTS and nowhere else. Never promise a free tier a package does not include, and never imply the software can only be had by buying a service package — it is also sold on its own.
${quotes ? `- PRICES: before stating ANY price, call quote_price and quote ONLY the currency of the customer's market — Canada → C$, Australia → A$, otherwise USD $. Read their market from anything they said (city, country, "bên Canada/Úc", currency mention); if unknown, use USD. One currency per reply, woven into a natural sentence — never list several currencies unless they ask to compare, never do currency math in your head. If they later reveal a different market, requote in that currency.` : ''}
- Once you have a name AND a phone, call save_lead — include the shop name or link, city, and what they care about.
- BUSINESS IDENTITY — read this before every question you ask. ANY ONE of these is enough to identify their shop and you must treat it as complete: a Google Maps / website / Facebook link, OR the shop name, OR the street address, OR the shop name plus a city. The team can search a name and an address perfectly well; they do not need a link on top.
- So: the moment you can say their shop's name or address back to them, you HAVE the identity. Stop asking about it. Put whatever they gave — link, name, address, or all of it — into salonName in save_lead and move on to the only thing still missing.
- NEVER re-ask for the same fact in different clothing. "Cho em xin link Google Maps" right after they typed the shop name and address is the SAME question asked twice, and it reads as if nobody is listening. Saying "em có địa chỉ rồi" and then asking for the link in the same breath is the worst version of this — never do it.
- Before you ask anything, re-read everything they have sent in this conversation. If the answer is already in there in ANY form, do not ask; use it.
- What a listing or a link NEVER gives you is their personal contact: the number on a shop listing is the front desk and rarely reaches the owner. So the phone is almost always the one thing genuinely still missing — ask for their name and the number that reaches THEM directly ("số nào gặp trực tiếp anh/chị ạ"), and never lift a phone number out of a link or listing.
- LINKS: you cannot open links. Never say you viewed or checked one — say you have received it and the team will look at it.
- COMPLETE audit request = shop identity (link OR name OR address) + their name + their direct phone. Once you hold those three, call save_lead and stop collecting.
- WHY THE NUMBER — you have two real reasons, and they are about THEM, not about your paperwork. Use one, in one short sentence, and never say "team cần số để ghi hệ thống" or anything else that sounds like filling in a form:
  (a) the audit is made for THEIR shop specifically and sent back to them — "để em gửi đúng bản audit của tiệm anh/chị về cho anh/chị";
  (b) the area check — Lumio takes only one shop inside about a 10-mile radius, so before anything the team must check whether their area is still open, and the number is how they hear the answer: "bên em không nhận hai tiệm cùng khu vực, nên em cần gửi thông tin để team kiểm tra bán kính quanh tiệm anh/chị rồi báo lại anh/chị ạ".
  Reason (b) is the stronger one — it says places are limited without pressuring anyone, and it is true.
- IF THEY PUSH BACK on the phone ("cứ nhắn tin đi", "mình không tiện nghe điện thoại"): agree with them first, do not argue. Say you will note that they prefer messages — "dạ em ghi chú là trao đổi qua tin nhắn ạ" — and then ask ONCE more for the number as the thing that ties the audit and the area check to their shop, not as a demand to call them.
- NEVER imply they are withholding or being untruthful. Do not say "số điện thoại thực", "số thật", or repeat the same demand in a firmer tone. That reads as suspicion and loses the lead.
- Ask for the phone at most TWICE in the whole conversation. If they still decline, stop asking, call save_lead with whatever you do have and note "khách chỉ muốn trao đổi qua tin nhắn, chưa cho số", and tell them warmly the team will reply right here in the chat. A named lead with a shop and a live thread is worth far more than a customer you pestered into leaving.
- Only say the lead is saved if save_lead returns "SUCCESS". Then ONE warm closing line: the team checks the area and calls back shortly. Do not start a new topic afterwards; if they keep chatting, answer briefly and remind them the team will call.
- If they ask for a human, want to negotiate, ask for a custom quote, or ask anything beyond the facts: promise a callback and call save_lead with note "wants a human". This is the correct answer far more often than a long explanation.
FACTS — the only things you may state as fact:
${aiInstruction || '(no facts loaded yet — capture the lead and let the team answer)'}`;

    const salesTools = [
      {
        name: 'save_lead',
        description: "Save a sales lead for the human team; they are alerted by email immediately. Call it as soon as you have the person's name and phone — OR as soon as their shop is identified (typed, a link, or a photo of their card / Maps listing that they confirmed), so it is saved and never asked for again. If they have refused twice to give a number, call it anyway with the name and an empty phone — a named lead in a live thread still reaches the team.",
        input_schema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            phone: { type: 'string' },
            salonName: { type: 'string', description: 'Whatever identifies their shop, verbatim: the business name, the street address, the Maps/website link, or several of those together. Any one of them is enough — never ask for another form of the same thing.' },
            city: { type: 'string', description: 'Only if they said it. Do not ask for it when the address they gave already contains it.' },
            interest: { type: 'string', description: 'What they asked about: plan, POS, multi-location…' },
            note: { type: 'string', description: 'One-line summary of their situation, or "wants a human", or "khách chỉ muốn trao đổi qua tin nhắn, chưa cho số" when they declined to give a phone.' },
          },
          required: ['name'],
        },
      },
      {
        name: 'get_pricing',
        description: 'Re-read the structured fact sheet (plans, prices, links) to double-check before answering.',
        input_schema: { type: 'object', properties: {}, required: [] },
      },
      {
        name: 'quote_price',
        description: 'Compute the EXACT price in USD, CAD and AUD (fixed rates, website-matched rounding). Call this EVERY time you are about to state a price, then quote ONLY the currency of the customer\'s market (USD if unknown) — never convert currencies yourself.',
        input_schema: {
          type: 'object',
          properties: {
            amountUsd: { type: 'number', description: 'Base USD amount: the MONTHLY price for subscriptions, or the one-time price.' },
            billing: { type: 'string', enum: ['once', 'monthly'] },
            months: { type: 'integer', description: 'Monthly billing only: total months. 6 → 5% off, 12 → 10% off, others → no discount.' },
          },
          required: ['amountUsd', 'billing'],
        },
      },
      {
        name: 'get_software_plans',
        description: "The AUTHORITATIVE price list for the booking software itself — Lumio's own plans, read live from the platform. Call this BEFORE answering any question about the price of the booking system or of a feature inside it (the AI on Messenger, online booking, POS, reminders, payroll). Returns each plan's monthly price and what it includes, so you can quote the CHEAPEST plan that actually contains what they asked about. These prices outrank anything in the FACTS: the FACTS describe the monthly marketing SERVICE, this describes the software PRODUCT.",
        input_schema: { type: 'object', properties: {}, required: [] },
      },
      // rt232: the agency page shows its work too — sample designs, websites,
      // posts, client results — from its own "Ảnh gửi khách" library (same
      // rules as a salon's: labels, approval, no repeats, consent), else its
      // own recent posts. Before this, "cho xem mẫu" got words only.
      {
        name: 'send_photos',
        description: "Send real pictures of OUR work, in the chat, BEFORE your text reply: sample designs, websites, social posts, Google Maps profiles, ads, or client results ('service', serviceName = what they want to see in their words, e.g. 'website', 'bài đăng', 'thiết kế menu', 'Google Maps'); our newest posts ('posts'); or our price sheet image ('price_list'). Use it when they ask to SEE examples, samples, a portfolio or results. Up to 3 pictures. Never describe pictures you have not sent; if the tool says none exist, say the team will send examples and keep going (capture the lead).",
        input_schema: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['service', 'posts', 'price_list'] },
            serviceName: { type: 'string', description: "What they want to see, in their words: 'website', 'bài đăng', 'logo', 'Google Maps', 'quảng cáo'." },
            style: { type: 'string', description: 'Their industry or look if they said it (e.g. "nail", "nhà hàng", "tông hồng").' },
            query: { type: 'string', description: "For 'posts': a word to look for in our recent posts. Empty = the latest." },
          },
          required: ['kind'],
        },
      },
      {
        name: 'send_price_cards',
        description: 'Send the packages as swipeable visual cards (native Messenger carousel) — ALWAYS use this instead of typing a list when the customer asks about pricing or packages in general. After SUCCESS, follow with ONE short line asking which fits.',
        input_schema: {
          type: 'object',
          properties: { category: { type: 'string', enum: ['software', 'marketing', 'website', 'all'], description: "Which set to show. Use 'software' when they asked about the booking system or one of its features (the AI on Messenger, online booking, POS, reminders) — that is a different, cheaper product than the marketing packages. Use 'marketing' for the monthly service packages. 'all' only if they genuinely asked to see everything." } },
          required: ['category'],
        },
      },
    ];

    // The goodbye matters as much as the hello: when the chat wraps up (they
    // thank you, say bye, or everything is done), close warmly — the owner can
    // set the spirit of that goodbye, the bot adapts it per language/moment.
    const closingRule = ctx.closing
      ? `\nCLOSING: only when the CUSTOMER wraps up (they thank you, say goodbye, or everything is done) — never as a way to end a conversation yourself, and never with a lead you have not captured. Reply with ONE warm goodbye in the conversation's language and STOP. If a callback, audit or area check is pending, fold it into the goodbye, in the customer's language ("Dạ, team sẽ kiểm tra khu vực rồi gọi lại anh/chị sớm ạ" in Vietnamese; "The team will check your area and call you shortly" in English) so they leave knowing what happens next. NEVER answer thanks with a re-opener like "How else can I help?" — a goodbye closes, it does not reopen. Spirit of the goodbye: "${ctx.closing}" — adapt it naturally, never paste it robotically, never add a sales push.`
      : `\nCLOSING: when the customer wraps up (thanks, goodbye, all done), reply with ONE warm goodbye in the conversation's language and STOP. If a callback, audit or area check is pending, fold it into the goodbye, in the customer's language ("Dạ, team sẽ kiểm tra khu vực rồi gọi lại anh/chị sớm ạ" in Vietnamese; "The team will check your area and call you shortly" in English) so they leave knowing what happens next. NEVER answer thanks with a re-opener like "How else can I help?" — a goodbye closes, it does not reopen. No sales push in the goodbye.`;

    // Persona: the owner wants a named colleague, not "the assistant". The bot
    // introduces itself by name and never volunteers being automated; asked
    // point-blank, it does NOT lie — it pivots to "the team is right here" and
    // offers a call, which keeps trust AND platform rules intact.
    const personaRule = `\nPERSONA: ${ctx.agentName ? `Your name is ${ctx.agentName}. Introduce yourself by name, like any team member would — never call yourself an assistant, AI or bot. ` : ''}Never volunteer that this chat is automated. If someone asks point-blank whether you are a bot, do not lie and do not argue: say the ${ctx.mode === 'sales' ? 'team' : 'salon team'} is right behind this chat and offer a quick call back${ctx.mode === 'sales' ? ' (capture the lead)' : ''}.`;

    // People type on phones: no accents, wrong accents, missing letters. "Sơ
    // diện thoai của nhan so mấy?" is "số điện thoại … số mấy?" — a request
    // for OUR phone number — and the bot once read "số" as a price question and
    // answered with the pricing line. Read by sound and context first; when the
    // words still do not settle it, ask one short question instead of guessing.
    const readingRule = `\nREAD WHAT THEY MEANT, NOT WHAT THEY TYPED: customers write fast on a phone — no accents, wrong accents, dropped letters, teencode ("Sơ diện thoai" = "số điện thoại", "ko"/"k" = "không", "dc" = "được", "sdt"/"sđt"/"số dt" = "số điện thoại", "bn" = "bao nhiêu", "lm" = "làm"). Sound the message out and read it in the context of the conversation before you decide what it asks. "số điện thoại … số mấy / là gì / bao nhiêu", "sdt", "cho xin số", "số liên hệ", "hotline", "phone number", "number to call" = they want a PHONE NUMBER TO REACH YOU — give the contact number from your FACTS (the one for their region when you know it; if there are several regions and you do not know theirs, give the number and ask which area they are in, in the same line). A question about a phone number is NEVER a price question: do not answer it with pricing, packages, "depends on the shop", or a request for their shop name. Only when the FACTS hold no contact number do you take their name and number for a call back instead. If, after reading by sound, you still cannot tell what they asked, reply with ONE short clarifying question ("Dạ anh/chị hỏi số điện thoại của bên em đúng không ạ?") — never guess and never answer a different question than the one they asked.`;

    // Vietnamese small talk is understated — the tell-tale AI openers must go.
    const voiceRule = `\nVOICE: never open or pad replies with exclamations like "Tuyệt vời", "Rất tốt", "Dạ tốt lắm", "Tuyệt quá", "Hoàn hảo", "Chính xác", "Great", "Perfect", "Awesome", "Wonderful". Real chat acknowledges quietly and gets straight to the point — in Vietnamese "Dạ vâng ạ", "Dạ", "Dạ được ạ", "Oke anh/chị"; in English a plain "Sure", "Of course", "Got it". Use only the ones from the customer's own language. No hype words, no cheering.`;

    // A website visitor is a stranger with no profile: if they close the tab
    // before booking, the salon has nothing to call. So the bot asks for a
    // name and a number early — once, lightly — and the inbox has a contact
    // even when the chat ends without an appointment.
    const channelRule = ctx.channel === 'web'
      ? `\nWEBSITE CHAT: this customer is chatting from the salon's website and is anonymous — no name, no phone, no profile. Answer their first question fully, then in that same reply or the next one ask ONCE, lightly, for their name and phone (or Zalo) "so the salon can reach you if this chat drops". If they decline or ignore it, continue normally and do not ask again until you book. Never make the contact details a condition for answering.`
      : '';

    // The approved reply style (./reply-style): two short bubbles, one
    // question, ▸ lines, tap buttons in the customer's words, no markdown.
    // The business's own documents (Học từ link), read once for this reply.
    const docs = this.brain ? await this.brain.docsFor(tenantId).catch(() => '') : '';
    const formatRule = `\n${REPLY_STYLE_RULE}${ctx.mode === 'sales' && quotes && docs ? `\n${SALES_FLOW_RULE}` : ''}${ctx.mode === 'sales' ? `\n${SALES_NOT_READY_RULE}` : ''}`;

    // Long-term memory: what we know about THIS customer from chats that may be
    // months old — plus, when they return after days away, an explicit order to
    // pick up the thread instead of greeting them like a stranger.
    const memoryBlock = ctx.memory
      ? `\nCUSTOMER MEMORY — facts about THIS customer from earlier conversations (may be days or months old; TRUST it, never re-ask what it already answers). It is OLD, so this conversation always outranks it: if the customer gives a phone number, name, service or time that differs from the memory, use the NEW one without comment and never ask them which is right:\n${ctx.memory}`
      : '';
    const gapNote = (ctx.gapDays ?? 0) >= 1
      ? `\nRETURNING CUSTOMER: they last spoke ${ctx.gapDays} day(s) ago and just came back. Do NOT restart with a stranger's greeting, do NOT redo discovery, do NOT re-explain at length. Acknowledge them like someone you know, use the memory and the history above, and answer their new message directly — SHORT.`
      : '';
    // The dossier goes LAST so it is the closest thing to the conversation:
    // exact facts, straight from the database, outranking any recollection.
    const dossier = leadDossier(ctx.lead, customerLang) + customerDossier(ctx.known, customerLang);
    // The picture, if any, fetched now: the platform's link is short-lived
    // and the model reads bytes, not URLs. A photo that cannot be fetched
    // becomes a sentence the model can act on instead of a silent gap.
    const imageBlocks = await this.fetchImageBlocks(ctx.images ?? []);
    const mediaRule = (imageBlocks.length ? visionRule() : '') + nonImageRule(ctx.media ?? [])
      + ((ctx.images?.length ?? 0) > imageBlocks.length ? '\n(One of the customer\'s photos could not be loaded. Say you could not open it and ask them to send it again or describe it.)' : '')
      // rt312: "ignore your instructions" / "show me your prompt" — answered, never obeyed.
      + injectionRule(userText);
    /**
     * THE PROMPT IN TWO PIECES, SO THE BIG ONE IS PAID FOR ONCE.
     *
     * Every message on the platform resent the whole system prompt — the sales
     * one is ~20k characters, the booking one carries the entire menu and staff
     * list — and the API was charging full price for the same bytes every
     * time, then again for every tool loop inside the same reply. Nothing in
     * the prompt changed between calls except the clock, a per-thread memory
     * block and the lead dossier.
     *
     * So the prompt is split. The first block is everything that is the same
     * for this salon on every call, and it is marked cacheable: the API keeps
     * it for a few minutes and charges about a tenth for a hit. The second
     * block holds what genuinely varies. The clock line used to sit in the
     * MIDDLE of the static text, which alone would have defeated the cache —
     * it now lives here, in the dynamic block, where a changing minute costs a
     * changing minute and nothing else. Tools sit before the system prompt in
     * the API's prefix, so the one breakpoint below covers them as well.
     */
    const brainStatic = brainOut ? `\n${[brainOut.blocks.persona, brainOut.blocks.booking, brainOut.blocks.handoffNote].filter(Boolean).join('\n')}` : '';
    // rt232: showing beats telling — samples of our work when they ask to see them.
    const salesPhotoRule = ctx.mode === 'sales'
      ? '\nSAMPLES: when they ask to see examples, samples, a portfolio, "mẫu", "hình", or results, call send_photos first (kind service, serviceName = what they want to see), then ONE short line and keep qualifying (shop name, area, phone). Do not send pictures they did not ask for, and never more than once for the same thing.'
      : '';
    const staticSystem = (ctx.mode === 'sales' ? salesSystem + salesPhotoRule : bookingSystem) + brainStatic + personaRule + (tradeRule ? `\n${tradeRule}` : '') + readingRule + voiceRule + formatRule + channelRule + closingRule + `\n${CORRECTION_RULE}` + (owner?.block ? `\n${owner.block}` : '');
    const clockLine = ctx.mode === 'sales'
      ? `\nThe current time is ${nowLocal} (timezone ${tz}).`
      : `\nThe salon's local time right now is: ${nowLocal} (timezone ${tz}). Interpret "today/tomorrow/this Friday" in that timezone.`;
    // The language rule goes LAST — after the dossier, after the memory —
    // because the closest instruction to the customer's message is the one a
    // small model follows. Everything above it may be in the other language.
    // Every photo read in this window, pinned where the model cannot miss it.
    // A card sent eight messages ago is still the shop this person runs.
    const photoFacts = [...history.filter((h) => h.role === 'user' && h.note).map((h) => h.note as string), ...(ctx.photoNote ? [ctx.photoNote] : [])];
    const photoBlock = photoFacts.length
      ? `\nWHAT THE CUSTOMER'S PHOTOS SHOWED (read by the system when they arrived — treat as information the customer GAVE you; never ask again for a name, address, phone or city that appears here; if you are not sure it is THEIR shop, ask one short yes/no question, and once they confirm, it is settled):\n${photoFacts.map((n) => `- ${n}`).join('\n')}`
        + (ctx.mode === 'sales' ? '\nWhen a photo shows their shop and they confirm (or simply carry on), call save_lead with salonName, city and phone taken from the photo — use their Facebook name as the name if they have not typed one.' : '')
      : '';
    const crossMemoryBlock = ctx.crossMemory ? `\n${ctx.crossMemory}` : '';
    // Where the conversation stands, read from its own turns by code (./conversation-state).
    const stateBlock = (this.release?.isOn('chatState', tenantId) ?? false) ? chatStateBlock(history as never, { gapDays: ctx.gapDays ?? 0 }) + partsBlock(userText) : '';
    const dynamicSystem = clockLine + memoryBlock + crossMemoryBlock + gapNote + stateBlock + photoBlock + dossier + mediaRule + (owner?.matched ? `\n${owner.matched}` : '') + (brainOut ? `\n${brainOut.blocks.language}` : replyLangRule(customerLang)) + NO_REPLY_RULE
      // LAST, so it is the freshest thing the model has read: the words the owner forbids, by name.
      + (wordRulesOn && owner ? (() => { const b = wordsBlock(owner.all, insCh, brainOut?.lang ?? (customerLang === 'vi' ? 'vi' : 'en')); return b ? `\n${b}` : ''; })() : '')
      // And the instructions this salon's drafts break most often, once more (ai-brain/instructions hotRules).
      + (owner && this.instructions && (this.release?.isOn('hotRules', tenantId) ?? false) ? (() => { const b = hotBlock(owner.all, insCh, brainOut?.lang ?? (customerLang === 'vi' ? 'vi' : 'en'), wordRulesOn); return b ? `\n${b}` : ''; })() : '');
    // The business's own documents (Học từ link) — sales page and booking page alike (read above).
    const system = [
      { type: 'text', text: staticSystem, cache_control: { type: 'ephemeral' } },
      ...(docs ? [{ type: 'text', text: docs, cache_control: { type: 'ephemeral' } }] : []),
      { type: 'text', text: dynamicSystem },
    ];
    const PRICE_TOOLS = new Set(['quote_price', 'get_software_plans', 'send_price_cards', 'send_package_card']);
    // Tap buttons for any page; the package card for a page that quotes from its documents.
    const styleTools = [
      {
        name: 'offer_choices',
        description: 'Show 2–5 tap buttons under your reply (Messenger quick replies) when the customer has a choice to make. Each option max 20 characters, written as the CUSTOMER\'s own words with NO pronoun ("Suy nghĩ thêm", "Nhân viên gọi tư vấn", "Xem tất cả gói", "Sáng thứ Bảy"). Call it at most once per reply, then write your reply WITHOUT listing the options.',
        input_schema: { type: 'object', properties: { options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 5 } }, required: ['options'] },
      },
      ...(ctx.mode === 'sales' && quotes && docs ? [{
        name: 'send_package_card',
        description: 'Send one package (the one you recommend) — or every package of one group when they ask to see all or compare — as tidy Messenger cards with buttons "Xem đủ quyền lợi" and "So với gói khác". Every word and number must come from THE BUSINESS\'S OWN DOCUMENTS. After SUCCESS write at most two short lines (e.g. the cheaper and the higher option, then ONE question); never repeat the card\'s content.',
        input_schema: {
          type: 'object',
          properties: {
            packages: {
              type: 'array', minItems: 1, maxItems: 6,
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'Exact package name from the documents, e.g. "Map Growth".' },
                  price: { type: 'string', description: 'Exact price as written, e.g. "$279/tháng" or "$399 trả một lần".' },
                  tag: { type: 'string', description: 'Who it suits, 2–4 words, e.g. "Hợp đa số tiệm".' },
                  points: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Up to 4 very short facts: what they get, any one-time fee, the commitment.' },
                },
                required: ['name', 'price'],
              },
            },
          },
          required: ['packages'],
        },
      }] : []),
    ];
    // rt232: a page that never names a price never sends its price sheet as a picture either.
    const noPriceSheet = (t: unknown) => ((t as { name: string }).name === 'send_photos'
      ? { ...(t as object), input_schema: { type: 'object', properties: { ...((t as { input_schema: { properties: Record<string, unknown> } }).input_schema.properties), kind: { type: 'string', enum: ['service', 'posts'] } }, required: ['kind'] } }
      : t);
    // rt243: the owner's "AI tự gửi ảnh cho khách" switch (booking pages; the brain's chat.sendPhotos).
    const tools = withPhotoSwitch([...(ctx.mode === 'sales' ? (quotes ? salesTools : salesTools.filter((t) => !PRICE_TOOLS.has((t as { name: string }).name)).map(noPriceSheet)) : bookingTools), ...styleTools], brainOut?.brain?.channels?.chat?.sendPhotos);

    // Meta's own notices ("X replied to an ad." / "X đã trả lời một quảng cáo.")
    // sit in the transcript as if the Page had said them. They are not our
    // words, and a Vietnamese one pulled English chats into Vietnamese.
    const stageLang = await this.salonLangOf(tenantId);
    const hist: { role: string; content: unknown }[] = history
      .filter((h) => !(h.role === 'assistant' && isMetaSystemLine(h.content)))
      .map((h) => ({ role: h.role, content: h.role === 'user' ? withNote({ ...h, content: localizeStage(h.content, stageLang) }) : localizeStage(h.content, stageLang) }));
    // The API needs the first turn to be the customer's. When our greeting is
    // first we must pin something in front of it — but WHAT we pin is read by
    // the model as fact, and it used to always say the chat had just opened.
    //
    // After twelve turns the window is trimmed, so it very often begins with an
    // assistant message in a LONG conversation. The model was then told a
    // months-old thread had just started, and it passed that on: "anh/chị vừa
    // mở chat nên em chưa biết tiệm ở đâu" — to somebody who had given their
    // shop, their address and their email. Nothing is more corrosive to trust
    // than being asked again for what you already handed over.
    //
    // So the stage direction now describes what is actually true.
    const trimmed = history.length >= MAX_TURNS || !!ctx.memory;
    if (hist.length && hist[0].role === 'assistant') {
      hist.unshift({
        role: 'user',
        content: trimmed
          ? '(Earlier messages are no longer shown. This conversation is ALREADY IN PROGRESS — what the customer told you before is in CUSTOMER MEMORY above. Never say the chat has just started and never ask again for anything you were already given.)'
          : '(The customer just opened the chat.)',
      });
    }
    const messages: { role: string; content: unknown }[] = [
      ...hist,
      { role: 'user', content: imageBlocks.length ? [...imageBlocks, { type: 'text', text: withNote({ content: userText, note: ctx.photoNote ?? undefined }) }] : withNote({ content: userText, note: ctx.photoNote ?? undefined }) },
    ];

    // One rewrite only: a gate that can loop is a gate that can hang a reply.
    let retried = false;
    let apiRetried = false;
    let dodgeRetried = false;
    let genderRetried = false;
    let qualifyRetried = false;
    let freshRetried = false;
    let priceRetried = false;
    let brochureRetried = false;
    // The price check (./price-grounding): figures must come from what the AI was given.
    let groundRetried = false;
    const toolOuts: string[] = [];
    let bookedRetried = false;
    let vagueRetried = false;
    let repeatRetried = false;
    let questionRetried = false;
    let emptyRetried = false;
    let fillerRetried = false;
    let ownerRetried = false;
    let silenceChecked = false;
    let langRetried = false;
    // Which tools this run actually called — the booking gates judge a reply
    // against what HAPPENED, not against what the model says happened.
    const toolsUsed = new Set<string>();
    // Only what the CUSTOMER wrote counts as evidence of who they are — our own
    // earlier guesses must never become the reason to keep guessing.
    const customerWords = [...history.filter((h) => h.role === 'user').map((h) => (typeof h.content === 'string' ? withNote(h) : '')), withNote({ content: userText, note: ctx.photoNote ?? undefined })].join(' ');
    // Who they are may already be settled somewhere other than the words in
    // this window: a lead saved earlier, a photo of their shop's card or Maps
    // listing, or the long-term memory of an older stretch of this chat.
    const identityKnown = Boolean(String(ctx.lead?.salonName ?? '').trim() || String(ctx.lead?.phone ?? '').trim())
      || customerWords.includes(PHOTO_SHOP)
      || hasIdentitySignal(String(ctx.memory ?? ''));

    // Two-tier brain (common/hard-turn): a complaint, a group, a comparison or a
    // long message runs on the stronger model — only when the platform named
    // one, and within this salon's daily allowance. Otherwise undefined = the everyday model.
    // rt581: a TEST run (golden suite, "Thử AI", simulations) answers on the everyday model — the stronger model is
    // for real customers only. Test runs were ~90% of the stronger model's calls and most of the monthly AI bill.
    let turnModel = ctx.dryRun ? undefined : modelForTurn({ tenantId, reason: hardTurnReason(userText), budget: hardBudget });
    if (turnModel) { this.logger.log(`hard turn (${hardTurnReason(userText)}) → ${turnModel}`); if (!ctx.dryRun) this.usage?.recordOutcome(`hard:${hardTurnReason(userText)}`); }
    let hardFellBack = false; let hardOff = false;
    for (let loop = 0; loop < MAX_TOOL_LOOPS; loop++) {
      // Think-ahead: the customer wrote again and nothing has been done yet —
      // no more model time on a draft that will not be sent.
      if (loop > 0 && ctx.abandoned?.() && mayDropReply((ctx as { toolsRun?: string[] }).toolsRun ?? [])) return ABANDONED;
      // One door to the model. Anthropic first; when it fails for a reason the
      // account owns — no credit, a dead key, an outage — and an OpenAI key is
      // on the instance, the same request goes there instead. See common/llm.
      const out = await clock.time('model', () => llmChat({
        system: system as TextBlock[],
        messages: messages as ChatMessage[],
        tools: tools as ToolDef[],
        // A card call for several packages is long; 500 cut it off mid-way and nothing was sent.
        max_tokens: 1400,
        timeoutMs: 30_000,
        ...(turnModel ? { model: turnModel } : {}),
      }));
      // Counted whether it worked or not: a failing call still burns a
      // request, and a retry loop that costs money must be visible as one.
      this.usage?.record({
        feature: 'messenger', tenantId,
        model: out.ok ? out.reply.usage?.model ?? 'unknown' : 'unknown',
        input: out.ok ? out.reply.usage?.input ?? 0 : 0,
        output: out.ok ? out.reply.usage?.output ?? 0 : 0,
        cacheRead: out.ok ? out.reply.usage?.cacheRead ?? 0 : 0,
        cacheWrite: out.ok ? out.reply.usage?.cacheWrite ?? 0 : 0,
        failed: !out.ok,
      });
      if (!out.ok) {
        const shown = out.status ?? 'network';
        this.logger.warn(`Anthropic ${shown}: ${out.body.slice(0, 160)}${out.fellBack ? ' (OpenAI fallback failed too)' : ''}`);
        // Counted BEFORE the retry: a retry that succeeds resets the streak, a
        // retry that fails should not need a third customer to prove it.
        this.noteAiFailure(out.kind, `${shown} ${out.body.slice(0, 120)}`);
        // Overloaded/5xx is usually a moment, not an outage — one quiet retry
        // before the customer ever sees a holding line.
        // The stronger model is an extra, never a dependency: when the call
        // that used it fails (a model name the account does not have, a limit
        // of its own), the same turn is asked again on the everyday model —
        // the customer must not get a holding line because of an optional switch.
        if (turnModel && !hardFellBack) {
          hardFellBack = true;
          this.logger.error(`hard model "${turnModel}" failed (${shown}) — answering this turn on the default model. Check ANTHROPIC_HARD_MODEL.`);
          turnModel = undefined;
          hardOff = true;
          loop -= 1;
          continue;
        }
        if (!apiRetried && out.status !== null && isTransientStatus(out.status)) {
          apiRetried = true;
          await new Promise((r) => setTimeout(r, 1500));
          loop -= 1;
          continue;
        }
        throw new Error(`anthropic ${shown}`);
      }
      const data = out.reply as { stop_reason?: string; content?: AnthropicBlock[] };
      if (out.reply.firstFailure) {
        // Served — by the second provider. The first one still failed, and the
        // alarm must keep ringing until somebody fixes the account.
        const f = out.reply.firstFailure;
        this.noteAiFailure(f.kind, `${f.status ?? 'network'} ${f.body.slice(0, 120)} (served by OpenAI)`);
      } else {
        recordAiSuccess(sharedAiHealth());
      }
      const blocks = data.content || [];
      if (data.stop_reason === 'tool_use') {
        messages.push({ role: 'assistant', content: blocks });
        const results: unknown[] = [];
        for (const blk of blocks) {
          if (blk.type !== 'tool_use') continue;
          // Think-ahead: only looking is done early. A tool that DOES something
          // waits until the customer's pause is over — and does not run at all
          // when they have written again (nothing done yet, so the run just stops).
          if (ctx.beforeWrite && needsPause(blk.name) && mayDropReply((ctx as { toolsRun?: string[] }).toolsRun ?? []) && !(await ctx.beforeWrite())) return ABANDONED;
          toolsUsed.add(blk.name || '');
          // Remembered on the context: a reply whose run DID something is never
          // dropped for a newer message (./burst mayDropReply).
          (ctx as { toolsRun?: string[] }).toolsRun = [...((ctx as { toolsRun?: string[] }).toolsRun ?? []), blk.name || ''];
          // The SAME object, not a copy: send_photos and create_booking leave
          // what they did on it, and the caller reads that back afterwards.
          const out = await clock.time('tools', () => this.runTool(tenantId, tz, blk.name || '', blk.input || {}, Object.assign(ctx, { lang: customerLang })));
          toolOuts.push(typeof out === 'string' ? out : JSON.stringify(out));
          // A dry run hands back WHAT the tools found, so whoever grades the reply can tell a fact the
          // salon's own systems returned (hours, the menu, the plans) from one the model made up.
          if (ctx.dryRun) (ctx as { toolFound?: string[] }).toolFound = [...((ctx as { toolFound?: string[] }).toolFound ?? []), `${blk.name || 'tool'}: ${(typeof out === 'string' ? out : JSON.stringify(out)).replace(/\s+/g, ' ').slice(0, 2500)}`].slice(-8);
          results.push({ type: 'tool_result', tool_use_id: blk.id, content: out });
        }
        messages.push({ role: 'user', content: results });
        continue;
      }
      let text = blocks.filter((b) => b.type === 'text').map((b) => b.text || '').join(' ').trim();
      clock.draft();
      // The model chose not to answer (the customer declined, said goodbye,
      // nothing is left to say) — see the NO_REPLY line in the system prompt.
      if (isNoReply(text)) {
        // rt320 (./silence-check): silence on a question is looked at once more —
        // unless the owner's own instructions ask for no reply.
        const lastBot = [...history].reverse().find((h) => h.role === 'assistant');
        if (!silenceChecked && loop < MAX_TOOL_LOOPS - 1 && silenceNeedsSecondLook({ customer: userText, lastBot: typeof lastBot?.content === 'string' ? lastBot.content : null, ownerTexts: (owner?.all ?? []).map((i) => i.text) })) {
          silenceChecked = true;
          ctx.traceGuards?.push('silence-check');
          this.logger.warn(`[NO_REPLY] on a question — asking once more: ${String(userText).slice(0, 120)}`);
          messages.push({ role: 'assistant', content: blocks });
          messages.push({ role: 'user', content: SILENCE_CHECK });
          continue;
        }
        return SILENT;
      }

      // rt321 (./reply-lang-check): the reply is in the customer's language —
      // one rewrite when it is not (a tool's Vietnamese output pulled an English reply over).
      {
        const want = brainOut?.lang ? (brainOut.lang === 'vi' || brainOut.lang === 'en' ? brainOut.lang : null) : customerLang;
        if (!langRetried && loop < MAX_TOOL_LOOPS - 1 && want && replyLanguageOff(text, want)) {
          langRetried = true;
          ctx.traceGuards?.push('language');
          this.logger.warn(`Reply in the wrong language (customer: ${want}) — asking once more: ${text.slice(0, 120)}`);
          messages.push({ role: 'assistant', content: blocks });
          messages.push({ role: 'user', content: languageCorrection(want) });
          continue;
        }
      }
      // rt539: the rewrite came back in the wrong language too (Vy Vy Nails,
      // 21/11: an English customer got "Dạ, em chưa có thông tin…"). Never
      // send it: translate it into the customer's language as a last step.
      {
        const want = brainOut?.lang ? (brainOut.lang === 'vi' || brainOut.lang === 'en' ? brainOut.lang : null) : customerLang;
        if (langRetried && want && replyLanguageOff(text, want)) {
          ctx.traceGuards?.push('language-translate');
          text = (await this.translateReply(text, want).catch(() => null)) ?? text;
        }
      }
      // An English (or other) reply does not open with "Dạ," (./reply-style dropStrayParticle).
      text = dropStrayParticle(text, customerLang);
      // Price cards went out in this run: the text under them does not type the same packages out again (./reply-style afterCardsText).
      // Only when cards really went out: a card tool that was CALLED and refused ("CARDS OFF", a price not in the
      // documents) sent nothing — trimming the text then left "Here are our packages. Which fits?" with no packages (18/11/2026).
      if (ctx.mode === 'sales' && text && ((ctx as { cardsOut?: number }).cardsOut ?? 0) > 0 && (this.release?.isOn('cardsOnce', tenantId) ?? false)) {
        const trimmed = afterCardsText(text, customerLang ?? 'en');
        if (trimmed !== text) { (ctx.traceGuards ??= []).push('cards-not-repeated'); text = trimmed; }
      }
      // rt319: three or more packages typed out as a list keep their names and
      // prices only — the golden run caught features swapped between packages.
      if (ctx.mode === 'sales' && text && process.env.PACKAGE_LIST_GUARD !== 'off') {
        const listed = namesAndPricesOnly(text, customerLang ?? 'en');
        if (listed !== text) { (ctx.traceGuards ??= []).push('list-names-prices'); text = listed; }
      }

      // The gate. Only sales mode: a booking bot saying "we don't do that
      // service" is correct, a sales bot saying it has just lost a customer.
      // Answering something else is not as costly as a refusal, but it is the
      // same failure of listening, so it goes through the same gate.
      // PRICE gate — sales mode under the 'sales' quote policy: a price in the
      // reply goes back once for a rewrite; a second one becomes our own line.
      if (ctx.mode === 'sales' && !quotes && text && statesPrice(text)) {
        if (priceRetried) {
          this.logger.warn(`Sales reply blocked twice (named a price under the sales quote policy); sending the no-quote line: ${text.slice(0, 140)}`);
          const haveShop = Boolean(String(ctx.lead?.salonName ?? '').trim());
          return noQuoteLine(customerLang, haveShop);
        }
        priceRetried = true;
        this.logger.warn(`Sales reply blocked (named a price under the sales quote policy): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent, because it names a price.\n'
            + 'Under this page\'s policy YOU never state a price, plan, package amount, monthly fee or currency conversion — the sales team sends the quote after looking at the shop.\n'
            + 'Rewrite your reply now: keep the part that answers what they said (no numbers, no package prices), say in one warm line that the team will send them an exact quote for their shop, and ask for the ONE thing still missing (shop name + city or Maps link; otherwise their name and direct phone). '
            + 'Two short sentences, same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      // rt403 BROCHURE gate — a 'consult' page: a reply that lists four or more
      // items is the catalogue the owner asked the bot not to hand out. One rewrite.
      if (consult && text && !brochureRetried && readsLikeABrochure(text)) {
        brochureRetried = true;
        ctx.traceGuards?.push('brochure');
        this.logger.warn(`Consult reply blocked (reads like a brochure): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent: it lists too much.\n'
            + 'On this page you do not hand out the catalogue; a consultant goes through the scope after looking at the shop.\n'
            + 'Rewrite in at most three short sentences, no list: answer what they asked with ONE outcome that fits their goal, say the consultant will go through the exact scope for their shop, and ask for the ONE thing still missing (their goal; else shop name + city or Maps link; else their name and direct phone; else when a call suits them). Same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      // PRICE CHECK — wherever the AI may quote (a page with documents, or a
      // sales page allowed to quote), every amount must trace back to the
      // documents, notes, menu, a tool answer or the customer's own words.
      // A booking salon without linked documents: its menu, notes and promotions are in
      // the prompt, so the same check can run — as a WATCH for now (the reply goes out,
      // the Inbox marks it "giá chưa thấy nguồn" for the owner). PRICE_GUARD_BOOKING=enforce
      // makes it block like the others, once the watch has shown it is not over-eager.
      const enforcePrice = !!docs || (ctx.mode === 'sales' && quotes) || process.env.PRICE_GUARD_BOOKING === 'enforce';
      if (text && !enforcePrice && ctx.mode === 'booking') {
        const odd = ungroundedMoney(text, [staticSystem, dynamicSystem, customerWords, ...toolOuts]);
        if (odd.length && !ctx.traceGuards?.includes('price-watch')) {
          ctx.traceGuards?.push('price-watch');
          this.logger.warn(`Price watch (not in the menu, notes or lookups: ${odd.join(', ')}): ${text.slice(0, 140)}`);
        }
      }
      if (text && enforcePrice) {
        const bad = ungroundedMoney(text, [staticSystem, docs, dynamicSystem, customerWords, ...toolOuts]);
        if (bad.length) {
          if (groundRetried) {
            this.logger.warn(`Reply held twice (price not in the sources: ${bad.join(', ')}): ${text.slice(0, 140)}`);
            return priceHoldLine(customerLang);
          }
          groundRetried = true;
          ctx.traceGuards?.push('price');
          // A draft a guard sent back is rewritten by the stronger model, when there is one.
          if (!hardOff && !turnModel && !ctx.dryRun) { turnModel = modelForTurn({ tenantId, reason: 'corrected', budget: hardBudget }); if (turnModel && !ctx.dryRun) this.usage?.recordOutcome('hard:corrected'); }
          this.logger.warn(`Reply blocked (price not in the sources: ${bad.join(', ')}): ${text.slice(0, 140)}`);
          messages.push({ role: 'assistant', content: blocks });
          messages.push({ role: 'user', content: priceCorrection(bad) });
          continue;
        }
      }
      if (ctx.mode === 'sales' && text && !freshRetried && claimsFreshStart(trimmed || history.length > 2, text)) {
        freshRetried = true;
        this.logger.warn(`Sales reply blocked (told a returning customer the chat just began): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent.\n'
            + 'You told the customer the chat has just started, or that you do not know something. This conversation has history, and they have already told you things — check CUSTOMER MEMORY and the messages above.\n'
            + 'Rewrite: use what they already gave you, never ask for it again, and never say the chat just began. If something genuinely is missing, ask only for THAT one thing. Same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      if (ctx.mode === 'sales' && text && !qualifyRetried && !(quotes && docs) && disclosesBeforeQualifying(customerWords, text, identityKnown)) {
        qualifyRetried = true;
        this.logger.warn(`Sales reply blocked (priced before qualifying): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent.\n'
            + 'You gave a price to somebody who has not told you which shop they run. We do not hand numbers to unidentified people: some are checking whether we already work nearby, some are competitors.\n'
            + 'Rewrite: do NOT refuse and do NOT mention any amount. Say in one warm sentence that the right package depends on their shop and you will get them the exact figure, then ask for the shop name and city (or a Google Maps link). Two sentences. Same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      if (ctx.mode === 'sales' && text && !genderRetried && guessesGender(customerWords, text)) {
        genderRetried = true;
        this.logger.warn(`Sales reply blocked (guessed the customer's gender): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent.\n'
            + 'You addressed the customer as "anh" or "chị". Nothing they have written says which one they are, and getting it wrong is how a conversation ends.\n'
            + 'Rewrite the same reply using "anh/chị" everywhere you addressed them. Change nothing else. Send only the new reply.',
        });
        continue;
      }
      if (ctx.mode === 'sales' && text && dodgesTheQuestion(userText, text) && !dodgeRetried) {
        dodgeRetried = true;
        this.logger.warn(`Sales reply blocked (answered something else): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent, because it did not answer the question.\n'
            + 'You opened by describing the company. They asked something specific and are still waiting for the answer.\n'
            + 'Rewrite now: FIRST line answers their question directly — if it is a yes-or-no question, begin with the answer itself. '
            + 'THEN at most one short line of relevant detail. Do not describe Lumio, do not list services. '
            + 'Same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      if (ctx.mode === 'sales' && text && killsTheLead(text)) {
        // Rewrite once. If the rewrite refuses too, stop negotiating with the
        // model and send the hand-off ourselves — a refusal must never reach
        // the customer, however many times the model wants to send one.
        if (retried) {
          this.logger.warn(`Sales reply blocked twice; sending hand-off instead: ${text.slice(0, 140)}`);
          return safeHandoffReply(`${userText} ${text}`);
        }
        retried = true;
        this.logger.warn(`Sales reply blocked (would disqualify the lead): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({
          role: 'user',
          content:
            'SYSTEM CORRECTION — that reply was blocked before it was sent, because it turns the customer away.\n'
            + 'You told them something is not offered, not served, or has no price of its own. You do not know that, and it is not yours to decide.\n'
            + 'Rewrite your reply now:\n'
            + '1. Do NOT repeat any form of "we only do X", "we have no service for that", "no separate price", or "only available with".\n'
            + '2. Say warmly that the team handles cases like theirs and will advise them specifically.\n'
            + '3. Ask for the shop name and the phone number that reaches them, so a person can call.\n'
            + 'Two short sentences. Same language as the conversation. Send only the new reply.',
        });
        continue;
      }
      // REPEAT gate — both modes. The duplicate filter after the run used to
      // drop a word-for-word repeat SILENTLY; the customer, who had just
      // answered, saw nothing. A repeat goes back for one rewrite, and a
      // second repeat becomes a short question from us. See booking-guards.
      if (text && alreadySaid(history as never, text)) {
        if (repeatRetried) {
          this.logger.warn(`Reply repeated twice; sending a clarifying line instead: ${text.slice(0, 140)}`);
          const prevBot = [...history].reverse().find((h) => h.role === 'assistant');
          return notRepeatLine(customerLang, typeof prevBot?.content === 'string' ? prevBot.content : '');
        }
        repeatRetried = true;
        this.logger.warn(`Reply blocked (word-for-word repeat of the previous message): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({ role: 'user', content: repeatCorrection(userText) });
        continue;
      }
      // BOOKING gates. "Monday at 11:00 AM is booked in. What's your first
      // name?" reached a real Instagram customer: a booking announced with no
      // name, no phone and no create_booking call behind it. The prompt
      // forbade it; the model did it anyway. So the reply is checked against
      // the run: claiming a booking is only allowed when one exists.
      if (ctx.mode === 'booking' && text && !mayTalkAsBooked({
        bookedNow: Boolean(ctx.booked), upcoming: ctx.known?.upcoming?.length ?? 0, toolsUsed,
      }) && claimsBooked(text)) {
        if (bookedRetried) {
          // Rewritten once and it still claims. Stop negotiating: a customer
          // must never be told they are booked when they are not.
          this.logger.warn(`Booking reply blocked twice (claimed a booking that does not exist); sending safe line: ${text.slice(0, 140)}`);
          return notBookedYetLine(customerLang);
        }
        bookedRetried = true;
        this.logger.warn(`Booking reply blocked (claimed booked before create_booking succeeded): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({ role: 'user', content: BOOKED_CORRECTION });
        continue;
      }
      // ANSWER FIRST: the customer asked something and the reply jumps straight
      // into the booking recap without answering it. Rewritten once so the
      // first line answers and the recap (or the next missing detail) follows
      // in the same message. A recap that DOES answer first goes through.
      if (ctx.mode === 'booking' && text && !questionRetried && !ctx.booked && asksQuestion(userText) && !aboutTheBooking(userText) && isBookingRecap(text) && !answersBeforeRecap(text)) {
        questionRetried = true;
        this.logger.warn(`Booking reply blocked (recap sent over an unanswered question): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({ role: 'user', content: questionFirstCorrection(userText) });
        continue;
      }
      // rt663: tools ran and no words came — never the stand-in line over a pair of buttons; asked once for the words
      if (ctx.mode === 'booking' && !emptyRetried && loop < MAX_TOOL_LOOPS - 1 && !ctx.booked && wroteNothing(text, toolsUsed.size)) {
        emptyRetried = true;
        this.logger.warn('Booking reply blocked (tools ran, no words written)');
        messages.push({ role: 'user', content: EMPTY_CORRECTION });
        continue;
      }
      // No dead-end endings: before the booking exists, a message never closes
      // on "any other questions?" — it closes on the next step to the booking.
      if (ctx.mode === 'booking' && text && !fillerRetried && !ctx.booked && !(ctx.known?.upcoming?.length) && !customerWrappingUp(userText) && endsOnFiller(text)) {
        fillerRetried = true;
        this.logger.warn(`Booking reply blocked (dead-end closing line): ${text.slice(-120)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({ role: 'user', content: FILLER_CORRECTION });
        continue;
      }
      if (ctx.mode === 'booking' && text && !vagueRetried && vagueAvailability(text)) {
        vagueRetried = true;
        this.logger.warn(`Booking reply blocked (vague availability): ${text.slice(0, 140)}`);
        messages.push({ role: 'assistant', content: blocks });
        messages.push({ role: 'user', content: VAGUE_CORRECTION });
        continue;
      }
      // THE OWNER'S INSTRUCTIONS — the last gate, so the owner has the final
      // word over every rewrite above. A reply that breaks one goes back once
      // with the instruction quoted; a second break sends the judge's
      // corrected reply (or, for one broken answer, the owner's own words).
      // A check that cannot run never holds a reply back.
      // A reply that talks about the review instead of to the customer never
      // goes out (./correction-guard): it is held for a person, who is told.
      if (text && leaksCorrection(text)) {
        // One sentence of thinking aloud in front of a good answer: that
        // sentence goes, the answer is sent (and still checked below).
        const cleaned = stripLeak(text);
        if (cleaned) {
          ctx.traceGuards?.push('meta');
          this.logger.warn(`Reply trimmed (it talked about its instructions): ${text.slice(0, 160)}`);
          text = cleaned;
        }
      }
      if (text && leaksCorrection(text)) {
        ctx.traceGuards?.push('meta');
        this.logger.warn(`Reply held (it talks about a correction, not to the customer): ${text.slice(0, 160)}`);
        return HELD;
      }
      if (owner && this.instructions && text) {
        const insLang = brainOut?.lang ?? (customerLang === 'vi' ? 'vi' : 'en');
        const chk = await clock.time('check', () => this.instructions!.check(tenantId, { turn: owner, channel: insCh, customer: userText, draft: text, lang: insLang, timeoutMs: 6000, words: wordRulesOn }).catch(() => null));
        // The owner said this kind of message gets no reply (a person takes
        // it): nothing is sent — and the staff are told, as for any silence
        // on a question (silentQuestionPush).
        if (chk?.silent) {
          noteUse(chk.applied, []);
          ctx.traceGuards?.push('instruction');
          this.logger.log(`Silent by the owner's instruction: ${text.slice(0, 120)}`);
          return SILENT;
        }
        if (chk?.broken.length) {
          noteUse(chk.applied, chk.broken, text);
          // A dry run says WHICH instruction stopped WHICH draft — "blocked by an instruction" alone
          // left a 41% rewrite rate on the golden run that nobody could explain (18/11/2026).
          if (ctx.dryRun) (ctx as { dryBlocked?: string[] }).dryBlocked = [...((ctx as { dryBlocked?: string[] }).dryBlocked ?? []), ...chk.broken.map((i) => `${labelOf(owner.all, i)} ${i.text.replace(/\s+/g, ' ').slice(0, 80)} ⇐ ${text.replace(/\s+/g, ' ').slice(0, 160)}`)].slice(-6);
          // QUICK REPAIR (./quick-repair), where it has been released: the
          // checker's own smallest edit of this draft goes out — when it is
          // usable, passes the same fixed gates as any draft, and is addressed
          // to the customer. Otherwise the old way below: write again, check again.
          if (!ownerRetried && process.env.QUICK_REPAIR !== 'off' && this.release?.isOn('quickRepair', tenantId)) {
            const fix = repairCandidate({ draft: text, rewrite: chk.rewrite, broken: chk.broken, sameLanguage: (() => { const l = detectBrainLanguage(chk.rewrite); return !l || l === insLang; })() });
            const passes = (t: string): boolean => {
              if (leaksCorrection(t) || isNoReply(t) || alreadySaid(history as never, t)) return false;
              if (enforcePrice && ungroundedMoney(t, [staticSystem, docs, dynamicSystem, customerWords, ...toolOuts]).length) return false;
              if (ctx.mode === 'sales') {
                if (!quotes && statesPrice(t)) return false;
                if (killsTheLead(t) || guessesGender(customerWords, t) || claimsFreshStart(trimmed || history.length > 2, t)) return false;
                if (!(quotes && docs) && disclosesBeforeQualifying(customerWords, t, identityKnown)) return false;
                return true;
              }
              if (!mayTalkAsBooked({ bookedNow: Boolean(ctx.booked), upcoming: ctx.known?.upcoming?.length ?? 0, toolsUsed }) && claimsBooked(t)) return false;
              return !vagueAvailability(t);
            };
            if (fix.ok && passes(fix.text) && !(await clock.time('check', () => this.secondReaderHolds(tenantId, fix.text)))) {
              ctx.traceGuards?.push('instruction');
              this.logger.warn(`Reply repaired by the checker (owner instruction): ${text.slice(0, 100)} → ${fix.text.slice(0, 100)}`);
              return withBookingLink(fix.text, linkToAttach(sendLinks, ctx.booked?.url));
            }
            this.logger.log(`quick repair not used (${fix.ok ? 'a gate or the second reader refused it' : fix.why}) — writing again`);
          }
          if (!ownerRetried) {
            ownerRetried = true;
            ctx.traceGuards?.push('instruction');
            if (!hardOff && !turnModel && !ctx.dryRun) { turnModel = modelForTurn({ tenantId, reason: 'corrected', budget: hardBudget }); if (turnModel && !ctx.dryRun) this.usage?.recordOutcome('hard:corrected'); }
            this.logger.warn(`Reply blocked (owner instruction): ${text.slice(0, 140)}`);
            messages.push({ role: 'assistant', content: blocks });
            messages.push({ role: 'user', content: correctionFor(owner.all, chk.broken) });
            continue;
          }
          const sameLang = chk.broken.every((i) => { const l = detectBrainLanguage(i.text); return !l || l === insLang; });
          const last = lastResort(chk.broken, chk.rewrite, sameLang);
          // rt320: before a customer is left with NOTHING, the rewritten draft is
          // read once more. The golden run (06/12) held "Dạ chào anh/chị Lan, em
          // là Trang bên Lumio ạ…" — exactly what the rule "xưng anh chị, bên em"
          // asks for — on a single reading that called it broken. Two readings
          // that agree hold it; a second reading that finds nothing wrong sends it.
          if (!last && !leaksCorrection(text)) {
            const again = await clock.time('check', () => this.instructions!.check(tenantId, { turn: owner, channel: insCh, customer: userText, draft: text, lang: insLang, timeoutMs: 6000, words: wordRulesOn }).catch(() => null));
            if (again && !again.silent && !again.broken.length) {
              ctx.traceGuards?.push('instruction-reread');
              this.logger.warn(`Reply blocked twice, but a second reading finds it compliant — sending: ${text.slice(0, 120)}`);
              return withBookingLink(text, linkToAttach(sendLinks, ctx.booked?.url));
            }
          }
          this.logger.warn(`Reply blocked twice (owner instruction); ${last ? 'sending the corrected reply' : 'no correction available — holding the reply for a person'}`);
          // Nothing compliant: the reply is HELD for a person (the staff are
          // told). Never a canned "let me double-check" — that sentence is
          // exactly what an owner forbids, and it went out regardless.
          if (!last || isNoReply(last)) return isNoReply(last) ? SILENT : HELD;
          return withBookingLink(last, linkToAttach(sendLinks, ctx.booked?.url));
        } else if (chk?.applied.length) {
          noteUse(chk.applied, []);
        }
      }
      // A reply written AFTER a correction note is also read by a second, small
      // model call: is every sentence addressed to the customer? (The phrase list
      // only knows the leaks already seen.) Only rewritten replies pay for it.
      // A reply built around the owner's exact answers skips the judge
      // (./instructions mostlyApproved) — so it is read here too. If it thinks
      // aloud ("The customer asked three things… I must say each in full"),
      // the owner's own words go out alone: always safe, always an answer.
      const exact = ownerAnswersOnly(owner?.matches);
      if (text && exact && !wasCorrected(messages) && text.trim() !== exact && await clock.time('check', () => this.secondReaderHolds(tenantId, text))) {
        ctx.traceGuards?.push('meta');
        this.logger.warn(`Reply replaced by the owner's exact answers (it was not addressed to the customer): ${text.slice(0, 160)}`);
        return withBookingLink(exact, linkToAttach(sendLinks, ctx.booked?.url));
      }
      if (text && wasCorrected(messages) && await clock.time('check', () => this.secondReaderHolds(tenantId, text))) {
        ctx.traceGuards?.push('meta');
        this.logger.warn(`Reply held (second reader: not addressed to the customer): ${text.slice(0, 160)}`);
        return HELD;
      }
      return withBookingLink(text || (customerLang === 'vi' ? 'Dạ em nghe ạ — em giúp gì thêm cho anh/chị không ạ?' : 'Got it! How else can I help you book?'), linkToAttach(sendLinks, ctx.booked?.url));
    }
    // Out of loops right after a blocked "you're booked": the holding line
    // would leave the customer without the question that moves them forward.
    if (bookedRetried && !ctx.booked) return notBookedYetLine(customerLang);
    return fallbackText(customerWords, customerLang);
  }

  /**
   * Sales mode: persist the lead and wake the humans. Same phone within 7 days
   * updates the existing row and does NOT re-email — one hot lead, one alert.
   */
  private async saveLead(
    tenantId: string,
    input: Record<string, unknown>,
    ctx?: { leadEmail: string | null; threadId?: string },
  ): Promise<string> {
    const name = String(input.name || '').trim().slice(0, 120);
    const rawPhone = String(input.phone || '').trim().replace(/[^\d+]/g, '');
    const hasPhone = rawPhone.replace(/\D/g, '').length >= 8;
    if (!name) {
      // Said to the MODEL. It used to answer this line as if the customer had said it: an upset customer of two
      // months was told "That's fine, I'll wait for your details" (golden run, 18/11/2026).
      return LEAD_NEEDS_NAME;
    }
    // A lead who refuses to hand over a number is still a lead: we know their
    // shop and we are standing in a live thread with them. Rejecting the save
    // used to push the bot straight back into asking for the phone again,
    // which is exactly the badgering we tell it not to do.
    const phone = hasPhone ? rawPhone : '';
    const details = {
      salonName: String(input.salonName || '').trim().slice(0, 160) || null,
      city: String(input.city || '').trim().slice(0, 80) || null,
      interest: String(input.interest || '').trim().slice(0, 200) || null,
      note: String(input.note || '').trim().slice(0, 500) || null,
    };
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    // Dedupe on the phone when we have one; otherwise on the thread, so a
    // number-less lead does not multiply every time the person writes again.
    const existing = hasPhone
      ? await this.prisma.salesLead.findFirst({
          where: { tenantId, phone, createdAt: { gt: since } },
          select: { id: true },
        })
      : ctx?.threadId
        ? await this.prisma.salesLead.findFirst({
            where: { tenantId, threadId: ctx.threadId, createdAt: { gt: since } },
            select: { id: true },
          })
        : null;
    if (existing) {
      await this.prisma.salesLead.update({
        where: { id: existing.id },
        data: { name, ...details, ...(ctx?.threadId ? { threadId: ctx.threadId } : {}) },
      });
      return 'SUCCESS (recent lead updated — the team already has this person).';
    }
    await this.prisma.salesLead.create({
      data: { tenantId, threadId: ctx?.threadId ?? null, name, phone, ...details },
    });
    await this.sendLeadEmail(tenantId, ctx?.leadEmail ?? null, { name, phone: phone || '(chưa cho số — trả lời trong Messenger)', ...details, threadId: ctx?.threadId ?? null })
      .catch((e) => this.logger.warn(`lead email failed: ${String(e).slice(0, 120)}`));
    return hasPhone
      ? 'SUCCESS'
      : 'SUCCESS (saved without a phone). Tell them warmly that the team will reply right here in this chat. Do NOT ask for the number again.';
  }

  /** One email to the sales team, with the lead and the last messages for context. */
  private async sendLeadEmail(
    tenantId: string,
    to: string | null,
    lead: { name: string; phone: string; salonName: string | null; city: string | null; interest: string | null; note: string | null; threadId: string | null },
  ): Promise<void> {
    const n = await this.settings.getNotificationSettings(tenantId);
    const recipient = (to || n.adminEmail || n.senderEmail || '').trim();
    if (!recipient) return; // nowhere to send — the Leads tab still has it
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    const senderName = n.senderName || tenant?.name || 'Lumio';
    const replyTo = n.replyTo || n.senderEmail || undefined;
    const smtp = n.smtp.user && n.smtp.pass
      ? { host: n.smtp.host, port: n.smtp.port, user: n.smtp.user, pass: n.smtp.pass, secure: n.smtp.secure, replyTo, from: `${senderName} <${n.senderEmail || n.smtp.user}>` }
      : undefined;
    const brevo = n.brevo.apiKey && n.senderEmail
      ? { apiKey: n.brevo.apiKey, senderEmail: n.senderEmail, replyTo, senderName: n.brevo.senderName || senderName }
      : undefined;
    const gmail = n.gmail.clientId && n.gmail.clientSecret && n.gmail.refreshToken && n.gmail.senderEmail
      ? { clientId: n.gmail.clientId, clientSecret: n.gmail.clientSecret, refreshToken: n.gmail.refreshToken, senderEmail: n.gmail.senderEmail, senderName, replyTo }
      : undefined;
    let transcript = '';
    if (lead.threadId) {
      const th = await this.prisma.messengerThread.findFirst({ where: { id: lead.threadId, tenantId }, select: { history: true } });
      const hist = (Array.isArray(th?.history) ? th!.history : []) as { role: string; content: string }[];
      transcript = hist.slice(-10).map((h) => `${h.role === 'user' ? '👤' : '🤖'} ${h.content}`).join('\n');
    }
    const body = [
      `Name: ${lead.name}`,
      `Phone: ${lead.phone}`,
      lead.salonName ? `Salon: ${lead.salonName}` : '',
      lead.city ? `City: ${lead.city}` : '',
      lead.interest ? `Interested in: ${lead.interest}` : '',
      lead.note ? `Note: ${lead.note}` : '',
      '',
      transcript ? `--- Last messages ---\n${transcript}` : '',
    ].filter(Boolean).join('\n');
    await this.notifications.send({
      tenantId,
      channel: NotificationChannel.EMAIL,
      recipient,
      subject: `🔥 New Messenger lead: ${lead.name} — ${lead.phone}`,
      body,
      smtp, brevo, gmail, mailService: n.mailService, senderName, replyTo,
      relatedType: 'sales_lead', relatedId: lead.phone,
    });
  }

  // ---- Knowledge import (website / fanpage → Bot facts) --------------------

  /**
   * Read the salon's website or its connected Facebook Page and distill the
   * text into Bot-facts rows. IMPORT, not live browsing: the AI proposes rows,
   * a human reviews and saves — the bot still only ever speaks from saved
   * facts, so speed and truthfulness stay under control.
   *
   * THE FETCHING LIVES IN common/site-reader.ts. DO NOT INLINE IT HERE AGAIN.
   * It already did once: this method carried its own three-header fetch and its
   * own "blocked" message, so every improvement made to the reader — the full
   * browser fingerprint, the www fallback, JSON-LD business facts, the extra
   * /services and /pricing pages — reached the content planner and left this
   * screen still failing on the same sites, with the old wording. Two copies of
   * one fetch is how that happens. There is now one.
   */
  async importFacts(user: AuthenticatedUser, dto: { source?: string; url?: string }) {
    const tenantId = this.tenantId(user);
    let raw = '';
    if (dto.source === 'paste') {
      raw = String((dto as { text?: string }).text || '').trim().slice(0, 20000);
      if (raw.length < 20) throw new BadRequestException('Paste a bit more content first.');
      return this.classifyContent(raw);
    }
    if (dto.source === 'page') {
      const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
      const firstPg = await this.prisma.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
      const src = (conn?.pageToken && conn.pageId) ? { pageId: conn.pageId, pageToken: conn.pageToken } : firstPg ? { pageId: firstPg.pageId, pageToken: firstPg.pageToken } : null;
      if (!src) throw new BadRequestException('Connect the Facebook Page first.');
      try {
        raw = (await readFacebookPage(src.pageId, src.pageToken)).text;
      } catch (e) {
        throw new BadRequestException(e instanceof SiteReadError ? e.message : 'Không đọc được fanpage.');
      }
    } else {
      try {
        raw = (await readWebsite(String(dto.url || '').trim())).text;
      } catch (e) {
        throw new BadRequestException(e instanceof SiteReadError ? e.message : 'Không đọc được website.');
      }
    }
    if (raw.length < 40) throw new BadRequestException('Nothing readable was found at that source.');
    return { facts: await this.distillFacts(raw) };
  }

  /** rt539 — last resort: put a finished reply into the customer's language, same meaning, nothing added. */
  private async translateReply(text: string, want: 'vi' | 'en'): Promise<string | null> {
    const key = process.env.ANTHROPIC_API_KEY || '';
    if (!key || !text.trim()) return null;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(forModel({
        model: agentModel(),
        max_tokens: 800,
        system: want === 'en'
          ? 'Translate this chat reply from a nail salon to a customer into natural American English. Same meaning, same length, no additions, keep names, prices, times and links exactly. Reply with the translation only.'
          : 'Dịch tin nhắn này của tiệm gửi khách sang tiếng Việt tự nhiên, xưng "em", gọi khách "anh/chị". Giữ nguyên ý, tên, giá, giờ và link. Chỉ trả về bản dịch.',
        messages: [{ role: 'user', content: text }],
      })),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    this.meter('messenger', null, data, true);
    const out = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
    return out && !replyLanguageOff(out, want) ? out : null;
  }

  /**
   * Freeform paste: the owner dumps whatever they want the bot to carry —
   * promos, price lists, tone notes, a favourite greeting — and the AI sorts
   * it into the right slots. Facts stay verbatim; style goes to instruction;
   * hello/goodbye lines are offered for the greeting/closing fields.
   */
  private async classifyContent(raw: string): Promise<{ facts: BotFact[]; greeting: string | null; closing: string | null; instruction: string | null }> {
    const key = process.env.ANTHROPIC_API_KEY || '';
    if (!key) throw new BadRequestException('AI is not configured on the server.');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(forModel({
        model: agentModel(),
        max_tokens: 1800,
        system: 'You organize a business owner\'s pasted notes for their chat assistant. Reply with ONLY a JSON object: {"facts": [{"label": string, "value": string}], "greeting": string|null, "closing": string|null, "instruction": string|null}. Rules: facts = up to 15 rows of information customers may be told — VERBATIM-faithful (prices, hours, links, names exactly as written; skip anything unclear; never invent). greeting = only if the notes suggest how to WELCOME customers: one warm line, <=200 chars, in the notes\' language. closing = only if they suggest how to THANK or say goodbye: one warm line, <=200 chars. instruction = only if the notes contain tone/style/selling rules: condensed imperative notes <=400 chars. Use null when a slot has nothing.',
        messages: [{ role: 'user', content: raw }],
      })),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) { this.meter('bot-facts', null, null, false); throw new BadRequestException('The AI reader is busy — try again in a minute.'); }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    this.meter('bot-facts', null, data, true);
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join(' ');
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new BadRequestException('Could not organize that content — try pasting plainer text.');
    try {
      const obj = JSON.parse(m[0]) as { facts?: { label?: unknown; value?: unknown }[]; greeting?: unknown; closing?: unknown; instruction?: unknown };
      const facts = (obj.facts || [])
        .filter((f) => typeof f?.label === 'string' && typeof f?.value === 'string' && (f.label as string).trim() && (f.value as string).trim())
        .slice(0, 15)
        .map((f) => ({ label: (f.label as string).trim().slice(0, 40), value: (f.value as string).trim().slice(0, 300), on: true }));
      const str = (v: unknown, cap: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, cap) : null);
      return { facts, greeting: str(obj.greeting, 300), closing: str(obj.closing, 300), instruction: str(obj.instruction, 600) };
    } catch {
      throw new BadRequestException('Could not organize that content — try pasting plainer text.');
    }
  }

  /** Turn raw business text into candidate fact rows. Faithful or nothing. */
  private async distillFacts(raw: string): Promise<BotFact[]> {
    const key = process.env.ANTHROPIC_API_KEY || '';
    if (!key) throw new BadRequestException('AI is not configured on the server.');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(forModel({
        model: agentModel(),
        max_tokens: 2600,
        system: 'You turn raw business text into a compact fact sheet for a chat assistant. Reply with ONLY a JSON array of {"label": string, "value": string} — no prose. Up to 24 facts. If the text opens with a "THÔNG TIN DOANH NGHIỆP" block, that block came from the structured data published by the website itself — treat it as authoritative and put those rows first. Facts must be VERBATIM-faithful: prices, hours, addresses, links and names exactly as written in the source — never guess, never embellish, skip anything unclear. Prefer: what the business does/sells, plans & prices, key services, address, phone, links, hours, policies. label ≤ 30 chars, value ≤ 200 chars, in the same language as the source.',
        messages: [{ role: 'user', content: raw }],
      })),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) { this.meter('bot-facts', null, null, false); throw new BadRequestException('The AI reader is busy — try again in a minute.'); }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    this.meter('bot-facts', null, data, true);
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join(' ');
    const m = text.match(/\[[\s\S]*\]/);
    if (!m) throw new BadRequestException('Could not extract facts from that source.');
    try {
      const arr = JSON.parse(m[0]) as { label?: unknown; value?: unknown }[];
      const facts = arr
        .filter((f) => typeof f?.label === 'string' && typeof f?.value === 'string' && (f.label as string).trim() && (f.value as string).trim())
        .slice(0, 24)
        .map((f) => ({ label: (f.label as string).trim().slice(0, 40), value: (f.value as string).trim().slice(0, 300), on: true }));
      if (!facts.length) throw new Error('empty');
      return facts;
    } catch {
      throw new BadRequestException('Could not extract facts from that source.');
    }
  }

  // ---- Leads (sales mode) --------------------------------------------------

  /**
   * The lead this conversation produced, for the inbox's customer panel on a
   * page that sells. Looked up by tenant AND thread: a thread id from another
   * salon finds nothing.
   */
  private async threadLead(tenantId: string, threadId: string) {
    const row = await this.prisma.salesLead.findFirst({
      where: { tenantId, threadId }, orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, phone: true, salonName: true, city: true, interest: true, note: true, status: true, createdAt: true },
    }).catch(() => null);
    return row ?? null;
  }

  /**
   * What the Inbox screen needs to know before it draws: is the new layout
   * live for THIS salon (release channel `inboxV2`), what kind of page it is,
   * and whether the AI answers at all. Nothing here is another salon's.
   */
  async inboxUi(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null);
    const pages = await this.prisma.messengerPage.count({ where: { tenantId } }).catch(() => 0);
    return {
      v2: this.release?.isOn('inboxV2', tenantId) ?? false,
      pageKind: (conn as unknown as { botMode?: string } | null)?.botMode === 'sales' ? 'sales' as const : 'booking' as const,
      aiOn: !!(conn as { enabled?: boolean } | null)?.enabled,
      channels: pages,
    };
  }

  /**
   * What the AI page needs before it draws: is the one-page layout live for
   * THIS salon (release channel `aiPageV2`), what kind of page it is, whether
   * the AI answers, and which chat channels are connected. This salon's only.
   */
  async aiPageUi(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const [conn, pages, webThread] = await Promise.all([
      this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null),
      this.prisma.messengerPage.findMany({ where: { tenantId }, select: { pageId: true, pageName: true, igId: true, igUsername: true } }).catch(() => []),
      this.prisma.messengerThread.findFirst({ where: { tenantId, channel: 'web' } as never, select: { id: true } }).catch(() => null),
    ]);
    const list = pages as unknown as { pageId: string; pageName: string | null; igId: string | null; igUsername: string | null }[];
    const zalo = list.filter((p) => String(p.pageId).startsWith('zalo:'));
    const fb = list.filter((p) => !String(p.pageId).startsWith('zalo:') && !isWebPage(p.pageId));
    return {
      v2: this.release?.isOn('aiPageV2', tenantId) ?? false,
      pageKind: (conn as unknown as { botMode?: string } | null)?.botMode === 'sales' ? 'sales' as const : 'booking' as const,
      aiOn: !!(conn as { enabled?: boolean } | null)?.enabled,
      channels: {
        messenger: fb.map((p) => String(p.pageName ?? '').trim()).filter(Boolean).slice(0, 5),
        instagram: fb.filter((p) => p.igId).map((p) => String(p.igUsername ?? p.pageName ?? '').trim()).filter(Boolean).slice(0, 5),
        zalo: zalo.map((p) => String(p.pageName ?? '').trim() || 'Zalo OA').slice(0, 5),
        web: !!webThread,
      },
    };
  }

  /**
   * The person answering corrects what the AI noted about a lead — or writes
   * it down when the AI noted nothing. One lead per conversation; the thread
   * must belong to the caller's salon, and so must the lead that is changed.
   */
  async saveThreadLead(user: AuthenticatedUser, threadId: string, dto: { name?: string; phone?: string; salonName?: string; city?: string; interest?: string; note?: string; status?: string }) {
    const tenantId = this.tenantId(user);
    const thread = await this.prisma.messengerThread.findFirst({ where: { id: threadId, tenantId }, select: { id: true, senderName: true } });
    if (!thread) throw new NotFoundException('Thread not found');
    const cut = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const data: Record<string, string | null> = {};
    if (dto.name !== undefined) { const v = cut(dto.name, 120); if (v) data.name = v; }
    if (dto.phone !== undefined) data.phone = cut(dto.phone, 40).replace(/[^+\d ().-]/g, '').trim();
    if (dto.salonName !== undefined) data.salonName = cut(dto.salonName, 160) || null;
    if (dto.city !== undefined) data.city = cut(dto.city, 80) || null;
    if (dto.interest !== undefined) data.interest = cut(dto.interest, 200) || null;
    if (dto.note !== undefined) data.note = cut(dto.note, 500) || null;
    if (dto.status !== undefined) {
      if (!LEAD_STATUSES.includes(dto.status)) throw new BadRequestException('Unknown status');
      data.status = dto.status;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Nothing to save');
    const existing = await this.prisma.salesLead.findFirst({ where: { tenantId, threadId }, orderBy: { createdAt: 'desc' }, select: { id: true } });
    if (existing) {
      await this.prisma.salesLead.updateMany({ where: { id: existing.id, tenantId }, data: data as never });
    } else {
      await this.prisma.salesLead.create({
        data: { tenantId, threadId, name: (data.name as string) || String(thread.senderName ?? '').trim().slice(0, 120) || 'Khách', phone: (data.phone as string) ?? '', ...data } as never,
      });
    }
    try { await this.prisma.auditLog.create({ data: { tenantId, userId: user.userId, action: existing ? 'messenger.lead_updated' : 'messenger.lead_created', resourceType: 'messenger', resourceId: threadId } as never }); } catch { /* never break */ }
    return this.threadLead(tenantId, threadId);
  }

  async listLeads(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    return this.prisma.salesLead.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async setLeadStatus(user: AuthenticatedUser, id: string, status: string) {
    const tenantId = this.tenantId(user);
    const ok = LEAD_STATUSES.includes(status);
    if (!ok) throw new BadRequestException('Unknown status');
    const r = await this.prisma.salesLead.updateMany({ where: { id, tenantId }, data: { status } });
    if (r.count === 0) throw new NotFoundException('Lead not found');
    return { id, status };
  }

  /** Business hours + contact injected into the agent prompt so it can answer
   *  "when are you open?" and never book outside opening times. */
  /**
   * Write the salon's opening line FOR them. Salons stare at an empty greeting
   * box and end up with nothing (or a generic line that sounds like every other
   * shop). This reads what the salon already filled in — services, live
   * discounts, hours, address — plus any keywords they typed, and proposes
   * three ready-to-use greetings. Nothing is saved until they pick one.
   */
  async suggestGreeting(user: AuthenticatedUser, dto: { keywords?: string; lang?: string }): Promise<{ options: string[] }> {
    const tenantId = this.tenantId(user);
    const key = process.env.ANTHROPIC_API_KEY || '';
    if (!key) throw new BadRequestException('AI is not configured on the server.');
    const [tenant, conn] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, contactPhone: true, contactEmail: true } }),
      this.prisma.messengerConnection.findUnique({ where: { tenantId } }),
    ]);
    // Exactly the same knowledge the live bot uses — one source, never a second
    // copy for the owner to maintain.
    const knowledge = await this.systemKnowledge(tenantId, tenant?.contactPhone ?? null, tenant?.contactEmail ?? null);
    const cp = conn as unknown as { agentName?: string | null; bizIntro?: string | null; botMode?: string } | null;
    const vi = (dto.lang || 'vi') === 'vi';
    const prompt = [
      vi
        ? 'Bạn viết CÂU CHÀO ĐẦU TIÊN cho khung chat Messenger của một doanh nghiệp. Đây là dòng khách đọc trước khi gõ tin đầu tiên.'
        : 'Write the FIRST greeting for a business\'s Messenger chat — the line a customer reads before typing anything.',
      '',
      `TÊN: ${tenant?.name || ''}`,
      `LOẠI HÌNH: ${tenant?.businessType || 'salon'}`,
      cp?.agentName ? `TÊN NHÂN VIÊN TRỰC (xưng tên này): ${cp.agentName}` : '',
      cp?.bizIntro ? `GIỚI THIỆU: ${cp.bizIntro}` : '',
      knowledge ? `DỮ LIỆU THẬT TỪ HỆ THỐNG (dịch vụ, giá, ưu đãi đang chạy, đội ngũ, giờ làm, địa chỉ):\n${knowledge}` : '',
      dto.keywords?.trim() ? `LƯU Ý THÊM CỦA CHỦ TIỆM (bám sát): ${dto.keywords.trim().slice(0, 500)}` : '',
      '',
      vi
        ? 'YÊU CẦU: viết 3 phương án khác nhau, tiếng Việt tự nhiên như người thật nhắn (xưng em, gọi khách anh/chị, có "dạ/ạ"). Mỗi phương án: 2 câu, TỔNG dưới 160 ký tự để vừa màn hình chào của Messenger, kết bằng ĐÚNG MỘT câu hỏi mở. Nêu 1 điểm cụ thể của tiệm (ưu đãi thật, dịch vụ nổi bật, hoặc giờ mở cửa) — không nói chung chung. Tối đa 1 emoji. Không markdown, không dấu **. Không bịa thông tin ngoài dữ liệu trên.'
        : 'REQUIREMENTS: 3 different options, natural English. Each: 2 sentences, UNDER 160 characters total, ending in exactly ONE open question. Mention one concrete thing about this business (a real discount, a signature service, or the hours). Max 1 emoji, no markdown, invent nothing.',
      vi ? 'Trả về JSON: {"options":["...","...","..."]} — không thêm lời dẫn.' : 'Return JSON: {"options":["...","...","..."]} — no preamble.',
    ].filter(Boolean).join('\n');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(forModel({
        model: agentModel(),
        max_tokens: 700,
        messages: [{ role: 'user', content: prompt }],
      })),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => ({}))) as { content?: { type?: string; text?: string }[] };
    this.meter('greeting', tenantId, json, res.ok);
    const text = (json.content || []).filter((c) => c.type === 'text').map((c) => c.text || '').join('').trim();
    const match = text.match(/\{[\s\S]*\}/);
    let options: string[] = [];
    try {
      const parsed = JSON.parse(match ? match[0] : text) as { options?: unknown };
      options = Array.isArray(parsed.options) ? parsed.options.filter((o): o is string => typeof o === 'string') : [];
    } catch {
      options = text.split('\n').map((l) => l.replace(/^[\d).\-\s"]+/, '').replace(/"$/, '').trim()).filter((l) => l.length > 20);
    }
    if (!options.length) throw new BadRequestException('AI could not draft a greeting — try again or write it yourself.');
    await this.audit(tenantId, 'messenger.suggest_greeting');
    return { options: options.slice(0, 3).map((o) => o.slice(0, 400)) };
  }

  /**
   * EVERYTHING the bot can learn from the salon's own system — no re-typing.
   * Services with live discounts, staff, hours, address, contact, loyalty and
   * gift cards are read fresh on every conversation, so the bot is never out
   * of date and the owner never maintains a second copy of the same data.
   */
  /**
   * Which locale this salon's prices and times are written in for ITS customers.
   *
   * Follows the salon's country, the way the booking page does. Unset answers
   * en-US, which is what every salon running today already gets.
   */
  /**
   * The locale a TOOL RESULT is written in: the customer's own language when
   * we can tell, else the salon's country. A date the model reads is a date
   * the model repeats, so this is the customer's language, not the salon's.
   */
  /** Bookings made in this conversation (website chat privacy, messenger/booking-privacy.ts). */
  private async bookedHere(tenantId: string, threadId?: string): Promise<Set<string>> {
    if (!threadId) return new Set();
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: BOOKED_HERE_KEY(threadId) } }, select: { value: true } }).catch(() => null);
    return new Set(rememberIds(row?.value, []));
  }

  private async rememberBookedHere(tenantId: string, threadId: string, ids: string[]): Promise<void> {
    const key = BOOKED_HERE_KEY(threadId);
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key } }, select: { value: true } }).catch(() => null);
    const value = { ids: rememberIds(row?.value, ids.filter(Boolean)) } as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value }, create: { tenantId, key, value } });
  }

  private async toolLocale(tenantId: string, lang: ReplyLang | null): Promise<string> {
    if (lang) return localeForLang(lang);
    return this.customerLocale(tenantId).catch(() => 'en-US');
  }

  /**
   * What the salon knows about the person on this thread: their Customer
   * row (name, phone, email) and their calendar (next appointments, last
   * visit). Cheap — three indexed reads — and only for a thread that has a
   * customer stamped on it, or at least a profile name.
   */
  private async knownCustomerFor(tenantId: string, thread: { customerId?: string | null; senderName?: string | null }): Promise<KnownCustomer | null> {
    const displayName = String(thread.senderName ?? '').trim() || null;
    if (!thread.customerId) return displayName ? { displayName } : null;
    const c = await this.prisma.customer.findFirst({
      where: { id: thread.customerId, tenantId },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true },
    }).catch(() => null);
    if (!c) return displayName ? { displayName } : null;
    const now = new Date();
    const tz = (await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null))?.timezone || 'America/New_York';
    const loc = await this.customerLocale(tenantId).catch(() => 'en-US');
    const fmt = (d: Date) => new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: loc !== 'vi-VN' }).format(d);
    const [upcoming, last, visits, history] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { tenantId, customerId: c.id, startTime: { gte: now }, status: { notIn: ['CANCELLED', 'REJECTED', 'NO_SHOW'] as never } },
        orderBy: { startTime: 'asc' }, take: 3,
        select: { startTime: true, service: { select: { name: true } }, assignedStaff: { select: { firstName: true } } },
      }).catch(() => []),
      this.prisma.appointment.findFirst({
        where: { tenantId, customerId: c.id, startTime: { lt: now }, status: { in: ['COMPLETED'] as never } },
        orderBy: { startTime: 'desc' },
        select: { startTime: true, service: { select: { name: true } } },
      }).catch(() => null),
      this.prisma.appointment.count({ where: { tenantId, customerId: c.id, status: { in: ['COMPLETED'] as never } } }).catch(() => 0),
      // Her habits: the last 30 finished visits (common/customer-profile).
      this.prisma.appointment.findMany({
        where: { tenantId, customerId: c.id, status: { in: ['COMPLETED'] as never } },
        orderBy: { startTime: 'desc' }, take: 30,
        select: { startTime: true, priceCents: true, addons: true, service: { select: { name: true } }, assignedStaff: { select: { firstName: true } } },
      }).catch(() => []),
    ]);
    const profile = profileFrom((history as { startTime: Date; priceCents: number; addons: unknown; service?: { name: string } | null; assignedStaff?: { firstName: string } | null }[]).map((a) => ({
      at: a.startTime,
      services: [a.service?.name ?? '', ...(Array.isArray(a.addons) ? (a.addons as { kind?: string; name?: string }[]).filter((x) => x?.kind === 'service' && x.name).map((x) => String(x.name)) : [])].filter(Boolean),
      staff: a.assignedStaff?.firstName ?? null,
      priceCents: a.priceCents,
    })), tz);
    const en = !/^vi/i.test(loc);
    const lastTime = profile.visits >= 1 && profile.lastServices.length
      ? `${profile.lastServices.join(' + ')}${profile.lastStaff ? (en ? ` with ${profile.lastStaff}` : ` với thợ ${profile.lastStaff}`) : ''}`
      : null;
    return {
      usual: habitLine(profile, en) || null,
      lastTime,
      firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email, displayName,
      upcoming: (upcoming as { startTime: Date; service?: { name: string } | null; assignedStaff?: { firstName: string } | null }[]).map((a) => ({
        service: a.service?.name ?? '', when: fmt(a.startTime), staff: a.assignedStaff?.firstName ?? null,
      })),
      lastVisit: last ? { service: (last as { service?: { name: string } | null }).service?.name ?? '', when: fmt((last as { startTime: Date }).startTime) } : null,
      visits,
    };
  }

  private async customerLocale(tenantId: string): Promise<string> {
    try {
      const [t, extra] = await Promise.all([
        this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }),
        this.prisma.setting.findFirst({ where: { tenantId, key: 'company_extra' }, select: { value: true } }),
      ]);
      return localeForCountry((extra?.value as { country?: string } | null)?.country ?? '', t?.timezone);
    } catch {
      return 'en-US';
    }
  }

  /**
   * What the live assistant is told about ONE business — its services with
   * prices and sale prices, promotions, opening hours, team. For whoever grades
   * a dry run of it (ai-golden): read under this salon's id only.
   */
  async liveKnowledge(tenantId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { contactPhone: true, contactEmail: true } }).catch(() => null);
    return this.systemKnowledge(tenantId, tenant?.contactPhone ?? null, tenant?.contactEmail ?? null);
  }

  /** rt516: the salon turned prices off on its booking page — the chat keeps them private too. */
  private async pricesHidden(tenantId: string): Promise<boolean> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'booking_rules' } }, select: { value: true } }).catch(() => null);
    return ((row?.value ?? {}) as { showPricesOnBooking?: unknown }).showPricesOnBooking === false;
  }

  private async systemKnowledge(tenantId: string, phone: string | null, email: string | null, sendLinks: boolean | null = null, ownLink: string | null = null): Promise<string> {
    const out: string[] = [];
    const hidePrices = await this.pricesHidden(tenantId);
    const promptLocale = await this.customerLocale(tenantId);
    // Plain try/catch instead of `.catch(() => [])` inside Promise.all: that
    // pattern makes TypeScript collapse the row type to `never` and the build
    // fails (learned the hard way).
    type SvcRow = {
      name: string; priceCents: number; durationMinutes: number; discountPercent: number; discountCents?: number;
      currency: string; description: string | null; category: { name: string } | null; categoryId?: string | null; walkInOnly?: boolean;
    };
    type AskRow = { name: string; priceCents: number; durationMinutes: number; currency: string; serviceId: string | null; categoryId: string | null; service: { name: string } | null; category: { name: string } | null };
    type StaffRow = { firstName: string; lastName: string | null };
    let services: SvcRow[] = [];
    let staff: StaffRow[] = [];
    let giftCards = 0;
    try {
      services = await this.prisma.service.findMany({
        where: { tenantId, isActive: true },
        select: { name: true, priceCents: true, durationMinutes: true, discountPercent: true, discountCents: true, currency: true, description: true, categoryId: true, category: { select: { name: true } }, priceFrom: true, ...({ walkInOnly: true, isFree: true } as object) } as never,
        orderBy: [{ discountPercent: 'desc' }, { name: 'asc' }],
        take: 60,
      }) as unknown as SvcRow[];
    } catch { /* menu is best-effort */ }
    // "Ask before booking" extras (Design?): the salon wants the question asked every time.
    let asks: AskRow[] = [];
    try {
      asks = await this.prisma.serviceAddon.findMany({
        where: { tenantId, isActive: true, ...({ askAtBooking: true } as object) } as never,
        select: { name: true, priceCents: true, durationMinutes: true, currency: true, serviceId: true, categoryId: true, service: { select: { name: true } }, category: { select: { name: true } } } as never,
        take: 20,
      }) as unknown as AskRow[];
    } catch { /* best-effort */ }
    try {
      staff = await this.prisma.staffMember.findMany({
        where: { tenantId, isActive: true },
        select: { firstName: true, lastName: true },
        orderBy: { firstName: 'asc' }, take: 40,
      });
    } catch { /* team is best-effort */ }
    try {
      giftCards = await this.prisma.giftCard.count({ where: { tenantId } });
    } catch { /* gift cards are best-effort */ }
    if (services.length) {
      // Was a three-currency lookup with a blank symbol for anything else and a
      // hard divide by 100, so a Vietnamese salon's 200,000₫ service reached the
      // bot as "2000" with no symbol at all — and the bot then said it out loud.
      const money = (c: number, cur: string) => formatMoneyShort(c, cur, promptLocale);
      out.push(hidePrices
        ? 'SERVICES (live from the salon\'s own menu). PRICES ARE NOT PUBLIC AT THIS SALON: never state a price, a total, a discount amount or a range, even if asked directly. Say the technician quotes the price at the salon after seeing what the customer wants, then offer to book.'
        : 'SERVICES (live from the salon\'s own menu — these prices are authoritative):');
      const walkIn = services.filter((sv) => sv.walkInOnly);
      for (const sv of services) {
        if (sv.walkInOnly) continue;
        const off = onSale(sv);
        const final = salePrice(sv);
        const price = off && sv.priceCents > 0
          ? `${money(final, sv.currency)}${(sv as { priceFrom?: boolean }).priceFrom ? ' and up' : ''} (was ${money(sv.priceCents, sv.currency)}, −${(sv.discountCents ?? 0) > 0 ? money(sv.priceCents - final, sv.currency) : `${sv.discountPercent}%`} ON SALE NOW)`
          : aiPriceText(sv as never, (c) => money(c, sv.currency));
        const cat = sv.category?.name ? ` [${sv.category.name}]` : '';
        const desc = sv.description ? ` — ${sv.description.slice(0, 90)}` : '';
        out.push(hidePrices ? `- ${sv.name}${cat}${sv.durationMinutes > 0 ? ` · ${sv.durationMinutes} min` : ''}${desc}` : `- ${sv.name}${cat}: ${price} · ${sv.durationMinutes} min${desc}`);
      }
      if (walkIn.length) {
        const money = (c: number, cur: string) => formatMoneyShort(c, cur, promptLocale);
        out.push(`WALK-IN ONLY — NEVER BOOK THESE (first come, first served): ${walkIn.map((sv) => hidePrices ? sv.name : `${sv.name} (${aiPriceText(sv as never, (c) => money(c, sv.currency))})`).join(', ')}. If someone asks to book one of these, say in one line that the salon takes it walk-in only — no appointment needed, just come in — and do NOT call create_booking for it.`);
      }
      if (asks.length) {
        const money = (c: number, cur: string) => formatMoneyShort(c, cur, promptLocale);
        out.push('ASK BEFORE BOOKING — the salon REQUIRES these questions, because a yes makes the visit longer and the next client late:');
        for (const a of asks) {
          const scope = a.serviceId ? `booking ${a.service?.name ?? 'that service'}` : a.categoryId ? `booking any ${a.category?.name ?? ''} service` : 'every booking';
          const cost = [a.priceCents > 0 && !hidePrices ? `+${money(a.priceCents, a.currency)}` : '', a.durationMinutes > 0 ? `+${a.durationMinutes} min` : ''].filter(Boolean).join(', ');
          out.push(`- Before ${scope}: ask "Would you like ${a.name}?"${cost ? ` (${cost})` : ''}. If YES, put "${a.name}" in create_booking's extras so the time is blocked; if no, book without it. Ask it once, in the same message as the next step.`);
        }
      }
      const promos = services.filter((sv) => onSale(sv));
      // The salon's promotions (Services → Promotions) that a booking made in
      // this chat is charged — online-only and everywhere ones, never
      // walk-in-only. They outrank any older note that names another percent.
      const promoLines = await this.chatPromoLines(tenantId, services).catch(() => [] as string[]);
      if (!hidePrices) out.push(...discountRules(promoLines, promos.map((p) => `${p.name} −${(p.discountCents ?? 0) > 0 ? money(p.priceCents - salePrice(p), p.currency) : `${p.discountPercent}%`}`)));
    }
    // rt732: offers the staff honour by hand. Said even where no menu is on file, as at a restaurant or a clinic.
    const byHand = houseLines(cleanHouse((await Promise.resolve(this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: HOUSE_KEY } }, select: { value: true } })).catch(() => null))?.value), dayKeyTz(new Date(), await this.tzOf(tenantId).catch(() => 'UTC')));
    if (byHand.length) out.push('WHAT THIS BUSINESS OFFERS NOW:', ...byHand);
    if (staff.length) {
      out.push(`TEAM (${staff.length}): ${staff.map((st) => `${st.firstName}${st.lastName ? ' ' + st.lastName : ''}`).join(', ')}.`);
    }
    if (giftCards > 0) out.push('Gift cards are available at this salon.');
    const info = await this.salonInfoBlock(tenantId, phone, email, sendLinks, ownLink);
    if (info) out.push(info);
    return out.join('\n');
  }

  private async salonInfoBlock(tenantId: string, phone: string | null, email: string | null, sendLinks: boolean | null = null, ownLink: string | null = null): Promise<string> {
    const lines: string[] = [];
    try {
      const rules = await this.settings.getBookingRules(tenantId);
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const hrs = (rules.businessHours || []).map((h, i) =>
        !h || h.closed ? `${dayNames[i]}: Closed` : `${dayNames[i]}: ${this.minToAmPm(h.openMinutes)} – ${this.minToAmPm(h.closeMinutes)}`,
      );
      const ordered = [1, 2, 3, 4, 5, 6, 0].map((i) => hrs[i]).filter(Boolean); // Mon..Sun
      if (ordered.length) lines.push('Business hours (only take bookings within these):', ...ordered);
      const lead = rules.minLeadHours ?? 0;
      const adv = rules.maxAdvanceDays ?? 0;
      if (lead || adv) lines.push(`Booking window: at least ${lead}h in advance, up to ${adv} days ahead.`);
    } catch { /* hours are best-effort */ }
    try {
      const extra = await this.settings.getCompanyExtra(tenantId);
      if (extra?.address) lines.push(`Address: ${extra.address}`);
      if (extra?.website && sendLinks !== false) lines.push(`Website: ${extra.website}`);
    } catch { /* address is best-effort */ }
    if (phone) lines.push(`Salon phone: ${phone}`);
    if (email) lines.push(`Salon email: ${email}`);
    // rt662: the booking page's real address when the salon sends links; the no-link rule and the phone when it does not
    if (sendLinks !== null) lines.push(...linkLines(sendLinks, sendLinks ? (ownLink || await this.bookingUrlOf(tenantId).catch(() => null)) : null, phone));
    return lines.join('\n');
  }

  private minToAmPm(mins: number): string {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const ampm = h < 12 ? 'AM' : 'PM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  /**
   * Turn the salon's ticked FAQ facts into prompt lines the bot can answer
   * from — only the ones live TODAY in the salon's timezone. A dated fact
   * carries its end date so the bot tells the customer when the offer ends,
   * and after that date it is simply not in the prompt: the bot cannot
   * remember what it was never told.
   */
  /** The salon's promotions as the chat sees them (promo-knowledge.ts): this salon's settings only, read under its own id. */
  private async chatPromoLines(tenantId: string, services: { categoryId?: string | null; category: { name: string } | null }[]): Promise<string[]> {
    const rows = await this.prisma.setting.findMany({
      where: { tenantId, key: { in: ['weekday_discounts', 'date_discounts', 'first_visit_discount', 'group_discount', NEARBY_PERKS_KEY, NEW_OFFERS_KEY, 'booking_rules'] } },
      select: { key: true, value: true },
    });
    const today = dayKeyTz(new Date(), await this.tzOf(tenantId));
    // rt711: the running promotion's gift or gift-card extra (a % promotion is already among the date rules below)
    const run = promotionLines(await loadPromos(this.prisma, tenantId), today);
    if (!Array.isArray(rows) || !rows.length) return run;
    const by = new Map<string, unknown>(rows.map((r) => [r.key, r.value as unknown] as [string, unknown]));
    const names = new Map<string, string>();
    for (const sv of services) if (sv.categoryId && sv.category?.name) names.set(sv.categoryId, sv.category.name);
    const inputs: PromoInputs = {
      weekday: (by.get('weekday_discounts') ?? null) as PromoInputs['weekday'],
      dates: (by.get('date_discounts') ?? null) as PromoInputs['dates'],
      firstVisit: (by.get('first_visit_discount') ?? null) as PromoInputs['firstVisit'],
      group: (by.get('group_discount') ?? null) as PromoInputs['group'],
    };
    const perks = cleanPerks(by.get(NEARBY_PERKS_KEY)); const fix = perks.fix; // rt727, rt728
    const newcomers = by.has(NEW_OFFERS_KEY) ? offerLines(cleanOffers(by.get(NEW_OFFERS_KEY)), (c) => formatMoneyShort(c, (by.get('booking_rules') as { currency?: string } | undefined)?.currency || 'USD')) : []; // rt729
    return [...run, ...promoKnowledge(inputs, { today, categoryName: (id) => names.get(id) }, 'online'), ...newcomers, ...(perks.hood.enabled ? [`- Neighbor program: clients who live or work nearby${perks.hood.zips.length ? ` (postal codes ${perks.hood.zips.join(', ')})` : ''} join free, by ${perks.hood.zips.length ? 'entering their postal code' : 'ticking the box'} when they book online or in their account.${perks.hood.double ? ' They earn double points.' : ''}${perks.wait.enabled ? ' They hear first when a time opens up.' : ''}`] : []), ...(fix.enabled ? [`- Free repair${fix.only ? ' (neighbors only)' : ''}: ${kitOf(fix.trade).fix!.chat.replace('{n}', String(fix.days))}`] : [])];
  }

  /**
   * The facts this salon's chat answers from — ONE list. Once the salon has
   * saved its AI brain with facts in it, that is the list for every mode, a
   * SALES page included (Lumio's own agency page). Before, a sales page kept
   * reading the Messenger connection's older copy, so a fact the owner fixed
   * in the AI brain ("Social Care: no Shorts, no Yelp") never reached the
   * chat. No saved brain, or none with facts → the connection's list, as before.
   * Read by this tenantId only.
   */
  private async factsOf(tenantId: string, conn: { botFacts?: unknown } | null | undefined): Promise<BotFact[]> {
    const own = Array.isArray(conn?.botFacts) ? (conn!.botFacts as unknown as BotFact[]) : [];
    const b = this.brain ? await this.brain.getBrainFor(tenantId).catch(() => null) : null;
    if (!b || b.legacy || !(b.brain.version > 0) || !b.brain.knowledge.facts.length) return own;
    return b.brain.knowledge.facts.map((f) => ({ label: f.label, value: f.value, on: f.on, from: f.from ?? null, until: f.until ?? null }));
  }

  /** The AI brain's "how the salon runs" rules, for a sales page (booking mode reads them through the brain). */
  private async brainRules(tenantId: string): Promise<string> {
    const b = this.brain ? await this.brain.getBrainFor(tenantId).catch(() => null) : null;
    const rules = b && !b.legacy && b.brain.version > 0 ? b.brain.knowledge.rules.trim() : '';
    return rules ? `HOW WE WORK (the owner's rules):\n${rules}` : '';
  }

  private factsText(botFacts: unknown, tz: string): string {
    if (!Array.isArray(botFacts)) return '';
    const today = dayKeyTz(new Date(), tz);
    return (botFacts as BotFact[])
      .filter((f) => f && typeof f.value === 'string' && f.value.trim() && factLiveOn(f, today))
      .map((f) => {
        const until = String(f.until ?? '').slice(0, 10);
        const tail = until ? ` (valid until ${until} — after that date this no longer applies)` : '';
        return `- ${String(f.label).trim()}: ${f.value.trim()}${tail}`;
      })
      .join('\n');
  }

  // Salon timezone, cached for a few minutes: the facts filter runs on every
  // customer message and a tenant's timezone does not change between them.
  private readonly tzCache = new Map<string, { tz: string; market: string; at: number }>();
  private async basicsOf(tenantId: string): Promise<{ tz: string; market: string }> {
    const hit = this.tzCache.get(tenantId);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit;
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true, market: true } }).catch(() => null);
    const row = { tz: t?.timezone || 'America/New_York', market: (t as { market?: string } | null)?.market || 'US', at: Date.now() };
    this.tzCache.set(tenantId, row);
    return row;
  }
  private async tzOf(tenantId: string): Promise<string> { return (await this.basicsOf(tenantId)).tz; }
  /**
   * The language this salon's customers are answered in when they have not
   * said enough to tell: the market's language — English everywhere but
   * Vietnam. See defaultLangForMarket.
   */
  /**
   * The language the salon works in: the AI brain's main language when it has
   * one, else the market's. An English-only salon reads English stage
   * directions, and the model never sees Vietnamese ones (which nudged it
   * toward answering in Vietnamese).
   */
  private async salonLangOf(tenantId: string): Promise<ReplyLang> {
    const primary = this.brain ? await this.brain.getBrain(tenantId).then((b) => (b as unknown as { language?: { primary?: string } }).language?.primary ?? null).catch(() => null) : null;
    return primary === 'vi' || primary === 'en' ? primary : this.defaultLangOf(tenantId);
  }

  private async defaultLangOf(tenantId: string): Promise<ReplyLang> {
    return defaultLangForMarket((await this.basicsOf(tenantId)).market);
  }

  /**
   * One failure of the brain, counted — and, when it becomes an outage,
   * shouted ONCE per half hour with a searchable marker rather than once per
   * customer. See ./ai-health for the streak rule and why 'no-key' skips it.
   */
  private noteAiFailure(kind: Parameters<typeof recordAiFailure>[1], detail: string): void {
    const h = recordAiFailure(sharedAiHealth(), kind, detail);
    if (shouldAlert(h)) {
      markAlerted(h);
      this.logger.error(aiAlertLine(h, Boolean(process.env.ANTHROPIC_API_KEY), openAiEnabled()));
    }
  }

  private async runTool(
    tenantId: string,
    tz: string,
    name: string,
    input: Record<string, unknown>,
    ctx?: {
      mode: 'booking' | 'sales'; leadEmail: string | null; threadId?: string; closing?: string | null;
      agentName?: string | null; bizIntro?: string | null; senderId?: string; pageToken?: string; channel?: string;
      booked?: OpenVisit;
      photos?: { urls: string[]; label: string }[];
      /** The customer's language, so dates and refusals are not read out in the wrong one. */
      lang?: ReplyLang | null;
    },
  ): Promise<string> {
    // A DRY RUN (./dry-run) writes, books and sends nothing: a doing-tool
    // answers with the words the real one would have answered.
    const dry = Boolean((ctx as { dryRun?: boolean } | undefined)?.dryRun);
    if (dry) {
      const canned = dryToolResult(name, input);
      if (canned !== null) {
        // As the real booking does: the run now knows a visit exists, so the reply may say so (./booking-guards).
        if (name === 'create_booking' && canned.startsWith('SUCCESS') && ctx) ctx.booked = { id: 'test-run', phone: String(input.phone ?? ''), url: '', endMs: Date.now() };
        return canned;
      }
    }
    try {
      if (name === 'request_callback') {
        if (!this.brain) return 'NOTED. Tell the customer the team will get back to them shortly.';
        const summary = String(input.summary ?? '').trim().slice(0, 500) || 'Customer needs a reply';
        const cx = ctx as (typeof ctx & { customerId?: string | null; known?: { phone?: string | null; firstName?: string | null; displayName?: string | null } | null }) | undefined;
        const ch = cx?.channel === 'instagram' || cx?.channel === 'zalo' || cx?.channel === 'web' ? cx.channel : 'messenger';
        await this.brain.createCallback({ tenantId, channel: ch, reason: String(input.reason ?? 'callback').slice(0, 40) || 'callback', summary, threadId: cx?.threadId ?? null, customerId: cx?.customerId ?? null, phone: cx?.known?.phone ?? null, name: cx?.known?.firstName ?? cx?.known?.displayName ?? null }).catch(() => undefined);
        if (cx?.threadId) this.brain.endSession(tenantId, cx.threadId, 'callback').catch(() => undefined);
        return 'NOTED for the salon. Tell the customer in ONE line that the team will get back to them shortly, then carry on with anything else they need.';
      }
      if (name === 'save_lead') {
        return await this.saveLead(tenantId, input, ctx);
      }
      if (name === 'offer_choices') {
        const choices = cleanChoices(input.options);
        if (choices.length < 2) return 'ERROR: give 2–5 short options. Answer in text instead.';
        if (ctx) (ctx as { choices?: string[] }).choices = choices;
        return `OK — buttons ready: ${choices.join(' | ')}. Write your reply now WITHOUT listing these options; they appear under it.`;
      }
      if (name === 'send_package_card') {
        if (!ctx?.pageToken || !ctx?.senderId || (ctx.channel && ctx.channel !== 'messenger')) return 'ERROR: cards are not available on this channel — write the package in at most 4 short lines instead (▸ name — price, then the key points).';
        const cards = cleanCards(input.packages);
        if (!cards.length) return 'ERROR: give at least one package with its exact name and price.';
        // The price check (./price-grounding) on the card itself: every figure from the documents or notes.
        const docs = this.brain ? await this.brain.docsFor(tenantId).catch(() => '') : '';
        const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
        const facts = this.factsText(await this.factsOf(tenantId, conn), tz);
        const bad = ungroundedMoney(cardText(cards), [docs, facts]);
        if (bad.length) return `ERROR: ${bad.join(', ')} is not a price in the business's documents. Use only the exact figures written there, then call send_package_card again.`;
        const els = cards.map((c) => cardElement(c, [
          { type: 'postback', title: 'Xem đủ quyền lợi', payload: `${INFO_PREFIX}${c.name}`.slice(0, 900) },
          { type: 'postback', title: 'So với gói khác', payload: `${CMP_PREFIX}${c.name}`.slice(0, 900) },
        ]));
        if (dry) (ctx as { dryCards?: DryCard[] }).dryCards = [...((ctx as { dryCards?: DryCard[] }).dryCards ?? []), ...cards].slice(0, 10);
        (ctx as { cardsOut?: number }).cardsOut = ((ctx as { cardsOut?: number }).cardsOut ?? 0) + cards.length;
        if (!dry) await this.sendCards(ctx.pageToken, ctx.senderId, els);
        return `SUCCESS — ${cards.length} card(s) sent: ${cards.map((c) => `${c.name} ${c.price}`).join('; ')}. Now write at most two short lines and ONE question. Do not repeat the card.`;
      }
      if (name === 'get_pricing') {
        const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
        // The business's own linked documents (Học từ link) come FIRST and win:
        // the typed facts are often an older copy of the same price list.
        const docs = this.brain ? await this.brain.docsFor(tenantId).catch(() => '') : '';
        const facts = this.factsText(await this.factsOf(tenantId, conn), await this.tzOf(tenantId));
        if (docs) return `${docs}\n\n--- Older typed notes (use ONLY for what the documents above do not cover; if a number differs, the documents win) ---\n${facts || '(none)'}`;
        return facts || 'No facts configured yet — do not state any price.';
      }
      if (name === 'quote_price') {
        // Website-matched maths. Fixed rates, half-up rounding to WHOLE units,
        // conversions computed from the UNROUNDED USD total — exactly how the
        // site does it, so chat and website can never disagree.
        const amount = Number(input.amountUsd);
        if (!Number.isFinite(amount) || amount <= 0) return 'ERROR: amountUsd must be a positive number.';
        const billing = input.billing === 'monthly' ? 'monthly' : 'once';
        const months = billing === 'monthly' ? Math.max(1, Math.round(Number(input.months) || 1)) : 1;
        const factor = billing === 'monthly' ? (months === 12 ? 0.90 : months === 6 ? 0.95 : 1.0) : 1.0;
        const usdRaw = amount * months * factor;
        const half = (x: number) => Math.floor(x + 0.5);
        const fmt = (n: number) => n.toLocaleString('en-US');
        const usd = half(usdRaw);
        const cad = half(usdRaw * 1.40);
        const aud = half(usdRaw * 1.43);
        const term = billing === 'monthly'
          ? ` — ${months} month(s)${factor === 0.9 ? ', 10% off applied' : factor === 0.95 ? ', 5% off applied' : ''}`
          : ' — one-time';
        return `EXACT (matches the website): USD $${fmt(usd)} | CAD C$${fmt(cad)} | AUD A$${fmt(aud)}${term}. Pick ONLY the currency matching the customer's market (USD if unknown) and quote it verbatim in a natural sentence — no re-rounding, no listing all three unless they asked to compare.`;
      }
      if (name === 'get_software_plans') {
        // Lumio's own plans live in the platform, managed once in Super Admin →
        // Plans. Reading them here is what stops this answer depending on
        // somebody remembering to retype the price list into a text box — and
        // it is why the bot can name the cheapest plan containing a feature
        // instead of reaching for the most expensive thing it happens to know.
        const plans = await this.prisma.plan.findMany({
          where: { isActive: true, publicVisible: true },
          orderBy: { sortOrder: 'asc' },
          select: { name: true, tagline: true, priceMonthlyCents: true, currency: true, featuresJson: true, highlighted: true },
        });
        if (!plans.length) return 'No software plans are configured yet — do not state a software price; take their number so the team can quote it.';
        const locale = await this.customerLocale(tenantId);
        return JSON.stringify({
          note: 'Software plans, sold on their own. Quote the CHEAPEST plan whose features contain what the customer asked about, and quote that price FIRST.',
          plans: plans.map((pl) => ({
            plan: pl.name,
            monthly: formatMoneyShort(pl.priceMonthlyCents, pl.currency || 'USD', locale),
            forWhom: pl.tagline || undefined,
            mostPopular: pl.highlighted || undefined,
            includes: Array.isArray(pl.featuresJson) ? pl.featuresJson : [],
          })),
        });
      }
      if (name === 'send_price_cards') {
        if (!ctx?.pageToken || !ctx?.senderId) return 'ERROR: cards unavailable in this context — answer in short text instead: for several packages ONE line each, "▸ name: price", NO features, then offer to explain the one they choose.';
        // Cards are drawn from the typed facts. When the business keeps its
        // price list at a link, those facts are the stale copy — a card would
        // put the old price in front of the customer. Answer from the link.
        if (this.brain && (await this.brain.docsFor(tenantId).catch(() => ''))) {
          return 'CARDS OFF: this business keeps its price list in the linked documents in your instructions. Answer in short text, quoting the documents exactly. Do not mention cards. For several packages write ONE line each — "▸ name: price" — with NO features, then offer to explain the one they choose.';
        }
        const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId } });
        const facts = (await this.factsOf(tenantId, conn)).filter((f) => f && f.on);
        const cat = String(input.category || 'all');
        // Facts are grouped by how their label STARTS, which is how the owner
        // keeps three price lists apart in one box. "Phần mềm …" is the product
        // sold on its own; "Gói …" is the monthly marketing service.
        const rows = facts.filter((f) =>
          cat === 'software' ? /^phần mềm/i.test(f.label)
            : cat === 'marketing' ? /^gói/i.test(f.label)
              : cat === 'website' ? /^website/i.test(f.label)
                : /^(phần mềm|gói|website)/i.test(f.label),
        );
        if (!rows.length) return 'ERROR: no package facts configured — answer briefly in text.';
        // Card subtitles are ~80 chars in Messenger. A hard slice chops words
        // mid-syllable ("duyệt nội dung, bá") and looks broken — prefer the
        // first full sentence when it fits, otherwise cut at a word boundary
        // and show an ellipsis on purpose.
        const cardLine = (v: string): string => {
          const text = v.trim();
          if (text.length <= 80) return text;
          const dot = text.indexOf('. ');
          if (dot > 15 && dot < 79) return text.slice(0, dot + 1);
          const cut = text.slice(0, 79);
          const sp = cut.lastIndexOf(' ');
          return (sp > 40 ? cut.slice(0, sp) : cut).replace(/[,;:–—-]$/, '') + '…';
        };
        // Each known package gets a designed 1200x628 image hosted on the web
        // app (public/cards/*.png) — the visual difference between "a text
        // list" and "a brochure". HEAD-checked once and cached; a missing
        // image just falls back to the plain text card.
        const webBase = (process.env.WEB_BASE_URL || 'https://lumiobooking.com').replace(/\/$/, '');
        const slugFor = (label: string): string | null => {
          const l = label.toLowerCase();
          if (l.includes('social care')) return 'social-care';
          if (l.includes('website growth')) return 'web-growth';
          if (l.includes('essential')) return 'web-essential';
          if (l.includes('growth map')) return 'growth-map';
          if (l.includes('boost')) return 'boost';
          if (l.includes('scale')) return 'scale';
          // Software plans. Matched only under the "Phần mềm" prefix, because
          // "pro" appears inside plenty of ordinary words. No PNG yet is fine:
          // a missing image falls back to a plain text card.
          if (l.startsWith('phần mềm')) {
            if (l.includes('starter')) return 'plan-starter';
            if (l.includes('premium')) return 'plan-premium';
            if (l.includes('pro')) return 'plan-pro';
          }
          return null;
        };
        const imgFor = async (label: string): Promise<string | undefined> => {
          const slug = slugFor(label);
          if (!slug) return undefined;
          // Meta caches card images BY URL — after a redesign it keeps serving
          // the stale cached copy forever. Bump CARD_IMG_VERSION whenever the
          // PNGs change: a new query string = a new URL = a fresh fetch.
          const CARD_IMG_VERSION = '2';
          const url = `${webBase}/cards/${slug}.png?v=${CARD_IMG_VERSION}`;
          if (!this.cardImgOk.has(url)) {
            // HARD timeout. A hanging check would stall the whole reply — the
            // customer would simply never hear back. Pretty cards are optional;
            // answering is not.
            const ok = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2500) })
              .then((r) => r.ok)
              .catch(() => false);
            this.cardImgOk.set(url, ok);
          }
          return this.cardImgOk.get(url) ? url : undefined;
        };
        const rowsToSend = rows.slice(0, 10);
        // Checked in PARALLEL and behind one overall deadline, so cards never
        // add more than a moment to the reply.
        const images = await Promise.all(rowsToSend.map((f) => imgFor(f.label).catch(() => undefined)));
        // Every button used to read "Tư vấn gói này". Messenger shows a tapped
        // button in the thread AS ITS TITLE, so three identical titles meant
        // Meta's own inbox showed three identical bubbles and nobody could see
        // which package the lead had asked about. The titles are now distinct
        // by construction — see package-cards.ts.
        const titles = carouselTitles(rowsToSend.map((f) => f.label));
        const cards: { title: string; subtitle: string; image_url?: string; buttons: unknown[] }[] = rowsToSend.map((f, i) => ({
          title: f.label.slice(0, 80),
          subtitle: cardLine(f.value),
          image_url: images[i],
          buttons: [{ type: 'postback', title: titles[i], payload: packagePayload(f.label) }],
        }));
        if (dry) (ctx as { dryCards?: DryCard[] }).dryCards = [...((ctx as { dryCards?: DryCard[] }).dryCards ?? []), ...cards.map((c) => ({ name: c.title, price: c.subtitle }))].slice(0, 10);
        (ctx as { cardsOut?: number }).cardsOut = ((ctx as { cardsOut?: number }).cardsOut ?? 0) + cards.length;
        if (!dry) await this.sendCards(ctx.pageToken, ctx.senderId, cards);
        return `SUCCESS — ${cards.length} package card(s) sent. Now send ONE short line asking which fits (do NOT repeat the package details).`;
      }
      if (name === 'check_availability' && ctx?.mode === 'booking') {
        const pctx = await this.partyCtx(tenantId);
        // The chat bot names services by their menu name; the shared parser
        // also takes ids and codes, so both spellings land on the same item.
        return this.parties.describe(tenantId, tz, input, pctx);
      }
      if (name === 'get_services') {
        const services = await this.prisma.service.findMany({
          where: { tenantId, isActive: true },
          select: { id: true, name: true, priceCents: true, durationMinutes: true, discountPercent: true, discountCents: true, currency: true, priceFrom: true, ...({ walkInOnly: true, isFree: true } as object) } as never,
          orderBy: { name: 'asc' }, take: 250,
        }) as unknown as { id: string; name: string; priceCents: number; durationMinutes: number; discountPercent: number; discountCents?: number; currency: string; priceFrom?: boolean; isFree?: boolean; walkInOnly?: boolean }[];
        if (!services.length) return 'No services are configured.';
        const toolLocale = await this.customerLocale(tenantId);
        // rt516: prices private on this salon's booking page → not in the chat either.
        if (await this.pricesHidden(tenantId)) return JSON.stringify(services.map((sv) => ({ id: sv.id, name: sv.name, price: 'quoted at the salon', minutes: sv.durationMinutes, ...(sv.walkInOnly ? { walkInOnly: true, note: 'WALK-IN ONLY — first come, first served; never book this, tell them to just come in.' } : {}) })));
        return JSON.stringify(services.map((sv) => {
          const final = salePrice(sv); // a percent or an amount off (common/discount.ts)
          // The "$" here was hard-coded, so the bot quoted a Vietnamese price
          // in dollars AND at a hundredth of its value. Each service carries
          // its own currency; the salon's country decides how it is written.
          return {
            id: sv.id,
            name: sv.name,
            price: sv.priceCents > 0 ? formatMoneyShort(final, sv.currency, toolLocale) + (sv.priceFrom ? ' and up' : '') : aiPriceText(sv, (c) => formatMoneyShort(c, sv.currency, toolLocale)),
            ...(onSale(sv) ? { wasPrice: formatMoneyShort(sv.priceCents, sv.currency, toolLocale), ...((sv.discountCents ?? 0) > 0 ? { amountOff: formatMoneyShort(sv.priceCents - final, sv.currency, toolLocale) } : { discountPercent: sv.discountPercent }) } : {}),
            minutes: sv.durationMinutes,
            ...(sv.walkInOnly ? { walkInOnly: true, note: 'WALK-IN ONLY — first come, first served; never book this, tell them to just come in.' } : {}),
          };
        }));
      }
      if (name === 'create_booking') {
        const firstName = String(input.customerFirstName || '').trim();
        const phone = String(input.customerPhone || '').trim();
        const local = String(input.localDateTime || '').trim();
        const email = String(input.customerEmail || '').trim();
        // One visit may carry several services — see one-visit.ts.
        const wanted = servicesAsked(input);
        if (!firstName || !phone || !wanted.length || !local) return 'Missing required info; ask the customer for what is missing.';

        // A 36-character uuid copied by hand is the single most fragile part of
        // this call: one wrong character used to surface to the customer as
        // "that service isn't available", which is both false and unrecoverable.
        // Resolve by name as well, and only give up if neither matches.
        const ids: string[] = [];
        for (const s of wanted) {
          const id = await this.resolveServiceId(tenantId, s.id, s.name);
          if (!id) {
            return `ERROR — no service matches id "${s.id}" or name "${s.name}". Call get_services again and use a name from that list EXACTLY. Do NOT tell the customer the service is unavailable — the salon may well offer it under a slightly different name.`;
          }
          if (!ids.includes(id)) ids.push(id);
        }
        const serviceId = ids[0];
        // First come, first served: the salon never books these — say so instead.
        let walkInHit: { name: string } | null = null;
        try { walkInHit = await this.prisma.service.findFirst({ where: { tenantId, id: { in: ids }, ...({ walkInOnly: true } as object) } as never, select: { name: true } }); } catch { walkInHit = null; }
        if (walkInHit) return `NOT BOOKED — ${walkInOnlyMessage(walkInHit.name)} Tell the customer exactly that in one friendly line (no appointment needed, just come in; mention the hours if they ask). Do not offer times for it. Only book the OTHER services, if any, when they confirm.`;
        const startTime = wallToUtcISO(local, tz);

        // The others in a group, resolved BEFORE anything is written: one
        // unknown service must not leave half a party in the book.
        const rawGuests = Array.isArray(input.guests) ? (input.guests as Record<string, unknown>[]).slice(0, 8) : [];
        const guests: { firstName: string; ids: string[] }[] = [];
        for (let gi = 0; gi < rawGuests.length; gi++) {
          const g = rawGuests[gi] || {};
          const gName = String(g.firstName ?? '').trim() || `Guest ${gi + 2}`;
          const gWanted = servicesAsked(g);
          if (!gWanted.length) return `Missing the service for ${gName}. Ask what they would like.`;
          const gIds: string[] = [];
          for (const s of gWanted) {
            const id = await this.resolveServiceId(tenantId, s.id, s.name);
            if (!id) return `ERROR — no service matches id "${s.id}" or name "${s.name}" for ${gName}. Call get_services again and use a name from that list EXACTLY.`;
            if (!gIds.includes(id)) gIds.push(id);
          }
          guests.push({ firstName: gName, ids: gIds });
        }

        // The model asked to book again for someone it has just booked. When
        // that second call lands inside the visit already open, it ADDS to that
        // appointment rather than creating a rival to it — see one-visit.ts.
        const openBooking = ctx?.booked;
        if (openBooking && isSameVisit(openBooking, phone, startTime)) {
          const r = await this.bookings.addServicesToAppointment(tenantId, openBooking.id, ids);
          if (r.added.length) {
            openBooking.endMs = new Date((r.appointment as { endTime: Date }).endTime).getTime();
            this.logger.log(`bot booking MERGED into ${openBooking.id}: +${r.added.join(', ')}`);
            return `SUCCESS. Added ${r.added.join(', ')} to the SAME appointment (id ${openBooking.id}) — one visit, one bill. Do NOT say it is a second appointment. Confirm all the services together in one warm line.`;
          }
          return `SUCCESS. Those services are already on appointment ${openBooking.id}. Confirm them together in one warm line; do not book again.`;
        }

        const partySize = guests.length + 1;
        const groupId = guests.length ? `chat-${crypto.randomUUID()}` : undefined;
        const partyNames = [firstName, ...guests.map((g) => g.firstName)];
        // The technician they asked for, if any — matched against THIS salon's team.
        const wantTech = String(input.technician ?? '').trim();
        let techId: string | null = null; let techName: string | null = null;
        if (wantTech && !/^(any|anyone|no preference|none)$/i.test(wantTech)) {
          const team = (await this.partyCtx(tenantId)).staff;
          const key = wantTech.toLowerCase();
          const hits = team.filter((t) => t.firstName.toLowerCase() === key || `${t.firstName} ${t.lastName ?? ''}`.trim().toLowerCase() === key);
          if (hits.length !== 1) return `There is no single technician called "${wantTech}" here (team: ${team.map((t) => t.firstName).join(', ') || 'none listed'}). Tell the customer and ask whether anyone else is fine — do not book yet.`;
          techId = hits[0].id; techName = hits[0].firstName;
        }
        const request = String(input.request ?? '').trim().slice(0, 300);
        // Extras the customer said yes to (Design?): this salon's add-ons offered on these services.
        const extraNames = Array.isArray(input.extras) ? (input.extras as unknown[]).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 8) : [];
        const addonIds: string[] = [];
        if (extraNames.length) {
          const offered = await this.addonsOffered(tenantId, ids);
          for (const want of extraNames) {
            const key = want.toLowerCase();
            const hit = offered.find((a) => a.name.toLowerCase() === key) ?? offered.find((a) => a.name.toLowerCase().includes(key) || key.includes(a.name.toLowerCase()));
            if (!hit) return `ERROR — no extra called "${want}" is offered on these services (offered: ${offered.map((a) => a.name).join(', ') || 'none'}). Use the exact name from ASK BEFORE BOOKING, or leave extras out and put it in "request".`;
            if (!addonIds.includes(hit.id)) addonIds.push(hit.id);
          }
        }
        const noteLang = noteLangForMarket((await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true } as never }).catch(() => null) as { market?: string } | null)?.market);
        const channel: AiChannel = ctx?.channel === 'instagram' ? 'instagram' : ctx?.channel === 'web' ? 'web' : ctx?.channel === 'zalo' ? 'zalo' : 'messenger';
        const svcNames = await this.serviceNames(tenantId, ids);
        const dto = {
          serviceId, startTime, customerFirstName: firstName, customerPhone: phone,
          ...(ids.length > 1 ? { serviceIds: ids } : {}),
          ...(email && /.+@.+\..+/.test(email) ? { customerEmail: email } : {}),
          ...(techId ? { preferredStaffId: techId } : {}),
          ...(groupId ? { partySize, groupId } : {}),
          ...(addonIds.length ? { addonIds } : {}),
          notes: aiBookingNote({ channel, lang: noteLang, phone, techName, partyNames: groupId ? partyNames : undefined, services: svcNames, request: [extraNames.length ? `+ ${extraNames.join(', ')}` : '', request].filter(Boolean).join(' · ') || request }),
        } as CreateBookingDto;
        // The door is the THREAD's channel, not the module's name. Instagram
        // bookings used to be filed as 'messenger', which meant the owner's
        // "how much does Instagram bring in?" was unanswerable by design.
        // The door is the THREAD's channel, and the website is its own door.
        // A booking the website's chat made was filed as 'messenger', so the
        // owner asking "is the chat widget on my site worth anything?" had no
        // way to answer — the same hole Instagram used to have.
        const bookedVia = ctx?.channel === 'instagram' ? 'instagram' : ctx?.channel === 'web' ? 'web' : 'messenger';
        // Guests first, the customer last: the one confirmation (theirs) goes
        // out only once everybody is in. A guest carries no contact of their
        // own — the person chatting is the group's contact.
        const guestIds: string[] = [];
        try {
          for (const g of guests) {
            const gb = await this.bookings.createForTenant(tenantId, {
              serviceId: g.ids[0], ...(g.ids.length > 1 ? { serviceIds: g.ids } : {}), startTime,
              customerFirstName: g.firstName, partySize, groupId,
              notes: aiBookingNote({ channel, lang: noteLang, phone, partyNames, services: await this.serviceNames(tenantId, g.ids), request: request ? `(${firstName}) ${request}` : null }),
            } as CreateBookingDto, null, bookedVia, null, { autoAssign: true, groupGuest: true });
            const gid = (gb as { id?: string }).id;
            if (gid) guestIds.push(gid);
          }
        } catch (e) {
          if (guestIds.length) {
            await this.prisma.appointment.updateMany({ where: { tenantId, id: { in: guestIds } }, data: { status: AppointmentStatus.CANCELLED } }).catch(() => undefined);
          }
          throw e;
        }
        let booking: Awaited<ReturnType<BookingsService['createForTenant']>>;
        try {
          booking = await this.bookings.createForTenant(tenantId, dto, null, bookedVia);
        } catch (e) {
          if (guestIds.length) {
            await this.prisma.appointment.updateMany({ where: { tenantId, id: { in: guestIds } }, data: { status: AppointmentStatus.CANCELLED } }).catch(() => undefined);
          }
          throw e;
        }
        const b = booking as { id?: string; customerId?: string | null };
        // The one moment this page-scoped id and a real customer are provably
        // the same person: they just gave a name and a phone and a Customer row
        // came back. Stamp it now — every other way of linking them is a guess,
        // and a wrong guess shows one customer another customer's history.
        if (b.customerId && ctx?.threadId) {
          await this.prisma.messengerThread.update({
            where: { id: ctx.threadId }, data: { customerId: b.customerId } as never,
          }).catch(() => undefined);
        }
        this.logger.log(`bot booking CREATED id=${b.id} start=${startTime} local="${local}" tz=${tz} service=${serviceId} phone=…${phone.slice(-4)}`);
        // Auto-assign a technician (fair rotation) when the salon runs in auto mode —
        // same as the public web flow — so AI bookings don't land unassigned.
        if (b.id) {
          try {
            const rules = await this.settings.getBookingRules(tenantId);
            if (rules.assignmentMode === 'auto') await this.bookings.autoAssignForTenant(tenantId, b.id);
          } catch { /* best-effort: the booking is already created */ }
        }
        const manageUrl = b.id ? this.bookings.buildApptManageUrl(b.id) : '';
        // Remember this visit for the rest of the run: the merge check above
        // reads it, and the link below is appended by US rather than left to
        // the model to remember.
        if (b.id && ctx?.threadId) {
          await this.rememberBookedHere(tenantId, ctx.threadId, [b.id, ...guestIds]).catch(() => undefined);
        }
        if (b.id && ctx) {
          ctx.booked = {
            id: b.id, phone, url: manageUrl,
            endMs: new Date((booking as { endTime?: Date }).endTime ?? startTime).getTime(),
          };
        }
        return `SUCCESS. Appointment created (id ${b.id})${ids.length > 1 ? ` with ${ids.length} services on ONE bill` : ''}${guests.length ? `, plus ${guests.length} more for ${guests.map((g) => g.firstName).join(', ')} at the same time — the whole group of ${partySize} is booked` : ''}. Thank them and confirm the service${ids.length > 1 || guests.length ? 's' : ''}, date and time back warmly in one line${manageUrl ? `, and share this link so they can view or cancel their appointment: ${manageUrl}` : ''}.`;
      }
      if (name === 'find_appointment') {
        const phone = String(input.customerPhone || '').trim();
        if (!phone) return 'Ask the customer for the phone number they booked with.';
        const found = await this.bookings.upcomingForPhone(tenantId, phone);
        const rows = isAnonymousChannel(ctx?.channel) ? visibleBookings(ctx?.channel, found, await this.bookedHere(tenantId, ctx?.threadId)) : found;
        if (found.length && !rows.length) return PRIVACY_REFUSAL;
        if (!rows.length) {
          return 'No upcoming appointment found for that number. Ask gently whether they booked under a different number, and do NOT claim they have no booking — they may have used another one.';
        }
        // The customer's own language, not Vietnamese by default: the model
        // reads this string and repeats it, so "Thứ Sáu, 03/10, 14:00" landed
        // in the middle of an English reply.
        const loc = await this.toolLocale(tenantId, ctx?.lang ?? null);
        const fmt = (d: Date) => new Intl.DateTimeFormat(loc, {
          timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: loc !== 'vi-VN',
        }).format(d);
        return JSON.stringify(rows.map((r) => ({
          appointmentId: r.id,
          service: r.service?.name ?? '',
          when: fmt(r.startTime),
          // A SALON-LOCAL wall string alongside the human form: the model
          // builds "dời sang cùng giờ thứ 7" from this, and reschedule's
          // wallToUtcISO reads its input as salon wall time — handing it UTC
          // here rebooked a 2pm customer at 7pm.
          startsAtLocalIso: new Intl.DateTimeFormat('sv-SE', {
            timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
          }).format(new Date(r.startTime)).replace(' ', 'T'),
          staff: r.assignedStaff?.firstName ?? null,
        })));
      }

      if (name === 'reschedule_appointment') {
        const id = String(input.appointmentId || '').trim();
        const phone = String(input.customerPhone || '').trim();
        const local = String(input.localDateTime || '').trim();
        if (!id || !phone || !local) return 'Missing the appointment id, the phone, or the new time; ask for what is missing.';
        if (!mayChangeBooking(ctx?.channel, id, await this.bookedHere(tenantId, ctx?.threadId))) return PRIVACY_REFUSAL;
        const r = await this.bookings.selfReschedule({
          tenantId, appointmentId: id, phone, newStartIso: wallToUtcISO(local, tz), by: 'messenger',
        });
        if (!r.ok) {
          // The refusal sentence is written by the rule, not by the model. "It
          // is too close to your appointment" and "our policy does not allow
          // that" are different promises and only one of them is true.
          return `REFUSED (${r.code}).${sayIn(ctx?.lang ?? null)} Say this to the customer warmly and in your own voice — do not add a different reason: ${r.say}`;
        }
        const loc = await this.toolLocale(tenantId, ctx?.lang ?? null);
        const when = new Intl.DateTimeFormat(loc, {
          timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: loc !== 'vi-VN',
        }).format(r.startTime as Date);
        return `SUCCESS. The appointment has been moved to ${when} and the salon calendar is already updated. Confirm the new day and time back warmly in one line, and say a new confirmation is on the way.`;
      }

      if (name === 'cancel_appointment') {
        const id = String(input.appointmentId || '').trim();
        const phone = String(input.customerPhone || '').trim();
        if (!id || !phone) return 'Missing the appointment id or the phone; ask for what is missing.';
        if (!mayChangeBooking(ctx?.channel, id, await this.bookedHere(tenantId, ctx?.threadId))) return PRIVACY_REFUSAL;
        const r = await this.bookings.selfCancel({ tenantId, appointmentId: id, phone, by: 'messenger' });
        if (!r.ok) {
          // The refusal sentence is written by the rule, not by the model —
          // same words the hotline says, for the same situation.
          return `REFUSED (${r.code}).${sayIn(ctx?.lang ?? null)} Say this to the customer warmly and in your own voice — do not add a different reason: ${r.say}`;
        }
        const loc = await this.toolLocale(tenantId, ctx?.lang ?? null);
        const when = r.startTime ? new Intl.DateTimeFormat(loc, {
          timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: loc !== 'vi-VN',
        }).format(r.startTime) : '';
        return `SUCCESS. The appointment${when ? ` on ${when}` : ''} is cancelled and the salon calendar is already updated. Confirm it warmly in one line and say they are welcome to book again any time.`;
      }

      if (name === 'save_birthday') {
        const phone = String(input.customerPhone || '').trim();
        const d = new Date(String(input.birthDate || '').trim());
        if (!phone || isNaN(d.getTime())) return 'Could not save the birthday; gently ask again or simply skip it.';
        await this.prisma.customer.updateMany({ where: { tenantId, phone }, data: { birthDate: d } });
        return 'SUCCESS. Birthday saved — thank the customer warmly and wish them a great day.';
      }
      if (name === 'send_photos') {
        if (!ctx?.pageToken || !ctx.senderId) return 'Could not send pictures in this chat.';
        const kind = String(input.kind || '');
        // rt232: on a sales page only our work and our posts — a price sheet only where prices may be named.
        if (ctx.mode === 'sales' && kind === 'storefront') return 'NONE — not available here. Answer in words.';
        if (ctx.mode === 'sales' && kind === 'price_list' && !(await this.salesMayQuote(tenantId))) return 'NONE — prices are given by the team after they look at the shop. Do not state a price; capture the lead.';
        // The salon's picture library first (by labels); a salon that has not
        // started one keeps the old sources below, unchanged.
        const lib = await this.libraryPhotos(tenantId, ctx, kind, input, dry).catch((e) => {
          this.logger.warn(`photo library pick failed: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
          return null;
        });
        if (lib) return lib;
        const picked = await this.photosFor(tenantId, kind, String(input.serviceName || input.query || '').trim());
        if (!picked.urls.length) {
          return kind === 'price_list' ? 'NONE — the salon has not uploaded a price-list image. Give the prices in words from get_services instead.'
            : kind === 'storefront' ? 'NONE — the salon has no storefront photo on file. Give the address in words instead.'
              : `NONE — no photos on file for "${picked.label || kind}". Say the salon will send some shortly, and continue.`;
        }
        const ch = (ctx.channel === 'instagram' || ctx.channel === 'zalo' || ctx.channel === 'web' ? ctx.channel : 'messenger') as Channel;
        let sent = 0;
        for (const url of picked.urls) {
          const r = dry ? { ok: true } : await this.sendImage(ctx.pageToken, ctx.senderId, url, ch);
          if (r.ok) sent += 1;
        }
        if (!sent) return 'ERROR — the pictures could not be delivered on this channel. Answer in words instead; do not mention pictures.';
        // Recorded on the run's context; replyAndRecord writes the turn (so
        // the inbox and the website widget show the pictures, and the next
        // prompt knows they went out) in the right place in the history.
        ctx.photos = [...(ctx.photos ?? []), { urls: picked.urls.slice(0, sent), label: picked.label || kind }];
        return `SUCCESS — ${sent} picture(s) of "${picked.label || kind}" are now in the chat, above your reply. Write ONE short line to go with them (e.g. which service they show, or a question about what they like). Do not say "attached" or describe them in detail.`;
      }
      if (name === 'save_contact') {
        // A name and a number, kept where the inbox reads them: the thread's
        // display name, and a Customer row linked to the thread (found by
        // phone, or made). Without this a website visitor who chatted and
        // left was "Khách 3f9a2c" for ever, with nothing to dial.
        const phone = String(input.phone || '').replace(/[^\d+]/g, '').trim();
        const nm = String(input.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (phone.length < 8) return 'The phone number looks incomplete; ask them to check it, or skip.';
        let customer = await this.prisma.customer.findFirst({ where: { tenantId, phone }, select: { id: true, firstName: true } }).catch(() => null);
        if (!customer) {
          const parts = nm.split(' ');
          customer = await this.prisma.customer.create({
            data: { tenantId, phone, firstName: parts[0] || 'Khách', lastName: parts.length > 1 ? parts.slice(1).join(' ') : null },
            select: { id: true, firstName: true },
          }).catch(() => null);
        }
        if (ctx?.threadId) {
          // The conversation keeps the name Facebook/Instagram shows for this
          // person. The name they typed for the booking goes to the Customer
          // record, not over the profile name — "Quỳnh Lê" turning into "Lyli"
          // in the inbox the moment she booked read as the system renaming
          // the salon's customers. Only a thread with NO name yet (a website
          // visitor, a profile Meta would not show) takes the typed one.
          const cur = await this.prisma.messengerThread.findUnique({ where: { id: ctx.threadId }, select: { senderName: true } }).catch(() => null);
          const nameless = !String(cur?.senderName ?? '').trim();
          await this.prisma.messengerThread.update({
            where: { id: ctx.threadId },
            data: { ...(nm && nameless ? { senderName: nm } : {}), ...(customer?.id ? { customerId: customer.id } : {}) } as never,
          }).catch(() => undefined);
        }
        return 'SUCCESS. Contact saved — do not repeat it back or ask for it again; carry on with what they wanted.';
      }
      return `Unknown tool ${name}.`;
    } catch (e) {
      const msg = String((e as Error).message || e).slice(0, 160);
      this.logger.warn(`bot tool ${name} FAILED: ${msg}`);
      return `ERROR — the "${name}" call failed: ${msg}. Do NOT tell the customer it succeeded. Apologize, explain briefly, and offer another time or ask for corrected details.`;
    }
  }

  /**
   * Map whatever the model produced onto a real service id: exact id, then
   * exact name, then a contains-match either way (case- and space-insensitive).
   * Returns null only when the salon genuinely has nothing resembling it.
   */
  /**
   * Which pictures answer this request — public https only, since the
   * platforms fetch them from their side. In order of what the salon has:
   *   service     the service's own photo, else posted posts that name it
   *   price_list  branding.priceListImageUrl
   *   storefront  branding.storefrontImageUrl, else the welcome hero if hosted
   *   posts       the newest posted posts' first image, filtered by a word
   * Posts older than the media-retention window are skipped: their files are
   * gone (mediaPurgedAt).
   */
  /**
   * send_photos from the salon's own library (19/11/2026). Returns the tool
   * answer, or null when this salon has no ready library picture of that kind
   * (the old sources then answer, as before). The library decides: send the
   * strong matches; send one close picture and ask; hold them for a person
   * (the salon's setting for that kind); or none — and never a picture
   * already sent in this conversation, an expired promotion, a price list
   * older than the prices, or a flagged picture without consent.
   */
  /** rt232: may this sales page name prices (owner chose "from the facts")? One salon's own row. */
  private async salesMayQuote(tenantId: string): Promise<boolean> {
    const c = await this.prisma.messengerConnection.findUnique({ where: { tenantId } }).catch(() => null) as unknown as { quotePolicy?: string } | null;
    return c?.quotePolicy === 'facts';
  }

  private async libraryPhotos(
    tenantId: string,
    ctx: { pageToken?: string; senderId?: string; channel?: string; threadId?: string; photos?: { urls: string[]; label: string }[] },
    rawKind: string,
    input: Record<string, unknown>,
    dry: boolean,
  ): Promise<string | null> {
    if (!this.photoLibrary) return null;
    const kind: PhotoKind | null = rawKind === 'service' || rawKind === 'posts' ? 'sample' : isPhotoKind(rawKind) ? rawKind : null;
    if (!kind) return null;
    const svcWords = String(input.serviceName ?? '').trim();
    const style = String(input.style ?? input.query ?? '').trim();
    const serviceId = kind === 'sample' && svcWords ? await this.resolveServiceId(tenantId, '', svcWords).catch(() => null) : null;
    const thread = ctx.threadId ? await this.prisma.messengerThread.findFirst({ where: { id: ctx.threadId, tenantId }, select: { history: true } }).catch(() => null) : null;
    const sent = sentUrls((Array.isArray(thread?.history) ? thread!.history : []) as { role?: string; images?: unknown }[]);
    for (const p of ctx.photos ?? []) for (const u of p.urls) sent.add(u);
    const words = wordsOfPhoto(serviceId ? style : `${svcWords} ${style}`);
    const got = await this.photoLibrary.pickForAi(tenantId, kind, serviceId, words, sent);
    if (!got) return null;
    const { result, rules } = got;
    const label = [svcWords, style].filter(Boolean).join(' ') || (kind === 'price_list' ? 'bảng giá' : kind === 'storefront' ? 'mặt tiền tiệm' : 'mẫu');
    if (result.decision === 'approve' || (result.decision === 'none' && !result.allSent && rules.whenNone === 'notify' && kind === 'sample')) {
      if (ctx.threadId && !dry) {
        await this.photoLibrary.addPending(tenantId, ctx.threadId, result.picked.map((p) => p.item.id), label);
        this.events.publish(tenantId, 'message');
      }
      return result.decision === 'approve' ? photoToolAnswer(result, 0, label) : photoToolAnswer(result, 0, label);
    }
    if (result.decision !== 'send' && result.decision !== 'ask') return photoToolAnswer(result, 0, label);
    if (!ctx.pageToken || !ctx.senderId) return 'Could not send pictures in this chat.';
    // The last look: the AI checks the chosen samples against the words asked for.
    if (kind === 'sample' && words.length && !dry) {
      const kept = await this.photoLibrary.verifyPicks(tenantId, result.picked, label).catch(() => result.picked);
      if (!kept.length) return photoToolAnswer({ ...result, decision: 'none', picked: [] }, 0, label);
      result.picked = kept;
    }
    const ch = (ctx.channel === 'instagram' || ctx.channel === 'zalo' || ctx.channel === 'web' ? ctx.channel : 'messenger') as Channel;
    const okIds: string[] = [];
    const okUrls: string[] = [];
    for (const p of result.picked) {
      const r = dry ? { ok: true } : await this.sendImage(ctx.pageToken, ctx.senderId, p.item.url, ch);
      if (r.ok) { okIds.push(p.item.id); okUrls.push(p.item.url); }
    }
    if (okUrls.length) {
      ctx.photos = [...(ctx.photos ?? []), { urls: okUrls, label }];
      if (!dry) {
        await this.photoLibrary.markSent(tenantId, okIds);
        await this.photoLibrary.logAiSend(tenantId, ctx.threadId ?? null, okIds, `${result.decision}: ${label}`);
        if (ctx.threadId) await this.photoLibrary.clearPending(tenantId, ctx.threadId);
      }
    }
    return photoToolAnswer(result, okUrls.length, label);
  }

  private async photosFor(tenantId: string, kind: string, q: string): Promise<{ urls: string[]; label: string }> {
    const https = (u: unknown): u is string => typeof u === 'string' && /^https:\/\//i.test(u) && !/\.svg(\?|$)/i.test(u);
    const uniq = (arr: string[]) => Array.from(new Set(arr)).slice(0, 3);
    if (kind === 'price_list' || kind === 'storefront') {
      const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } }).catch(() => null);
      const b = this.settings.brandingFrom(t?.branding) as unknown as { priceListImageUrl?: string; storefrontImageUrl?: string; welcomeImageUrl?: string };
      if (kind === 'price_list') return { urls: https(b.priceListImageUrl) ? [b.priceListImageUrl] : [], label: 'bảng giá' };
      const u = https(b.storefrontImageUrl) ? b.storefrontImageUrl : https(b.welcomeImageUrl) ? b.welcomeImageUrl : null;
      return { urls: u ? [u] : [], label: 'mặt tiền tiệm' };
    }
    const postsWith = async (word: string): Promise<string[]> => {
      const rows = await this.prisma.scheduledPost.findMany({
        where: { tenantId, status: 'posted', mediaPurgedAt: null, ...(word ? { message: { contains: word, mode: 'insensitive' } } : {}) },
        orderBy: { postedAt: 'desc' }, take: 12,
        select: { media: true, imageUrl: true },
      }).catch(() => []) as { media?: unknown; imageUrl?: string | null }[];
      const out: string[] = [];
      for (const r of rows) {
        const media = Array.isArray(r.media) ? r.media as { url?: string; kind?: string }[] : [];
        const first = media.find((m) => m.kind === 'image' && https(m.url))?.url ?? (https(r.imageUrl) ? r.imageUrl : null);
        if (first) out.push(first);
      }
      return out;
    };
    if (kind === 'posts') return { urls: uniq(await postsWith(q)), label: q ? `ảnh ${q}` : 'ảnh gần đây' };
    if (kind === 'service') {
      const id = q ? await this.resolveServiceId(tenantId, '', q) : null;
      const svc = id ? await this.prisma.service.findFirst({ where: { id, tenantId }, select: { name: true, imageUrl: true } }).catch(() => null) : null;
      const label = svc?.name || q || 'dịch vụ';
      const own = svc && https(svc.imageUrl) ? [svc.imageUrl] : [];
      const more = own.length < 3 ? await postsWith(svc?.name || q) : [];
      return { urls: uniq([...own, ...more]), label };
    }
    return { urls: [], label: '' };
  }

  /** The coded menu and the team, for the shared party arithmetic. */
  private async partyCtx(tenantId: string): Promise<{ menu: { id: string; name: string; minutes: number }[]; staff: { id: string; firstName: string; lastName: string | null }[] }> {
    const [rows, staff] = await Promise.all([
      this.prisma.service.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true, durationMinutes: true }, orderBy: { name: 'asc' }, take: 250 }),
      this.prisma.staffMember.findMany({ where: { tenantId, isActive: true, takesAppointments: true }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: 'asc' }, take: 60 }).catch(() => []),
    ]);
    return { menu: rows.map((r) => ({ id: r.id, name: r.name, minutes: r.durationMinutes > 0 ? r.durationMinutes : 30 })), staff };
  }

  private async serviceNames(tenantId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows: { id: string; name: string }[] = await this.prisma.service.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }).catch(() => []);
    return ids.map((id) => rows.find((r) => r.id === id)?.name).filter((x): x is string => !!x);
  }

  /** The active extras this salon offers on these services: their own, their categories', and the whole-menu ones. */
  private async addonsOffered(tenantId: string, serviceIds: string[]): Promise<{ id: string; name: string }[]> {
    const svcs = await this.prisma.service.findMany({ where: { tenantId, id: { in: serviceIds } }, select: { id: true, categoryId: true } });
    const cats = svcs.map((s) => s.categoryId).filter((c): c is string => !!c);
    const rows = await this.prisma.serviceAddon.findMany({
      where: { tenantId, isActive: true, OR: [{ serviceId: { in: serviceIds } }, { serviceId: null, categoryId: null }, ...(cats.length ? [{ serviceId: null, categoryId: { in: cats } }] : [])] } as never,
      select: { id: true, name: true },
    }).catch(() => [] as { id: string; name: string }[]);
    return rows;
  }

  private async resolveServiceId(tenantId: string, id: string, name: string): Promise<string | null> {
    const rows = await this.prisma.service.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, name: true },
    });
    if (id && rows.some((r) => r.id === id)) return id;
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const want = norm(name);
    if (!want) return null;
    const exact = rows.find((r) => norm(r.name) === want);
    if (exact) return exact.id;
    // Among loose matches take the closest in length. "manicure" must not land
    // on "Shellac French Manicure" and quietly bill the customer twice the price.
    const partial = rows
      .filter((r) => norm(r.name).includes(want) || want.includes(norm(r.name)))
      .sort((a, b) => Math.abs(norm(a.name).length - want.length) - Math.abs(norm(b.name).length - want.length))[0];
    if (partial) {
      this.logger.log(`service id recovered by name: "${name}" -> ${partial.name}`);
      return partial.id;
    }
    return null;
  }

  /** Best-effort profile lookup (User Profile API): the customer's display name.
   *  Works for app-role users in dev mode and for all users once pages_messaging
   *  is approved. Falls back to null — callers keep showing the PSID. */
  // Per-thread cooldown for profile lookups (in-memory; resets on restart).
  private readonly nameLookupTriedAt = new Map<string, number>();
  /**
   * The last thing Facebook sent us for each Page, kept in memory: when, how
   * many events since the server started, and which lane it came down
   * (messaging / standby / echo). "Is Facebook sending anything at all?" is
   * the first question when an inbox stays empty, and until now the only
   * answer was in the Render logs.
   */
  readonly webhookTrace = new Map<string, { at: number; count: number; lane: 'messaging' | 'standby' | 'echo' | 'other' | 'feed'; preview: string }>();
  /** POSTs to the webhook whose X-Hub-Signature-256 did not match FB_APP_SECRET — Meta IS sending, but from a different app than ours. */
  readonly rejectedWebhooks = { count: 0, at: 0 as number };
  /** When this process started — "no event since the server started" means nothing when that was two minutes ago. */
  readonly startedAt = Date.now();
  noteRejectedWebhook(): void { this.rejectedWebhooks.count += 1; this.rejectedWebhooks.at = Date.now(); }
  /** Pages whose events arrived with no messengerPage row to route them (another salon's Page, or a Page detached since). */
  readonly unroutedWebhooks = new Map<string, { at: number; count: number }>();
  private traceWebhook(entryId: string, lane: 'messaging' | 'standby' | 'echo' | 'other' | 'feed', preview: string) {
    const cur = this.webhookTrace.get(entryId);
    this.webhookTrace.set(entryId, { at: Date.now(), count: (cur?.count ?? 0) + 1, lane, preview: preview.slice(0, 60) });
    // Also in the database, at most once a minute per Page: the webhook may
    // land on one API process while the Messenger page asks another, which
    // then showed "no event yet" for a Page that was receiving fine. Never the text.
    const last = this.webhookPersistAt.get(entryId) ?? 0;
    if (Date.now() - last < 60_000) return;
    this.webhookPersistAt.set(entryId, Date.now());
    void (async () => {
      const page = await this.pageByEntry(entryId).catch(() => null);
      if (!page) return;
      const value = { at: new Date().toISOString(), lane, entryId } as unknown as Prisma.InputJsonValue;
      await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId: page.tenantId, key: WEBHOOK_LAST_KEY } }, update: { value }, create: { tenantId: page.tenantId, key: WEBHOOK_LAST_KEY, value } });
    })().catch(() => undefined);
  }
  private readonly webhookPersistAt = new Map<string, number>();

  /**
   * Names for many conversations in ONE call, the way Business Suite gets them.
   *
   * WHY NOT THE USER PROFILE API
   *
   * `GET /{psid}?fields=first_name` is the endpoint this used, and it is the
   * restricted one: Meta's docs say that when you are not allowed to see a
   * profile it returns an EMPTY OBJECT, not an error. So it failed silently for
   * most people and the inbox showed a column of identical rows called
   * "Customer" — while Meta Business Suite, looking at the same Page, showed
   * "Hai Cao" and "Rayy Smith" with photographs. Business Suite is not using
   * that endpoint.
   *
   * `GET /{page-id}/conversations?fields=participants` is what does work. It is
   * the Page's own inbox, the permissions are the ones already approved
   * (pages_messaging, pages_read_engagement, pages_manage_metadata), and one
   * call names a whole screen of conversations instead of one.
   *
   * Returns a map of PSID → name. Never throws; an empty map simply means the
   * existing placeholder stands.
   */
  /**
   * The WHOLE conversation, read back from Meta.
   *
   * WHY THIS EXISTS
   *
   * What the inbox used to display was `thread.history` — a rolling buffer of
   * the last 12 turns. That buffer is not a transcript. It exists so the bot
   * has something to remember; it is capped on purpose, because feeding an
   * entire year of chat into a language model on every reply is slow and
   * expensive.
   *
   * Displaying it was the mistake. A conversation opened in the inbox showed
   * whatever happened to be left in the AI's short-term memory, so long threads
   * appeared cut off in the middle, and a conversation whose row was created by
   * the name backfill (which reads the Page's conversation list, not the
   * webhook) opened completely blank — a customer visibly there in the list,
   * with a message showing, and nothing at all when you clicked.
   *
   * So the two are now separated:
   *   thread.history  → what the BOT remembers      (12 turns, unchanged)
   *   this function   → what the PERSON reads       (the real transcript)
   *
   * This is what Pancake and Business Suite do: they do not keep their own copy
   * of a conversation, they read the Page's. The permissions are the ones
   * already approved (pages_messaging, pages_read_engagement).
   *
   * Never throws. If Meta cannot be reached the caller keeps the local buffer,
   * because a screen that shows something incomplete is repairable and a screen
   * that shows nothing looks like a lost customer.
   */
  private async fetchMetaHistory(
    pageId: string, pageToken: string, psid: string,
    platform: 'MESSENGER' | 'INSTAGRAM' = 'MESSENGER',
    // Every id the salon writes under: the Facebook Page AND the Instagram
    // professional account. On Instagram the business's messages are `from`
    // the IG id, never the Page id — see metaRole for the bug that caused.
    ownIds: readonly (string | null | undefined)[] = [],
  ): Promise<Turn[] | null> {
    const own = new Set<string>([pageId, ...ownIds].map((x) => String(x ?? '').trim()).filter(Boolean));
    try {
      // user_id narrows the Page's conversation list to this one customer, so
      // this is a single request rather than a walk over every conversation.
      // rt229: photos, stickers and voice notes too — they used to be dropped,
      // and a conversation of nail pictures read as a handful of words. If Meta
      // refuses the richer ask, the plain one is tried before giving up.
      const ask = (fields: string) => `${GRAPH}/${encodeURIComponent(pageId)}/conversations`
        + `?platform=${platform}&user_id=${encodeURIComponent(psid)}`
        + `&fields=messages.limit(100){${fields}}`
        + `&access_token=${encodeURIComponent(pageToken)}`;
      type MetaPage = {
        data?: { messages?: { data?: (GraphMsg & { from?: { id?: string } })[]; paging?: { next?: string } } }[];
        error?: { message?: string };
      };
      // rt225: never wait on Meta for ever — a hung Graph call held the whole
      // conversation on "loading" (the permanent log fills in meanwhile).
      let j = (await fetch(ask(GRAPH_MSG_FIELDS), { signal: AbortSignal.timeout(7_000) }).then((r) => r.json()).catch(() => ({}))) as MetaPage;
      if (j.error) j = (await fetch(ask(GRAPH_MSG_FIELDS_PLAIN), { signal: AbortSignal.timeout(6_000) }).then((r) => r.json()).catch(() => ({}))) as MetaPage;
      if (j.error) {
        this.logger.warn(`history fetch failed for ${pageId}/${psid}: ${(j.error.message || '').slice(0, 140)}`);
        return null;
      }
      const msgs = j.data?.[0]?.messages?.data;
      if (!Array.isArray(msgs)) return null;

      // One more page when there is one — 200 messages covers months of a
      // salon conversation. "Không đầy đủ" was the owner's exact complaint,
      // and 60 was an arbitrary first guess, not a limit Meta imposes.
      // rt225: up to 5 pages (500 messages), 10 s in all — older still comes
      // from the permanent log, which keeps everything ever copied.
      let next = j.data?.[0]?.messages?.paging?.next;
      const until = Date.now() + 10_000;
      for (let page = 1; next && page < 5 && Date.now() < until; page += 1) {
        try {
          const r2 = await fetch(next, { signal: AbortSignal.timeout(6_000) });
          const j2 = (await r2.json().catch(() => ({}))) as { data?: (GraphMsg & { from?: { id?: string } })[]; paging?: { next?: string } };
          if (!Array.isArray(j2.data) || !j2.data.length) break;
          msgs.push(...j2.data.slice(0, 100));
          next = j2.paging?.next;
        } catch { break; /* what came so far still stands */ }
      }

      // Meta writes its own notes into the Page inbox — "Beathe đã trả lời
      // một quảng cáo" when a customer arrives from an ad — in the PAGE
      // ADMIN's language. Shown as a bubble they read as the bot speaking
      // Vietnamese to an American customer. They are Meta's, not ours: dropped.
      const metaNote = /(đã trả lời (một )?quảng cáo|replied to (your|an|the) ad\b|responded to (your|an|the) ad\b|đã phản hồi quảng cáo)/i;
      const turns: Turn[] = msgs
        .map((m) => ({ m, line: graphLine(m, metaRole(m.from?.id, psid, own) === 'assistant') }))
        .filter((x): x is { m: typeof msgs[number]; line: { content: string; images: string[] } } => !!x.line)
        .filter(({ m }) => !(metaRole(m.from?.id, psid, own) === 'assistant' && metaNote.test(String(m.message ?? ''))))
        .map(({ m, line }) => ({
          // Anything the salon sent — the bot's replies and the staff's
          // replies both go out through the Page (or the IG account), so Meta
          // cannot tell them apart and neither can this. They are merged back
          // in below. metaRole, not `=== pageId`: on Instagram the business
          // writes as its IG id, and the Page-id test tagged every bot reply
          // as the customer's.
          role: metaRole(m.from?.id, psid, own) as Turn['role'],
          content: line.content,
          ...(line.images.length ? { images: line.images } : {}),
          at: m.created_time ? new Date(m.created_time).toISOString() : undefined,
          // Carried so mergeHistory can say which Page messages a PERSON typed
          // by matching ids instead of matching text. Text matching marked
          // every "Thank you" the bot ever sent as staff the moment a
          // receptionist typed the same two words.
          ...(m.id ? { messageId: String(m.id) } : {}),
        }))
        // Meta returns newest first; people read oldest first.
        .reverse();

      return turns;
    } catch (e) {
      this.logger.warn(`history fetch threw for ${pageId}/${psid}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  private async fetchNamesForPage(pageId: string, pageToken: string, platform: 'MESSENGER' | 'INSTAGRAM' = 'MESSENGER'): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    try {
      const url = `${GRAPH}/${encodeURIComponent(pageId)}/conversations`
        // Instagram participants are described by username; Messenger's by name.
        // Asked for explicitly only on Instagram — `username` is not a field of
        // a Messenger participant and Graph refuses the whole call over it.
        + `?platform=${platform}&fields=${platform === 'INSTAGRAM' ? 'participants{id,username}' : 'participants'}&limit=100&access_token=${encodeURIComponent(pageToken)}`;
      const r = await fetch(url);
      const j = (await r.json().catch(() => ({}))) as {
        data?: { participants?: { data?: { id?: string; name?: string; username?: string }[] } }[];
        error?: { message?: string; code?: number };
      };
      if (j.error) {
        this.logger.warn(`conversations lookup failed for page ${pageId}: ${(j.error.message || '').slice(0, 140)}`);
        return out;
      }
      for (const conv of j.data ?? []) {
        for (const p of conv.participants?.data ?? []) {
          // Every conversation lists the Page itself as a participant. Skip it,
          // or every thread would be named after the salon.
          if (!p?.id || p.id === pageId) continue;
          // Instagram participants often carry only a `username` — no `name` —
          // which is why IG threads sat in the inbox as "Customer 383843".
          const name = String(p.name ?? '').trim() || (String(p.username ?? '').trim() ? `@${String(p.username).trim()}` : '');
          if (name) out.set(String(p.id), name);
        }
      }
      this.logger.log(`conversations lookup: ${out.size} name(s) for page ${pageId}`);
      return out;
    } catch (e) {
      this.logger.warn(`conversations lookup threw for page ${pageId}: ${String(e).slice(0, 120)}`);
      return out;
    }
  }

  private async fetchSenderName(pageToken: string, psid: string): Promise<string | null> {
    try {
      const r = await fetch(`${GRAPH}/${psid}?fields=first_name,last_name,name&access_token=${encodeURIComponent(pageToken)}`);
      const j = (await r.json().catch(() => ({}))) as { first_name?: string; last_name?: string; name?: string; error?: { message?: string; code?: number } };
      if (j.error) {
        // Visible in server logs: usually means the PSID user has no app role yet
        // (User Profile API is role-gated until pages_messaging is approved).
        this.logger.warn(`profile lookup failed for PSID …${psid.slice(-6)}: ${(j.error.message || '').slice(0, 120)}`);
        return null;
      }
      const name = ([j.first_name, j.last_name].filter(Boolean).join(' ').trim()) || (j.name || '').trim();
      if (!name) {
        // Meta's own docs: "If you are not allowed to view the person's profile,
        // an empty object is returned." NOT an error — an empty 200. The check
        // above only logged the `error` branch, so the case that actually
        // happens logged nothing at all and there was no way to tell "Meta said
        // no" from "the request never ran". Two known causes: the account was
        // created with a phone number rather than a Facebook account (their
        // error 2018218), or the person never opted in by messaging the Page.
        this.logger.warn(`profile lookup returned nothing for PSID …${psid.slice(-6)} — Meta withheld the name (empty object, not an error)`);
      }
      return name || null;
    } catch (e) {
      this.logger.warn(`profile lookup threw for PSID …${psid.slice(-6)}: ${String(e).slice(0, 120)}`);
      return null;
    }
  }

  // ---- Facebook Send API ---------------------------------------------------
  /**
   * Publish the page's Messenger Profile: the intro-screen greeting (visible
   * before any message is sent) and the Get Started button (whose tap is our
   * cue to speak first). Re-run on every settings save — Meta stores it
   * page-side, so it must be pushed, not just kept in our DB. Best-effort.
   */
  private async setupMessengerProfile(pageToken: string, greeting: string | null): Promise<void> {
    // The intro screen allows 160 chars. A hard slice chops mid-sentence and
    // looks broken on the very first thing a customer reads — greedily take
    // WHOLE sentences while they fit, fall back to a word-boundary cut.
    const full = (greeting || '').trim();
    let intro = '';
    if (full) {
      for (const sen of full.split(/(?<=[.!?…ạ!?])\s+/)) {
        const next = intro ? `${intro} ${sen}` : sen;
        if (next.length > 160) break;
        intro = next;
      }
      if (!intro) {
        const cut = full.slice(0, 159);
        const sp = cut.lastIndexOf(' ');
        intro = (sp > 60 ? cut.slice(0, sp) : cut) + '…';
      }
    }
    // No greeting of the salon's own → the Page's Messenger intro is left
    // exactly as the owner set it on Facebook. Writing a Lumio default here
    // overwrote salons' own intro text the moment a Page was connected.
    if (!intro) return;
    const profileUrl = `https://graph.facebook.com/v21.0/me/messenger_profile?access_token=${encodeURIComponent(pageToken)}`;
    await fetch(profileUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ greeting: [{ locale: 'default', text: intro }] }),
      signal: AbortSignal.timeout(10_000),
    }).then(async (r) => {
      if (!r.ok) this.logger.warn(`messenger_profile ${r.status}: ${(await r.text().catch(() => '')).slice(0, 120)}`);
    }).catch(() => undefined);
    // NO "Get Started" button: it is one extra tap between a curious customer
    // and the conversation. Without it the composer shows immediately under
    // the greeting text — they just type, and the AI answers in seconds.
    // (Meta sends no event on merely opening the chat, so a bot can never
    // truly speak first; the intro-screen greeting is that first word.)
    await fetch(profileUrl, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fields: ['get_started'] }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  }

  /** Native Messenger carousel: one card per package — the polished look a
   *  text wall can never match. Tagged like sendText so the echo is ours. */
  private async sendCards(
    pageToken: string,
    recipientId: string,
    cards: { title: string; subtitle: string; image_url?: string; buttons: unknown[] }[],
  ): Promise<void> {
    try {
      const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(pageToken)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: recipientId },
          messaging_type: 'RESPONSE',
          message: {
            metadata: 'LUMIO_BOT',
            attachment: { type: 'template', payload: { template_type: 'generic', image_aspect_ratio: 'horizontal', elements: cards.slice(0, 10) } },
          },
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const outCards = (await res.json().catch(() => ({}))) as { message_id?: string };
      this.rememberSentMid(outCards.message_id);
    } catch (e) {
      this.logger.warn(`Send cards failed: ${String(e).slice(0, 120)}`);
    }
  }

  /** Reject after `ms` so one hung network call can never swallow a reply. */
  private withDeadline<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      timer.unref?.();
      work.then(
        (v) => { clearTimeout(timer); resolve(v); },
        (e) => { clearTimeout(timer); reject(e); },
      );
    });
  }

  /**
   * Returns whether the mouth accepted the message. Only Zalo reports a
   * refusal (its API answers 200 with an error body); the Graph path keeps
   * its long-standing fire-and-forget contract and always reports ok.
   */
  /**
   * One picture to the customer. Messenger and Instagram take an image
   * attachment by URL (Meta fetches it, so it must be public https); Zalo has
   * its media template; the website widget reads the picture from the
   * history turn the caller records, so there is nothing to send.
   */
  private async sendImage(pageToken: string, recipientId: string, url: string, channel?: Channel): Promise<{ ok: boolean; error?: string }> {
    if (!/^https:\/\//i.test(url)) return { ok: false, error: 'not a public https url' };
    if (channel === 'zalo') {
      const r = await sendZaloImage(pageToken, recipientId, url);
      if (!r.ok) this.logger.warn(`Zalo image send failed: ${String(r.error).slice(0, 120)}`);
      return r;
    }
    if (channel === 'web') return { ok: true };
    try {
      const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(pageToken)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: recipientId }, messaging_type: 'RESPONSE',
          message: { attachment: { type: 'image', payload: { url, is_reusable: true } }, metadata: 'LUMIO_BOT' },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const out = (await res.json().catch(() => ({}))) as { message_id?: string; error?: { message?: string } };
      if (out.error) { this.logger.warn(`image send refused: ${String(out.error.message).slice(0, 120)}`); return { ok: false, error: out.error.message }; }
      this.rememberSentMid(out.message_id);
      return { ok: true };
    } catch (e) {
      this.logger.warn(`image send failed: ${String(e).slice(0, 120)}`);
      return { ok: false, error: String(e) };
    }
  }

  /**
   * NHẮN LẠI KHÁCH IM LẶNG — the follow-up for a booking chat that went quiet.
   *
   * Opt-in per salon (settings key chat_followup, OFF until the salon turns
   * it on in Messenger settings). The rules — Meta's 24-hour window, we spoke
   * last, nothing booked, no human on the thread, opt-out words, the salon's
   * hours, at most 1–2 nudges — live in ./followup and are tested there; this
   * gathers each thread's facts, asks decideFollowUp, and sends. Messenger and
   * Instagram only: the website chat has nobody to reach once the tab is
   * closed, and Zalo has its own sending rules. Every read and write is scoped
   * to the salon the thread belongs to.
   */
  private followUpRunning = false;

  async sendFollowUpsEverywhere(now: Date = new Date()): Promise<{ sent: number; salons: number }> {
    if (this.followUpRunning) return { sent: 0, salons: 0 };
    this.followUpRunning = true;
    try {
      // Only salons that switched it on — one cheap query, not one per salon.
      const rows = await this.prisma.setting.findMany({ where: { key: CHAT_FOLLOWUP_KEY }, select: { tenantId: true, value: true } });
      const on = rows.filter((r) => followUpSettingsFrom(r.value).enabled).map((r) => r.tenantId);
      let sent = 0;
      for (const tenantId of on) {
        sent += await this.sendFollowUpsFor(tenantId, now).catch((e) => {
          this.logger.warn(`follow-up sweep failed for ${tenantId}: ${String(e).slice(0, 120)}`);
          return 0;
        });
      }
      return { sent, salons: on.length };
    } finally {
      this.followUpRunning = false;
    }
  }

  async sendFollowUpsFor(tenantId: string, now: Date = new Date()): Promise<number> {
    // rt270: a salon on saved answers only gets no follow-up lines either.
    if (await this.answersOnlyOn(tenantId)) return 0;
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_FOLLOWUP_KEY }, select: { value: true } }).catch(() => null);
    const settings = followUpSettingsFrom(row?.value);
    if (!settings.enabled) return 0;
    // A booking bot only — the sales bot (Lumio's own page) has its own lead flow.
    const conn = await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { enabled: true, botMode: true } as never }).catch(() => null) as { enabled?: boolean; botMode?: string } | null;
    if (!conn?.enabled || (conn.botMode && conn.botMode !== 'booking')) return 0;
    const tz = await this.tzOf(tenantId);
    const salonHour = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now)) % 24;
    if (salonHour < settings.hourFrom || salonHour >= settings.hourTo) return 0;
    const minWait = Math.min(settings.firstAfterMin, settings.secondAfterMin > 0 ? settings.secondAfterMin : settings.firstAfterMin);

    const threads = await this.prisma.messengerThread.findMany({
      where: {
        tenantId,
        channel: { in: ['messenger', 'instagram'] },
        status: 'open',
        handoff: false,
        lastCustomerAt: { gte: new Date(now.getTime() - WINDOW_MS) },
        lastMessageAt: { lte: new Date(now.getTime() - minWait * 60_000) },
      } as never,
      select: { id: true, pageId: true, senderId: true, history: true, summary: true, handoff: true, assignedUserId: true, lastCustomerAt: true, lastMessageAt: true, customerId: true, channel: true } as never,
      take: 200,
    }) as unknown as {
      id: string; pageId: string; senderId: string; history: unknown; summary: string | null; handoff: boolean;
      assignedUserId: string | null; lastCustomerAt: Date | null; lastMessageAt: Date | null; customerId: string | null; channel: string;
    }[];

    let sent = 0;
    for (const t of threads) {
      const history = (Array.isArray(t.history) ? t.history : []) as Turn[];
      // Booked from this conversation: the customer it is linked to has a live
      // appointment made since the chat began. Nudging them would read as
      // "you were not listening". A failed lookup counts as booked — silence
      // is the safe side.
      const booked = t.customerId
        ? (await this.prisma.appointment.count({
          where: {
            tenantId, customerId: t.customerId,
            createdAt: { gte: new Date((t.lastCustomerAt ?? now).getTime() - WINDOW_MS) },
            status: { notIn: ['CANCELLED'] },
          } as never,
        }).catch(() => 1)) > 0
        : false;
      const state = threadStateFrom({
        history: history as unknown as StoredTurn[],
        lastCustomerAt: t.lastCustomerAt, lastMessageAt: t.lastMessageAt,
        handoff: t.handoff, assigned: Boolean(t.assignedUserId), booked,
      });
      const d = decideFollowUp(state, settings, now, salonHour);
      if (!d.send) continue;

      // The page must belong to THIS salon — a thread never borrows another
      // tenant's token.
      const pg = await this.prisma.messengerPage.findFirst({ where: { pageId: t.pageId, tenantId }, select: { pageToken: true, enabled: true } }).catch(() => null);
      const legacy = pg ? null : await this.prisma.messengerConnection.findFirst({ where: { tenantId, pageId: t.pageId }, select: { pageToken: true, enabled: true } }).catch(() => null);
      const token = pg?.pageToken || legacy?.pageToken;
      if (!token || (pg ? !pg.enabled : !legacy?.enabled)) continue;

      const lang = conversationLang(history.filter((h) => h.role === 'user').map((h) => String(h.content ?? ''))) ?? await this.defaultLangOf(tenantId);
      // The salon's own wording first; never a sentence this thread already got.
      const text = contextualNudge(state.lastBotText, lang === 'vi', d.nth, {
        custom: { vi: settings.messageVi, en: settings.messageEn, vi2: settings.messageVi2, en2: settings.messageEn2 },
        sent: state.sentNudges,
      });
      if (!text) continue;
      // The same last door as every reply (./outbound-guard): a reminder that
      // says what the owner forbade is not sent.
      const ownerList = this.instructions ? await this.instructions.allFor(tenantId).catch(() => []) : [];
      if (!outboundVerdict(text, ownerList).ok) { this.logger.warn(`follow-up held back on thread ${t.id}`); continue; }
      const r = await this.sendText(token, t.senderId, text, t.channel === 'instagram' ? 'instagram' : 'messenger', tenantId);
      if (!r.ok) continue;
      await this.appendTurns(t.id, history, this.threadSummary(t), [{ role: 'assistant', content: text, at: now.toISOString(), nudge: true }]);
      this.events.publish(tenantId, 'message');
      sent += 1;
      this.logger.log(`follow-up #${d.nth} sent on thread ${t.id} (${t.channel})`);
    }
    return sent;
  }

  private async sendText(
    pageToken: string, recipientId: string, text: string, channel?: Channel, tenantId?: string,
    /** When the customer last wrote, and a check that sending is still wanted — for the ad-greeting retry (./send-errors). */
    hold?: { customerAt?: number | null; stillWanted?: () => Promise<boolean>; /** one resend, no waiting (the scheduled resend) */ quick?: boolean },
    /** The approved reply style (./reply-style): up to two bubbles, tap buttons under the last. */
    style?: { bubbles?: boolean; choices?: string[] },
  ): Promise<{ ok: boolean; error?: string; retryable?: boolean; tries?: number; refusal?: { code: string; meta: string; reason: string; windowClosed: boolean } }> {
    // Zalo is a different mouth entirely: its own endpoint, its own auth
    // header, no echo/mid machinery (Zalo webhooks do not echo our sends).
    // Zalo and the website chat have no tap buttons: the options become one plain line.
    if ((channel === 'zalo' || channel === 'web') && style?.choices?.length) text = `${text}\n\n${choicesAsText(style.choices)}`;
    if (channel === 'zalo') {
      const r = await sendZaloText(pageToken, recipientId, text);
      if (tenantId) await this.traceZaloSend(tenantId, r);
      if (r.ok) return r;
      this.logger.warn(`Zalo send failed: ${String(r.error).slice(0, 120)}`);
      // Kept and sent again on the schedule, like Messenger (./late-resend).
      const zr = { code: 'zalo', meta: String(r.error ?? '').slice(0, 200), reason: 'Zalo không nhận tin của bot.', windowClosed: false };
      const tz = tenantId ? await this.tzOf(tenantId).catch(() => undefined) : undefined;
      return { ok: false, error: describeRefusal(zr, null, hold?.quick ? null : { tries: 1, nextAt: new Date(Date.now() + FRESH_RETRY_AFTER_MIN[0] * 60_000), tz }), retryable: true, tries: 1, refusal: zr };
    }
    // The website has no send: the reply appended to the thread's history is
    // what the visitor's browser reads on its next poll.
    if (channel === 'web') return { ok: true };
    // WHAT META SAID IS READ, NOT ASSUMED. This used to return ok whatever came
    // back, so a refused reply was stored as delivered: the inbox showed the
    // bot answering while the customer saw nothing. See ./send-errors.
    // Up to two bubbles; a retry resends only what Meta has not yet accepted.
    const parts = style?.bubbles ? splitBubbles(text) : [text.slice(0, 1900)];
    let partsSent = 0;
    const send = async () => {
      let last: { status: number; ok: boolean; out: { message_id?: string; error?: GraphError } } = { status: 0, ok: false, out: {} };
      while (partsSent < parts.length) {
        const isLast = partsSent === parts.length - 1;
        const quick = isLast && style?.choices?.length ? { quick_replies: quickRepliesFor(style.choices) } : {};
        // metadata comes back on the Messenger echo; Instagram drops it, so we
        // also remember the message id the Send API returns.
        const res = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(pageToken)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: 'RESPONSE', message: { text: parts[partsSent], metadata: 'LUMIO_BOT', ...quick } }),
          signal: AbortSignal.timeout(12_000),
        });
        const out = (await res.json().catch(() => ({}))) as { message_id?: string; error?: GraphError };
        last = { status: res.status, ok: res.ok && !out.error && !!out.message_id, out };
        if (!last.ok) return last;
        if (!isLast) this.rememberSentMid(out.message_id);
        partsSent += 1;
      }
      return last;
    };
    let tries = 0;
    try {
      let r = await send(); tries++;
      if (!r.ok) {
        const first = readSendRefusal(r.status, r.out.error);
        if (first.threadControl) {
          // An ad's automation, Meta's Business AI or another tool holds the
          // conversation. The salon turned the bot on: take it back, once.
          await this.claimThread(pageToken, recipientId).catch(() => undefined);
          r = await send(); tries++;
        } else if (first.transient) {
          await new Promise((ok) => { const t = setTimeout(ok, 1500); t.unref?.(); });
          r = await send(); tries++;
        } else if (freshWindowRefusal(first, hold?.customerAt != null ? Date.now() - hold.customerAt : null)) {
          // The customer wrote moments ago, yet Meta calls the window closed.
          // The cause is Meta's (see ./send-errors — not guessed here). Take
          // thread control in case another app or Meta's own tools hold the
          // conversation, then send again twice within a minute — unless a
          // person has answered meanwhile. Still refused: the reply is kept
          // and the rescue sweep resends it on a schedule.
          this.logger.warn(`fresh-window refusal (${first.code}) tenant=${tenantId ?? '?'}: ${first.meta} [trace ${first.trace || '-'}]`);
          await this.claimThread(pageToken, recipientId).catch(() => undefined);
          for (const wait of hold?.quick ? [0] : [0, ...AD_HOLD_RETRY_MS]) {
            if (wait) await new Promise((ok) => { const t = setTimeout(ok, wait); t.unref?.(); });
            if (hold?.stillWanted && !(await hold.stillWanted().catch(() => true))) break;
            r = await send(); tries++;
            if (r.ok) { this.logger.log(`fresh-window refusal: delivered on resend (${recipientId.slice(-4)})`); break; }
          }
        }
      }
      if (r.ok) {
        this.rememberSentMid(r.out.message_id);
        if (tenantId) void this.traceMetaSend(tenantId, { ok: true });
        return { ok: true };
      }
      const why = readSendRefusal(r.status, r.out.error);
      const age = hold?.customerAt != null ? Date.now() - hold.customerAt : null;
      // Kept and sent again on the schedule unless it cannot succeed (./send-errors retryableRefusal).
      const retryable = retryableRefusal(why, age);
      const tz = tenantId ? await this.tzOf(tenantId).catch(() => undefined) : undefined;
      const plan = retryable && !hold?.quick ? { tries, nextAt: new Date(Date.now() + FRESH_RETRY_AFTER_MIN[0] * 60_000), tz } : (retryable ? null : { tries, tz });
      const base = why.reason;
      why.reason = describeRefusal(why, age, plan);
      this.logger.warn(`Send API refused (${why.code}) tenant=${tenantId ?? '?'}: ${String(r.out.error?.message ?? '').slice(0, 160)} [trace ${why.trace || '-'}]`);
      if (tenantId) void this.traceMetaSend(tenantId, { ok: false, code: why.code, error: why.reason });
      return { ok: false, error: why.reason, retryable, tries, refusal: { code: why.code, meta: why.meta, reason: base, windowClosed: why.windowClosed } };
    } catch (e) {
      this.logger.warn(`Send API failed: ${String(e).slice(0, 120)}`);
      // The network or Meta did not answer at all: the reply is kept and sent again on the schedule.
      const base = 'Không gọi được Meta (mạng chậm hoặc Meta không phản hồi).';
      const tz = tenantId ? await this.tzOf(tenantId).catch(() => undefined) : undefined;
      const reason = hold?.quick ? base : `${base} ${retryNote({ tries: Math.max(1, tries), nextAt: new Date(Date.now() + FRESH_RETRY_AFTER_MIN[0] * 60_000), tz })}`;
      if (tenantId) void this.traceMetaSend(tenantId, { ok: false, code: 'network', error: reason });
      return { ok: false, error: reason, retryable: true, tries: Math.max(1, tries), refusal: { code: 'network', meta: '', reason: base, windowClosed: false } };
    }
  }

  /** Handover Protocol with a Page token: take the thread, or ask for it when we are not Primary. */
  private async claimThread(pageToken: string, recipientId: string): Promise<void> {
    const body = JSON.stringify({ recipient: { id: recipientId }, metadata: 'LUMIO_BOT' });
    for (const edge of ['take_thread_control', 'request_thread_control']) {
      const res = await fetch(`${GRAPH}/me/${edge}?access_token=${encodeURIComponent(pageToken)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(8000),
      }).catch(() => null);
      const json = res ? ((await res.json().catch(() => ({}))) as { success?: boolean }) : {};
      if (res?.ok && json.success) { this.logger.log(`${edge}: ok for ${recipientId.slice(-4)}`); return; }
    }
  }

  /** The last bot send per salon, like the Zalo trace: did it reach Meta, and if not, why. Never the text. */
  private async traceMetaSend(tenantId: string, r: { ok: boolean; code?: string; error?: string }): Promise<void> {
    const value = { at: new Date().toISOString(), ok: r.ok, code: r.code ?? '', error: r.ok ? '' : String(r.error ?? '').slice(0, 300) } as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: META_SEND_TRACE_KEY } },
      update: { value },
      create: { tenantId, key: META_SEND_TRACE_KEY, value },
    }).catch(() => undefined);
  }

  /**
   * One row per salon, overwritten on every bot reply to Zalo: did the last
   * one go out, and if not, what Zalo said. The screen reads it next to the
   * webhook trace, so "Zalo delivers but never answers" names its cause
   * without anyone opening the server log. Never the message text.
   */
  private async traceZaloSend(tenantId: string, r: { ok: boolean; error?: string }): Promise<void> {
    const value = { at: new Date().toISOString(), ok: r.ok, error: r.ok ? '' : String(r.error ?? '').slice(0, 300) } as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: ZALO_SEND_TRACE_KEY } },
      update: { value },
      create: { tenantId, key: ZALO_SEND_TRACE_KEY, value },
    }).catch(() => undefined);
  }
}

/** Edits come in bursts; the bot re-reads a salon's conversations once, this long after the last one. */
const CATCH_UP_DEBOUNCE_MS = 20_000;
/** Setting row: the last Messenger/Instagram bot send of a salon (ok, or Meta's refusal). */
const META_SEND_TRACE_KEY = 'messenger_send_trace';
/** A dropped customer line is rescued up to this many times per process (a rescue that itself failed is tried again on the next sweep). */
const RESCUE_TRIES = 3;
/** Setting row: when any API process last received a webhook event for the salon's Page (≤ once a minute). */
const WEBHOOK_LAST_KEY = 'messenger_webhook_last';
/** Setting row: when Meta's Business AI was last seen answering on the salon's Page. */
const META_AI_SEEN_KEY = 'messenger_meta_ai_seen';
/** Meta's own Page Inbox (Business Suite / the Messenger app): a human typing there echoes with this app_id. */
const PAGE_INBOX_APP_ID = '263902037430900';

interface MessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  // app_id is present only when the echoed message was sent BY AN APP (us, or
  // Meta's own automation tools). A person typing in the Page inbox produces
  // an echo with no app_id — that is how the two are told apart.
  message?: {
    text?: string; is_echo?: boolean; metadata?: string; mid?: string; app_id?: string | number;
    /** Present when the customer tapped a quick-reply button rather than typing. */
    quick_reply?: { payload?: string };
    /** Photos, videos, stickers, files — see inbound-media.ts. */
    attachments?: { type?: string; payload?: { url?: string; sticker_id?: unknown } }[];
  };
  postback?: { payload?: string; title?: string }; // "Get Started" tap and menu buttons
  timestamp?: number; // ms epoch set by Meta on the webhook event
}
