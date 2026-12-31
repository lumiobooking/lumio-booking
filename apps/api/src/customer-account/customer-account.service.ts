import { samePersonOf } from '../common/same-person';
import { joinNeighbors, neighborDeal } from '../customers/neighbors';
import { cleanPerks, NEARBY_PERKS_KEY, perksAfter } from '../settings/nearby-perks';
import { cleanOffers, NEW_OFFERS_KEY } from '../settings/new-client-offers';
import { kitOf } from '../settings/trade-kit';
import { lineOf, redoFor, redoSaid, standingById } from '../promotions/new-offer-read';
import { dealsFor, type Deals } from './deals';
import { loadPromos } from '../promotions/promo-read';
import { runningOn } from '../promotions/promo-run';
import { salonYmd } from '../settings/promo-window';
import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { newShareToken } from '../gift-cards/gift-share';
import { GIFT_THEME_KEY, cleanGiftTheme } from '../gift-cards/gift-card-theme';
import { AppointmentStatus, NotificationChannel, TenantStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReferralService } from '../referral/referral.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { BookingsService } from '../bookings/bookings.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { signingSecret } from '../common/secret.util';
import { randomBytes } from 'crypto';
import { publicWebBase } from '../common/public-url.util';
import { samePhone } from '../customers/record-alerts';
import { contactKey, keysOf, showKey } from '../customers/contact-keys';
import { CAMPAIGN_KEYS, campaignRelatedType, offerLabel, type CampaignOffer } from '../campaigns/campaigns.constants';
import {
  CODE_MAX_TRIES, CODE_TTL_MS, giftCardMessage, type Contact, cardIsTheirs, codeMessage, hashCode, heldOffers,
  UPSELL_KEY, applyUpsell, tradeUpsell, CLIENT_APP_KEY, needsRenew, signHandoff, verifyHandoff, useHandoff, bookedTogether, visitsOf, cleanUpsell, maskContact, newCode, parseContact, pointsView, sameHash, signSession, verifySession,
} from './customer-account';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const OPEN: AppointmentStatus[] = [AppointmentStatus.PENDING, AppointmentStatus.ASSIGNED, AppointmentStatus.ACCEPTED, AppointmentStatus.CONFIRMED];
const DONE: AppointmentStatus[] = [AppointmentStatus.ARRIVED, AppointmentStatus.COMPLETED];

/**
 * rt432 — the salon client's own account. Sign in with the phone or email
 * they booked with and a 6-digit code; see their appointments, points,
 * gift cards, codes, and their invite-a-friend link. Everything is read
 * through (tenantId, customerId) taken from the signed session, never from
 * the request body.
 */
