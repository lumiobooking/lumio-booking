import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { askedFromTranscript, askedNotBooked, CALL_ASK_OUTCOMES, dueForMessage, phoneKey, type AskRow } from './asked-not-booked';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { localeForCountry } from '../common/money';
import { AppointmentStatus, NotificationChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { bookingUrl } from '../common/public-url.util';
import { ReferralService } from '../referral/referral.service';
import { loadWaiting, waitingHtml, waitingLines, waitingText } from '../customer-account/waiting';
import { referralBlockHtml, referralBlockText, renderTemplatedEmailHtml } from '../notifications/email-template';
import {
  CAMPAIGN_SETTINGS_KEY,
  CampaignKey,
  CampaignMessage,
  CampaignSettings,
  DEFAULT_CAMPAIGN_SETTINGS,
  LapsedCampaign,
  campaignRelatedType,
  offerLabel,
  offerMoney,
  offerTeaser,
  CampaignOffer,
  DEFAULT_OFFER,
  CAMPAIGN_KEYS,
  THANKS_GAP_DAYS,
  letterWords,
} from './campaigns.constants';

/** Per salon: which askers the desk already dealt with (key → when). */
const ASKED_HANDLED_KEY = 'asked_not_booked';

/** What a PATCH may carry: every field optional, including inside the offer. */
type CampaignPatch = Partial<Omit<CampaignMessage, 'offer'>> & { offer?: Partial<CampaignOffer> };

const DAY = 86_400_000;
const SEND_CAP_PER_RUN = 300; // safety cap so a misconfig can't blast the whole list

type CustomerRow = { id: string; firstName: string; email: string | null; phone: string | null; smsConsent: boolean };

/**
 * %offer_block% / %offer_sms% / %offer% / %offer_code% / %offer_expiry%
 *
 * The block variants render a ready-made paragraph (or SMS fragment) so a salon
 * never has to lay the offer out by hand — and they render to NOTHING when the
 * offer is off, so a message never promises a gift that does not exist.
 */
/**
 * The booking link a campaign sends out. It carries UTM attribution AND the
 * offer code, so the customer never has to remember anything: they tap the
 * button, book, and the code rides along to the till.
 */
function campaignLink(slug: string | null | undefined, key: CampaignKey, o?: CampaignOffer | null): string {
  const base = bookingUrl(slug);
  const q = new URLSearchParams({ utm_source: 'lumio', utm_medium: 'campaign', utm_campaign: key });
  if (o?.enabled && o.code) q.set('offer', o.code.trim().toUpperCase());
  return `${base}?${q.toString()}`;
}

// The expiry date lands in a marketing text the SALON's customer reads, so it
// is written in the salon's language. Defaulted to en-US, so any caller that
// does not say otherwise sends exactly what it sent before.
function offerVars(o: CampaignOffer | undefined | null, locale = 'en-US', tz?: string, currency = 'USD'): Record<string, string> {
  const say = { locale, currency }; const vi = locale.startsWith('vi'); const label = offerLabel(o, say);
  if (!o?.enabled || !label) {
    return { offer: '', offer_code: '', offer_expiry: '', offer_block: '', offer_sms: '', offer_subject: '' };
  }
  const code = (o.code || '').trim().toUpperCase();
  const expiry = o.expiryDays > 0
    ? new Date(Date.now() + o.expiryDays * 24 * 60 * 60 * 1000).toLocaleDateString(locale, { month: 'long', day: 'numeric', ...(tz ? { timeZone: tz } : {}) })
    : '';
  const codeLine = code ? (vi ? ` Đưa mã ${code} tại tiệm.` : ` Show the code ${code} at the salon.`) : '';
  const expiryLine = expiry ? (vi ? ` Dùng đến hết ${expiry}.` : ` Valid through ${expiry}.`) : '';
  return {
    offer: label,
    offer_code: code,
    offer_expiry: expiry,
    offer_block: `${vi ? 'Tiệm tặng bạn' : 'Your welcome back gift'}: ${label}.${codeLine}${expiryLine}\n\n`,
    // Subject-line teaser: an offer nobody sees before opening does not exist.
    offer_subject: `${vi ? ', ' : ' — '}${offerTeaser(o, say)}`,
    offer_sms: vi ? `Tặng bạn: ${label}${code ? ` (mã ${code})` : ''}${expiry ? `, đến hết ${expiry}` : ''}. ` : `${label}${code ? ` (code ${code})` : ''}${expiry ? `, until ${expiry}` : ''}. `,
  };
}

function fillPct(template: string, data: Record<string, string>): string {
  return template.replace(/%(\w+)%/g, (_m, k: string) => (data[k] == null ? '' : String(data[k])));
}
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}
function bodyToHtml(text: string): string {
  const parts = text.split('\n').map((l) => (l.trim() ? `<p style="margin:0 0 10px">${escapeHtml(l)}</p>` : '')).join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#374151">${parts}</div>`;
}

