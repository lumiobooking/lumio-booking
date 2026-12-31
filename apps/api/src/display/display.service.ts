import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ClientFormsService } from '../client-forms/client-forms.service';
import { randomBytes, randomUUID } from 'crypto';
import { Prisma, WalkInStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { displayBaseUrl, displayPairUrl, publicWebBase } from '../common/public-url.util';
import { SettingsService } from '../settings/settings.service';
import { LINK_WINDOW_MIN } from '../walkins/booking-link';
import { CustomersService } from '../customers/customers.service';
import { WalkinsService } from '../walkins/walkins.service';
import { liveEvents } from '../common/live-events';
import { linkPartyToGroup, linkWalkInToBooking } from '../walkins/booking-link';
import { dayKeyTz, weekdayTz } from '../common/salon-time';
import { WEEKDAY_DISCOUNTS_KEY, DATE_DISCOUNTS_KEY } from '../settings/settings.constants';
import { netCents, priceService, promoBanner, PromoSettings, SalonDay } from './checkin-pricing';
import { dateRulesFor, programFor } from '../settings/promo-channel';

// Server-only split used to attribute the after-payment QR tip across the ticket's
// technician(s). Never exposed to the paired device.
type TechSplit = { staffMemberId: string; weightCents: number };
interface PayTicket {
  ref: string;
  baseCents: number;
  techs: TechSplit[];
}

export interface DisplayBrand { salonName: string; salonLogo: string; salonAccent: string; salonWelcome: string; reviewUrl: string | null }
const BRAND_CACHE_MS = 20_000;

/**
 * The state the display paints: the register's, with the salon's branding
 * filled in. The salon's settings win over what the register sent (they are
 * the fresher of the two); a field the settings leave blank keeps the
 * register's. No state at all → the idle welcome, branded.
 */
export function withBrand(state: Record<string, unknown> | null, brand: DisplayBrand | null): Record<string, unknown> | null {
  if (!brand) return state;
  const base: Record<string, unknown> = state && typeof state === 'object' ? { ...state } : { status: 'idle', lines: [] };
  for (const k of ['salonName', 'salonLogo', 'salonAccent', 'salonWelcome', 'reviewUrl'] as const) {
    const v = brand[k];
    if (v) base[k] = v;
  }
  return base;
}

/** On the ticket of a guest who stepped away mid check-in (kiosk "Still there?" ran out). */
export const UNFINISHED_NOTE = 'Did not finish check-in on the tablet — ask about services at the chair';

@Injectable()
export class DisplayService {
  private readonly logger = new Logger('Display');

  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    // Optional so the unit tests can build the service with a bare prisma.
    @Optional() private readonly walkins?: WalkinsService,
    // Massage / spa: the thank-you screen offers "sign your forms" (client-forms/).
    @Optional() private readonly forms?: ClientFormsService,
    // Review link + rating for the kiosk's side panel (optional in unit tests).
    @Optional() private readonly settings?: SettingsService,
  ) {}

  /** Resolve a paired device's token to its tenant, or 404. */
  private async tenantOfToken(token: string): Promise<string> {
    const s = await this.prisma.displaySession.findUnique({ where: { token }, select: { tenantId: true } });
    if (!s) throw new NotFoundException('This device is no longer paired.');
    return s.tenantId;
  }

  /**
   * Kiosk: the salon's own name/branding + the menu the customer can pick from.
   * Public by design — the token is the credential and it only ever exposes what
   * a customer standing in the shop can already see on the wall.
   */
  async checkInMenu(token: string) {
    const tenantId = await this.tenantOfToken(token);
    const [tenant, services, promos, addons] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true, branding: true, timezone: true } }),
      this.prisma.service.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, priceCents: true, discountPercent: true, discountCents: true, isFeatured: true, durationMinutes: true, category: { select: { id: true, name: true } } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.promosOf(tenantId),
      // The salon's add-ons, offered under the service they belong to (its own,
      // its category's, or every service). List price: no promotion on add-ons.
      this.prisma.serviceAddon.findMany({
        where: { tenantId, isActive: true } as never,
        select: { id: true, name: true, priceCents: true, durationMinutes: true, serviceId: true, categoryId: true, askAtBooking: true } as never,
        orderBy: { createdAt: 'asc' },
      }).catch(() => []),
    ]);
    const b = (tenant?.branding ?? {}) as { logoUrl?: string; accentColor?: string; checkinQr?: string; welcomeImageUrl?: string };
    // Priced for TODAY in the salon's own timezone — the same rule as the
    // booking page and as the ticket selfCheckIn writes, see checkin-pricing.
    const day = await this.salonDay(tenantId, tenant?.timezone);
    const priced = services.map((sv) => priceService(sv, promos, day));
    const cats = new Map<string, string>();
    for (const sv of services) if (sv.category) cats.set(sv.category.id, sv.category.name);
    const panel = await this.kioskPanel(token, tenantId, tenant?.slug ?? null, tenant?.branding);
    return {
      salonName: tenant?.name ?? '',
      logoUrl: b.logoUrl ?? null,
      // rt258: the salon's welcome picture, as the banner of the check-in welcome screen.
      welcomeImageUrl: typeof b.welcomeImageUrl === 'string' && b.welcomeImageUrl.trim() ? b.welcomeImageUrl.trim() : null,
      accentColor: b.accentColor ?? '#6366f1',
      ...panel,
      services: priced,
      addons,
      /** Today's promotion, for the band at the top. Null when none runs. */
      promo: promoBanner(promos, day, [...cats].map(([id, name]) => ({ id, name }))),
    };
  }

  /**
   * The kiosk's side panel: a QR to check in on your own phone (the same
   * /checkin?c=CODE link the desk shows), the salon's Google review link when
   * its review program is on, and the rating badge the booking page shows.
   * Every piece is optional — a failure here never stops a check-in.
   */
  private async kioskPanel(token: string, tenantId: string, slug: string | null, branding: unknown) {
    const out: { checkinUrl: string | null; reviewUrl: string | null; rating: { value: number; count: number } | null; panelQr: 'checkin' | 'review' | 'both' } =
      { checkinUrl: null, reviewUrl: null, rating: null, panelQr: 'checkin' };
    try {
      const sess = await this.prisma.displaySession.findUnique({ where: { token }, select: { pairCode: true } });
      if (sess?.pairCode) out.checkinUrl = `${publicWebBase()}/checkin?c=${encodeURIComponent(sess.pairCode)}`;
    } catch { /* no QR */ }
    if (!this.settings) return out;
    try {
      const brand = this.settings.brandingFrom(branding);
      out.reviewUrl = await this.reviewLink(tenantId, slug);
      const mode = brand.ratingMode || 'auto';
      if (mode === 'manual' && brand.ratingCount > 0) out.rating = { value: Math.round(brand.ratingValue * 10) / 10, count: brand.ratingCount };
      if (mode === 'auto') {
        const agg = await this.prisma.feedback.aggregate({ where: { tenantId }, _avg: { rating: true }, _count: { _all: true } });
        const n = agg?._count?._all ?? 0;
        if (n > 0) out.rating = { value: Math.round((agg._avg.rating ?? 0) * 10) / 10, count: n };
      }
      const want = brand.checkinQr === 'review' || brand.checkinQr === 'both' ? brand.checkinQr : 'checkin';
      // Asked for a review QR with no review link to point at: the check-in QR it is.
      out.panelQr = want !== 'checkin' && !out.reviewUrl ? 'checkin' : want;
    } catch { /* panel extras are best-effort */ }
    return out;
  }

  /**
   * Where a review QR on the salon's own screens points. With the review
   * program on: the salon's /review page (stars first, then Google). With it
   * off but Google connected (a Business Profile, a Place ID or a pasted
   * link): Google's own "write a review" page — a salon that connected its
   * Google Maps listing gets the QR without a second switch to find. Null
   * when there is no Google link at all.
   */
  private async reviewLink(tenantId: string, slug: string | null): Promise<string | null> {
    if (!this.settings) return null;
    const review = await this.settings.getReviewSettings(tenantId);
    const google = await this.settings.effectiveGoogleReviewUrl(tenantId, review);
    if (!google) return null;
    return review.enabled && slug ? `${publicWebBase()}/review/${encodeURIComponent(slug)}/salon` : google;
  }

  /** Per salon, briefly: the display polls every second. Keyed by tenantId only. */
  private readonly brandCache = new Map<string, { at: number; v: DisplayBrand }>();

  /**
   * What the customer display needs for its welcome screen, read from the
   * salon's own settings: name, logo, accent, welcome photo, review QR.
   * Before, only the register's last push carried these — a display paired
   * while no register was open (or a register with an old cached catalog)
   * showed a blank generic "Welcome" with no logo and no Google QR.
   */
  async displayBrand(tenantId: string): Promise<DisplayBrand> {
    const hit = this.brandCache.get(tenantId);
    if (hit && Date.now() - hit.at < BRAND_CACHE_MS) return hit.v;
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true, branding: true } });
    const b = (t?.branding ?? {}) as { logoUrl?: unknown; accentColor?: unknown; welcomeImageUrl?: unknown };
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const v: DisplayBrand = {
      salonName: str(t?.name),
      salonLogo: str(b.logoUrl),
      salonAccent: str(b.accentColor),
      salonWelcome: str(b.welcomeImageUrl),
      reviewUrl: await this.reviewLink(tenantId, t?.slug ?? null).catch(() => null),
    };
    this.brandCache.set(tenantId, { at: Date.now(), v });
    return v;
  }

  /**
   * Kiosk: who owns this phone number, in THIS salon only.
   * Returning → first name, an open booking near now (±2 h, the same window
   * check-in uses to mark it ARRIVED), and the services + technician of the
   * last finished visit, limited to what is on the menu today. Never returns
   * a surname, contact, or any record id but menu service ids.
   */
  async kioskLookup(token: string, phone: string) {
    const tenantId = await this.tenantOfToken(token);
    const digits = String(phone ?? '').replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return { returning: false as const };
    const c = await this.customers.findByPhone(tenantId, String(phone));
    if (!c) return { returning: false as const };

    const now = new Date();
    const win = LINK_WINDOW_MIN * 60_000;
    const OPEN = ['PENDING', 'ASSIGNED', 'ACCEPTED', 'CONFIRMED'];
    const [menu, near, lastAppt, lastWalk] = await Promise.all([
      this.prisma.service.findMany({ where: { tenantId, isActive: true }, select: { id: true } }),
      this.prisma.appointment.findMany({
        where: { tenantId, customerId: c.id, status: { in: OPEN as never }, startTime: { gte: new Date(now.getTime() - win), lte: new Date(now.getTime() + win) } },
        select: { startTime: true, serviceId: true, groupId: true, assignedStaff: { select: { firstName: true } } },
        orderBy: { startTime: 'asc' }, take: 10,
      }),
      this.prisma.appointment.findFirst({
        where: { tenantId, customerId: c.id, status: 'COMPLETED' as never },
        select: { startTime: true, serviceId: true, groupId: true, assignedStaff: { select: { firstName: true } } },
        orderBy: { startTime: 'desc' },
      }),
      this.prisma.walkIn.findFirst({
        where: { tenantId, customerId: c.id, status: WalkInStatus.DONE },
        select: { createdAt: true, items: true, assignedStaff: { select: { firstName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const onMenu = new Set(menu.map((m) => m.id));
    const keep = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x && onMenu.has(x)))].slice(0, 8);

    // Today's booking: the first one near now, plus the rest of its group.
    let appointment: { at: string; serviceIds: string[]; staffName: string | null } | null = null;
    if (near.length) {
      const first = near[0];
      const same = near.filter((a) => (first.groupId ? a.groupId === first.groupId : a === first));
      appointment = { at: first.startTime.toISOString(), serviceIds: keep(same.map((a) => a.serviceId)), staffName: first.assignedStaff?.firstName ?? null };
    }

    // Last finished visit: a ticket or a booking, whichever is more recent.
    let lastVisit: { at: string; serviceIds: string[]; staffName: string | null } | null = null;
    const walkAt = lastWalk ? new Date(lastWalk.createdAt).getTime() : 0;
    const apptAt = lastAppt ? new Date(lastAppt.startTime).getTime() : 0;
    if (lastWalk && walkAt >= apptAt) {
      const items = Array.isArray(lastWalk.items) ? (lastWalk.items as { serviceId?: string | null }[]) : [];
      lastVisit = { at: new Date(walkAt).toISOString(), serviceIds: keep(items.map((i) => i?.serviceId)), staffName: lastWalk.assignedStaff?.firstName ?? null };
    } else if (lastAppt) {
      const group = lastAppt.groupId
        ? await this.prisma.appointment.findMany({ where: { tenantId, groupId: lastAppt.groupId, customerId: c.id }, select: { serviceId: true }, take: 8 })
        : [{ serviceId: lastAppt.serviceId }];
      lastVisit = { at: new Date(apptAt).toISOString(), serviceIds: keep(group.map((g) => g.serviceId)), staffName: lastAppt.assignedStaff?.firstName ?? null };
    }
    if (lastVisit && !lastVisit.serviceIds.length) lastVisit = null;

    const first = (c.firstName ?? '').trim();
    return {
      returning: true as const,
      firstName: first && first !== 'Walk-in' ? first.slice(0, 40) : null,
      // rt300: only whether to ask for an email — never the email itself.
      askEmail: !c.email && !c.emailAskedAt,
      appointment,
      lastVisit,
    };
  }

  /** The salon's weekday and date promotions, read straight from settings. */
  private async promosOf(tenantId: string): Promise<PromoSettings> {
    // A promotion that cannot be read is a promotion that does not apply —
    // never a reason to stop a customer who is standing at the kiosk. So the
    // read is fenced whole, not just its promise: a client without this table
    // throws synchronously, and .catch alone would not have caught it.
    try {
      const rows = await this.prisma.setting.findMany({
        where: { tenantId, key: { in: [WEEKDAY_DISCOUNTS_KEY, DATE_DISCOUNTS_KEY] } },
        select: { key: true, value: true },
      });
      const byKey = new Map<string, unknown>(rows.map((r) => [r.key, r.value] as [string, unknown]));
      // The kiosk is a walk-in: online-only promotions are not quoted here.
      return {
        weekday: (programFor(byKey.get(WEEKDAY_DISCOUNTS_KEY) as PromoSettings['weekday'], 'walkin') ?? null) as PromoSettings['weekday'],
        dates: (dateRulesFor(byKey.get(DATE_DISCOUNTS_KEY) as { rules?: { appliesTo?: unknown }[] } | null, 'walkin') ?? null) as unknown as PromoSettings['dates'],
      };
    } catch {
      return {};
    }
  }

  private async salonDay(tenantId: string, tz?: string | null): Promise<SalonDay> {
    let zone = tz ?? null;
    if (!zone) {
      try {
        const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
        zone = t?.timezone ?? null;
      } catch { zone = null; }
    }
    const now = new Date();
    const z = zone || 'America/Chicago';
    return { dayKey: dayKeyTz(now, z), weekday: weekdayTz(now, z) };
  }

  /**
   * Kiosk: the customer checks themselves in. The ticket lands in the WAITING
   * queue and is then seated on the up-next technician when one is free.
   *
   * A PARTY is one ticket per person. "How many of you? 2" used to make one
   * ticket for the person holding the phone — her services, her price, one
   * technician — with "· 2 people" written on it, and the desk had to create
   * the friend by hand. Now each guest arrives with their own services and
   * becomes their own ticket, seated on their own technician, priced on their
   * own. The guests carry no contact of their own (the person who checked in
   * is the party's contact) and say who they came with.
   */
  async selfCheckIn(
    token: string,
    dto: {
      firstName?: string; lastName?: string; phone?: string; email?: string; birthDate?: string;
      serviceIds?: string[]; addonIds?: string[]; partySize?: number; note?: string; unfinished?: boolean; emailAsked?: boolean;
      guests?: { firstName?: string; serviceIds?: string[]; addonIds?: string[] }[];
    },
  ) {
    const tenantId = await this.tenantOfToken(token);
    const name = (dto.firstName ?? '').trim().slice(0, 80);
    if (!name) throw new BadRequestException('Please enter your name.');
    const guests = (Array.isArray(dto.guests) ? dto.guests : []).slice(0, 9);
    const party = Math.max(1, Math.min(20, Math.round(Math.max(dto.partySize ?? 1, guests.length + 1))));

    // Only services that really belong to this salon and are on the menu —
    // read once for the whole party.
    const allIds = [...new Set([...(dto.serviceIds ?? []), ...guests.flatMap((g) => g?.serviceIds ?? [])])].filter((x) => typeof x === 'string' && x).slice(0, 60);
    const [svcs, promos, day] = allIds.length
      ? await Promise.all([
          this.prisma.service.findMany({
            where: { id: { in: allIds }, tenantId, isActive: true },
            select: { id: true, name: true, priceCents: true, discountPercent: true, discountCents: true, durationMinutes: true, category: { select: { id: true, name: true } } },
          }),
          this.promosOf(tenantId),
          this.salonDay(tenantId),
        ])
      : [[], {} as PromoSettings, { dayKey: '', weekday: -1 } as SalonDay];
    // The SAME price the kiosk just showed. Before this the screen printed the
    // list price and the ticket applied the discount, so a customer read $65
    // on the wall and $52 on the receipt; and the weekday promotion was never
    // applied to a walk-in at all, only to online bookings.
    const byId = new Map(svcs.map((sv) => [sv.id, sv] as const));
    // `visitPct`: her first-visit tier, when better than today's promotion (one best %, never both).
    const itemsFor = (ids: string[] | undefined, visitPct = 0) => [...new Set(ids ?? [])].slice(0, 12)
      .map((id) => byId.get(id))
      .filter((sv): sv is (typeof svcs)[number] => !!sv)
      .map((sv) => {
        const priced = priceService(sv, promos, day);
        return {
          lineId: randomBytes(12).toString('base64url'),
          serviceId: sv.id,
          name: sv.name,
          priceCents: visitPct > priced.promoPercent ? netCents(sv.priceCents, priced.discountCents > 0 ? 0 : priced.discountPercent, visitPct, priced.discountCents) : priced.netCents,
          durationMinutes: sv.durationMinutes,
          staffId: null as string | null,
        };
      });

    // Build the CRM record so a self-served walk-in is remarketable like any other.
    // rt300: a mistyped email from the kiosk is dropped, never a failed check-in.
    const email = kioskEmail(dto.email);
    const linked = (dto.phone?.trim() || email)
      ? await this.customers.findOrCreateByContact(tenantId, {
          firstName: name, lastName: dto.lastName, phone: dto.phone, email, birthDate: dto.birthDate,
        })
      : null;
    // She saw the email step (gave one or skipped): the kiosk will not ask her again.
    if (dto.emailAsked && linked?.id) {
      await this.prisma.customer.updateMany({ where: { id: linked.id, tenantId }, data: { emailAskedAt: new Date() } }).catch(() => undefined);
    }

    const fullName = `${name}${dto.lastName?.trim() ? ' ' + dto.lastName.trim() : ''}`.slice(0, 80);
    const guestNames = guests.map((g, i) => (g?.firstName ?? '').trim().slice(0, 80) || `Guest ${i + 2}`);
    const partyNote = party > 1 ? `Party of ${party}: ${[name, ...guestNames].join(', ')}` : '';
    const visitPct = linked?.id && typeof this.walkins?.walkInVisitTierPct === 'function'
      ? await this.walkins.walkInVisitTierPct(tenantId, linked.id).catch(() => 0)
      : 0;
    const mainItems = itemsFor(dto.serviceIds, visitPct);
    // Add-ons ride on the service they belong to (walkins.service addonLines);
    // without the walk-ins module they are simply not taken.
    const withAddons = async (items: ReturnType<typeof itemsFor>, addonIds?: string[]) => {
      if (!addonIds?.length || !this.walkins || typeof this.walkins.addonLines !== 'function') return items;
      const extra = await this.walkins.addonLines(tenantId, addonIds, items as never).catch(() => []);
      return [...items, ...(extra as unknown as typeof items)];
    };
    const mainWithAddons = await withAddons(mainItems, dto.addonIds);
    // One party, one groupId: the floor shows them together and the till can
    // bill them on one receipt or several.
    const groupId = guests.length ? `ci-${randomUUID()}` : null;
    const walkIn = await this.prisma.walkIn.create({
      data: {
        tenantId,
        serviceId: mainItems[0]?.serviceId ?? null,
        customerId: linked?.id ?? null,
        customerName: fullName,
        phone: dto.phone?.trim().slice(0, 40) || null,
        note: [dto.unfinished ? UNFINISHED_NOTE : '', dto.note?.trim(), guests.length ? partyNote : ''].filter(Boolean).join(' · ').slice(0, 300) || null,
        partySize: party,
        items: mainWithAddons as unknown as Prisma.InputJsonValue,
        source: 'walkin',
        status: WalkInStatus.WAITING,
        ...({ groupId } as object),
      },
      select: { id: true },
    });
    // A customer with a booking near now checks in on the tablet: she is that booking.
    const bookedAs = await linkWalkInToBooking(this.prisma as never, tenantId, walkIn.id, linked?.id ?? null, new Date(), {
      phone: dto.phone ?? null, firstName: name, lastName: dto.lastName ?? null,
    }).catch(() => null);
    const guestIds: string[] = [];
    for (let i = 0; i < guests.length; i++) {
      const items = await withAddons(itemsFor(guests[i]?.serviceIds), guests[i]?.addonIds);
      const g = await this.prisma.walkIn.create({
        data: {
          tenantId,
          serviceId: items[0]?.serviceId ?? null,
          customerId: null,
          customerName: guestNames[i],
          phone: null,
          note: `With ${fullName} · ${partyNote}`.slice(0, 300),
          partySize: party,
          items: items as unknown as Prisma.InputJsonValue,
          source: 'walkin',
          status: WalkInStatus.WAITING,
          ...({ groupId } as object),
        },
        select: { id: true },
      });
      guestIds.push(g.id);
    }
    // The friends she booked with are the rest of her booking's group.
    if (bookedAs && guestIds.length) await linkPartyToGroup(this.prisma as never, tenantId, bookedAs, guestIds).catch(() => []);
    if (!bookedAs && typeof this.walkins?.noteNewClient === 'function') await this.walkins.noteNewClient(tenantId, walkIn.id);
    // Straight onto the "up next" technician — the owner asked that a phone
    // check-in not sit as a WAITING card until somebody presses "Giao". Each
    // person of a party gets their own; whoever cannot be seated simply waits.
    // A guest who walked away from the kiosk is NOT seated: the desk finds
    // them first and asks what they would like.
    const seat = async (id: string) => (this.walkins && !dto.unfinished ? await this.walkins.seatSelfCheckIn(tenantId, id).catch(() => null) : null);
    const staffId = await seat(walkIn.id);
    let guestsSeated = 0;
    for (const id of guestIds) if (await seat(id)) guestsSeated += 1;
    // The desk's board is polling; this makes it fetch now, while the
    // customer is still looking up from their phone.
    liveEvents.emit(tenantId, 'walkins', walkIn.id);
    // Walk-in 2.0: "about how long?" — a range, shown on the thank-you screen.
    let estimate: { min: number; max: number } | null = null;
    if (!staffId && typeof this.walkins?.etaFor === 'function') {
      try { estimate = await this.walkins.etaFor(tenantId, walkIn.id); } catch { estimate = null; }
    }
    // Massage / spa: forms still to sign — a link the iPad opens right here.
    let formsToken: string | null = null;
    if (this.forms) {
      try { formsToken = (await this.forms.kioskLink(tenantId, walkIn.id))?.token ?? null; } catch { formsToken = null; }
    }
    return {
      ok: true, id: walkIn.id, queued: !staffId, seated: !!staffId,
      ...(estimate ? { estimate } : {}),
      ...(formsToken ? { formsToken } : {}),
      ...(guestIds.length ? { guestIds, guestsSeated } : {}),
    };
  }

  private tid(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  // Long, unguessable secret the paired device uses to poll + post tips.
  private newToken(): string {
    return randomBytes(24).toString('base64url');
  }

  // Short, human-friendly code shown on the register to link a device once.
  // Excludes easily-confused characters (0/O, 1/I).
  private newPairCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length];
    return code;
  }

  private info(s: { pairCode: string }) {
    return { pairCode: s.pairCode, pairUrl: displayPairUrl(s.pairCode), displayUrl: displayBaseUrl() };
  }

  /** Register: fetch (or lazily create) this salon's pairing info. */
  async getSession(user: AuthenticatedUser) {
    const tenantId = this.tid(user);
    const s = (await this.prisma.displaySession.findUnique({ where: { tenantId } })) ?? (await this.createSession(tenantId));
    return this.info(s);
  }

  /** Register: revoke the current link (old token/code stop working) and issue a new one. */
  async rotate(user: AuthenticatedUser) {
    const tenantId = this.tid(user);
    await this.prisma.displaySession.deleteMany({ where: { tenantId } });
    return this.info(await this.createSession(tenantId));
  }

  private async createSession(tenantId: string) {
    for (let i = 0; i < 6; i++) {
      try {
        return await this.prisma.displaySession.create({
          data: { tenantId, token: this.newToken(), pairCode: this.newPairCode() },
        });
      } catch (e) {
        // A concurrent create (same tenant) or a rare token/code clash — return the
        // existing row if present, else retry with fresh values.
        const existing = await this.prisma.displaySession.findUnique({ where: { tenantId } });
        if (existing) return existing;
        if (i === 5) throw e;
      }
    }
    throw new Error('Could not create display session');
  }

  /**
   * Register: store the latest display state. Tenant comes from the JWT — never the
   * client — so one salon can only ever write its own display. `payTicket` is kept
   * ONLY while a ticket is in the paid state, so a stray tip can't attach to nothing.
   */
  async pushState(user: AuthenticatedUser, state: Record<string, unknown>, payTicket?: Record<string, unknown>) {
    const tenantId = this.tid(user);
    const exists = await this.prisma.displaySession.findUnique({ where: { tenantId }, select: { id: true } });
    if (!exists) await this.createSession(tenantId);
    const isPaid = (state?.status as string | undefined) === 'paid';
    await this.prisma.displaySession.update({
      where: { tenantId },
      data: {
        state: state as unknown as Prisma.InputJsonValue,
        payTicket: isPaid && payTicket ? (payTicket as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
    return { ok: true };
  }

  /** Public: exchange a short pairing code for the long polling token. */
  async pair(pairCode: string) {
    const code = (pairCode || '').trim().toUpperCase();
    if (!code) throw new BadRequestException('Missing code');
    const s = await this.prisma.displaySession.findUnique({ where: { pairCode: code }, select: { token: true } });
    if (!s) throw new NotFoundException('That code is not valid. Check the register and try again.');
    return { token: s.token };
  }

  /** Public: which salon's nudges a paired device may hear (its token's tenant only), or 404. */
  async streamTenant(token: string): Promise<string> {
    return this.tenantOfToken(token);
  }

  /** Public: the paired device polls the current customer-facing state (no secrets). */
  async stateByToken(token: string) {
    const s = await this.prisma.displaySession.findUnique({ where: { token }, select: { tenantId: true, state: true, updatedAt: true } });
    if (!s) throw new NotFoundException('This screen is not linked. Re-pair it from the register.');
    // The salon's own branding fills what the register did not send (or
    // sent stale). Never fatal: the screen keeps working without it.
    const brand = await this.displayBrand(s.tenantId).catch(() => null);
    return { state: withBrand(s.state as Record<string, unknown> | null, brand), at: s.updatedAt };
  }

  /**
   * Public: record an after-payment QR tip the customer chose on the paired device.
   * The tip goes straight to the tech (they scan the QR with their phone) — this only
   * LOGS it for payroll visibility. Tenant + techs come from the server-side pay ticket
   * (never the client), and it is idempotent per paid ticket so a re-tap can't double it.
   */
  async recordTip(token: string, amountCents: number) {
    const amount = Math.round(amountCents);
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Invalid tip amount');
    const s = await this.prisma.displaySession.findUnique({ where: { token } });
    if (!s) throw new NotFoundException('This screen is not linked.');
    const pt = (s.payTicket as unknown as PayTicket | null) || null;
    if (!pt || !Array.isArray(pt.techs) || pt.techs.length === 0) return { ok: true, recorded: false };
    if (s.lastTipRef === pt.ref) return { ok: true, recorded: false };
    // Atomically claim this ticket ref so two quick taps record the tip only once.
    const claim = await this.prisma.displaySession.updateMany({
      where: { token, NOT: { lastTipRef: pt.ref } },
      data: { lastTipRef: pt.ref },
    });
    if (claim.count === 0) return { ok: true, recorded: false };

    const techs = pt.techs.filter((t) => t && t.staffMemberId);
    const totalW = techs.reduce((sum, t) => sum + Math.max(0, t.weightCents || 0), 0);
    let assigned = 0;
    for (let i = 0; i < techs.length; i++) {
      const last = i === techs.length - 1;
      const share = last
        ? Math.max(0, amount - assigned)
        : totalW > 0
          ? Math.round((amount * Math.max(0, techs[i].weightCents || 0)) / totalW)
          : Math.round(amount / techs.length);
      assigned += share;
      if (share <= 0) continue;
      // Defense in depth: the tech must belong to THIS session's tenant.
      const tech = await this.prisma.staffMember.findFirst({
        where: { id: techs[i].staffMemberId, tenantId: s.tenantId },
        select: { id: true },
      });
      if (!tech) continue;
      try {
        await this.prisma.tipLog.create({
          data: { tenantId: s.tenantId, staffMemberId: techs[i].staffMemberId, amountCents: share, method: 'QR' },
        });
      } catch (e) {
        this.logger.warn(`Display tip log failed: ${(e as Error).message}`);
      }
    }
    return { ok: true, recorded: true };
  }
}

/** rt300: a plausible email from the kiosk, lower-cased — anything else is dropped. */
export function kioskEmail(raw: unknown): string | undefined {
  const e = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return e.length <= 160 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) ? e : undefined;
}