@Injectable()
export class CustomerAccountService {
  private readonly logger = new Logger(CustomerAccountService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly referral: ReferralService,
    private readonly campaigns: CampaignsService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  private async openTenant(slug: string) {
    const t = await this.prisma.tenant.findFirst({
      where: { slug: String(slug || '').slice(0, 80), deletedAt: null },
      select: { id: true, name: true, slug: true, timezone: true, status: true, billingExempt: true, accessUntil: true },
    });
    if (!t || t.status !== TenantStatus.ACTIVE || (!t.billingExempt && t.accessUntil && t.accessUntil.getTime() < Date.now())) throw new NotFoundException('Salon not found');
    return t;
  }

  private async country(tenantId: string): Promise<string> {
    const extra = await this.prisma.setting.findFirst({ where: { tenantId, key: 'company_extra' }, select: { value: true } }).catch(() => null);
    return String((extra?.value as { country?: string } | null)?.country ?? '');
  }

  /** The client the typed contact belongs to, at this salon only. */
  /**
   * The client the typed contact belongs to, at this salon only. A phone is
   * matched on its last digits however it was typed or stored (+1 (780)…,
   * 780-…, 0412…), an email whatever its capitals.
   */
  private async findCustomer(tenantId: string, _tz: string, c: NonNullable<Contact>) {
    const select = { id: true, firstName: true, phone: true, email: true } as const;
    if (c.kind === 'email') {
      const hit = await this.prisma.customer.findFirst({ where: { tenantId, email: { equals: c.value, mode: 'insensitive' } }, select, orderBy: [{ lastVisitAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }] });
      return hit ?? (await this.byOtherContact(tenantId, c.value)) ?? this.byConfirmation(tenantId, c);
    }
    const rows = await this.phoneMatches(tenantId, c.value);
    return rows[0] ?? (await this.byOtherContact(tenantId, c.value)) ?? this.byConfirmation(tenantId, c);
  }

  /** rt486: the contact a merged profile brought with it (an old number, another email). */
  private async byOtherContact(tenantId: string, value: string) {
    const key = contactKey(value);
    if (!key) return null;
    const hit: Row | null = await Promise.resolve(this.db.customer.findFirst({
      where: { tenantId, otherContacts: { has: key } },
      select: { id: true, firstName: true, phone: true, email: true }, orderBy: { createdAt: 'asc' },
    })).catch(() => null);
    return hit ?? null;
  }

  /**
   * rt445 — the contact is on no profile, but a booking confirmation was sent
   * to it (an email already used by another profile is not copied onto the new
   * one when the phone differs). The client still gets in: to the profile of
   * the newest booking confirmed to that email or phone, at this salon only.
   */
  private async byConfirmation(tenantId: string, c: NonNullable<Contact>) {
    const isEmail = c.kind === 'email';
    const tail = c.value.replace(/\D/g, '').slice(-7);
    if (!isEmail && tail.length < 7) return null;
    const rows: Row[] = await this.db.notification.findMany({
      where: {
        tenantId, relatedType: 'appointment', relatedId: { not: null }, status: { not: 'FAILED' },
        recipient: isEmail ? { equals: c.value, mode: 'insensitive' } : { endsWith: tail },
        createdAt: { gte: new Date(Date.now() - 400 * 86400_000) },
      },
      select: { relatedId: true, recipient: true }, orderBy: { createdAt: 'desc' }, take: 20,
    }).catch(() => []);
    for (const r of rows) {
      if (!isEmail && !samePhone(String(r.recipient ?? ''), c.value)) continue;
      const a: Row | null = await this.db.appointment.findFirst({ where: { id: String(r.relatedId), tenantId }, select: { customerId: true } });
      if (!a?.customerId) continue;
      const cust = await this.prisma.customer.findFirst({ where: { id: a.customerId, tenantId }, select: { id: true, firstName: true, phone: true, email: true } });
      if (cust) return cust;
    }
    return null;
  }

  /** Every profile at this salon whose phone is this number, most used first. */
  private async phoneMatches(tenantId: string, phone: string) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7) return [];
    const rows = await this.prisma.customer.findMany({
      where: { tenantId, phone: { endsWith: digits.slice(-4) } },
      select: { id: true, firstName: true, phone: true, email: true },
      orderBy: [{ lastVisitAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }], take: 200,
    });
    return rows.filter((r) => samePhone(phone, r.phone));
  }

  /**
   * One person can have more than one profile at a salon (booked once with a
   * new email, once from the counter by phone). The account shows all the
   * profiles that share the signed-in profile's email or phone, and every
   * booking whose confirmation went to that email or phone.
   */
  private async samePerson(tenantId: string, c: { id: string; email: string | null; phone: string | null; otherContacts?: string[] | null }) {
    const ids = new Set<string>([c.id]);
    // rt486: the person's contacts are the profile's phone and email plus the
    // ones a merge kept ("other contacts"). Each one finds profiles the same way.
    const keys = keysOf(c);
    const emails = keys.filter((k) => k.startsWith('e:')).map((k) => k.slice(2));
    const phones = [c.phone, ...keys.filter((k) => k.startsWith('p:') && k !== contactKey(c.phone)).map((k) => k.slice(2))].filter((x): x is string => !!x);
    for (const e of emails) {
      const byEmail = await this.prisma.customer.findMany({ where: { tenantId, email: { equals: e, mode: 'insensitive' } }, select: { id: true } });
      byEmail.forEach((x) => ids.add(x.id));
    }
    for (const p of phones) (await this.phoneMatches(tenantId, p)).forEach((x) => ids.add(x.id));
    if (keys.length) {
      const carried: Row[] = await Promise.resolve(this.db.customer.findMany({ where: { tenantId, otherContacts: { hasSome: keys } }, select: { id: true }, take: 50 })).catch(() => []);
      (carried ?? []).forEach((x) => ids.add(String(x.id)));
    }
    const apptIds = new Set<string>();
    const or: Row[] = [];
    for (const e of emails) or.push({ recipient: { equals: e, mode: 'insensitive' } });
    const tails = [...new Set(phones.map((p) => p.replace(/\D/g, '').slice(-7)).filter((t) => t.length === 7))];
    for (const tail of tails) or.push({ recipient: { endsWith: tail } });
    if (or.length) {
      const rows: Row[] = await this.db.notification.findMany({
        where: { tenantId, relatedType: 'appointment', relatedId: { not: null }, OR: or, createdAt: { gte: new Date(Date.now() - 400 * 86400_000) } },
        select: { relatedId: true, recipient: true }, take: 500,
      }).catch(() => []);
      for (const r of rows) {
        const rc = String(r.recipient ?? '');
        if (rc.includes('@') ? emails.includes(rc.toLowerCase()) : phones.some((p) => samePhone(rc, p))) apptIds.add(String(r.relatedId));
      }
    }
    return { ids: [...ids], apptIds: [...apptIds] };
  }

  /**
   * Send a sign-in code. The answer is the same whether or not the number is
   * rt442: a number or email the salon has never seen gets a plain answer
   * ("not on file at this salon") instead of a silent "sent" — owners and
   * clients were left waiting for a code that was never going to come. The
   * per-IP rate limit keeps it from being used to list the salon's clients.
   */
  async sendCode(slug: string, rawContact: unknown) {
    const contact = parseContact(rawContact);
    if (!contact) throw new BadRequestException('Nhập số điện thoại hoặc email bạn đã dùng khi đặt lịch.');
    const t = await this.openTenant(slug);
    const answer = { sent: true, to: maskContact(contact), via: contact.kind };
    const cust = await this.findCustomer(t.id, t.timezone, contact);
    if (!cust) return { sent: false, notFound: true, to: maskContact(contact), via: contact.kind };

    const since = new Date(Date.now() - 60 * 60_000);
    const recent: Row[] = await this.db.customerLoginCode.findMany({ where: { tenantId: t.id, customerId: cust.id, createdAt: { gte: since } }, select: { createdAt: true }, orderBy: { createdAt: 'desc' } });
    if (recent.length && Date.now() - new Date(recent[0].createdAt).getTime() < 45_000) {
      throw new HttpException('Mã vừa được gửi. Đợi một chút rồi thử lại.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (recent.length >= 5) throw new HttpException('Bạn đã yêu cầu nhiều mã. Thử lại sau 1 giờ.', HttpStatus.TOO_MANY_REQUESTS);

    const code = newCode();
    const row = await this.db.customerLoginCode.create({
      data: { tenantId: t.id, customerId: cust.id, codeHash: hashCode(signingSecret(), t.id, cust.id, code), channel: contact.kind, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
      select: { id: true },
    });
    const lang = (await this.country(t.id)).toUpperCase() === 'VN' ? 'vi' : 'en';
    const msg = codeMessage(lang, t.name, code);
    const n = await this.settings.getNotificationSettings(t.id);
    const related = { relatedType: 'customer_login', relatedId: row.id };
    try {
      if (contact.kind === 'phone') {
        // Sent to the number the client typed (it matched the profile on its last digits).
        const r = (await this.notifications.send({ tenantId: t.id, channel: NotificationChannel.SMS, recipient: contact.value, body: msg.sms, twilio: n.twilio, ...related } as never)) as { status?: string } | null;
        if (r?.status === 'FAILED') return { sent: false, failed: true, to: maskContact(contact), via: contact.kind };
      } else {
        const senderName = n.senderName || t.name;
        const replyTo = n.replyTo || n.senderEmail || undefined;
        const smtp = n.smtp.user && n.smtp.pass ? { host: n.smtp.host, port: n.smtp.port, user: n.smtp.user, pass: n.smtp.pass, secure: n.smtp.secure, replyTo: n.replyTo || undefined, from: `${senderName} <${n.senderEmail || n.smtp.user}>` } : undefined;
        const brevo = n.brevo.apiKey && n.senderEmail ? { apiKey: n.brevo.apiKey, senderEmail: n.senderEmail, replyTo: n.replyTo || undefined, senderName: n.brevo.senderName || senderName } : undefined;
        const gmail = n.gmail.clientId && n.gmail.clientSecret && n.gmail.refreshToken && n.gmail.senderEmail
          ? { clientId: n.gmail.clientId, clientSecret: n.gmail.clientSecret, refreshToken: n.gmail.refreshToken, senderEmail: n.gmail.senderEmail, senderName, replyTo } : undefined;
        const html = `<p>${msg.text.split('\n')[0].replace(code, `<b style="font-size:22px;letter-spacing:4px">${code}</b>`)}</p><p style="color:#64748b">${msg.text.split('\n')[1]}</p>`;
        await this.notifications.send({ tenantId: t.id, channel: NotificationChannel.EMAIL, recipient: contact.value, subject: msg.subject, body: msg.text, html, smtp, brevo, gmail, mailService: n.mailService, senderName, replyTo, ...related } as never);
      }
    } catch (e) {
      this.logger.warn(`login code ${t.id}: ${(e as Error).message}`);
    }
    return answer;
  }

  /** Check the code and open a 30-day session. Five wrong tries burn the code. */
  async verify(slug: string, rawContact: unknown, rawCode: unknown) {
    const contact = parseContact(rawContact);
    const code = String(rawCode ?? '').replace(/\D/g, '');
    const fail = () => new UnauthorizedException('Mã không đúng hoặc đã hết hạn. Bấm "Gửi lại mã".');
    if (!contact || code.length !== 6) throw fail();
    const t = await this.openTenant(slug);
    const cust = await this.findCustomer(t.id, t.timezone, contact);
    if (!cust) throw fail();
    const row: Row = await this.db.customerLoginCode.findFirst({
      where: { tenantId: t.id, customerId: cust.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.attempts >= CODE_MAX_TRIES) throw fail();
    if (!sameHash(row.codeHash, hashCode(signingSecret(), t.id, cust.id, code))) {
      await this.db.customerLoginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      throw fail();
    }
    await this.db.customerLoginCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await this.audit.log({ tenantId: t.id, userId: null, action: 'customer.account_login', resourceType: 'customer', resourceId: cust.id, metadata: { via: contact.kind } });
    return { token: signSession(signingSecret(), t.id, cust.id), firstName: cust.firstName };
  }

  /** The session, checked against the salon in the address: a token from one salon never opens another. */
  private async session(slug: string, token: unknown) {
    const s = verifySession(signingSecret(), token);
    if (!s) throw new UnauthorizedException('Phiên đăng nhập đã hết. Đăng nhập lại.');
    const t = await this.openTenant(slug);
    if (t.id !== s.tenantId) throw new UnauthorizedException('Phiên đăng nhập đã hết. Đăng nhập lại.');
    const c: { id: string; firstName: string; lastName: string | null; phone: string | null; email: string | null; otherContacts?: string[] | null; loyaltyPoints: number; referralCode: string | null } | null = await this.db.customer.findFirst({
      where: { id: s.customerId, tenantId: t.id },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true, otherContacts: true, loyaltyPoints: true, referralCode: true },
    });
    if (!c) throw new UnauthorizedException('Phiên đăng nhập đã hết. Đăng nhập lại.');
    return { t, c, s };
  }

  /**
   * rt462 — "Thêm tiệm vào màn hình điện thoại". The signed-in client gets a
   * one-time link; the icon on their home screen opens with it and is signed
   * in from then on (a phone keeps the home-screen app's storage apart from
   * the browser's, so the session cannot simply be shared).
   */
  async appLink(slug: string, token: unknown) {
    const { t, c } = await this.session(slug, token);
    return { h: signHandoff(signingSecret(), t.id, c.id, randomBytes(9).toString('base64url')) };
  }

  /** The icon opened for the first time: trade the one-time link for a long session. */
  async appStart(slug: string, h: unknown) {
    const d = verifyHandoff(signingSecret(), h);
    const fail = () => new UnauthorizedException('Link đã dùng hoặc hết hạn. Đăng nhập bằng số điện thoại hoặc email.');
    if (!d) throw fail();
    const t = await this.openTenant(slug);
    if (t.id !== d.tenantId) throw fail();
    const c = await this.prisma.customer.findFirst({ where: { id: d.customerId, tenantId: t.id }, select: { id: true, firstName: true } });
    if (!c) throw fail();
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId: t.id, key: CLIENT_APP_KEY } } }).catch(() => null);
    const next = useHandoff(row?.value, d.nonce, c.id);
    if (!next) throw fail();
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId: t.id, key: CLIENT_APP_KEY } },
      create: { tenantId: t.id, key: CLIENT_APP_KEY, value: next },
      update: { value: next },
    });
    return { token: signSession(signingSecret(), t.id, c.id, Date.now(), true), firstName: c.firstName };
  }

  /** rt462 — the owner's page: the QR to print and how many clients have the salon on their phone. */
  async appAdmin(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId }, select: { slug: true, name: true } });
    if (!t) throw new NotFoundException('Salon not found');
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_APP_KEY } } }).catch(() => null);
    const installs = Object.values(((row?.value ?? {}) as { installs?: Record<string, string> }).installs ?? {});
    const since = Date.now() - 30 * 86400_000;
    const perks = await this.settings.getNearbyPerks?.(tenantId).catch(() => null);
    const loyalty = perks?.hood.enabled ? await this.settings.getLoyaltySettings(tenantId).catch(() => null) : null;
    const neighbors = perks?.hood.enabled ? await this.db.customer.count({ where: { tenantId, neighborAt: { not: null } } }).catch(() => 0) : 0;
    return {
      name: t.name,
      // rt728: the code for the window and the shops around: it opens the booking page, where a neighbour joins
      neighbor: perks?.hood.enabled ? { url: `${publicWebBase()}/book/${t.slug}?utm_source=neighbor&utm_medium=qr`, count: neighbors, ...neighborDeal(perks, false, loyalty?.enabled === true, Number(loyalty?.redeemCentsPerPoint) || 0) } : null,
      url: `${publicWebBase()}/c/${t.slug}?src=qr`,
      installs: installs.length,
      last30: installs.filter((x) => new Date(x).getTime() >= since).length,
    };
  }

  /**
   * rt464 — ONE wallet, read the same way for the client's own page and for
   * the salon. The client never creates an account: every profile of this
   * salon with the same phone or email is the same person, so points, gift
   * cards made out to that phone or email, held offers and invites add up on
   * their own from every booking.
   */
  private async walletOf(t: { id: string; slug: string }, c: { id: string; email: string | null; phone: string | null; otherContacts?: string[] | null }, now = new Date()) {
    const person = await this.samePerson(t.id, c);
    const [loyalty, txs, cards, sentRows, campaignCfg, refCfg, referred, rewarded, profiles] = await Promise.all([
      this.settings.getLoyaltySettings(t.id),
      this.db.loyaltyTransaction.findMany({ where: { tenantId: t.id, customerId: { in: person.ids } }, select: { points: true, reason: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 12 }),
      this.db.giftCard.findMany({ where: { tenantId: t.id, status: 'ACTIVE', balanceCents: { gt: 0 }, recipientContact: { not: null } }, select: { id: true, code: true, balanceCents: true, initialCents: true, currency: true, expiresAt: true, recipientContact: true, recipientName: true, createdAt: true }, take: 2000 }),
      this.db.notification.findMany({ where: { tenantId: t.id, relatedId: { in: person.ids }, relatedType: { in: CAMPAIGN_KEYS.map(campaignRelatedType) }, status: { not: 'FAILED' }, createdAt: { gte: new Date(now.getTime() - 180 * 86400_000) } }, select: { relatedType: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 40 }).catch(() => []),
      this.campaigns.getForTenant(t.id),
      this.referral.getForTenant(t.id),
      this.prisma.customer.count({ where: { tenantId: t.id, referredById: { in: person.ids } } }),
      this.prisma.customer.count({ where: { tenantId: t.id, referredById: { in: person.ids }, referralRewardedAt: { not: null } } }),
      this.db.customer.findMany({ where: { tenantId: t.id, id: { in: person.ids } }, select: { email: true, phone: true, otherContacts: true, loyaltyPoints: true } }),
    ]);
    // rt753: an offer reads in the salon's own money and its clients' language
    const money = String((await Promise.resolve(this.settings.getBookingRules?.(t.id)).catch(() => null))?.currency ?? 'USD').toUpperCase(); const offerSay = { locale: money === 'VND' ? 'vi-VN' : 'en-US', currency: money };
    const offers = Object.fromEntries(CAMPAIGN_KEYS.map((k) => [campaignRelatedType(k), (campaignCfg as Row)[k]?.offer as CampaignOffer | undefined]));
    const held = heldOffers((sentRows as Row[]).map((r) => ({ key: r.relatedType, at: new Date(r.createdAt) })), offers, (o) => offerLabel(o as CampaignOffer, offerSay), now)
      .map((o) => ({ ...o, bookUrl: `${publicWebBase()}/book/${t.slug}?offer=${encodeURIComponent(o.code)}` }));
    const link = refCfg.enabled ? await this.referral.ensureLinkForCustomer(t.id, c.id).catch(() => null) : null;
    const mineCards = (cards as Row[]).filter((g) => (profiles as Row[]).some((x) => cardIsTheirs(g.recipientContact, x.phone, x.email)
      || (Array.isArray(x.otherContacts) && x.otherContacts.includes(contactKey(g.recipientContact) ?? '-'))))
      .filter((g) => !g.expiresAt || new Date(g.expiresAt) > now);
    return {
      person,
      points: { ...pointsView((profiles as Row[]).reduce((a, x) => a + Number(x.loyaltyPoints || 0), 0), loyalty), history: (txs as Row[]).map((x) => ({ points: x.points, reason: x.reason, at: x.createdAt })) },
      giftCards: mineCards,
      offers: held,
      referral: refCfg.enabled
        ? { enabled: true as const, link: link?.link ?? null, code: link?.code ?? null, youGet: refCfg.referrerPoints, friendGets: refCfg.refereePoints, invited: referred, rewarded }
        : { enabled: false as const },
    };
  }

  /**
   * rt464 — the salon's view of one client: the same wallet the client sees
   * (points, gift cards, offers, invites), whether they use the account page
   * or the icon on their phone, and the salon's own records only.
   */
  async adminWallet(user: AuthenticatedUser, customerId: string) {
    const tenantId = this.scope(user);
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId }, select: { id: true, slug: true } });
    const c: { id: string; email: string | null; phone: string | null; otherContacts?: string[] | null } | null = t ? await this.db.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true, email: true, phone: true, otherContacts: true } }) : null;
    if (!t || !c) throw new NotFoundException('Customer not found');
    const w = await this.walletOf(t, c);
    const app: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_APP_KEY } } }).catch(() => null);
    const installs = ((app?.value ?? {}) as { installs?: Record<string, string> }).installs ?? {};
    const appSince = w.person.ids.map((id) => installs[id]).filter(Boolean).sort()[0] ?? null;
    return {
      points: w.points,
      giftCards: w.giftCards.map((g: Row) => ({ id: g.id, code: g.code, balanceCents: g.balanceCents, initialCents: g.initialCents, currency: g.currency, expiresAt: g.expiresAt, recipientName: g.recipientName, createdAt: g.createdAt })),
      offers: w.offers.map((o) => ({ label: o.label, code: o.code, until: o.until })),
      referral: w.referral,
      linkedProfiles: w.person.ids.length,
      app: { has: !!appSince, since: appSince },
      contact: c.phone || c.email || null,
      otherContacts: (c.otherContacts ?? []).map(showKey),
      accountUrl: `${publicWebBase()}/c/${t.slug}`,
    };
  }

  /**
   * rt465 — "Bạn vừa nhận thẻ quà". One message to whoever the card is made out
   * to (the client, or the friend a client bought it for), with the link to
   * their wallet. SMS goes through the salon's usual sender and limits.
   */
  async notifyGiftCard(user: AuthenticatedUser, code: string) {
    const tenantId = this.scope(user);
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId }, select: { id: true, name: true, slug: true } });
    const card = t ? await this.db.giftCard.findFirst({ where: { tenantId, code: String(code ?? '').trim().toUpperCase() }, select: { id: true, code: true, balanceCents: true, currency: true, recipientName: true, recipientContact: true, expiresAt: true } }) : null;
    if (!t || !card) throw new NotFoundException('Gift card not found');
    const contact = parseContact(card.recipientContact);
    if (!contact) throw new BadRequestException('Thẻ chưa có số điện thoại hoặc email người nhận.');
    const vi = (await this.country(t.id)).toUpperCase() === 'VN';
    // rt532: the recipient's own gift page (the giver's message, the card, a button to book), not the bare wallet.
    const share: Row = await this.db.giftCard.findFirst({ where: { id: card.id, tenantId }, select: { shareToken: true } }).catch(() => null);
    let token: string | null = share?.shareToken ?? null;
    if (!token) { token = newShareToken(); await this.db.giftCard.update({ where: { id: card.id }, data: { shareToken: token } }).catch(() => { token = null; }); }
    const msg = giftCardMessage(vi ? 'vi' : 'en', t.name, card.balanceCents, card.currency, card.code, card.recipientName, token ? `${publicWebBase()}/g/${token}` : `${publicWebBase()}/c/${t.slug}`);
    const n = await this.settings.getNotificationSettings(t.id);
    const related = { relatedType: 'gift_card', relatedId: card.id };
    let status = 'SENT';
    if (contact.kind === 'phone') {
      const r = (await this.notifications.send({ tenantId: t.id, channel: NotificationChannel.SMS, recipient: contact.value, body: msg.sms, twilio: n.twilio, ...related } as never).catch(() => ({ status: 'FAILED' }))) as { status?: string } | null;
      status = r?.status ?? 'SENT';
    } else {
      const senderName = n.senderName || t.name;
      const replyTo = n.replyTo || n.senderEmail || undefined;
      const smtp = n.smtp.user && n.smtp.pass ? { host: n.smtp.host, port: n.smtp.port, user: n.smtp.user, pass: n.smtp.pass, secure: n.smtp.secure, replyTo: n.replyTo || undefined, from: `${senderName} <${n.senderEmail || n.smtp.user}>` } : undefined;
      const brevo = n.brevo.apiKey && n.senderEmail ? { apiKey: n.brevo.apiKey, senderEmail: n.senderEmail, replyTo: n.replyTo || undefined, senderName: n.brevo.senderName || senderName } : undefined;
      const gmail = n.gmail.clientId && n.gmail.clientSecret && n.gmail.refreshToken && n.gmail.senderEmail
        ? { clientId: n.gmail.clientId, clientSecret: n.gmail.clientSecret, refreshToken: n.gmail.refreshToken, senderEmail: n.gmail.senderEmail, senderName, replyTo } : undefined;
      const r = (await this.notifications.send({ tenantId: t.id, channel: NotificationChannel.EMAIL, recipient: contact.value, subject: msg.subject, body: msg.text, smtp, brevo, gmail, mailService: n.mailService, senderName, replyTo, ...related } as never).catch(() => ({ status: 'FAILED' }))) as { status?: string } | null;
      status = r?.status ?? 'SENT';
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'gift_card.notified', resourceType: 'gift_card', resourceId: card.id, metadata: { via: contact.kind, status } }).catch(() => undefined);
    return { sent: status !== 'FAILED', via: contact.kind, to: maskContact(contact) };
  }

  async me(slug: string, token: unknown) {
    const { t, c, s } = await this.session(slug, token);
    const now = new Date();
    const apptSelect = {
      id: true, startTime: true, status: true, priceCents: true, currency: true, serviceId: true, addons: true,
      service: { select: { name: true } }, assignedStaff: { select: { id: true, firstName: true, isActive: true } },
    };
    const w = await this.walletOf(t, c, now);
    const giftThemeRow: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId: t.id, key: GIFT_THEME_KEY } } }).catch(() => null);
    const person = w.person;
    const mine = { tenantId: t.id, OR: [{ customerId: { in: person.ids } }, ...(person.apptIds.length ? [{ id: { in: person.apptIds } }] : [])] };
    const [upcoming, past, tillRows] = await Promise.all([
      this.db.appointment.findMany({ where: { ...mine, status: { in: OPEN }, startTime: { gte: new Date(now.getTime() - 2 * 3600_000) } }, select: apptSelect, orderBy: { startTime: 'asc' }, take: 10 }),
      this.db.appointment.findMany({ where: { ...mine, status: { in: DONE } }, select: apptSelect, orderBy: { startTime: 'desc' }, take: 10 }),
      // rt465: a walk-in paid at the till is a visit too (no booking behind it).
      this.db.order.findMany({
        where: { tenantId: t.id, customerId: { in: person.ids }, status: 'PAID', appointmentId: null, appointmentIds: { isEmpty: true } },
        select: { createdAt: true, paidAt: true, totalCents: true, currency: true, items: { select: { kind: true, name: true, serviceId: true, staffMemberId: true } } },
        orderBy: { createdAt: 'desc' }, take: 10,
      }).catch(() => []),
    ]);
    const staffIds = [...new Set((tillRows as Row[]).flatMap((o) => (o.items as Row[]).map((i) => i.staffMemberId).filter(Boolean)))] as string[];
    const staffRows: Row[] = staffIds.length ? await this.db.staffMember.findMany({ where: { tenantId: t.id, id: { in: staffIds } }, select: { id: true, firstName: true, isActive: true } }).catch(() => []) : [];
    const staffById = new Map(staffRows.map((x) => [x.id, x]));
    const tillLine = (o: Row) => {
      const svc = (o.items as Row[]).filter((i) => i.kind === 'SERVICE');
      const lines = svc.length ? svc : (o.items as Row[]);
      const tech = staffById.get((svc.find((i) => i.staffMemberId)?.staffMemberId as string) ?? '');
      const ids = [...new Set(svc.map((i) => i.serviceId).filter(Boolean))] as string[];
      return {
        when: o.paidAt ?? o.createdAt, status: 'COMPLETED', services: lines.map((i) => String(i.name)), staff: tech?.firstName ?? null,
        priceCents: o.totalCents, currency: o.currency,
        rebookUrl: ids.length
          ? `${publicWebBase()}/book/${t.slug}?services=${encodeURIComponent(ids.join(','))}` + (tech && tech.isActive !== false ? `&staff=${encodeURIComponent(tech.id)}` : '') + '&go=time'
          : `${publicWebBase()}/book/${t.slug}`,
      };
    };

    const line = (a: Row) => {
      const extras = (Array.isArray(a.addons) ? a.addons : []).filter(Boolean) as Row[];
      const services = [a.service?.name, ...extras.map((x) => x.name)].filter(Boolean) as string[];
      const rebook = [a.serviceId, ...extras.filter((x) => x.kind === 'service' && x.id).map((x) => x.id)];
      return {
        when: a.startTime, status: a.status, services, staff: a.assignedStaff?.firstName ?? null,
        priceCents: a.priceCents, currency: a.currency,
        rebookUrl: `${publicWebBase()}/book/${t.slug}?services=${encodeURIComponent([...new Set(rebook)].join(','))}`
          + (a.assignedStaff?.id && a.assignedStaff.isActive !== false ? `&staff=${encodeURIComponent(a.assignedStaff.id)}` : '') + '&go=time',
      };
    };

    const deals = await this.dealsOf(t.id, t.timezone, c.id, now).catch(() => null);
    return {
      ...(needsRenew(s) ? { renew: signSession(signingSecret(), t.id, c.id, Date.now(), s.app) } : {}),
      salon: { name: t.name, slug: t.slug, bookUrl: `${publicWebBase()}/book/${t.slug}`, giftTheme: cleanGiftTheme(giftThemeRow?.value) },
      me: { firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email },
      upcoming: (upcoming as Row[]).map((a) => ({ ...line(a), manageUrl: this.bookings.buildApptManageUrl(a.id) })),
      past: [...(past as Row[]).map(line), ...(tillRows as Row[]).map(tillLine)]
        .sort((a, b) => new Date(b.when).getTime() - new Date(a.when).getTime()).slice(0, 10),
      deals,
      points: w.points,
      wallet: {
        giftCards: w.giftCards.map((g: Row) => ({ code: g.code, balanceCents: g.balanceCents, initialCents: g.initialCents, currency: g.currency, expiresAt: g.expiresAt })),
        offers: w.offers,
      },
      referral: w.referral,
    };
  }

  /** rt725 — this client's progress to the next reward, and what this salon runs today. Counted as bookings.programDiscountPercent counts it. */
  private async dealsOf(tenantId: string, tz: string | null | undefined, customerId: string, now: Date): Promise<Deals> {
    const [rows, person, visits, promos, last, loyalty] = await Promise.all([
      this.db.setting.findMany({ where: { tenantId, key: { in: ['first_visit_discount', 'weekday_discounts', 'group_discount', 'campaign_settings', NEARBY_PERKS_KEY, NEW_OFFERS_KEY] } }, select: { key: true, value: true } }) as Promise<Row[]>,
      this.db.customer.findFirst({ where: { id: customerId, tenantId }, select: { importedVisits: true, neighborAt: true } }) as Promise<Row>,
      this.db.appointment.count({ where: { tenantId, customerId, status: { in: ['ARRIVED', 'COMPLETED'] } } }) as Promise<number>,
      loadPromos(this.prisma, tenantId),
      Promise.resolve(this.db.appointment.findFirst?.({ where: { tenantId, customerId, status: 'COMPLETED' }, orderBy: { endTime: 'desc' }, select: { endTime: true, service: { select: { name: true, category: { select: { name: true } } } } } })).catch(() => null) as Promise<Row>,
      Promise.resolve(this.settings.getLoyaltySettings?.(tenantId)).catch(() => null) as Promise<Row>,
    ]);
    const perks = cleanPerks(rows.find((r) => r.key === NEARBY_PERKS_KEY)?.value); const still = perksAfter(perks, last?.endTime ? new Date(last.endTime) : null, now);
    // the welcome is given once: who has had it is not promised it again
    const greeted = perks.hood.enabled && person?.neighborAt ? !!(await Promise.resolve(this.db.loyaltyTransaction.findFirst({ where: { tenantId, refType: 'neighbor', customerId: { in: (await samePersonOf(this.db, tenantId, customerId))?.ids ?? [customerId] } }, select: { id: true } })).catch(() => null)) : false;
    const by = new Map<string, Row>(rows.map((r) => [String(r.key), r.value])); const today = salonYmd(now, tz);
    const offers = cleanOffers(by.get(NEW_OFFERS_KEY)); const mine = by.has(NEW_OFFERS_KEY) ? await standingById(this.db, tenantId, offers, customerId, now, tz ?? null) : null; // rt729
    const b = by.get('campaign_settings')?.birthday; const run = runningOn(promos, today);
    return dealsFor({
      today, made: Math.max(0, Number(person?.importedVisits) || 0) + (Number(visits) || 0),
      gain: mine?.gain ? { cents: mine.gain.each, left: mine.gain.left, min: mine.gain.min, until: mine.gain.until } : null, redo: redoSaid(redoFor(offers, mine, last?.endTime ? new Date(last.endTime) : null, now, tz ?? null, lineOf(last))),
      visits: by.get('first_visit_discount'), weekday: by.get('weekday_discounts'), group: by.get('group_discount'),
      promo: run ? { kind: run.kind, gift: run.gift, percent: run.percent, categoryName: run.categoryName, endDate: run.endDate } : null,
      neighbor: neighborDeal(greeted ? { ...perks, hood: { ...perks.hood, welcome: 0 } } : perks, !!person?.neighborAt, loyalty?.enabled === true, Number(loyalty?.redeemCentsPerPoint) || 0),
      fix: perks.fix.enabled && (!perks.fix.only || person?.neighborAt) ? { days: perks.fix.days, until: still.fixUntil ? salonYmd(still.fixUntil, tz) : null, ...(perks.fix.trade !== 'NAIL' ? { words: kitOf(perks.fix.trade).fix!.title } : {}) } : null,
      ahead: perks.prebook.enabled && loyalty?.enabled ? { points: perks.prebook.points, worthCents: perks.prebook.points * Number(loyalty.redeemCentsPerPoint || 0), by: still.bookBy ? salonYmd(still.bookBy, tz) : null } : null,
      birthday: b?.enabled === true && b.offer?.enabled === true && b.offer.kind === 'gift' ? String(b.offer.gift ?? '') : null,
    });
  }

  /** rt728: "Tôi sống hoặc làm gần tiệm". Only for the client who is signed in, at the salon they signed in to. */
  async joinNeighbor(slug: string, token: unknown, zip: unknown): Promise<{ joined: boolean }> {
    const { t, c } = await this.session(slug, token);
    const joined = await joinNeighbors(this.db, t.id, c.id, zip);
    if (joined) await this.audit.log({ tenantId: t.id, userId: null, action: 'customer.neighbor_joined', resourceType: 'customer', resourceId: c.id, metadata: { by: 'client' } }).catch(() => undefined);
    return { joined };
  }

  /**
   * rt444 — what the booking page needs to book as this client: their own name,
   * phone and email (so the visit lands on THIS profile and earns their points),
   * and their invite code for "đặt cho bạn". Only the session holder sees it.
   */
  async profile(slug: string, token: unknown) {
    const { t, c } = await this.session(slug, token);
    const refCfg = await this.referral.getForTenant(t.id);
    const link = refCfg.enabled ? await this.referral.ensureLinkForCustomer(t.id, c.id).catch(() => null) : null;
    return {
      firstName: c.firstName ?? '', lastName: c.lastName ?? '', phone: c.phone ?? '', email: c.email ?? '',
      referral: link?.code ? { code: link.code, youGet: refCfg.referrerPoints, friendGets: refCfg.refereePoints } : null,
    };
  }

  /** Bán thêm: which service clients book together with which, at this salon (last 180 days, cached 6h). */
  private pairCache = new Map<string, { at: number; v: { pairs: Record<string, { with: string; n: number; share: number; alts?: string[] }>; popular: string[]; upgrades: Record<string, string> } }>();
  private async autoPairs(tenantId: string) {
    const hit = this.pairCache.get(tenantId);
    if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.v;
    const rows: Row[] = await this.db.appointment.findMany({
      where: { tenantId, startTime: { gte: new Date(Date.now() - 180 * 86400_000) }, status: { notIn: ['CANCELLED', 'REJECTED'] } },
      select: { id: true, customerId: true, startTime: true, serviceId: true, addons: true }, take: 8000, orderBy: { startTime: 'desc' },
    });
    const flat = rows.map((r) => ({
      id: String(r.id), customerId: r.customerId ? String(r.customerId) : null, startTime: r.startTime, serviceId: String(r.serviceId),
      extras: (Array.isArray(r.addons) ? r.addons : []).filter((x: Row) => x && x.kind === 'service' && x.id).map((x: Row) => String(x.id)),
    }));
    // rt467: till sales count too (most visits never go through online booking).
    const orders: Row[] = await Promise.resolve().then(() => this.db.order.findMany({
      where: { tenantId, status: 'PAID', createdAt: { gte: new Date(Date.now() - 180 * 86400_000) } },
      select: { appointmentId: true, appointmentIds: true, items: { select: { kind: true, serviceId: true } } }, take: 8000, orderBy: { createdAt: 'desc' },
    })).catch(() => []);
    const tillVisits = orders
      .filter((o) => !o.appointmentId && !(o.appointmentIds ?? []).length)
      .map((o) => (o.items as Row[]).filter((i) => i.kind === 'SERVICE' && i.serviceId).map((i) => String(i.serviceId)))
      .filter((ids) => ids.length > 0)
      .map((ids) => ({ serviceId: ids[0], extras: ids.slice(1) }));
    const learned = bookedTogether([...visitsOf(flat), ...tillVisits]);
    const count = new Map<string, number>();
    for (const r of flat) for (const id of [r.serviceId, ...r.extras]) count.set(id, (count.get(id) ?? 0) + 1);
    for (const v of tillVisits) for (const id of [v.serviceId, ...v.extras]) count.set(id, (count.get(id) ?? 0) + 1);
    // rt468: an upsell is about the service picked — its better version, or an
    // extra that goes on it — never another service, whatever the bookings show.
    const menu: Row[] = await Promise.resolve().then(() => this.db.service.findMany({
      where: { tenantId, isActive: true, archivedAt: null, walkInOnly: false },
      select: { id: true, name: true, durationMinutes: true, priceCents: true, category: { select: { name: true } } }, take: 400,
    })).catch(() => []);
    const trade = tradeUpsell(menu.map((m) => ({ id: String(m.id), name: String(m.name), category: m.category?.name ?? null, durationMinutes: m.durationMinutes, priceCents: m.priceCents })), count);
    const pairs: Record<string, { with: string; n: number; share: number; alts?: string[] }> = {};
    for (const [from, list] of Object.entries(trade.extras)) {
      const l = learned[from];
      const seen = l ? [l.with, ...(l.alts ?? [])].filter((id) => list.includes(id)) : [];
      const ordered = [...seen, ...list.filter((id) => !seen.includes(id))];
      const real = l && seen[0] === ordered[0] && l.with === ordered[0];
      pairs[from] = { with: ordered[0], n: real ? l.n : 0, share: real ? l.share : 0, ...(ordered.length > 1 ? { alts: ordered.slice(1, 3) } : {}) };
    }
    const upgrades = trade.upgrades;
    const popular: string[] = [];
    const v = { pairs, popular, upgrades };
    this.pairCache.set(tenantId, { at: Date.now(), v });
    return v;
  }

  private async rules(tenantId: string) {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: UPSELL_KEY } }, select: { value: true } }).catch(() => null);
    return cleanUpsell(row?.value ?? null);
  }

  /** Public: what the booking page suggests. */
  async upsell(slug: string) {
    const t = await this.openTenant(slug);
    const [auto, rules] = await Promise.all([this.autoPairs(t.id), this.rules(t.id)]);
    const upgrades = rules.enabled ? Object.fromEntries(Object.entries(auto.upgrades).filter(([from]) => !rules.hidden.includes(from))) : {};
    return { pairs: applyUpsell(auto.pairs, rules), popular: [], upgrades };
  }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new BadRequestException('Chọn tiệm trước.');
    return id;
  }

  /** Salon admin: the switch, the hand-set pairs, and what the bookings show (with names). */
  async upsellAdmin(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const [auto, rules, services] = await Promise.all([
      this.autoPairs(tenantId), this.rules(tenantId),
      this.prisma.service.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true, priceCents: true, durationMinutes: true }, orderBy: { name: 'asc' } }),
    ]);
    const known = new Set(services.map((x) => x.id));
    return {
      rules: { ...rules, manual: rules.manual.filter((m) => known.has(m.from) && known.has(m.to)) },
      auto: [
        ...Object.entries(auto.upgrades).filter(([a, b]) => known.has(a) && known.has(b)).map(([from, to]) => ({ from, to, n: 0, share: 0, kind: 'upgrade' as const })),
        ...Object.entries(auto.pairs).filter(([a, p]) => known.has(a) && known.has(p.with)).map(([from, p]) => ({ from, to: p.with, n: p.n, share: p.share, kind: 'extra' as const })),
      ],
      services,
    };
  }

  async saveUpsell(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.scope(user);
    const rules = cleanUpsell(body);
    // Only this salon's own active services can be named.
    const ids = [...new Set([...rules.manual.flatMap((m) => [m.from, m.to]), ...rules.hidden])];
    const mine = ids.length ? await this.prisma.service.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } }) : [];
    const ok = new Set(mine.map((x) => x.id));
    const clean = { ...rules, manual: rules.manual.filter((m) => ok.has(m.from) && ok.has(m.to)), hidden: rules.hidden.filter((h) => ok.has(h)) };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: UPSELL_KEY } },
      update: { value: clean as never },
      create: { tenantId, key: UPSELL_KEY, value: clean as never },
    });
    await this.audit.log({ tenantId, userId: user.userId ?? null, action: 'upsell.updated', resourceType: 'setting', resourceId: UPSELL_KEY, metadata: { enabled: clean.enabled, manual: clean.manual.length, hidden: clean.hidden.length } });
    return this.upsellAdmin(user);
  }

  /** A gift card's balance by its code, for a card someone gave the client in person. */
  async cardBalance(slug: string, token: unknown, rawCode: unknown) {
    const { t } = await this.session(slug, token);
    const code = String(rawCode ?? '').trim().toUpperCase().slice(0, 40);
    if (!code) throw new BadRequestException('Nhập mã thẻ.');
    const g: Row = await this.db.giftCard.findFirst({ where: { tenantId: t.id, code }, select: { code: true, balanceCents: true, currency: true, status: true, expiresAt: true } });
    if (!g) throw new NotFoundException('Không tìm thấy thẻ này ở tiệm.');
    return { code: g.code, balanceCents: g.status === 'VOID' ? 0 : g.balanceCents, currency: g.currency, status: g.status, expiresAt: g.expiresAt };
  }
}
