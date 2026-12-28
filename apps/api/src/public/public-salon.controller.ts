import { neighborDeal } from '../customers/neighbors';
import { loadPromos } from '../promotions/promo-read';
import { salonYmd } from '../settings/promo-window';
import { GiftShopService } from './gift-shop.service';
import { socialLinks } from '../common/social-links';
import { venmoOption } from './venmo-option';
import { OnlineDepositService } from './online-deposit.service';
import { HOLD_REF } from '../payments/deposit-hold';
import { holdAmount } from '../bookings/pay-in-full';
import { BadRequestException, Body, Controller, Get, Header, Headers, NotFoundException, Param, Post, Query, Req, Res, Optional } from '@nestjs/common';
import type { Request, Response } from 'express';
import { TenantStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { PaymentsService } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { PaymentOrchestrator } from '../payments-hub/payment-orchestrator.service';
import { CreateBookingDto } from '../bookings/dto/create-booking.dto';
import { deviceSource } from '../bookings/booking.util';
import { randomUUID } from 'crypto';
import { publicWebBase } from '../common/public-url.util';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { pickClients, pickReviews, pickVisits, type VisitRow } from './social-proof';
import { verifyCaptcha } from '../common/security/turnstile';
import { onlineBookingsPerPhoneDay, phoneTail } from '../notifications/sms-spend-guard';
import { INDUSTRY_KEY, resolveIndustry } from '../common/industry';
import { seoTrade } from './seo-trade';
import { appliesOn, dateRulesFor, programFor } from '../settings/promo-channel';
import { partyGuests } from './party-guests';
import { housePublic } from '../settings/house-offers';
import { publicOffers, triesOf } from '../settings/new-client-offers';
import { busyToday, loadOffers, triesToday } from '../promotions/new-offer-read';
import { PictureCache, decodeRaster, pictureVersion, publicPicture } from './public-images';
import { pageContact, type ListingAddress } from './listing-contact';
import { AiAnswersService } from '../content/ai-answers.service';

const pictures = new PictureCache();

/**
 * Hosted "online booking link" flow. Unlike the WordPress plugin (which is
 * authenticated by an API key), these endpoints identify the salon by its
 * public `slug` and need no key — they power a shareable customer booking page
 * at /book/:slug. Only ACTIVE, non-deleted salons are reachable. Everything is
 * still scoped to that one tenant.
 */
@Public()
@Controller('public/salons')
export class PublicSalonController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly hub: PaymentOrchestrator,
    private readonly online: OnlineDepositService,
    @Optional() private readonly answers?: AiAnswersService,
    @Optional() private readonly giftShop?: GiftShopService,
  ) {}

  private async neighborOf(tenantId: string) {
    const p = await this.settings.getNearbyPerks?.(tenantId); if (!p?.hood.enabled) return null;
    const l = await this.settings.getLoyaltySettings(tenantId); const d = neighborDeal(p, false, l.enabled, l.redeemCentsPerPoint);
    return d && { ...d, zips: p.hood.zips };
  }


  /** A salon is reachable only if ACTIVE and not past its access expiry. */
  private isOpen(t: { status: TenantStatus; billingExempt?: boolean; accessUntil?: Date | null }): boolean {
    if (t.status !== TenantStatus.ACTIVE) return false;
    if (!t.billingExempt && t.accessUntil && t.accessUntil.getTime() < Date.now()) return false;
    return true;
  }

  private async resolveTenantId(slug: string): Promise<string> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug, deletedAt: null },
      select: { id: true, status: true, billingExempt: true, accessUntil: true },
    });
    if (!tenant || !this.isOpen(tenant)) {
      throw new NotFoundException('Salon not found');
    }
    return tenant.id;
  }

  // GET /api/public/salons/:slug -> public salon info + branding + booking rules
  // for the customer booking page.
  @Get(':slug')
  async salon(@Param('slug') slug: string) {
    return this.buildSalon(await this.lookupOpenTenant(slug));
  }

  /**
   * One request that returns everything the booking page needs (salon + services
   * + categories + staff). The page used to fire 4 separate requests, each
   * re-resolving the slug and opening its own DB round-trip; this collapses them
   * into a single tenant lookup + one parallel batch, so the page loads fast.
   */
  // Cacheable for half a minute, served stale for one more while it
  // refreshes: a customer opening a salon's link seconds after another one
  // gets the page from the edge. The stale window was five minutes, and a
  // salon that ticked "from" price and reloaded its booking page saw the old
  // menu and read it as a bug; a menu edit now shows within about a minute
  // and a half. Nothing in this payload is per-visitor.
  @Get(':slug/bootstrap')
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')
  async bootstrap(@Param('slug') slug: string, @Req() req?: Request) {
    const tenant = await this.lookupOpenTenant(slug);
    const [salon, services, categories, staff, walkInOnly] = await Promise.all([
      this.buildSalon(tenant),
      this.bookings.publicServices(tenant.id),
      this.bookings.publicCategories(tenant.id),
      this.bookings.publicStaff(tenant.id),
      // Lines the salon takes walk-in only: shown as a note, never as a choice.
      this.bookings.walkInOnlyServices(tenant.id),
    ]);
    // PICTURES LEAVE THE JSON — the heavy ones. Photos stored as base64 data
    // URIs (up to 130 KB each) become a versioned URL the browser fetches and
    // keeps; the 1 KB gradient tiles we draw ourselves stay inline (see
    // public-images.ts — they used to become links that always 404'd).
    const base = this.publicBase(req, slug);
    const svc = (services as { id: string; imageUrl?: string | null }[]).map((x) => ({
      ...x, imageUrl: publicPicture(x.imageUrl, (v) => `${base}/img/service/${x.id}?v=${v}`),
    }));
    const stf = (staff as { id: string; avatarUrl?: string | null }[]).map((x) => ({
      ...x, avatarUrl: publicPicture(x.avatarUrl, (v) => `${base}/img/staff/${x.id}?v=${v}`),
    }));
    return { salon, services: svc, categories, staff: stf, walkInOnly };
  }

  /**
   * rt282 — what the booking page's small popup may say for THIS salon:
   * up to ten recent real visits as { first name, service, tech first name }
   * and one recent 5★ review line. No ids, no surnames, no phones, no times,
   * no counts (social-proof.ts). Empty when the owner turned it off.
   */
  @Get(':slug/proof')
  @RateLimit(60, 60_000)
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async proof(@Param('slug') slug: string) {
    const tenant = await this.lookupOpenTenant(slug);
    const rules = await this.settings.getBookingRules(tenant.id);
    if ((rules as { proofPopup?: boolean }).proofPopup === false) return { visits: [], review: null, reviews: [], clients: [] };
    // rt284: a quiet salon may have only a handful of named visits in recent
    // months (Lux: one in 180 days) — look back two years and further down
    // the list, so the popup has up to ten different real names to rotate.
    const since = new Date(Date.now() - 730 * 86_400_000);
    const [appts, walks, reviews, orders] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { tenantId: tenant.id, createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'NO_SHOW'] } },
        orderBy: { createdAt: 'desc' }, take: 150,
        select: { createdAt: true, customer: { select: { firstName: true } }, service: { select: { name: true } }, assignedStaff: { select: { firstName: true } } },
      }).catch(() => []),
      this.prisma.walkIn.findMany({
        where: { tenantId: tenant.id, createdAt: { gte: since }, status: 'DONE' },
        orderBy: { createdAt: 'desc' }, take: 150,
        select: { createdAt: true, customerName: true, customer: { select: { firstName: true } }, service: { select: { name: true } }, items: true, assignedStaff: { select: { firstName: true } } },
      }).catch(() => []),
      this.prisma.googleReview.findMany({
        where: { tenantId: tenant.id, starRating: 5 },
        orderBy: { reviewCreatedAt: 'desc' }, take: 20,
        select: { starRating: true, comment: true, reviewerName: true, reviewCreatedAt: true },
      }).catch(() => []),
      // rt285: paid tickets at the till with a known client — the busiest real
      // record a salon keeps, even when it books nothing online.
      this.prisma.order.findMany({
        where: { tenantId: tenant.id, createdAt: { gte: since }, status: 'PAID', customerId: { not: null } },
        orderBy: { createdAt: 'desc' }, take: 150,
        select: { createdAt: true, customerId: true, items: { where: { kind: 'SERVICE' }, take: 1, select: { name: true, staffMemberId: true } } },
      }).catch(() => []),
    ]);
    // Names for those tickets — THIS salon's own clients and technicians only.
    const ords = orders as { createdAt: Date; customerId: string | null; items: { name: string; staffMemberId: string | null }[] }[];
    const custIds = [...new Set(ords.map((o) => o.customerId).filter((x): x is string => !!x))];
    const staffIds = [...new Set(ords.map((o) => o.items[0]?.staffMemberId).filter((x): x is string => !!x))];
    const [custs, techs] = await Promise.all([
      custIds.length ? this.prisma.customer.findMany({ where: { tenantId: tenant.id, id: { in: custIds } }, select: { id: true, firstName: true } }).catch(() => []) : [],
      staffIds.length ? this.prisma.staffMember.findMany({ where: { tenantId: tenant.id, id: { in: staffIds } }, select: { id: true, firstName: true } }).catch(() => []) : [],
    ]);
    const custName = new Map((custs as { id: string; firstName: string }[]).map((c) => [c.id, c.firstName]));
    const techName = new Map((techs as { id: string; firstName: string }[]).map((t) => [t.id, t.firstName]));
    const rows: VisitRow[] = [
      ...(appts as { createdAt: Date; customer: { firstName: string } | null; service: { name: string } | null; assignedStaff: { firstName: string } | null }[])
        .map((a) => ({ at: a.createdAt, name: a.customer?.firstName ?? null, service: a.service?.name ?? null, staff: a.assignedStaff?.firstName ?? null })),
      ...(walks as { createdAt: Date; customerName: string | null; customer: { firstName: string } | null; service: { name: string } | null; items: unknown; assignedStaff: { firstName: string } | null }[])
        .map((w) => {
          const first = Array.isArray(w.items) ? (w.items as { name?: string }[]).find((i) => i && typeof i.name === 'string')?.name : undefined;
          return { at: w.createdAt, name: w.customer?.firstName ?? w.customerName ?? null, service: w.service?.name ?? first ?? null, staff: w.assignedStaff?.firstName ?? null };
        }),
    ];
    rows.push(...ords.map((o) => ({ at: o.createdAt, name: o.customerId ? custName.get(o.customerId) ?? null : null, service: o.items[0]?.name ?? null, staff: o.items[0]?.staffMemberId ? techName.get(o.items[0].staffMemberId) ?? null : null })));
    const good = pickReviews((reviews as { starRating: number; comment: string | null; reviewerName: string | null; reviewCreatedAt: Date | null }[])
      .map((r) => ({ stars: r.starRating, text: r.comment, name: r.reviewerName, at: r.reviewCreatedAt })), Date.now());
    const visits = pickVisits(rows);
    // rt286: fewer than ten named visits — fill with the salon's real past
    // clients (imported history or a visit on file), named as "visited".
    let clients: { name: string; returning: boolean }[] = [];
    if (visits.length < 10) {
      const known = await this.prisma.customer.findMany({
        where: { tenantId: tenant.id, OR: [{ importedVisits: { gt: 0 } }, { lastVisitAt: { not: null } }] },
        orderBy: [{ lastVisitAt: { sort: 'desc', nulls: 'last' } }, { importedVisits: 'desc' }], take: 60,
        select: { firstName: true, importedVisits: true, lastVisitAt: true },
      }).catch(() => []) as { firstName: string; importedVisits: number; lastVisitAt: Date | null }[];
      clients = pickClients(known.map((c) => ({ name: c.firstName, visits: c.importedVisits, lastAt: c.lastVisitAt })), visits.map((v) => v.name));
    }
    return { visits, review: good[0] ?? null, reviews: good, clients };
  }

  /** The absolute URL of this controller for one salon, as the browser sees it (behind Render's proxy). */
  private publicBase(req: Request | undefined, slug: string): string {
    const proto = String(req?.headers['x-forwarded-proto'] ?? req?.protocol ?? 'https').split(',')[0].trim() || 'https';
    const host = String(req?.headers['x-forwarded-host'] ?? req?.headers.host ?? '').split(',')[0].trim();
    const prefix = host ? `${proto}://${host}` : '';
    return `${prefix}/api/public/salons/${encodeURIComponent(slug)}`;
  }

  /**
   * One stored picture, as bytes. Only ever reached by the URLs bootstrap
   * hands out, so it serves what is public on the booking page and nothing
   * else: an active service's photo or an active technician's avatar of THIS
   * salon. With the content version bootstrap puts in the URL (?v=) it is
   * kept a year (a changed picture gets a new URL); without one, a day.
   * Decoded pictures are kept in memory for a while, so a menu of photos is
   * not a database read per picture per visitor. A menu loads dozens at once:
   * the route's own budget is generous (one salon's Wi-Fi, many customers).
   */
  @Get(':slug/img/:kind/:id')
  @RateLimit(1500, 60_000)
  async image(@Param('slug') slug: string, @Param('kind') kind: string, @Param('id') id: string, @Res() res: Response, @Query('v') v?: string) {
    const version = typeof v === 'string' && /^[A-Za-z0-9_-]{1,16}$/.test(v) ? v : '';
    const key = `${slug}|${kind}|${id}|${version}`;
    const send = (p: { type: string; buf: Buffer }, immutable: boolean) => {
      res.setHeader('Content-Type', p.type);
      res.setHeader('Content-Length', String(p.buf.length));
      res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400, stale-while-revalidate=604800');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(p.buf);
    };
    const hit = version ? pictures.get(key) : null;
    if (hit) { send(hit, true); return; }
    const tenant = await this.lookupOpenTenant(slug);
    let raw: string | null = null;
    if (kind === 'service') {
      const row = await this.prisma.service.findFirst({ where: { id, tenantId: tenant.id, isActive: true }, select: { imageUrl: true } }).catch(() => null);
      raw = row?.imageUrl ?? null;
    } else if (kind === 'staff') {
      const row = await this.prisma.staffMember.findFirst({ where: { id, tenantId: tenant.id, isActive: true }, select: { avatarUrl: true } }).catch(() => null);
      raw = row?.avatarUrl ?? null;
    }
    if (!raw) throw new NotFoundException('No image');
    if (!raw.startsWith('data:')) {
      if (!/^https:\/\//i.test(raw)) throw new NotFoundException('No image');
      res.redirect(302, raw); return;
    }
    const pic = decodeRaster(raw);
    if (!pic) throw new NotFoundException('No image');
    // An old URL (or a stale ?v=) still gets the current picture, just not kept for a year.
    const current = !!version && version === pictureVersion(raw.trim());
    if (current) pictures.set(key, pic);
    send(pic, current);
  }

  private async lookupOpenTenant(slug: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug, deletedAt: null },
      select: { id: true, name: true, slug: true, businessType: true, timezone: true, branding: true, status: true, billingExempt: true, accessUntil: true, contactPhone: true },
    });
    if (!tenant || !this.isOpen(tenant)) {
      throw new NotFoundException('Salon not found');
    }
    return tenant;
  }

  /** This salon's own connected channels, as public links. Nothing secret is selected. */
  private async socialFor(tenantId: string) {
    const [pages, rows] = await Promise.all([
      this.prisma.messengerPage.findMany({ where: { tenantId, enabled: true }, select: { pageId: true, pageName: true, igUsername: true, enabled: true }, orderBy: { createdAt: 'asc' } }).catch(() => [] as { pageId: string; pageName: string | null; igUsername: string | null; enabled: boolean }[]),
      this.prisma.setting.findMany({ where: { tenantId, key: { in: ['googleReviews', 'tiktok'] } }, select: { key: true, value: true } }).catch(() => [] as { key: string; value: unknown }[]),
    ]);
    const val = (k: string) => (rows.find((r) => r.key === k)?.value ?? {}) as Record<string, unknown>;
    const g = val('googleReviews'); const t = val('tiktok');
    return socialLinks({
      pages,
      google: { connected: Boolean(g.connected), placeId: typeof g.placeId === 'string' ? g.placeId : null },
      tiktok: { connected: Boolean(t.connected) && Boolean(t.refreshToken), username: typeof t.username === 'string' ? t.username : null },
    });
  }

  /** rt711: only a gift the owner agreed to and whose last day is not behind us; no id but the menu category's, which the page already has. */
  private async promoGiftFor(tenantId: string, tz: string) {
    const today = salonYmd(new Date(), tz);
    const r = (await loadPromos(this.prisma, tenantId)).runs.find((x) => x.status === 'running' && x.kind === 'gift' && x.endDate >= today);
    return r ? { gift: r.gift, categoryId: r.categoryId, categoryName: r.categoryName, startDate: r.startDate, endDate: r.endDate } : null;
  }

  /** Free tries taken today, for each trade that gives one. */
  private async triesNow(tenantId: string, o: Awaited<ReturnType<typeof loadOffers>>, now: Date, tz: string): Promise<Record<string, number>> {
    return Object.fromEntries(await Promise.all(triesOf(o).filter((t) => t.enabled).map(async (t) => [t.serviceId, await triesToday(this.prisma, tenantId, o, now, tz, t.serviceId).catch(() => 0)])));
  }

  /** rt729: this salon's offers in the shape the page needs. Nothing about any client: who is new is checked when they book. */
  private async newOffersOf(tenantId: string, tz: string, gift: string) {
    const o = await loadOffers(this.prisma, tenantId); if (!publicOffers(o, { busy: false, tryUsed: 0, gift })) return null;
    const now = new Date(); const [busy, tryUsed] = await Promise.all([busyToday(this.prisma, tenantId, now, tz), this.triesNow(tenantId, o, now, tz)]);
    return publicOffers(o, { busy, tryUsed, gift });
  }

  private async buildSalon(tenant: { id: string; name: string; slug: string; businessType: string; timezone: string; branding: unknown; contactPhone: string | null }) {
    // Read the settings rows in parallel (avoids sequential DB round-trips).
    const [booking, weekdayDiscounts, dateDiscounts, deposit, firstVisit, groupDiscount, pos, areaRows, extra, ratingAgg, analytics, industryRow, partyDep, social] = await Promise.all([
      this.settings.getBookingRules(tenant.id),
      this.settings.getWeekdayDiscounts(tenant.id),
      this.settings.getDateDiscounts(tenant.id),
      this.settings.getDepositSettings(tenant.id),
      this.settings.getFirstVisitDiscount(tenant.id),
      this.settings.getGroupDiscount(tenant.id),
      this.settings.getPosSettings(tenant.id).catch(() => null),
      this.prisma.restaurantTable.findMany({ where: { tenantId: tenant.id, isActive: true, area: { not: null } }, select: { area: true }, distinct: ['area'] }),
      this.settings.getCompanyExtra(tenant.id).catch(() => ({} as { address?: string; country?: string })),
      this.prisma.feedback.aggregate({ where: { tenantId: tenant.id }, _avg: { rating: true }, _count: { _all: true } }).catch(() => null),
      // Was a sequential await after the batch — folded in so it runs in parallel.
      this.settings.getAnalyticsSettings(tenant.id).catch(() => ({ ga4Id: '', gtmId: '', mode: '' as const, adsId: '', adsLabel: '' })),
      // The line of business: the page says "dentist" to a clinic's patients, not "nail tech".
      (async () => { try { return await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId: tenant.id, key: INDUSTRY_KEY } }, select: { value: true } }); } catch { return null; } })(),
      // Per-guest deposit for big parties (payments/party-deposit.ts).
      this.settings.getPartyDeposit(tenant.id),
      // Follow buttons: the channels THIS salon connected (common/social-links.ts).
      this.socialFor(tenant.id).catch(() => []),
    ]);
    const brand = this.settings.brandingFrom(tenant.branding);
    const autoCount = (ratingAgg as { _count?: { _all?: number } } | null)?._count?._all ?? 0;
    const autoValue = (ratingAgg as { _avg?: { rating?: number | null } } | null)?._avg?.rating ?? 0;
    // Which rating to show: the salon's manual figure (e.g. their Google rating), the
    // live in-app aggregate, or nothing — their choice in Settings.
    const mode = brand.ratingMode || 'auto';
    const rating =
      mode === 'off'
        ? null
        : mode === 'manual'
          ? (brand.ratingCount > 0 ? { value: Math.round(brand.ratingValue * 10) / 10, count: brand.ratingCount } : null)
          : (autoCount > 0 ? { value: Math.round(autoValue * 10) / 10, count: autoCount } : null);
    // The booking page never uses the customer-display welcome image; strip it so
    // a salon's large (~1.5MB) hero photo does not bloat every booking page load.
    const { welcomeImageUrl: _welcomeImg, ...brandingPublic } = brand as typeof brand & { welcomeImageUrl?: string };
    // Nothing typed in Settings: fall back to THIS salon's own cached Google listing (./listing-contact).
    // Read only when there is a gap; the row is the tenant's own setting, never another salon's.
    const typed = { address: (extra as { address?: string })?.address ?? null, phone: tenant.contactPhone };
    const listing = typed.address?.trim() && typed.phone?.trim() ? null
      : await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId: tenant.id, key: 'gbp_profile' } } }).then((r) => (r?.value ?? null) as { address?: ListingAddress | null; phone?: string | null } | null).catch(() => null);
    const contact = pageContact(typed, listing);
    return {
      name: tenant.name,
      slug: tenant.slug,
      businessType: tenant.businessType,
      contactPhone: contact.phone,
      address: contact.address,
      // Which language the CUSTOMER should read this page in. It comes from the
      // salon's country, never from the visitor's browser: a Vietnamese shop
      // serves Vietnamese customers, and an American shop must keep showing the
      // English page it shows today whoever happens to open it.
      country: (extra as { country?: string })?.country || '',
      areas: areaRows.map((a: { area: string | null }) => a.area).filter((x: string | null): x is string => !!x),
      timezone: tenant.timezone,
      branding: brandingPublic,
      social: brand.socialStyle === 'off' ? [] : social,
      booking,
      // The booking page shows (and quotes) only what a customer booking
      // online gets: walk-in-only promotions stay off it.
      weekdayDiscounts: programFor(weekdayDiscounts, 'online') ?? weekdayDiscounts,
      dateDiscounts: dateRulesFor(dateDiscounts, 'online') ?? dateDiscounts,
      // Asked only when a real online provider can take it (see createBooking):
      // a deposit the page shows but nobody can charge is a promise to the
      // salon that breaks on the first no-show. Which provider is internal.
      deposit: (() => { const { provider: _pv, ...pub } = deposit; return booking.onlinePaymentEnabled ? pub : { ...pub, enabled: false }; })(),
      // Shown only when a real online provider can take it (see createBooking).
      ...(partyDep.enabled && (await this.hub.onlineProviderFor(tenant.id).catch(() => null)) ? { partyDeposit: partyDep } : {}),
      // Program promos (public-safe): shown as banners; the % is applied
      // server-side at booking time so it can never be spoofed client-side.
      firstVisit: firstVisit.enabled && ((firstVisit.rules?.length ?? 0) > 0 || !!firstVisit.gift) && appliesOn(firstVisit, 'online') ? firstVisit : { enabled: false, percent: 0, message: '', rules: [] },
      // rt711: the running promotion's gift, as the page shows it (a % promotion is already in dateDiscounts)
      promoGift: await this.promoGiftFor(tenant.id, tenant.timezone),
      // rt727: a broken nail is fixed free for this many days after a visit
      freeFixDays: await Promise.resolve(this.settings.getNearbyPerks?.(tenant.id)).then((p) => (p?.fix.enabled && !p.fix.only && p.fix.trade === 'NAIL' ? p.fix.days : 0)).catch(() => 0),
      // rt729: the offers for new clients, and how many free nails are left today
      newOffers: await this.newOffersOf(tenant.id, tenant.timezone, firstVisit.enabled && appliesOn(firstVisit, 'online') ? String(firstVisit.gift ?? '') : '').catch(() => null),
      // rt732: what the staff honour by hand, in the words the owner agreed to
      houseOffers: await Promise.resolve(this.settings.getHouseOffers?.(tenant.id)).then((h) => (h ? housePublic(h, salonYmd(new Date(), tenant.timezone)) : [])).catch(() => []),
      // rt728: the neighbours' programme: what it gives and the postal codes around the salon
      neighbor: await this.neighborOf(tenant.id).catch(() => null),
      // rt546: the salon sells gift cards online (its shop link shows on the page).
      giftShop: this.giftShop ? Boolean((await this.giftShop.view(tenant.id).catch(() => null))?.open) : false,
      groupDiscount: groupDiscount.enabled && groupDiscount.tiers.length > 0 && appliesOn(groupDiscount, 'online') ? groupDiscount : { enabled: false, message: '', tiers: [] },
      // Card surcharge (dual pricing) — only the two public-safe fields, no secrets.
      cardFee: { enabled: !!pos?.cardSurchargeEnabled && (pos?.cardSurchargePercent ?? 0) > 0, percent: pos?.cardSurchargePercent ?? 0 },
      // rt238b: the salon's VAT on services, so the page can say prices are before tax and show it in the total.
      tax: { servicePercent: Math.max(0, Number((pos as { serviceTaxRatePercent?: number } | null)?.serviceTaxRatePercent ?? 0) || 0) },
      analytics,
      rating,
      industry: resolveIndustry(industryRow?.value ?? null, tenant.businessType),
    };
  }

  // GET /api/public/salons/:slug/table-availability?date=YYYY-MM-DD&partySize=N
  // -> restaurant table availability for the public reservation page.
  @Get(':slug/table-availability')
  async tableAvailability(
    @Param('slug') slug: string,
    @Query('date') date: string,
    @Query('partySize') partySize: string,
    @Query('area') area: string,
  ) {
    const tenantId = await this.resolveTenantId(slug);
    return this.bookings.publicTableAvailability(tenantId, date, parseInt(partySize, 10) || 1, area || undefined);
  }

  // GET /api/public/salons/:slug/menu -> active menu items for the reservation page.
  @Get(':slug/menu')
  async menu(@Param('slug') slug: string) {
    const tenantId = await this.resolveTenantId(slug);
    return this.prisma.menuItem.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      // id: the reservation page sends dish ids for a pre-order (bookings/pre-order.ts).
      select: { id: true, name: true, category: true, priceCents: true, description: true, imageUrl: true },
    });
  }

  // GET /api/public/salons/:slug/seo -> structured-data payload for the booking
  // page's server-rendered metadata + JSON-LD (search & AI-assistant visibility).
  @Get(':slug/seo')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600')
  async seo(@Param('slug') slug: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug, deletedAt: null },
      select: { id: true, name: true, slug: true, businessType: true, timezone: true, contactEmail: true, contactPhone: true, branding: true, status: true, billingExempt: true, accessUntil: true },
    });
    if (!tenant || !this.isOpen(tenant)) throw new NotFoundException('Salon not found');

    const [extra, booking, services, agg, analytics, categories, industryRow] = await Promise.all([
      this.settings.getCompanyExtra(tenant.id),
      this.settings.getBookingRules(tenant.id),
      this.bookings.publicServices(tenant.id).catch(() => [] as Array<{ id?: string; name?: string; priceCents?: number; priceFrom?: boolean; durationMinutes?: number; categoryId?: string | null }>),
      this.prisma.feedback.aggregate({ where: { tenantId: tenant.id }, _avg: { rating: true }, _count: { _all: true } }).catch(() => null),
      this.settings.getAnalyticsSettings(tenant.id),
      this.bookings.publicCategories(tenant.id).catch(() => [] as { id: string; name: string }[]),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId: tenant.id, key: INDUSTRY_KEY } }, select: { value: true } }).catch(() => null),
    ]);
    // The menu, server-rendered on the booking page so a crawler that runs no
    // JavaScript (Google's business-link check, the Actions Center review) still
    // sees a page where a customer can pick a service. Names, lengths and prices
    // only — no pictures, no add-ons; the interactive page takes over on load.
    const catName = new Map((categories ?? []).map((c) => [c.id, c.name]));
    const menu = (services ?? []).slice(0, 80).map((sv) => ({
      id: sv.id, name: sv.name, priceCents: sv.priceCents ?? 0, priceFrom: Boolean(sv.priceFrom), isFree: Boolean((sv as { isFree?: boolean }).isFree), durationMinutes: sv.durationMinutes ?? 0,
      category: sv.categoryId ? (catName.get(sv.categoryId) ?? null) : null,
    }));

    const prices = (services ?? []).map((s) => s.priceCents ?? 0).filter((n) => n > 0);
    const priceFromCents = prices.length ? Math.min(...prices) : null;
    const branding = this.settings.brandingFrom(tenant.branding);
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const hours = (booking.businessHours ?? []).map((h: any, i: number) => ({ day: i, closed: h.closed, open: hm(h.openMinutes), close: hm(h.closeMinutes), intervals: Array.isArray(h.intervals) ? h.intervals.map((iv: { open: number; close: number }) => ({ open: hm(iv.open), close: hm(iv.close) })) : [] }));
    const ratingCount = agg?._count?._all ?? 0;
    // rt412: the salon's own live questions and answers, and its profiles elsewhere (empty unless the owner switched this on).
    const answers = (await this.answers?.publicFor(tenant.id).catch(() => null)) ?? { faqs: [], sameAs: [] };
    const ratingValue = agg?._avg?.rating ?? 0;

    return {
      name: tenant.name,
      slug: tenant.slug,
      businessType: tenant.businessType,
      // The trade the link preview names (public/seo-trade.ts) — "Book a hair
      // appointment", "Reserve a table", never "nail" for a shop that is not one.
      trade: seoTrade({
        businessType: tenant.businessType,
        storedIndustry: industryRow?.value ?? null,
        tenantName: tenant.name,
        serviceNames: (services ?? []).map((sv) => sv.name),
        website: extra.website || null,
      }),
      timezone: tenant.timezone,
      contactPhone: tenant.contactPhone ?? null,
      contactEmail: tenant.contactEmail ?? null,
      address: extra.address || null,
      website: extra.website || null,
      accentColor: branding.accentColor,
      logoUrl: branding.logoUrl || null,
      currency: booking.currency,
      priceFromCents,
      hours,
      rating: ratingCount > 0 ? { value: Math.round(ratingValue * 10) / 10, count: ratingCount } : null,
      analytics,
      menu,
      // The salon's own cancellation rule, printed beside the menu on the
      // server-rendered page: Google's merchant-page review looks for it there.
      faqs: answers.faqs,
      sameAs: answers.sameAs,
      policy: {
        selfCancel: Boolean(booking.selfCancelEnabled),
        cancelNoticeHours: booking.selfCancelEnabled ? (booking.selfCancelNoticeHours ?? 24) : null,
      },
    };
  }

  @Get(':slug/services')
  async services(@Param('slug') slug: string) {
    return this.bookings.publicServices(await this.resolveTenantId(slug));
  }

  @Get(':slug/categories')
  async categories(@Param('slug') slug: string) {
    return this.bookings.publicCategories(await this.resolveTenantId(slug));
  }

  @Get(':slug/staff')
  async staff(@Param('slug') slug: string) {
    return this.bookings.publicStaff(await this.resolveTenantId(slug));
  }

  // GET /api/public/salons/:slug/availability?serviceId=&date=YYYY-MM-DD
  @Get(':slug/availability')
  async availability(
    @Param('slug') slug: string,
    @Query('serviceId') serviceId: string,
    @Query('date') date: string,
  ) {
    const tenantId = await this.resolveTenantId(slug);
    return this.bookings.publicAvailability(tenantId, serviceId, date);
  }

  // POST /api/public/salons/:slug/bookings -> end-customer booking (PENDING).
  // A chosen technician is treated as a preference, never a hard assignment.
  // If a paymentType is provided, a payment is created right after the booking.
  @RateLimit(12, 60_000)
  @Post(':slug/bookings')
  async createBooking(
    @Param('slug') slug: string,
    @Body() dto: CreateBookingDto,
    @Headers('user-agent') ua?: string,
    @Headers('x-forwarded-for') xff?: string,
  ) {
    // Honeypot: real customers never fill the hidden `website` field. If it's
    // set, a bot filled it — pretend the booking succeeded so the spammer can't
    // tell it was rejected, but create nothing.
    if (dto.website && dto.website.trim()) {
      return { booking: { id: 'ok', status: 'PENDING' }, payment: null, depositCents: 0 };
    }
    const ip = (xff || '').split(',')[0].trim() || undefined;
    if (!(await verifyCaptcha(dto.captchaToken, ip))) {
      throw new BadRequestException('Captcha verification failed. Please try again.');
    }
    const tenantId = await this.resolveTenantId(slug);

    // rt239: one phone number booking online again and again (a bot, or someone
    // making every confirmation text cost the salon money) — a person never needs
    // more than a few online bookings a day at one salon.
    const tail = phoneTail(dto.customerPhone);
    if (tail.length >= 7) {
      let recent = 0;
      try {
        recent = await this.prisma.appointment.count({
          where: { tenantId, source: { in: ['hosted', 'plugin'] }, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) }, customer: { phone: { endsWith: tail } } },
        });
      } catch { recent = 0; } // never block a real booking on a counting hiccup
      if (recent >= onlineBookingsPerPhoneDay()) {
        throw new BadRequestException('This phone number has made too many online bookings today. Please call the salon to book.');
      }
    }

    // GROUP BOOKINGS. The page used to post each friend as a separate public
    // booking with no phone — and a public booking without a phone is refused,
    // so every guest failed and the customer was told to call the salon. The
    // party now travels in ONE request: the person who filled the form (phone,
    // captcha, all the public checks) and their guests, who ride on that
    // validated booking and are written server-side with the same time and
    // group. Their services are checked first, so a bad id books nobody.
    // "People: 3" with nobody named: the other two are guests with the
    // booker's services (party-guests.ts) — a restaurant's table keeps its number.
    const biz = await this.prisma.tenant.findFirst({ where: { id: tenantId }, select: { businessType: true } as never }).catch(() => null) as { businessType?: string } | null;
    const guests = partyGuests(dto as never, biz?.businessType === 'RESTAURANT');
    const groupId = guests.length ? `web-${randomUUID()}` : undefined;
    const partySize = guests.length + 1;
    if (guests.length) {
      const ids = [...new Set(guests.flatMap((g) => g.serviceIds ?? []))];
      const found = await this.prisma.service.count({ where: { tenantId, id: { in: ids }, isActive: true } });
      if (found !== ids.length) throw new BadRequestException("One of your guests' services is not available. Please pick again.");
    }
    const guestNames = guests.map((g, i) => (g.firstName ?? '').trim().slice(0, 80) || `Guest ${i + 2}`);
    const safeDto: CreateBookingDto = {
      ...dto, staffId: undefined, guests: undefined,
      ...(groupId ? { groupId, partySize, notes: [dto.notes, `Group of ${partySize}: ${[dto.customerFirstName, ...guestNames].join(', ')}`].filter(Boolean).join(' · ').slice(0, 1000) } : {}),
    };
    // `autoAssign` runs the fair-rotation engine INSIDE createForTenant, before
    // the confirmation is written — the same work that used to happen here, a
    // few milliseconds too late to make it into the customer's email.
    const booking = await this.bookings.createForTenant(
      tenantId, safeDto, null, 'hosted', deviceSource(ua), { autoAssign: true },
    );

    // Each guest: their own appointment at the same time, their own technician,
    // no contact of their own (the person who booked is the group's contact).
    const guestResults: { name: string; ok: boolean; id?: string; priceCents?: number; error?: string; staffName?: string | null; staffPick?: string | null }[] = [];
    for (let i = 0; i < guests.length; i++) {
      const g = guests[i];
      try {
        const gb = await this.bookings.createForTenant(tenantId, {
          serviceId: g.serviceIds[0],
          ...(g.serviceIds.length > 1 ? { serviceIds: g.serviceIds } : {}),
          ...(g.addonIds?.length ? { addonIds: g.addonIds.slice(0, 20) } : {}),
          startTime: dto.startTime,
          customerFirstName: guestNames[i],
          partySize,
          groupId,
          notes: `Group of ${partySize} with ${dto.customerFirstName} (booked online)`,
        } as CreateBookingDto, null, 'hosted', deviceSource(ua), { autoAssign: true, groupGuest: true });
        // rt355: each guest's technician and who placed them (guests never pick: the salon does).
        const gTech = (gb as { assignedStaff?: { firstName?: string } | null; staffPick?: string | null });
        guestResults.push({ name: guestNames[i], ok: true, id: gb.id, priceCents: gb.priceCents, staffName: gTech.assignedStaff?.firstName ?? null, staffPick: gTech.staffPick ?? null });
      } catch (e) {
        guestResults.push({ name: guestNames[i], ok: false, error: String((e as Error)?.message || e).slice(0, 200) });
      }
    }

    // Deposit-to-hold: if the salon requires a deposit (and this customer is in
    // scope), take it as a partial online payment; otherwise honour the chosen
    // pay-online/pay-later option. Runs through the PaymentProvider, so a real
    // gateway added later charges for real with no code change here.
    const deposit = await this.settings.getDepositSettings(tenantId);

    // If the salon has connected a REAL online provider, don't settle the deposit
    // here — the customer pays in the provider's hosted modal and we only mark it
    // paid after verifying server-side. Salons with no provider keep the old flow.
    const onlineProvider = await this.hub.onlineProviderFor(tenantId, deposit.provider).catch(() => null);
    // A deposit — the salon's rule or the per-guest party deposit — is only
    // ever asked through a real provider: without one there is nobody to take
    // the money, and nothing may be recorded as paid that was not. (It used to
    // be "paid" by the mock provider here, which moved no money at all.)
    const partyDep = onlineProvider ? await this.settings.getPartyDeposit(tenantId) : { enabled: false, fromParty: 0, perPersonCents: 0 };
    const depositCents = onlineProvider
      ? await this.payments.depositFor(tenantId, { customerId: booking.customerId, priceCents: booking.priceCents, partySize: (booking as { partySize?: number }).partySize }, deposit, partyDep)
      : 0;

    let payment = null;
    let payNowCents = 0;
    // The client may pay the whole visit instead (bookings/pay-in-full.ts).
    const hold = holdAmount({ depositCents, priceCents: booking.priceCents, allow: deposit.allowPayInFull === true, asked: dto.payInFull === true });
    const fullCents = hold.full ? hold.cents : 0;
    if (depositCents > 0) {
      // Taken in the provider's own page right after this (online-checkout).
      // The slot is held meanwhile: one PENDING online row marked as the hold
      // (payments/deposit-hold.ts) — paid fills it, not paid in time frees the slot.
      payment = await this.prisma.payment.create({
        data: { tenantId, appointmentId: booking.id, amountCents: hold.cents, currency: booking.currency, type: 'PAY_ONLINE', status: 'PENDING', provider: onlineProvider as string, providerReference: HOLD_REF },
      });
    } else if (dto.paymentType === 'PAY_ONLINE' && onlineProvider && booking.priceCents > 0) {
      // "Pay now" for the whole visit: same hosted page, the price instead of a deposit.
      payment = await this.payments.markPayOnlinePending(tenantId, booking.id, onlineProvider);
      payNowCents = booking.priceCents;
    } else if (dto.paymentType) {
      // No real provider: "pay online" cannot be honoured — it is paid at the salon.
      payment = await this.payments.createForBookingTenant(tenantId, booking.id, (dto.paymentType === 'PAY_ONLINE' ? 'PAY_LATER' : dto.paymentType) as never, null);
    }

    // The page needs the booking, not the customer record it matched by phone
    // (that could be someone else's name and email).
    const { customer: _c, ...publicBooking } = booking as typeof booking & { customer?: unknown };
    // rt469: the page's key to this appointment's self-service actions (send a design photo).
    const manageToken = this.bookings.apptTokenFor?.(booking.id);
    return { booking: publicBooking, manageToken, payment, depositCents, payNowCents, fullCents, onlineProvider, ...(guests.length ? { guests: guestResults } : {}) };
  }

  /**
   * Start a hosted online checkout for a booking's deposit. The amount is
   * computed on the SERVER from the salon's deposit policy — never taken from
   * the client — so the customer cannot choose what to pay.
   */
  @RateLimit(12, 60_000)
  @Post(':slug/bookings/:id/online-checkout')
  async startOnlineCheckout(@Param('slug') slug: string, @Param('id') id: string, @Query('sdk') sdk?: string) {
    const tenantId = await this.resolveTenantId(slug);
    const appt = await this.prisma.appointment.findFirst({
      where: { id, tenantId },
      select: { id: true, priceCents: true, currency: true, customerId: true, partySize: true, customer: { select: { firstName: true } }, tenant: { select: { name: true, branding: true } } },
    });
    if (!appt) throw new NotFoundException('Booking not found');

    const deposit = await this.settings.getDepositSettings(tenantId);
    const { base, kind } = await this.online.onlineDue(tenantId, appt as never);
    if (base <= 0) throw new BadRequestException('Nothing is due online for this booking');
    // Online payment is card-not-present, so the salon's card surcharge (dual
    // pricing) applies to it exactly like an in-salon card charge.
    const amountCents = await this.online.withCardSurcharge(tenantId, base);

    return this.hub.onlineStart(tenantId, amountCents, appt.currency, appt.id, {
      preferred: deposit.provider,
      // The provider sends the customer back to a small page of ours that says
      // "paid — go back to the booking"; the booking tab confirms with us.
      returnUrl: `${publicWebBase()}/pay/done?s=${encodeURIComponent(slug)}&b=${encodeURIComponent(appt.id)}`,
      description: kind === 'deposit' ? 'Booking deposit' : 'Booking payment',
      customerName: appt.customer?.firstName ?? undefined,
      brandName: appt.tenant?.name ?? undefined,
      brandColor: this.settings.brandingFrom(appt.tenant?.branding).accentColor ?? undefined,
      // PayPal's own button on the page (Venmo): an order id, not a page link.
      ...(sdk === '1' ? { sdk: true } : {}),
    });
  }

  // ---- rt546: the salon's gift card shop (pay online, card turned on only after the provider confirms) ----
  @RateLimit(30, 60_000)
  @Get(':slug/gift-shop')
  async giftShopView(@Param('slug') slug: string) {
    const tenantId = await this.resolveTenantId(slug);
    if (!this.giftShop) return { open: false };
    return this.giftShop.view(tenantId);
  }

  @RateLimit(6, 60_000)
  @Post(':slug/gift-shop/orders')
  async giftShopOrder(@Param('slug') slug: string, @Body() body: unknown) {
    const tenantId = await this.resolveTenantId(slug);
    if (!this.giftShop) throw new NotFoundException();
    return this.giftShop.order(tenantId, body);
  }

  @RateLimit(12, 60_000)
  @Post(':slug/gift-shop/orders/:id/online-checkout')
  async giftShopCheckout(@Param('slug') slug: string, @Param('id') id: string) {
    const tenantId = await this.resolveTenantId(slug);
    if (!this.giftShop) throw new NotFoundException();
    return this.giftShop.checkout(tenantId, slug, id);
  }

  @RateLimit(12, 60_000)
  @Post(':slug/gift-shop/orders/:id/online-confirm')
  async giftShopConfirm(@Param('slug') slug: string, @Param('id') id: string) {
    const tenantId = await this.resolveTenantId(slug);
    if (!this.giftShop) throw new NotFoundException();
    return this.giftShop.confirm(tenantId, id);
  }

  /**
   * Can this booking page offer Venmo? Only when the salon takes online
   * payments through its own PayPal, in US dollars (Venmo is US-only). The
   * answer carries PayPal's PUBLIC client id for its button — never a secret.
   */
  @RateLimit(30, 60_000)
  @Get(':slug/pay-options')
  async payOptions(@Param('slug') slug: string) {
    const tenantId = await this.resolveTenantId(slug);
    const deposit = await this.settings.getDepositSettings(tenantId);
    const cfg = await this.hub.onlinePublicConfig(tenantId, deposit.provider).catch(() => null);
    const rules = await this.settings.getBookingRules(tenantId).catch(() => null) as { currency?: string } | null;
    const currency = String(rules?.currency ?? 'USD').toUpperCase();
    return { venmo: venmoOption(cfg, currency) };
  }

  /**
   * Confirm the deposit. We verify the payment DIRECTLY with the provider by
   * our own reference and only then record it — the browser's word is not trusted.
   */
  @RateLimit(12, 60_000)
  @Post(':slug/bookings/:id/online-confirm')
  async confirmOnlineCheckout(@Param('slug') slug: string, @Param('id') id: string) {
    const tenantId = await this.resolveTenantId(slug);
    const r = await this.online.settle(tenantId, id, 'return');
    if (r.reason === 'not_found') throw new NotFoundException('Booking not found');
    return r;
  }

}
