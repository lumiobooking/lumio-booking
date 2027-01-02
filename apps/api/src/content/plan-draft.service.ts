import { receivedByDay } from './received';
import { topicResults } from './topic-results';
import { POST_CAMPAIGN, postCode, wasTagged } from './post-link';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiUsageService } from '../common/ai-usage.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { chat as llmChat } from '../common/llm';
import { FIXES_PER_DAY, FIX_ACTION, FIX_SYSTEM, applyFix, fixClips, fixFields, fixQuestion, parseFix, quickFix } from './design-fix';
import { addDaysToKey, dayKeyTz } from '../common/salon-time';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { SocialPublishService } from './social-publish.service';
import { checkPost } from './post-kit';
import { fixYears, yearNote, yearSlips } from './post-year';
import { COMPOSE_NAMES, cleanFraming, composesFor, composesWith, styleFor, withHouseStyle } from './design-style';
import { recipesFor } from './design-recipes';
import { lookOf, pickClear, sizeOf } from './subject-look';
import { SubjectLookService } from './subject-look.service';
import { sharedDrawer } from './design-server';
import { reelDressFor, reelFormatFor, reelSeed, woreEdit } from './reel-formats';
import { reelFiles, reelLength } from './reel-length';
import { triedNow, videoChoices, videoTemplate, videoTemplateFor, wornMarks, type VideoChoice } from './reel-topics';
import { wornLately, nextBoardTurn } from './shop-signature';
import { ctaFor, proofLine, serviceTag } from './post-cta';
import { baStory, cleanStory, clipAsk, splitClipScenes, splitScenes, storyAsk, storyKind, type ReelStory, type StoryKind } from './reel-story';
import { LANG_NAME, inLanguage, nameNote, wrongLanguage, wrongLanguageLines } from './lang-guard';
import { LEARNED_KEY, cleanLearned, withLearned, type Learned } from './recipe-learn';
import { AUTOPILOT_KEY, captionLanguage, cleanSettings, designSpecFor, fallbackHeadline, printedLink, splitHeadline } from './autopilot';
import { BRAIN_KEY, brainKnobs, readBrain } from '../ai-video/av.brain';
import { DesignTemplatesService } from './design-templates.service';
import { useOf } from './design-templates';
import { PLAN_SHEET_KEY, cleanSheet, isDayKey, mergeEntry, type PlanSheet } from './plan-sheet';
import { MONTH_SLOTS } from '../growth/content-calendar';
import { stripFlags } from './no-flags';
import { PRIVACY_LABEL, cleanTikTokOptions, type TikTokPostOptions } from '../tiktok/tiktok';
import { TIKTOK_CHECKLIST } from '../tiktok/tiktok-policy';
import {
  DRAFT_AHEAD_DAYS, DRAFT_HOUR, DRAFT_PER_RUN, STEP_LABEL, briefOf, channelsOf, designKindFor, draftAsk, sellsLine, draftDays, fallbackDraft, pickBeforeAfter, pickBin, stepOf, type BinItem, FRESH_DAYS, REUSE_AFTER_DAYS, REUSE_GAP_DAYS, SAME_SUBJECT_DAYS, isFresh,
 wantedFolders, weekOf, weekStateOf, REQUESTS_PER_DAY, STAFF_ASK, adhocEntry, cleanDayRequest, withStaffAsk, type DayRequest } from './plan-draft';