/** The offer, as a box the eye lands on — code included, ready to read out at the counter. */
function offerBoxHtml(o: CampaignOffer | undefined | null, accent: string, locale = 'en-US', tz?: string, currency = 'USD'): string {
  const say = { locale, currency }; const vi = locale.startsWith('vi'); const label = offerLabel(o, say);
  if (!o?.enabled || !label) return '';
  const code = (o.code || '').trim().toUpperCase();
  const expiry = o.expiryDays > 0
    ? new Date(Date.now() + o.expiryDays * 24 * 60 * 60 * 1000).toLocaleDateString(locale, { month: 'long', day: 'numeric', ...(tz ? { timeZone: tz } : {}) })
    : '';
  // The headline is the value itself (5% OFF), because that is the only line a
  // skimming reader is guaranteed to see.
  const pc = Math.max(0, Math.min(90, o.value));
  const big = o.kind === 'percent' ? (vi ? `Giảm ${pc}%` : `${pc}% OFF`)
    : o.kind === 'amount' ? (vi ? `Giảm ${offerMoney(o.value, say)}` : `${offerMoney(o.value, say)} OFF`)
    : vi ? 'Quà cho bạn' : 'A GIFT FOR YOU';
  const sub = o.kind === 'gift' ? label : vi ? 'cho lần tới' : `on your next visit`;
  return `<table style="width:100%;border-collapse:collapse;margin:4px 0 20px;"><tr><td style="border:2px dashed ${escapeHtml(accent)};border-radius:14px;padding:20px;background:#fbfbff;text-align:center;">
    <div style="font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#8b93a7;">${vi ? 'Dành riêng cho bạn' : 'Just for you'}</div>
    <div style="font-size:34px;font-weight:800;color:${escapeHtml(accent)};line-height:1.15;margin:6px 0 2px;">${escapeHtml(big)}</div>
    <div style="font-size:15px;color:#374151;line-height:1.5;">${escapeHtml(sub)}</div>
    ${code ? `<div style="margin-top:14px;"><span style="display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:19px;font-weight:700;letter-spacing:3px;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 20px;">${escapeHtml(code)}</span></div>
      <div style="font-size:12.5px;color:#6b7280;margin-top:8px;">${vi ? 'Đặt lịch bằng nút bên dưới là được áp dụng tự động, hoặc đưa mã này tại tiệm.' : 'Book with the button below and it is applied automatically — or show this code at the salon.'}</div>` : ''}
    ${expiry ? `<div style="font-size:13px;color:#b45309;font-weight:600;margin-top:12px;">${vi ? 'Dùng đến hết' : 'Valid through'} ${escapeHtml(expiry)}</div>` : ''}
  </td></tr></table>`;
}

/**
 * Campaign email body as real HTML: paragraphs, the offer box where
 * %offer_block% sits, and one clear Book button — instead of the flat wall of
 * plain text these campaigns used to send.
 */
