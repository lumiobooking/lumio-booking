import { onTrial } from '../billing/trial-window';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InvoiceStatus, InvoiceType, NotificationChannel, SubscriptionStatus, TenantStatus, UserRole } from '@prisma/client';
import { PushService } from '../push/push.service';
import { PrismaService } from '../prisma/prisma.service';
import { VoiceService } from '../voice/voice.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StripeService } from '../billing/stripe.service';
import { BillingService } from '../billing/billing.service';
import { canAutoCharge, gatewayOf } from '../billing/gateway-choice';
import { CardOnFileService } from '../billing/card-on-file.service';
import { emitBillingEvent, onBillingEvent } from '../billing/billing-events';
import { creditBalance, TOPUP_MAX, TOPUP_MIN, gateReasonText, type GateReason, type UsageKind } from '../billing/usage-gate';
import { nextPeriod, renewalDue } from '../billing/card-on-file';
import { PlatformConfigService } from '../billing/platform-config.service';
import { publicWebBase } from '../common/public-url.util';
import { formatMoney } from '../common/money';

export interface LineItem { label: string; amountCents: number; /** rt264: prepaid credit applied (negative amount). */ credit?: boolean }

/** rt264: who took the money, as a receipt says it. */
function paidVia(provider: string | null | undefined): string {
  const p = String(provider ?? '');
  if (p === 'paypal') return 'PayPal';
  if (p === 'credit') return 'prepaid usage credit';
  if (p.startsWith('manual')) return 'payment received by Lumio';
  return 'card';
}

// Was a hard divide by 100. Correct for the dollar, a hundredfold error for a
// currency with no subunit — and an invoice is the one document that must not
// be wrong about an amount.
const money = (c: number, cur = 'USD') => formatMoney(c || 0, cur, 'en-US');

