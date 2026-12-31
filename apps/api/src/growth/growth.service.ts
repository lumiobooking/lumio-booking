import { planCoverage, tradeFromMenu, type PlanGate } from './trade-coverage';
import { spaKind } from '../common/wash-house';
import { BRIEF_KEY, BRIEF_MISSING_VI, briefReady, cleanBrief, needsBrief, tradeWithBrief, type BusinessBrief } from './business-brief';
import type { SeoTrade } from '../public/seo-trade';
import { shapeForTrade } from './trade-shape';
import { famOf, type Fam } from './content-plan';
import { cleanModeChoice, contactsOf, MODE_KEY, resolveMode, type ModeChoice, type ModeView } from './measure-mode';
import { randomBytes } from 'crypto';
import { applyPatch, cleanOverrides, mergeRollout, OVERRIDES_KEY, OVERRIDES_PREV_KEY, publicOverrides, type ReportOverrides, type RolloutRow } from './report-overrides';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { addDaysToKey, dayKeyTz, monthRangeTz, startOfDayTz } from '../common/salon-time';
import { CHANNEL_VI } from '../common/booking-channel';
import { buildSystems, type SystemFacts } from './systems';
import { adPlan, leaks, situations, tradeChannels, tradeGroup, type PlaybookFacts } from './playbook';
import { MAX_TASKS, TASKS_KEY, cleanTask, doneInMonth, suggestTasks, type TeamTask } from './team-tasks';
import { buildRollout, cleanMark, ROLLOUT_KEY, type StepMark } from './rollout';
import { ownerQuestions } from './questions';
import { contentPlan, phaseOf } from './content-plan';
import { contentCalendar, cleanPackage, packageFor, type CalendarInput, type PostPackage, MONTH_SLOTS, POSTS_PER_MONTH_KEY, ROTATION, type CalDay, type TopicKey } from './content-calendar';
import { regionOf, type Region } from './month-themes';
import { routeNote, threeMonths, LANG_VI, REGION_VI, type PostLang } from './route-note';
import { CONTENT_FOCUS_KEY, cleanFocusMarks, contentFocus, FOCUS_RULES, type FocusKey } from './content-focus';
import { FORMAT_KIND, KIND_FORMAT, PILLAR_TOPIC, TOPIC_PILLAR, dayWork, type DayWork, type PostRow } from './content-work';
import { PLAN_SHEET_KEY, cleanSheet, entryHasContent, mergeEntry, type PlanSheet } from '../content/plan-sheet';
import { assess, cleanPlan, dayOfPlan, scorecard, goals as planGoals, outcomes, priorities, sources, stages, value as planValue, wrap, type PlanSetting, type TaskState } from './strategy';
import { AUTOPILOT_KEY, DAYS_BY_COUNT, cleanSettings, captionLanguage } from '../content/autopilot';
import { headline, headlineWalkin, workGroups, workTotal, type TrendMonth, type WorkSample } from './month-work';
import { contentMix } from './content-mix';
import { ATTRIBUTION_DAYS, retainScore, retention, retentionGroup, retentionLine, type MessageCount, type MonthCounts, type ProgramSettings, type RetentionView } from './retention';
import { CAMPAIGN_SETTINGS_KEY, DEFAULT_CAMPAIGN_SETTINGS, campaignRelatedType } from '../campaigns/campaigns.constants';
import { DEFAULT_LOYALTY_SETTINGS, DEFAULT_REBOOKING_SETTINGS, LOYALTY_SETTINGS_KEY, REBOOKING_SETTINGS_KEY, BOOKING_RULES_KEY } from '../settings/settings.constants';
import { DEFAULT_REFERRAL_SETTINGS, REFERRAL_SETTINGS_KEY } from '../referral/referral.constants';
import { CLIENT_APP_KEY, UPSELL_KEY } from '../customer-account/customer-account';
import { DESIGN_KEY, cleanDesignSettings } from '../designs/design-photos';
import { refineTrade } from './visibility';
import { INDUSTRY_KEY, seoTrade } from '../public/seo-trade';
import { GoogleReviewsService } from '../google-reviews/google-reviews.service';

export const AD_SPEND_KEY = 'ad_spend';
import {
  type DayMetrics, RECOMPUTE_DAYS, cleanDay, countDays, delta, inputChecks, sumDays, visitsOf,
  COUNT_VERSION,
} from './growth';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const SHOWED = ['ARRIVED', 'COMPLETED'];
/** Kinds of work shown under "Lumio đã làm gì" (same families as the AI office's activity log). */
const WORK_PREFIXES = ['ai_office.', 'ai_task.', 'ai_callback.', 'ai_instruction.', 'google_review.', 'post.', 'content.', 'campaign', 'upsell.', 'site_article', 'ads.', 'ad_'];
const PLAN_KEY = 'marketing_plan';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function daysOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/**
 * rt430 — Sổ tăng trưởng. Counts each salon day from Lumio's own rows and
 * keeps it in growth_days: the last RECOMPUTE_DAYS days are recounted (a desk
 * marks no-shows late), older days stay as they were counted.
 */
