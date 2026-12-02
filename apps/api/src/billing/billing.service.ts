import { onTrial as isOnTrial } from './trial-window';
import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException, Injectable, Logger } from '@nestjs/common';
import { BillingInterval, NotificationChannel, NotificationStatus, SubscriptionStatus, TenantStatus } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashSecret } from '../auth/password.util';
import { uniqueSlug } from '../tenants/slug.util';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { StripeService } from './stripe.service';
import { PaypalService } from './paypal.service';
import { PlatformConfigService } from './platform-config.service';
import { planTierOf } from '../feature-policy/feature-policy.constants';
import { VoiceService } from '../voice/voice.service';
import { cleanPlatformRates, resolveRate, usageLine } from './usage-rates';
import { canAutoCharge, gatewayOf, manageCardUrl, pickGateway, subscriptionsToRetire, type Gateway } from './gateway-choice';
import { CardOnFileService } from './card-on-file.service';
import { cardLabel, prorateCents } from './card-on-file';
import {
  cleanChatPlan, tiersFor, tierIdOf, marginOf, apiCostPerReply, billFor, ChatPlan,
  CHAT_TIERS_BY_MARKET,
} from '../messenger/chat-billing';
import { marketOf } from '../common/markets';

/** Where a salon's chat plan is stored (a Setting row — no migration). */
export const CHAT_PLAN_KEY = 'chat_plan';
/** Where the bot's reply counter lives: `chat_replies:YYYY-MM:<instance>`. */
export const CHAT_COUNT_KEY = 'chat_replies';

export interface SignupInput {
  salonName: string;
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
  planId: string;
  interval: 'month' | 'year';
  provider: 'stripe' | 'paypal';
  timezone?: string;
}

export const HOTLINE_FROM_KEY = 'hotline_billing_from';

@Injectable()
export class BillingService {
  private readonly logger = new Logger('BillingService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    // The salon's card saved in Lumio's own page. Charged before any gateway
    // subscription, because it is the arrangement the salon chose last.
    private readonly card: CardOnFileService,
    private readonly config: ConfigService,
    private readonly stripe: StripeService,
    private readonly paypal: PaypalService,
    private readonly platform: PlatformConfigService,
    private readonly voice: VoiceService,
  ) {}

  /** Super Admin: gateway connection status + webhook URLs for the UI. */
  async gatewayStatus() {
    const stripePub = await this.platform.get('stripe_publishable_key');
    const [stripeKey, stripeHook, ppId, ppSecret, ppHook, ppEnv, brevoKey, brevoSender, brevoName, replyTo, inDomain, inToken, inFwd] = await Promise.all([
      this.platform.get('stripe_secret_key'), this.platform.get('stripe_webhook_secret'),
      this.platform.get('paypal_client_id'), this.platform.get('paypal_secret'),
      this.platform.get('paypal_webhook_id'), this.platform.get('paypal_env'),
      this.platform.get('brevo_api_key'), this.platform.get('brevo_sender_email'), this.platform.get('brevo_sender_name'),
      this.platform.get('reply_to'),
      this.platform.get('inbound_domain'), this.platform.get('inbound_token'), this.platform.get('inbound_forward_to'),
    ]);
    const [stHost, stPort, stUser, stPass, stSecure, stBase, stPublic] = await Promise.all([
      this.platform.get('storage_ftp_host'), this.platform.get('storage_ftp_port'),
      this.platform.get('storage_ftp_user'), this.platform.get('storage_ftp_pass'),
      this.platform.get('storage_ftp_secure'), this.platform.get('storage_ftp_base_path'),
      this.platform.get('storage_public_base'),
    ]);
    const apiBase = (this.config.get<string>('RENDER_EXTERNAL_URL') ?? this.config.get<string>('KEEPALIVE_SELF_URL') ?? '').replace(/\/$/, '');
    return {
      stripe: { hasKey: !!stripeKey, hasWebhook: !!stripeHook, hasPublishable: !!stripePub, live: (stripeKey ?? '').startsWith('sk_live') },
      paypal: { hasClient: !!(ppId && ppSecret), hasWebhook: !!ppHook, env: ppEnv ?? 'live' },
      email: { hasKey: !!(brevoKey && brevoSender), senderEmail: brevoSender ?? '', senderName: brevoName ?? '', replyTo: replyTo ?? '' },
      inbound: {
        domain: inDomain ?? '',
        forwardTo: inFwd ?? '',
        // The URL Brevo posts replies to. The token is in the path — treat it as a secret.
        webhookUrl: inToken ? `${apiBase || ''}/api/public/email/inbound/${inToken}` : '',
        ready: !!(inDomain && inToken),
      },
      storage: {
        host: stHost ?? '', port: stPort ?? '', user: stUser ?? '',
        hasPass: !!stPass, secure: String(stSecure) === 'true',
        basePath: stBase ?? '', publicBase: stPublic ?? '',
        configured: !!(stHost && stUser && stPass && stPublic),
      },
      webhookStripeUrl: apiBase ? `${apiBase}/api/billing/webhook/stripe` : '/api/billing/webhook/stripe',
      webhookPaypalUrl: apiBase ? `${apiBase}/api/billing/webhook/paypal` : '/api/billing/webhook/paypal',
    };
  }