/**
 * Month-end usage-overage invoices and plan-renewal invoices. Each invoice is a
 * DB record with a public token (hosted /invoice/<token> page) and is emailed to
 * the salon owner from Lumio's platform email with a Stripe payment link.
 * Invoices are idempotent per (tenant, type, period) so the scheduler can run
 * repeatedly without ever double-billing.
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger('InvoicesService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly voice: VoiceService,
    private readonly notifications: NotificationsService,
    private readonly stripe: StripeService,
    private readonly platform: PlatformConfigService,
    // The chatbot line is priced by the billing service (same code as the
    // Usage screen). Optional for the bare isolation specs; absent = no line.
    @Optional() private readonly billing?: BillingService,
    // The card saved in Lumio's own page: when one exists, the plan renewal is
    // charged to it instead of emailed as a request.
    @Optional() private readonly card?: CardOnFileService,
    // rt397: the team is told when a salon's overage stops (optional: bare specs have no push).
    @Optional() private readonly push?: PushService,
  ) {
    // A card just saved: charge what is already due (an expired or expiring
    // trial, an open usage bill) so the salon sees the result at once.
    onBillingEvent('card_added', (tenantId) => { void this.afterCardAdded(tenantId).catch((e) => this.logger.warn(`after card added ${tenantId}: ${(e as Error).message}`)); });
    // rt264: the salon's automatic top-up, and one email when overage is paused.
    onBillingEvent('topup_needed', (tenantId, data) => { void this.autoTopUp(tenantId, Number(data?.amountCents)).catch((e) => this.logger.warn(`auto top-up ${tenantId}: ${(e as Error).message}`)); });
    onBillingEvent('usage_blocked', (tenantId, data) => { void this.mailBlocked(tenantId, String(data?.kind ?? 'sms') as UsageKind, String(data?.reason ?? 'no_credit') as GateReason).catch(() => undefined); });
  }

  /** Does this salon pay by a card saved here (as opposed to a gateway subscription or by hand)? */
  private async hasCard(tenantId: string): Promise<boolean> {
    if (!this.card) return false;
    const c = await this.card.current(tenantId).catch(() => null);
    return !!c && c.status !== 'removed';
  }

  /**
   * A plan change the salon asked for while already paid up for the month —
   * applied at the next renewal, right before the invoice is built.
   */
  async applyPendingPlanChange(tenantId: string): Promise<void> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'plan_change_next' } }, select: { value: true } }).catch(() => null);
    const planId = (row?.value as { planId?: string } | null)?.planId;
    if (!planId) return;
    const plan = await this.prisma.plan.findFirst({ where: { id: planId, isActive: true }, select: { id: true } });
    if (plan) await this.prisma.tenant.update({ where: { id: tenantId }, data: { planId } });
    await this.prisma.setting.deleteMany({ where: { tenantId, key: 'plan_change_next' } }).catch(() => undefined);
    this.logger.log(`Plan change applied at renewal for ${tenantId}: → ${planId}`);
  }

  /**
   * Right after a card is saved: an open usage bill is charged, and the plan
   * is renewed now when access has ended or is about to — otherwise the
   * renewal sweep charges it three days before the current period ends.
   */
  async afterCardAdded(tenantId: string): Promise<void> {
    const open = await this.prisma.invoice.findMany({ where: { tenantId, status: InvoiceStatus.OPEN, type: InvoiceType.OVERAGE }, select: { id: true }, take: 12 }).catch(() => [] as { id: string }[]);
    for (const inv of open) await this.autoCharge(inv.id);
    const hasSub = await this.prisma.subscription.findFirst({ where: { tenantId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } }, select: { id: true } });
    if (hasSub) return; // the gateway subscription still carries the plan fee
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { accessUntil: true, planId: true, billingExempt: true } }) as unknown as { accessUntil: Date | null; planId: string | null; billingExempt?: boolean } | null;
    if (!t?.planId || t.billingExempt) return;
    const now = new Date();
    if (!renewalDue(t.accessUntil, now)) return;
    const period = nextPeriod(t.accessUntil, now);
    const inv = await this.buildRenewalInvoice(tenantId, period.start);
    if (!inv) return;
    const r = await this.autoCharge(inv.id);
    await this.sendInvoiceEmail(inv.id);
    this.logger.log(`First renewal on the new card for ${tenantId}: ${r}`);
  }

  /**
   * Take an OPEN usage invoice from whatever gateway holds the salon's card
   * (PayPal subscription balance, or the Stripe card on file), the way the
   * plan fee is taken: no link to click. Returns how it went so the scheduler
   * can log it; never throws. Only this invoice's tenant is read, and only
   * ITS live subscription is charged (billing.service chargeOnFile).
   */
  async autoCharge(invoiceId: string): Promise<'paid' | 'no_method' | 'skipped' | 'failed'> {
    if (!this.billing) return 'skipped';
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true, tenantId: true, number: true, status: true, totalCents: true, currency: true, type: true } });
    if (!inv || inv.status !== InvoiceStatus.OPEN || inv.totalCents <= 0) return 'skipped';
    // A renewal is the gateway subscription's own cycle — unless the salon
    // pays by a card saved here, in which case the renewal IS this charge.
    // rt264: a prepaid usage top-up is taken like a usage bill.
    if (inv.type === InvoiceType.RENEWAL && !(await this.hasCard(inv.tenantId))) return 'skipped';
    try {
      const r = await this.billing.chargeOnFile(inv.tenantId, { amountCents: inv.totalCents, currency: inv.currency, description: `Lumio ${inv.number} — ${inv.type === InvoiceType.TOPUP ? 'usage credit (prepaid)' : 'usage charges'}`, invoiceId: inv.id });
      if (!r.provider) return r.reason === 'no_method' ? 'no_method' : 'skipped';
      await this.markPaid(inv.id, r.provider, r.ref);
      this.logger.log(`Invoice ${inv.number}: ${money(inv.totalCents, inv.currency)} charged via ${r.provider} (${r.ref})`);
      return 'paid';
    } catch (e) {
      // Left OPEN: the email with the hosted page still goes out. PayPal's
      // auto_bill_outstanding collects the balance with the next plan cycle;
      // a Stripe salon can pay on the hosted page with its card.
      this.logger.warn(`Invoice ${inv.number}: automatic charge failed — ${(e as Error).message}`);
      return 'failed';
    }
  }

  // -------------------------------------------------------------- helpers
  /** Lumio's own sending email (set in Super Admin → Payment gateways → Invoice
   *  email). Used so invoices go out FROM Lumio, not the salon's own inbox. */
  private async platformBrevo(): Promise<{ apiKey: string; senderEmail: string; senderName: string } | undefined> {
    const [apiKey, senderEmail, senderName] = await Promise.all([
      this.platform.get('brevo_api_key'), this.platform.get('brevo_sender_email'), this.platform.get('brevo_sender_name'),
    ]);
    if (apiKey && senderEmail) return { apiKey, senderEmail, senderName: senderName || 'Lumio Booking' };
    return undefined;
  }

  private async ownerEmail(tenantId: string): Promise<string | null> {
    const u = await this.prisma.user.findFirst({
      where: { tenantId, role: UserRole.SALON_ADMIN },
      orderBy: { createdAt: 'asc' },
      select: { email: true },
    });
    return u?.email ?? null;
  }

  private async nextNumber(now: Date): Promise<string> {
    const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const count = await this.prisma.invoice.count({ where: { number: { startsWith: `INV-${ym}-` } } });
    return `INV-${ym}-${String(count + 1).padStart(4, '0')}`;
  }

  // Platform billing periods run on UTC months — one stated convention for
  // every tenant, instead of whichever timezone the server happens to run in.
  private monthStart(d = new Date()): Date { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); }
  private prevMonthStart(d = new Date()): Date { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); }

  // -------------------------------------------------------------- generation
  /** Build (idempotent) the usage-overage invoice for a completed month. Returns
   *  the invoice, or null when there is no overage to bill. */
  async buildOverageInvoice(tenantId: string, monthStart: Date): Promise<{ id: string } | null> {
    const existing = await this.prisma.invoice.findFirst({ where: { tenantId, type: InvoiceType.OVERAGE, periodStart: monthStart }, select: { id: true } });
    if (existing) return existing;

    // rt255: priced exactly as the Usage screen prices it (salon's own rate, else the
    // platform default). Reading only the AI Hotline line's per-SMS rate billed 0 for
    // every salon without a Hotline line, while the screen showed the overage.
    // rt260: a salon Lumio does not bill (internal, agency-covered) never gets a usage bill.
    const exempt = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { billingExempt: true, subscriptionStatus: true, createdAt: true, plan: { select: { trialDays: true } } } as never }).catch(() => null) as { billingExempt?: boolean; subscriptionStatus?: string; createdAt?: Date; plan?: { trialDays?: number | null } | null } | null;
    if (exempt?.billingExempt) return null;
    // rt262: a salon on trial is stopped at its allowance, never billed for going over.
    // rt263b: judged at the month billed (its last day) — inside the trial days, not the stale status.
    if (onTrial(exempt, new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)))) return null;
    // rt260: the bill is the Usage screen's own sum or nothing. It used to fall back to an
    // older count (texts, not parts; the Hotline line's rates) when that read failed — a
    // different number from the one the salon was shown. Now the read failing means no
    // invoice today; the daily sweep tries again on days 1–3.
    if (!this.billing) throw new Error('billing service unavailable');
    const usage = await this.billing.smsAndMinutesOverageForMonth(tenantId, monthStart);
    const u = await this.voice.usageForMonth(tenantId, monthStart);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: { select: { currency: true, maxSmsPerMonth: true } } } });
    const cur = usage?.currency ?? tenant?.plan?.currency ?? 'USD';
    const smsIncluded = usage ? usage.sms.included : (u.includedSms > 0 ? u.includedSms : (tenant?.plan?.maxSmsPerMonth ?? 0));
    const smsOver = usage ? usage.sms.over : (smsIncluded > 0 ? Math.max(0, u.smsSent - smsIncluded) : 0);
    const smsRate = usage ? usage.sms.centsPer : u.overageCentsPerSms;
    const smsCents = usage ? usage.sms.overageCents : smsOver * u.overageCentsPerSms;
    const minOver = usage ? usage.minutes.over : u.overageMinutes;
    const minRate = usage ? usage.minutes.centsPer : u.overageCentsPerMin;
    const minCents = usage ? usage.minutes.overageCents : u.overageMinutes * u.overageCentsPerMin;
    // AI chatbot replies over the plan. Shown on the Usage screen since the
    // chat plans existed, but never billed until now. The chat line is priced
    // in the salon's MARKET currency; an invoice has one currency, so a line
    // in another currency is left off and logged rather than added as if the
    // numbers were the same.
    const chat = this.billing ? await this.billing.chatOverageForMonth(tenantId, monthStart).catch(() => null) : null;
    let chatCents = 0;
    if (chat && chat.overageCents > 0) {
      if (chat.currency.toUpperCase() === cur.toUpperCase()) chatCents = chat.overageCents;
      else this.logger.warn(`Overage ${tenantId} ${monthStart.toISOString().slice(0, 7)}: chatbot overage ${chat.overageCents} ${chat.currency} not billed — invoice is in ${cur}`);
    }
    // rt256: the AI Hotline add-on's monthly fee is billed with that month's usage, so it
    // reaches every salon however it pays (card, PayPal subscription, or invoice link).
    const hotlineCents = usage?.hotlineMonthlyCents ?? 0;
    const total = smsCents + minCents + chatCents + hotlineCents;
    if (total <= 0) return null;
    // rt264: prepaid usage credit pays the usage lines first (not the Hotline add-on's monthly fee).
    const creditRows = await this.prisma.invoice.findMany({ where: { tenantId, type: { in: [InvoiceType.TOPUP, InvoiceType.OVERAGE] } }, select: { type: true, status: true, totalCents: true, lineItems: true }, take: 500 });
    const creditUsed = Math.min(creditBalance(creditRows as never), smsCents + minCents + chatCents);
    const due = total - creditUsed;

    const lineItems: LineItem[] = [];
    if (hotlineCents > 0) lineItems.push({ label: `AI Hotline add-on — ${monthStart.toISOString().slice(0, 7)}${usage && usage.minutes.included > 0 ? ` (${usage.minutes.included} min included)` : ''}`, amountCents: hotlineCents });
    if (minCents > 0) lineItems.push({ label: `AI Hotline minutes over plan — ${minOver} × ${money(minRate, cur)} (${usage?.minutes.used ?? u.aiMinutes} used / ${usage?.minutes.included ?? u.includedMinutes} included)`, amountCents: minCents });
    if (smsCents > 0) lineItems.push({ label: `SMS over plan — ${smsOver} × ${money(smsRate, cur)} (${usage ? `${usage.sms.used} parts in ${usage.sms.messages} texts` : `${u.smsSent} sent`} / ${smsIncluded} included)`, amountCents: smsCents });
    if (chatCents > 0 && chat) lineItems.push({ label: `AI Chatbot replies over plan — ${chat.over} × ${money(chat.centsPer, cur)} (${chat.used} sent / ${chat.included} included)`, amountCents: chatCents });
    if (creditUsed > 0) lineItems.push({ label: 'Prepaid usage credit applied', amountCents: -creditUsed, credit: true });

    const periodEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
    const dueDate = new Date(); dueDate.setDate(dueDate.getDate() + 14);
    try {
      const inv = await this.prisma.invoice.create({
        data: {
          tenantId, number: await this.nextNumber(new Date()), type: InvoiceType.OVERAGE, currency: cur,
          periodStart: monthStart, periodEnd, lineItems: lineItems as unknown as object,
          subtotalCents: total, totalCents: due, dueDate,
          // Covered in full by credit: a receipt, nothing to collect.
          ...(due <= 0 ? { status: InvoiceStatus.PAID, paidAt: new Date(), provider: 'credit' } : {}),
        },
        select: { id: true },
      });
      return inv;
    } catch {
      return this.prisma.invoice.findFirst({ where: { tenantId, type: InvoiceType.OVERAGE, periodStart: monthStart }, select: { id: true } });
    }
  }

  /** Build (idempotent) a plan-renewal invoice for a billing period. */
  async buildRenewalInvoice(tenantId: string, periodStart: Date): Promise<{ id: string } | null> {
    const existing = await this.prisma.invoice.findFirst({ where: { tenantId, type: InvoiceType.RENEWAL, periodStart }, select: { id: true } });
    if (existing) return existing;
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: { select: { name: true, currency: true, priceMonthlyCents: true, priceCents: true } } } });
    const plan = tenant?.plan;
    const amount = (plan?.priceMonthlyCents || plan?.priceCents) ?? 0;
    if (!plan || amount <= 0) return null;
    const cur = plan.currency ?? 'USD';
    const periodEnd = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, periodStart.getUTCDate()));
    const due = new Date(); due.setDate(due.getDate() + 7);
    const lineItems: LineItem[] = [{ label: `${plan.name ?? 'Plan'} — monthly renewal`, amountCents: amount }];
    try {
      const inv = await this.prisma.invoice.create({
        data: {
          tenantId, number: await this.nextNumber(new Date()), type: InvoiceType.RENEWAL, currency: cur,
          periodStart, periodEnd, lineItems: lineItems as unknown as object,
          subtotalCents: amount, totalCents: amount, dueDate: due,
        },
        select: { id: true },
      });
      return inv;
    } catch {
      return this.prisma.invoice.findFirst({ where: { tenantId, type: InvoiceType.RENEWAL, periodStart }, select: { id: true } });
    }
  }

  // -------------------------------------------------------------- email
  async sendInvoiceEmail(invoiceId: string, force = false): Promise<boolean> {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, include: { tenant: { select: { name: true } } } });
    if (!inv) return false;
    if (inv.sentAt && !force) return false; // already emailed — don't re-send on daily ticks
    const email = await this.ownerEmail(inv.tenantId);
    if (!email) { this.logger.warn(`Invoice ${inv.number}: no owner email; not sent`); return false; }

    const link = `${publicWebBase()}/invoice/${inv.token}`;
    const cur = inv.currency;
    const items = (inv.lineItems as unknown as LineItem[]) || [];
    const rows = items.map((li) => `<tr><td style="padding:6px 0;color:#334155">${li.label}</td><td align="right" style="padding:6px 0;color:#0f172a;font-weight:600">${money(li.amountCents, cur)}</td></tr>`).join('');
    const isRenewal = inv.type === InvoiceType.RENEWAL;
    const isTopup = inv.type === InvoiceType.TOPUP;
    // Already taken from the salon's PayPal subscription: the email is a
    // receipt, not a request — "View & pay" on a paid bill reads as a second charge.
    const paid = inv.status === InvoiceStatus.PAID;
    const title = isRenewal ? 'Plan renewal' : isTopup ? (paid ? 'Usage credit — paid' : 'Usage credit') : paid ? 'Usage charges — paid' : 'Usage charges';
    const subject = isRenewal
      ? `Lumio — renew your plan (${money(inv.totalCents, cur)})`
      : paid
        ? `Lumio receipt ${inv.number} — ${money(inv.totalCents, cur)} paid by ${paidVia(inv.provider)}`
        : `Lumio invoice ${inv.number} — ${money(inv.totalCents, cur)}`;
    const totalLabel = paid ? 'Total paid' : 'Total due';
    const button = paid ? 'View receipt →' : 'View &amp; pay invoice →';
    const paidNote = paid
      ? `<div style="color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:14px">✓ Paid — ${inv.provider === 'credit' ? 'covered by your prepaid usage credit' : String(inv.provider ?? '').startsWith('manual') ? 'payment received by Lumio' : `charged automatically to the ${inv.provider === 'paypal' ? 'PayPal subscription' : 'card'} on file`}. Nothing to do.</div>`
      : '';

    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#0f172a">
        <div style="font-size:20px;font-weight:800;color:#4f46e5">Lumio Booking</div>
        <h2 style="font-size:18px;margin:14px 0 2px">${title} · ${inv.tenant?.name ?? ''}</h2>
        <div style="color:#64748b;font-size:13px;margin-bottom:14px">Invoice ${inv.number}</div>
        <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
          <tr><td style="padding:10px 0 0;border-top:1px solid #e2e8f0;font-weight:800">${totalLabel}</td>
              <td align="right" style="padding:10px 0 0;border-top:1px solid #e2e8f0;font-weight:800;font-size:16px">${money(inv.totalCents, cur)}</td></tr>
        </table>
        ${paidNote}
        <div style="margin:22px 0">
          <a href="${link}" style="background:#4f46e5;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block">${button}</a>
        </div>
        <div style="color:#94a3b8;font-size:12px">Or open: ${link}</div>
        <div style="color:#94a3b8;font-size:12px;margin-top:14px">Questions about this bill? Just reply to this email.</div>
      </div>`;
    const body = `Lumio ${title} — ${inv.tenant?.name ?? ''}\nInvoice ${inv.number}\n${totalLabel}: ${money(inv.totalCents, cur)}\n${paid ? 'Receipt' : 'View & pay'}: ${link}`;

    await this.notifications.send({
      tenantId: inv.tenantId, channel: NotificationChannel.EMAIL, recipient: email,
      subject, body, html, senderName: 'Lumio Booking', replyTo: (await this.platformBrevo())?.senderEmail,
      brevo: await this.platformBrevo(), relatedType: 'invoice', relatedId: inv.id,
    });
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { sentAt: new Date() } });
    return true;
  }

  /** Create + email an invoice in one step (used by the scheduler / super admin). */
  async issue(invoiceId: string | null): Promise<void> {
    if (invoiceId) await this.sendInvoiceEmail(invoiceId);
  }

  // -------------------------------------------------------------- public page + pay
  async getPublic(token: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { token }, include: { tenant: { select: { name: true } } } });
    if (!inv) throw new NotFoundException('Invoice not found');
    return {
      number: inv.number, type: inv.type, status: inv.status, currency: inv.currency,
      subtotalCents: inv.subtotalCents, totalCents: inv.totalCents,
      lineItems: (inv.lineItems as unknown as LineItem[]) || [],
      periodStart: inv.periodStart, periodEnd: inv.periodEnd, dueDate: inv.dueDate,
      createdAt: inv.createdAt, paidAt: inv.paidAt, salonName: inv.tenant?.name ?? null,
      canPay: inv.status === InvoiceStatus.OPEN && (await this.stripe.isEnabled()),
      /** The gateway that takes this bill by itself ('paypal' | 'stripe'), or null when the salon must pay it. */
      autoPay: inv.status === InvoiceStatus.OPEN && inv.type === InvoiceType.OVERAGE ? await this.autoPayGateway(inv.tenantId) : null,
    };
  }

  /** The gateway that will take this salon's open usage bill by itself, if any. */
  private async autoPayGateway(tenantId: string): Promise<'paypal' | 'stripe' | null> {
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
      orderBy: { createdAt: 'desc' }, select: { provider: true, status: true, externalReference: true, externalCustomerId: true },
    }).catch(() => null);
    const facts = sub ? { provider: (sub as { provider?: string | null }).provider ?? null, status: sub.status, externalReference: sub.externalReference, externalCustomerId: (sub as { externalCustomerId?: string | null }).externalCustomerId ?? null } : null;
    return canAutoCharge(facts) ? gatewayOf(facts!.provider) : null;
  }

  async startCheckout(token: string): Promise<{ url: string }> {
    const inv = await this.prisma.invoice.findUnique({ where: { token } });
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.status === InvoiceStatus.PAID) throw new BadRequestException('This invoice is already paid');
    if (inv.status === InvoiceStatus.VOID) throw new BadRequestException('This invoice was cancelled');
    if (!(await this.stripe.isEnabled())) throw new BadRequestException('Online payment is not available. Please contact Lumio.');
    const email = (await this.ownerEmail(inv.tenantId)) ?? undefined;
    const base = publicWebBase();
    return this.stripe.createPaymentSession({
      amountCents: inv.totalCents, currency: inv.currency,
      productName: inv.type === InvoiceType.RENEWAL ? `Lumio plan renewal (${inv.number})` : `Lumio invoice ${inv.number}`,
      customerEmail: email,
      successUrl: `${base}/invoice/${inv.token}?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${base}/invoice/${inv.token}`,
      metadata: { invoiceId: inv.id, tenantId: inv.tenantId, kind: inv.type === InvoiceType.RENEWAL ? 'invoice_renewal' : 'invoice_overage' },
    });
  }

  /** Confirm payment when the payer returns from Stripe (success_url). */
  async confirm(token: string, sessionId: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { token } });
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.status === InvoiceStatus.PAID) return { status: 'PAID' };
    let paid = false;
    try {
      const s = await this.stripe.getCheckoutSession(sessionId);
      paid = s.paymentStatus === 'paid' && s.metadata?.invoiceId === inv.id;
    } catch { paid = false; }
    if (!paid) return { status: inv.status };
    await this.markPaid(inv.id, 'stripe', sessionId);
    return { status: 'PAID' };
  }

  /** Mark an invoice paid and, for a renewal, extend the salon's access by a month. */
  async markPaid(invoiceId: string, provider: string, ref?: string): Promise<void> {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true, tenantId: true, type: true, status: true } });
    if (!inv || inv.status === InvoiceStatus.PAID) return;
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { status: InvoiceStatus.PAID, paidAt: new Date(), provider, externalRef: ref ?? null } });
    // rt264: paid usage bill or top-up — the usage gate opens at once.
    if (inv.type !== InvoiceType.RENEWAL) emitBillingEvent('usage_paid', inv.tenantId);
    if (inv.type === InvoiceType.RENEWAL) {
      const t = await this.prisma.tenant.findUnique({ where: { id: inv.tenantId }, select: { accessUntil: true } });
      const from = t?.accessUntil && t.accessUntil > new Date() ? t.accessUntil : new Date();
      const next = new Date(from); next.setMonth(next.getMonth() + 1);
      await this.prisma.tenant.update({ where: { id: inv.tenantId }, data: { accessUntil: next, status: TenantStatus.ACTIVE } });
    }
  }

  // -------------------------------------------------------------- rt264 prepaid usage credit
  private async auditLog(tenantId: string, userId: string | null, action: string, metadata: Record<string, unknown>): Promise<void> {
    await this.prisma.auditLog.create({ data: { tenantId, userId, action, resourceType: 'invoice', metadata: metadata as never } }).catch(() => undefined);
  }

  private cleanAmount(v: unknown): number {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < TOPUP_MIN || n > TOPUP_MAX) throw new BadRequestException(`Số tiền nạp phải từ ${TOPUP_MIN / 100} đến ${TOPUP_MAX / 100}. / Amount must be between ${TOPUP_MIN / 100} and ${TOPUP_MAX / 100}.`);
    return n;
  }

  private async planCurrency(tenantId: string): Promise<string> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: { select: { currency: true } } } });
    return t?.plan?.currency ?? 'USD';
  }

  /**
   * The salon pays usage credit in advance (its own salon only). Unpaid usage
   * bills are taken first — overage stays paused while one is open — then a
   * TOPUP invoice is charged to the card / PayPal on file. Without one it
   * stays OPEN with its pay page, and Super Admin confirms a wire or cash
   * payment on it.
   */
  async topUp(tenantId: string, amountCents: unknown, actorId: string | null, auto = false) {
    const amount = this.cleanAmount(amountCents);
    const open = await this.prisma.invoice.findMany({ where: { tenantId, type: InvoiceType.OVERAGE, status: InvoiceStatus.OPEN }, select: { id: true }, take: 12 });
    const unpaid: string[] = [];
    for (const o of open) if ((await this.autoCharge(o.id)) !== 'paid') unpaid.push(o.id);
    // One unpaid top-up at a time: an older unpaid one is replaced by this one.
    await this.prisma.invoice.updateMany({ where: { tenantId, type: InvoiceType.TOPUP, status: InvoiceStatus.OPEN }, data: { status: InvoiceStatus.VOID } });
    const now = new Date();
    const cur = await this.planCurrency(tenantId);
    const inv = await this.prisma.invoice.create({
      data: {
        tenantId, number: await this.nextNumber(now), type: InvoiceType.TOPUP, currency: cur,
        periodStart: now, periodEnd: null,
        lineItems: [{ label: `Usage credit (prepaid) — SMS, AI Hotline minutes and AI chatbot replies over the plan${auto ? ' · automatic top-up' : ''}`, amountCents: amount }] as unknown as object,
        subtotalCents: amount, totalCents: amount, dueDate: now,
      },
      select: { id: true, number: true, token: true },
    });
    const r = await this.autoCharge(inv.id);
    await this.auditLog(tenantId, actorId, auto ? 'usage.topup_auto' : 'usage.topup', { invoice: inv.number, amountCents: amount, result: r });
    if (r === 'paid') await this.sendInvoiceEmail(inv.id).catch(() => false);
    return {
      status: r === 'paid' ? 'paid' : 'open',
      result: r,
      invoice: { number: inv.number, token: inv.token },
      payUrl: `${publicWebBase()}/invoice/${inv.token}`,
      /** Usage bills still unpaid: overage stays paused until they are paid. */
      unpaidUsageBills: unpaid.length,
    };
  }

  /** The salon's automatic top-up (usage-gate asks; at most 10 a month, one every 10 minutes). */
  async autoTopUp(tenantId: string, amountCents: number): Promise<void> {
    const since = new Date(Date.now() - 10 * 60_000);
    const monthStart = this.monthStart();
    const [recent, thisMonth] = await Promise.all([
      this.prisma.invoice.count({ where: { tenantId, type: InvoiceType.TOPUP, createdAt: { gte: since } } }),
      this.prisma.invoice.count({ where: { tenantId, type: InvoiceType.TOPUP, status: InvoiceStatus.PAID, createdAt: { gte: monthStart } } }),
    ]);
    if (recent > 0 || thisMonth >= 10) return;
    const r = await this.topUp(tenantId, amountCents, null, true);
    this.logger.log(`Auto top-up ${tenantId}: ${r.result}`);
  }

  /** Super Admin: the salon paid by wire / cash — record it as paid credit at once. */
  async adminCredit(actorId: string | null, dto: { tenantId?: unknown; amountCents?: unknown; method?: unknown; ref?: unknown }) {
    const tenantId = String(dto.tenantId ?? '');
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } });
    if (!t) throw new NotFoundException('Salon not found');
    const amount = this.cleanAmount(dto.amountCents);
    const method = cleanMethod(dto.method);
    const ref = typeof dto.ref === 'string' ? dto.ref.trim().slice(0, 120) : null;
    const now = new Date();
    const inv = await this.prisma.invoice.create({
      data: {
        tenantId, number: await this.nextNumber(now), type: InvoiceType.TOPUP, currency: await this.planCurrency(tenantId),
        periodStart: now, lineItems: [{ label: `Usage credit (prepaid) — received by ${method}`, amountCents: amount }] as unknown as object,
        subtotalCents: amount, totalCents: amount, dueDate: now,
        status: InvoiceStatus.PAID, paidAt: now, provider: `manual:${method}`, externalRef: ref,
      },
      select: { id: true, number: true },
    });
    await this.auditLog(tenantId, actorId, 'usage.credit_received', { invoice: inv.number, amountCents: amount, method, ref });
    emitBillingEvent('usage_paid', tenantId);
    await this.sendInvoiceEmail(inv.id).catch(() => false);
    return { ok: true, number: inv.number };
  }

  /** Super Admin: an OPEN invoice was paid outside the gateways (wire, cash, check). */
  async adminMarkPaid(actorId: string | null, id: string, dto: { method?: unknown; ref?: unknown }) {
    const inv = await this.prisma.invoice.findUnique({ where: { id }, select: { id: true, tenantId: true, number: true, status: true, totalCents: true } });
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.status !== InvoiceStatus.OPEN) throw new BadRequestException('Only an open invoice can be marked paid');
    const method = cleanMethod(dto.method);
    const ref = typeof dto.ref === 'string' ? dto.ref.trim().slice(0, 120) : undefined;
    await this.markPaid(inv.id, `manual:${method}`, ref);
    await this.auditLog(inv.tenantId, actorId, 'invoice.marked_paid', { invoice: inv.number, amountCents: inv.totalCents, method, ref: ref ?? null });
    return { ok: true };
  }

  /**
   * rt398 — the month's usage bills are out: tell the team once what was
   * issued, what is already collected, and which salons could not be emailed
   * (no owner email), so nobody finds out from a salon's question. Platform
   * level by design (Super Admin's own summary); the push carries totals and
   * a count, never one salon's figures. Returns the summary, or null when it
   * was already told or there is nothing to tell.
   */
  async notifyClose(monthStart: Date): Promise<CloseSummary | null> {
    const period = monthStart.toISOString().slice(0, 7);
    const key = `usage_close_told:${period}`;
    if (await this.platform.get(key).catch(() => undefined)) return null;
    const rows = await this.prisma.invoice.findMany({
      where: { type: InvoiceType.OVERAGE, periodStart: monthStart, status: { not: InvoiceStatus.VOID } },
      select: { tenantId: true, status: true, totalCents: true, currency: true, sentAt: true },
      take: 2000,
    });
    const sum = closeSummary(period, rows);
    if (!sum.count) return null;
    await this.prisma.platformConfig.upsert({ where: { key }, update: { value: new Date().toISOString() }, create: { key, value: new Date().toISOString() } }).catch(() => undefined);
    await this.push?.sendToTeam({ title: `Đã chốt phí phát sinh tháng ${period.slice(5)}/${period.slice(0, 4)}`, body: closeLine(sum), url: '/super-admin/usage-fees', tag: `usage-close-${period}` }).catch(() => undefined);
    // a platform event: no tenant on the row (audit_logs.tenant_id is nullable for these)
    await this.prisma.auditLog.create({ data: { tenantId: null, userId: null, action: 'billing.usage_close', resourceType: 'invoice', metadata: { period, count: sum.count, paid: sum.paid, open: sum.open, notEmailed: sum.notEmailed.length, totals: sum.totals } as never } }).catch(() => undefined);
    this.logger.log(`Usage close ${period}: ${closeLine(sum)}`);
    return sum;
  }

  /** One email per salon per month and reason when overage is paused, so the owner knows why and how to reopen. */
  async mailBlocked(tenantId: string, kind: UsageKind, reason: GateReason): Promise<void> {
    if (reason === 'cap') return;
    const month = new Date().toISOString().slice(0, 7);
    const key = `usage_block_mail:${month}`;
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key } }, select: { value: true } }).catch(() => null);
    const sent = Array.isArray((row?.value as { r?: string[] } | null)?.r) ? (row!.value as { r: string[] }).r : [];
    if (sent.includes(reason)) return;
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value: { r: [...sent, reason] } as never }, create: { tenantId, key, value: { r: [reason] } as never } });
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
    // rt397: a stopped salon waits for Super Admin — the team has to hear of it the moment it stops.
    const what = kind === 'sms' ? 'SMS' : kind === 'minutes' ? 'AI Hotline' : 'Chatbot AI';
    await this.push?.sendToTeam({
      title: `${t?.name ?? 'Tiệm'}: ${what} vượt gói đã tạm dừng`,
      body: reason === 'no_plan' ? 'Gói của tiệm chưa gồm phần này. Mở cho tiệm hoặc đổi gói.'
        : reason === 'no_price' ? 'Hết phần trong gói, chờ admin mở phần vượt hoặc nâng gói.'
        : reason === 'unpaid' ? 'Còn hoá đơn phát sinh chưa thanh toán.'
          : reason === 'trial' ? 'Hết phần của gói dùng thử.'
            : 'Hết phần trong gói, chưa nạp tiền cho phần vượt.',
      url: '/super-admin/usage-fees', tag: `usage-gate-${tenantId}`,
    }).catch(() => undefined);
    const email = await this.ownerEmail(tenantId);
    if (!email) return;
    const link = `${publicWebBase()}/salon/usage-costs`;
    const why = gateReasonText(kind, reason).split(' / ')[0];
    const subject = reason === 'unpaid'
      ? `Lumio — ${t?.name ?? ''}: phần vượt gói đã tạm dừng vì còn hoá đơn chưa thanh toán`
      : reason === 'trial'
        ? `Lumio — ${t?.name ?? ''}: đã dùng hết phần của gói dùng thử`
        : reason === 'no_plan'
          ? `Lumio — ${t?.name ?? ''}: gói hiện tại chưa gồm phần này, chờ Lumio mở`
          : reason === 'no_price'
            ? `Lumio — ${t?.name ?? ''}: đã dùng hết phần trong gói, phần vượt chờ Lumio mở`
        : `Lumio — ${t?.name ?? ''}: đã dùng hết phần trong gói, phần vượt đang tạm dừng`;
    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#0f172a">
        <div style="font-size:20px;font-weight:800;color:#4f46e5">Lumio Booking</div>
        <h2 style="font-size:18px;margin:14px 0 6px">${t?.name ?? ''}</h2>
        <p style="font-size:14px;line-height:1.5">${why}</p>
        <p style="font-size:14px;line-height:1.5">SMS, AI Hotline và Chatbot <b>trong gói</b> vẫn chạy bình thường. Chỉ phần <b>vượt gói</b> tạm dừng ${reason === 'no_price' || reason === 'no_plan' ? 'cho tới khi Lumio mở phần vượt cho tiệm (tính theo số dùng thực tế) hoặc tiệm nâng gói' : 'cho tới khi tiệm thanh toán'}.</p>
        <p style="font-size:13px;color:#475569;line-height:1.5">Usage beyond your plan (SMS, AI Hotline minutes, AI chatbot replies) is paused until it is paid for. Everything inside your plan keeps working.</p>
        <div style="margin:22px 0"><a href="${link}" style="background:#4f46e5;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block">${reason === 'no_price' || reason === 'no_plan' ? 'Xem mức đã dùng' : 'Thanh toán để mở lại'} →</a></div>
        <div style="color:#94a3b8;font-size:12px">Or open: ${link}</div>
      </div>`;
    await this.notifications.send({
      tenantId, channel: NotificationChannel.EMAIL, recipient: email, subject, html,
      body: `${why}\n${link}`, senderName: 'Lumio Booking', replyTo: (await this.platformBrevo())?.senderEmail,
      brevo: await this.platformBrevo(), relatedType: 'usage_gate', relatedId: tenantId,
    }).catch(() => undefined);
  }

  // -------------------------------------------------------------- listings
  async listForTenant(tenantId: string) {
    return this.prisma.invoice.findMany({
      where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 60,
      select: { id: true, number: true, type: true, status: true, totalCents: true, currency: true, periodStart: true, periodEnd: true, dueDate: true, token: true, createdAt: true },
    });
  }

  async adminList(limit = 200) {
    const rows = await this.prisma.invoice.findMany({
      orderBy: { createdAt: 'desc' }, take: limit,
      select: { id: true, number: true, type: true, status: true, totalCents: true, currency: true, sentAt: true, paidAt: true, token: true, createdAt: true, tenant: { select: { name: true } } },
    });
    return rows.map((r) => ({ ...r, salonName: r.tenant?.name ?? null, tenant: undefined }));
  }

  async voidInvoice(id: string) {
    await this.prisma.invoice.updateMany({ where: { id, status: InvoiceStatus.OPEN }, data: { status: InvoiceStatus.VOID } });
    return { ok: true };
  }

  /** Super Admin: send a sample invoice email to confirm the platform email works
   *  before month-end. Uses the same path as a real invoice email. */
  async sendTestEmail(to: string): Promise<{ sent: boolean; via: string; error?: string }> {
    if (!to || !to.includes('@')) return { sent: false, via: 'none', error: 'Enter a valid email address.' };
    const tenant = await this.prisma.tenant.findFirst({ select: { id: true } });
    if (!tenant) return { sent: false, via: 'none', error: 'Create a salon first (the test is logged under a tenant).' };
    const brevo = await this.platformBrevo();
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#0f172a">
      <div style="font-size:20px;font-weight:800;color:#4f46e5">Lumio Booking</div>
      <h2 style="font-size:18px;margin:12px 0 4px">Invoice email test ✓</h2>
      <p style="color:#334155;font-size:14px">If you can read this, your Lumio invoice email is set up correctly. Real month-end and plan-renewal invoices will look like this and include a secure payment link.</p>
      <div style="margin:18px 0"><a href="${publicWebBase()}/invoice/sample" style="background:#4f46e5;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:700;display:inline-block">Sample &ldquo;View &amp; pay&rdquo; button</a></div>
    </div>`;
    // Without a real Brevo key the send would fall through to the MOCK provider,
    // which "succeeds" and sends nothing — the worst possible outcome, because the
    // screen says ✓ and the inbox stays empty. Refuse instead.
    if (!brevo) {
      return { sent: false, via: 'none', error: 'Platform email is not configured. Save the Brevo API key + sender email above first.' };
    }
    const rec = (await this.notifications.send({
      tenantId: tenant.id, channel: NotificationChannel.EMAIL, recipient: to,
      subject: 'Lumio — invoice email test', body: 'Your Lumio invoice email is set up correctly.',
      html, senderName: 'Lumio Booking', replyTo: brevo.senderEmail, brevo,
    })) as { status?: string; error?: string | null };
    return { sent: rec?.status === 'SENT', via: 'Brevo', error: rec?.error || undefined };
  }

  /**
   * Ask Brevo itself what's wrong. "I pressed send and nothing arrived" has four
   * usual causes and guessing between them wastes an afternoon:
   *   1. the API key is wrong / revoked
   *   2. the Brevo account hasn't been activated for sending yet (very common on
   *      brand-new accounts — Brevo reviews them by hand)
   *   3. the sender address was never verified in Brevo
   *   4. it sent fine and it's sitting in the spam folder
   * This checks 1–3 against Brevo's own API so we can say which one it is.
   */
  async diagnoseEmail(): Promise<{
    ok: boolean;
    key: { ok: boolean; detail: string };
    sender: { ok: boolean; detail: string };
    domain: { ok: boolean; detail: string };
    advice: string;
  }> {
    const cfg = await this.platformBrevo();
    if (!cfg) {
      return {
        ok: false,
        key: { ok: false, detail: 'No API key saved.' },
        sender: { ok: false, detail: 'No sender email saved.' },
        domain: { ok: false, detail: '—' },
        advice: 'Paste your Brevo API key and sender email above, then Save.',
      };
    }
    const H = { 'api-key': cfg.apiKey, accept: 'application/json' };

    // 1 — is the key valid, and is the account allowed to send?
    let key = { ok: false, detail: '' };
    try {
      const r = await fetch('https://api.brevo.com/v3/account', { headers: H });
      const body = await r.text();
      if (r.ok) {
        const j = JSON.parse(body) as { email?: string; companyName?: string; plan?: { credits?: number; type?: string }[] };
        const credits = j.plan?.[0]?.credits;
        key = { ok: true, detail: `Valid — Brevo account ${j.email ?? ''}${typeof credits === 'number' ? ` · ${credits} email credits left today` : ''}` };
      } else if (r.status === 401) {
        key = { ok: false, detail: 'Brevo rejected the API key (401). Create a new key: Brevo → SMTP & API → API Keys.' };
      } else {
        key = { ok: false, detail: `Brevo ${r.status}: ${body.slice(0, 160)}` };
      }
    } catch (e) {
      key = { ok: false, detail: `Could not reach Brevo: ${String(e).slice(0, 120)}` };
    }

    // 2 — is THIS sender address verified? An unverified sender is silently rejected.
    let sender = { ok: false, detail: 'Not checked (fix the API key first).' };
    if (key.ok) {
      try {
        const r = await fetch('https://api.brevo.com/v3/senders', { headers: H });
        const j = (await r.json().catch(() => ({}))) as { senders?: { email?: string; active?: boolean }[] };
        const list = j.senders ?? [];
        const hit = list.find((x) => (x.email || '').toLowerCase() === cfg.senderEmail.toLowerCase());
        if (!hit) {
          sender = {
            ok: false,
            detail: `“${cfg.senderEmail}” is NOT in your Brevo senders list${list.length ? ` (found: ${list.map((x) => x.email).join(', ').slice(0, 120)})` : ''}. Add it in Brevo → Senders & IP → Senders, then click the verification link Brevo emails you.`,
          };
        } else if (hit.active === false) {
          sender = { ok: false, detail: `“${cfg.senderEmail}” exists in Brevo but is not verified yet. Open the verification email Brevo sent to that address.` };
        } else {
          sender = { ok: true, detail: `“${cfg.senderEmail}” is verified in Brevo.` };
        }
      } catch (e) {
        sender = { ok: false, detail: `Could not read the sender list: ${String(e).slice(0, 120)}` };
      }
    }

    // 3 — is the sending domain authenticated (SPF/DKIM)? Not fatal, but without it
    //     marketing mail lands in spam, which looks exactly like "nothing arrived".
    let domain = { ok: false, detail: 'Not checked.' };
    if (key.ok) {
      const dom = cfg.senderEmail.split('@')[1] || '';
      try {
        const r = await fetch('https://api.brevo.com/v3/senders/domains', { headers: H });
        const j = (await r.json().catch(() => ({}))) as { domains?: { domain_name?: string; authenticated?: boolean; verified?: boolean }[] };
        const hit = (j.domains ?? []).find((d) => (d.domain_name || '').toLowerCase() === dom.toLowerCase());
        if (!hit) {
          domain = { ok: false, detail: `Domain “${dom}” is not authenticated in Brevo. Mail will send, but bulk campaigns will land in spam. Brevo → Senders & IP → Domains → Authenticate.` };
        } else if (hit.authenticated) {
          domain = { ok: true, detail: `Domain “${dom}” is authenticated (SPF/DKIM).` };
        } else {
          domain = { ok: false, detail: `Domain “${dom}” is added but NOT authenticated — add the DNS records Brevo gives you.` };
        }
      } catch {
        domain = { ok: false, detail: 'Could not read the domain list.' };
      }
    }

    const ok = key.ok && sender.ok;
    const advice = !key.ok
      ? 'Fix the API key first — nothing can send until Brevo accepts it.'
      : !sender.ok
        ? 'Brevo will reject every send until this exact sender address is verified.'
        : !domain.ok
          ? 'Sending works. But authenticate the domain (SPF/DKIM) before any bulk campaign, or your mail will land in spam.'
          : 'Everything checks out. If a test still doesn’t arrive, look in Spam / Promotions, and check Brevo → Transactional → Logs.';
    return { ok, key, sender, domain, advice };
  }
}

/** rt264: how a payment outside the gateways arrived. */
function cleanMethod(v: unknown): string {
  const m = String(v ?? '').toLowerCase();
  return ['wire', 'cash', 'check', 'zelle', 'other'].includes(m) ? m : 'other';
}

/** rt398: what one month's usage bills came to, across the platform. */
export interface CloseSummary {
  period: string;
  count: number;
  paid: number;
  open: number;
  /** Billed and still to collect, per currency (minor units). */
  totals: Record<string, { billedCents: number; openCents: number }>;
  /** Salons whose bill exists but was never emailed (no owner email). */
  notEmailed: string[];
}

export function closeSummary(period: string, rows: { tenantId: string; status: string; totalCents: number; currency: string; sentAt: Date | null }[]): CloseSummary {
  const out: CloseSummary = { period, count: 0, paid: 0, open: 0, totals: {}, notEmailed: [] };
  for (const r of rows) {
    if (r.status === 'VOID') continue;
    out.count += 1;
    const cur = String(r.currency || 'USD').toUpperCase();
    const t = (out.totals[cur] ??= { billedCents: 0, openCents: 0 });
    const cents = Math.max(0, Math.round(r.totalCents));
    t.billedCents += cents;
    if (r.status === 'PAID') out.paid += 1;
    else { out.open += 1; t.openCents += cents; }
    if (!r.sentAt && r.status !== 'PAID') out.notEmailed.push(r.tenantId);
  }
  return out;
}

export function closeLine(s: CloseSummary): string {
  const amt = (c: number, cur: string) => `${(c / 100).toFixed(2)} ${cur}`;
  const billed = Object.entries(s.totals).map(([cur, t]) => amt(t.billedCents, cur)).join(' + ');
  const open = Object.entries(s.totals).filter(([, t]) => t.openCents > 0).map(([cur, t]) => amt(t.openCents, cur)).join(' + ');
  return `${s.count} hoá đơn, tổng ${billed}. Đã thu ${s.paid}, chưa thu ${s.open}${open ? ` (${open})` : ''}.`
    + (s.notEmailed.length ? ` ${s.notEmailed.length} tiệm chưa có email chủ nên chưa gửi được.` : '');
}