@Injectable()
export class GrowthService {
  private readonly logger = new Logger(GrowthService.name);
  constructor(private readonly prisma: PrismaService, @Optional() private readonly audit?: AuditService, @Optional() private readonly google?: GoogleReviewsService) {}
  private perfCache = new Map<string, { at: number; v: { calls: number; directions: number; website: number; views: number } | null }>();
  /** rt460: Google Maps calls / directions for a span, cached 6 hours (Google itself is 2–3 days behind). */
  private async perf(tenantId: string, since: string, until: string) {
    if (!this.google) return null;
    const k = `${tenantId}|${since}|${until}`;
    const hit = this.perfCache.get(k);
    if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.v;
    const v = await this.google.fetchPerformance(tenantId, since, until).catch(() => null);
    this.perfCache.set(k, { at: Date.now(), v });
    return v;
  }
  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  private async tenant(tenantId: string): Promise<{ tz: string; name: string; createdAt: Date }> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true, name: true, createdAt: true } });
    if (!t) throw new NotFoundException('Salon not found');
    return { tz: t.timezone || 'UTC', name: t.name, createdAt: t.createdAt };
  }

  /** Count salon days [fromKey..toKey] straight from the rows. */
  async countRange(tenantId: string, tz: string, fromKey: string, toKey: string, now = new Date()): Promise<Map<string, DayMetrics>> {
    const from = startOfDayTz(fromKey, tz);
    const to = startOfDayTz(addDaysToKey(toKey, 1), tz);
    const days: string[] = [];
    for (let d = fromKey; d <= toKey; d = addDaysToKey(d, 1)) days.push(d);
    const win = { gte: from, lt: to };
    const [appts, walkIns, orders, calls, reviews, posEver] = await Promise.all([
      this.db.appointment.findMany({ where: { tenantId, OR: [{ createdAt: win }, { startTime: win }] }, select: { id: true, customerId: true, status: true, startTime: true, endTime: true, createdAt: true, source: true, utmSource: true, attrReferrer: true, attrLandingUrl: true } }),
      this.db.walkIn.findMany({ where: { tenantId, createdAt: win }, select: { id: true, customerId: true, phone: true, customerName: true, status: true, createdAt: true, appointmentId: true } }),
      this.db.order.findMany({ where: { tenantId, status: 'PAID', paidAt: win }, select: { status: true, paidAt: true, subtotalCents: true, discountCents: true, tipCents: true, customerId: true } }),
      this.db.voiceCall.findMany({ where: { tenantId, createdAt: win }, select: { createdAt: true, appointmentId: true } }).catch(() => []),
      this.db.googleReview.findMany({ where: { tenantId, OR: [{ reviewCreatedAt: win }, { reviewCreatedAt: null, createdAt: win }] }, select: { reviewCreatedAt: true, createdAt: true, starRating: true } }).catch(() => []),
      this.db.order.count({ where: { tenantId, status: 'PAID', paidAt: { lt: to } } }),
    ]);
    const dayOf = (d: Date) => dayKeyTz(d, tz);
    // Which no-shows the midnight sweep wrote (nobody at the desk marked them): not a real no-show.
    const noShowIds = (appts as Row[]).filter((a) => a.status === 'NO_SHOW').map((a) => a.id as string);
    const autoNoShowIds = new Set<string>();
    if (noShowIds.length) {
      const logs: Row[] = await this.db.auditLog.findMany({ where: { tenantId, action: 'booking.no_show_auto', resourceId: { in: noShowIds } }, select: { resourceId: true } }).catch(() => []);
      for (const l of logs) if (l.resourceId) autoNoShowIds.add(l.resourceId);
    }
    const ids = [...new Set(visitsOf(appts, walkIns, dayOf).map((v) => v.customerId).filter((x): x is string => !!x))];
    const firstVisitDay = new Map<string, string>();
    const hadHistory = new Set<string>();
    if (ids.length) {
      const [a, w, c] = await Promise.all([
        this.db.appointment.groupBy({ by: ['customerId'], where: { tenantId, customerId: { in: ids }, status: { in: SHOWED } }, _min: { startTime: true } }),
        this.db.walkIn.groupBy({ by: ['customerId'], where: { tenantId, customerId: { in: ids }, status: { not: 'CANCELLED' } }, _min: { createdAt: true } }),
        this.db.customer.findMany({ where: { tenantId, id: { in: ids }, OR: [{ importedVisits: { gt: 0 } }, { importedSpentCents: { gt: 0 } }] }, select: { id: true } }),
      ]);
      const first = new Map<string, Date>();
      for (const r of a as Row[]) if (r.customerId && r._min?.startTime) first.set(r.customerId, r._min.startTime);
      for (const r of w as Row[]) {
        const at: Date | undefined = r._min?.createdAt;
        if (!r.customerId || !at) continue;
        const cur = first.get(r.customerId);
        if (!cur || at < cur) first.set(r.customerId, at);
      }
      for (const [id, at] of first) firstVisitDay.set(id, dayOf(at));
      for (const r of c as Row[]) hadHistory.add(r.id);
    }
    return countDays({
      days, dayOf, now, appts, walkIns, orders, calls,
      reviews: (reviews as Row[]).map((r) => ({ at: r.reviewCreatedAt ?? r.createdAt, stars: Number(r.starRating) || 0 })),
      firstVisitDay, hadHistory, posUsed: posEver > 0, autoNoShowIds,
    });
  }

  /**
   * The stored days of a month, counting the ones that are missing or still
   * young. Future days are never stored.
   */
  async ensureMonth(tenantId: string, tz: string, month: string, now = new Date()): Promise<Map<string, DayMetrics>> {
    const today = dayKeyTz(now, tz);
    const frozenBefore = addDaysToKey(today, -RECOMPUTE_DAYS);
    const all = daysOfMonth(month).filter((d) => d <= today);
    const out = new Map<string, DayMetrics>();
    if (!all.length) return out;
    const stored: Row[] = await this.db.growthDay.findMany({ where: { tenantId, day: { gte: all[0], lte: all[all.length - 1] } }, select: { day: true, data: true } });
    // A day counted the old way (before auto no-shows were told apart, rt431) is counted again.
    for (const r of stored) if ((r.data as Row)?.v === COUNT_VERSION) out.set(r.day, cleanDay(r.data));
    const need = all.filter((d) => !out.has(d) || d >= frozenBefore);
    if (!need.length) return out;
    const counted = await this.countRange(tenantId, tz, need[0], need[need.length - 1], now);
    for (const d of need) {
      const m = counted.get(d);
      if (!m) continue;
      out.set(d, m);
      const data = { ...m, v: COUNT_VERSION } as never;
      await this.db.growthDay.upsert({ where: { tenantId_day: { tenantId, day: d } }, update: { data }, create: { tenantId, day: d, data } }).catch((e: Error) => this.logger.warn(`growth_days ${tenantId} ${d}: ${e.message}`));
    }
    return out;
  }

  async build(tenantId: string, monthReq?: string | null, now = new Date()) {
    const t = await this.tenant(tenantId);
    const today = dayKeyTz(now, t.tz);
    const current = today.slice(0, 7);
    const month = monthReq && MONTH_RE.test(monthReq) ? monthReq : current;
    const state: 'live' | 'closed' | 'future' = month === current ? 'live' : month < current ? 'closed' : 'future';
    const started = dayKeyTz(t.createdAt, t.tz).slice(0, 7);
    const nav = { prev: month > started ? shiftMonth(month, -1) : null, next: month < shiftMonth(current, 1) ? shiftMonth(month, 1) : null };
    const base = { month, state, tz: t.tz, today, salon: t.name, nav, timezoneSet: t.tz !== 'UTC' };
    if (state === 'future') return { ...base, days: [], totals: null, compare: null, channels: [], checks: await this.checks(tenantId, t.tz, now) };

    const days = await this.ensureMonth(tenantId, t.tz, month, now);
    const keys = [...days.keys()].sort();
    const totals = sumDays(keys.map((k) => days.get(k)!));
    // Compare like with like: a running month against the same days of the month before.
    const prevMonth = shiftMonth(month, -1);
    const upto = state === 'live' ? Number(today.slice(8, 10)) : 31;
    let compare: { label: string; totals: DayMetrics } | null = null;
    {
      const prevDays = await this.ensureMonth(tenantId, t.tz, prevMonth, now);
      const pk = [...prevDays.keys()].sort().filter((k) => Number(k.slice(8, 10)) <= upto);
      if (pk.length) compare = { label: state === 'live' ? `1–${upto}/${Number(prevMonth.slice(5))}` : `Tháng ${Number(prevMonth.slice(5))}/${prevMonth.slice(0, 4)}`, totals: sumDays(pk.map((k) => prevDays.get(k)!)) };
    }
    const c = compare?.totals ?? null;
    const kpis = {
      newClients: delta(totals.newClients, c ? c.newClients : null),
      returning: delta(totals.returning, c ? c.returning : null),
      visits: delta(totals.visits, c ? c.visits : null),
      booked: delta(totals.booked, c ? c.booked : null),
      noShow: delta(totals.noShow, c ? c.noShow : null),
      sales: delta(totals.salesCents, c ? c.salesCents : null),
      calls: delta(totals.calls, c ? c.calls : null),
      reviews: delta(totals.reviews, c ? c.reviews : null),
    };
    const channels = Object.entries(totals.byChannel).map(([k, n]) => ({ key: k, label: CHANNEL_VI[k as keyof typeof CHANNEL_VI] ?? k, n: Number(n) })).sort((a, b) => b.n - a.n);
    // rt535: filled inside the report — the trade's family and how it is measured, for the last pass.
    const shape: { fam: Fam; walk: boolean; vn?: boolean; keep?: string[] } = { fam: 'beauty', walk: false };
    return shapeForTrade(shape, {
      ...base,
      days: keys.map((k) => ({ day: k, ...days.get(k)! })),
      totals, compare, kpis, channels,
      todayLive: state === 'live' ? days.get(today) ?? null : null,
      frozenBefore: addDaysToKey(today, -RECOMPUTE_DAYS),
      checks: await this.checks(tenantId, t.tz, now),
      work: await this.work(tenantId, t.tz, keys),
      ...(await (async () => {
        const f = await this.systemFacts(tenantId, t.tz, keys, totals);
        const checks = await this.checks(tenantId, t.tz, now);
        const marks = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: ROLLOUT_KEY } } }).then((r: Row) => (r?.value ?? {}) as Record<string, StepMark>).catch(() => ({}));
        const linkSources = Object.entries(f.byChannel).filter(([k, n]) => n > 0 && !['staff', 'walkin', 'hotline'].includes(k)).length;
        // rt460: the six questions an owner asks, answered first.
        const spendRow = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: AD_SPEND_KEY } } }).catch(() => null);
        const spend = ((spendRow?.value ?? {}) as Record<string, { meta?: number; google?: number }>)[month];
        const until = state === 'live' ? today : keys[keys.length - 1];
        const prevM = shiftMonth(month, -1);
        const prevLast = new Date(Date.UTC(Number(prevM.slice(0, 4)), Number(prevM.slice(5, 7)), 0)).getUTCDate();
        const prevUntil = `${prevM}-${String(Math.min(state === 'live' ? Number(today.slice(8, 10)) : 31, prevLast)).padStart(2, '0')}`;
        const [maps, mapsPrev] = f.gbpConnected ? await Promise.all([this.perf(tenantId, keys[0], until), this.perf(tenantId, `${prevM}-01`, prevUntil)]) : [null, null];
        const tl = state === 'live' ? days.get(today) : undefined;
        const unknown = (Number(totals.autoNoShow) || 0) + (Number(totals.unclosed) || 0);
        const c0 = compare?.totals ?? null;
        const mk: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null);
        const questions = ownerQuestions({
          market: mk?.market ?? null,
          state: state === 'live' ? 'live' : 'closed', dayCount: keys.length,
          today: tl ? { booked: tl.booked, visits: tl.visits, newClients: tl.newClients } : null,
          blind: totals.visits === 0 && unknown > 0, unknownShow: unknown,
          now: { booked: totals.booked, visits: totals.visits, newClients: totals.newClients, returning: totals.returning, salesCents: totals.salesCents, aiCalls: totals.calls },
          prev: c0 ? { booked: c0.booked, visits: c0.visits, newClients: c0.newClients, salesCents: c0.salesCents, aiCalls: c0.calls } : null,
          compareLabel: compare?.label ?? null,
          maps: maps ? { calls: maps.calls, directions: maps.directions } : null,
          mapsPrev: mapsPrev ? { calls: mapsPrev.calls, directions: mapsPrev.directions } : null,
          ads: spend && ((spend.meta ?? 0) + (spend.google ?? 0)) > 0 ? {
            spendCents: (spend.meta ?? 0) + (spend.google ?? 0), metaCents: spend.meta ?? 0, googleCents: spend.google ?? 0,
            metaBookings: (f.byChannel.facebook ?? 0) + (f.byChannel.instagram ?? 0), googleBookings: f.googleAdBookings ?? 0,
          } : null,
          adsRunning: f.googleAds || f.metaAds,
        });
        // rt461: the content mix, in the salon's own trade and its customers' language.
        const tr: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true, name: true, market: true } }).catch(() => null);
        const ind: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null);
        // rt536: the business brief refines the trade (a premium, project-sold garden is its own route).
        const brief = await this.briefOf(tenantId);
        const trade = tradeWithBrief(await this.tradeOfShop(tenantId, tr, ind?.value ?? null), brief) as SeoTrade;
        // rt470: the agency playbook read against these numbers.
        const extra = await this.playbookExtras(tenantId, t.tz, keys);
        // rt528: booking on Lumio, or measured by contacts — decided per business.
        const group = tradeGroup(String(trade));
        const modeView = await this.modeOf(tenantId, group === 'fnb', now, String(trade) === 'GARDEN');
        const walk = modeView.mode === 'walkin';
        shape.fam = famOf(String(trade)); shape.walk = walk; shape.vn = String(tr?.market ?? '').toUpperCase() === 'VN'; shape.keep = [String(tr?.name ?? '')];
        const pf: PlaybookFacts = {
          ...f,
          gbp: maps ? { views: Number(maps.views) || 0, calls: Number(maps.calls) || 0, directions: Number(maps.directions) || 0, website: Number(maps.website) || 0 } : null,
          gbpPrev: mapsPrev ? { views: Number(mapsPrev.views) || 0 } : null,
          visits: Number(totals.visits) || 0, returning: Number(totals.returning) || 0, newClients: Number(totals.newClients) || 0,
          unknownShow: unknown, salesPrevCents: c0 ? c0.salesCents ?? null : null,
          spend: spend ? { metaCents: spend.meta ?? 0, googleCents: spend.google ?? 0 } : null,
          ...extra,
          mode: modeView.mode, fnb: group === 'fnb', market: tr?.market ?? null,
          lumioMonths: (() => { const [y1, m1] = started.split('-').map(Number); const [y2, m2] = month.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); })(),
          pro: String(trade) === 'GARDEN_PRO' || (brief.price === 'premium' && brief.project), architects: brief.buyers.includes('architect'),
        };
        const ct = contactsOf(pf);
        const lk = leaks(pf);
        // rt498: which of the eight problems this salon has — the content staff pick topics from it.
        const focus = await this.focusFor(tenantId, t.tz, keys, pf, lk.leaks).catch((e) => { this.logger.warn(`focus ${tenantId}: ${(e as Error).message}`); return null; });
        // rt476: every piece of work the system did this month, and six months of the numbers an owner watches.
        const teamDone = doneInMonth(await this.loadTasks(tenantId), month);
        const done = await this.monthWork(tenantId, t.tz, keys, {
          newReviews: Number(totals.reviews) || 0, calls: Number(totals.calls) || 0, callsBooked: Number(totals.callsBooked) || 0,
          messengerReplies: f.messengerReplies, messengerThreads: f.messengerThreads, sms: f.sms, emails: f.emails,
          ads: spend && ((spend.meta ?? 0) + (spend.google ?? 0)) > 0 ? { spendCents: (spend.meta ?? 0) + (spend.google ?? 0), bookings: (f.byChannel.facebook ?? 0) + (f.byChannel.instagram ?? 0) + (f.googleAdBookings ?? 0) } : null,
          team: teamDone.map((x) => ({ text: x.title, sub: x.owner || 'Chuyên viên', at: x.at })),
        });
        const trend = await this.trend(tenantId, t.tz, month, started, f.gbpConnected, now);
        const curT = trend[trend.length - 1];
        const cmpT: TrendMonth | undefined = compare ? { month: prevM, booked: Number(compare.totals.booked) || 0, calls: mapsPrev ? Number(mapsPrev.calls) || 0 : null, directions: mapsPrev ? Number(mapsPrev.directions) || 0 : null, reviews: Number(compare.totals.reviews) || 0, posts: 0 } : undefined;
        const rolloutSteps = buildRollout({
          competitors: f.competitors ?? 0, gbpConnected: f.gbpConnected, reviews: f.reviews, reviewReplies: f.reviewReplies,
          ownKeywords: f.ownKeywords ?? 0, keywordsMeasured: f.keywordsMeasured ?? 0, bookableServices: f.bookableServices ?? 0, bookingLinkSources: linkSources,
          googleAds: f.googleAds, trackingOk: (checks as Row[]).some((c) => c.key === 'closing' && c.state === 'ok'), calls: f.calls, booked: f.booked,
          walkin: walk ? { fnb: group === 'fnb', gbpConnected: f.gbpConnected, contacts: ct.total } : undefined,
        }, marks);
        const plan = await this.contentPlanFor(tenantId, t.tz, month, String(trade), rolloutSteps, lk.worst ? { key: lk.worst, label: lk.leaks.find((x) => x.key === lk.worst)?.symptom ?? '' } : null);
        // rt480: the assessment and the 90-day plan the salon agreed to.
        const ps = await this.loadPlan(tenantId);
        const createdDay = dayKeyTz(t.createdAt, t.tz);
        const planStart = ps.start ?? (dayOfPlan(createdDay, today) <= 90 ? createdDay : `${current}-01`);
        const baseMonth = shiftMonth(planStart.slice(0, 7), -1);
        let base: { booked: number | null; reviews: number | null } = { booked: null, reviews: null };
        if (baseMonth >= started) {
          const bd = await this.ensureMonth(tenantId, t.tz, baseMonth, now).catch(() => new Map<string, DayMetrics>());
          if (bd.size) { const bt = sumDays([...bd.values()]); base = { booked: Number(bt.booked) || 0, reviews: Number(bt.reviews) || 0 }; }
        }
        const blindNow = Number(totals.visits) === 0 && unknown > 0;
        const worstLeak = lk.worst ? lk.leaks.find((x) => x.key === lk.worst) ?? null : null;
        const as = assess(pf, worstLeak ? { symptom: worstLeak.symptom, check: worstLeak.check } : null);
        const gs = planGoals({ base, now: { booked: Number(totals.booked) || 0, reviews: Number(totals.reviews) || 0, returning: blindNow ? null : Number(totals.returning) || 0 }, set: ps.goals, walkin: walk ? { contacts: ct.total, regulars: f.loyaltyOn ? f.loyaltyClients : null } : undefined });
        const stepOf = (no: number): TaskState => (rolloutSteps.find((x) => x.no === no)?.status ?? 'todo') as TaskState;
        const planDay = dayOfPlan(planStart, today);
        const strategy = {
          start: planStart, day: planDay, startSet: !!ps.start, note: ps.note ?? '',
          lead: ps.lead ?? '', contact: ps.contact ?? '', scorecard: scorecard(pf),
          logo: await this.db.tenant.findUnique({ where: { id: tenantId }, select: { branding: true } }).then((r: Row) => { const u = String((r?.branding as Row)?.logoUrl ?? ''); return /^https:\/\//.test(u) ? u : null; }).catch(() => null),
          approved: ps.approvedAt ? { at: ps.approvedAt, by: ps.approvedBy ?? '' } : null,
          strengths: as.strengths, problems: as.problems.map(({ title, detail }) => ({ title, detail })), priorities: priorities(as.problems),
          goals: gs, sources: sources(pf),
          stages: stages({ start: planStart, today, f: pf, step: stepOf, trackingOk: (checks as Row[]).some((c) => c.key === 'closing' && c.state === 'ok'), hasBase: base.booked !== null }),
          outcomes: outcomes(pf, { articles: done.find((g) => g.key === 'website')?.n ?? 0 }),
          value: planValue({ walkin: walk, booked: walk ? ct.total ?? 0 : Number(totals.booked) || 0, salesCents: totals.salesCents ?? null, tickets: Number(totals.tickets) || 0, baseBooked: base.booked, baseLabel: base.booked !== null ? `Tháng ${Number(baseMonth.slice(5))}/${baseMonth.slice(0, 4)}` : null }),
          wrap: planDay >= 75 ? wrap(gs) : null, wrapOn: addDaysToKey(planStart, 74), endsOn: addDaysToKey(planStart, 89),
        };
        // rt489: the programs that bring clients back and raise the ticket.
        const ret = await this.retentionFor(tenantId, t.tz, month, String(trade), ps, now, walk).catch((e) => { this.logger.warn(`retention ${tenantId}: ${(e as Error).message}`); return null; });
        if (ret) strategy.scorecard = strategy.scorecard.map((x) => (x.key === 'retain' ? retainScore(ret) : x));
        return {
          strategy, plan, done, doneTotal: workTotal(done), trend, retention: ret, focus,
          mode: modeView, contacts: walk ? ct : null,
          headline: walk ? headlineWalkin({ ...ct, reviews: Number(totals.reviews) || 0, live: state === 'live', fnb: group === 'fnb' }) + (ret ? retentionLine(ret) : '') : headline(curT ? { ...curT, calls: maps ? Number(maps.calls) || 0 : null, directions: maps ? Number(maps.directions) || 0 : null } : undefined, cmpT, state === 'live') + (ret ? retentionLine(ret) : ''),
          leaks: lk, situations: situations(pf), tradeChannels: tradeChannels(group, pf), adPlan: adPlan(group, pf),
          // rt475: what the team ticked done this month — the client's "Lumio đã làm".
          teamDone,
          // rt528: the booking questions mean nothing to a business that does not book on Lumio.
          questions: walk ? questions.filter((q) => !['today', 'new', 'busier'].includes(q.key)) : questions, adSpend: spend ?? null, mapsPerf: maps,
          contentMix: contentMix(trade, String(tr?.market ?? '').toUpperCase() === 'VN'),
          // rt548: the page writes money in this market's currency
          market: tr?.market ?? null,
          systems: buildSystems({ ...f, market: tr?.market ?? null }),
          rollout: rolloutSteps,
          // rt536: the team's brief of the business (stripped from the client's link).
          brief: { ...brief, ready: briefReady(brief), needed: needsBrief(String(trade)) },
        };
      })()),
      countedAt: now.toISOString(),
    });
  }

  /**
   * rt457 — the counts behind "Hệ thống Lumio đang chạy cho tiệm". Every query
   * is this salon's own rows, inside the month shown; a table a deploy lacks
   * reads as zero instead of failing the report.
   */
  /**
   * rt470 — the counts the playbook adds: bookings made outside opening hours,
   * clients who moved their own booking, the waitlist filling cancelled
   * slots, and whether TikTok is connected. This salon's rows, this month.
   */
  async playbookExtras(tenantId: string, tz: string, keys: string[]): Promise<{ afterHours: number; selfMoves: number; waitNotified: number; waitConverted: number; tiktok: boolean }> {
    const win = { gte: startOfDayTz(keys[0], tz), lt: startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz) };
    const z = <T>(f: () => Promise<T>, d: T): Promise<T> => { try { return Promise.resolve(f()).catch(() => d); } catch { return Promise.resolve(d); } };
    const [online, moves, notified, converted, conns] = await Promise.all([
      z(() => this.db.appointment.findMany({ where: { tenantId, createdAt: win, attrLandingUrl: { not: null } }, select: { createdAt: true }, take: 5000 }), [] as Row[]),
      z(() => this.db.auditLog.count({ where: { tenantId, action: 'booking.self_rescheduled', createdAt: win } }), 0),
      z(() => this.db.waitlistEntry.count({ where: { tenantId, notifiedAt: win } }), 0),
      z(() => this.db.waitlistEntry.count({ where: { tenantId, status: 'CONVERTED', createdAt: { lt: win.lt }, OR: [{ notifiedAt: win }, { createdAt: win }] } }), 0),
      z(() => this.db.marketingChannelConnection.findMany({ where: { tenantId, platform: { in: ['tiktok', 'TIKTOK'] } }, select: { status: true } }), [] as Row[]),
    ]);
    const hour = (d: Date) => { try { return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(d)); } catch { return d.getUTCHours(); } };
    return {
      afterHours: (online as Row[]).filter((a) => { const h = hour(new Date(a.createdAt)); return h >= 20 || h < 8; }).length,
      selfMoves: moves as number, waitNotified: notified as number, waitConverted: converted as number,
      tiktok: (conns as Row[]).some((c) => !/disconnect|revok|error|inactive/i.test(String(c.status ?? ''))),
    };
  }

  async systemFacts(tenantId: string, tz: string, keys: string[], totals: Row): Promise<SystemFacts> {
    const win = { gte: startOfDayTz(keys[0], tz), lt: startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz) };
    const z = <T>(f: () => Promise<T>, d: T): Promise<T> => { try { return Promise.resolve(f()).catch(() => d); } catch { return Promise.resolve(d); } };
    const [settings, conns, websites, posts, views, threads, replies, customers, newProfiles, sms, emails, loyaltyRows, referred, gifts, replied, staff, services, gclid] = await Promise.all([
      z(() => this.db.setting.findMany({ where: { tenantId, key: { in: ['googleReviews', 'deposit_settings', 'loyalty_settings', 'referral_settings', 'visibility_scans', 'visibility_keywords'] } }, select: { key: true, value: true } }), [] as Row[]),
      z(() => this.db.marketingChannelConnection.findMany({ where: { tenantId }, select: { platform: true, status: true } }), [] as Row[]),
      z(() => this.db.wordpressSite.count({ where: { tenantId, isActive: true } }), 0),
      z(() => this.db.socialPost.count({ where: { tenantId, publishedAt: win, deletedAt: null } }), 0),
      z(() => this.db.socialPost.aggregate({ where: { tenantId, publishedAt: win, deletedAt: null }, _sum: { views: true } }), null as Row | null),
      z(() => this.db.messengerThread.count({ where: { tenantId, lastCustomerAt: win } }), 0),
      z(() => this.db.messengerMessageLog.count({ where: { tenantId, role: 'assistant', at: win } }), 0),
      z(() => this.db.customer.count({ where: { tenantId } }), 0),
      z(() => this.db.customer.count({ where: { tenantId, createdAt: win } }), 0),
      z(() => this.db.notification.count({ where: { tenantId, channel: 'SMS', status: 'SENT', createdAt: win } }), 0),
      z(() => this.db.notification.count({ where: { tenantId, channel: 'EMAIL', status: 'SENT', createdAt: win } }), 0),
      z(() => this.db.loyaltyTransaction.findMany({ where: { tenantId, createdAt: win }, select: { customerId: true }, distinct: ['customerId'], take: 5000 }), [] as Row[]),
      z(() => this.db.customer.count({ where: { tenantId, referredById: { not: null }, createdAt: win } }), 0),
      z(() => this.db.giftCard.aggregate({ where: { tenantId, createdAt: win }, _count: { _all: true }, _sum: { initialCents: true } }), null as Row | null),
      // rt572: the month's reviews that HAVE a reply on Google — counted from the reviews themselves. It was the
      // count of Lumio's own reply actions, so replies made by the owner or before Lumio read as "chưa trả lời"
      // (Resort Nail: 105 reviews, all answered, reported "54 chưa trả lời").
      z(() => this.db.googleReview.count({ where: { tenantId, AND: [{ OR: [{ reviewCreatedAt: win }, { reviewCreatedAt: null, createdAt: win }] }, { OR: [{ replyText: { not: null } }, { repliedAt: { not: null } }] }] } }), 0),
      z(() => this.db.staffMember.count({ where: { tenantId, isActive: true } }), 0),
      z(() => this.db.service.count({ where: { tenantId, isActive: true } }), 0),
      z(() => this.db.appointment.count({ where: { tenantId, createdAt: win, attrLandingUrl: { contains: 'gclid=' } } }), 0),
    ]);
    const set = new Map((settings as Row[]).map((r) => [r.key as string, r.value as Row]));
    const on = (k: string) => !!set.get(k)?.enabled;
    const scan = Array.isArray(set.get('visibility_scans')) ? (set.get('visibility_scans') as unknown as Row[])[0] : null;
    const live = (p: string) => (conns as Row[]).some((c) => c.platform === p && !/disconnect|revok|error|inactive/i.test(String(c.status ?? '')));
    return {
      booked: Number(totals.booked) || 0, byChannel: (totals.byChannel ?? {}) as Record<string, number>,
      calls: Number(totals.calls) || 0, callsBooked: Number(totals.callsBooked) || 0, noShow: Number(totals.noShow) || 0,
      salesCents: totals.salesCents ?? null, tickets: Number(totals.tickets) || 0,
      reviews: Number(totals.reviews) || 0, reviewReplies: replied as number,
      gbpConnected: !!set.get('googleReviews')?.connected,
      mapTop3: scan?.grid ? { top3: Number(scan.grid.top3) || 0, of: (scan.grid.points ?? []).length, keyword: String(scan.grid.keyword ?? ''), best: Math.max(0, ...((scan.grid.competitors ?? []) as Row[]).map((c) => Number(c.top3) || 0)), atShop: (() => { const k = ((scan.keywords ?? []) as Row[]).find((x) => x.keyword === scan.grid.keyword); return k ? (typeof k.position === 'number' ? k.position : null) : undefined; })() } : null,
      googleAds: live('google_ads'), metaAds: live('meta'),
      websites: websites as number,
      posts: posts as number, postViews: (views as Row | null)?._sum?.views ?? null,
      messengerThreads: threads as number, messengerReplies: replies as number,
      customers: customers as number, newProfiles: newProfiles as number,
      sms: sms as number, emails: emails as number,
      depositOn: on('deposit_settings'),
      loyaltyOn: on('loyalty_settings'), loyaltyClients: (loyaltyRows as Row[]).length,
      referralOn: on('referral_settings'), referred: referred as number,
      giftCards: Number((gifts as Row | null)?._count?._all) || 0, giftCardCents: Number((gifts as Row | null)?._sum?.initialCents) || 0,
      staff: staff as number,
      competitors: new Set(((scan?.grids ?? (scan?.grid ? [scan.grid] : [])) as Row[]).flatMap((g) => (g.competitors ?? []).map((c: Row) => c.name))).size,
      ownKeywords: Array.isArray(set.get('visibility_keywords')) ? (set.get('visibility_keywords') as unknown as unknown[]).length : 0,
      keywordsMeasured: (scan?.keywords ?? []).length,
      bookableServices: services as number,
      googleAdBookings: gclid as number,
    };
  }

  /**
   * rt440 — what the team (people and the AI desks) did for the salon in these
   * days, from the salon's own audit log: one line per kind of work, with how
   * many times and when last. The report names the work, never a post count alone.
   */
  async work(tenantId: string, tz: string, keys: string[]) {
    if (!keys.length) return [];
    const from = startOfDayTz(keys[0], tz);
    const to = startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz);
    const rows: Row[] = await this.db.auditLog.groupBy({
      by: ['action'],
      where: { tenantId, createdAt: { gte: from, lt: to }, OR: WORK_PREFIXES.map((p) => ({ action: { startsWith: p } })) },
      _count: { _all: true }, _max: { createdAt: true },
    }).catch(() => []);
    return rows
      .map((r) => ({ action: String(r.action), n: Number(r._count?._all ?? 0), last: r._max?.createdAt ? new Date(r._max.createdAt).toISOString() : null }))
      .sort((a, b) => b.n - a.n).slice(0, 14);
  }

  /**
   * rt476 — what the system did for the salon in these days, from its own rows:
   * posts on its pages, articles on its website, review replies, and a few real
   * examples so the owner can open them.
   */
  async monthWork(tenantId: string, tz: string, keys: string[], k: {
    newReviews: number; calls: number; callsBooked: number; messengerReplies: number; messengerThreads: number; sms: number; emails: number;
    ads: { spendCents: number; bookings: number } | null; team: WorkSample[];
  }) {
    if (!keys.length) return [];
    const win = { gte: startOfDayTz(keys[0], tz), lt: startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz) };
    const z = <T>(f: () => Promise<T>, d: T): Promise<T> => { try { return Promise.resolve(f()).catch(() => d); } catch { return Promise.resolve(d); } };
    const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
    const cut = (x: unknown, n: number) => { const t = String(x ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    const [byPlat, byLumio, views, postRows, artN, artRows, repN, repRows] = await Promise.all([
      z(() => this.db.socialPost.groupBy({ by: ['platform'], where: { tenantId, publishedAt: win, deletedAt: null }, _count: { _all: true } }), [] as Row[]),
      z(() => this.db.socialPost.count({ where: { tenantId, publishedAt: win, deletedAt: null, publishedVia: 'lumio' } }), 0),
      z(() => this.db.socialPost.aggregate({ where: { tenantId, publishedAt: win, deletedAt: null }, _sum: { views: true } }), null as Row | null),
      z(() => this.db.socialPost.findMany({ where: { tenantId, publishedAt: win, deletedAt: null }, orderBy: { publishedAt: 'desc' }, take: 4, select: { platform: true, caption: true, permalink: true, thumbnailUrl: true, publishedAt: true, views: true } }), [] as Row[]),
      z(() => this.db.siteArticle.count({ where: { tenantId, status: 'published', publishedAt: win } }), 0),
      z(() => this.db.siteArticle.findMany({ where: { tenantId, status: 'published', publishedAt: win }, orderBy: { publishedAt: 'desc' }, take: 3, select: { title: true, topic: true, wpUrl: true, publishedAt: true } }), [] as Row[]),
      z(() => this.db.googleReview.count({ where: { tenantId, repliedAt: win } }), 0),
      z(() => this.db.googleReview.findMany({ where: { tenantId, repliedAt: win, replyText: { not: null } }, orderBy: { repliedAt: 'desc' }, take: 2, select: { reviewerName: true, starRating: true, comment: true, replyText: true, repliedAt: true } }), [] as Row[]),
    ]);
    const byPlatform: Record<string, number> = {};
    for (const r of byPlat as Row[]) byPlatform[String(r.platform)] = Number(r._count?._all) || 0;
    const total = Object.values(byPlatform).reduce((a, b) => a + b, 0);
    const PV: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
    const mkt: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null);
    return workGroups({
      market: mkt?.market ?? null,
      posts: {
        total, byLumio: byLumio as number, views: (views as Row | null)?._sum?.views ?? null, byPlatform,
        samples: (postRows as Row[]).map((p) => ({ text: cut(p.caption, 90) || 'Bài đăng', sub: `${PV[p.platform] ?? p.platform}${p.views ? ` · ${Number(p.views).toLocaleString('en-US')} lượt xem` : ''}`, href: p.permalink ?? null, img: p.thumbnailUrl ?? null, at: iso(p.publishedAt) })),
      },
      articles: { total: artN as number, samples: (artRows as Row[]).map((a) => ({ text: cut(a.title || a.topic, 90), sub: 'Bài trên website', href: a.wpUrl ?? null, at: iso(a.publishedAt) })) },
      reviewReplies: { total: repN as number, samples: (repRows as Row[]).map((r) => ({ text: `“${cut(r.replyText, 140)}”`, sub: `Trả lời ${r.reviewerName ?? 'khách'} · ${Number(r.starRating) || 0}★`, at: iso(r.repliedAt) })) },
      newReviews: k.newReviews,
      aiCalls: { total: k.calls, booked: k.callsBooked },
      aiMessages: { replies: k.messengerReplies, threads: k.messengerThreads },
      reminders: { sms: k.sms, emails: k.emails },
      ads: k.ads,
      team: { total: k.team.length, samples: k.team },
    });
  }

  /**
   * rt477 — the month's content plan for this salon: its trade, the services its
   * clients book most, its city, how far the rollout has got and where it loses
   * clients; with how many posts and articles went out in each week so far.
   */
  async contentPlanFor(tenantId: string, tz: string, month: string, trade: string, steps: { no: number; status: string }[], leak: { key: string; label: string } | null) {
    const since = new Date(Date.now() - 90 * 86400_000);
    const [top, tn] = await Promise.all([
      this.db.appointment.groupBy({ by: ['serviceId'], where: { tenantId, createdAt: { gte: since } }, _count: { _all: true }, orderBy: { _count: { serviceId: 'desc' } }, take: 6 }).catch(() => [] as Row[]),
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { city: true, market: true, region: true, name: true } }).catch(() => null as Row | null),
    ]);
    const ids = (top as Row[]).map((r) => r.serviceId).filter(Boolean);
    let names: string[] = [];
    if (ids.length) {
      const svc: Row[] = await this.db.service.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }).catch(() => []);
      const byId = new Map(svc.map((x) => [x.id, String(x.name ?? '').trim()]));
      names = [...new Set(ids.map((id: string) => byId.get(id)).filter((x): x is string => !!x))];
    }
    if (names.length < 3) {
      const more: Row[] = await this.db.service.findMany({ where: { tenantId, isActive: true }, orderBy: { priceCents: 'desc' }, take: 6, select: { name: true } }).catch(() => []);
      for (const m of more) { const n = String(m.name ?? '').trim(); if (n && !names.includes(n)) names.push(n); }
    }
    // rt536: what the brief says is sold comes first.
    const bf = await this.briefOf(tenantId);
    names = [...new Set([...bf.products, ...names])];
    const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const plan = contentPlan({ trade, services: names.slice(0, 3), city: tn?.city ? String(tn.city) : null, phase: phaseOf(steps), leak, monthStart: `${month}-01`, daysInMonth });
    // What actually went out each week: posts on the salon's pages and articles on its website.
    const weeks = await Promise.all(plan.weeks.map(async (w) => {
      const win = { gte: startOfDayTz(w.from, tz), lt: startOfDayTz(addDaysToKey(w.to, 1), tz) };
      const [posts, articles] = await Promise.all([
        this.db.socialPost.count({ where: { tenantId, deletedAt: null, publishedAt: win } }).catch(() => 0),
        this.db.siteArticle.count({ where: { tenantId, status: 'published', publishedAt: win } }).catch(() => 0),
      ]);
      return { ...w, out: { posts: Number(posts) || 0, articles: Number(articles) || 0 } };
    }));
    // rt478: the month's calendar — the salon's own posting days, channels and real posts.
    const [ap, conns, gbpRow, sites, posts] = await Promise.all([
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: AUTOPILOT_KEY } } }).catch(() => null as Row | null),
      this.db.marketingChannelConnection.findMany({ where: { tenantId }, select: { platform: true, status: true } }).catch(() => [] as Row[]),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'googleReviews' } } }).catch(() => null as Row | null),
      this.db.wordpressSite.count({ where: { tenantId, isActive: true } }).catch(() => 0),
      this.db.socialPost.findMany({ where: { tenantId, deletedAt: null, publishedDay: { gte: `${month}-01`, lte: `${month}-31` } }, orderBy: { publishedAt: 'asc' }, take: 200, select: { platform: true, permalink: true, thumbnailUrl: true, caption: true, publishedDay: true } }).catch(() => [] as Row[]),
    ]);
    const auto = cleanSettings(ap?.value ?? null);
    const live = (p: string) => (conns as Row[]).some((c) => String(c.platform) === p && !/disconnect|revok|error|inactive/i.test(String(c.status ?? '')));
    const posted: Record<string, { platform: string; href: string | null; img: string | null; text: string }[]> = {};
    for (const r of posts as Row[]) {
      const d = String(r.publishedDay ?? '');
      if (!d) continue;
      (posted[d] ??= []).push({ platform: String(r.platform), href: r.permalink ?? null, img: r.thumbnailUrl ?? null, text: String(r.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) });
    }
    const calIn = {
      trade, name: tn?.name ? String(tn.name) : null, services: names.slice(0, 6), monthStart: `${month}-01`, daysInMonth, today: dayKeyTz(new Date(), tz), region: regionOf(tn?.market, tz),
      postDays: DAYS_BY_COUNT[auto.perWeek] ?? DAYS_BY_COUNT[3], perWeek: auto.perWeek,
      has: {
        facebook: live('facebook') || live('meta_social') || auto.channels.includes('facebook'),
        instagram: live('instagram') || auto.channels.includes('instagram'),
        tiktok: live('tiktok') || auto.channels.includes('tiktok' as never),
        youtube: live('youtube'),
        gbp: !!(gbpRow?.value as Row | undefined)?.connected,
        website: Number(sites) > 0,
      },
      posted,
      assets: Number(await this.db.autopilotAsset.count({ where: { tenantId, status: 'ready', mediaType: 'photo' } }).catch(() => 0)) || 0,
      clips: Number(await this.db.autopilotAsset.count({ where: { tenantId, status: { in: ['ready', 'used'] }, mediaType: 'video' } }).catch(() => 0)) || 0,
    };
    // rt577: the report's month is the SAME route the plan sheet was filled from (trade, services, package) — only
    // this salon's real channels, posting days and posts are added on top.
    const rp = await this.routePlan(tenantId, month);
    const calendar = contentCalendar({ ...rp.input, has: calIn.has, posted: calIn.posted, postDays: calIn.postDays, perWeek: calIn.perWeek, assets: calIn.assets, clips: calIn.clips, today: calIn.today });
    // rt505: the plain-Vietnamese line under the month — market, post language, season, holidays.
    const routeLead = routeNote(calendar, calIn.region, captionLanguage(auto.language, { market: tn?.market, region: tn?.region, name: tn?.name })).lead;
    // rt499: the days come from the team's PLAN (Bài đăng › Plan tháng), their state from the POSTS (Bảng việc).
    const today = dayKeyTz(new Date(), tz);
    const [sheet, sched] = await Promise.all([
      this.readSheet(tenantId, month),
      this.db.scheduledPost.findMany({
        where: { tenantId, scheduledAt: { gte: startOfDayTz(`${month}-01`, tz), lt: startOfDayTz(addDaysToKey(`${month}-${String(daysInMonth).padStart(2, '0')}`, 1), tz) } },
        select: { id: true, scheduledAt: true, status: true, stage: true, approvedAt: true, reviewRequestedAt: true, postedAt: true, writerName: true, designerName: true, message: true }, take: 300,
      }).catch(() => [] as Row[]),
    ]);
    const byDay = new Map<string, Row[]>();
    for (const r of sched as Row[]) { const d = dayKeyTz(new Date(r.scheduledAt), tz); (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(r); }
    // A brief for every topic: what to show, why, how it is measured — borrowed by any day of that topic.
    // rt501: the month's fifteen subjects are the brief for their own days; any other day borrows the brief of its topic.
    const dayOf = new Map(calendar.days.map((d) => [d.date, d]));
    const briefOf = new Map<TopicKey, CalDay>(); for (const d of calendar.days) if (!briefOf.has(d.key)) briefOf.set(d.key, d);
    const planned = Object.values(sheet).filter(entryHasContent);
    const dates = [...new Set([...planned.map((e) => e.day), ...Object.keys(posted), ...byDay.keys()])].filter((d) => d.startsWith(month)).sort();
    const fromPlan = planned.length > 0 || byDay.size > 0;
    const weekNo = (d: number) => (d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4);
    // rt515: a trade the tables do not cover shows only what the team wrote — never the generic route.
    // rt536: a business outside beauty, food and dental waits for its brief.
    const gate = gateFor(trade, bf);
    const shaped: CalDay[] = !fromPlan ? (gate.ok ? calendar.days : []) : dates.map((date) => {
      const e = sheet[date];
      const own = dayOf.get(date);
      const key: TopicKey = (e?.pillar && PILLAR_TOPIC[e.pillar]) || own?.key || 'service';
      const brief = own && own.key === key ? own : briefOf.get(key) ?? own ?? calendar.days[0];
      const sl = own && own.key === key ? own : null;
      const rot = Object.values(ROTATION).find((r) => r[0] === key);
      const msg = String((byDay.get(date) ?? [])[0]?.message ?? '').replace(/\s+/g, ' ').trim();
      const posts = posted[date] ?? [];
      return {
        ...brief, date, wd: new Date(`${date}T12:00:00Z`).getUTCDay(), weekNo: weekNo(Number(date.slice(8, 10))), key,
        slot: sl?.slot, topic: sl ? sl.topic : rot?.[1] ?? brief.topic, goal: sl ? sl.goal : rot?.[2] ?? brief.goal,
        title: e?.topic || (msg ? msg.slice(0, 90) : brief.title),
        kind: (e?.format && FORMAT_KIND[e.format]) || brief.kind,
        status: (posts.length ? 'done' : date < today ? 'missed' : date === today ? 'today' : 'planned') as CalDay['status'], posts,
      };
    });
    const days = shaped.map((d) => ({ ...d, work: dayWork({ date: d.date, today, posted: (posted[d.date] ?? []).length > 0, rows: (byDay.get(d.date) ?? []) as unknown as PostRow[] }) }));
    const three = gate.ok ? await this.threeFor(tenantId, month).catch(() => null) : null;
    return { ...plan, weeks, gate, calendar: { ...calendar, days, fromPlan, note: gate.ok ? routeLead : gate.vi, three } };
  }

  /** rt476 — up to six months, ending with the month shown: the numbers an owner watches, as bars. */
  async trend(tenantId: string, tz: string, month: string, started: string, gbp: boolean, now = new Date()): Promise<TrendMonth[]> {
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) { const m = shiftMonth(month, -i); if (m >= started) months.push(m); }
    const out: TrendMonth[] = [];
    for (const m of months) {
      const days = await this.ensureMonth(tenantId, tz, m, now).catch(() => new Map<string, DayMetrics>());
      const keys = [...days.keys()].sort();
      const tot = keys.length ? sumDays(keys.map((x) => days.get(x)!)) : null;
      const posts = keys.length ? await this.db.socialPost.count({ where: { tenantId, deletedAt: null, publishedAt: { gte: startOfDayTz(keys[0], tz), lt: startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz) } } }).catch(() => 0) : 0;
      const mp = gbp && keys.length ? await this.perf(tenantId, keys[0], keys[keys.length - 1]) : null;
      out.push({ month: m, booked: Number(tot?.booked) || 0, calls: mp ? Number(mp.calls) || 0 : null, directions: mp ? Number(mp.directions) || 0 : null, reviews: Number(tot?.reviews) || 0, posts });
    }
    return out;
  }

  /** The input checks, over the last 30 salon days. */
  async checks(tenantId: string, tz: string, now = new Date()) {
    const today = dayKeyTz(now, tz);
    const fromKey = addDaysToKey(today, -29);
    const m = sumDays([...(await this.countRange(tenantId, tz, fromKey, today, now)).values()]);
    const from = startOfDayTz(fromKey, tz);
    const [services, ticketsWithClient, reviewsKnown, voiceLines] = await Promise.all([
      this.db.service.count({ where: { tenantId, isActive: true } }),
      this.db.order.count({ where: { tenantId, status: 'PAID', paidAt: { gte: from }, customerId: { not: null } } }),
      this.db.googleReview.count({ where: { tenantId } }).catch(() => 0),
      this.db.voiceLine.count({ where: { tenantId } }).catch(() => 0),
    ]);
    return inputChecks({
      timezone: tz, activeServices: services,
      apptsDue30: m.due - m.cancelled, unclosed30: m.unclosed, autoNoShow30: m.autoNoShow,
      booked30: m.booked, unknownSource30: m.byChannel.online ?? 0,
      walkIns30: m.walkIns, walkInsNamed30: m.walkInsNamed,
      visits30: m.visits, unknownVisits30: m.unknownVisits,
      paidTickets30: m.tickets, ticketsWithClient30: ticketsWithClient,
      googleReviewsKnown: reviewsKnown, voiceLines,
    });
  }

  async view(user: AuthenticatedUser, month?: string | null) {
    const tenantId = this.scope(user);
    const [v, ov] = await Promise.all([this.build(tenantId, month), this.overridesOf(tenantId)]);
    return withOverrides(v, ov, false);
  }

  /** rt528 — how this business is measured: the team's choice, else F&B or 60 days without a Lumio booking → contacts. */
  async modeOf(tenantId: string, fnb: boolean, now = new Date(), garden = false): Promise<ModeView> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: MODE_KEY } } }).catch(() => null);
    const choice: ModeChoice = cleanModeChoice(row?.value);
    const booked60 = choice !== 'auto' || fnb || garden ? 0 : await this.db.appointment.count({ where: { tenantId, createdAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } } }).catch(() => 0);
    return resolveMode({ choice, fnb, booked60, garden });
  }

  /** rt536 — the business brief of one salon (its own row). */
  async briefOf(tenantId: string): Promise<BusinessBrief> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: BRIEF_KEY } } }).catch(() => null);
    return cleanBrief(row?.value);
  }

  async getBrief(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const b = await this.briefOf(tenantId);
    return { brief: b, ready: briefReady(b) };
  }

  async setBrief(user: AuthenticatedUser, raw: unknown) {
    const tenantId = this.scope(user);
    const b = cleanBrief({ ...(raw && typeof raw === 'object' ? raw : {}), by: user.email ?? user.userId ?? null, at: new Date().toISOString() });
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: BRIEF_KEY } }, create: { tenantId, key: BRIEF_KEY, value: b as never }, update: { value: b as never } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.brief_set', resourceType: 'setting', resourceId: BRIEF_KEY, metadata: { price: b.price, action: b.action, products: b.products.length } }).catch(() => undefined);
    return { brief: b, ready: briefReady(b) };
  }

  async setMode(user: AuthenticatedUser, raw: unknown) {
    const tenantId = this.scope(user);
    const choice = cleanModeChoice(raw);
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: MODE_KEY } }, create: { tenantId, key: MODE_KEY, value: { mode: choice } }, update: { value: { mode: choice } } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.mode_set', resourceType: 'setting', resourceId: MODE_KEY, metadata: { mode: choice } }).catch(() => undefined);
    return { choice };
  }

  /** rt527 — the team's hand edits on top of the machine's report (per salon). */
  async overridesOf(tenantId: string): Promise<ReportOverrides> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: OVERRIDES_KEY } } }).catch(() => null);
    return cleanOverrides(row?.value);
  }

  async patchOverrides(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    const by = String((user as Row).name ?? user.email ?? 'Lumio');
    const cur = await this.overridesOf(tenantId);
    let next: ReportOverrides;
    try { next = applyPatch(cur, body, by, new Date(), () => randomBytes(5).toString('hex')); }
    catch (e) { throw new BadRequestException((e as Error).message); }
    await this.saveOverrides(tenantId, OVERRIDES_PREV_KEY, cur);
    await this.saveOverrides(tenantId, OVERRIDES_KEY, next);
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.report_edited', resourceType: 'setting', resourceId: OVERRIDES_KEY, metadata: { kind: String((body as Row)?.kind ?? '') } }).catch(() => undefined);
    return next;
  }

  /** One step back: the overrides as they were before the last change. */
  async undoOverrides(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const prevRow: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: OVERRIDES_PREV_KEY } } }).catch(() => null);
    if (!prevRow) throw new BadRequestException('Không có thay đổi nào để hoàn tác.');
    const cur = await this.overridesOf(tenantId);
    const prev = cleanOverrides(prevRow.value);
    await this.saveOverrides(tenantId, OVERRIDES_KEY, prev);
    await this.saveOverrides(tenantId, OVERRIDES_PREV_KEY, cur);
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.report_undo', resourceType: 'setting', resourceId: OVERRIDES_KEY }).catch(() => undefined);
    return prev;
  }

  private async saveOverrides(tenantId: string, key: string, value: ReportOverrides) {
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, value: value as never }, update: { value: value as never } });
  }

  /** rt460 — the specialist enters the month's ad spend (cents), per platform. This salon's own row only. */
  async setAdSpend(user: AuthenticatedUser, body: { month?: unknown; meta?: unknown; google?: unknown }) {
    const tenantId = this.scope(user);
    const month = String(body?.month ?? '');
    if (!MONTH_RE.test(month)) throw new BadRequestException('Tháng không hợp lệ.');
    const cents = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 100_000_000 ? n : 0; };
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: AD_SPEND_KEY } } }).catch(() => null);
    const entry = { meta: cents(body?.meta), google: cents(body?.google), by: String((user as Row).name ?? user.email ?? 'Lumio').slice(0, 80), at: new Date().toISOString() };
    const value = { ...((row?.value ?? {}) as Record<string, unknown>), [month]: entry };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: AD_SPEND_KEY } }, create: { tenantId, key: AD_SPEND_KEY, value }, update: { value } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.ad_spend', resourceType: 'setting', resourceId: month, metadata: { meta: entry.meta, google: entry.google } }).catch(() => undefined);
    return { ok: true, entry };
  }

  // ------------------------------------------------------- rt480 the 90-day plan

  private async loadPlan(tenantId: string): Promise<PlanSetting> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: PLAN_KEY } } }).catch(() => null);
    return (row?.value && typeof row.value === 'object' ? row.value : {}) as PlanSetting;
  }

  /** The specialist sets the start day, the goals and a note. Changing the plan asks the salon to agree again. This salon's own row only. */
  async savePlan(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    const prev = await this.loadPlan(tenantId);
    const next = cleanPlan(body, prev);
    const changed = JSON.stringify([prev.start, prev.goals]) !== JSON.stringify([next.start, next.goals]);
    if (changed) { delete next.approvedAt; delete next.approvedBy; }
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: PLAN_KEY } }, create: { tenantId, key: PLAN_KEY, value: next as never }, update: { value: next as never } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.plan_saved', resourceType: 'setting', resourceId: PLAN_KEY, metadata: { start: next.start ?? null, goals: next.goals ?? null, reapprove: changed } }).catch(() => undefined);
    return { ok: true, plan: next };
  }

  /**
   * rt489 — what each retention program did this month at this salon. Every
   * query is scoped to the one tenant. A client brought back is a client who
   * booked within ATTRIBUTION_DAYS after the message (any booking channel).
   */
  async retentionFor(tenantId: string, tz: string, month: string, trade: string, plan: PlanSetting, now = new Date(), walkin = false): Promise<RetentionView | null> {
    if (!retentionGroup(trade)) return null;
    const db = this.db;
    const read = async <T>(key: string, def: T): Promise<T> => {
      const r: Row | null = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key } } }).catch(() => null);
      const v = r?.value;
      return v && typeof v === 'object' ? ({ ...(def as object), ...(v as object) } as T) : def;
    };
    const from = startOfDayTz(`${month}-01`, tz);
    const nextM = shiftMonth(month, 1);
    const end = startOfDayTz(`${nextM}-01`, tz);
    const to = end.getTime() < now.getTime() ? end : now;
    const inMonth = { gte: from, lt: to };

    const [camp, rb, loy, refCfg, up, app, rules] = await Promise.all([
      read<Row>(CAMPAIGN_SETTINGS_KEY, DEFAULT_CAMPAIGN_SETTINGS as unknown as Row),
      read<Row>(REBOOKING_SETTINGS_KEY, DEFAULT_REBOOKING_SETTINGS as unknown as Row),
      read<Row>(LOYALTY_SETTINGS_KEY, DEFAULT_LOYALTY_SETTINGS as unknown as Row),
      read<Row>(REFERRAL_SETTINGS_KEY, DEFAULT_REFERRAL_SETTINGS as unknown as Row),
      read<Row>(UPSELL_KEY, { enabled: true }),
      read<Row>(CLIENT_APP_KEY, {}),
      read<Row>(BOOKING_RULES_KEY, {}),
    ]);
    const designRow: Row | null = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key: DESIGN_KEY } } }).catch(() => null);
    const design = cleanDesignSettings(designRow?.value ?? null, trade);
    const cp = (k: string) => ({ ...((DEFAULT_CAMPAIGN_SETTINGS as unknown as Row)[k] ?? {}), ...((camp as Row)[k] ?? {}) }) as Row;
    const giftCount: number = await db.giftCard.count({ where: { tenantId } }).catch(() => 0);
    const installs = ((app as Row).installs ?? {}) as Record<string, string>;
    const s: ProgramSettings = {
      rebook: { on: !!rb.enabled, days: Number(rb.daysAfter) || 21 },
      winBack: { on: !!cp('winBack').enabled, days: Number(cp('winBack').daysSince) || 45, offer: cp('winBack').offer },
      reactivation: { on: !!cp('reactivation').enabled, days: Number(cp('reactivation').daysSince) || 120, offer: cp('reactivation').offer },
      birthday: { on: !!cp('birthday').enabled, offer: cp('birthday').offer },
      askedNotBooked: { on: !!cp('askedNotBooked').enabled, days: Number(cp('askedNotBooked').daysSince) || 2, offer: cp('askedNotBooked').offer },
      upsell: { on: up.enabled !== false },
      design: { on: !!design.enabled, showPrices: !!design.showPrices },
      gift: { on: true, any: giftCount > 0 },
      points: { on: !!loy.enabled, perDollar: Number(loy.earnPointsPerDollar) || 1, minRedeem: Number(loy.minRedeemPoints) || 100, centsPerPoint: Number(loy.redeemCentsPerPoint) || 5 },
      app: { on: true, any: Object.keys(installs).length > 0 },
      referral: { on: !!refCfg.enabled, youGet: Number(refCfg.referrerPoints) || 0, friendGets: Number(refCfg.refereePoints) || 0 },
    };

    // Messages sent this month, one per client per program (SMS and email of one send count once).
    const types = ['rebooking', ...(['winBack', 'reactivation', 'birthday', 'askedNotBooked'] as const).map((k) => campaignRelatedType(k))];
    const sent: Row[] = await db.notification.findMany({
      where: { tenantId, relatedType: { in: types }, relatedId: { not: null }, status: { not: 'FAILED' }, createdAt: inMonth },
      select: { relatedType: true, relatedId: true, createdAt: true }, orderBy: { createdAt: 'asc' }, take: 5000,
    }).catch(() => []);
    const apptIds = [...new Set(sent.filter((r) => r.relatedType === 'rebooking').map((r) => String(r.relatedId)))];
    const apptCust = new Map<string, string>(apptIds.length
      ? (await db.appointment.findMany({ where: { tenantId, id: { in: apptIds } }, select: { id: true, customerId: true } }).catch(() => [])).map((a: Row) => [String(a.id), String(a.customerId)])
      : []);
    const firstSend = new Map<string, Map<string, Date>>();
    for (const r of sent) {
      const prog = r.relatedType === 'rebooking' ? 'rebook' : String(r.relatedType).replace(/^campaign:/, '');
      const cust = r.relatedType === 'rebooking' ? apptCust.get(String(r.relatedId)) : String(r.relatedId);
      if (!cust) continue;
      const mm = firstSend.get(prog) ?? new Map<string, Date>();
      if (!mm.has(cust)) mm.set(cust, new Date(r.createdAt));
      firstSend.set(prog, mm);
    }
    const custIds = [...new Set([...firstSend.values()].flatMap((mm) => [...mm.keys()]))];
    const later: Row[] = custIds.length ? await db.appointment.findMany({
      where: { tenantId, customerId: { in: custIds }, status: { not: 'CANCELLED' }, createdAt: { gte: from, lte: new Date(to.getTime() + ATTRIBUTION_DAYS * 86400_000) } },
      select: { customerId: true, createdAt: true, priceCents: true, customer: { select: { firstName: true } } }, orderBy: { createdAt: 'asc' }, take: 5000,
    }).catch(() => []) : [];
    const count = (prog: string): MessageCount => {
      const mm = firstSend.get(prog) ?? new Map<string, Date>();
      const back: MessageCount['back'] = [];
      for (const [cust, at] of mm) {
        const a = later.find((x) => String(x.customerId) === cust && new Date(x.createdAt) > at && new Date(x.createdAt).getTime() <= at.getTime() + ATTRIBUTION_DAYS * 86400_000 && new Date(x.createdAt) <= now);
        if (a) back.push({ name: String(a.customer?.firstName ?? 'Khách').trim() || 'Khách', at: new Date(a.createdAt).toISOString(), cents: Number(a.priceCents) || 0 });
      }
      return { sent: mm.size, back };
    };

    const [upRows, cards, ltx, refRows, rewarded, designs] = await Promise.all([
      db.appointment.findMany({ where: { tenantId, createdAt: inMonth, status: { not: 'CANCELLED' }, NOT: { source: 'admin' } }, select: { createdAt: true, addons: true, customer: { select: { firstName: true } } }, take: 5000 }).catch(() => []),
      db.giftCard.findMany({ where: { tenantId, createdAt: inMonth, status: { not: 'VOID' } }, select: { id: true, initialCents: true, createdAt: true, recipientName: true, purchaserName: true }, take: 2000 }).catch(() => []),
      db.loyaltyTransaction.findMany({ where: { tenantId, createdAt: inMonth }, select: { customerId: true, points: true, createdAt: true, customer: { select: { firstName: true } } }, take: 10000 }).catch(() => []),
      db.customer.findMany({ where: { tenantId, referredById: { not: null }, createdAt: inMonth }, select: { firstName: true, createdAt: true }, take: 500 }).catch(() => []),
      db.customer.count({ where: { tenantId, referredById: { not: null }, referralRewardedAt: inMonth } }).catch(() => 0),
      Promise.resolve().then(() => db.appointmentDesign.findMany({ where: { tenantId, createdAt: inMonth, appointment: { status: { not: 'CANCELLED' } } }, select: { createdAt: true, uploads: true, photos: true, priceMinCents: true, priceMaxCents: true, appointment: { select: { customer: { select: { firstName: true } } } } }, take: 2000 })).catch(() => []),
    ]);
    const soldRefs = (cards as Row[]).length ? new Set((await db.payment.findMany({ where: { tenantId, providerReference: { in: (cards as Row[]).map((c) => `giftcard:${c.id}`) } }, select: { providerReference: true } }).catch(() => [])).map((p: Row) => String(p.providerReference))) : new Set<string>();
    const first = (v: unknown) => String(v ?? '').trim();
    const upsell = (upRows as Row[]).map((a) => {
      const extras = (Array.isArray(a.addons) ? a.addons : []) as Row[];
      return { name: first(a.customer?.firstName) || 'Khách', at: new Date(a.createdAt).toISOString(), cents: extras.reduce((x, e) => x + Math.max(0, Number(e?.priceCents) || 0), 0), n: extras.length };
    }).filter((x) => x.n > 0).map(({ name, at, cents }) => ({ name, at, cents }));
    const sold = (cards as Row[]).filter((c) => soldRefs.has(`giftcard:${c.id}`)).map((c) => ({ name: first(c.purchaserName || c.recipientName).split(' ')[0] || 'Khách', at: new Date(c.createdAt).toISOString(), cents: Number(c.initialCents) || 0 }));
    const monthInstalls = Object.entries(installs).filter(([, at]) => { const d = Date.parse(at); return d >= from.getTime() && d < to.getTime(); });
    const instNames = monthInstalls.length ? new Map<string, string>((await db.customer.findMany({ where: { tenantId, id: { in: monthInstalls.map(([id]) => id) } }, select: { id: true, firstName: true } }).catch(() => [])).map((c: Row) => [String(c.id), first(c.firstName)])) : new Map<string, string>();
    const m: MonthCounts = {
      rebook: count('rebook'), winBack: count('winBack'), reactivation: count('reactivation'), birthday: count('birthday'), askedNotBooked: count('askedNotBooked'),
      upsell: { bookings: upsell },
      design: {
        bookings: (designs as Row[]).map((d) => ({ name: first(d.appointment?.customer?.firstName) || 'Khách', at: new Date(d.createdAt).toISOString(), minCents: Number(d.priceMinCents) || 0, maxCents: Number(d.priceMaxCents) || 0 })),
        photos: (designs as Row[]).reduce((a, d) => a + (Array.isArray(d.photos) ? d.photos.length : 0), 0),
      },
      gift: { sold, given: (cards as Row[]).length - sold.length },
      points: {
        earnedClients: new Set((ltx as Row[]).filter((x) => Number(x.points) > 0).map((x) => String(x.customerId))).size,
        redeemed: (ltx as Row[]).filter((x) => Number(x.points) < 0).map((x) => ({ name: first(x.customer?.firstName) || 'Khách', at: new Date(x.createdAt).toISOString(), points: Number(x.points) })),
      },
      app: { total: Object.keys(installs).length, month: monthInstalls.map(([id, at]) => ({ name: instNames.get(id) || 'Khách', at })) },
      referral: { joined: (refRows as Row[]).map((c) => ({ name: first(c.firstName) || 'Khách', at: new Date(c.createdAt).toISOString() })), rewarded: Number(rewarded) || 0 },
    };
    return retention({ trade, currency: String((rules as Row).currency || 'USD'), s, m, marks: plan.programs as never, walkin });
  }

  /** The owner agrees to the plan, from the client link (the token already resolved to this one salon). */
  async approvePlan(tenantId: string, name: unknown) {
    const by = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (by.length < 2) throw new BadRequestException('Anh/chị ghi giúp tên để Lumio biết ai đã đồng ý.');
    const prev = await this.loadPlan(tenantId);
    const next: PlanSetting = { ...prev, approvedAt: new Date().toISOString(), approvedBy: by };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: PLAN_KEY } }, create: { tenantId, key: PLAN_KEY, value: next as never }, update: { value: next as never } });
    await this.audit?.log({ tenantId, userId: null as never, action: 'growth.plan_approved', resourceType: 'setting', resourceId: PLAN_KEY, metadata: { by, via: 'client_link' } }).catch(() => undefined);
    return { ok: true, approved: { at: next.approvedAt, by } };
  }

  // ------------------------------------------------------------ rt475 tasks

  private async loadTasks(tenantId: string): Promise<TeamTask[]> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: TASKS_KEY } } }).catch(() => null);
    const list = Array.isArray(row?.value) ? row.value : [];
    return list.map((x: unknown) => cleanTask(x, x as Partial<TeamTask>)).filter((x: TeamTask | null): x is TeamTask => !!x && !!x.id);
  }

  private async saveTasks(tenantId: string, list: TeamTask[]) {
    const value = list.slice(-MAX_TASKS);
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: TASKS_KEY } }, create: { tenantId, key: TASKS_KEY, value }, update: { value } });
  }

  // ------------------------------------------------------- rt498 the salon's problems → the content

  private async focusFor(tenantId: string, tz: string, keys: string[], pf: PlaybookFacts, lks: { key: string; state: string; sign: string; symptom: string; check: string; lumio: string }[]) {
    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    if (keys.length) {
      const appts = await this.db.appointment.findMany({
        where: { tenantId, startTime: { gte: startOfDayTz(keys[0], tz), lt: startOfDayTz(addDaysToKey(keys[keys.length - 1], 1), tz) }, status: { notIn: ['CANCELLED'] } },
        select: { startTime: true }, take: 5000,
      }).catch(() => [] as Row[]);
      for (const a of appts as Row[]) byWeekday[new Date(`${dayKeyTz(new Date(a.startTime), tz)}T12:00:00Z`).getUTCDay()]++;
    }
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CONTENT_FOCUS_KEY } } }).catch(() => null);
    return contentFocus({ f: pf, leaks: lks as never, byWeekday, marked: cleanFocusMarks(row?.value ?? null) });
  }

  /** The team marks (or unmarks) a problem the owner told them about, which the numbers cannot show. */
  async markFocus(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    const b = (body && typeof body === 'object' ? body : {}) as { key?: unknown; on?: unknown };
    const key = String(b.key ?? '') as FocusKey;
    if (!FOCUS_RULES.some((r) => r.key === key)) throw new BadRequestException('Vấn đề không hợp lệ.');
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CONTENT_FOCUS_KEY } } }).catch(() => null);
    const marked = new Set(cleanFocusMarks(row?.value ?? null));
    if (b.on) marked.add(key); else marked.delete(key);
    const value = { marked: [...marked] };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: CONTENT_FOCUS_KEY } }, create: { tenantId, key: CONTENT_FOCUS_KEY, value: value as never }, update: { value: value as never } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.content_focus_marked', resourceType: 'setting', resourceId: CONTENT_FOCUS_KEY, metadata: { key, on: !!b.on } });
    return { ok: true, marked: value.marked };
  }

  // ------------------------------------------------------- rt499 the plan sheet, read and filled from here

  private async readSheet(tenantId: string, month: string): Promise<PlanSheet> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: `${PLAN_SHEET_KEY}:${month}` }, select: { value: true } }).catch(() => null);
    return cleanSheet(row?.value ?? null, month);
  }

  /**
   * "Điền gợi ý": pour the month's suggestions into the team's plan — only the
   * EMPTY posting days, and every day that already has a post (so the plan
   * shows what the autopilot scheduled). Nothing the team typed is touched.
   */
  /** rt547: the salon this user acts for (the same check every team route uses). */
  scopeOf(user: AuthenticatedUser): string { return this.scope(user); }

  async fillPlan(user: AuthenticatedUser, monthQ?: unknown, relayout = false) {
    const tenantId = this.scope(user);
    const t = await this.tenant(tenantId);
    const current = dayKeyTz(new Date(), t.tz).slice(0, 7);
    const month = typeof monthQ === 'string' && /^\d{4}-\d{2}$/.test(monthQ) ? monthQ : current;
    const r = await this.fillPlanFor(tenantId, month, await this.nameOf(user), relayout);
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.plan_filled', resourceType: 'setting', resourceId: `${PLAN_SHEET_KEY}:${month}`, metadata: { added: r.added, linked: r.linked, refreshed: r.refreshed ?? 0, relayout } });
    return { ok: true, month, ...r, blocked: r.gate && !r.gate.ok ? r.gate.vi : null };
  }

  /**
   * rt501 — the month plan writes itself. Every EMPTY subject day of the month
   * (day 1, 3 … 29) from today on gets the trade's subject, goal and brief;
   * every day that already has a post is linked to it. Nothing the team typed
   * is ever touched, and a day the team cleared stays cleared once marked.
   */
  /**
   * rt730: what this salon does. Its choice and its name first; a beauty salon whose name says neither ("Saigon Spa &
   * Tattoo": 45 of 67 lines are nails) is read from its own menu. Still unclear = 'BEAUTY', and the plan waits for a person.
   */
  private async tradeOfShop(tenantId: string, tr: Row | null, industry: unknown): Promise<string> {
    const trade = String(refineTrade(seoTrade({ businessType: tr?.businessType, storedIndustry: industry, tenantName: tr?.name }), tr?.name ?? ''));
    if (trade !== 'BEAUTY' && trade !== 'SPA') return trade;
    const menu: Row[] = await Promise.resolve(this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true, category: { select: { name: true } } }, take: 400 })).catch(() => []) ?? [];
    const lines = menu.map((x) => ({ name: String(x.name ?? ''), cat: x.category?.name ?? null }));
    // rt737: a spa whose menu is head washes gets that plan, not a facial studio's
    return spaKind(trade === 'SPA' ? trade : tradeFromMenu(lines) ?? trade, lines);
  }

  /**
   * rt505 — the month's route for one salon: the plan the system writes,
   * the market it writes for and the language its posts go out in.
   */
  private async routePlan(tenantId: string, month: string) {
    const t = await this.tenant(tenantId);
    const today = dayKeyTz(new Date(), t.tz);
    // The salon's own trade and services — no paid calls, so the daily sweep costs nothing.
    const [tr, ind, svcs, assets, clips, ap] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true, name: true, market: true, region: true } }).catch(() => null as Row | null),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: INDUSTRY_KEY } } }).catch(() => null as Row | null),
      this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true }, orderBy: { createdAt: 'asc' }, take: 6 }).catch(() => [] as Row[]),
      this.db.autopilotAsset.count({ where: { tenantId, status: 'ready', mediaType: 'photo' } }).catch(() => 0),
      this.db.autopilotAsset.count({ where: { tenantId, status: { in: ['ready', 'used'] }, mediaType: 'video' } }).catch(() => 0),
      this.db.setting.findFirst({ where: { tenantId, key: AUTOPILOT_KEY }, select: { value: true } }).catch(() => null as Row | null),
    ]);
    const region: Region = regionOf(tr?.market, t.tz);
    const lang: PostLang = captionLanguage(cleanSettings(ap?.value ?? {}).language, { market: tr?.market, region: tr?.region, name: tr?.name });
    const bf = await this.briefOf(tenantId);
    const trade = tradeWithBrief(await this.tradeOfShop(tenantId, tr, ind?.value ?? null), bf);
    const daysIn = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const mp = await this.monthPackage(tenantId, daysIn);
    // rt577: ONE route input — the plan sheet, the report's month, the 3-month table and the note under the plan all
    // read it, so a change in one place (package, brief, services, trade) shows the same everywhere.
    const input: CalendarInput = {
      perMonth: mp.perMonth, videosPerMonth: mp.videos, week: (await this.postPackage(tenantId)).week,
      trade: String(trade), name: tr?.name ? String(tr.name) : null, services: [...new Set([...bf.products, ...(svcs as Row[]).map((x) => String(x.name ?? '')).filter(Boolean)])], monthStart: `${month}-01`, daysInMonth: daysIn, today, postDays: [], perWeek: 3, region,
      has: { facebook: true, instagram: true, tiktok: false, youtube: false, gbp: false, website: false }, posted: {}, assets: Number(assets) || 0, clips: Number(clips) || 0,
    };
    const plan = contentCalendar(input);
    // rt515: only a trade the tables cover is written; anything else waits for the team.
    const gate = gateFor(trade, bf);
    return { t, today, plan, region, lang, gate, input, trade };
  }

  /** rt746: what the "Bắt đầu vận hành" card asks of the plan — may it be written, for which trade, and has a package been chosen. */
  async startFacts(tenantId: string): Promise<{ gate: PlanGate; trade: string; packageSet: boolean; week: { photos: number; videos: number } | null; perMonth: number }> {
    const t = await this.tenant(tenantId);
    const [r, row] = await Promise.all([
      this.routePlan(tenantId, dayKeyTz(new Date(), t.tz).slice(0, 7)),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: POSTS_PER_MONTH_KEY } }, select: { value: true } }) as Promise<Row>,
    ]);
    return { gate: r.gate, trade: String(r.trade), packageSet: !!row, week: row ? cleanPackage(row.value).week : null, perMonth: cleanPackage(row?.value ?? {}).perMonth };
  }

  /** rt547 — how many posts a month this salon's package gets (default 15). */
  async postPackage(tenantId: string): Promise<PostPackage> {
    const row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: POSTS_PER_MONTH_KEY } } }).catch(() => null as Row | null);
    return cleanPackage(row?.value ?? {});
  }

  /** rt550: a weekly package gives a 31-day month more posts than a 28-day one. */
  async postsPerMonth(tenantId: string, daysInMonth = 30): Promise<number> {
    return packageFor(await this.postPackage(tenantId), daysInMonth).perMonth;
  }

  async monthPackage(tenantId: string, daysInMonth: number): Promise<{ perMonth: number; videos: number | null }> {
    return packageFor(await this.postPackage(tenantId), daysInMonth);
  }

  async setPostsPerMonth(tenantId: string, userId: string | null, raw: unknown, weekRaw?: unknown): Promise<PostPackage> {
    const pkg = cleanPackage({ perMonth: raw, week: weekRaw ?? null });
    const value = pkg.week ? { perMonth: pkg.perMonth, week: pkg.week } : { perMonth: pkg.perMonth };
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: POSTS_PER_MONTH_KEY } },
      update: { value }, create: { tenantId, key: POSTS_PER_MONTH_KEY, value },
    });
    await this.audit?.log({ tenantId, userId, action: 'growth.posts_per_month', resourceType: 'setting', resourceId: POSTS_PER_MONTH_KEY, metadata: value });
    return pkg;
  }

  /** rt505 — the Vietnamese note under the plan: what the system decided this month, so the team and the owner can check it. */
  async routeNoteFor(tenantId: string, month: string) {
    const { plan, region, lang, gate } = await this.routePlan(tenantId, month);
    if (!gate.ok) return { ...routeNote(plan, region, lang), lead: gate.vi, rows: [], three: null, gate };
    return { ...routeNote(plan, region, lang), three: await this.threeFor(tenantId, month, plan), gate };
  }

  /** rt506 — this month and the two after it, side by side, the way the agency's route sheet reads. */
  async threeFor(tenantId: string, month: string, first?: Awaited<ReturnType<GrowthService['routePlan']>>['plan']) {
    const plans = [] as { month: string; plan: Awaited<ReturnType<GrowthService['routePlan']>>['plan'] }[];
    for (let i = 0; i < 3; i++) {
      const m = shiftMonth(month, i);
      const plan = i === 0 && first ? first : (await this.routePlan(tenantId, m)).plan;
      // rt577: a month the team has planned shows ITS plan in the 3-month table: the day's topic as the team left it,
      // "—" where the day was taken out — never the route's title next to a different plan.
      const sheet = await this.readSheet(tenantId, m).catch(() => ({} as PlanSheet));
      const own = Object.values(sheet).filter(entryHasContent);
      const days = own.length ? plan.days.map((d) => ({ ...d, title: sheet[d.date] && entryHasContent(sheet[d.date]) ? String(sheet[d.date].topic || d.title) : '—' })) : plan.days;
      plans.push({ month: m, plan: { ...plan, days } });
    }
    return threeMonths(plans, MONTH_SLOTS);
  }

  async fillPlanFor(tenantId: string, month: string, who: string, relayout = false): Promise<{ added: number; linked: number; refreshed?: number; gate?: PlanGate }> {
    const { t, today, plan, region, lang, gate } = await this.routePlan(tenantId, month);
    // rt515: an uncovered or unclear trade gets no route — and the untouched days the system wrote earlier are taken back below.
    const brief = new Map<string, CalDay>(gate.ok ? plan.days.map((d) => [d.date, d]) : []);
    // rt547: a day the team deleted stays empty — the route does not write it again.
    const skipRow: Row = await this.db.setting.findFirst({ where: { tenantId, key: `plan_skip:${month}` }, select: { value: true } }).catch(() => null);
    // rt576: when the team lays the month out again to the package, the days deleted under the old layout no longer
    // block the new one (Pho Anh Vu: 27, 29, 31/1 stayed empty after the package changed) — the skip list starts over.
    if (relayout && skipRow) await this.db.setting.updateMany({ where: { tenantId, key: `plan_skip:${month}` }, data: { value: { days: [] } as never } }).catch(() => null);
    else for (const d of Array.isArray((skipRow?.value as Row | undefined)?.days) ? ((skipRow!.value as Row).days as string[]) : []) brief.delete(d);
    const sheet = await this.readSheet(tenantId, month);
    const sched = await this.db.scheduledPost.findMany({
      where: { tenantId, scheduledAt: { gte: startOfDayTz(`${month}-01`, t.tz), lt: startOfDayTz(addDaysToKey(`${month}-28`, 4), t.tz) }, status: { notIn: ['cancelled'] } },
      select: { id: true, scheduledAt: true, message: true }, orderBy: { scheduledAt: 'asc' }, take: 300,
    }).catch(() => [] as Row[]);
    const now = new Date();
    let added = 0; let linked = 0; let refreshed = 0;
    // rt506: a day the system wrote and nobody has touched since (no post, no
    // client answer, still signed "(lộ trình tháng)") follows the route when
    // the route changes — new angles, holidays, a subject moved. A day a
    // person edited is theirs and is never rewritten.
    // rt573: opening a day auto-saves it under the person's name, so a route day looked "the team's" and was never
    // re-laid when the package changed (a restaurant set to 3 + 1 kept 7 days in one week). When the package is
    // changed (relayout), a day still carrying the route's own brief and no post or client answer follows the route
    // again, whoever's name is on it. A day the team wrote itself (its own brief) is always kept.
    const routeBrief = (e: PlanSheet[string]) => /^Chủ đề: .+ · Mục tiêu: /.test(String(e.detail ?? ''));
    const untouched = (e: PlanSheet[string] | undefined) => Boolean(e && !e.postId && !e.client && (/\(lộ trình tháng\)$/.test(e.updatedBy ?? '') || (relayout && routeBrief(e))));
    for (const [day, e] of Object.entries(sheet)) {
      if (day >= today && untouched(e) && !brief.has(day)) { delete sheet[day]; refreshed++; }
    }
    for (const r of sched as Row[]) {
      const day = dayKeyTz(new Date(r.scheduledAt), t.tz);
      const cur = sheet[day] ?? null;
      if (!day.startsWith(month) || cur?.postId) continue;
      const patch: Record<string, unknown> = { postId: String(r.id) };
      if (!cur?.topic) patch.topic = String(r.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
      sheet[day] = mergeEntry(cur, patch, day, who, now); linked++;
    }
    // rt573: the package is a count per week (Mon–Sun). Days that stay (a post, a client answer, the team's own idea)
    // use up that week's count first; the route only fills what is left, so a week never goes over the package.
    const monOf = (day: string) => { const dt = new Date(`${day}T12:00:00Z`); return addDaysToKey(day, -((dt.getUTCDay() + 6) % 7)); };
    const quota = new Map<string, number>(); for (const d of brief.values()) quota.set(monOf(d.date), (quota.get(monOf(d.date)) ?? 0) + 1);
    const kept = new Map<string, number>();
    for (const [day, e] of Object.entries(sheet)) if (day.startsWith(month) && entryHasContent(e) && !(day >= today && untouched(e))) kept.set(monOf(day), (kept.get(monOf(day)) ?? 0) + 1);
    const room = new Map<string, number>(); for (const [w, q] of quota) room.set(w, Math.max(0, q - (kept.get(w) ?? 0)));
    for (const d of [...brief.values()]) {
      const w = monOf(d.date);
      const taken = sheet[d.date] && entryHasContent(sheet[d.date]) && !untouched(sheet[d.date]);
      if (taken || d.date < today) continue;
      if ((room.get(w) ?? 0) > 0) room.set(w, room.get(w)! - 1); else brief.delete(d.date);
    }
    for (const [day, e] of Object.entries(sheet)) {
      if (day >= today && untouched(e) && !brief.has(day)) { delete sheet[day]; refreshed++; }
    }
    for (const d of brief.values()) {
      if (d.date < today) continue;
      const auto = untouched(sheet[d.date]);
      if (sheet[d.date] && entryHasContent(sheet[d.date]) && !auto) continue;
      const detail = [`Chủ đề: ${d.topic} · Mục tiêu: ${d.goal}`, 'Cần thể hiện:', ...d.show.map((x) => `- ${x}`), `Giá trị cho người xem: ${d.value}`, `Đo bằng: ${d.measure}`, `Đăng bằng: ${LANG_VI[lang]} (khách của tiệm ở ${REGION_VI[region]})`, ...(d.fallback ? [`Nếu thiếu tư liệu: ${d.fallback}`] : [])].join('\n');
      if (auto && sheet[d.date].topic === d.title && sheet[d.date].detail === detail) continue;
      const wasAuto = auto;
      sheet[d.date] = mergeEntry(null, { pillar: TOPIC_PILLAR[d.key], topic: d.title, detail, format: KIND_FORMAT[d.kind], air: d.kind === 'video' ? ['facebook', 'instagram', 'tiktok'] : ['facebook', 'instagram'] }, d.date, `${who} (lộ trình tháng)`, now);
      if (wasAuto) { refreshed++; continue; }
      added++;
    }
    if (added || linked || refreshed) {
      const key = `${PLAN_SHEET_KEY}:${month}`;
      const row: Row = await this.db.setting.findFirst({ where: { tenantId, key }, select: { id: true } }).catch(() => null);
      if (row?.id) await this.db.setting.update({ where: { id: row.id }, data: { value: sheet as never } });
      else await this.db.setting.create({ data: { tenantId, key, value: sheet as never } });
    }
    return { added, linked, refreshed, gate };
  }

  /**
   * rt501 — once a day: every active salon Lumio does marketing for gets this
   * month's (and, from the 20th, next month's) plan written in its empty days.
   */
  async autoPlanSweep(limit = 400): Promise<number> {
    const tenants: Row[] = await this.db.tenant.findMany({ where: { status: 'ACTIVE' }, select: { id: true, timezone: true }, take: limit });
    let n = 0;
    for (const t of tenants) {
      try {
        // Only salons Lumio actually runs content for: a post scheduled in the last 60 days, or auto posting switched on.
        const [post, ap] = await Promise.all([
          this.db.scheduledPost.findFirst({ where: { tenantId: t.id, createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } }, select: { id: true } }).catch(() => null),
          this.db.setting.findUnique({ where: { tenantId_key: { tenantId: t.id, key: AUTOPILOT_KEY } } }).catch(() => null),
        ]);
        // rt746: a shop the team marked "không làm content" is never started by the machine
        const mine = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId: t.id, key: 'content_shop_start' } }, select: { value: true } }).catch(() => null);
        if ((mine as Row | null)?.value?.state === 'off') continue;
        const hasPlan = post || ap ? null : await this.db.setting.findFirst({ where: { tenantId: t.id, key: { startsWith: `${PLAN_SHEET_KEY}:` } }, select: { id: true } }).catch(() => null);
        if (!post && !hasPlan && cleanSettings((ap as Row | null)?.value ?? null).mode === 'off') continue;
        const today = dayKeyTz(new Date(), t.timezone || 'UTC');
        // rt506: three months ahead, like the agency's own route sheet (Tháng 1 · 2 · 3).
        const months = [today.slice(0, 7), shiftMonth(today.slice(0, 7), 1), shiftMonth(today.slice(0, 7), 2)];
        for (const m of months) {
          const r = await this.fillPlanFor(t.id, m, 'Lumio');
          if (r.added || r.linked || r.refreshed) { n++; await this.audit?.log({ tenantId: t.id, userId: null as never, action: 'growth.plan_auto_filled', resourceType: 'setting', resourceId: `${PLAN_SHEET_KEY}:${m}`, metadata: r }); }
        }
      } catch (e) { this.logger.warn(`auto plan ${t.id}: ${(e as Error).message}`); }
    }
    return n;
  }

  private async nameOf(user: AuthenticatedUser): Promise<string> {
    const u: Row = await this.db.user.findUnique({ where: { id: user.userId }, select: { firstName: true, lastName: true, email: true } }).catch(() => null);
    return String(u?.firstName || (u?.email ?? user.email ?? 'Lumio').split('@')[0]).slice(0, 60);
  }

  /** The salon's to-do list, with what the report suggests doing next. */
  async tasks(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const list = await this.loadTasks(tenantId);
    const v: Row = await this.build(tenantId, null).catch(() => null);
    const rollout = (v?.rollout ?? []) as { key: string; no: number; name: string; work: string; status: string }[];
    const worst = v?.leaks?.worst ? (v.leaks.leaks as Row[]).find((l) => l.key === v.leaks.worst) ?? null : null;
    const owe = rollout.filter((x) => x.status === 'client').map((x) => ({ item: x.name, detail: x.work }));
    return {
      me: await this.nameOf(user),
      tasks: list.sort((a, b) => (a.status === b.status ? (a.due ?? '9').localeCompare(b.due ?? '9') : a.status === 'todo' ? -1 : 1)),
      suggestions: suggestTasks({
        worstLeak: worst, rollout, owe, checks: v?.checks ?? [],
        stage: ((v?.strategy?.stages ?? []) as { no: number; name: string; state: string; tasks: { t: string; state: string }[] }[]).find((x) => x.state === 'now') ?? null,
      }, list),
    };
  }

  async addTask(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    const me = await this.nameOf(user);
    const t = cleanTask(body, { id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, owner: me, createdBy: me, createdAt: new Date().toISOString() });
    if (!t) throw new BadRequestException('Cần tên việc.');
    if (t.status === 'done') { t.doneAt = new Date().toISOString(); t.doneBy = me; }
    const list = await this.loadTasks(tenantId);
    await this.saveTasks(tenantId, [...list, t]);
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.task_added', resourceType: 'setting', resourceId: t.id, metadata: { title: t.title } }).catch(() => undefined);
    return t;
  }

  async updateTask(user: AuthenticatedUser, id: string, body: unknown) {
    const tenantId = this.scope(user);
    const list = await this.loadTasks(tenantId);
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) throw new NotFoundException('Không tìm thấy việc này.');
    const before = list[i];
    const t = cleanTask(body, before);
    if (!t) throw new BadRequestException('Cần tên việc.');
    if (t.status === 'done' && before.status !== 'done') { t.doneAt = new Date().toISOString(); t.doneBy = await this.nameOf(user); }
    list[i] = t;
    await this.saveTasks(tenantId, list);
    if (t.status !== before.status) await this.audit?.log({ tenantId, userId: user.userId, action: t.status === 'done' ? 'growth.task_done' : 'growth.task_reopened', resourceType: 'setting', resourceId: id, metadata: { title: t.title } }).catch(() => undefined);
    return t;
  }

  async removeTask(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    const list = await this.loadTasks(tenantId);
    const next = list.filter((x) => x.id !== id);
    if (next.length === list.length) throw new NotFoundException('Không tìm thấy việc này.');
    await this.saveTasks(tenantId, next);
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.task_removed', resourceType: 'setting', resourceId: id }).catch(() => undefined);
    return { ok: true };
  }

  /** rt459 — the specialist marks a rollout step (status + short note). This salon's own row only. */
  async markStep(user: AuthenticatedUser, key: string, body: { status?: unknown; note?: unknown }) {
    const tenantId = this.scope(user);
    const by = String((user as Row).name ?? user.email ?? 'Lumio');
    const mark = cleanMark(key, body, by);
    if (!mark) throw new BadRequestException('Bước hoặc trạng thái không hợp lệ.');
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: ROLLOUT_KEY } } }).catch(() => null);
    const value = { ...((row?.value ?? {}) as Record<string, StepMark>), [key]: mark };
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: ROLLOUT_KEY } }, create: { tenantId, key: ROLLOUT_KEY, value }, update: { value } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.rollout_step', resourceType: 'setting', resourceId: key, metadata: { status: mark.status } }).catch(() => undefined);
    return { ok: true, mark };
  }
  async forLink(tenantId: string, month?: string | null) {
    const [v, ov] = await Promise.all([this.build(tenantId, month), this.overridesOf(tenantId)]);
    return withOverrides(forClient(v), publicOverrides(ov), true);
  }

  /** Hourly: keep every active salon's recent days counted, so the book is there when it is opened. */
  async sweep(limit = 400) {
    const tenants: Row[] = await this.db.tenant.findMany({ where: { status: 'ACTIVE' }, select: { id: true, timezone: true }, take: limit });
    let n = 0;
    for (const t of tenants) {
      const tz = t.timezone || 'UTC';
      const today = dayKeyTz(new Date(), tz);
      try {
        await this.ensureMonth(t.id, tz, today.slice(0, 7));
        // Early in a month, the tail of last month is still young: recount it too.
        if (Number(today.slice(8, 10)) <= RECOMPUTE_DAYS) await this.ensureMonth(t.id, tz, monthRangeTz(new Date(), tz, -1).key);
        n++;
      } catch (e) { this.logger.warn(`growth sweep ${t.id}: ${(e as Error).message}`); }
    }
    return n;
  }
}