function campaignBodyHtml(template: string, pct: Record<string, string>, offer: CampaignOffer | undefined, accent: string, bookingLink: string, locale = 'en-US', tz?: string, waiting = '', currency = 'USD'): string {
  const MARK = '@@LUMIO_OFFER@@';
  const filled = fillPct(template, { ...pct, offer_block: MARK + '\n\n' });
  const paras = filled
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p style="margin:0 0 14px;color:#374151;font-size:15px;line-height:1.7;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const withOffer = paras.replace(new RegExp(`<p[^>]*>${MARK}</p>`), offerBoxHtml(offer, accent, locale, tz, currency));
  const cta = bookingLink
    ? `<table style="width:100%;border-collapse:collapse;margin:6px 0 4px;"><tr><td align="center">
        <a href="${escapeHtml(bookingLink)}" style="display:inline-block;background:${escapeHtml(accent)};color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 30px;border-radius:10px;">${locale.startsWith('vi') ? 'Đặt lịch' : 'Book my visit'}</a>
      </td></tr></table>`
    : '';
  return withOffer + waiting + cta;
}

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger('Campaigns');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly referral: ReferralService,
  ) {}

  private tid(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  /** Read a tenant's campaign settings, merged over defaults. */
  async getForTenant(tenantId: string): Promise<CampaignSettings> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: CAMPAIGN_SETTINGS_KEY } } });
    const stored = (row?.value as Partial<CampaignSettings>) ?? {};
    const d = DEFAULT_CAMPAIGN_SETTINGS;
    const mergeMsg = (cur: CampaignMessage, patch?: Partial<CampaignMessage>): CampaignMessage => ({ ...cur, ...(patch ?? {}) });
    return {
      sendHour: typeof stored.sendHour === 'number' ? Math.min(23, Math.max(0, stored.sendHour)) : d.sendHour,
      winBack: { ...mergeMsg(d.winBack, stored.winBack), daysSince: this.posInt(stored.winBack?.daysSince, d.winBack.daysSince) },
      reactivation: { ...mergeMsg(d.reactivation, stored.reactivation), daysSince: this.posInt(stored.reactivation?.daysSince, d.reactivation.daysSince) },
      birthday: mergeMsg(d.birthday, stored.birthday),
      askedNotBooked: { ...mergeMsg(d.askedNotBooked, stored.askedNotBooked), daysSince: Math.min(30, this.posInt(stored.askedNotBooked?.daysSince, d.askedNotBooked.daysSince)) },
      thanks: { ...mergeMsg(d.thanks, stored.thanks), daysSince: Math.min(14, this.posInt(stored.thanks?.daysSince, d.thanks.daysSince)) },
    };
  }

  async getSettings(user: AuthenticatedUser): Promise<CampaignSettings> {
    return this.getForTenant(this.tid(user));
  }

  /** Salon Admin updates campaign settings. Validates + clamps, then persists. */
  /** Sanitise an incoming offer: a bad percent or a stray code must never reach a customer. */
  private static sanitizeOffer(cur: CampaignOffer | undefined, p?: Partial<CampaignOffer>): CampaignOffer {
    const base: CampaignOffer = cur ?? { ...DEFAULT_OFFER };
    const kind = p?.kind === 'percent' || p?.kind === 'amount' || p?.kind === 'gift' ? p.kind : base.kind;
    const rawValue = typeof p?.value === 'number' ? p.value : base.value;
    const value = kind === 'percent'
      ? Math.min(90, Math.max(0, Math.round(rawValue)))
      : Math.max(0, Math.round(rawValue));
    return {
      enabled: typeof p?.enabled === 'boolean' ? p.enabled : base.enabled,
      kind,
      value,
      gift: (typeof p?.gift === 'string' ? p.gift : base.gift).slice(0, 120),
      // Codes are read aloud at the counter — keep them short, upper case, no spaces.
      code: (typeof p?.code === 'string' ? p.code : base.code).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16),
      expiryDays: Math.min(365, Math.max(0, Math.round(typeof p?.expiryDays === 'number' ? p.expiryDays : base.expiryDays))),
    };
  }

  async updateSettings(
    user: AuthenticatedUser,
    dto: {
      sendHour?: number;
      winBack?: CampaignPatch & { daysSince?: number };
      reactivation?: CampaignPatch & { daysSince?: number };
      birthday?: CampaignPatch;
      askedNotBooked?: CampaignPatch & { daysSince?: number };
      thanks?: CampaignPatch & { daysSince?: number };
    },
  ): Promise<CampaignSettings> {
    const tenantId = this.tid(user);
    const cur = await this.getForTenant(tenantId);
    const offerOf = (c?: CampaignOffer, p?: Partial<CampaignOffer>) => CampaignsService.sanitizeOffer(c, p);
    const msg = (c: CampaignMessage, p?: CampaignPatch): CampaignMessage => ({
      enabled: typeof p?.enabled === 'boolean' ? p.enabled : c.enabled,
      email: typeof p?.email === 'boolean' ? p.email : c.email,
      sms: typeof p?.sms === 'boolean' ? p.sms : c.sms,
      subject: typeof p?.subject === 'string' ? p.subject : c.subject,
      body: typeof p?.body === 'string' ? p.body : c.body,
      smsBody: typeof p?.smsBody === 'string' ? p.smsBody : c.smsBody,
      offer: offerOf(c.offer, p?.offer),
    });
    const next: CampaignSettings = {
      sendHour: typeof dto.sendHour === 'number' ? Math.min(23, Math.max(0, Math.round(dto.sendHour))) : cur.sendHour,
      winBack: { ...msg(cur.winBack, dto.winBack), daysSince: this.posInt(dto.winBack?.daysSince, cur.winBack.daysSince) },
      reactivation: { ...msg(cur.reactivation, dto.reactivation), daysSince: this.posInt(dto.reactivation?.daysSince, cur.reactivation.daysSince) },
      birthday: msg(cur.birthday, dto.birthday),
      askedNotBooked: { ...msg(cur.askedNotBooked, dto.askedNotBooked), daysSince: Math.min(30, this.posInt(dto.askedNotBooked?.daysSince, cur.askedNotBooked.daysSince)) },
      thanks: { ...msg(cur.thanks, dto.thanks), daysSince: Math.min(14, this.posInt(dto.thanks?.daysSince, cur.thanks.daysSince)) },
    };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: CAMPAIGN_SETTINGS_KEY } },
      update: { value: next as unknown as Prisma.InputJsonValue },
      create: { tenantId, key: CAMPAIGN_SETTINGS_KEY, value: next as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  /** Sends counted per campaign over the last 30 days (for the admin dashboard). */
  async getStats(user: AuthenticatedUser): Promise<Record<CampaignKey, number>> {
    const tenantId = this.tid(user);
    const since = new Date(Date.now() - 30 * DAY);
    const keys: CampaignKey[] = CAMPAIGN_KEYS;
    const rows = await this.prisma.notification.groupBy({
      by: ['relatedType'],
      where: { tenantId, createdAt: { gte: since }, relatedType: { in: keys.map(campaignRelatedType) } },
      _count: { _all: true },
    });
    const out: Record<CampaignKey, number> = { winBack: 0, reactivation: 0, birthday: 0, askedNotBooked: 0, thanks: 0 };
    for (const k of keys) {
      const r = rows.find((x) => x.relatedType === campaignRelatedType(k));
      out[k] = r?._count._all ?? 0;
    }
    return out;
  }

  /** Manual trigger (testing) — runs the tenant's enabled campaigns now, ignoring the send-hour gate. */
  async runNow(user: AuthenticatedUser): Promise<Record<CampaignKey, number>> {
    return this.runForTenant(this.tid(user), true);
  }

  /**
   * Send a SAMPLE of one campaign's message to the admin's own email/phone so they
   * can see the template + confirm delivery works — without waiting for a real
   * eligible customer. Ignores targeting/consent/dedup (it's a self-test). Returns
   * a per-channel status ('sent' | 'skipped' | 'error: …') so the UI can show why.
   */
  async testSend(
    user: AuthenticatedUser,
    dto: { campaign: CampaignKey; email?: string; phone?: string },
  ): Promise<{ email: string; sms: string }> {
    const tenantId = this.tid(user);
    const cs = await this.getForTenant(tenantId);
    let msg = cs[dto.campaign] as CampaignMessage;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, slug: true, contactEmail: true, contactPhone: true, branding: true, timezone: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    const n = await this.settings.getNotificationSettings(tenantId);
    const transport = this.buildTransport(n, tenant.name);
    const accent = this.settings.brandingFrom(tenant.branding).accentColor || '#6366f1';
    const locale = await this.customerLocale(tenantId);
    msg = letterWords(dto.campaign, msg, locale, await this.tradeOf(tenantId));
    const pct: Record<string, string> = {
      salon_name: tenant.name,
      salon_contact: tenant.contactPhone || tenant.contactEmail || '',
      booking_link: campaignLink(tenant.slug, dto.campaign, msg.offer),
      customer_name: 'Test',
      tz: tenant.timezone || '',
      ...offerVars(msg.offer, locale, tenant.timezone || undefined, await this.currencyOf(tenantId)),
    };
    const out = { email: 'skipped', sms: 'skipped' };

    const email = (dto.email ?? '').trim();
    if (email) {
      const bodyText = fillPct(msg.body, pct);
      const rec = await this.notifications.send({
        tenantId, channel: NotificationChannel.EMAIL, recipient: email,
        subject: `[TEST] ${fillPct(msg.subject, pct)}`, body: bodyText,
        html: renderTemplatedEmailHtml({
          salon: tenant.name,
          accent,
          contact: tenant.contactPhone || tenant.contactEmail || '',
          bodyText: campaignBodyHtml(msg.body, pct, msg.offer, accent, pct.booking_link, locale, pct.tz),
        }),
        smtp: transport.smtp, brevo: transport.brevo, gmail: transport.gmail,
        mailService: n.mailService, senderName: transport.senderName, replyTo: transport.replyTo,
        relatedType: 'campaign_test', relatedId: dto.campaign,
      });
      out.email = String(rec.status) === 'SENT' ? 'sent' : `error: ${rec.error || 'failed'}`;
    }

    const phone = (dto.phone ?? '').trim();
    if (phone) {
      const rec = await this.notifications.send({
        tenantId, channel: NotificationChannel.SMS, recipient: phone, twilio: n.twilio,
        body: `[TEST] ${fillPct(msg.smsBody, pct)}`, relatedType: 'campaign_test', relatedId: dto.campaign,
      });
      out.sms = String(rec.status) === 'SENT' ? 'sent' : `error: ${rec.error || 'failed'}`;
    }
    return out;
  }

  /** Scheduler entry: run every tenant whose campaigns are enabled, respecting each tenant's send hour. */
  async runDue(): Promise<{ sent: number }> {
    const rows = await this.prisma.setting.findMany({ where: { key: CAMPAIGN_SETTINGS_KEY }, select: { tenantId: true } });
    let sent = 0;
    for (const r of rows) {
      try {
        const c = await this.runForTenant(r.tenantId, false);
        sent += c.winBack + c.reactivation + c.birthday + c.askedNotBooked + c.thanks;
      } catch (e) {
        this.logger.warn(`Campaign run failed for tenant ${r.tenantId}: ${(e as Error).message}`);
      }
    }
    return { sent };
  }

  // ---- engine -------------------------------------------------------------

  private async runForTenant(tenantId: string, ignoreHour: boolean): Promise<Record<CampaignKey, number>> {
    const counts: Record<CampaignKey, number> = { winBack: 0, reactivation: 0, birthday: 0, askedNotBooked: 0, thanks: 0 };
    const cs = await this.getForTenant(tenantId);
    if (!cs.winBack.enabled && !cs.reactivation.enabled && !cs.birthday.enabled && !cs.askedNotBooked.enabled && !cs.thanks.enabled) return counts;

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, slug: true, contactEmail: true, contactPhone: true, timezone: true, branding: true },
    });
    if (!tenant) return counts;
    const tz = tenant.timezone || 'America/New_York';

    if (!ignoreHour) {
      const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: tz }).format(new Date()));
      if (hour !== cs.sendHour) return counts;
    }

    const n = await this.settings.getNotificationSettings(tenantId);
    const transport = this.buildTransport(n, tenant.name);
    const basePct: Record<string, string> = {
      tz,
      salon_name: tenant.name,
      salon_contact: tenant.contactPhone || tenant.contactEmail || '',
      booking_link: bookingUrl(tenant.slug),
      salon_slug: tenant.slug ?? '',
      // Carried through so the branded email shell uses the salon's own colour.
      accent_color: this.settings.brandingFrom(tenant.branding).accentColor || '#6366f1',
      // …and the language its customers read, for the dates inside the offer.
      locale: await this.customerLocale(tenantId),
      currency: await this.currencyOf(tenantId),
    };
    // Offer wording differs per campaign, so it is merged in per send below.
    let used = 0; const trade = await this.tradeOf(tenantId);

    // Counted from the last visit: come back (win-back, reactivation), and thank you the day after.
    for (const key of ['winBack', 'reactivation', 'thanks'] as const) {
      const camp = letterWords(key, cs[key], basePct.locale, trade);
      if (!camp.enabled || (!camp.email && !camp.sms) || used >= SEND_CAP_PER_RUN) continue;
      const ids = await this.lapsedCustomerIds(tenantId, camp.daysSince);
      if (ids.length === 0) continue;
      const dedupSince = new Date(Date.now() - (key === 'thanks' ? THANKS_GAP_DAYS : camp.daysSince) * DAY);
      const custs = await this.prisma.customer.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, firstName: true, email: true, phone: true, smsConsent: true } });
      for (const c of custs) {
        if (used >= SEND_CAP_PER_RUN) break;
        if (await this.alreadySent(tenantId, key, c.id, dedupSince)) continue;
        if (await this.sendToCustomer(tenantId, c, camp, key, basePct, transport, n)) { counts[key]++; used++; }
      }
    }

    // Birthday campaign — match today's tenant-local month/day to the stored birthdate.
    if (cs.birthday.enabled && (cs.birthday.email || cs.birthday.sms) && used < SEND_CAP_PER_RUN) {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'numeric', day: 'numeric' }).formatToParts(new Date());
      const month = Number(parts.find((p) => p.type === 'month')?.value);
      const day = Number(parts.find((p) => p.type === 'day')?.value);
      const yearStart = new Date(new Date().getFullYear(), 0, 1);
      const custs = await this.prisma.customer.findMany({ where: { tenantId, birthDate: { not: null } }, select: { id: true, firstName: true, email: true, phone: true, smsConsent: true, birthDate: true } });
      for (const c of custs) {
        if (used >= SEND_CAP_PER_RUN) break;
        const b = c.birthDate!;
        if (b.getUTCMonth() + 1 !== month || b.getUTCDate() !== day) continue;
        if (await this.alreadySent(tenantId, 'birthday', c.id, yearStart)) continue;
        if (await this.sendToCustomer(tenantId, c, letterWords('birthday', cs.birthday, basePct.locale, trade), 'birthday', basePct, transport, n)) { counts.birthday++; used++; }
      }
    }

    // Asked but never booked — KNOWN customers only (email, or SMS with consent).
    // A stranger who only exists as a page-scoped id is on the list for the
    // desk, never on an automatic send.
    const ask = letterWords('askedNotBooked', cs.askedNotBooked, basePct.locale, trade);
    if (ask.enabled && (ask.email || ask.sms) && used < SEND_CAP_PER_RUN) {
      const rows = dueForMessage(await this.askedRows(tenantId, ask.daysSince + 2), new Date(), ask.daysSince);
      const ids = new Set<string>(rows.map((r) => r.customerId).filter((x): x is string => !!x));
      // A hotline caller is reachable when their number belongs to one of THIS salon's customers.
      const callerKeys = rows.filter((r) => r.kind === 'call').map((r) => phoneKey(r.phone)).filter(Boolean);
      if (callerKeys.length) {
        const withPhone = await this.prisma.customer.findMany({ where: { tenantId, phone: { not: null } }, select: { id: true, phone: true } });
        for (const c of withPhone) if (callerKeys.includes(phoneKey(c.phone))) ids.add(c.id);
      }
      if (ids.size) {
        const custs = await this.prisma.customer.findMany({ where: { tenantId, id: { in: [...ids] } }, select: { id: true, firstName: true, email: true, phone: true, smsConsent: true } });
        const dedupSince = new Date(Date.now() - 30 * DAY);
        for (const c of custs) {
          if (used >= SEND_CAP_PER_RUN) break;
          if (await this.alreadySent(tenantId, 'askedNotBooked', c.id, dedupSince)) continue;
          if (await this.sendToCustomer(tenantId, c, ask, 'askedNotBooked', basePct, transport, n)) { counts.askedNotBooked++; used++; }
        }
      }
    }

    return counts;
  }

  // ---- asked but not booked ------------------------------------------------

  /** Everyone who asked in the last `days` and has not booked since — THIS salon's rows only. */
  private async askedRows(tenantId: string, days: number): Promise<AskRow[]> {
    const now = new Date();
    const since = new Date(now.getTime() - days * DAY);
    const [threads, calls, bookings, handledRow] = await Promise.all([
      this.prisma.messengerThread.findMany({
        where: { tenantId, lastCustomerAt: { gte: since } },
        select: { id: true, senderName: true, channel: true, lastText: true, lastCustomerAt: true, status: true, customerId: true, customer: { select: { firstName: true, phone: true, email: true } } },
        orderBy: { lastCustomerAt: 'desc' }, take: 500,
      }),
      this.prisma.voiceCall.findMany({
        where: { tenantId, createdAt: { gte: since }, fromNumber: { not: null }, outcome: { in: CALL_ASK_OUTCOMES } },
        select: { id: true, fromNumber: true, outcome: true, createdAt: true, transcript: true },
        orderBy: { createdAt: 'desc' }, take: 500,
      }).catch(() => []),
      this.prisma.appointment.findMany({
        where: { tenantId, OR: [{ createdAt: { gte: new Date(since.getTime() - 3 * DAY) } }, { startTime: { gte: now } }] },
        select: { customerId: true, createdAt: true, startTime: true, customer: { select: { phone: true } } },
        take: 5000,
      }),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: ASKED_HANDLED_KEY } } }),
    ]);
    return askedNotBooked({
      threads: threads.map((t) => ({ id: t.id, name: t.senderName, channel: t.channel, lastText: t.lastText, lastCustomerAt: t.lastCustomerAt, status: t.status, customerId: t.customerId, customer: t.customer })),
      calls: (calls as { id: string; fromNumber: string | null; outcome: string; createdAt: Date; transcript: unknown }[])
        .map((c) => ({ id: c.id, fromNumber: c.fromNumber, outcome: c.outcome, createdAt: c.createdAt, lastText: askedFromTranscript(c.transcript) })),
      bookings: bookings.map((b) => ({ customerId: b.customerId, createdAt: b.createdAt, startTime: b.startTime, phone: b.customer?.phone ?? null })),
      handled: ((handledRow?.value as { handled?: Record<string, string> } | null)?.handled) ?? {},
      now, days,
    });
  }

  /** The desk's list: who asked and has not booked (14 days by default). */
  async askedNotBookedList(user: AuthenticatedUser, days?: number): Promise<{ rows: AskRow[]; days: number }> {
    const tenantId = this.tid(user);
    const d = Math.min(60, Math.max(1, Math.round(Number(days) || 14)));
    return { rows: await this.askedRows(tenantId, d), days: d };
  }

  /** "Đã xử lý" — off the list until they ask again. Kept per salon, newest 500. */
  async markAskedHandled(user: AuthenticatedUser, key: string): Promise<{ ok: true }> {
    const tenantId = this.tid(user);
    if (!/^(chat|call):[\w-]{1,64}$/.test(String(key ?? ''))) throw new BadRequestException('Bad key');
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: ASKED_HANDLED_KEY } } });
    const cur = ((row?.value as { handled?: Record<string, string> } | null)?.handled) ?? {};
    const next = Object.fromEntries([...Object.entries({ ...cur, [key]: new Date().toISOString() })].sort((a, b) => b[1].localeCompare(a[1])).slice(0, 500));
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: ASKED_HANDLED_KEY } },
      update: { value: { handled: next } as unknown as Prisma.InputJsonValue },
      create: { tenantId, key: ASKED_HANDLED_KEY, value: { handled: next } as unknown as Prisma.InputJsonValue },
    });
    return { ok: true };
  }

  /** Customers whose most recent COMPLETED visit was ~daysSince ago and who have no later/upcoming appointment. */
  private async lapsedCustomerIds(tenantId: string, daysSince: number): Promise<string[]> {
    const now = Date.now();
    const upper = new Date(now - daysSince * DAY); // last visit must be before this
    const lower = new Date(now - (daysSince + 1) * DAY); // …and after this (a 1-day band, so each customer fires once)
    const grouped = await this.prisma.appointment.groupBy({
      by: ['customerId'],
      where: { tenantId, status: AppointmentStatus.COMPLETED },
      _max: { startTime: true },
    });
    const inSystem = new Set(grouped.map((g) => g.customerId));
    const ids = grouped
      .filter((g) => {
        const last = g._max?.startTime;
        return !!last && last >= lower && last < upper;
      })
      .map((g) => g.customerId);
    // Clients brought over from the old system with no visit here yet: their
    // last visit THERE is their last visit (customers/import-rows.ts).
    const imported = (await this.prisma.customer.findMany({
      where: { tenantId, lastVisitAt: { gte: lower, lt: upper } } as never,
      select: { id: true },
    }).catch(() => [])) as { id: string }[];
    for (const c of imported) if (!inSystem.has(c.id)) ids.push(c.id);
    if (ids.length === 0) return [];
    // Drop anyone with a later visit or an upcoming booking (they're already returning).
    const later = await this.prisma.appointment.findMany({
      where: { tenantId, customerId: { in: ids }, startTime: { gte: upper } },
      select: { customerId: true },
      distinct: ['customerId'],
    });
    const laterSet = new Set(later.map((l) => l.customerId));
    return ids.filter((id) => !laterSet.has(id));
  }

  private async alreadySent(tenantId: string, key: CampaignKey, customerId: string, since: Date): Promise<boolean> {
    const n = await this.prisma.notification.findFirst({
      where: { tenantId, relatedType: campaignRelatedType(key), relatedId: customerId, createdAt: { gte: since } },
      select: { id: true },
    });
    return !!n;
  }

  /**
   * Look up a promo code typed at the till. Codes are shared per campaign, so
   * this only answers "is this a live offer, and what is it worth" — the till
   * applies it. Returns null for unknown or disabled codes rather than throwing,
   * so a typo does not look like a system error to a cashier.
   */
  async lookupCode(user: AuthenticatedUser, rawCode: string) {
    const tenantId = this.tid(user);
    const code = (rawCode || '').trim().toUpperCase();
    if (!code) return null;
    const cs = await this.getForTenant(tenantId);
    const entries: Array<[CampaignKey, CampaignMessage]> = [
      ['winBack', cs.winBack],
      ['reactivation', cs.reactivation],
      ['birthday', cs.birthday],
      ['askedNotBooked', cs.askedNotBooked],
    ];
    for (const [key, camp] of entries) {
      const o = camp.offer;
      if (!o?.enabled || !o.code) continue;
      if (o.code.toUpperCase() !== code) continue;
      return {
        campaign: key,
        code: o.code.toUpperCase(),
        kind: o.kind,
        value: o.value,
        label: offerLabel(o, { locale: await this.customerLocale(tenantId), currency: await this.currencyOf(tenantId) }),
        // A gift is handed over, not deducted — the till must not discount it.
        appliesDiscount: o.kind !== 'gift',
      };
    }
    return null;
  }

  /** Send one customer their campaign message. SMS requires explicit consent; email requires an address. Returns true if anything was sent. */
  private async sendToCustomer(
    tenantId: string,
    c: CustomerRow,
    msg: CampaignMessage,
    key: CampaignKey,
    basePct: Record<string, string>,
    transport: ReturnType<CampaignsService['buildTransport']>,
    n: Awaited<ReturnType<SettingsService['getNotificationSettings']>>,
  ): Promise<boolean> {
    const locale = basePct.locale || 'en-US';
    const pct: Record<string, string> = {
      ...basePct,
      customer_name: c.firstName || (locale.startsWith('vi') ? 'bạn' : 'there'),
      booking_link: campaignLink(basePct.salon_slug, key, msg.offer),
      ...offerVars(msg.offer, locale, basePct.tz, basePct.currency),
    };
    const related = { relatedType: campaignRelatedType(key), relatedId: c.id };

    // These are MARKETING messages (birthday / win-back), sent only to customers
    // with an address or SMS consent — so a referral CTA is compliance-appropriate
    // on BOTH channels here (unlike transactional confirmations/reminders).
    let refHtml = '';
    let refTextEmail = '';
    let refSmsSuffix = '';
    try {
      const refs = await this.referral.getForTenant(tenantId);
      if (refs.enabled) {
        const linked = await this.referral.ensureLinkForCustomer(tenantId, c.id);
        if (linked) {
          const vi = locale.startsWith('vi'); const parts: string[] = [];
          if (vi) { if (refs.referrerPoints > 0) parts.push(`bạn được ${refs.referrerPoints} điểm`); if (refs.refereePoints > 0) parts.push(`bạn của bạn được ${refs.refereePoints} điểm`); }
          else if (refs.referrerPoints > 0) parts.push(`you'll earn ${refs.referrerPoints} points`);
          if (!vi && refs.refereePoints > 0) parts.push(`they'll get ${refs.refereePoints} to start`);
          const sub = vi ? `Gửi link của bạn cho người quen.${parts.length ? ` Khi họ đến lần đầu, ${parts.join(' và ')}.` : ''}` : parts.length
            ? `Share your personal link. When a friend books their first visit, ${parts.join(' and ')}.`
            : 'Share your personal link with friends who would love this salon.';
          const invite = { link: linked.link, headline: vi ? 'Rủ bạn đến tiệm' : 'Refer a friend', sub, ...(vi ? { button: 'Mời bạn', linkLabel: 'Link của bạn' } : {}) };
          refHtml = referralBlockHtml(invite, '#4f46e5');
          refTextEmail = `\n\n${referralBlockText(invite)}`;
          refSmsSuffix = vi ? ` Rủ bạn đến tiệm: ${linked.link}` : ` Refer a friend, you both get rewarded: ${linked.link}`;
        }
      }
    } catch { /* referral is optional — never block a campaign send */ }

    const jobs: Promise<unknown>[] = [];
    if (msg.email && c.email) {
      // rt726: what they already have here — a reason to come back that costs the salon nothing new.
      // Not for someone who only asked. The visit reward stays out beside an offer: a visit takes one discount.
      const waiting = key === 'askedNotBooked' ? [] : waitingLines(await loadWaiting(this.prisma, tenantId, c.id), locale, !msg.offer?.enabled);
      const bodyText = fillPct(msg.body, pct) + waitingText(waiting, locale);
      jobs.push(this.notifications.send({
        tenantId, channel: NotificationChannel.EMAIL, recipient: c.email,
        subject: fillPct(msg.subject, pct), body: bodyText + refTextEmail,
        html: renderTemplatedEmailHtml({
          salon: pct.salon_name,
          accent: pct.accent_color || '#6366f1',
          contact: pct.salon_contact,
          bodyText: campaignBodyHtml(msg.body, pct, msg.offer, pct.accent_color || '#6366f1', pct.booking_link, locale, pct.tz, waitingHtml(waiting, locale), pct.currency) + refHtml,
        }),
        smtp: transport.smtp, brevo: transport.brevo, gmail: transport.gmail,
        mailService: n.mailService, senderName: transport.senderName, replyTo: transport.replyTo, ...related,
      }));
    }
    if (msg.sms && c.phone && c.smsConsent) {
      // An advert, and it says so: the send path holds it outside the market's
      // allowed hours and past the per-number daily cap.
      jobs.push(this.notifications.send({ tenantId, channel: NotificationChannel.SMS, kind: 'marketing', recipient: c.phone, body: fillPct(msg.smsBody, pct) + refSmsSuffix, twilio: n.twilio, ...related }));
    }
    if (jobs.length === 0) return false;
    await Promise.allSettled(jobs);
    return true;
  }

  /** Build the salon's email transport (Gmail/Brevo/SMTP) from its notification settings. */
  /**
   * The language this salon's customers read, from the country it chose.
   * Unset answers en-US, i.e. what every campaign already sends today.
   */
  /** rt732: this salon's own trade, for the words of its letters. */
  private async tradeOf(tenantId: string): Promise<string> {
    try {
      const [t, row] = await Promise.all([this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }), this.prisma.setting.findFirst({ where: { tenantId, key: INDUSTRY_KEY }, select: { value: true } })]);
      return resolveIndustry(row?.value ?? null, t?.businessType);
    } catch { return 'NAIL'; }
  }
  /** The money this salon bills in, for the amount in its letters. */
  private async currencyOf(tenantId: string): Promise<string> {
    try { return String((await this.settings.getBookingRules(tenantId))?.currency || 'USD').toUpperCase(); } catch { return 'USD'; }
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
    return { senderName, replyTo, smtp, brevo, gmail };
  }

  private posInt(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : fallback;
  }
}