import { slidesToOriginals, sizedUrl } from './post-sizes';
import { countFor, countOf, photosFor, pickCount } from './picture-count';
import { fullEnough, HIDDEN_MOST, lookFill, subjectHidden, thinType, windowsOf } from './look-fill';
import { cleanTune } from './music-library';
import { occasionOf, occasionText } from './design-occasion';
import { ANY, purposeOf } from './design-topics';
import { storeReport } from '../uploads/store-link';
import { REELS_A_DAY, REELS_A_PASS, REELS_SHOP_DAY, RESTYLE_REEL_ACTION, RETRY_A_PASS, mayRestyleReel, mayRetry, RESTYLE_ACTION, RESTYLE_A_DAY, RESTYLE_A_PASS, RESTYLE_MAX_DAYS, RESTYLE_MIN_HOURS, RESTYLE_SHOP_DAY, mayRestyle } from './hand-restyle';
import { isWashHouse, WASH_BRIEF } from '../common/wash-house';
import { FreeMediaService } from './free-media.service';
import { FREE_A_DAY, FREE_A_PASS, FREE_ASK, FREE_HAVE, FREE_KEY, FREE_NOTE, FREE_SHOP_DAY, FREE_SOURCE, OWN_DAYS, capFree, claimsOwnWork, freeDraft, freeWant, isFreeSpec, wordsOnly } from './free-media';
import { hintOf } from './bin-hint';
import { FILL_A_DAY, FILL_A_PASS, hourIn, mayFill, stillArriving, wordsTouched } from './library-fill';
import { albumAsk, baAsk, cleanAlbum, cleanBeforeAfter, isAlbumSlot, splitAlbum, splitBeforeAfter, type BeforeAfterAlbum, type TextAlbum } from './text-album';
import { statesOffer, withOffer } from '../promotions/promo-run';
import { COVER_DAYS, DUE_DAYS_BEFORE, coverPlan, daysBetween, fitOf, folderOfItem, foldersFor, planDaysOf, slotOfEntry } from './plan-folders';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** rt764: a post was made from free pictures (counted for the day's ceiling) */
const FREE_ACTION = 'content.plan_free_media';
const HTTPS = /^https:\/\//i;
/** rt648: how a draft made from an already-posted file says so in the team's note — also how such posts are found again. */
const REUSED_TEXT = 'DÙNG LẠI: bài này dựng từ ảnh/clip đã đăng';
const REUSED_NOTE = /DÙNG LẠI: bài này dựng từ ảnh\/clip đã đăng/;

/**
 * rt504 — the plan's day panel as the one place a post is made.
 * See ./plan-draft for the rules. Team only (Super Admin or a Lumio support
 * session), like every other write to the plan; every query is fenced by the
 * caller's tenant.
 */
/** rt592: a number from a plan day ('2026-12-24' → 24) that turns the compositions from post to post. */
export function dayIndex(day: unknown): number { const n = Number(String(day ?? '').slice(-2)); return Number.isFinite(n) ? n : 0; }

/** rt680: one line for the team's note — which connected channel the machine could not add, and why. */
const CH_VI: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
function channelNote(auto: { channels: string[]; skipped: { channel: string; why: string }[] }): string {
  const on = ` Kênh đăng: ${auto.channels.map((c) => CH_VI[c] ?? c).join(', ')}.`;
  return auto.skipped.length ? `${on} Chưa thêm ${auto.skipped.map((x) => `${CH_VI[x.channel] ?? x.channel} (${x.why})`).join('; ')}` : on;
}

/** What an approval reads of a post. */
const FINISH_SELECT = { id: true, status: true, channels: true, media: true, message: true, designState: true } as const;

/**
 * rt711 — a post of a promotion (promotions/promo-run.ts): a post like the plan's, made by the same hand, but not a
 * day of the plan. What it promises (`offer`, `headline`, `sub`) is fixed by the system and travels with the post's
 * design, so writing or designing it again can never change what the customer was told.
 */
export interface PromoPost { id: string; n: number; topic: string; detail: string; offer: string; headline: string; sub: string; fallback: string }
export function promoOf(spec: unknown): PromoPost | null {
  const p = (spec as { promo?: unknown } | null)?.promo as Partial<PromoPost> | undefined;
  return p && typeof p.id === 'string' && typeof p.offer === 'string' ? { id: p.id, n: Number(p.n) || 0, topic: String(p.topic ?? ''), detail: String(p.detail ?? ''), offer: p.offer, headline: String(p.headline ?? ''), sub: String(p.sub ?? ''), fallback: String(p.fallback ?? '') } : null;
}

@Injectable()
export class PlanDraftService {
  private readonly log = new Logger(PlanDraftService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: SocialPublishService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly usage?: AiUsageService,
    @Optional() private readonly templates?: DesignTemplatesService,
    /** rt764: real pictures from the free libraries, for a day the shop sent nothing for */
    @Optional() private readonly free?: FreeMediaService,
    /** rt767: where the product is in the photos a design is made from */
    @Optional() private readonly looks?: SubjectLookService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  /** The shop's footer + facts; null when they cannot be read (never blocks a draft). */
  private async kitOf(tenantId: string) {
    try { return await this.publisher.kitForTenant(tenantId); } catch { return null; }
  }

  private team(user: AuthenticatedUser): string {
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Chỉ team Lumio làm bài trong Plan.');
    if (!user.tenantId) throw new BadRequestException('Thiếu tenant.');
    return user.tenantId;
  }

  private async sheetOf(tenantId: string, month: string): Promise<PlanSheet> {
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key: `${PLAN_SHEET_KEY}:${month}` }, select: { value: true } }).catch(() => null);
    return cleanSheet(row?.value ?? null, month);
  }
  private async writeSheet(tenantId: string, month: string, sheet: PlanSheet) {
    const key = `${PLAN_SHEET_KEY}:${month}`;
    const row = await this.prisma.setting.findFirst({ where: { tenantId, key }, select: { id: true } }).catch(() => null);
    if (row?.id) await this.prisma.setting.update({ where: { id: row.id }, data: { value: sheet as never } });
    else await this.prisma.setting.create({ data: { tenantId, key, value: sheet as never } as never });
  }

  private async info(tenantId: string) {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, timezone: true, market: true, businessType: true, city: true, region: true } }).catch(() => null);
    const ap: Row = await this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null);
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } }).catch(() => null);
    const industry = resolveIndustry(ind?.value ?? null, t?.businessType ?? null);
    // rt738: what THIS shop sells — its own line about itself and its own menu — so the words are about its services, not its trade's
    const prof: Row = await Promise.resolve().then(() => this.db.setting.findFirst({ where: { tenantId, key: 'business_profile' }, select: { value: true } })).catch(() => null);
    const menu: Row[] = (await Promise.resolve().then(() => this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true, category: { select: { name: true } } }, orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }], take: 200 })).catch(() => [])) ?? [];
    const wash = String(industry) === 'SPA' && isWashHouse(menu.map((x) => ({ name: x.name, cat: x.category?.name ?? null })));
    return {
      market: t?.market ? String(t.market) : null,
      sells: sellsLine((prof?.value as Row)?.whatWeDo, menu.map((x) => String(x.name ?? ''))),
      name: String(t?.name ?? ''), tz: String(t?.timezone || 'UTC'), city: t?.city ? String(t.city) : '',
      // rt505: the post speaks the market's language (the same rule as auto posting); the plan's notes stay Vietnamese.
      lang: captionLanguage(cleanSettings(ap?.value ?? {}).language, { market: t?.market, region: t?.region, name: t?.name }),
      trade: wash ? WASH_BRIEF : styleFor(String(industry ?? '')).brief,
      industry: String(industry ?? ''),
    };
  }

  /** The salon's ready bin items with a public address. */
  private async bin(tenantId: string): Promise<BinItem[]> {
    const rows: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, status: 'ready', purgedAt: null }, orderBy: { createdAt: 'desc' }, take: 200,
      select: { id: true, url: true, posterUrl: true, mediaType: true, category: true, subject: true, quality: true, flags: true, faceOk: true, createdAt: true, framing: true },
    }).catch(() => []);
    return rows.filter((r) => HTTPS.test(String(r.url))).map((r) => ({ ...r, flags: Array.isArray(r.flags) ? r.flags : [], createdAt: new Date(r.createdAt) }));
  }

  /**
   * rt648 — WHAT HAS ALREADY BEEN SHOWN. A post made from the plan never marked its library files as used: once it
   * went out, the same picture was free to be picked for a later day. One reading of the shop's posts now answers
   * three things:
   *   `taken` — in a post still to come, or in one that went out within REUSE_AFTER_DAYS: never picked;
   *   `again` — in a post that went out longer ago than that: may be used once more, as a last resort;
   *   `reusedDays` — the days whose post was made from such a file (so two never fall in the same week).
   * Tenant-scoped; no file is written or marked.
   */
  private async shown(tenantId: string, except?: string | null): Promise<{ taken: Set<string>; again: Set<string>; reusedDays: string[]; recent: string[] }> {
    const now = Date.now();
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, ...(except ? { id: { not: except } } : {}), OR: [{ status: { in: ['draft', 'scheduled'] }, scheduledAt: { gte: new Date(now - 86_400_000) } }, { status: { in: ['posted', 'publishing'] } }] },
      select: { media: true, assetIds: true, status: true, scheduledAt: true, postedAt: true, teamNote: true }, orderBy: { scheduledAt: 'desc' }, take: 600,
    }).catch(() => []);
    const ids = [...new Set(rows.flatMap((r) => (Array.isArray(r.assetIds) ? r.assetIds : [])))];
    // rt589: a designed post carries the drawn file, not the bin item it was drawn from — those count too.
    const byId = new Map<string, string>(); const subjectOf = new Map<string, string>();
    if (ids.length) {
      const used: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, url: true, subject: true } }).catch(() => []);
      for (const u of used) if (typeof u.url === 'string') { byId.set(String(u.id), u.url); if (u.subject) subjectOf.set(String(u.id), String(u.subject)); }
    }
    const taken = new Set<string>(); const old = new Set<string>(); const reusedDays: string[] = []; const recent: string[] = [];
    for (const r of rows) {
      const urls = [...(Array.isArray(r.media) ? r.media : []).map((m: Row) => m?.url).filter((u: unknown): u is string => typeof u === 'string'), ...(Array.isArray(r.assetIds) ? r.assetIds : []).map((id: string) => byId.get(String(id))).filter((u: unknown): u is string => typeof u === 'string')];
      const went = r.status === 'posted' || r.status === 'publishing';
      const at = new Date(r.postedAt ?? r.scheduledAt ?? now).getTime();
      const longAgo = went && now - at > REUSE_AFTER_DAYS * 86_400_000;
      for (const u of urls) (longAgo ? old : taken).add(u);
      // rt649: what the posts of the last weeks (and those waiting to go out) showed, so the next one shows something else
      if (Math.abs(now - at) <= SAME_SUBJECT_DAYS * 86_400_000) for (const id of (Array.isArray(r.assetIds) ? r.assetIds : [])) { const sj = subjectOf.get(String(id)); if (sj) recent.push(sj); }
      if (REUSED_NOTE.test(String(r.teamNote ?? '')) && r.scheduledAt) reusedDays.push(new Date(r.scheduledAt).toISOString().slice(0, 10));
    }
    return { taken, again: new Set([...old].filter((u) => !taken.has(u))), reusedDays, recent };
  }
  /** rt720: how many pictures the posts either side of a day show, nearest first — this salon's photo posts only. */
  private async countsNear(tenantId: string, day: string): Promise<number[]> {
    const mid = new Date(`${day}T12:00:00Z`).getTime(); const week = 7 * 86_400_000;
    const rows: Row[] = await Promise.resolve().then(() => this.db.scheduledPost.findMany({
      where: { tenantId, status: { in: ['draft', 'scheduled', 'posted', 'publishing'] }, scheduledAt: { gte: new Date(mid - week), lte: new Date(mid + week) } },
      select: { media: true, designSpec: true, scheduledAt: true }, take: 40,
    })).catch(() => []);
    return (rows ?? []).filter((r) => Array.isArray(r.media) && r.media.length && r.media.every((m: Row) => m?.kind === 'image'))
      .map((r) => ({ far: Math.abs(new Date(r.scheduledAt).getTime() - mid), n: countOf(r.designSpec, r.media.length) }))
      .filter((x): x is { far: number; n: NonNullable<typeof x.n> } => x.n !== null).sort((a, b) => a.far - b.far).slice(0, 2).map((x) => x.n);
  }
  /**
   * rt765: a day about the shop itself (its story, its people, its room) with nothing in its own folder is shown by the
   * shop's other files — its people at work, its table — before anybody else's pictures, or none.
   */
  private ownAny(bin: BinItem[], e: PlanSheet[string], taken: Set<string>, defs: Parameters<typeof pickBin>[3], o: Parameters<typeof pickBin>[4]): BinItem[] {
    if (!OWN_DAYS.includes(String(slotOfEntry(e)))) return [];
    return pickBin(bin.filter((a) => ['process', 'interior', 'team'].includes(a.category)), { ...e, detail: '', pillar: 'behind' } as PlanSheet[string], taken, defs, o);
  }
  /** Addresses that may not be picked: in a post to come, or shown within the last REUSE_AFTER_DAYS. */
  private async taken(tenantId: string, except?: string | null): Promise<Set<string>> { return (await this.shown(tenantId, except)).taken; }

  private async caption(tenantId: string, info: Awaited<ReturnType<PlanDraftService['info']>>, day: string, topic: string, brief: string, picked: BinItem[], story: StoryKind | null = null, /** rt651: also ask for the words of an album made of words (a knowledge day with no picture) — the same call */ wantAlbum: false | true | 'ba' = false, /** rt764: the pictures are free stock ones, not this shop's */ stock = false): Promise<{ text: string; headline: string | null; story: ReelStory | null; order?: number[]; album?: TextAlbum | null; ba?: BeforeAfterAlbum | null }> {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return { text: fallbackDraft(topic, info.lang), headline: null, story: null };
    // rt701: the year goes with the month — a New Year post written with only "January" named the wrong year
    const month = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const hasMedia = picked.length ? `It will show: ${picked.map((p) => p.subject || p.category).join('; ')}.${stock ? ` ${FREE_ASK}` : ''}` : 'The picture is not chosen yet.';
    // rt639: a video day's request also asks for the few lines shown on screen during the reel (the same call, no second one)
    // rt642: a reel cut from several clips whose contents the library already knows gets one line PER CLIP (still the same call)
    const subjects = picked.length >= 2 && picked.every((p) => p.mediaType === 'video') ? picked.slice(0, 3).map((p) => String(p.subject || '').trim()) : [];
    const aligned = !!story && ['steps', 'detail', 'pov'].includes(story) && subjects.length >= 2 && subjects.every(Boolean) && new Set(subjects.map((x) => x.toLowerCase())).size >= 2;
    const ask = `${draftAsk({ shop: info.name, city: info.city, trade: info.trade, sells: info.sells, lang: info.lang, topic, brief, month, date: new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), hasMedia: wantAlbum === 'ba' ? 'It will be shown as a set of three pictures built around the shop\'s own before and after photos.' : wantAlbum ? 'It will be shown as a set of pictures made only of words (no photo).' : hasMedia })}${story ? `\n${aligned ? clipAsk(story, subjects) : storyAsk(story)}` : ''}${wantAlbum === 'ba' ? `\n${baAsk()}` : wantAlbum ? `\n${albumAsk()}` : ''}`;
    // rt614: one language per post, and the shop's. A reply that drifts into another language (the plan itself is written
    // in Vietnamese, and the model sometimes follows it) is asked for once more; a second miss is not used at all.
    let claimed = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const out = await llmChat({
        system: 'You write social media captions for one small local business. Plain text only.',
        messages: [{ role: 'user', content: attempt === 0 ? ask : claimed ? `${ask}\n\nYour last reply spoke of the pictures as this business's own work. They are not. Write it again without that.` : `${ask}\n\nYour last reply was not entirely in ${LANG_NAME[info.lang].en}. Write the headline and the caption ONLY in ${LANG_NAME[info.lang].en} — not one sentence in another language.` }],
        max_tokens: wantAlbum ? 700 : story ? 500 : 400, timeoutMs: 25_000,
      }).catch(() => ({ ok: false }) as { ok: false });
      const reply = out.ok ? (out as Row).reply : null;
      this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
      const text = fixYears(((reply?.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim().replace(/^["“]|["”]$/g, ''), `${day}T12:00:00Z`);
      if (!text) break;
      // rt651: the album's words come off the end first; they obey the one-language rule like everything printed
      // rt653: …and so do the words of a before/after album
      const bs = wantAlbum === 'ba' ? splitBeforeAfter(text, info.lang) : null;
      const ba = bs?.ba && !wrongLanguage([bs.ba.question, bs.ba.lead, ...bs.ba.steps.flatMap((x) => [x.head, x.line])].join('. '), info.lang, info.name) ? bs.ba : null;
      const al = wantAlbum === true ? splitAlbum(text, info.lang) : bs ? { body: bs.body, album: null } : null;
      const albumText = al?.album ? [al.album.kicker, al.album.title, al.album.sub, al.album.close, ...al.album.panels.flatMap((p) => [p.word, ...p.points])].join('. ') : '';
      const album = al?.album && !wrongLanguage(albumText, info.lang, info.name) ? al.album : null;
      const byClip = aligned && story ? splitClipScenes(al ? al.body : text, story, subjects.length) : null;
      const cut = byClip ?? splitScenes(al ? al.body : text, story);
      const split = splitHeadline(cut.body);
      // rt764: words that pass a stock picture off as the shop's own work are not used
      claimed = stock && claimsOwnWork([split.headline ?? '', split.caption, ...cut.lines].join('\n'));
      if (!claimed && !wrongLanguage(`${split.headline ?? ''}\n${split.caption}`, info.lang, info.name)) {
        // the on-screen lines obey the same one-language rule; a line in another language drops the whole story, not the post
        const lines = story && cut.lines.length && !wrongLanguage(cut.lines.join('. '), info.lang, info.name) ? cut.lines : [];
        return { text: split.caption, headline: split.headline, story: story && lines.length >= 2 ? { kind: story, lines, ...(byClip ? { by: 'clip' as const } : {}) } : null, ...(byClip && lines.length ? { order: byClip.order } : {}), ...(wantAlbum === true ? { album } : {}), ...(wantAlbum === 'ba' ? { ba } : {}) };
      }
    }
    return { text: fallbackDraft(topic, info.lang), headline: null, story: null };
  }

  /**
   * rt639: the on-screen lines for a reel that has none yet (a post drafted before reels told a story), asked for once
   * when it is designed again — a small request, and what it returns is stored with the design so it is never asked twice.
   */
  private async scenesFor(tenantId: string, info: Awaited<ReturnType<PlanDraftService['info']>>, e: PlanSheet[string]): Promise<ReelStory | null> {
    const kind = storyKind(e);
    if (!kind || (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY)) return null;
    const out = await llmChat({
      system: 'You write the few short lines shown on screen during a small local business\'s short video. Plain text only.',
      messages: [{ role: 'user', content: `Business: ${info.name} — ${info.trade}.\nThis video's subject: ${e.topic}.\nWrite in ${LANG_NAME[info.lang].en}, the language of the business's customers, even if the subject above is in Vietnamese.\n${nameNote(info.lang)}\nReply with one line "ok" and then:\n${storyAsk(kind)}` }],
      max_tokens: 140, timeoutMs: 20_000,
    }).catch(() => ({ ok: false }) as { ok: false });
    const reply = out.ok ? (out as Row).reply : null;
    this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
    const text = ((reply?.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n');
    const lines = splitScenes(`\n${text}`, kind).lines;
    return lines.length >= 2 && !wrongLanguage(lines.join('. '), info.lang, info.name) ? { kind, lines } : null;
  }

  /**
   * One plan day → one draft post (or the one it already has). The post
   * is a draft in "writing": nothing is sent anywhere until a person
   * presses "Gửi khách duyệt".
   */
  private async draftFor(tenantId: string, day: string, who: AuthenticatedUser, ask: Pick<DayRequest, 'assetIds' | 'media' | 'message' | 'time'> | null = null, /** rt686: nothing in the library fits → a set of designed word pictures, whatever the subject (the staff asked the machine to design a post that has no picture) */ albumAny = false, /** rt711: a promotion's post — not a day of the plan: the sheet is neither read for it nor written */ promo: PromoPost | null = null, /** rt739: the empty draft this day already has — it is filled in place (same id, same row on the calendar) */ into: string | null = null, /** rt764: made again only if a picture is found; else the post is left as it is */ onlyWithPicture = false): Promise<{ id: string; created: boolean }> {
    const month = day.slice(0, 7);
    const e = promo ? ({ day, pillar: 'promotion', topic: promo.topic, detail: promo.detail, mediaUrl: '', air: [], format: 'poster', postId: null, updatedAt: null, updatedBy: null } as unknown as PlanSheet[string]) : (await this.sheetOf(tenantId, month))[day];
    if (!e || !(e.topic.trim() || e.detail.trim())) throw new BadRequestException('Ngày này chưa có chủ đề trong Plan.');
    if (e.postId && !into) {
      const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true } }).catch(() => null);
      if (p && p.status !== 'cancelled') return { id: p.id, created: false };
    }
    const info = await this.info(tenantId);
    // rt597: the picture comes from the folder the day's subject names (plan-folders), in this trade's own folders.
    const defs = foldersFor(styleFor(info.industry).key);
    const bin = await this.bin(tenantId);
    const shown = await this.shown(tenantId);
    // rt720: how many pictures this post shows — by its subject, by what the library can spare, and not the same as its neighbours
    const count = pickCount({ slot: promo ? 'offer' : slotOfEntry(e), album: /album|carousel/i.test(e.format), near: await this.countsNear(tenantId, day), have: bin.filter((a) => a.mediaType !== 'video' && !shown.taken.has(a.url) && !shown.again.has(a.url)).length });
    const photos = photosFor(count);
    // rt770: a reel about a process, a question or the shop itself runs longer, and is cut from more of the shop's files when the library can spare them
    const runs = reelLength({ slot: promo ? 'offer' : slotOfEntry(e), promo: !!promo, occasion: occasionOf(day, occasionText(e), info.market) });
    const freeOf = (video: boolean) => bin.filter((a) => (a.mediaType === 'video') === video && !shown.taken.has(a.url) && !shown.again.has(a.url)).length;
    const reel = reelFiles(runs, { clips: freeOf(true), photos: freeOf(false) });
    let picked = pickBin(bin, e, shown.taken, defs, { again: shown.again, recent: shown.recent, photos, reel, market: info.market });
    // rt648: a post made from a file that already went out is the last resort, and never two in one week — when
    // another such post sits within REUSE_GAP_DAYS, this day is drafted without it and the shop is asked instead.
    if (!picked.length) picked = this.ownAny(bin, e, new Set([...shown.taken, ...shown.again]), defs, { recent: shown.recent, photos, reel, market: info.market });
    let reused = picked.some((a) => shown.again.has(a.url));
    if (reused && shown.reusedDays.some((d) => Math.abs(daysBetween(d, day)) <= REUSE_GAP_DAYS)) {
      picked = pickBin(bin, e, new Set([...shown.taken, ...shown.again]), defs, { recent: shown.recent, photos, reel, market: info.market });
      reused = false;
    }
    // rt681: the staff chose the files themselves — library items by id, or files just sent from their device. Theirs
    // stand: no rotation, no before/after pairing, no album of words in their place.
    const chosen = (ask?.assetIds ?? []).map((id) => bin.find((b) => b.id === id)).filter((b): b is BinItem => !!b);
    const own = chosen.length ? [] : ask?.media ?? [];
    const manual = chosen.length > 0 || own.length > 0;
    if (manual) { picked = chosen; reused = false; }
    const want = wantedFolders(e, defs);
    // rt653: "Vấn đề và giải pháp" as an album is built around the shop's own before and after — when the library holds a
    // pair sent together (pickBeforeAfter). No pair → the day is drafted as before.
    const slot = slotOfEntry(e);
    const pair = !manual && !promo && slot === 'problem' && !/video|reel|clip/i.test(e.format) ? pickBeforeAfter(bin, shown.taken, shown.again) : null;
    // rt764 — NOTHING OF THE SHOP'S FITS THIS DAY → real pictures of its subject from the free libraries. A file shot for
    // this very day, and one from the day's own folder or its stand-in, are the shop's own and always come first.
    const day4 = (a: BinItem) => hintOf(a.flags).day === day.slice(5);
    const lacks = !manual && !pair && !!this.free && (!picked.length || (fitOf(picked[0], want, defs) === 'other' && !day4(picked[0]) && !OWN_DAYS.includes(String(slot))));
    const isVideo = /video|reel|clip/i.test(e.format);
    const freeCount = lacks ? capFree(pickCount({ slot: promo ? 'offer' : slotOfEntry(e), album: /album|carousel/i.test(e.format), near: await this.countsNear(tenantId, day), have: FREE_HAVE })) : count;
    const stock = lacks ? await this.free!.find(tenantId, { trade: styleFor(info.industry).key, brief: info.trade, sells: info.sells, market: info.market, topic: e.topic, detail: briefOf(e.detail), slot: promo ? 'offer' : slotOfEntry(e), day, video: isVideo, want: freeWant(isVideo, photosFor(freeCount)) + (isVideo && runs !== 'short' ? 1 : 0) })
      .catch((err) => { this.log.warn(`free pictures ${tenantId} ${day}: ${(err as Error).message}`); return [] as BinItem[]; }) : [];
    const isStock = stock.length > 0;
    if (isStock) { picked = stock; reused = false; }
    if (onlyWithPicture && into && (!picked.length || reused)) return { id: into, created: false };
    const standIn = isStock ? ` ${FREE_NOTE} (${[...new Set(stock.map((a) => (/pixabay/i.test(String((a as { createdBy?: string }).createdBy ?? '')) ? 'Pixabay' : 'Pexels')))].join(', ')}): kho chưa có file hợp chủ đề này. Đây KHÔNG phải ảnh của tiệm: không viết là "khách của tiệm", "tiệm vừa làm". Tiệm gửi ảnh đúng loại trước khi duyệt thì máy tự đổi sang ảnh của tiệm.`
      : !manual && picked.length && fitOf(picked[0], want, defs) !== 'first'
      ? ` Ảnh thay thế: bài này cần ảnh thư mục "${defs.find((d) => d.key === want.first)?.name}", kho chưa có nên máy lấy tạm ảnh khác — nên đổi khi tiệm gửi ảnh đúng loại.` : '';
    // rt642: a day that opens on the shop's own "before" picture is a before/after: its two words are fixed, nothing is asked for
    const ba = !!picked[0]?.flags.includes('before');
    // rt651: a knowledge day with nothing to show is drawn as an album of words — asked for with the caption, never for a
    // subject that needs the real picture (the team, the room, a result)
    const wantAlbum = !manual && !picked.length && (albumAny || isAlbumSlot(slot));
    const written = await this.caption(tenantId, info, day, e.topic, briefOf(e.detail), pair ?? picked, ba ? null : storyKind(e), pair ? 'ba' : wantAlbum, isStock);
    let album = wantAlbum ? written.album ?? null : null;
    // rt711: the cover of a promotion's word album says the offer's own words; an album that states another offer is not used
    if (album && promo) album = statesOffer([album.kicker, album.title, album.sub, album.close, ...album.panels.flatMap((x) => [x.word, ...x.points])].join('. ')) ? null : cleanAlbum({ ...album, title: promo.headline, sub: promo.sub });
    // the words came back sound → the post IS the before/after album, and its two photos are the pair
    const baAlbum = pair ? written.ba ?? null : null;
    if (baAlbum && pair) { picked = pair; reused = false; }
    if (ba) written.story = baStory(info.lang);
    // rt642: lines written per clip → the clips play in the order the lines were given (the order the service happens)
    if (written.order?.length) { const o = written.order; picked = [...o.map((i) => picked[i]), ...picked.filter((_, i) => !o.includes(i))].filter(Boolean); }
    // rt681: "Tôi tự viết" — the staff's own words are the post; the machine's are not used
    let message = ask?.message || written.text;
    // rt711: the machine writes around the offer; the offer itself is printed by the system. Words that state an offer of
    // their own (a number, a price, a date), or that could not be written, are not used.
    if (promo) { message = withOffer(written.text === fallbackDraft(e.topic, info.lang) || statesOffer(message) ? promo.fallback : message, promo.offer); written.headline = promo.headline; }
    // rt544: a plan draft carries the shop's footer (address, phone, booking link, hashtags) like a post
    // started in the composer — it used to go out without one.
    const kitAll = await this.kitOf(tenantId);
    const kit = kitAll?.kit ?? null;
    if (kit?.starter && !message.includes(kit.starter.trim())) message = `${message.trimEnd()}${kit.starter}`;
    // a before/after album carries no picture until its three sheets are drawn: a "before" photo is never posted bare
    const media = own.length ? own : baAlbum ? [] : picked.map((a) => ({ url: a.url, kind: a.mediaType === 'video' ? 'video' : 'image', ...(a.mediaType === 'video' && a.posterUrl ? { poster: a.posterUrl } : {}) }));
    const design = baAlbum ? null : designKindFor(e.format, picked);
    const note = own.length
      ? `Bài làm theo yêu cầu của nhân viên: "${e.topic}". Dùng ${own.length} file nhân viên vừa tải lên, máy CHƯA thiết kế trên các file này (file mới phải qua bước kiểm của kho). Muốn máy thiết kế: chờ kho kiểm xong rồi bấm "Máy làm lại bài".`
      : baAlbum
      ? `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Máy dựng bộ ảnh Trước/Sau 3 trang từ hai ảnh của tiệm (ảnh "trước khi làm" và ảnh thành phẩm gửi gần nó nhất); dựng xong bài tự cập nhật. KIỂM TRA TRƯỚC KHI DUYỆT: hai ảnh phải là của CÙNG MỘT KHÁCH. Nếu không phải, đổi ảnh hoặc làm lại bài.`
      : design
      ? `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Máy đang dựng ${design.kind === 'video' || design.kind === 'slideshow' ? 'video' : 'ảnh'}${isStock ? '' : ' từ kho'} theo phong cách của tiệm; dựng xong bài tự cập nhật. Đổi ảnh/clip thì máy thôi dựng.`
      : picked.length
      ? `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Ảnh/clip gợi ý từ kho, đổi nếu chưa hợp.`
      : album
      ? `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Kho chưa có ảnh cho chủ đề này nên máy dựng bộ ảnh chữ ${2 + album.panels.length} trang (không dùng ảnh tiệm); dựng xong bài tự cập nhật. Nhân viên đọc kỹ từng trang trước khi duyệt; tiệm gửi ảnh thì đổi được.`
      : `Bài nháp tự tạo từ Plan tháng: "${e.topic}". Kho chưa có ảnh/clip hợp — chọn trong kho hoặc chuyển cho thiết kế. Khi tiệm gửi file hợp chủ đề, máy tự làm tiếp bài này.`;
    const again = reused ? ` ${REUSED_TEXT} (hơn ${REUSE_AFTER_DAYS} ngày trước) vì kho không còn file chưa dùng cho chủ đề này. Máy đã chọn kiểu thiết kế khác lần trước; nhân viên xem kỹ trước khi duyệt và đổi ngay khi tiệm gửi file mới.` : '';
    // rt680: a post the machine makes goes on every channel the shop has connected, not only the plan row's default
    const auto = await this.channelsFor(tenantId, { message, media: media as never }, channelsOf(e.air), false, isStock);
    const r = await this.publisher.save(who, { ...(into ? { id: into } : {}), channels: auto.channels, message, media, scheduledAt: `${day}T${ask?.time ?? DRAFT_HOUR}`, status: 'draft', stage: 'writing', teamNote: `${promo ? note.replace(/Bài nháp tự tạo từ Plan tháng: "[^"]*"\./, 'Bài khuyến mãi máy tự làm. Chỉ đăng khi chủ tiệm đồng ý.') : note}${baAlbum ? '' : standIn}${baAlbum ? '' : again}${into ? ' Kho vừa có file mới nên máy tự làm tiếp bài đang trống này.' : ''}${channelNote(auto)}` });
    if (!r?.id) throw new BadRequestException('Chưa tạo được bài nháp.');
    // rt589: hand it to the designer machine (the render station, or the salon's autopilot page when open):
    // the same drawing the autopilot uses, in this salon's house style.
    if (design) {
      try {
        const lead = picked.find((a) => a.id === design.assetIds[0]) as (BinItem & { framing?: unknown }) | undefined;
        const photoCount = picked.filter((a) => design.assetIds.includes(a.id) && (a as { mediaType?: string }).mediaType !== 'video').length || design.assetIds.length;
        const clipCount = picked.filter((a) => design.assetIds.includes(a.id) && (a as { mediaType?: string }).mediaType === 'video').length;
        // photos the staff chose themselves are all shown; the machine's own come to the number picked above
        const fb = design.kind === 'video' || design.kind === 'slideshow' || manual ? null : countFor(isStock ? freeCount : count, photoCount);
        const full = await this.specOf(tenantId, info, day, e, { ...design, pictures: fb ?? undefined }, inLanguage(written.headline, info.lang, fallbackHeadline(lead?.category ?? 'result', info.lang, info.industry), info.name), lead?.framing, photoCount, reused ? 1 : 0, written.story, [], clipCount ? Math.min(4, clipCount) : Math.min(5, design.assetIds.length), null, { ...(promo ? { slot: 'offer' as const } : {}), category: lead?.category });
        await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId }, data: { designState: 'todo', designSpec: { ...full, ...(fb ? { fb } : {}), ...(isStock ? { free: 1 } : {}), ...(promo ? { headline: promo.headline, sub: promo.sub, promo } : {}) } as never, assetIds: design.assetIds } });
      } catch (err) { this.log.warn(`design spec ${r.id}: ${(err as Error).message}`); }
    }
    if (isStock) {
      await this.db.autopilotAsset.updateMany({ where: { tenantId, source: FREE_SOURCE, id: { in: stock.map((a) => a.id) } }, data: { postId: r.id } }).catch(() => undefined);
      await this.audit?.log({ tenantId, userId: who.userId ?? null, action: FREE_ACTION, resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, files: stock.length, clips: stock.filter((a) => a.mediaType === 'video').length } }).catch(() => undefined);
    }
    if (baAlbum && pair) {
      try {
        const base = await this.specOf(tenantId, info, day, e, { kind: 'photo', assetIds: pair.map((a) => a.id) }, inLanguage(written.headline, info.lang, baAlbum.kicker, info.name), null, 2, 0, null) as Record<string, unknown>;
        const { options: _o, rendered: _r, compose: _c, template: _t, ...plain } = base;
        await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId }, data: { designState: 'todo', assetIds: pair.map((a) => a.id), designSpec: { ...plain, kind: 'photo', assetIds: pair.map((a) => a.id), industry: styleFor(info.industry).key, ba: { ...baAlbum, turn: dayIndex(day) } } as never } });
      } catch (err) { this.log.warn(`before/after album ${r.id}: ${(err as Error).message}`); }
    }
    if (album && !design) {
      try {
        // the shop's own colours, paper and voice, by the same road as a photo design (nothing of another shop's is read)
        const base = await this.specOf(tenantId, info, day, e, { kind: 'photo', assetIds: [] }, inLanguage(written.headline, info.lang, album.title, info.name), null, 1, 0, null) as Record<string, unknown>;
        const { options: _o, rendered: _r, compose: _c, template: _t, ...plain } = base;
        await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId }, data: { designState: 'todo', designSpec: { ...plain, kind: 'photo', assetIds: [], industry: styleFor(info.industry).key, text: { ...album, turn: dayIndex(day) }, ...(promo ? { promo } : {}) } as never } });
      } catch (err) { this.log.warn(`text album ${r.id}: ${(err as Error).message}`); }
    }
    if (promo) {
      // (a post that got no design still says which promotion it belongs to, so it cannot go out before the owner's yes)
      if (!design && !album) await this.db.scheduledPost.updateMany({ where: { id: r.id, tenantId }, data: { designSpec: { promo } as never } });
      await this.audit?.log({ tenantId, userId: who.userId ?? null, action: 'content.promo_post', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, promo: promo.id, n: promo.n, picked: picked.length } }).catch(() => undefined);
      return { id: r.id, created: true };
    }
    // rt739: filled in place — the plan row already points at this post
    if (into) return { id: r.id, created: true };
    // Written back to the plan. Somebody else may have drafted this day in
    // the meantime: then theirs stands and ours goes.
    const fresh = await this.sheetOf(tenantId, month);
    const cur = fresh[day];
    if (!cur || (cur.postId && cur.postId !== e.postId)) {
      await this.db.scheduledPost.deleteMany({ where: { id: r.id, tenantId, status: 'draft' } }).catch(() => undefined);
      return { id: cur?.postId ?? r.id, created: false };
    }
    fresh[day] = mergeEntry(cur, { postId: r.id }, day, who.email ?? 'Lumio', new Date());
    await this.writeSheet(tenantId, month, fresh);
    await this.audit?.log({ tenantId, userId: who.userId ?? null, action: 'content.plan_draft', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, picked: picked.length } }).catch(() => undefined);
    return { id: r.id, created: true };
  }

  /** rt597: the salon's own people may look at their library too — owner, manager, or the Lumio team. Never another salon's. */
  private viewer(user: AuthenticatedUser): string {
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER && !user.supportSession) throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới mở được mục này.');
    if (!user.tenantId) throw new BadRequestException('Thiếu tenant.');
    return user.tenantId;
  }

  /**
   * rt597 — THE LIBRARY AS FOLDERS, AGAINST THE PLAN AHEAD. The trade's
   * folders, what each holds, how many pictures the next three weeks of the
   * plan want from each, and which days will be short — worked out with the
   * same picker the drafts use. Read-only; nothing is written.
   */
  async folders(user: AuthenticatedUser) {
    const tenantId = this.viewer(user);
    const info = await this.info(tenantId);
    const style = styleFor(info.industry);
    const defs = foldersFor(style.key);
    const today = dayKeyTz(new Date(), info.tz);
    const end = addDaysToKey(today, COVER_DAYS - 1);
    const months = [...new Set([today.slice(0, 7), end.slice(0, 7)])];
    const sheet: PlanSheet = Object.assign({}, ...(await Promise.all(months.map((m) => this.sheetOf(tenantId, m)))));
    const planned = Object.values(sheet).filter((e) => e.day >= today && e.day <= end && (e.topic.trim() || e.detail.trim())).sort((a, b) => a.day.localeCompare(b.day));
    const ids = planned.map((e) => e.postId).filter((x): x is string => !!x);
    const posts: Row[] = ids.length ? await this.db.scheduledPost.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, status: true, media: true, assetIds: true, designSpec: true } }).catch(() => []) : [];
    const items = await this.bin(tenantId);
    const shown = await this.shown(tenantId);
    const taken = shown.taken;
    const entries = planned.map((e) => {
      const p = posts.find((x) => x.id === e.postId);
      const w = wantedFolders(e, defs);
      return { day: e.day, topic: String(e.topic || '').slice(0, 120), first: w.first, alt: w.alt, video: /video|reel|clip/i.test(String(e.format ?? '')), done: !!p && p.status !== 'cancelled' && Array.isArray(p.media) && p.media.length > 0 && !isFreeSpec(p.designSpec) /* rt764: a free picture fills the post, the shop is still asked for its own */ };
    });
    const cover = coverPlan(entries, items, defs, (day, tk) => pickBin(items, sheet[day], new Set([...tk, ...shown.again]), defs)[0] ?? null, taken);
    const heldFor = new Map(cover.days.filter((d) => d.itemId).map((d) => [d.itemId as string, d.day]));
    // rt648 — NEW FILES FOR A DRAFT ALREADY MADE. A draft nobody has sent for approval yet, made without a picture from
    // its own folder (a stand-in, or nothing), while a fitting file has since arrived: the team is told, and may
    // make the draft again. Never done by the machine alone — a re-draft writes a new caption.
    const now = new Date();
    const renew = planned.filter((e) => {
      const p = posts.find((x) => x.id === e.postId);
      if (!p || p.status !== 'draft') return false;
      const w = wantedFolders(e, defs);
      const mine = items.filter((a) => (Array.isArray(p.assetIds) ? p.assetIds : []).includes(a.id) || (Array.isArray(p.media) ? p.media : []).some((m: Row) => m?.url === a.url));
      if (mine.some((a) => fitOf(a, w, defs) === 'first')) return false;
      const cand = pickBin(items, sheet[e.day], taken, defs)[0];
      return !!cand && fitOf(cand, w, defs) === 'first';
    }).map((e) => ({ day: e.day, topic: String(e.topic || '').slice(0, 120), folderName: defs.find((d) => d.key === wantedFolders(e, defs).first)?.name ?? '' }));
    const freeItems = items.filter((a) => !taken.has(a.url));
    const all: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, purgedAt: null, source: { not: FREE_SOURCE } }, select: { status: true, reason: true, createdAt: true, mediaType: true, sourceRef: true }, orderBy: { createdAt: 'desc' }, take: 2000 }).catch(() => []);
    const face = (r: Row) => /^Có mặt khách/.test(String(r.reason ?? ''));
    // rt630: what the shop sent that cannot be used yet, shown IN its folder with the reason — the team sees why a clip
    // "is not in the library" without leaving the page (a real case, 24/12/2026: 18 clips sent, none usable, none visible here)
    const heldRows: Row[] = await this.db.autopilotAsset.findMany({
      where: { tenantId, status: 'rejected', purgedAt: null }, orderBy: { createdAt: 'desc' }, take: 300,
      select: { id: true, url: true, posterUrl: true, mediaType: true, category: true, subject: true, reason: true, flags: true },
    }).catch(() => []);
    const heldIn = (key: string) => heldRows.filter((r) => (folderOfItem({ category: r.category, flags: Array.isArray(r.flags) ? r.flags : [] }, defs) ?? 'other') === key);
    return {
      trade: style.label, lang: info.lang, today, coverDays: COVER_DAYS, dueDaysBefore: DUE_DAYS_BEFORE,
      summary: { total: cover.total, covered: cover.covered, short: cover.short, clipShort: cover.clipShort, firstDue: cover.firstDue, daysLeft: cover.firstDue ? daysBetween(today, cover.firstDue) : null },
      folders: cover.folders.map((f) => ({
        ...f, daysLeft: f.due ? daysBetween(today, f.due) : null, planDays: planDaysOf(f.key, defs),
        fresh: freeItems.filter((a) => folderOfItem(a, defs) === f.key && isFresh(a, now)).length,
        items: items.filter((a) => !taken.has(a.url) && folderOfItem(a, defs) === f.key).slice(0, 12)
          .map((a) => ({ id: a.id, thumb: a.mediaType === 'video' ? a.posterUrl ?? null : a.url, isVideo: a.mediaType === 'video', subject: a.subject, quality: a.quality ?? null, heldFor: heldFor.get(a.id) ?? null, before: a.flags.includes('before'), fresh: isFresh(a, now) })),
        heldCount: heldIn(f.key).length,
        held: heldIn(f.key).slice(0, 12).map((r) => ({ id: String(r.id), thumb: r.mediaType === 'video' ? r.posterUrl ?? null : (HTTPS.test(String(r.url)) ? String(r.url) : null), isVideo: r.mediaType === 'video', subject: String(r.subject ?? ''), reason: String(r.reason ?? ''), face: face(r) })),
      })),
      days: cover.days.map(({ itemId: _i, ...d }) => d),
      // rt739: the days the machine went back to by itself when files arrived, last seven days (this tenant's log only)
      autoFilled: ((await Promise.resolve().then(() => this.db.auditLog.findMany({ where: { tenantId, action: 'content.plan_draft_filled', createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } }, select: { metadata: true }, orderBy: { createdAt: 'desc' }, take: 60 })).catch(() => [])) as Row[] ?? []).map((x) => String((x.metadata as Row)?.day ?? '')).filter((d, i, a) => /^\d{4}-\d{2}-\d{2}$/.test(d) && a.indexOf(d) === i).sort(),
      // rt764: coming posts made from free pictures because the shop sent nothing for them
      free: { on: this.free ? await this.free.enabled(tenantId) : false, ready: this.free?.available() ?? false, days: planned.filter((e) => isFreeSpec(posts.find((x) => x.id === e.postId && x.status !== 'cancelled')?.designSpec)).map((e) => e.day) },
      renew, rules: { freshDays: FRESH_DAYS, reuseAfterDays: REUSE_AFTER_DAYS, reuseGapDays: REUSE_GAP_DAYS },
      // rt670: what the shop sent lately, by its own day — this tenant's rows only (the query above is scoped by tenantId)
      received: {
        ...receivedByDay(all.filter((r) => r.createdAt) as never, info.tz, now),
        // rt677: how many of the last 14 days' files the shop's own staff sent through the counter QR (this tenant's rows)
        viaQr: all.filter((r) => r.sourceRef === 'drop' && r.createdAt && now.getTime() - new Date(r.createdAt).getTime() <= 14 * 86_400_000).length,
      },
      // rt671: files that passed the checks but sit in no folder of this trade — a person places them (this tenant's library only)
      unsorted: {
        count: freeItems.filter((a) => !folderOfItem(a, defs)).length,
        items: freeItems.filter((a) => !folderOfItem(a, defs)).slice(0, 24)
          .map((a) => ({ id: a.id, thumb: a.mediaType === 'video' ? a.posterUrl ?? null : a.url, isVideo: a.mediaType === 'video', subject: a.subject, quality: a.quality ?? null, heldFor: null, before: a.flags.includes('before'), fresh: isFresh(a, now) })),
      },
      others: {
        reading: all.filter((r) => r.status === 'new').length,
        faces: all.filter((r) => r.status !== 'ready' && r.status !== 'used' && face(r)).length,
        used: all.filter((r) => r.status === 'used').length + items.filter((a) => taken.has(a.url) || shown.again.has(a.url)).length,
        rejected: all.filter((r) => r.status === 'rejected' && !face(r)).length,
      },
    };
  }

  /**
   * rt672 — WHICH SUBJECT OF THE PLAN BROUGHT BOOKINGS, over this month and the two before it. One shop's plan, one
   * shop's posts, one shop's appointments: every read carries the tenant from the token. Owner, manager or the team.
   */
  async topicResults(user: AuthenticatedUser) {
    const tenantId = this.viewer(user);
    const info = await this.info(tenantId);
    const today = dayKeyTz(new Date(), info.tz);
    const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
    const months = [0, 1, 2].map((back) => new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7));
    const sheets = await Promise.all(months.map((mo) => this.sheetOf(tenantId, mo)));
    const entries = sheets.flatMap((sh) => Object.values(sh)).filter((e) => e.postId).map((e) => ({ day: e.day, postId: e.postId as string }));
    const ids = [...new Set(entries.map((e) => e.postId))];
    const rows: Row[] = ids.length ? await this.db.scheduledPost.findMany({ where: { tenantId, id: { in: ids }, status: 'posted' }, select: { id: true, commentLog: true } }).catch(() => []) : [];
    const codes = rows.map((r) => postCode(String(r.id))).filter(Boolean);
    const got: Row[] = codes.length ? await this.db.appointment.groupBy({ by: ['utmContent'], where: { tenantId, utmCampaign: POST_CAMPAIGN, utmContent: { in: codes } }, _count: { _all: true } }).catch(() => []) : [];
    const booked = new Map<string, number>(got.filter((g) => g.utmContent).map((g) => [String(g.utmContent), Number(g._count?._all ?? 0)]));
    const res = topicResults(entries, rows.map((r) => ({ id: String(r.id), measured: wasTagged(r.commentLog, String(r.id)), bookings: booked.get(postCode(String(r.id))) ?? 0 })));
    return { months: [...months].reverse(), ...res };
  }

  /**
   * rt647 — "GỬI ẢNH, VIDEO CHO LUMIO": the shop's own screen. The library page sits behind the AI office switch, so an
   * owner had nowhere to send a picture but a Drive folder (1 shop in 127 had one). This is the same folders view cut
   * down to what an owner needs: what Lumio is waiting for this week, and the trade's folders with one word each on
   * whether the plan needs more. No file ids, no reasons, nothing of the team's working notes. Owner only; the tenant
   * comes from the token.
   */
  async inbox(user: AuthenticatedUser) {
    const tenantId = this.owner(user);
    const open = await this.inboxOpen(tenantId);
    if (!open) return { open: false as const, asks: [], folders: [], faces: 0 };
    const v = await this.folders(user);
    const asks = v.days.filter((d) => d.state === 'missing' || d.state === 'alt' || d.stills).slice(0, 6).map((d) => {
      const f = v.folders.find((x) => x.key === d.folder);
      return { folder: d.folder, folderName: d.folderName, put: f?.put ?? '', video: !!d.video, due: d.due, day: d.day, topic: d.topic };
    });
    return {
      open: true as const, asks,
      folders: v.folders.map((f) => ({ key: f.key, name: f.name, put: f.put, ask: f.ask, guide: f.guide, state: f.state, short: f.short, photos: f.photos ?? f.have, clips: f.clips ?? 0 })),
      faces: v.others.faces,
    };
  }
  /** Files from the shop's own screen go into the same library, by the same door. Refused when Lumio keeps no plan for the shop. */
  async inboxGate(user: AuthenticatedUser): Promise<void> {
    const tenantId = this.owner(user);
    if (!(await this.inboxOpen(tenantId))) throw new ForbiddenException('Tiệm chưa có kế hoạch đăng bài với Lumio.');
  }
  private owner(user: AuthenticatedUser): string {
    if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm mới gửi được ảnh, video.');
    if (!user.tenantId) throw new BadRequestException('Thiếu tenant.');
    return user.tenantId;
  }
  /** The shop has a plan from this month on, or already keeps a library: the two signs that Lumio posts for it. Two small reads. */
  private async inboxOpen(tenantId: string): Promise<boolean> {
    const info = await this.info(tenantId);
    const today = dayKeyTz(new Date(), info.tz);
    const months = [...new Set([today.slice(0, 7), addDaysToKey(today, COVER_DAYS - 1).slice(0, 7)])];
    for (const m of months) {
      const sheet = await this.sheetOf(tenantId, m);
      if (Object.values(sheet).some((e) => e.day >= today && (e.topic.trim() || e.detail.trim()))) return true;
    }
    const any: number = await this.db.autopilotAsset.count({ where: { tenantId, purgedAt: null, source: { not: FREE_SOURCE } } }).catch(() => 0);
    return any > 0;
  }

  /**
   * rt648 — "Làm lại bài với file mới": a draft still in the team's hands is thrown away and made again, so it takes
   * what the shop has sent since. Team only; only a draft (nothing sent for approval, nothing scheduled) — a post the
   * shop has seen is never replaced behind its back. One caption is written, as for any new draft.
   */
  async renew(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day];
    if (!e?.postId) throw new BadRequestException('Ngày này chưa có bài nháp.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true } }).catch(() => null);
    if (p && p.status !== 'draft' && p.status !== 'cancelled') throw new BadRequestException('Bài đã gửi duyệt hoặc đã lên lịch, không làm lại tự động được.');
    if (p?.status === 'draft') await this.db.scheduledPost.deleteMany({ where: { id: p.id, tenantId, status: 'draft' } });
    const r = await this.draftFor(tenantId, day, user);
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_draft_renewed', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, replaced: p?.id ?? null } }).catch(() => undefined);
    return { ok: true, ...r };
  }

  /**
   * rt681 — "Máy tự làm bài này": the team asks for a post on a day, today included. A day the plan does not have gets
   * a row from the subject and sentence they gave; a plan day keeps its row and takes the sentence. A draft still in
   * the team's hands is made again; a post the shop has been shown is never replaced. Files the staff chose stand.
   * Team only, this shop only; one caption call each, at most REQUESTS_PER_DAY in 24 hours per shop.
   */
  async request(user: AuthenticatedUser, day: unknown, body: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const info = await this.info(tenantId);
    if (day < dayKeyTz(new Date(), info.tz)) throw new BadRequestException('Ngày này đã qua. Chọn hôm nay hoặc một ngày sắp tới.');
    const req = cleanDayRequest(body);
    const used: number = await this.db.auditLog.count({ where: { tenantId, action: 'content.plan_draft_requested', createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }).catch(() => 0);
    if (used >= REQUESTS_PER_DAY) throw new BadRequestException(`Tiệm này đã yêu cầu máy làm bài ${used} lần trong 24 giờ (tối đa ${REQUESTS_PER_DAY}). Sửa tay bản nháp đang có, hoặc thử lại sau.`);
    const month = day.slice(0, 7);
    const sheet = await this.sheetOf(tenantId, month);
    const e = sheet[day] ?? null;
    const p: Row = e?.postId ? await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true } }).catch(() => null) : null;
    if (p && p.status !== 'draft' && p.status !== 'cancelled') throw new BadRequestException('Bài của ngày này đã gửi duyệt hoặc đã lên lịch, máy không làm lại được. Sửa trực tiếp trên bài.');
    const has = !!e && !!(e.topic.trim() || e.detail.trim());
    let patch: { topic?: string; detail?: string } | null = null;
    if (!has) {
      const slot = req.slot ? MONTH_SLOTS.find((x) => x.slot === req.slot) ?? null : null;
      patch = adhocEntry(slot, req.brief);
      if (!patch) throw new BadRequestException('Chọn bài nói về gì, hoặc ghi một câu ý chính.');
    } else if (req.brief) patch = { detail: withStaffAsk(e!.detail, req.brief) };
    if (patch) {
      sheet[day] = mergeEntry(e, patch, day, user.email ?? 'Lumio', new Date());
      await this.writeSheet(tenantId, month, sheet);
    }
    if (p?.status === 'draft') await this.db.scheduledPost.deleteMany({ where: { id: p.id, tenantId, status: 'draft' } });
    const r = await this.draftFor(tenantId, day, user, req);
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_draft_requested', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, adhoc: !has, brief: !!req.brief, chosen: req.assetIds.length, uploaded: req.media.length, ownWords: !!req.message, replaced: p?.id ?? null } }).catch(() => undefined);
    return { ok: true, ...r, view: await this.viewOf(tenantId, day) };
  }

  /**
   * rt686 — "MÁY THIẾT KẾ BÀI NÀY": a plan draft that came out with words only (the library had nothing for its
   * subject) had no "Thiết kế lại" — there was no design to do again — so the person looking at it had no way to get
   * a design at all. This makes the post again with a design: the library is searched afresh (the shop may have sent
   * files since); if it still has nothing for the subject, the post is drawn as a set of designed word pictures in the
   * shop's own style. Drafts only, plan posts only. Team only, this shop only; one caption call, in the daily limit.
   */
  async designBare(user: AuthenticatedUser, postId: unknown) {
    const tenantId = this.team(user);
    if (typeof postId !== 'string' || !/^[\w-]{1,64}$/.test(postId)) throw new BadRequestException('Bài không hợp lệ.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: postId, tenantId }, select: { id: true, status: true, scheduledAt: true, media: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    if (p.status !== 'draft') throw new BadRequestException('Bài đã gửi duyệt hoặc đã lên lịch. Bấm "Sửa bài" để thêm ảnh, hoặc "Thiết kế lại".');
    if (Array.isArray(p.media) && p.media.length) throw new BadRequestException('Bài này đã có ảnh/clip. Bấm "Thiết kế lại" để đổi kiểu thiết kế.');
    const used: number = await this.db.auditLog.count({ where: { tenantId, action: 'content.plan_draft_requested', createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }).catch(() => 0);
    if (used >= REQUESTS_PER_DAY) throw new BadRequestException(`Tiệm này đã yêu cầu máy làm bài ${used} lần trong 24 giờ (tối đa ${REQUESTS_PER_DAY}). Thử lại sau, hoặc bấm "Sửa bài" để thêm ảnh.`);
    const info = await this.info(tenantId);
    const guess = dayKeyTz(new Date(p.scheduledAt), info.tz);
    const sheet = await this.sheetOf(tenantId, guess.slice(0, 7));
    const e = Object.values(sheet).find((x) => x.postId === p.id) ?? null;
    if (!e || !(e.topic.trim() || e.detail.trim())) throw new BadRequestException('Bài này không nằm trong Plan nên máy chưa tự thiết kế được. Bấm "Sửa bài" để thêm ảnh.');
    const day = e.day || guess;
    await this.db.scheduledPost.deleteMany({ where: { id: p.id, tenantId, status: 'draft' } });
    const r = await this.draftFor(tenantId, day, user, null, true);
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_draft_requested', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day, design: true, replaced: p.id } }).catch(() => undefined);
    return { ok: true, id: r.id, day, view: await this.viewOf(tenantId, day) };
  }

  /**
   * rt685 — "Viết lại content": the words of one draft written again, its pictures and design left as they are. The
   * new caption follows today's writing rules (hook alone, short middle, one invitation) and the sentence the staff
   * gave, and is told what the earlier one said so it does not come back the same. Drafts only — a post the shop has
   * been shown is edited by hand. Team only, this shop's post only; one caption call, counted in the same daily limit.
   */
  async rewrite(user: AuthenticatedUser, postId: unknown, body: { ask?: unknown }) {
    const tenantId = this.team(user);
    if (typeof postId !== 'string' || !/^[\w-]{1,64}$/.test(postId)) throw new BadRequestException('Bài không hợp lệ.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: postId, tenantId }, select: { id: true, status: true, message: true, scheduledAt: true, assetIds: true, designSpec: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    if (p.status !== 'draft') throw new BadRequestException('Bài đã gửi duyệt hoặc đã lên lịch nên máy không viết lại. Bấm "Sửa bài" để sửa tay.');
    const used: number = await this.db.auditLog.count({ where: { tenantId, action: 'content.plan_draft_requested', createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } }).catch(() => 0);
    if (used >= REQUESTS_PER_DAY) throw new BadRequestException(`Tiệm này đã yêu cầu máy làm bài ${used} lần trong 24 giờ (tối đa ${REQUESTS_PER_DAY}). Sửa tay, hoặc thử lại sau.`);
    const info = await this.info(tenantId);
    const day = dayKeyTz(new Date(p.scheduledAt), info.tz);
    // rt711: the plan day that MADE this post (two posts may sit on one day now); a promotion's post has its own subject
    const promo = promoOf(p.designSpec);
    const e = promo ? ({ topic: promo.topic, detail: promo.detail } as PlanSheet[string]) : Object.values(await this.sheetOf(tenantId, day.slice(0, 7))).find((x) => x.postId === p.id) ?? null;
    const old = String(p.message ?? '').split(/\n[─—-]{5,}/)[0].trim();
    const topic = e?.topic?.trim() || String((p.designSpec as Row)?.headline ?? '').trim() || old.split('\n')[0].slice(0, 120);
    if (!topic) throw new BadRequestException('Bài chưa có chủ đề để máy viết lại.');
    const ask = typeof body?.ask === 'string' ? body.ask.replace(/\s+/g, ' ').trim().slice(0, 400) : '';
    const brief = [briefOf(e?.detail ?? ''), ask ? `${STAFF_ASK} ${ask}` : '',
      old ? `This post was written once already and the team asked for it to be written again. Give it a different opening line and different wording from this earlier version:\n"${old.slice(0, 600)}"` : ''].filter(Boolean).join('\n');
    const ids: string[] = Array.isArray(p.assetIds) ? p.assetIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 10) : [];
    const assets: Row[] = ids.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, url: true, posterUrl: true, mediaType: true, category: true, subject: true, quality: true, flags: true, faceOk: true, createdAt: true } }).catch(() => []) : [];
    const written = await this.caption(tenantId, info, day, topic, brief, assets.map((a) => ({ ...a, flags: Array.isArray(a.flags) ? a.flags : [], createdAt: new Date(a.createdAt) })) as BinItem[], null, false, isFreeSpec(p.designSpec));
    let message = stripFlags(written.text).trim();
    if (promo) message = withOffer(written.text === fallbackDraft(topic, info.lang) || statesOffer(message) ? promo.fallback : message, promo.offer);
    if (!message) throw new BadRequestException('Máy chưa viết được, thử lại sau ít phút.');
    const kit = (await this.kitOf(tenantId))?.kit ?? null;
    if (kit?.starter && !message.includes(kit.starter.trim())) message = `${message.trimEnd()}${kit.starter}`;
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, status: 'draft' }, data: { message } });
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_draft_requested', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, rewrite: true, ask: !!ask } }).catch(() => undefined);
    return { ok: true, message, view: await this.viewOf(tenantId, day) };
  }

  /** "Tạo bài nháp" on one day. */
  async draft(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const r = await this.draftFor(tenantId, day, user);
    return { ok: true, ...r, view: await this.viewOf(tenantId, day) };
  }

  /** The panel's "Làm bài" block: the post, where it stands, the bin to pick from. */
  async view(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    return this.viewOf(tenantId, day);
  }

  private async viewOf(tenantId: string, day: string) {
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day] ?? null;
    const p: Row = e?.postId ? await this.db.scheduledPost.findFirst({
      where: { id: e.postId, tenantId },
      select: { id: true, tiktok: true, message: true, media: true, channels: true, stage: true, status: true, scheduledAt: true, approvedAt: true, reviewRequestedAt: true, writerName: true, designerName: true, teamNote: true, lastError: true, designState: true, designSpec: true },
    }).catch(() => null) : null;
    const step = stepOf(p);
    const ds = (p?.designSpec ?? {}) as { options?: { name?: string; template?: { name?: string } }[]; rendered?: (string | null)[]; chosen?: number };
    const options = Array.isArray(ds.options) && ds.options.length > 1
      ? ds.options.map((o, i) => ({ name: String(o?.template?.name ?? o?.name ?? `Phương án ${i + 1}`), url: (Array.isArray(ds.rendered) ? ds.rendered[i] : null) ?? null }))
      : [];
    const taken = await this.taken(tenantId, p?.id ?? null);
    const bin = (await this.bin(tenantId)).filter((a) => !taken.has(a.url)).slice(0, 24)
      .map((a) => ({ id: a.id, url: a.url, poster: a.posterUrl, kind: a.mediaType === 'video' ? 'video' : 'image', category: a.category, subject: a.subject, quality: a.quality }));
    return {
      day, step, label: STEP_LABEL[step],
      post: p && p.status !== 'cancelled' ? {
        id: p.id, message: String(p.message ?? ''), media: Array.isArray(p.media) ? p.media : [], channels: p.channels ?? [], stage: p.stage ?? null,
        status: p.status, scheduledAt: p.scheduledAt, writerName: p.writerName ?? null, designerName: p.designerName ?? null, teamNote: p.teamNote ?? null, lastError: p.lastError ?? null,
        // rt590: the machine's design state and, with templates, the options to pick from
        // rt602: the machine drew this post (it has the photos it used), so it can be asked to draw it again
        canRedesign: (p.status === 'draft' || p.status === 'scheduled') && p.designState !== 'todo' && ((Array.isArray((p.designSpec as Row)?.assetIds) && (p.designSpec as Row).assetIds.length > 0) || !!cleanAlbum((p.designSpec as Row)?.text)),
        designState: p.designState ?? null, options, chosen: Number.isInteger(ds.chosen) ? ds.chosen : 0,
        // rt596: the cover as Google will show it (drawn wide), when this post goes there
        wide: sizedUrl(p.designSpec, Array.isArray(p.media) ? (p.media[0] as Row | undefined)?.url : null, 'wide'),
      } : null,
      bin,
      tiktok: await this.tiktokView(tenantId, p),
      // rt684: the approval screen — the words per channel, and what the machine checked (each line a real check, run now)
      texts: p && p.status !== 'cancelled' && typeof (this.publisher as Row)?.textsFor === 'function' ? await this.publisher.textsFor(tenantId, String(p.message ?? '')).catch(() => null) : null,
      checks: p && p.status !== 'cancelled' ? await this.checksOf(tenantId, p) : [],
      lang: p ? (await this.info(tenantId)).lang : null,
      // rt684: does the plan already have this day's subject (then the request form does not ask for one)
      hasIdea: !!e && !!(e.topic.trim() || e.detail.trim()), topic: e?.topic ?? '',
    };
  }

  /**
   * rt684 — "Máy đã kiểm": the checks that stand between a draft and the shop, run on the post as it is now and shown
   * to the person approving. Only checks that exist: the post's language, another business's details in it, and the
   * channels it will go to. Nothing is asserted that was not tested.
   */
  private async checksOf(tenantId: string, p: Row): Promise<{ ok: boolean; vi: string }[]> {
    const out: { ok: boolean; vi: string }[] = [];
    const message = String(p.message ?? '');
    const info = await this.info(tenantId);
    const stray = wrongLanguageLines(message, info.lang, info.name);
    out.push(stray.length
      ? { ok: false, vi: `Có ${stray.length} dòng không phải ${LANG_NAME[info.lang].vi}: "${stray[0].slice(0, 60)}"` }
      : { ok: true, vi: `Đúng ngôn ngữ của tiệm (${LANG_NAME[info.lang].vi})` });
    const facts = (await this.kitOf(tenantId))?.shop ?? null;
    if (facts) {
      const bad = checkPost(message, facts).findings;
      out.push(bad.length ? { ok: false, vi: `Có ${bad.length} thông tin không thuộc về tiệm này: "${bad[0].found}"` } : { ok: true, vi: 'Số điện thoại, địa chỉ, link trong bài đều là của tiệm này' });
    }
    for (const y of yearSlips(message, p.scheduledAt)) out.push({ ok: false, vi: yearNote(y) });
    const media: Row[] = Array.isArray(p.media) ? p.media : [];
    out.push(media.length ? { ok: true, vi: `Có ${media.length} ảnh/clip` } : { ok: false, vi: 'Chưa có ảnh/clip' });
    if (p.designState === 'todo') out.push({ ok: false, vi: 'Máy đang dựng thiết kế, chưa xong' });
    const names: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', tiktok: 'TikTok' };
    const ch: string[] = Array.isArray(p.channels) ? p.channels : [];
    out.push({ ok: ch.length > 0, vi: ch.length ? `Kênh sẽ đăng: ${ch.map((c) => names[c] ?? c).join(', ')}` : 'Chưa có kênh nào' });
    return out;
  }

  /**
   * rt682 — TikTok on the approval panel: this shop's account, the privacy levels TikTok allows it (never a default —
   * TikTok's guidelines have the person posting choose), and whether this post can go there (one video, no photos,
   * the machine's reel finished). Null when the shop has not connected TikTok. This tenant's connection only.
   */
  private async tiktokView(tenantId: string, p: Row) {
    if (!p || p.status === 'cancelled' || typeof (this.publisher as Row)?.tiktokFacts !== 'function') return null;
    const f = await this.publisher.tiktokFacts(tenantId).catch(() => null);
    if (!f) return null;
    const media: Row[] = Array.isArray(p.media) ? p.media : [];
    const vids = media.filter((m) => m?.kind === 'video');
    const photos = media.filter((m) => m?.kind !== 'video');
    const why = f.target.needsReconnect ? 'Kết nối TikTok của tiệm đã hết hạn, cần kết nối lại ở Lịch đăng bài.'
      : !vids.length ? 'Bài này không có video nên không lên TikTok.'
      : vids.length > 1 ? 'TikTok đăng một video mỗi bài.'
      : photos.length ? 'TikTok không đăng chung ảnh với video.'
      : p.designState === 'todo' ? 'Máy đang dựng video. Dựng xong mới chọn TikTok được.' : '';
    const video = vids[0]?.url ? String(vids[0].url) : null;
    const saved = Array.isArray(p.channels) && p.channels.includes('tiktok') ? cleanTikTokOptions(p.tiktok) : null;
    const c = f.creator;
    return {
      account: f.target.username ? `@${f.target.username}` : f.target.displayName ?? 'TikTok',
      fits: !why, why, video,
      privacyOptions: (c?.privacyOptions ?? []).map((k) => ({ key: k, vi: PRIVACY_LABEL[k].vi })),
      commentDisabled: !!c?.commentDisabled, duetDisabled: !!c?.duetDisabled, stitchDisabled: !!c?.stitchDisabled,
      checklist: TIKTOK_CHECKLIST.map((x) => x.vi),
      saved: saved ? { privacy: saved.privacy, allowComment: saved.allowComment, allowDuet: saved.allowDuet, allowStitch: saved.allowStitch, yourBrand: saved.disclose && saved.yourBrand, aigc: saved.aigc, confirmed: saved.confirmed && saved.confirmedFor === video } : null,
    };
  }

  /**
   * The design a plan day's post is to be drawn in: the trade's house style
   * around the lead picture, in the shop's language, dressed for an occasion
   * when the day is one, with the salon's templates or the trade's
   * compositions as options. Used when a draft is first made and again when
   * the team asks for it to be designed afresh (rt602).
   */
  private async specOf(
    tenantId: string, info: Awaited<ReturnType<PlanDraftService['info']>>, day: string, e: PlanSheet[string],
    design: { kind: 'video' | 'photo' | 'carousel' | 'slideshow'; assetIds: string[]; /** rt721: how many pictures the post shows, when that was chosen */ pictures?: number }, headline: string, framing: unknown, photoCount: number,
    /** rt617: how many times this post has been designed AGAIN — each time it is offered the next looks, not the same three */
    redo = 0,
    /** rt639: the lines shown on screen during a reel (its steps, tips, question…) */
    story: ReelStory | null = null,
    /** rt694: the looks this very post was offered the time before — "design again" never offers one of them back */
    avoid: readonly string[] = [],
    /** rt701: how many clips (or, with none, photos) the reel is cut from — a board is not asked for with fewer than three */
    sources?: number,
    /** rt701: the edit this very reel wore until now — "design again" never cuts it the same way twice running */
    wore?: string | null,
    /** rt762: for its template — what this post already wore, the subject when it is not the plan day's, the one a person chose */
    film: { tried?: readonly string[]; slot?: 'offer'; pick?: string; category?: string | null } = {},
  ) {
    const turn = dayIndex(day) + Math.max(0, Math.floor(redo));
    const brandRow: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } }).catch(() => null);
    const brain: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BRAIN_KEY } } }).catch(() => null);
    const knobs = brainKnobs(readBrain(brain?.value ?? null));
    const style = withHouseStyle(styleFor(info.industry), knobs);
    const ap: Row = await this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null);
    const kitAll = await this.kitOf(tenantId);
    // rt621: this shop's own hand, and what it has worn lately (its own posts only), so nothing comes round twice in a row
    const wornRows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId, status: { not: 'cancelled' }, scheduledAt: { lte: new Date(new Date(`${day}T12:00:00Z`).getTime() + 7 * 86_400_000) } },
      orderBy: { scheduledAt: 'desc' }, take: 12, select: { designSpec: true },
    }).catch(() => []);
    const worn = wornLately(wornRows.map((r) => r.designSpec));
    // (rt694: the post's own last three lead the list, so they are the first left out — with forty looks to a trade,
    // skipping only what the shop CHOSE lately could still bring one of the three back)
    const shop = { id: tenantId, looks: [...avoid, ...worn.looks], reels: wore ? [wore, ...worn.reels] : worn.reels, boards: worn.boards };
    const spec = designSpecFor(design, 0, {
      shop,
      headline, lang: info.lang,
      accent: String((brandRow?.branding as { accentColor?: unknown } | null)?.accentColor ?? ''), salon: info.name,
      link: printedLink((kitAll?.shop as { bookingUrl?: string | null } | null)?.bookingUrl ?? ''), music: cleanSettings(ap?.value ?? {}).music, voice: cleanSettings(ap?.value ?? {}).voice,
      style, framing: framing ? cleanFraming(framing) : null,
    });
    // rt632: the invitation drawn on the post follows the day's goal in the route (save, ask, visit…), not one line for every post
    spec.sub = ctaFor(e.detail, info.lang, spec.sub, e.topic);
    // rt590: a photo post is drawn into up to three of the salon's chosen templates (a real designer's
    // layout, its boxes filled); the team picks one. No template chosen → the house style, as before.
    const tpls = spec.kind === 'photo' && this.templates ? await this.templates.optionsFor(tenantId, useOf(e)).catch(() => []) : [];
    // rt592: with no template chosen, the trade's own compositions are drawn instead (up to three, turned by
    // the day so the feed varies); the team picks one. One only → it is simply the design.
    // rt688: the composition the shop's own samples or the team's hint asked for leads the options
    const comps = spec.kind === 'photo' && !tpls.length ? composesWith(composesFor(style.key, photoCount, turn), knobs.compose, photoCount) : [];
    // rt598: a post about Christmas, the New Year, Tết, Valentine's… is dressed for it (the season's colour, an ornament, a seal)
    const occasion = occasionOf(day, occasionText(e, headline), info.market);
    // rt618: a plan reel is edited in the trade's format, turned by the day — and by each "design again" (rt617)
    // rt640: a reel about a service on the shop's own menu says which, and how long it takes (this shop's rows only)
    const menu: Row[] = spec.kind === 'reel' ? await Promise.resolve().then(() => this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true, durationMinutes: true }, take: 200 })).catch(() => []) : [];
    const tag = spec.kind === 'reel' ? serviceTag(e.topic, menu, info.lang) : null;
    // rt641: and the shop's own Google rating closes it (this shop's setting only; nothing when Google has not reported it lately)
    const gr: Row = spec.kind === 'reel' ? await Promise.resolve().then(() => this.db.setting.findFirst({ where: { tenantId, key: 'googleReviews' }, select: { value: true } })).catch(() => null) : null;
    const proof = spec.kind === 'reel' ? proofLine(gr?.value ?? null, info.lang) : null;
    // rt701: the edit is the trade's next in turn — never the one this reel just wore, and a board only with enough to lay on it (then with the shop's next turn through its scenes)
    const edit = story?.kind === 'ba' ? 'reveal' : reelFormatFor(style.key, turn, shop, sources);
    // rt762: and before its edit, the template made for its day or its subject (reel-topics) — only where the post has what the
    // template shows. The edit stays beside it: a page that cannot draw the template cuts the reel that way.
    const tpl = spec.kind !== 'reel' ? null : film.pick ?? videoTemplateFor({ trade: style.key, sources: sources ?? design.assetIds.length, headline, story, shopId: tenantId, turn, occasion, slot: film.slot ?? slotOfEntry(e), category: film.category, worn: await wornMarks(this.db, tenantId, new Date(`${day}T12:00:00Z`)) /* rt763: this shop's last forty-odd reels, not the three or four among its last twelve posts */, tried: film.tried });
    const { boardTurn: _old, ...plain } = spec as typeof spec & { boardTurn?: number }; void _old;
    // rt702: ONE video file goes to every channel of the post, and TikTok may be added when the post is approved — so a plan
    // reel is made to the strictest channel's rule: no web link (and never a phone number) is drawn inside the video.
    // TikTok keeps such videos off its For You page and its checklist makes the staff confirm there is none; the link is
    // in the caption or the bio on every channel anyway.
    const turned = spec.kind === 'reel' ? { ...plain, link: '', reel: edit, ...(edit === 'board' ? { boardTurn: nextBoardTurn(worn.boards) + Math.max(0, Math.floor(redo)) /* rt704: a board designed again turns to OTHER scenes — the post's own earlier board is no longer in its spec to be counted */ } : {}), vary: reelSeed(tenantId, turn), dress: reelDressFor(style.key), len: reelLength({ slot: film.slot ?? slotOfEntry(e), occasion, story, category: film.category }) /* rt770 */, tv: 4 /* rt762: made since the templates exist; rt763: since the library doubled; rt767: since they follow the product; rt770: since they run as long as their subject needs */, ...(tpl ? { tpl } : {}), ...(film.tried?.length ? { tried: [...film.tried] } : {}), ...(film.pick ? { pickedBy: 'team' } : {}), ...(e.pillar ? { pillar: e.pillar } : {}) /* rt707: what the post is for sets the pace of its music */, ...(story ? { story } : {}), ...(tag ? { tag } : {}), ...(proof ? { proof } : {}), ...(redo > 0 ? { redo } : {}) } : spec;
    const dressed = occasion ? { ...turned, occasion } : turned;
    // rt607: a trade with recipes (layouts that are data — nail first) is offered three of those instead, walking
    // through the library day by day. Each keeps a composition beside it: that is what the wide Google cover is
    // drawn in when a recipe cannot be, and what an older open page draws. rt608: an occasion post wears them too.
    // rt721: only looks that hold up in a post of this many pictures: none that would stand small in a tile, for three only those that fill a tall cover
    const pictures = design.pictures ?? (photoCount === 3 ? 4 : photoCount);
    const purpose = purposeOf(occasion, slotOfEntry(e)) ?? ANY; const first = spec.kind === 'photo' && !tpls.length ? recipesFor(style.key, photoCount, turn, shop, pictures, purpose) : [];
    const recs = first.length ? await this.clearLooks(tenantId, design.assetIds, first, () => [1, 2, 3, 4, 5].flatMap((k) => recipesFor(style.key, photoCount, turn + k * 7, shop, pictures, k > 2 ? ANY : purpose)), { headline, sub: spec.sub, salon: spec.salon, link: spec.link, accent: String(spec.accent ?? '#5B3FD9'), occasion: occasion ?? undefined, lang: info.lang, sig: (spec as { sig?: { voice?: string; paper?: string } }).sig }) : first;
    if (recs.length) {
      const fall = comps[0] ?? 'poster';
      // rt613: on one day in three the last of the three is a look the monthly refresh added (when this trade has any)
      const opts = withLearned(recs.map((r) => ({ compose: fall, recipe: r.key, name: r.name })), (await this.learnedLooks()).filter((l) => subjectHidden(l.recipe.layers) <= HIDDEN_MOST).filter((l) => windowsOf(l.recipe.layers) <= photoCount && !thinType(l.recipe.layers) /* rt766 */).filter((l) => pictures < 2 || (pictures !== 3 && lookFill(l.recipe.layers) >= fullEnough(l.recipe.photos[0]))), style.key, photoCount, turn);
      return { ...dressed, compose: fall, options: opts, rendered: [], look: 3 /* rt766: chosen without the quiet looks, no photo twice; rt767: and none that hides the product */, ...(redo > 0 ? { redo } : {}) };
    }
    return tpls.length ? { ...dressed, template: tpls[0], options: tpls.map((t) => ({ template: t })), rendered: [] }
      : comps.length > 1 ? { ...dressed, compose: comps[0], options: comps.map((c) => ({ compose: c, name: COMPOSE_NAMES[c] })), rendered: [] }
        : comps.length === 1 ? { ...dressed, compose: comps[0] } : dressed;
  }

  /**
   * rt767 — the looks that would lay their words, notes or second photo over the product give way to others of the same walk.
   * Each photo is asked about once (the shop's own files only); nothing known, or no way to measure → the looks as they were.
   */
  private async clearLooks<T extends { key: string }>(tenantId: string, assetIds: string[], chosen: T[], more: () => T[], words: Parameters<NonNullable<NonNullable<ReturnType<typeof sharedDrawer>>['shows']>>[2]): Promise<T[]> {
    const drawer = this.looks?.available() ? sharedDrawer() : null; if (!drawer?.shows) return chosen;
    try {
      const rows: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: assetIds }, mediaType: 'photo' }, select: { id: true, mediaType: true, url: true, width: true, height: true, framing: true } });
      const photos = assetIds.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as Row[]; if (!photos.length) return chosen;
      const seen = await this.looks!.photos(tenantId, photos); const subjects = photos.map((r) => lookOf(seen.get(String(r.id))).subject); if (!subjects.some(Boolean)) return chosen;
      const sizes = photos.map((r) => sizeOf(seen.get(String(r.id)), r.width, r.height));
      return await pickClear(chosen, more(), async (r) => { await new Promise((res) => setImmediate(res)); return drawer.shows!(r.key, sizes, { ...words, subjects }); });
    } catch (e) { this.log.warn(`clear looks ${tenantId}: ${(e as Error).message}`); return chosen; }
  }

  /**
   * rt602 — "Thiết kế lại". The post's picture or reel is drawn again from the
   * same photos and clips, by today's rules (the trade's compositions, the
   * shop's language, the occasion, the wide cover for Google). The words and
   * the schedule are untouched, and the old picture stays on the post until
   * the new one is ready, so nothing goes out half-made. A draft only: once a
   * post is on the calendar the salon may already have approved what it saw.
   */
  async redesign(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day];
    if (!e?.postId) throw new BadRequestException('Ngày này chưa có bài nháp.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true, scheduledAt: true, designSpec: true, assetIds: true, media: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new BadRequestException('Ngày này chưa có bài nháp.');
    await this.redesignOne(user, tenantId, p, e, day);
    return { ok: true, view: await this.viewOf(tenantId, day) };
  }

  /**
   * rt603 — the same, for the ONE post open on the calendar (by its id, not
   * its plan day): the button sits on the post being looked at. The plan day
   * that made it is found from the post; a post with no plan day behind it is
   * read from its own words.
   */
  async redesignPost(user: AuthenticatedUser, postId: unknown, /** rt762: the video template a person chose for it */ tpl?: unknown) {
    const tenantId = this.team(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId }, select: { id: true, status: true, scheduledAt: true, designSpec: true, assetIds: true, message: true, media: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    const { e, day } = await this.entryOf(tenantId, p);
    if (tpl !== undefined && tpl !== null && tpl !== '') {
      if (!videoTemplate(tpl)) throw new BadRequestException('Không có mẫu video này.');
      const why = (await this.choicesOf(tenantId, p, e, e.day || day)).find((c) => c.key === tpl)?.why; if (why !== null) throw new BadRequestException(why ?? 'Mẫu này không dùng cho ngành của tiệm.');
      await this.redesignOne(user, tenantId, p, e, e.day || day, false, RESTYLE_ACTION, String(tpl));
    } else await this.redesignOne(user, tenantId, p, e, e.day || day);
    return { ok: true, id: p.id };
  }

  /** rt762: the video templates of this shop's trade, each with whether this post can wear it, and the one it wears. Team only; this salon's posts only. */
  async videoTemplates(user: AuthenticatedUser, postId: unknown): Promise<{ now: string | null; trade: string; items: VideoChoice[] }> {
    const tenantId = this.team(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId }, select: { id: true, status: true, scheduledAt: true, designSpec: true, assetIds: true, message: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    const s = (p.designSpec ?? {}) as Row; const trade = styleFor((await this.info(tenantId)).industry).key; if (s.kind !== 'reel') return { now: null, trade, items: [] };
    const { e, day } = await this.entryOf(tenantId, p); const now = typeof s.cut === 'string' ? (s.cut.startsWith('tpl:') ? s.cut.slice(4) : null) : typeof s.tpl === 'string' ? s.tpl : null;
    return { now, trade, items: await this.choicesOf(tenantId, p, e, e.day || day) };
  }
  private async choicesOf(tenantId: string, p: Row, e: PlanSheet[string], day: string): Promise<VideoChoice[]> {
    const s = (p.designSpec ?? {}) as Row; if (s.kind !== 'reel') return []; const info = await this.info(tenantId);
    const ids: string[] = (Array.isArray(s.assetIds) ? s.assetIds : []).map(String).slice(0, 5); const rows: Row[] = ids.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids }, purgedAt: null }, select: { id: true, mediaType: true } }).catch(() => []) : [];
    const clips = rows.filter((r) => r.mediaType === 'video').length; const headline = String(s.headline ?? '');
    return videoChoices({ trade: styleFor(info.industry).key, sources: clips ? Math.min(4, clips) : rows.length, headline, story: cleanStory(s.story), offer: slotOfEntry(e) === 'offer' || !!promoOf(p.designSpec), occasion: occasionOf(day, occasionText(e, headline), info.market), worn: await wornMarks(this.db, tenantId) });
  }

  /** The plan day that made this post; one with no plan day behind it is read from its own words. */
  private async entryOf(tenantId: string, p: Row): Promise<{ e: PlanSheet[string]; day: string }> {
    const info = await this.info(tenantId);
    const day = dayKeyTz(new Date(p.scheduledAt), info.tz);
    const sheet = await this.sheetOf(tenantId, day.slice(0, 7));
    const e = Object.values(sheet).find((x) => x.postId === p.id)
      ?? { day, pillar: '', topic: String(p.message ?? '').split('\n')[0].slice(0, 120), detail: '', mediaUrl: '', air: [], format: '', postId: p.id, updatedAt: null, updatedBy: null } as PlanSheet[string];
    return { e, day };
  }

  /** rt743: drafts that could not be drawn again (their photo has gone) are not asked about every ten minutes */
  private readonly notAgain = new Set<string>();
  /** and once none is left, the question is asked again only the next day */
  private restyleAfter = 0;

  /**
   * rt743 — a few waiting drafts nobody has touched are drawn again in the hand-made sheets (rules in hand-restyle.ts).
   * Read across shops, nearest first; every write names the post's own shop. Returns how many were sent to be drawn.
   */
  async restyleWaiting(now = new Date()): Promise<number> {
    // rt744: a draft with a picture is not sent back to be drawn while the media host takes nothing
    if (process.env.HAND_RESTYLE === 'false' || now.getTime() < this.restyleAfter || !storeReport().ok) return 0;
    const since = new Date(now.getTime() - 24 * 3_600_000);
    const done: Row[] = await this.db.auditLog.findMany({ where: { action: RESTYLE_ACTION, createdAt: { gte: since } }, select: { tenantId: true }, take: RESTYLE_A_DAY });
    if (done.length >= RESTYLE_A_DAY) return 0;
    const perShop = new Map<string, number>(); for (const d of done) perShop.set(String(d.tenantId), (perShop.get(String(d.tenantId)) ?? 0) + 1);
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { status: 'draft', designState: 'done', approvedAt: null, tenant: { status: 'ACTIVE' }, scheduledAt: { gte: new Date(now.getTime() + RESTYLE_MIN_HOURS * 3_600_000), lte: new Date(now.getTime() + RESTYLE_MAX_DAYS * 86_400_000) } },
      orderBy: { scheduledAt: 'asc' }, take: 600,
      select: { id: true, tenantId: true, status: true, stage: true, designState: true, scheduledAt: true, approvedAt: true, reviewRequestedAt: true, designerName: true, designSpec: true, assetIds: true, message: true, media: true },
    });
    if (!rows.some((p) => !this.notAgain.has(p.id) && mayRestyle(p, now))) { this.restyleAfter = now.getTime() + 24 * 3_600_000; return 0; }
    const who = { userId: null, email: 'Lumio (mẫu thủ công)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
    let sent = 0;
    for (const p of rows) {
      if (sent >= RESTYLE_A_PASS || done.length + sent >= RESTYLE_A_DAY) break;
      const tenantId = String(p.tenantId); if (this.notAgain.has(p.id) || (perShop.get(tenantId) ?? 0) >= RESTYLE_SHOP_DAY || !mayRestyle(p, now)) continue;
      try {
        const { e, day } = await this.entryOf(tenantId, p);
        await this.redesignOne(who, tenantId, p, e, e.day || day, true);
        sent += 1; perShop.set(tenantId, (perShop.get(tenantId) ?? 0) + 1);
      } catch (err) { this.notAgain.add(p.id); this.log.warn(`restyle ${tenantId} ${p.id}: ${(err as Error).message}`); }
    }
    return sent;
  }

  /** rt745: the newest thing the audit log says was done to this post, under its own shop. */
  private async lastTouch(tenantId: string, postId: string): Promise<{ action: string; at: number } | null> {
    const l: Row = await this.db.auditLog.findFirst({ where: { tenantId, resourceId: postId }, orderBy: { createdAt: 'desc' }, select: { action: true, createdAt: true } }).catch(() => null);
    return l ? { action: String(l.action), at: new Date(l.createdAt).getTime() } : null;
  }

  /**
   * rt745 — POSTS GIVEN UP ON ARE DRAWN AGAIN. A page that fails twice to hand in a drawing marks the post 'skipped' and
   * nothing ever looks at it again. While the media host was full (30/12/2026) every drawing failed that way. Now that it
   * takes files, each such post is queued once more — only where nobody has changed it since: it still shows the shop's
   * raw files, or the very picture it wore when a new design was asked for (`was`). Costs no AI. Read across shops, written per shop.
   */
  async retrySkipped(now = new Date()): Promise<number> {
    if (now.getTime() < this.skippedAfter || !storeReport().ok) return 0;
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { designState: 'skipped', status: { in: ['draft', 'scheduled'] }, approvedAt: null, tenant: { status: 'ACTIVE' }, scheduledAt: { gte: new Date(now.getTime() + 3_600_000) } },
      orderBy: { scheduledAt: 'asc' }, take: 200, select: { id: true, tenantId: true, designSpec: true, media: true },
    }).catch(() => []);
    let sent = 0;
    for (const p of rows.filter((x) => mayRetry(x.designSpec))) {
      if (sent >= RETRY_A_PASS) return sent;
      const tenantId = String(p.tenantId); const spec = p.designSpec as { assetIds: unknown[] };
      const files: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: spec.assetIds.map(String) }, purgedAt: null }, select: { id: true, url: true, posterUrl: true } }).catch(() => []);
      if (files.length < spec.assetIds.length) continue;
      const own = new Set(files.flatMap((f) => [f.url, f.posterUrl]).filter(Boolean).map(String)); const shown = (Array.isArray(p.media) ? p.media : []).map((m: Row) => String(m?.url ?? ''));
      const raw = shown.length > 0 && shown.every((u: string) => own.has(u)); const was = (p.designSpec as Row).was; if (!raw && !(typeof was === 'string' && was && shown[0] === was)) continue;
      const done = await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, designState: 'skipped', approvedAt: null }, data: { designState: 'todo', designSpec: { ...spec, again: 1 } as never } });
      if (!done?.count) continue;
      sent += 1;
      await this.audit?.log({ tenantId, userId: null, action: 'content.plan_design_retried', resourceType: 'scheduled_post', resourceId: String(p.id), metadata: { raw } }).catch(() => undefined);
    }
    this.skippedAfter = now.getTime() + 6 * 3_600_000;
    return sent;
  }
  private skippedAfter = 0;

  /**
   * rt745 — THE REELS TOO. Photo drafts are drawn again by the server (restyleWaiting); a reel can only be drawn by a
   * browser, so it is asked for by the designer-machine page itself, when that page is open, able to film and has nothing
   * else to do: never queued with nobody there to draw it. Same rules as the photos, and the last thing done to the post
   * must be the machine's own drawing, from before the templates (rt762). The old reel stays on the post until then.
   */
  async restyleReels(now = new Date()): Promise<number> {
    if (process.env.HAND_RESTYLE === 'false' || now.getTime() < this.reelsAfter || !storeReport().ok) return 0;
    const done: Row[] = await this.db.auditLog.findMany({ where: { action: RESTYLE_REEL_ACTION, createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } }, select: { tenantId: true }, take: REELS_A_DAY });
    if (done.length >= REELS_A_DAY) return 0;
    const perShop = new Map<string, number>(); for (const d of done) perShop.set(String(d.tenantId), (perShop.get(String(d.tenantId)) ?? 0) + 1);
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { status: 'draft', designState: 'done', approvedAt: null, tenant: { status: 'ACTIVE' }, scheduledAt: { gte: new Date(now.getTime() + RESTYLE_MIN_HOURS * 3_600_000), lte: new Date(now.getTime() + RESTYLE_MAX_DAYS * 86_400_000) } },
      orderBy: { scheduledAt: 'asc' }, take: 600,
      select: { id: true, tenantId: true, status: true, stage: true, designState: true, scheduledAt: true, approvedAt: true, reviewRequestedAt: true, designerName: true, designSpec: true, assetIds: true, message: true, media: true, updatedAt: true },
    });
    const who = { userId: null, email: 'Lumio (mẫu thủ công)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser; let sent = 0; let more = false;
    for (const p of rows) {
      const tenantId = String(p.tenantId); if (this.notAgain.has(p.id) || !mayRestyleReel(p, now)) continue;
      if (sent >= REELS_A_PASS || done.length + sent >= REELS_A_DAY) { more = true; break; }
      if ((perShop.get(tenantId) ?? 0) >= REELS_SHOP_DAY) continue;
      const t = await this.lastTouch(tenantId, String(p.id));
      // a save by the staff leaves no line in the log but moves the post's own clock: only a reel untouched since it was filmed
      // (rt762: whether it was filmed before the templates existed is read off its design — mayRestyleReel)
      if (!t || t.action !== 'autopilot.designed' || Math.abs(new Date(p.updatedAt).getTime() - t.at) > 2 * 60_000) { this.notAgain.add(p.id); continue; }
      try {
        const { e, day } = await this.entryOf(tenantId, p);
        await this.redesignOne(who, tenantId, p, e, e.day || day, true, RESTYLE_REEL_ACTION);
        sent += 1; perShop.set(tenantId, (perShop.get(tenantId) ?? 0) + 1);
      } catch (err) { this.notAgain.add(p.id); this.log.warn(`reel restyle ${tenantId} ${p.id}: ${(err as Error).message}`); }
    }
    if (!more) this.reelsAfter = now.getTime() + 6 * 3_600_000;
    return sent;
  }
  private reelsAfter = 0;

  /**
   * rt770: a reel that is to run longer than ten seconds but was cut from one or two files takes more of the same folder and
   * kind, up to three — this shop's own, in no other post. Only on a day of the plan whose files the machine chose itself;
   * nothing that fits → the reel stays as long as it was.
   */
  private async moreFor(tenantId: string, p: Row, e: PlanSheet[string], day: string, have: Row[]): Promise<Row[]> {
    if (have.length >= 3 || e.postId !== p.id || isFreeSpec(p.designSpec) || promoOf(p.designSpec)) return []; const lead = have[0]; if (have.some((a) => a.mediaType !== lead.mediaType)) return [];
    const info = await this.info(tenantId); const story = cleanStory((p.designSpec as Row)?.story); if (story?.kind === 'ba') return [];
    if (reelLength({ slot: slotOfEntry(e), story, category: lead.category, occasion: occasionOf(day, occasionText(e), info.market) }) === 'short') return [];
    const note: Row = await this.db.scheduledPost.findFirst({ where: { id: p.id, tenantId }, select: { teamNote: true } }).catch(() => null); if (!/tự tạo từ Plan/.test(String(note?.teamNote ?? ''))) return [];
    const shown = await this.shown(tenantId, String(p.id)); const mine = new Set(have.map((a) => String(a.url)));
    const more = pickBin((await this.bin(tenantId)).filter((a) => a.category === lead.category && a.mediaType === lead.mediaType), e, new Set([...shown.taken, ...shown.again, ...mine]), foldersFor(styleFor(info.industry).key), { recent: shown.recent, market: info.market });
    return more.filter((a) => a.mediaType === lead.mediaType && a.category === lead.category && !mine.has(a.url)).slice(0, 3 - have.length);
  }

  private async redesignOne(user: AuthenticatedUser, tenantId: string, p: Row, e: PlanSheet[string], day: string, /** rt743: the machine going back to its own waiting draft, not a person asking */ restyle = false, restyleAs = RESTYLE_ACTION, /** rt762 */ pick?: string) {
    if (p.status === 'posted' || p.status === 'publishing') throw new BadRequestException('Bài đã đăng, không thiết kế lại được.');
    // rt604: a post already on the calendar can be designed again too — it keeps its slot, and its old picture
    // until the new one is ready. (Refusing here was a dead end for the person looking at the post.)
    if (p.status !== 'draft' && p.status !== 'scheduled') throw new BadRequestException('Bài này không còn ở trạng thái thiết kế lại được.');
    if (new Date(p.scheduledAt).getTime() < Date.now() + 30 * 60 * 1000) throw new BadRequestException('Bài sắp tới giờ đăng, không kịp dựng lại.');
    const old = (p.designSpec ?? {}) as { kind?: string; headline?: string; assetIds?: string[]; redo?: unknown; story?: unknown };
    // rt617: "design again" must give something NEW — the same three looks drawn a second time look like nothing happened
    const redo = (Number.isInteger(old.redo) ? Number(old.redo) : 0) + 1;
    // rt651: an album of words is drawn again in its next look (the grounds turn); its words stay — they were read and approved
    // rt653: a before/after album keeps its two photos and its words; only its look turns
    const oldBa = cleanBeforeAfter((p.designSpec as Row)?.ba);
    if (oldBa) {
      const done = await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, status: { in: ['draft', 'scheduled'] } }, data: { designState: 'todo', designSpec: { ...(p.designSpec as Row), redo, ba: { ...oldBa, turn: (oldBa.turn ?? 0) + 1 } } as never } });
      if (!done?.count) throw new BadRequestException('Bài vừa đổi trạng thái, thử lại.');
      await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_redesign', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, kind: 'before_after_album' } }).catch(() => undefined);
      return;
    }
    const oldAlbum = cleanAlbum((p.designSpec as Row)?.text);
    if (oldAlbum && !(Array.isArray(old.assetIds) && old.assetIds.length)) {
      const done = await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, status: { in: ['draft', 'scheduled'] } }, data: { designState: 'todo', designSpec: { ...(p.designSpec as Row), redo, text: { ...oldAlbum, turn: (oldAlbum.turn ?? 0) + 1 } } as never } });
      if (!done?.count) throw new BadRequestException('Bài vừa đổi trạng thái, thử lại.');
      await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_redesign', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, kind: 'text_album' } }).catch(() => undefined);
      return;
    }
    const ids: string[] = ((Array.isArray(old.assetIds) && old.assetIds.length ? old.assetIds : Array.isArray(p.assetIds) ? p.assetIds : []) as unknown[]).map(String).slice(0, 5);
    if (!ids.length) throw new BadRequestException('Bài này không do máy dựng (ảnh do nhân viên đặt vào), nên không có gì để dựng lại.');
    const rows: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids }, purgedAt: null }, select: { id: true, mediaType: true, category: true, framing: true, url: true } }).catch(() => []);
    let assets = ids.map((id: string) => rows.find((r) => r.id === id)).filter(Boolean) as Row[];
    if (!assets.length || assets[0].id !== ids[0]) throw new BadRequestException('Ảnh/clip gốc của bài không còn trong kho. Chọn ảnh khác cho bài rồi tạo lại.');
    if (old.kind === 'reel') assets = [...assets, ...await this.moreFor(tenantId, p, e, day, assets)];
    const clipsN = assets.filter((a) => a.mediaType === 'video').length; const clips = clipsN > 0;
    const kind = old.kind === 'reel' ? (clips ? 'video' : 'slideshow') : assets.length > 1 ? 'carousel' : 'photo';
    const info = await this.info(tenantId);
    // rt614: a redesign also puts right a headline that was drawn in the wrong language
    const headline = inLanguage(String(old.headline ?? ''), info.lang, fallbackHeadline(String(assets[0].category ?? 'result'), info.lang, info.industry), info.name);
    const full = await this.specOf(tenantId, info, day, e, { kind, assetIds: assets.map((a) => String(a.id)), pictures: countOf(p.designSpec, assets.length) ?? undefined }, headline, assets[0].framing, assets.filter((a) => a.mediaType !== 'video').length || assets.length, redo,
      old.kind === 'reel' ? cleanStory(old.story) ?? await this.scenesFor(tenantId, info, e) : null,
      (Array.isArray((p.designSpec as Row)?.options) ? ((p.designSpec as Row).options as Row[]) : []).map((o) => String(o?.recipe ?? '')).filter(Boolean),
      // rt701: as the drawer will count them (clips when there are any, else photos), and the edit the reel wore until now (what was really drawn, when that is known)
      clipsN ? Math.min(4, clipsN) : Math.min(5, assets.length), woreEdit(p.designSpec),
      { tried: triedNow(p.designSpec), pick, category: assets[0].category, ...(promoOf(p.designSpec) ? { slot: 'offer' as const } : {}) });
    // rt762: a waiting reel is only filmed again when there is a template made for it — another cut alone is no reason
    if (restyleAs === RESTYLE_REEL_ACTION && !(full as Row).tpl) throw new BadRequestException('Bài này chưa có mẫu video riêng.');
    // rt707: the music this reel had goes along, so the next drawing takes another
    const tune = (full as Row).kind === 'reel' ? cleanTune((p.designSpec as Row)?.tune) : null;
    // rt711: a promotion's words on the picture are the offer the owner agreed to; only the look changes
    const kept = promoOf(p.designSpec);
    // rt615: the album's other pictures go back to their originals so they are cut again (and signed with the shop's name)
    const album = kind === 'carousel' ? slidesToOriginals(p.media, assets.map((a) => (a.mediaType === 'video' ? null : String(a.url ?? '')))) : null;
    const done = await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, status: restyle ? 'draft' : { in: ['draft', 'scheduled'] }, ...(restyle ? { designState: 'done', approvedAt: null } : {}) }, data: { designState: 'todo', ...(assets.length > ids.length ? { assetIds: assets.map((a) => String(a.id)) } : {}), designSpec: { ...full, ...(isFreeSpec(p.designSpec) ? { free: 1 } : {}), ...(typeof (p.media as Row[] | null)?.[0]?.url === 'string' ? { was: String((p.media as Row[])[0].url) } : {}), ...(restyle ? { hand: restyleAs === RESTYLE_REEL_ACTION ? 3 : 1 } : {}), ...(Number.isInteger((p.designSpec as Row)?.fb) ? { fb: (p.designSpec as Row).fb } : {}), ...(tune ? { tune } : {}), ...(kept ? { headline: kept.headline, sub: kept.sub, promo: kept } : {}) } as never, ...(album ? { media: album as never } : {}) } });
    if (!done?.count) throw new BadRequestException('Bài vừa đổi trạng thái, thử lại.');
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: restyle ? restyleAs : 'content.plan_redesign', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, kind, ...(pick ? { tpl: pick } : {}) } }).catch(() => undefined);
  }

  /**
   * rt698 — "Sửa chỗ sai": the staff say what is wrong on this post's design and the machine corrects THAT, keeping
   * the design (design-fix.ts). Kept apart from "Thiết kế lại toàn bộ" above: this never turns to another look, and
   * when it cannot find what to correct it changes nothing. The post's own salon only; the team only; every
   * correction is written to the audit log with what was asked and what was changed.
   */
  async fixPost(user: AuthenticatedUser, postId: unknown, body: unknown) {
    const tenantId = this.team(user);
    const prompt = String((body as { prompt?: unknown } | null)?.prompt ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (prompt.length < 4) throw new BadRequestException('Ghi rõ chỗ sai và muốn sửa thành gì (ví dụ: đổi "Pedcure" thành "Pedicure").');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId }, select: { id: true, status: true, scheduledAt: true, designSpec: true, designState: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    if (p.status === 'posted' || p.status === 'publishing') throw new BadRequestException('Bài đã đăng, không sửa thiết kế được.');
    if (p.status !== 'draft' && p.status !== 'scheduled') throw new BadRequestException('Bài này không còn ở trạng thái sửa được.');
    if (p.designState === 'todo') throw new BadRequestException('Máy đang dựng bài này. Đợi dựng xong rồi sửa.');
    if (new Date(p.scheduledAt).getTime() < Date.now() + 30 * 60 * 1000) throw new BadRequestException('Bài sắp tới giờ đăng, không kịp dựng lại.');
    const spec = (p.designSpec ?? null) as Record<string, unknown> | null;
    const fields = fixFields(spec);
    if (!spec || (spec.kind !== 'photo' && spec.kind !== 'reel') || !fields.length) throw new BadRequestException('Bài này không do máy thiết kế nên không sửa chi tiết ở đây được. Bấm "Sửa bài" để đổi ảnh hoặc chữ.');
    const info = await this.info(tenantId);
    const ids = (Array.isArray(spec.assetIds) ? spec.assetIds : []).map(String);
    const rows: Row[] = spec.kind === 'reel' && ids.length ? await this.db.autopilotAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, mediaType: true, category: true } }).catch(() => []) : [];
    const clips = fixClips(spec, rows.map((r) => ({ id: String(r.id), mediaType: r.mediaType, category: r.category })));
    // a correction written as "A" thành "B" is read here, with no model; anything else is read by the model, within the shop's daily number
    let ask = quickFix(prompt, fields); const by = ask ? 'quick' : 'ai';
    if (!ask) {
      if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) throw new BadRequestException('Máy chưa đọc được câu này. Ghi theo mẫu: đổi "chữ sai" thành "chữ đúng".');
      const today: number = await this.db.auditLog?.count({ where: { tenantId, action: FIX_ACTION, createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }).catch(() => 0) ?? 0;
      if (today >= FIXES_PER_DAY) throw new BadRequestException(`Hôm nay tiệm này đã dùng hết ${FIXES_PER_DAY} lần sửa bằng máy. Ghi theo mẫu: đổi "chữ sai" thành "chữ đúng" (không tính lượt), hoặc thử lại ngày mai.`);
      const out = await this.askFix({
        system: FIX_SYSTEM,
        messages: [{ role: 'user', content: fixQuestion({ shop: info.name, trade: info.trade, language: LANG_NAME[info.lang].en, kind: spec.kind === 'reel' ? 'a short vertical video' : 'a picture post', fields, clips, accent: String(spec.accent ?? ''), music: spec.kind === 'reel' ? spec.music !== false : null, prompt }) }],
        max_tokens: 500, timeoutMs: 30_000,
      }).catch(() => ({ ok: false }) as { ok: false });
      const reply = out.ok ? (out as Row).reply : null;
      this.usage?.record({ feature: 'autopilot', tenantId, model: reply?.usage?.model ?? 'unknown', input: reply?.usage?.input ?? 0, output: reply?.usage?.output ?? 0, failed: !out.ok });
      const text = ((reply?.content ?? []) as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text || '').join('\n');
      ask = parseFix(text);
      if (!ask) {
        // (counted, so a bad day cannot run past the daily number)
        await this.audit?.log({ tenantId, userId: user.userId ?? null, action: FIX_ACTION, resourceType: 'scheduled_post', resourceId: p.id, metadata: { prompt, by, failed: true } }).catch(() => undefined);
        return { ok: false, id: p.id, understood: '', applied: [], skipped: [], cannot: 'Máy chưa đọc được yêu cầu này. Ghi rõ hơn chỗ sai và muốn sửa thành gì. Bài được giữ nguyên.' };
      }
    }
    const res = applyFix(spec, ask, info.lang, info.name);
    if (!res.applied.length) {
      await this.audit?.log({ tenantId, userId: user.userId ?? null, action: FIX_ACTION, resourceType: 'scheduled_post', resourceId: p.id, metadata: { prompt, by, applied: [], skipped: res.skipped } }).catch(() => undefined);
      return { ok: false, id: p.id, understood: ask.understood, applied: [], skipped: res.skipped, cannot: ask.cannot || (res.skipped.length ? '' : 'Máy không thấy phần nào trong thiết kế cần sửa theo câu này. Bài được giữ nguyên; muốn đổi kiểu thiết kế thì bấm "Thiết kế lại toàn bộ".') };
    }
    const log = [...(Array.isArray(spec.fixes) ? (spec.fixes as unknown[]) : []).slice(-9), { at: new Date().toISOString(), by: user.userId ?? null, prompt, applied: res.applied }];
    // only while the post is still what was read: a person may have changed it meanwhile
    const done = await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, status: { in: ['draft', 'scheduled'] }, designState: p.designState }, data: { designState: 'todo', designSpec: { ...res.spec, fixes: log } as never } });
    if (!done?.count) throw new BadRequestException('Bài vừa đổi trạng thái, thử lại.');
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: FIX_ACTION, resourceType: 'scheduled_post', resourceId: p.id, metadata: { prompt, by, applied: res.applied, skipped: res.skipped } }).catch(() => undefined);
    return { ok: true, id: p.id, understood: ask.understood, applied: res.applied, skipped: res.skipped, cannot: ask.cannot };
  }
  private askFix: typeof llmChat = llmChat;

  /** rt590: the team picks one of the drawn options; it becomes the post's picture (other slides stay). */
  async choose(user: AuthenticatedUser, day: unknown, opt: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day];
    if (!e?.postId) throw new BadRequestException('Ngày này chưa có bài nháp.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: { id: true, status: true, media: true, designSpec: true } }).catch(() => null);
    await this.chooseOne(user, tenantId, p, opt, day);
    return { ok: true, view: await this.viewOf(tenantId, day) };
  }

  /** rt606: the same choice, made on the post open on the calendar (by its id). */
  async choosePost(user: AuthenticatedUser, postId: unknown, opt: unknown) {
    const tenantId = this.team(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId }, select: { id: true, status: true, media: true, designSpec: true } }).catch(() => null);
    if (!p) throw new NotFoundException('Không tìm thấy bài này.');
    await this.chooseOne(user, tenantId, p, opt, null);
    return { ok: true, id: p.id };
  }

  /** rt613: the learned looks (platform data, the same for every salon), checked again on the way out and held ten minutes. */
  private learnedCache: { at: number; list: Learned[] } | null = null;
  private async learnedLooks(): Promise<Learned[]> {
    if (this.learnedCache && Date.now() - this.learnedCache.at < 10 * 60_000) return this.learnedCache.list;
    const row: Row = await this.db.platformConfig?.findUnique({ where: { key: LEARNED_KEY } }).catch(() => null);
    let list: Learned[] = [];
    try { list = cleanLearned(row?.value ? JSON.parse(String(row.value)) : []); } catch { list = []; }
    this.learnedCache = { at: Date.now(), list };
    return list;
  }

  private async chooseOne(user: AuthenticatedUser, tenantId: string, p: Row, opt: unknown, day: string | null) {
    if (!p || p.status === 'cancelled' || p.status === 'posted' || p.status === 'publishing') throw new BadRequestException('Bài không còn đổi được.');
    const ds = (p.designSpec ?? {}) as { rendered?: (string | null)[] };
    const i = Number(opt);
    const url = Array.isArray(ds.rendered) && Number.isInteger(i) ? ds.rendered[i] : null;
    if (!url || !HTTPS.test(url)) throw new BadRequestException('Phương án này chưa dựng xong.');
    const old = Array.isArray(p.media) ? (p.media as Row[]) : [];
    await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId }, data: { media: [{ url, kind: 'image' }, ...old.slice(1)], designSpec: { ...ds, chosen: i, pickedBy: 'team' } as never } });
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.design_choose', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, opt: i } }).catch(() => undefined);
  }

  /** rt680: the post's channels plus every connected one that accepts it; a failure to read connections changes nothing. */
  private async channelsFor(tenantId: string, draft: { message: string; media: never }, base: never[] | string[], strict = false, /** rt764 */ stock = false): Promise<{ channels: never[]; skipped: { channel: string; why: string }[] }> {
    try {
      const a = await this.publisher.autoChannels(tenantId, draft, base as never, strict) as unknown as { channels: string[]; skipped: { channel: string; why: string }[] };
      // rt764: Google Business Profile takes no stock pictures (they are to be taken at the place): such a post goes to the shop's other channels
      if (stock && a.channels.includes('google') && a.channels.length > 1) return { channels: a.channels.filter((c) => c !== 'google') as never[], skipped: [...a.skipped, { channel: 'google', why: 'Google không nhận ảnh từ nguồn miễn phí, chỉ nhận ảnh chụp tại tiệm' }] };
      return a as never;
    }
    catch { return { channels: base as never[], skipped: [] }; }
  }

  /**
   * The panel's buttons. save = keep the words and pictures; design = hand
   * the post to the designer; send = lock it on the calendar and ask the
   * salon to approve. The publisher does the checking, as it does for the
   * composer, so a post that cannot go out is refused here too.
   */
  async finish(user: AuthenticatedUser, day: unknown, body: { message?: unknown; media?: unknown; action?: unknown; time?: unknown; tiktok?: unknown }) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const e = (await this.sheetOf(tenantId, day.slice(0, 7)))[day];
    if (!e?.postId) throw new BadRequestException('Ngày này chưa có bài nháp.');
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: e.postId, tenantId }, select: FINISH_SELECT }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài của ngày này.');
    const r = await this.finishOne(user, tenantId, p, e, day, body);
    return { ok: true, view: await this.viewOf(tenantId, day), ...r };
  }

  /**
   * rt710 — "Duyệt" in the post window: the same approval as the day panel's, for the ONE post open on the calendar, at
   * the day and hour it already has (a post moved on the calendar is approved where it now is). The same checks run:
   * the shop's own contact details, one language, each channel's rules. A TikTok nobody chose a privacy level for is
   * left out and named, never a reason to refuse the rest. This salon's posts only; the team only.
   */
  async approvePost(user: AuthenticatedUser, postId: unknown) {
    const tenantId = this.team(user);
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: String(postId ?? ''), tenantId }, select: { ...FINISH_SELECT, scheduledAt: true } }).catch(() => null);
    if (!p || p.status === 'cancelled') throw new NotFoundException('Không tìm thấy bài này.');
    if (p.status !== 'draft') throw new BadRequestException('Bài này đã duyệt rồi.');
    if (p.designState === 'todo') throw new BadRequestException('Máy đang dựng hình/video cho bài này. Đợi dựng xong, xem lại rồi duyệt.');
    if (!(Array.isArray(p.media) && p.media.length)) throw new BadRequestException('Bài chưa có ảnh hoặc video. Bấm "Sửa bài" để thêm, hoặc để máy thiết kế.');
    const at = new Date(p.scheduledAt);
    if (at.getTime() < Date.now()) throw new BadRequestException('Giờ đăng của bài đã qua. Bấm "Sửa bài", chọn giờ mới rồi duyệt.');
    const info = await this.info(tenantId); const day = dayKeyTz(at, info.tz);
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: info.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
    const e = Object.values(await this.sheetOf(tenantId, day.slice(0, 7))).find((x) => x.postId === p.id) ?? ({ day, postId: p.id, air: [] } as unknown as PlanSheet[string]);
    const r = await this.finishOne(user, tenantId, p, e, day, { action: 'send', time }, true);
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.post_locked', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, time } }).catch(() => undefined);
    return { ok: true, id: p.id, ...r };
  }

  // ------------------------------------------------------------------ rt711: a promotion's posts

  /** One post of a promotion, made now. Team only (the caller's salon); it stays a draft until the owner agrees. */
  async promoPost(user: AuthenticatedUser, slot: { day: string; time: string }, promo: PromoPost): Promise<{ id: string }> {
    const tenantId = this.team(user);
    const r = await this.draftFor(tenantId, slot.day, user, { assetIds: [], media: [], message: '', time: slot.time }, true, promo);
    return { id: r.id };
  }

  /** The owner said yes: one post of the promotion goes on the calendar at `slot`. false = it cannot go out as it is (and why). */
  async promoSchedule(tenantId: string, promoId: string, postId: string, slot: { day: string; time: string }, by: string): Promise<{ ok: boolean; why?: string }> {
    const p: Row = await this.db.scheduledPost.findFirst({ where: { id: postId, tenantId }, select: { ...FINISH_SELECT, designSpec: true } }).catch(() => null);
    if (!p || p.status !== 'draft' || promoOf(p.designSpec)?.id !== promoId) return { ok: false, why: 'Bài không còn là bản nháp của khuyến mãi này.' };
    if (p.designState === 'todo') return { ok: false, why: 'Bài còn đang thiết kế.' };
    if (!(Array.isArray(p.media) && p.media.length)) return { ok: false, why: 'Bài chưa có hình.' };
    const who = { tenantId, userId: null, email: by, role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
    try {
      await this.finishOne(who, tenantId, p, { day: slot.day, postId, air: [] } as unknown as PlanSheet[string], slot.day, { action: 'send', time: slot.time }, true, true);
      await this.db.scheduledPost.updateMany({ where: { id: postId, tenantId }, data: { approvedAt: new Date(), approvedByName: by } });
      return { ok: true };
    } catch (e) { return { ok: false, why: String((e as Error).message ?? '').slice(0, 240) }; }
  }

  /** What the promotion window shows of each post. This salon's posts only. */
  async promoPosts(tenantId: string, ids: string[]) {
    if (!ids.length) return [];
    const rows: Row[] = await this.db.scheduledPost.findMany({ where: { tenantId, id: { in: ids }, status: { not: 'cancelled' } }, select: { id: true, status: true, message: true, media: true, designState: true, scheduledAt: true } }).catch(() => []);
    return rows.map((p) => { const m = Array.isArray(p.media) ? (p.media[0] as Row | undefined) : undefined; return { id: String(p.id), status: String(p.status), message: String(p.message ?? ''), scheduledAt: new Date(p.scheduledAt).toISOString(), image: m ? String(m.kind === 'video' ? m.poster ?? '' : m.url ?? '') || null : null, video: m?.kind === 'video' ? String(m.url ?? '') : null, drawing: p.designState === 'todo' }; });
  }

  private async finishOne(user: AuthenticatedUser, tenantId: string, p: Row, e: PlanSheet[string], day: string, body: { message?: unknown; media?: unknown; action?: unknown; time?: unknown; tiktok?: unknown }, leaveOutTikTok = false, /** rt711: the owner has just said yes to this very post — it is not sent to them again */ agreed = false) {
    if (p.status === 'posted') throw new BadRequestException('Bài đã đăng rồi.');
    const action = body?.action === 'send' ? 'send' : body?.action === 'design' ? 'design' : 'save';
    const message = typeof body?.message === 'string' ? body.message.slice(0, 63206) : String(p.message ?? '');
    const media = Array.isArray(body?.media)
      ? (body.media as Row[]).filter((m) => m && typeof m.url === 'string' && HTTPS.test(m.url)).slice(0, 10).map((m) => ({ url: String(m.url), kind: m.kind === 'video' ? 'video' : 'image', ...(m.kind === 'video' && typeof m.poster === 'string' ? { poster: m.poster } : {}) }))
      : (Array.isArray(p.media) ? p.media : []);
    const time = typeof body?.time === 'string' && /^\d{2}:\d{2}$/.test(body.time) ? body.time : DRAFT_HOUR;
    const had: Row[] = Array.isArray(p.channels) && p.channels.length ? p.channels : channelsOf(e.air);
    // rt680: locking it on the calendar is when the channels are settled — every connected channel that accepts this
    // post is added (a draft made before this rule gets them here); one that would refuse it is left out, not forced
    const auto = action === 'send' ? await this.channelsFor(tenantId, { message, media: media as never }, had as never, true, isFreeSpec(p.designSpec)) : { channels: had as never[], skipped: [] };
    let channels: never[] = auto.channels;
    // rt682: TikTok goes on a plan post when the staff chose its privacy level in the panel (TikTok's rule: the person
    // posting chooses, no default). Judged before anything is saved, so a refusal is read by the person who chose.
    let tiktok: TikTokPostOptions | null = null;
    if (body?.tiktok === null) channels = channels.filter((c) => c !== 'tiktok');
    else if (body?.tiktok !== undefined) {
      const o = cleanTikTokOptions(body.tiktok);
      const video = (media as Row[]).find((m) => m?.kind === 'video');
      if (!o) throw new BadRequestException('TikTok: chưa chọn quyền riêng tư cho video này.');
      if (!video) throw new BadRequestException('TikTok: bài này không có video.');
      tiktok = { ...o, confirmedFor: o.confirmed ? String(video.url) : null };
      if (action === 'send') {
        const no = await this.publisher.tiktokCheck(tenantId, { message, media: media as never }, tiktok, channels.some((c) => c !== 'tiktok'));
        if (no) throw new BadRequestException(`TikTok: ${no}`);
      }
      channels = [...new Set([...channels, 'tiktok' as never])];
      await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.plan_tiktok_chosen', resourceType: 'scheduled_post', resourceId: p.id, metadata: { day, privacy: o.privacy, send: action === 'send' } }).catch(() => undefined);
    }
    // rt544: the composer's rule, here too — a caption naming another business's phone, address,
    // site or handle is not sent to the client.
    if (action === 'send') {
      const facts = (await this.kitOf(tenantId))?.shop ?? null;
      const bad = facts ? checkPost(message, facts).findings : [];
      if (bad.length) {
        throw new BadRequestException(`Bài có ${bad.length} thông tin không thuộc về tiệm này: ${bad.map((f) => f.expected ? `"${f.found}" → nên là "${f.expected}"` : `"${f.found}"`).join('; ')}. Sửa rồi gửi lại.`);
      }
      const year = yearSlips(message, `${day}T12:00:00Z`)[0];
      if (year) throw new BadRequestException(`${yearNote(year)} Sửa rồi gửi lại.`);
      // rt614: one language per post, and the shop's — a caption with a line in another language is not sent to the client
      const info = await this.info(tenantId);
      const stray = wrongLanguageLines(message, info.lang, info.name);
      if (stray.length) {
        throw new BadRequestException(`Tiệm này đăng bằng ${LANG_NAME[info.lang].vi}, nhưng bài có ${stray.length} dòng viết bằng ngôn ngữ khác: "${stray[0].slice(0, 80)}"${stray.length > 1 ? '…' : ''}. Sửa cho đúng một ngôn ngữ rồi gửi lại.`);
      }
    }
    // rt589: the team chose other pictures while the machine was still designing — theirs stand.
    const urls = (xs: unknown) => (Array.isArray(xs) ? xs : []).map((m: Row) => String(m?.url ?? '')).join('|');
    if (p.designState === 'todo' && Array.isArray(body?.media) && urls(media) !== urls(p.media)) {
      await this.db.scheduledPost.updateMany({ where: { id: p.id, tenantId, designState: 'todo' }, data: { designState: 'skipped' } }).catch(() => undefined);
    }
    await this.publisher.save(user, {
      id: p.id, channels, message, media, scheduledAt: `${day}T${time}`, ...(tiktok ? { tiktok } : {}),
      status: action === 'send' ? 'scheduled' : 'draft', stage: action === 'send' ? 'ready' : action === 'design' ? 'design' : 'writing',
    }, ...(leaveOutTikTok ? [{ unattended: true, ...(agreed ? { promoAgreed: true } : {}) }] : []));
    if (action === 'send' && !agreed) {
      await this.publisher.requestReview(user, p.id, 'Bài mới theo Plan tháng — mời anh/chị xem và bấm duyệt ạ.').catch((err) => this.log.warn(`review ask ${p.id}: ${(err as Error).message}`));
    }
    return { channels, skipped: auto.skipped };
  }

  // ------------------------------------------------------------------ rt595: the week in one approval

  /** The week `day` falls in: each planned day, its draft, and whether it can go on the calendar. This salon's only. */
  async week(user: AuthenticatedUser, day: unknown) {
    const tenantId = this.team(user);
    if (!isDayKey(day)) throw new BadRequestException('day must be YYYY-MM-DD');
    const days = weekOf(day);
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    const today = dayKeyTz(new Date(), String(t?.timezone || 'UTC'));
    const sheets = new Map<string, PlanSheet>();
    for (const m of new Set(days.map((d) => d.slice(0, 7)))) sheets.set(m, await this.sheetOf(tenantId, m));
    const entries = days.map((d) => ({ d, e: sheets.get(d.slice(0, 7))?.[d] })).filter((x) => x.e && (x.e.topic || x.e.detail || x.e.postId));
    const ids = entries.map((x) => x.e!.postId).filter((x): x is string => !!x);
    const posts: Row[] = ids.length ? await this.db.scheduledPost.findMany({
      where: { tenantId, id: { in: ids } }, select: { id: true, status: true, message: true, media: true, designState: true, channels: true, designSpec: true },
    }).catch(() => []) : [];
    const items = entries.map(({ d, e }) => {
      const p = posts.find((x) => x.id === e!.postId) ?? null;
      const st = weekStateOf(d, today, p);
      const first = Array.isArray(p?.media) ? (p.media[0] as Row | undefined) : undefined;
      return {
        day: d, topic: String(e!.topic ?? ''), ...st,
        thumb: first ? String(first.kind === 'video' ? first.poster ?? '' : first.url ?? '') || null : null,
        isVideo: first?.kind === 'video', text: String(p?.message ?? '').slice(0, 140),
        channels: Array.isArray(p?.channels) ? p.channels : [],
        wide: first && first.kind !== 'video' ? sizedUrl(p?.designSpec, first.url, 'wide') : null,
      };
    });
    return { from: days[0], to: days[6], today, items, ready: items.filter((i) => i.state === 'ready').length };
  }

  /**
   * Lock every finished draft of the week onto the calendar and ask the salon
   * to approve — the same step as the day panel's button, run for each ready
   * day. `skip` leaves days out. A day that cannot go (another shop's phone in
   * the caption, a channel not connected…) is reported, not forced; the rest
   * still go.
   */
  async approveWeek(user: AuthenticatedUser, day: unknown, body: { skip?: unknown }) {
    const tenantId = this.team(user);
    const view = await this.week(user, day);
    const skip = new Set(Array.isArray(body?.skip) ? body.skip.map(String) : []);
    const sent: string[] = []; const failed: { day: string; why: string }[] = [];
    for (const it of view.items) {
      if (it.state !== 'ready' || skip.has(it.day)) continue;
      try { await this.finish(user, it.day, { action: 'send' }); sent.push(it.day); }
      catch (err) { failed.push({ day: it.day, why: String((err as Error).message ?? 'Chưa lên lịch được').slice(0, 300) }); }
    }
    await this.audit?.log({ tenantId, userId: user.userId, action: 'plan.week_approved', resourceType: 'plan_sheet', resourceId: view.from, metadata: { sent, failed: failed.map((f) => f.day), skipped: [...skip] } });
    return { ok: true, sent, failed, view: await this.week(user, day) };
  }

  /**
   * Once a day: every salon with a plan gets drafts for its subjects due in
   * the next DRAFT_AHEAD_DAYS (two weeks) — at most DRAFT_PER_RUN per salon per run, so a salon
   * whose plan was just filled is drafted over a few days, not in one burst.
   */
  async sweep(): Promise<number> {
    const rows: Row[] = await this.db.setting.findMany({ where: { key: { startsWith: `${PLAN_SHEET_KEY}:` } }, select: { tenantId: true }, distinct: ['tenantId'], take: 2000 }).catch(() => []);
    let made = 0;
    for (const { tenantId } of rows) {
      made += await this.startShop(tenantId);
    }
    return made;
  }

  /** One shop's next posts, as many as a run makes. rt746: also what "Bắt đầu vận hành" sets off, without waiting for the morning. */
  startShop(tenantId: string): Promise<number> {
    return this.alone(tenantId, async () => {
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true, timezone: true } }).catch(() => null);
      if (!t || t.status !== 'ACTIVE') return 0;
      const today = dayKeyTz(new Date(), String(t.timezone || 'UTC'));
      const months = [...new Set([today.slice(0, 7), addMonthOf(today, DRAFT_AHEAD_DAYS)])];
      const due: string[] = []; let made = 0;
      for (const m of months) due.push(...draftDays(await this.sheetOf(tenantId, m), today));
      const who = { tenantId, userId: null, email: 'Lumio (plan tự động)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
      for (const day of due.slice(0, DRAFT_PER_RUN)) {
        try { if ((await this.draftFor(tenantId, day, who)).created) made += 1; }
        catch (err) { this.log.warn(`plan draft ${tenantId} ${day}: ${(err as Error).message}`); }
      }
      return made;
    });
  }

  /** rt746: a shop's days are made by one hand at a time — a start, the morning run and files arriving can fall together. */
  private readonly hands = new Map<string, Promise<unknown>>();
  private alone<T>(tenantId: string, work: () => Promise<T>): Promise<T> {
    const run = (this.hands.get(tenantId) ?? Promise.resolve()).then(work, work); const done = run.catch(() => undefined);
    this.hands.set(tenantId, done); void done.then(() => { if (this.hands.get(tenantId) === done) this.hands.delete(tenantId); });
    return run;
  }

  /**
   * rt739 — FILES ARRIVED: go back to the days that were waiting for them (rules in library-fill.ts). `since` is the
   * last look; null = every shop with a library (once after a start). Returns the shops to look at again next time —
   * still sending, or more days than one pass may make.
   */
  async fillFromLibrary(since: Date | null, again: Iterable<string> = [], now = new Date()): Promise<{ made: number; later: string[] }> {
    const rows: Row[] = await this.db.autopilotAsset.findMany({
      where: { status: 'ready', purgedAt: null, ...(since ? { updatedAt: { gte: since } } : {}) }, distinct: ['tenantId'], select: { tenantId: true }, take: 2000,
    });
    let made = 0; const later: string[] = [];
    for (const tenantId of new Set([...rows.map((r) => String(r.tenantId)), ...again])) {
      try { const r = await this.alone(tenantId, () => this.fillTenant(tenantId, now)); made += r.made; if (r.more) later.push(tenantId); }
      catch (err) { this.log.warn(`library fill ${tenantId}: ${(err as Error).message}`); }
    }
    return { made, later };
  }

  /** One shop. Every read and write names it. */
  private async fillTenant(tenantId: string, now: Date): Promise<{ made: number; more: boolean }> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true, timezone: true } });
    if (!t || t.status !== 'ACTIVE') return { made: 0, more: false };
    const today = dayKeyTz(now, String(t.timezone || 'UTC')); const last = addDaysToKey(today, DRAFT_AHEAD_DAYS - 1);
    const months = [...new Set([today.slice(0, 7), last.slice(0, 7)])];
    const sheet: PlanSheet = Object.assign({}, ...(await Promise.all(months.map((m) => this.sheetOf(tenantId, m)))));
    const days = Object.values(sheet).filter((e) => e.day >= today && e.day <= last && (e.topic.trim() || e.detail.trim())).sort((a, b) => a.day.localeCompare(b.day));
    if (!days.length) return { made: 0, more: false };
    const ids = days.map((e) => e.postId).filter((x): x is string => !!x);
    const posts: Row[] = ids.length ? await this.db.scheduledPost.findMany({
      where: { tenantId, id: { in: ids } }, select: { id: true, status: true, stage: true, media: true, designState: true, writerName: true, designerName: true, scheduledAt: true, createdAt: true, updatedAt: true, message: true, designSpec: true, approvedAt: true, reviewRequestedAt: true },
    }) : [];
    // today without a post is a person's to decide; a later day without one is made here instead of tomorrow morning
    const open = days.map((e) => ({ e, p: posts.find((x) => x.id === e.postId) ?? null })).filter(({ e, p }) => (e.postId ? !!p && (mayFill(p, now) || freeDraft(p, now) || wordsOnly(p, now)) : e.day > today));
    if (!open.length) return { made: 0, more: false };
    const fresh: Row[] = await this.db.autopilotAsset.findMany({ where: { tenantId, purgedAt: null, source: { not: FREE_SOURCE }, createdAt: { gte: new Date(now.getTime() - 3_600_000) } }, select: { createdAt: true, readAt: true }, take: 300 });
    if (stillArriving(fresh as never, now)) return { made: 0, more: true };
    const used: number = await this.db.auditLog.count({ where: { tenantId, action: 'content.plan_draft_filled', createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } } });
    const info = await this.info(tenantId); const defs = foldersFor(styleFor(info.industry).key); const bin = await this.bin(tenantId);
    const who = { tenantId, userId: null, email: 'Lumio (plan tự động)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
    let made = 0;
    for (const { e, p } of open) {
      // looked at again for each day: the one before may have taken the file. Nothing for this day = nothing is asked of the AI
      const shown = await this.shown(tenantId, p?.id ?? null);
      let own = pickBin(bin, e, new Set([...shown.taken, ...shown.again]), defs, { recent: shown.recent, market: info.market }); const any = !own.length; if (any) own = this.ownAny(bin, e, new Set([...shown.taken, ...shown.again]), defs, { recent: shown.recent, market: info.market }); if (!own.length) continue;
      // rt764: a draft made from free pictures, or of words only, gives way to the shop's own file of the right kind, as long as nobody has touched it
      const bare = !p || mayFill(p, now);
      if (!bare && ((!any && fitOf(own[0], wantedFolders(e, defs), defs) === 'other' && hintOf(own[0].flags).day !== e.day.slice(5)) || !(await this.asMade(tenantId, p)))) continue;
      if (made >= FILL_A_PASS || used + made >= FILL_A_DAY) return { made, more: true };
      const ask = p ? { assetIds: [], media: [], message: bare && wordsTouched(p) ? String(p.message ?? '') : '', time: hourIn(p.scheduledAt, info.tz) } : null;
      const r = await this.draftFor(tenantId, e.day, who, ask, false, null, p?.id ?? null);
      if (!r.created) continue;
      made += 1;
      await this.audit?.log({ tenantId, userId: null, action: 'content.plan_draft_filled', resourceType: 'scheduled_post', resourceId: r.id, metadata: { day: e.day, inPlace: !!p } }).catch(() => undefined);
    }
    return { made, more: false };
  }

  /** rt764: is this post still as the machine left it? Its own clock has not moved since the machine drew it (or it is waiting to be drawn since the machine made it). */
  private async asMade(tenantId: string, p: Row): Promise<boolean> {
    if (p.designState === 'todo') return !wordsTouched(p);
    const t = await this.lastTouch(tenantId, String(p.id));
    return !!t && t.action === 'autopilot.designed' && Math.abs(new Date(p.updatedAt).getTime() - t.at) <= 2 * 60_000;
  }

  /** rt764: posts no free picture was found for, and when: not asked about again the same day. */
  private readonly noFree = new Map<string, number>();
  /**
   * rt764 — DRAFTS ALREADY WAITING WITH WORDS ONLY. A shop that sends nothing has its next two weeks drafted without a
   * picture, or as albums of words. They are given real pictures from the free libraries, nearest day first, a few a pass.
   * Read across shops; each post is made again under its own shop, in place. Returns how many.
   */
  async fillFromFree(now = new Date()): Promise<number> {
    if (!this.free?.available() || !storeReport().ok) return 0;
    const done: Row[] = await this.db.auditLog.findMany({ where: { action: FREE_ACTION, createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } }, select: { tenantId: true }, take: FREE_A_DAY * 3 });
    if (done.length >= FREE_A_DAY) return 0;
    const perShop = new Map<string, number>(); for (const d of done) perShop.set(String(d.tenantId), (perShop.get(String(d.tenantId)) ?? 0) + 1);
    for (const [id, at] of this.noFree) if (now.getTime() - at > 24 * 3_600_000) this.noFree.delete(id);
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { status: 'draft', approvedAt: null, tenant: { status: 'ACTIVE' }, scheduledAt: { gte: new Date(now.getTime() + 2 * 3_600_000), lte: new Date(now.getTime() + DRAFT_AHEAD_DAYS * 86_400_000) } }, orderBy: { scheduledAt: 'asc' }, take: 1200,
      select: { id: true, tenantId: true, status: true, stage: true, media: true, designState: true, writerName: true, designerName: true, scheduledAt: true, createdAt: true, updatedAt: true, message: true, designSpec: true, approvedAt: true, reviewRequestedAt: true },
    });
    let made = 0; let tried = 0; const off = new Set<string>();
    for (const p of rows) {
      if (tried >= FREE_A_PASS || done.length + made >= FREE_A_DAY) break;
      const tenantId = String(p.tenantId); if (off.has(tenantId) || this.noFree.has(p.id) || !wordsOnly(p, now) || (perShop.get(tenantId) ?? 0) >= FREE_SHOP_DAY) continue;
      if (!(await this.free.enabled(tenantId))) { off.add(tenantId); continue; }
      const ok = await this.alone(tenantId, () => this.freeOne(tenantId, p, now)).catch((err) => { this.log.warn(`free fill ${tenantId} ${p.id}: ${(err as Error).message}`); return false; });
      if (ok === null) { this.noFree.set(p.id, now.getTime()); continue; }
      tried += 1; if (ok) { made += 1; perShop.set(tenantId, (perShop.get(tenantId) ?? 0) + 1); } else this.noFree.set(p.id, now.getTime());
    }
    return made;
  }
  /** One waiting post of one shop. null = not the machine's to change (nothing was asked of the AI); false = nothing found. */
  private async freeOne(tenantId: string, p: Row, now: Date): Promise<boolean | null> {
    const bare = mayFill(p, now); if (!bare && !(await this.asMade(tenantId, p))) return null;
    const { e } = await this.entryOf(tenantId, p); if (e.postId !== p.id || !isDayKey(e.day) || !(e.topic.trim() || e.detail.trim())) return null;
    if (!(await this.sheetOf(tenantId, e.day.slice(0, 7)))[e.day]) return null;
    const info = await this.info(tenantId); const who = { tenantId, userId: null, email: 'Lumio (plan tự động)', role: UserRole.SUPER_ADMIN } as unknown as AuthenticatedUser;
    const ask = { assetIds: [], media: [], message: bare && wordsTouched(p) ? String(p.message ?? '') : '', time: hourIn(p.scheduledAt, info.tz) };
    await this.draftFor(tenantId, e.day, who, ask, false, null, p.id, true);
    const after: Row = await this.db.scheduledPost.findFirst({ where: { id: p.id, tenantId }, select: { media: true, designSpec: true } });
    return Array.isArray(after?.media) && after.media.length > 0 && !(after.designSpec as Row)?.text;
  }

  /** rt764: free pictures on or off for one shop. The Lumio team only. */
  async setFree(user: AuthenticatedUser, body: { enabled?: unknown }) {
    const tenantId = this.team(user); const enabled = body?.enabled !== false;
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: FREE_KEY } }, create: { tenantId, key: FREE_KEY, value: { enabled } }, update: { value: { enabled } } });
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.free_media_setting', resourceType: 'setting', resourceId: FREE_KEY, metadata: { enabled } }).catch(() => undefined);
    return { ok: true, enabled };
  }
}

function addMonthOf(day: string, plusDays: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + plusDays - 1);
  return d.toISOString().slice(0, 7);
}