/** rt497: the client's link sees each day's status, never the team's names, notes or deadlines. */
/** rt527: the team's edits laid over the built report. On the client link the summary line is replaced outright. */
export function withOverrides<T>(v: T, ov: ReportOverrides, link: boolean): T & { overrides: ReportOverrides } {
  const r = v as Record<string, unknown>;
  if (Array.isArray(r.rollout)) r.rollout = mergeRollout(r.rollout as RolloutRow[], ov);
  if (link && ov.headline?.text) { r.headlineAuto = r.headline; r.headline = ov.headline.text; }
  r.overrides = ov;
  return v as T & { overrides: ReportOverrides };
}

export function forClient<T>(v: T): T {
  const walk = (o: unknown, depth = 0): void => {
    if (!o || typeof o !== 'object' || depth > 6) return;
    const r = o as Record<string, unknown>;
    if (r.calendar && typeof r.calendar === 'object' && Array.isArray((r.calendar as { days?: unknown }).days)) {
      (r.calendar as { days: { work?: DayWork }[] }).days = (r.calendar as { days: { work?: DayWork }[] }).days.map((d) => {
        if (!d.work) return d;
        const { client, clientTone, movedTo, work } = d.work;
        return { ...d, work: { client, clientTone, movedTo, work } as unknown as DayWork };
      });
    }
    // rt498: the salon's problems are the team's working notes, not the client's page.
    if (depth === 0 && 'focus' in r) delete r.focus;
    // rt536: the brief is the team's working sheet.
    if (depth === 0 && 'brief' in r) delete r.brief;
    for (const k of Object.keys(r)) walk(r[k], depth + 1);
  };
  walk(v);
  return v;
}

/** rt536: the plan's gate — a business outside beauty, food and dental needs its brief first. */
export function gateFor(trade: string, brief: BusinessBrief | null): PlanGate {
  if (needsBrief(trade) && !briefReady(brief)) return { ok: false, reason: 'uncovered', vi: BRIEF_MISSING_VI, en: 'Fill in the business brief first: the plan is written from it.' };
  if (needsBrief(trade)) return { ok: true };
  return planCoverage(trade);
}