  /** Active plans a logged-in salon can upgrade to (regardless of publicVisible). */
  async upgradePlans() {
    const plans = await this.prisma.plan.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceMonthlyCents: 'asc' }],
      select: { id: true, name: true, tagline: true, currency: true, priceMonthlyCents: true, priceYearlyCents: true, priceCents: true, featuresJson: true, highlighted: true },
    });
    const [stripeOn, paypalOn] = await Promise.all([this.stripe.isEnabled(), this.paypal.isEnabled()]);
    return plans.map((p) => ({
      id: p.id, name: p.name, tagline: p.tagline, currency: p.currency,
      // Fall back to the legacy priceCents so plans priced before the monthly/
      // yearly fields existed still show a price (instead of $0).
      priceMonthlyCents: p.priceMonthlyCents || p.priceCents,
      priceYearlyCents: p.priceYearlyCents,
      highlighted: p.highlighted,
      features: Array.isArray(p.featuresJson) ? (p.featuresJson as string[]) : [],
      providers: { stripe: stripeOn, paypal: paypalOn },
    }));
  }

  /** Full billing summary for the salon: plan, dates, and manual-access info. */
  async subscriptionStatus(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return null;
    const [tenant, subscription] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { status: true, billingExempt: true, accessUntil: true, plan: { select: { name: true } } },
      }),
      this.prisma.subscription.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        select: { status: true, provider: true, interval: true, currentPeriodStart: true, currentPeriodEnd: true, trialEndsAt: true, createdAt: true },
      }),
    ]);
    return {
      planName: tenant?.plan?.name ?? null,
      tenantStatus: tenant?.status ?? null,
      billingExempt: tenant?.billingExempt ?? false,
      accessUntil: tenant?.accessUntil ?? null,
      subscription, // null when the salon has never paid (manual/free access)
    };
  }

  /**
   * Itemized month-to-date bill so the salon owner always knows exactly what they
   * will pay: fixed fees (plan + AI Hotline add-on) + variable overage (SMS beyond
   * the plan allowance + AI Hotline minutes beyond the included bucket) + a
   * projected month-end total. Always available — never hidden by feature policy.
   */
  /** Platform default prices, from platform_config. Missing stays missing. */
  private async platformRates(market?: string | null, monthStart?: Date, opts?: { ungated?: boolean }) {
    const mk = String(market ?? '').toUpperCase();
    const base = ['sms_overage_cents', 'hotline_overage_cents_per_min', 'chat_overage_cents_per_reply'];
    const keys = [...base, ...(mk ? base.map((k) => `${k}_${mk.toLowerCase()}`) : []), 'usage_rates_from'];
    const rows = await this.prisma.platformConfig
      .findMany({ where: { key: { in: keys } }, select: { key: true, value: true } })
      .catch(() => [] as { key: string; value: string }[]);
    const map: Record<string, string | undefined> = {};
    for (const r of rows) map[r.key] = r.value;
    for (const k of base) if (map[k] === undefined) map[k] = process.env[k.toUpperCase()];
    // rt256: a market's own price wins (an Australian text costs Lumio ~4x a US one).
    if (mk) for (const k of base) { const own = map[`${k}_${mk.toLowerCase()}`]; if (own !== undefined && own !== '') map[k] = own; }
    // rt256: prices apply from a stated month on — salons were never quoted them before,
    // so the months before it are not charged (the Usage screen says "not priced").
    const from = String(map.usage_rates_from ?? '').trim();
    const month = (monthStart ?? new Date()).toISOString().slice(0, 7);
    if (!opts?.ungated && /^\d{4}-\d{2}$/.test(from) && month < from) return cleanPlatformRates({});
    return cleanPlatformRates(map);
  }

  /** rt256: the AI Hotline minutes a plan includes when the salon has no minute bucket of its own. */
  private planIncludedMinutes(planName: string | null | undefined, hotlineLive: boolean): number {
    return hotlineLive && planTierOf(planName) === 'premium' ? 300 : 0;
  }

  /**
   * Bot replies this month, summed across the rows each API process writes.
   *
   * Counted here rather than from the AI-usage monitor on purpose: that store
   * is pruned after sixty days and drops its per-salon dimension when a day
   * gets large. An invoice may never depend on a number that is allowed to be
   * approximate.
   */
  private async chatRepliesThisMonth(tenantId: string, at = new Date()): Promise<number> {
    const month = `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
    const rows = await this.prisma.setting
      .findMany({ where: { tenantId, key: { startsWith: `${CHAT_COUNT_KEY}:${month}` } }, select: { value: true } })
      .catch(() => [] as { value: unknown }[]);
    let total = 0;
    for (const r of rows) {
      const v = (r.value ?? {}) as { total?: unknown };
      const n = Number(v.total);
      if (Number.isFinite(n) && n > 0) total += Math.round(n);
    }
    return total;
  }

  async usageSummary(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return null;
    const [tenant, line, u, , chatPlanRow, chatReplies] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { market: true, subscriptionStatus: true, billingExempt: true, createdAt: true, plan: { select: { name: true, currency: true, priceMonthlyCents: true, priceCents: true, maxSmsPerMonth: true, trialDays: true } } },
      }),
      this.prisma.voiceLine.findUnique({ where: { tenantId }, select: { enabled: true, monthlyCents: true } }),
      this.voice.usage(user),
      // Platform default prices. Until these existed, an SMS overage price
      // lived ONLY on VoiceLine — so a salon without the AI Hotline had no
      // price for an SMS at all, was billed nothing for going over, and was
      // told on its own invoice screen that overage is free. See usage-rates.
      // rt256: read below, once the salon's market is known.
      Promise.resolve(null),
      this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_PLAN_KEY }, select: { value: true } }).catch(() => null),
      this.chatRepliesThisMonth(tenantId).catch(() => 0),
    ]);
    // Texts that never reached anyone this month. Not billed, but the owner
    // asked "which of my SMS actually went out" — the answer belongs next to
    // the count that is billed.
    const smsFailed = await this.prisma.notification.count({
      where: { tenantId, channel: NotificationChannel.SMS, status: NotificationStatus.FAILED, createdAt: { gte: new Date(u.periodStart) } },
    }).catch(() => 0);
    const payment = await this.paymentMethod(tenantId);
    // rt257: the prices are read as they WILL apply, and a month before the start month
    // shows them with a zero charge and "starts on …" — not "not priced yet", which told
    // the salon nothing and made the screen look broken.
    const rates = await this.platformRates((tenant as { market?: string } | null)?.market, undefined, { ungated: true });
    const usageStart = new Date(u.periodStart);
    const notYet = await this.ratesGated(usageStart);
    const startsFrom = notYet ? String((await this.platform.get('usage_rates_from').catch(() => undefined)) ?? '').trim() || null : null;
    const plan = tenant?.plan ?? null;
    const currency = plan?.currency ?? 'USD';
    const baseCents = (plan?.priceMonthlyCents || plan?.priceCents) ?? 0;

    // ---- AI Hotline (voice) ----
    const hotlineEnabled = !!line?.enabled;
    const hotlineMonthlyListCents = hotlineEnabled ? (line?.monthlyCents ?? 0) : 0;
    // rt261: the salon's own free-until month for the AI Hotline (same rule as the invoice).
    const hotlineFrom = await this.hotlineBillingFrom(tenantId);
    const hotlineFree = !!hotlineFrom && usageStart.toISOString().slice(0, 7) < hotlineFrom;
    // rt262: a salon on trial is stopped at its allowance and never billed for usage (as the invoice).
    const onTrial = isOnTrial(tenant as never);
    const hotlineMonthlyCents = notYet || hotlineFree || onTrial ? 0 : hotlineMonthlyListCents;
    const minIncluded = u.includedMinutes > 0 ? u.includedMinutes : this.planIncludedMinutes(plan?.name, hotlineEnabled);
    const minUsed = u.aiMinutes;
    // rt255: the salon's own per-minute price, else the platform default (as for SMS).
    const minLine = usageLine('minutes', minUsed, minIncluded, resolveRate(u.overageCentsPerMin > 0 ? u.overageCentsPerMin : null, rates.minuteCents));
    const minOver = minLine.over; // 0 when no included bucket is set (bundled/unlimited)
    const minRate = minLine.rate.centsPerUnit;
    const minOverageCents = notYet || hotlineFree || onTrial ? 0 : minLine.overageCents;

    // ---- SMS (reconciled with the plan allowance) ----
    // A per-tenant override (VoiceLine.includedSms) wins; otherwise the plan's monthly SMS.
    const smsIncluded = u.includedSms > 0 ? u.includedSms : (plan?.maxSmsPerMonth ?? 0);
    // A VoiceLine rate of 0 means "no VoiceLine row", not "agreed to be free",
    // so it is passed as null and allowed to fall through to the platform
    // default. A real free-of-charge arrangement is set on the plan itself.
    const smsRateInfo = resolveRate(u.overageCentsPerSms > 0 ? u.overageCentsPerSms : null, rates.smsCents);
    // rt256: counted in parts (segments), as the carrier bills and the plan now states.
    const smsLine = usageLine('sms', u.smsSegments ?? u.smsSent, smsIncluded, smsRateInfo);

    // ---- AI Chatbot ----
    // Priced in the MARKET's currency, not the subscription plan's. A shop in
    // Vietnam is quoted in đồng, and đồng has no subunit — so validating its
    // plan against dollar-shaped ceilings would trim 2,690,000₫ down to
    // 100,000₫ and bill a twenty-seventh of what was agreed.
    const chatCurrency = marketOf((tenant as { market?: string } | null)?.market).currency;
    const chatPlan = cleanChatPlan(chatPlanRow?.value, chatCurrency);
    const chatRateInfo = resolveRate(
      chatPlan.active && chatPlan.overageCentsPerReply > 0 ? chatPlan.overageCentsPerReply : null,
      rates.chatReplyCents,
    );
    const chatLine = usageLine('chat', chatReplies, chatPlan.includedReplies, chatPlan.hardCap ? { ...chatRateInfo, billable: false } : chatRateInfo);
    const chatMonthlyCents = chatPlan.active ? chatPlan.monthlyCents : 0;

    // ---- Totals ----
    const fixedCents = baseCents + hotlineMonthlyCents + chatMonthlyCents;
    const smsOverageCents = notYet || onTrial ? 0 : smsLine.overageCents;
    // Same rule as the month-end invoice (chatOverageForMonth): only the platform price waits.
    const chatGated = notYet && chatLine.rate.source === 'platform';
    const chatOverageCents = chatGated || onTrial ? 0 : chatLine.overageCents;
    const overageCents = minOverageCents + smsOverageCents + chatOverageCents;
    const grandTotalCents = fixedCents + overageCents;

    // Straight-line projection of the variable overage to month end.
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dayOfMonth = Math.max(1, now.getDate());
    const projectedOverageCents = Math.round((overageCents / dayOfMonth) * daysInMonth);
    const projectedGrandTotalCents = fixedCents + projectedOverageCents;

    return {
      periodStart: u.periodStart,
      /** The billing month as "YYYY-MM" (UTC months, the platform convention).
       *  The screen used to name the month from periodStart in the SALON's
       *  timezone — 1 Oct 00:00 UTC is 30 Sep in Texas, so an October bill
       *  was headed "September". */
      period: u.periodStart.slice(0, 7),
      /** When these numbers were read. */
      asOf: now.toISOString(),
      currency,
      daysElapsed: dayOfMonth,
      daysInMonth,
      plan: { name: plan?.name ?? null, monthlyCents: baseCents },
      hotline: {
        enabled: hotlineEnabled,
        monthlyCents: hotlineMonthlyCents,
        includedMinutes: minIncluded,
        usedMinutes: minUsed,
        overageMinutes: minOver,
        overageCentsPerMin: minRate,
        overageCents: minOverageCents,
        aiCalls: u.aiCalls,
        /** rt257: what the minutes over would cost once prices start (this month is not charged). */
        wouldBeCents: notYet || hotlineFree ? minLine.overageCents : undefined,
        /** rt261: "YYYY-MM" the Hotline is free until for this salon (null = billed normally). */
        freeUntil: hotlineFree ? hotlineFrom : null,
        /** rt257: the add-on fee that starts with the prices. */
        monthlyListCents: hotlineMonthlyListCents,
      },
      sms: {
        included: smsLine.included,
        used: smsLine.used,
        /** rt256: texts sent (the allowance and overage above count their parts). */
        messages: u.smsSent,
        overage: smsLine.over,
        overageCentsPer: smsLine.rate.centsPerUnit,
        overageCents: smsOverageCents,
        /** Which sentence the screen prints. Never let it improvise one. */
        wording: notYet && smsLine.wording === 'priced' ? 'notYet' : smsLine.wording,
        /** rt257: what the parts over would cost once prices start. */
        wouldBeCents: notYet ? smsLine.overageCents : undefined,
        /** rt257: which texts cost how many parts. */
        byKind: u.smsByKind ?? [],
        /** rt262: on trial — texts stop at the allowance instead of being billed. */
        trialCap: onTrial,
        /** Texts the carrier refused or the provider could not send — not billed. */
        failed: smsFailed,
      },
      /** How this salon pays, and whether month-end charges are taken by themselves. */
      payment,
      chat: {
        enabled: chatPlan.active,
        monthlyCents: chatMonthlyCents,
        included: chatLine.included,
        used: chatLine.used,
        overage: chatLine.over,
        overageCentsPer: chatLine.rate.centsPerUnit,
        overageCents: chatOverageCents,
        wording: chatGated && chatLine.wording === 'priced' ? 'notYet' : chatLine.wording,
        wouldBeCents: chatGated ? chatLine.overageCents : undefined,
        /** The chat line's own currency — see chatCurrency above. */
        currency: chatCurrency,
        /** Which listed tier this is, so the salon sees a name and not a sum. */
        tierId: chatPlan.active ? tierIdOf(chatPlan, (tenant as { market?: string } | null)?.market) : null,
        /** Replies left before overage starts. Null when there is no allowance. */
        remaining: chatPlan.includedReplies > 0 ? Math.max(0, chatPlan.includedReplies - chatLine.used) : null,
      },
      totals: { fixedCents, overageCents, grandTotalCents, projectedGrandTotalCents },
      /** rt257: "YYYY-MM" the overage prices start from when THIS month is before it; else null. */
      usageStartsFrom: startsFrom,
    };
  }

  /**
   * The chatbot's overage for ONE month, priced exactly as the Usage screen
   * prices it — so the invoice built from this and the screen the owner read
   * all month agree to the cent. Used by invoices.service at month end.
   */
  /**
   * rt255 — the SMS and AI-Hotline overage of one month, priced exactly as the
   * salon's Usage screen prices it (the salon's own rate, else the platform
   * default). The month-end invoice used to read only the AI Hotline line's
   * per-SMS rate, so a salon without a Hotline line — almost all of them —
   * saw "515 over plan" on screen and was invoiced nothing.
   */
  async smsAndMinutesOverageForMonth(tenantId: string, monthStart: Date): Promise<{
    currency: string;
    sms: { included: number; used: number; messages: number; over: number; centsPer: number; overageCents: number; source: string };
    minutes: { included: number; used: number; over: number; centsPer: number; overageCents: number; source: string };
    /** rt256: the AI Hotline add-on's monthly fee for that month (0 when none, or before prices applied). */
    hotlineMonthlyCents: number;
  }> {
    const [tenant, u, line] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true, plan: { select: { name: true, currency: true, maxSmsPerMonth: true } } } }).catch(() => null) as Promise<{ market?: string | null; plan?: { name: string; currency: string; maxSmsPerMonth: number | null } | null } | null>,
      this.voice.usageForMonth(tenantId, monthStart),
      this.prisma.voiceLine.findUnique({ where: { tenantId }, select: { enabled: true, monthlyCents: true } }).catch(() => null),
    ]);
    const rates = await this.platformRates(tenant?.market, monthStart);
    // Before the month prices apply from, nothing is charged — a salon's own agreed price included.
    const priced = !(await this.ratesGated(monthStart));
    const smsIncluded = u.includedSms > 0 ? u.includedSms : (tenant?.plan?.maxSmsPerMonth ?? 0);
    const sms = usageLine('sms', u.smsSegments ?? u.smsSent, smsIncluded, resolveRate(u.overageCentsPerSms > 0 && priced ? u.overageCentsPerSms : null, rates.smsCents));
    const live = !!line?.enabled;
    const minIncluded = u.includedMinutes > 0 ? u.includedMinutes : this.planIncludedMinutes(tenant?.plan?.name, live);
    const min = usageLine('minutes', u.aiMinutes, minIncluded, resolveRate(u.overageCentsPerMin > 0 && priced ? u.overageCentsPerMin : null, rates.minuteCents));
    // rt261: a salon whose AI Hotline is free until a stated month pays neither minutes nor the add-on before it.
    const hotlineFree = await this.hotlineFreeIn(tenantId, monthStart);
    return {
      currency: tenant?.plan?.currency ?? 'USD',
      sms: { included: sms.included, used: sms.used, messages: u.smsSent, over: sms.over, centsPer: sms.rate.centsPerUnit, overageCents: sms.overageCents, source: sms.rate.source },
      minutes: { included: min.included, used: min.used, over: min.over, centsPer: min.rate.centsPerUnit, overageCents: hotlineFree ? 0 : min.overageCents, source: min.rate.source },
      hotlineMonthlyCents: live && priced && !hotlineFree ? Math.max(0, line?.monthlyCents ?? 0) : 0,
    };
  }

  /** rt261: "YYYY-MM" this salon's AI Hotline starts being billed from (Super Admin; null = no grace). */
  async hotlineBillingFrom(tenantId: string): Promise<string | null> {
    let row: { value: unknown } | null = null;
    try { row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: HOTLINE_FROM_KEY } } }); } catch { row = null; }
    const v = typeof row?.value === 'string' ? row.value : (row?.value as { from?: string } | null)?.from;
    return typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) ? v : null;
  }

  private async hotlineFreeIn(tenantId: string, monthStart: Date): Promise<boolean> {
    const from = await this.hotlineBillingFrom(tenantId);
    return !!from && monthStart.toISOString().slice(0, 7) < from;
  }

  /** rt261 — Super Admin: this salon's AI Hotline is free until `from` ("YYYY-MM"); null clears it. */
  async setHotlineBillingFrom(actorId: string | null, tenantId: string, from: unknown) {
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } });
    if (!t) throw new NotFoundException('Tenant not found');
    if (from === null || from === '' || from === undefined) {
      await this.prisma.setting.deleteMany({ where: { tenantId, key: HOTLINE_FROM_KEY } });
    } else {
      if (typeof from !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(from.trim())) throw new BadRequestException('from must be YYYY-MM');
      await this.prisma.setting.upsert({
        where: { tenantId_key: { tenantId, key: HOTLINE_FROM_KEY } },
        create: { tenantId, key: HOTLINE_FROM_KEY, value: { from: from.trim() } as never },
        update: { value: { from: from.trim() } as never },
      });
    }
    await this.audit.log({ tenantId, userId: actorId, action: 'billing.hotline_billing_from', resourceType: 'tenant', resourceId: tenantId, metadata: { from: from ?? null } as never });
    return { tenantId, from: await this.hotlineBillingFrom(tenantId) };
  }

  /**
   * rt261 — Super Admin: every salon's fees for one month, line by line — what
   * the month-end invoice will carry (or carried). Uses the SAME functions the
   * invoice uses, so this table, the salon's own screen and the bill agree.
   * Platform staff only; each row is computed for its own tenant id.
   */
  async usageFeesReport(monthRaw?: string) {
    const now = new Date();
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(monthRaw ?? '')) ? String(monthRaw) : now.toISOString().slice(0, 7);
    const [y, m] = month.split('-').map(Number);
    const monthStart = new Date(Date.UTC(y, m - 1, 1));
    const tenants = await this.prisma.tenant.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, slug: true, market: true, billingExempt: true, subscriptionStatus: true, createdAt: true, plan: { select: { name: true, priceMonthlyCents: true, priceCents: true, currency: true, trialDays: true } } },
      orderBy: { name: 'asc' },
    }) as unknown as { id: string; name: string; slug: string; market: string | null; billingExempt: boolean; subscriptionStatus: string; createdAt: Date; plan: { name: string; priceMonthlyCents: number | null; priceCents: number | null; currency: string; trialDays?: number | null } | null }[];
    const monthEnd = new Date(Date.UTC(y, m, 0));
    const gated = await this.ratesGated(monthStart);
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < tenants.length; i += 10) {
      const batch = tenants.slice(i, i + 10);
      rows.push(...await Promise.all(batch.map(async (t) => {
        const [u, chat, hFrom, inv, sub] = await Promise.all([
          this.smsAndMinutesOverageForMonth(t.id, monthStart).catch(() => null),
          this.chatOverageForMonth(t.id, monthStart).catch(() => null),
          this.hotlineBillingFrom(t.id),
          this.prisma.invoice.findFirst({ where: { tenantId: t.id, type: 'OVERAGE' as never, periodStart: monthStart }, select: { number: true, status: true, totalCents: true } }).catch(() => null),
          this.prisma.subscription.findFirst({ where: { tenantId: t.id, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] } }, orderBy: { createdAt: 'desc' }, select: { provider: true } }).catch(() => null),
        ]);
        const card = await this.card.current(t.id).catch(() => null);
        const chatCents = chat && u && chat.currency.toUpperCase() === u.currency.toUpperCase() ? chat.overageCents : 0;
        // rt262: a trial salon is stopped at its allowance and never billed for usage (as the invoice).
        const trial = isOnTrial(t, monthEnd < now ? monthEnd : now);
        const usageCents = u && !trial ? u.sms.overageCents + u.minutes.overageCents + chatCents + u.hotlineMonthlyCents : 0;
        const planCents = t.plan ? (t.plan.priceMonthlyCents || t.plan.priceCents || 0) : 0;
        const note = t.billingExempt ? 'exempt' : !u ? 'error' : gated ? 'not_yet' : trial ? 'trial' : null;
        return {
          tenantId: t.id, name: t.name, slug: t.slug, market: t.market ?? 'US',
          plan: t.plan?.name ?? null, planCents: t.billingExempt ? 0 : planCents, currency: u?.currency ?? t.plan?.currency ?? 'USD',
          status: t.subscriptionStatus, exempt: !!t.billingExempt,
          sms: u ? { texts: u.sms.messages, parts: u.sms.used, included: u.sms.included, over: u.sms.over, centsPer: u.sms.centsPer, cents: u.sms.overageCents } : null,
          hotline: u ? { minutes: u.minutes.used, included: u.minutes.included, over: u.minutes.over, centsPer: u.minutes.centsPer, cents: u.minutes.overageCents, addOnCents: u.hotlineMonthlyCents, freeUntil: hFrom } : null,
          chat: chat ? { replies: chat.used, included: chat.included, over: chat.over, centsPer: chat.centsPer, cents: chatCents, planActive: chat.tierId !== null } : null,
          usageCents: t.billingExempt ? 0 : usageCents,
          totalCents: t.billingExempt || trial ? 0 : planCents + usageCents,
          pays: card ? 'card' : sub?.provider ? String(sub.provider).toLowerCase() : 'none',
          invoice: inv ? { number: inv.number, status: String(inv.status), totalCents: inv.totalCents } : null,
          note,
        };
      })));
    }
    const sum = (k: 'usageCents' | 'totalCents') => rows.reduce((n, r) => n + (Number(r[k]) || 0), 0);
    return { month, gatedUntil: gated ? (await this.platform.get('usage_rates_from').catch(() => null)) : null, rows, totals: { usageCents: sum('usageCents'), totalCents: sum('totalCents') } };
  }

  /** rt256: true when the month is before the month prices apply from. */
  private async ratesGated(monthStart: Date): Promise<boolean> {
    const from = String((await this.platform.get('usage_rates_from').catch(() => undefined)) ?? '').trim();
    return /^\d{4}-\d{2}$/.test(from) && monthStart.toISOString().slice(0, 7) < from;
  }

  /** rt255 — Super Admin: the platform's default overage prices (cents; null = not priced yet). */
  async usageRatesView() {
    const g = async (k: string) => { const v = await this.platform.get(k).catch(() => undefined); const n = v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : null; };
    return {
      smsCents: await g('sms_overage_cents'),
      smsCentsAu: await g('sms_overage_cents_au'),
      minuteCents: await g('hotline_overage_cents_per_min'),
      chatReplyCents: await g('chat_overage_cents_per_reply'),
      from: (await this.platform.get('usage_rates_from').catch(() => undefined)) ?? null,
    };
  }

  /** rt255 — Super Admin: set the default overage prices. A salon's own agreed price still wins. */
  async saveUsageRates(userId: string | null, dto: { smsCents?: unknown; smsCentsAu?: unknown; minuteCents?: unknown; chatReplyCents?: unknown; from?: unknown }) {
    const clean = (v: unknown, max: number): string | undefined => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > max) throw new BadRequestException('Đơn giá không hợp lệ.');
      return String(Math.round(n));
    };
    const from = typeof dto.from === 'string' && /^\d{4}-\d{2}$/.test(dto.from.trim()) ? dto.from.trim() : undefined;
    const updates = {
      usage_rates_from: from,
      sms_overage_cents_au: clean(dto.smsCentsAu, 100),
      sms_overage_cents: clean(dto.smsCents, 100),
      hotline_overage_cents_per_min: clean(dto.minuteCents, 500),
      chat_overage_cents_per_reply: clean(dto.chatReplyCents, 100),
    };
    await this.platform.setMany(updates);
    await this.audit.log({ tenantId: null, userId, action: 'billing.usage_rates_updated', resourceType: 'platform_config', resourceId: 'usage_rates', metadata: updates as never }).catch(() => undefined);
    return this.usageRatesView();
  }

  async chatOverageForMonth(tenantId: string, monthStart: Date): Promise<{ used: number; included: number; over: number; centsPer: number; overageCents: number; currency: string; tierId: string | null; active?: boolean; hardCap?: boolean }> {
    const [tenant, rates, chatPlanRow, used] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true } }).catch(() => null),
      this.platformRates(null, monthStart),
      this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_PLAN_KEY }, select: { value: true } }).catch(() => null),
      this.chatRepliesThisMonth(tenantId, monthStart).catch(() => 0),
    ]);
    const currency = marketOf((tenant as { market?: string } | null)?.market).currency;
    const plan = cleanChatPlan(chatPlanRow?.value, currency);
    const rate = resolveRate(plan.active && plan.overageCentsPerReply > 0 ? plan.overageCentsPerReply : null, rates.chatReplyCents);
    const line = usageLine('chat', used, plan.includedReplies, plan.hardCap ? { ...rate, billable: false } : rate);
    return {
      used: line.used, included: line.included, over: line.over, centsPer: line.rate.centsPerUnit,
      overageCents: plan.active ? line.overageCents : 0, currency,
      tierId: plan.active ? tierIdOf(plan, (tenant as { market?: string } | null)?.market) : null,
      // rt264: what the usage gate needs to know about the line.
      active: plan.active, hardCap: plan.hardCap,
    };
  }

  /**
   * The salon's payment arrangement, in one object the screen can print:
   * which gateway, whether it is alive, when the next plan charge falls, and
   * whether month-end usage charges are taken automatically. With PayPal the
   * card lives at PayPal (never here); usage charges are added to the
   * subscription's outstanding balance and captured (invoices.service).
   */
  async paymentMethod(tenantId: string): Promise<{
    provider: 'stripe' | 'paypal' | null; status: SubscriptionStatus | null; interval: 'month' | 'year' | null;
    nextChargeAt: string | null; autoPlan: boolean; autoUsage: boolean; billingExempt: boolean;
    manageUrl: string | null; gateways: { stripe: boolean; paypal: boolean };
    /** The card saved in Lumio's own page, when there is one (card-on-file.service). */
    card: { provider: Gateway | null; label: string; brand: string | null; last4: string | null; expMonth: number | null; expYear: number | null; status: string; lastError: string | null } | null;
  }> {
    const [tenant, sub] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { billingExempt: true } }).catch(() => null),
      this.prisma.subscription.findFirst({
        where: { tenantId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] } },
        orderBy: { createdAt: 'desc' },
        select: { provider: true, status: true, interval: true, currentPeriodEnd: true, externalReference: true },
      }).catch(() => null),
    ]);
    const card = await this.card.current(tenantId);
    if (card && card.status !== 'removed') {
      const g = gatewayOf(card.provider);
      return {
        provider: g,
        status: card.status === 'failed' ? SubscriptionStatus.PAST_DUE : SubscriptionStatus.ACTIVE,
        interval: 'month',
        nextChargeAt: (await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { accessUntil: true } }).catch(() => null) as { accessUntil?: Date | null } | null)?.accessUntil?.toISOString() ?? null,
        autoPlan: true,
        autoUsage: true,
        billingExempt: tenant?.billingExempt ?? false,
        manageUrl: null,
        gateways: await this.gatewaysEnabled(),
        card: { provider: g, label: cardLabel(card), brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear, status: card.status, lastError: card.lastError },
      };
    }
    const provider = gatewayOf(sub?.provider);
    const live = !!sub && sub.status !== SubscriptionStatus.PAST_DUE;
    return {
      card: null,
      provider,
      status: sub?.status ?? null,
      interval: sub ? (sub.interval === BillingInterval.YEARLY ? 'year' : 'month') : null,
      nextChargeAt: sub?.currentPeriodEnd?.toISOString() ?? null,
      autoPlan: live && !!provider,
      // One rule for every gateway — gateway-choice.ts.
      autoUsage: canAutoCharge(sub ? { provider: (sub as { provider?: string | null }).provider ?? null, status: sub.status, externalReference: sub.externalReference, externalCustomerId: (sub as { externalCustomerId?: string | null }).externalCustomerId ?? null } : null),
      billingExempt: tenant?.billingExempt ?? false,
      // Where the salon changes its card: PayPal's own autopay page, or a
      // Stripe portal link the screen asks for (POST billing/portal).
      manageUrl: manageCardUrl(provider),
      // Which gateways a NEW subscription could go to, so the Plan tab can
      // say "card (Stripe)" or "PayPal" before the salon clicks.
      gateways: await this.gatewaysEnabled(),
    };
  }

  /** Which gateways are configured on the platform right now. */
  async gatewaysEnabled(): Promise<{ stripe: boolean; paypal: boolean }> {
    const [stripe, paypal] = await Promise.all([this.stripe.isEnabled().catch(() => false), this.paypal.isEnabled().catch(() => false)]);
    return { stripe, paypal };
  }

  /**
   * Take an amount from whatever gateway holds this salon's card. The one
   * entry point the month-end invoice uses; adding a gateway means adding a
   * branch here, nothing elsewhere.
   */
  async chargeOnFile(tenantId: string, params: { amountCents: number; currency: string; description: string; invoiceId: string }): Promise<{ provider: Gateway; ref: string } | { provider: null; reason: 'no_method' | 'not_enabled' }> {
    // The card the salon saved here wins over any gateway subscription.
    const viaCard = await this.card.charge(tenantId, params);
    if (viaCard) return viaCard;
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
      orderBy: { createdAt: 'desc' },
      select: { provider: true, status: true, externalReference: true, externalCustomerId: true },
    });
    const facts = sub ? { provider: (sub as { provider?: string | null }).provider ?? null, status: sub.status, externalReference: sub.externalReference, externalCustomerId: (sub as { externalCustomerId?: string | null }).externalCustomerId ?? null } : null;
    if (!canAutoCharge(facts)) return { provider: null, reason: 'no_method' };
    const g = gatewayOf(facts!.provider)!;
    const enabled = await this.gatewaysEnabled();
    if (!enabled[g]) return { provider: null, reason: 'not_enabled' };
    if (g === 'paypal') {
      const r = await this.paypal.chargeOutstanding({ subscriptionId: facts!.externalReference!, amountCents: params.amountCents, currency: params.currency, note: params.description });
      return { provider: 'paypal', ref: r.captureId };
    }
    const r = await this.stripe.chargeCustomer({ customerId: facts!.externalCustomerId!, amountCents: params.amountCents, currency: params.currency, description: params.description, metadata: { invoiceId: params.invoiceId, tenantId } });
    return { provider: 'stripe', ref: r.paymentIntentId };
  }

  /**
   * A salon whose NEW subscription just went live must not keep paying an
   * old one at another gateway (PayPal → Stripe, or the reverse). Cancels
   * every other live subscription of the same salon at its gateway and marks
   * the rows. Best-effort per row; the new subscription is never touched.
   */
  private async retireOtherSubscriptions(tenantId: string, keepRef: string): Promise<void> {
    type Row = { id: string; provider: string | null; status: SubscriptionStatus; externalReference: string | null };
    const rows: Row[] = await this.prisma.subscription.findMany({ where: { tenantId }, select: { id: true, provider: true, status: true, externalReference: true } })
      .then((r) => r as unknown as Row[], () => [] as Row[]);
    for (const r of subscriptionsToRetire(rows, keepRef)) {
      try {
        const g = gatewayOf(r.provider);
        if (g === 'paypal') await this.paypal.cancelSubscription(r.externalReference!);
        else if (g === 'stripe') await this.stripe.cancelSubscription(r.externalReference!);
        await this.prisma.subscription.update({ where: { id: r.id }, data: { status: SubscriptionStatus.CANCELLED, cancelledAt: new Date() } });
        await this.audit.log({ tenantId, userId: null, action: 'subscription.retired', resourceType: 'subscription', resourceId: r.externalReference!, metadata: { provider: r.provider, replacedBy: keepRef } });
        this.logger.log(`Retired ${r.provider} subscription ${r.externalReference} of ${tenantId} — replaced by ${keepRef}`);
      } catch (e) {
        this.logger.warn(`Could not retire ${r.provider} subscription ${r.externalReference} of ${tenantId}: ${(e as Error).message}`);
      }
    }
  }

  /**
   * The last six completed months plus this one, one row each: what was
   * used, what was sent and what failed, and the invoice that month produced
   * (or none, when usage stayed inside the plan). Read from the same rows the
   * invoices are built from, so this table and the invoice never disagree.
   */
  async usageHistory(user: AuthenticatedUser, months = 6) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return null;
    const now = new Date();
    const n = Math.min(24, Math.max(1, Math.floor(months)));
    const starts: Date[] = [];
    for (let i = 0; i <= n; i++) starts.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)));
    const invoices = await this.prisma.invoice.findMany({
      where: { tenantId, periodStart: { in: starts } },
      select: { number: true, type: true, status: true, totalCents: true, currency: true, periodStart: true, paidAt: true, provider: true, token: true, dueDate: true },
    }).catch(() => [] as { number: string; type: string; status: string; totalCents: number; currency: string; periodStart: Date | null; paidAt: Date | null; provider: string | null; token: string; dueDate: Date | null }[]);
    // rt263: the money, month by month — computed by the very functions the month-end
    // invoice uses (smsAndMinutesOverageForMonth, chatOverageForMonth), so the salon reads
    // exactly what it is (or will be) billed. This salon's own rows only.
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { billingExempt: true, subscriptionStatus: true, createdAt: true, plan: { select: { name: true, priceMonthlyCents: true, priceCents: true, currency: true, trialDays: true } } } as never,
    }).catch(() => null) as { billingExempt?: boolean; subscriptionStatus?: string; createdAt?: Date; plan?: { name: string; priceMonthlyCents: number | null; priceCents: number | null; currency: string; trialDays?: number | null } | null } | null;
    const exempt = !!t?.billingExempt;
    const planCents = exempt ? 0 : (t?.plan?.priceMonthlyCents || t?.plan?.priceCents || 0);
    const hotlineFrom = await this.hotlineBillingFrom(tenantId);
    const rows = [];
    for (const start of starts) {
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      const window = { gte: start, lt: end };
      const [u, failed, chat, bill, chatBill, gated] = await Promise.all([
        this.voice.usageForMonth(tenantId, start),
        this.prisma.notification.count({ where: { tenantId, channel: NotificationChannel.SMS, status: NotificationStatus.FAILED, createdAt: window } }).catch(() => 0),
        this.chatRepliesThisMonth(tenantId, start).catch(() => 0),
        this.smsAndMinutesOverageForMonth(tenantId, start).catch(() => null),
        this.chatOverageForMonth(tenantId, start).catch(() => null),
        this.ratesGated(start).catch(() => false),
      ]);
      const month = start.toISOString().slice(0, 7);
      // rt263b: on trial in THAT month (judged at its last day, or now for this month).
      const mEnd = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
      const trial = isOnTrial(t, mEnd < now ? mEnd : now);
      const free = exempt || trial;
      const chatCents = bill && chatBill && chatBill.currency.toUpperCase() === bill.currency.toUpperCase() && !free ? chatBill.overageCents : 0;
      const smsCents = bill && !free ? bill.sms.overageCents : 0;
      const minCents = bill && !free ? bill.minutes.overageCents : 0;
      const addOnCents = bill && !free ? bill.hotlineMonthlyCents : 0;
      const usageCents = smsCents + minCents + addOnCents + chatCents;
      const fees = bill ? {
        currency: bill.currency,
        plan: t?.plan?.name ?? null,
        planCents,
        sms: { texts: bill.sms.messages, parts: bill.sms.used, included: bill.sms.included, over: bill.sms.over, centsPer: bill.sms.centsPer, cents: smsCents },
        minutes: { used: bill.minutes.used, included: bill.minutes.included, over: bill.minutes.over, centsPer: bill.minutes.centsPer, cents: minCents },
        addOnCents,
        chat: chatBill ? { replies: chatBill.used, included: chatBill.included, over: chatBill.over, centsPer: chatBill.centsPer, cents: chatCents, planActive: chatBill.tierId !== null } : null,
        usageCents,
        totalCents: planCents + usageCents,
        note: exempt ? 'exempt' : trial ? 'trial' : gated ? 'not_yet' : hotlineFrom && month < hotlineFrom ? 'hotline_free' : null,
      } : null;
      rows.push({
        fees,
        month,
        current: start.getTime() === starts[0].getTime(),
        smsSent: u.smsSent,
        smsFailed: failed,
        aiMinutes: u.aiMinutes,
        aiCalls: u.aiCalls,
        chatReplies: chat,
        invoices: invoices
          .filter((i) => i.periodStart && i.periodStart.getTime() === start.getTime())
          .map((i) => ({ number: i.number, type: i.type, status: i.status, totalCents: i.totalCents, currency: i.currency, paidAt: i.paidAt?.toISOString() ?? null, provider: i.provider, token: i.token, dueDate: i.dueDate?.toISOString() ?? null })),
      });
    }
    return { asOf: now.toISOString(), months: rows };
  }

  /**
   * Every SMS of one month, newest first, with what became of it — so "the
   * customer says she never got the text" has a row to look at. The salon's
   * own rows only (tenantId in the where), capped at 300.
   */
  async smsLog(user: AuthenticatedUser, month?: string) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) return null;
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '') ? month! : new Date().toISOString().slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    const start = new Date(Date.UTC(y, mo - 1, 1));
    const end = new Date(Date.UTC(y, mo, 1));
    const rows = await this.prisma.notification.findMany({
      where: { tenantId, channel: NotificationChannel.SMS, createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { id: true, recipient: true, status: true, provider: true, error: true, body: true, createdAt: true, sentAt: true, deliveredAt: true, relatedType: true, relatedId: true },
    }).catch(() => [] as { id: string; recipient: string; status: NotificationStatus; provider: string; error: string | null; body: string; createdAt: Date; sentAt: Date | null; deliveredAt: Date | null; relatedType: string | null; relatedId: string | null }[]);
    const counts = { sent: 0, delivered: 0, failed: 0, pending: 0 };
    for (const r of rows) {
      if (r.status === NotificationStatus.FAILED) counts.failed++;
      else if (r.status === NotificationStatus.PENDING) counts.pending++;
      else { counts.sent++; if (r.deliveredAt) counts.delivered++; }
    }
    return {
      month: m,
      counts,
      rows: rows.map((r) => ({
        id: r.id, to: r.recipient, status: r.status, provider: r.provider, error: r.error,
        preview: (r.body ?? '').replace(/\s+/g, ' ').slice(0, 90),
        at: r.createdAt.toISOString(), sentAt: r.sentAt?.toISOString() ?? null, deliveredAt: r.deliveredAt?.toISOString() ?? null,
        relatedType: r.relatedType, relatedId: r.relatedId,
      })),
    };
  }

  // ---- the chatbot plan, set by the agency, watched by the salon ----------

  /**
   * What the agency may sell, per market.
   *
   * Returned whole rather than filtered to one market, because the Super Admin
   * screen shows one salon at a time but the person using it is pricing a
   * portfolio and wants to see what the other markets pay.
   */
  chatTiers() {
    return {
      markets: Object.keys(CHAT_TIERS_BY_MARKET).map((m) => ({
        market: m,
        costPerReply: apiCostPerReply(tiersFor(m)[0].currency),
        tiers: tiersFor(m).map((t) => ({
          id: t.id, vi: t.vi, en: t.en, currency: t.currency,
          monthlyCents: t.plan.monthlyCents,
          includedReplies: t.plan.includedReplies,
          overageCentsPerReply: t.plan.overageCentsPerReply,
        })),
      })),
    };
  }

  /**
   * One salon's chat plan, with the numbers needed to judge it.
   *
   * The margin is computed at the salon's CURRENT volume rather than at the
   * allowance, because that is the question actually being asked: not "is this
   * tier profitable in theory" but "is this client, this month, worth what we
   * are charging". A tier that looks fine at its allowance can be thin at
   * three times it.
   */
  async chatPlanOf(tenantId: string) {
    const [tenant, row, replies] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, market: true } }),
      this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_PLAN_KEY }, select: { value: true } }).catch(() => null),
      this.chatRepliesThisMonth(tenantId).catch(() => 0),
    ]);
    if (!tenant) throw new BadRequestException('Tenant not found');
    const market = String(tenant.market ?? 'US').toUpperCase();
    const currency = marketOf(market).currency;
    const plan = cleanChatPlan(row?.value, currency);
    const bill = billFor(replies, plan, currency);
    return {
      tenantId, tenantName: tenant.name, market, currency,
      costPerReply: apiCostPerReply(currency),
      plan,
      tierId: plan.active ? tierIdOf(plan, market) : null,
      tiers: this.chatTiers().markets.find((m) => m.market === market)?.tiers ?? [],
      repliesThisMonth: replies,
      bill,
      /** 0-1 at the volume this salon is actually running. */
      margin: plan.active ? marginOf(replies, plan, currency) : 0,
    };
  }

  /**
   * Set it. Whatever arrives is validated against the market's own ceilings
   * before it is stored, so a screen that sends dollars for a Vietnamese shop
   * writes a trimmed number rather than a wrong bill — and the caller is told
   * what was actually saved, not what it sent.
   */
  async saveChatPlan(tenantId: string, dto: Partial<ChatPlan>, user: AuthenticatedUser) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { market: true } });
    if (!tenant) throw new BadRequestException('Tenant not found');
    const currency = marketOf(tenant.market).currency;
    const plan = cleanChatPlan(dto, currency);
    const existing = await this.prisma.setting.findFirst({ where: { tenantId, key: CHAT_PLAN_KEY }, select: { id: true } });
    if (existing?.id) {
      await this.prisma.setting.update({ where: { id: existing.id }, data: { value: plan as never } });
    } else {
      await this.prisma.setting.create({ data: { tenantId, key: CHAT_PLAN_KEY, value: plan as never } });
    }
    // Money changing hands leaves a trace. Who turned a client's chatbot into
    // a billed service, and on what terms, is exactly the question asked six
    // months later when the invoice is disputed.
    await this.audit.log({
      tenantId, userId: user?.userId ?? null,
      action: 'chat_plan.save', resourceType: 'tenant', resourceId: tenantId,
      metadata: { ...plan, currency },
    }).catch(() => undefined);
    return this.chatPlanOf(tenantId);
  }

  /** Super Admin: actually call Stripe/PayPal to confirm the keys work. */
  async testGateways() {
    const result: { stripe: string; paypal: string } = { stripe: 'not configured', paypal: 'not configured' };
    if (await this.stripe.isEnabled()) {
      try { await this.stripe.ping(); result.stripe = 'ok'; } catch (e) { result.stripe = e instanceof Error ? e.message : 'failed'; }
    }
    if (await this.paypal.isEnabled()) {
      try { await this.paypal.ping(); result.paypal = 'ok'; } catch (e) { result.paypal = e instanceof Error ? e.message : 'failed'; }
    }
    return result;
  }

  /** Super Admin: save gateway keys (blank fields are left unchanged). */
  async saveGateways(dto: Record<string, string | undefined>) {
    await this.platform.setMany({
      stripe_secret_key: dto.stripeSecretKey,
      stripe_webhook_secret: dto.stripeWebhookSecret,
      stripe_publishable_key: dto.stripePublishableKey,
      paypal_client_id: dto.paypalClientId,
      paypal_secret: dto.paypalSecret,
      paypal_webhook_id: dto.paypalWebhookId,
      paypal_env: dto.paypalEnv,
      app_url: dto.appUrl,
      brevo_api_key: dto.brevoApiKey,
      brevo_sender_email: dto.brevoSenderEmail,
      brevo_sender_name: dto.brevoSenderName,
      reply_to: dto.replyTo,
      storage_ftp_host: dto.storageFtpHost,
      storage_ftp_port: dto.storageFtpPort,
      storage_ftp_user: dto.storageFtpUser,
      storage_ftp_pass: dto.storageFtpPass,   // blank => setMany leaves it unchanged
      storage_ftp_secure: dto.storageFtpSecure,
      storage_ftp_base_path: dto.storageFtpBasePath,
      storage_public_base: dto.storagePublicBase,
      // The Google OAuth client the Drive archive signs in with. Optional here:
      // when blank, the service falls back to the GOOGLE_/GBP_ env vars the
      // Business Profile connection already uses.
      google_client_id: dto.googleClientId,
      google_client_secret: dto.googleClientSecret,
      inbound_domain: dto.inboundDomain,
      inbound_forward_to: dto.inboundForwardTo,
      // Generated once, never shown again in full — it is the only thing guarding
      // an endpoint that can mark contacts as replied.
      inbound_token: dto.inboundDomain && !(await this.platform.get('inbound_token'))
        ? randomUUID().replace(/-/g, '')
        : undefined,
    });
    return this.gatewayStatus();
  }

  private appUrl(): string {
    return (this.config.get<string>('APP_URL') ?? 'https://lumiobooking.com').replace(/\/$/, '');
  }

  /** Public: plans shown on the marketing/pricing page. */
  async publicPlans() {
    const plans = await this.prisma.plan.findMany({
      where: { publicVisible: true, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceMonthlyCents: 'asc' }],
      select: {
        id: true, name: true, tagline: true, description: true, currency: true,
        priceMonthlyCents: true, priceYearlyCents: true, priceCents: true, trialDays: true,
        featuresJson: true, highlighted: true,
        maxStaff: true, maxBookingsPerMonth: true, posEnabled: true,
        onlinePaymentEnabled: true, multiLocationEnabled: true,
      },
    });
    // A provider is usable whenever its keys are configured (no per-plan IDs).
    const [stripeOn, paypalOn] = await Promise.all([this.stripe.isEnabled(), this.paypal.isEnabled()]);
    return plans.map((p) => ({
      ...p,
      priceMonthlyCents: p.priceMonthlyCents || p.priceCents, // fall back to legacy price
      priceCents: undefined,
      features: Array.isArray(p.featuresJson) ? (p.featuresJson as string[]) : [],
      featuresJson: undefined,
      providers: { stripe: stripeOn, paypal: paypalOn },
    }));
  }

  /**
   * Self-serve signup: create a PENDING tenant + its SALON_ADMIN user, then
   * hand back the provider checkout URL. The tenant is only ACTIVATED by the
   * payment webhook — so an abandoned checkout never yields a usable account.
   */
  async signup(dto: SignupInput): Promise<{ checkoutUrl: string; tenantId: string }> {
    const email = dto.email.trim().toLowerCase();
    if (!email || !dto.password || dto.password.length < 8) {
      throw new BadRequestException('A valid email and a password of at least 8 characters are required');
    }
    if (!dto.salonName?.trim()) throw new BadRequestException('Salon name is required');

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new BadRequestException('An account with this email already exists. Please sign in instead.');

    const plan = await this.prisma.plan.findFirst({ where: { id: dto.planId, publicVisible: true, isActive: true } });
    if (!plan) throw new BadRequestException('Plan not found');

    const interval: BillingInterval = dto.interval === 'year' ? BillingInterval.YEARLY : BillingInterval.MONTHLY;

    // Build a unique slug for the salon.
    const taken = await this.prisma.tenant.findMany({ select: { slug: true } });
    const slug = uniqueSlug(dto.salonName, new Set(taken.map((t) => t.slug)));

    // Create tenant (PENDING) + admin user in one transaction.
    const tenant = await this.prisma.$transaction(async (tx) => {
      const t = await tx.tenant.create({
        data: {
          name: dto.salonName.trim(),
          slug,
          status: TenantStatus.PENDING,
          planId: plan.id,
          subscriptionStatus: SubscriptionStatus.TRIALING,
          contactEmail: email,
          ...(dto.timezone ? { timezone: dto.timezone } : {}),
        },
      });
      await tx.user.create({
        data: {
          tenantId: t.id,
          role: 'SALON_ADMIN',
          email,
          passwordHash: await hashSecret(dto.password),
          firstName: dto.firstName?.trim() || null,
          lastName: dto.lastName?.trim() || null,
        },
      });
      return t;
    });

    await this.audit.log({ tenantId: tenant.id, userId: null, action: 'tenant.signup', resourceType: 'tenant', resourceId: tenant.id, metadata: { planId: plan.id, interval, provider: dto.provider } });

    const success = `${this.appUrl()}/welcome?provider=${dto.provider}`;
    const cancel = `${this.appUrl()}/signup?plan=${plan.id}&interval=${dto.interval}&canceled=1`;
    const meta = { tenantId: tenant.id, planId: plan.id, interval };
    const isYearly = interval === BillingInterval.YEARLY;
    const amountCents = isYearly ? plan.priceYearlyCents : (plan.priceMonthlyCents || plan.priceCents);
    if (!amountCents || amountCents <= 0) throw new BadRequestException(`This plan has no ${isYearly ? 'yearly' : 'monthly'} price set`);

    if (dto.provider === 'paypal') {
      if (!(await this.paypal.isEnabled())) throw new BadRequestException('PayPal is not configured');
      // Reuse the cached billing plan if present; otherwise auto-create + persist it.
      let planRef = isYearly ? plan.paypalPlanYearlyId : plan.paypalPlanMonthlyId;
      if (!planRef) {
        planRef = await this.paypal.createPlan({ name: plan.name, amountCents, currency: plan.currency, interval: dto.interval });
        await this.prisma.plan.update({
          where: { id: plan.id },
          data: isYearly ? { paypalPlanYearlyId: planRef } : { paypalPlanMonthlyId: planRef },
        });
      }
      const { url } = await this.paypal.createSubscription({
        planId: planRef, tenantId: tenant.id, email, brandName: 'Lumio Booking',
        returnUrl: success, cancelUrl: cancel,
      });
      return { checkoutUrl: url, tenantId: tenant.id };
    }

    // Default: Stripe — inline price from the plan amount (no pre-created price).
    if (!(await this.stripe.isEnabled())) throw new BadRequestException('Card payment is not configured');
    const { url } = await this.stripe.createCheckoutSession({
      amountCents, currency: plan.currency, interval: dto.interval,
      productName: `${plan.name} — ${isYearly ? 'Yearly' : 'Monthly'}`,
      trialDays: plan.trialDays, customerEmail: email,
      successUrl: success, cancelUrl: cancel, metadata: meta,
    });
    return { checkoutUrl: url, tenantId: tenant.id };
  }

  /**
   * A logged-in salon subscribes to / upgrades to a plan (checkout for the
   * EXISTING tenant). The webhook then sets the tenant's plan + subscription.
   */
  async subscribeExisting(user: AuthenticatedUser, dto: { planId: string; interval: 'month' | 'year'; provider?: 'stripe' | 'paypal' }): Promise<{ checkoutUrl: string }> {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon context');
    const plan = await this.prisma.plan.findFirst({ where: { id: dto.planId, isActive: true } });
    if (!plan) throw new BadRequestException('Plan not found');

    const isYearly = dto.interval === 'year';
    const amountCents = isYearly ? plan.priceYearlyCents : (plan.priceMonthlyCents || plan.priceCents);
    if (!amountCents || amountCents <= 0) throw new BadRequestException(`This plan has no ${isYearly ? 'yearly' : 'monthly'} price set`);

    const interval: BillingInterval = isYearly ? BillingInterval.YEARLY : BillingInterval.MONTHLY;
    const email = user.email;
    const success = `${this.appUrl()}/salon/billing?upgraded=1`;
    const cancel = `${this.appUrl()}/salon/billing`;
    const meta = { tenantId, planId: plan.id, interval };
    // A salon with a card saved here changes plan in place: no checkout page,
    // the difference for the rest of the month goes on the card (upgrade) or
    // the new price starts at the next renewal (downgrade).
    const card = await this.card.current(tenantId);
    if (card && card.status !== 'removed') return this.changePlanOnCard(user, tenantId, plan.id, amountCents, isYearly);

    const provider = pickGateway(await this.gatewaysEnabled(), dto.provider ?? null);
    if (!provider) throw new BadRequestException('No payment gateway is configured yet. Contact Lumio.');

    if (provider === 'paypal') {
      if (!(await this.paypal.isEnabled())) throw new BadRequestException('PayPal is not configured');
      let planRef = isYearly ? plan.paypalPlanYearlyId : plan.paypalPlanMonthlyId;
      if (!planRef) {
        planRef = await this.paypal.createPlan({ name: plan.name, amountCents, currency: plan.currency, interval: dto.interval });
        await this.prisma.plan.update({ where: { id: plan.id }, data: isYearly ? { paypalPlanYearlyId: planRef } : { paypalPlanMonthlyId: planRef } });
      }
      const { url } = await this.paypal.createSubscription({ planId: planRef, tenantId, email, brandName: 'Lumio Booking', returnUrl: success, cancelUrl: cancel });
      return { checkoutUrl: url };
    }

    if (!(await this.stripe.isEnabled())) throw new BadRequestException('Card payment is not configured');
    const { url } = await this.stripe.createCheckoutSession({
      amountCents, currency: plan.currency, interval: dto.interval,
      productName: `${plan.name} — ${isYearly ? 'Yearly' : 'Monthly'}`,
      trialDays: 0, customerEmail: email, successUrl: success, cancelUrl: cancel, metadata: meta,
    });
    return { checkoutUrl: url };
  }

  /**
   * Plan change for a salon billed on its saved card. Upgrade: the pro-rated
   * difference is charged now and the plan switches at once. Downgrade: noted,
   * applied by the renewal sweep at the next charge (invoices.scheduler), so
   * the month already paid for is not cut short.
   */
  private async changePlanOnCard(user: AuthenticatedUser, tenantId: string, planId: string, newMonthlyCents: number, isYearly: boolean): Promise<{ checkoutUrl: string }> {
    if (isYearly) throw new BadRequestException('Thẻ lưu trong hệ thống tính theo tháng. Chọn "Hằng tháng".');
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { planId: true, accessUntil: true, plan: { select: { name: true, currency: true, priceMonthlyCents: true, priceCents: true } } } }) as unknown as
      { planId: string | null; accessUntil: Date | null; plan: { name: string; currency: string; priceMonthlyCents: number | null; priceCents: number } | null } | null;
    const newPlan = await this.prisma.plan.findUnique({ where: { id: planId }, select: { name: true, currency: true } });
    if (!t || !newPlan) throw new BadRequestException('Plan not found');
    if (t.planId === planId) return { checkoutUrl: `${this.appUrl()}/salon/billing` };
    const oldMonthly = (t.plan?.priceMonthlyCents || t.plan?.priceCents) ?? 0;
    const now = new Date();
    const back = `${this.appUrl()}/salon/billing?changed=1`;
    if (newMonthlyCents > oldMonthly) {
      const due = prorateCents(oldMonthly, newMonthlyCents, t.accessUntil, now);
      if (due > 0) {
        const inv = await (this.prisma as unknown as { invoice: { create: (a: unknown) => Promise<{ id: string; number: string }>; update: (a: unknown) => Promise<unknown> } }).invoice.create({
          data: {
            tenantId, number: `INV-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-U${Date.now().toString(36).toUpperCase()}`,
            type: 'RENEWAL', currency: newPlan.currency ?? 'USD', periodStart: now, periodEnd: t.accessUntil ?? now,
            lineItems: [{ label: `Upgrade to ${newPlan.name} — rest of the current period`, amountCents: due }], subtotalCents: due, totalCents: due, dueDate: now,
          },
        });
        const r = await this.card.charge(tenantId, { amountCents: due, currency: newPlan.currency ?? 'USD', description: `Lumio ${inv.number} — upgrade to ${newPlan.name}`, invoiceId: inv.id });
        if (!r) throw new BadRequestException('Không tìm thấy thẻ đã lưu.');
        await (this.prisma as unknown as { invoice: { update: (a: unknown) => Promise<unknown> } }).invoice.update({ where: { id: inv.id }, data: { status: 'PAID', paidAt: new Date(), provider: r.provider, externalRef: r.ref } });
      }
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { planId } });
      await this.audit.log({ tenantId, userId: user.userId, action: 'billing.plan_changed', resourceType: 'tenant', resourceId: tenantId, metadata: { to: planId, prorateCents: due, via: 'card' } });
      return { checkoutUrl: back };
    }
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: 'plan_change_next' } },
      create: { tenantId, key: 'plan_change_next', value: { planId, by: user.email ?? null, at: now.toISOString() } as never },
      update: { value: { planId, by: user.email ?? null, at: now.toISOString() } as never },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'billing.plan_change_scheduled', resourceType: 'tenant', resourceId: tenantId, metadata: { to: planId, via: 'card' } });
    return { checkoutUrl: `${this.appUrl()}/salon/billing?changed=next` };
  }

  /** Stripe Billing Portal link so a salon can upgrade/downgrade/cancel/update card. */
  async billingPortal(user: AuthenticatedUser): Promise<{ url: string }> {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon context');
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId, provider: 'stripe', externalCustomerId: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { externalCustomerId: true },
    });
    if (!sub?.externalCustomerId) throw new BadRequestException('No Stripe subscription found for this salon');
    const url = await this.stripe.billingPortalUrl(sub.externalCustomerId, `${this.appUrl()}/salon/billing`);
    return { url };
  }

  // ----------------------------- Activation -----------------------------

  private mapStripeStatus(s: string): SubscriptionStatus {
    if (s === 'trialing') return SubscriptionStatus.TRIALING;
    if (s === 'active') return SubscriptionStatus.ACTIVE;
    if (s === 'canceled' || s === 'unpaid') return SubscriptionStatus.CANCELLED;
    return SubscriptionStatus.PAST_DUE; // past_due, incomplete, incomplete_expired
  }

  /** Upsert the Subscription row and flip the tenant ACTIVE/SUSPENDED. */
  private async applySubscription(params: {
    tenantId: string;
    planId?: string;
    provider: string;
    interval: BillingInterval;
    externalReference: string;
    externalCustomerId?: string | null;
    status: SubscriptionStatus;
    periodStart?: Date | null;
    periodEnd?: Date | null;
    trialEndsAt?: Date | null;
  }) {
    const tenantActive = params.status === SubscriptionStatus.TRIALING || params.status === SubscriptionStatus.ACTIVE || params.status === SubscriptionStatus.PAST_DUE;
    await this.prisma.subscription.upsert({
      where: { externalReference: params.externalReference },
      create: {
        tenantId: params.tenantId,
        planId: params.planId!,
        provider: params.provider,
        interval: params.interval,
        status: params.status,
        externalReference: params.externalReference,
        externalCustomerId: params.externalCustomerId ?? null,
        currentPeriodStart: params.periodStart ?? null,
        currentPeriodEnd: params.periodEnd ?? null,
        trialEndsAt: params.trialEndsAt ?? null,
      },
      update: {
        status: params.status,
        interval: params.interval,
        externalCustomerId: params.externalCustomerId ?? undefined,
        currentPeriodStart: params.periodStart ?? undefined,
        currentPeriodEnd: params.periodEnd ?? undefined,
        trialEndsAt: params.trialEndsAt ?? undefined,
        cancelledAt: params.status === SubscriptionStatus.CANCELLED ? new Date() : null,
      },
    });
    await this.prisma.tenant.update({
      where: { id: params.tenantId },
      data: {
        status: tenantActive ? TenantStatus.ACTIVE : TenantStatus.SUSPENDED,
        subscriptionStatus: params.status,
        ...(params.planId ? { planId: params.planId } : {}),
      },
    });
    await this.audit.log({ tenantId: params.tenantId, userId: null, action: 'subscription.synced', resourceType: 'subscription', resourceId: params.externalReference, metadata: { provider: params.provider, status: params.status } });
    if (params.status === SubscriptionStatus.ACTIVE || params.status === SubscriptionStatus.TRIALING) {
      await this.retireOtherSubscriptions(params.tenantId, params.externalReference);
    }
  }

  // --------------------------- Stripe webhook ---------------------------

  async handleStripeWebhook(rawBody: Buffer, signature: string): Promise<void> {
    const event = await this.stripe.constructEvent(rawBody, signature);
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object as any;
        const meta = s.metadata ?? {};
        if (!meta.tenantId || !s.subscription) break;
        const sub = await this.stripe.getSubscription(s.subscription as string);
        await this.applySubscription({
          tenantId: meta.tenantId,
          planId: meta.planId,
          provider: 'stripe',
          interval: meta.interval === 'year' ? BillingInterval.YEARLY : BillingInterval.MONTHLY,
          externalReference: sub.id,
          externalCustomerId: (s.customer as string) ?? (sub.customer as string),
          status: this.mapStripeStatus(sub.status),
          periodStart: sub.current_period_start ? new Date(sub.current_period_start * 1000) : null,
          periodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000) : null,
          trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
        });
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as any;
        const existing = await this.prisma.subscription.findUnique({ where: { externalReference: sub.id } });
        if (!existing) break;
        await this.applySubscription({
          tenantId: existing.tenantId,
          planId: existing.planId,
          provider: 'stripe',
          interval: existing.interval,
          externalReference: sub.id,
          externalCustomerId: existing.externalCustomerId,
          status: event.type === 'customer.subscription.deleted' ? SubscriptionStatus.CANCELLED : this.mapStripeStatus(sub.status),
          periodStart: sub.current_period_start ? new Date(sub.current_period_start * 1000) : undefined,
          periodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000) : undefined,
        });
        break;
      }
      case 'invoice.payment_failed': {
        const inv = event.data.object as any;
        if (!inv.subscription) break;
        const existing = await this.prisma.subscription.findUnique({ where: { externalReference: inv.subscription as string } });
        if (existing) {
          await this.prisma.subscription.update({ where: { externalReference: inv.subscription as string }, data: { status: SubscriptionStatus.PAST_DUE } });
          await this.prisma.tenant.update({ where: { id: existing.tenantId }, data: { subscriptionStatus: SubscriptionStatus.PAST_DUE } });
        }
        break;
      }
      default:
        break;
    }
  }

  // --------------------------- PayPal webhook ---------------------------

  async handlePaypalWebhook(headers: Record<string, string | undefined>, body: any): Promise<void> {
    const ok = await this.paypal.verifyWebhook(headers, body);
    if (!ok) throw new BadRequestException('Invalid PayPal webhook signature');

    const type = body.event_type as string;
    const resource = body.resource ?? {};

    if (type === 'BILLING.SUBSCRIPTION.ACTIVATED' || type === 'BILLING.SUBSCRIPTION.CREATED') {
      const tenantId = resource.custom_id;
      const subId = resource.id;
      if (!tenantId || !subId) return;
      const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { planId: true } });
      const nextBilling = resource.billing_info?.next_billing_time ? new Date(resource.billing_info.next_billing_time) : null;
      await this.applySubscription({
        tenantId, planId: tenant?.planId ?? undefined, provider: 'paypal',
        interval: BillingInterval.MONTHLY, externalReference: subId,
        status: SubscriptionStatus.ACTIVE, periodEnd: nextBilling,
      });
    } else if (type === 'PAYMENT.SALE.COMPLETED') {
      // Renewal payment — map via the billing agreement (subscription) id.
      const subId = resource.billing_agreement_id;
      if (!subId) return;
      const existing = await this.prisma.subscription.findUnique({ where: { externalReference: subId } });
      if (existing) {
        await this.prisma.subscription.update({ where: { externalReference: subId }, data: { status: SubscriptionStatus.ACTIVE } });
        await this.prisma.tenant.update({ where: { id: existing.tenantId }, data: { status: TenantStatus.ACTIVE, subscriptionStatus: SubscriptionStatus.ACTIVE } });
      }
    } else if (type === 'BILLING.SUBSCRIPTION.CANCELLED' || type === 'BILLING.SUBSCRIPTION.EXPIRED' || type === 'BILLING.SUBSCRIPTION.SUSPENDED') {
      const subId = resource.id;
      const existing = await this.prisma.subscription.findUnique({ where: { externalReference: subId } });
      if (existing) {
        await this.prisma.subscription.update({ where: { externalReference: subId }, data: { status: SubscriptionStatus.CANCELLED, cancelledAt: new Date() } });
        await this.prisma.tenant.update({ where: { id: existing.tenantId }, data: { status: TenantStatus.SUSPENDED, subscriptionStatus: SubscriptionStatus.CANCELLED } });
      }
    }
  }
}
