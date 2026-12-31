import { BadRequestException, HttpException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { salonDay } from '../promotions/promo-read';
import { ContentChatService } from './content-chat.service';
import { CLIENT_PROGRAMS_KEY, tradeOf } from './client-programs';
import { currencyOf } from './ads-proposal';
import { writeIndustry } from '../common/industry';
import { SettingsService } from '../settings/settings.service';
import { ReferralService } from '../referral/referral.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { GiftCardsService } from '../gift-cards/gift-cards.service';
import { currentRun, readStore, PROMO_RUNS_KEY } from '../promotions/promo-run';
import { PromoRunService } from './promo-run.service';
import { birthGift, BOARD_SETTINGS, CHANNELS, EVENT_AHEAD, RECALL_DAYS, boardStates, startLevels, eventAsk, giftWords, pointsFor, tiersOf, visitPatch, visitTiers, type BoardState } from './program-board';
import { HOLDS, buildRoad, readFacts, seedLevels, type Need, type Road, type ShopFacts, type VisitRow } from './program-facts';
import { GrowthService } from '../growth/growth.service';
import { addDaysToKey, startOfDayTz } from '../common/salon-time';
import { salonYmd } from '../settings/promo-window';
import { cleanZips } from '../settings/nearby-perks';
import { GAIN_TIMES, readTag, type OffersPatch } from '../settings/new-client-offers';
import { spaKind } from '../common/wash-house';
import { cleanOffers, NEW_OFFERS_KEY } from '../settings/new-client-offers';
import { isBeauty, kitOf, splitKey, type BeautyKey } from '../settings/trade-kit';
import { TRADE_LINES } from './trade-lines';
import { parseAddress } from './region-events';
import { bookingReady } from '../support/booking-ready';
import { publicWebBase } from '../common/public-url.util';
import { cleanSet, cleanWords, moved, openEdit, shownEdit, type LineEdit } from './program-edit';
import { FeedbackService } from '../feedback/feedback.service';
import { GoogleReviewsService } from '../google-reviews/google-reviews.service';
import { DESIGN_KEY } from '../designs/design-photos';
import { LANG_NAME, phraseWrong } from './lang-guard';
import { stripFlags } from './no-flags';
import { isVnd } from '../growth/money';
import {
  CLIENT_PLAYS_KEY, NUM_HELP, applyChange, playMoney, tryChange, wordsOf, wordsStop, autoConfig, autoRows, blockers, buildPlays, changedSince, chosenKeys, cleanAnswer, cleanPlays, clientView, guessFor, withUsual, guessFrom, lockedPlays, mainLabel, playGroup, runDay, seedNums, tradeShown, tradeState,
  type AutoRow, type ClientLive, type Play, type Priced, type PlaysConfig, type TradeState,
} from './program-plays';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
/** The letters a line sends, as they are filed. */
const LETTER: Record<string, string> = { thanks: 'campaign:thanks', back: 'campaign:winBack', long: 'campaign:reactivation', recall: 'campaign:reactivation', birth: 'campaign:birthday', asked: 'campaign:askedNotBooked', refill: 'rebooking' };
/** One shop read once: `config` holds only what is known, `view` has a usual price where none is (never stored). */
interface ForShop { config: PlaysConfig; view: PlaysConfig; usual: boolean; facts: ShopFacts | null; road: Road | null }
interface Shop { slug: string; trade: string; currency: string; name: string; /** Australia: the seasons are the other way round */ south: boolean; /** somebody chose the trade; false = it is only the default */ picked: boolean; /** the industry on file: a head spa is filed as a spa (rt737) */ filed: string }

/**
 * rt712 — the two kinds of programs for ONE shop: the team prepares and sends,
 * the owner picks on the plan link, the team ticks the setup off and runs it.
 *
 * Team side: the tenant comes from the login, and only Lumio (Super Admin or a
 * support session) reads or writes — the page holds what to say to the owner.
 * Link side: the tenant comes from the verified link token only.
 * rt722 — a nail shop's program is one board in four parts. Once the owner said yes,
 * the team starts a line right here: the switch goes through that feature's own
 * service, so its rules and its audit stay the same.
 */
@Injectable()
export class ProgramPlaysService {
  constructor(
    private readonly prisma: PrismaService, @Optional() private readonly chat?: ContentChatService,
    @Optional() private readonly settings?: SettingsService, @Optional() private readonly referral?: ReferralService, @Optional() private readonly campaigns?: CampaignsService,
    @Optional() private readonly giftCards?: GiftCardsService, @Optional() private readonly promos?: PromoRunService, @Optional() private readonly growth?: GrowthService,
    @Optional() private readonly feedback?: FeedbackService, @Optional() private readonly google?: GoogleReviewsService,
  ) {}
  private get db(): Row { return this.prisma as Row; }

  private async shop(tenantId: string): Promise<Shop> {
    const [t, ind] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true, businessType: true, name: true, slug: true } }).catch(() => null),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'industry' } }, select: { value: true } }).catch(() => null),
    ]);
    const trade = tradeOf(ind?.value, t?.businessType);
    const stored = String((ind?.value as { key?: string } | null)?.key ?? ind?.value ?? '').toUpperCase();
    const kind = trade === 'SPA' ? await this.spaKindOf(tenantId) : trade;
    return { trade: kind, filed: trade, currency: currencyOf(t?.market), name: String(t?.name ?? ''), slug: String(t?.slug ?? ''), south: String(t?.market ?? '').toUpperCase() === 'AU', picked: stored === trade };
  }
  /**
   * rt737: a spa whose menu is head washes is written for as one. Not when a person said "spa" after seeing the choice,
   * and not over words an owner agreed to or offers clients already read: those change only when a person changes them.
   */
  private async spaKindOf(tenantId: string): Promise<string> {
    const rows: Row[] = await Promise.resolve(this.db.setting.findMany({ where: { tenantId, key: { in: [CLIENT_PLAYS_KEY, NEW_OFFERS_KEY] } }, select: { key: true, value: true } })).catch(() => []) ?? [];
    const c = rows.find((r) => r.key === CLIENT_PLAYS_KEY)?.value ?? {}; if (c.tradeOk === 'WASH') return 'WASH'; if (c.asSpa === true) return 'SPA';
    if (c.decision?.at) return 'SPA';
    const o = cleanOffers(rows.find((r) => r.key === NEW_OFFERS_KEY)?.value ?? null);
    if (o.trade === 'SPA' && [o.art, o.duo, o.redo, o.tryNail].some((x) => x.enabled)) return 'SPA';
    const menu: Row[] = await Promise.resolve(this.db.service.findMany({ where: { tenantId, isActive: true, archivedAt: null }, select: { name: true, category: { select: { name: true } } }, take: 400 })).catch(() => []) ?? [];
    return spaKind('SPA', menu.map((x) => ({ name: x.name, cat: x.category?.name ?? null })));
  }
  private async read(tenantId: string, s: Shop, db: Row = this.db): Promise<PlaysConfig> {
    const row: Row = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_PLAYS_KEY } }, select: { value: true } });
    return cleanPlays(row?.value ?? null, s.trade, s.currency);
  }
  /** Read, change, write — one at a time per shop, so the owner's yes is never lost under a team member's save. */
  private async change(tenantId: string, s: Shop, fn: (c: PlaysConfig) => PlaysConfig): Promise<PlaysConfig> {
    return this.db.$transaction(async (tx: Row) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:${CLIENT_PLAYS_KEY}`}))`;
      const next = cleanPlays(fn(await this.read(tenantId, s, tx)), s.trade, s.currency);
      await tx.setting.upsert({ where: { tenantId_key: { tenantId, key: CLIENT_PLAYS_KEY } }, create: { tenantId, key: CLIENT_PLAYS_KEY, value: next }, update: { value: next } });
      return next;
    });
  }
  private async audit(tenantId: string, userId: string | null, action: string, metadata: Record<string, unknown>) {
    try { await this.db.auditLog?.create({ data: { tenantId, userId, action, resourceType: 'client_plays', metadata } }); } catch { /* best effort */ }
  }
  private team(user: AuthenticatedUser): string {
    if (user.role !== UserRole.SUPER_ADMIN && !user.supportSession) throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    const t = resolveTenantScope(user);
    if (!t) throw new ForbiddenException('Chọn tiệm trước.');
    return t;
  }

  /** The shop's own menu, for the prices the offers are worked out from. */
  private async menu(tenantId: string, food: boolean): Promise<Priced[]> {
    if (food) {
      const dishes: Row[] = await this.db.menuItem.findMany({ where: { tenantId, isActive: true, priceCents: { gt: 0 } }, select: { name: true, category: true, priceCents: true }, orderBy: { sortOrder: 'asc' }, take: 400 }).catch(() => []);
      if (dishes.length) return dishes.map((r) => ({ name: String(r.name).slice(0, 80), cents: Number(r.priceCents) || 0, min: 60 }));
    }
    const rows: Row[] = await this.db.service.findMany({ where: { tenantId, isActive: true, archivedAt: null, priceCents: { gt: 0 } }, select: { id: true, name: true, priceCents: true, durationMinutes: true, category: { select: { name: true } } }, orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }], take: 300 }).catch(() => []);
    // rt723: what this shop really books most comes first, so "hay bán nhất" is its own best seller and not the first line of the menu
    const sold: Row[] = await Promise.resolve(this.db.appointment?.groupBy?.({ by: ['serviceId'], where: { tenantId, status: { notIn: ['CANCELLED', 'REJECTED', 'NO_SHOW'] }, startTime: { gte: new Date(Date.now() - 120 * 86_400_000) } }, _count: { _all: true } })).catch(() => []) ?? [];
    const n = new Map<string, number>(sold.map((x) => [String(x.serviceId), Number(x._count?._all) || 0]));
    // a handful of bookings is not a best seller yet (rt737: two bookings made Annie's dearest line "the" price)
    if ([...n.values()].reduce((a, x) => a + x, 0) >= 10) rows.sort((a, b) => (n.get(String(b.id)) ?? 0) - (n.get(String(a.id)) ?? 0));
    return rows.map((r) => ({ name: String(r.name).slice(0, 80), cents: Number(r.priceCents) || 0, min: Number(r.durationMinutes) || 60, ...(r.category?.name ? { cat: String(r.category.name).slice(0, 60) } : {}) }));
  }

  /** What is really switched on at this shop, read from each feature's own setting. */
  async autoOf(tenantId: string, trade: string): Promise<AutoRow[]> {
    const rows: Row[] = await this.db.setting.findMany({ where: { tenantId, key: { in: ['content_autopilot', 'campaign_settings', 'reminder_settings', 'gift_card_sale', 'loyalty_settings', 'feedback_settings', 'rebooking_settings', 'referral_settings', 'googleReviews'] } }, select: { key: true, value: true } }).catch(() => []);
    const v = new Map<string, Row>(rows.map((r) => [r.key, r.value ?? {}]));
    const on = (k: string) => v.get(k)?.enabled === true;
    const camp = (k: string) => v.get('campaign_settings')?.[k]?.enabled === true;
    const mode = String(v.get('content_autopilot')?.mode ?? 'off');
    return autoRows(trade, {
      posts: mode === 'review' || mode === 'auto', bot: null, voice: null, asked: camp('askedNotBooked'), reminder: on('reminder_settings'), giftshop: on('gift_card_sale'),
      points: on('loyalty_settings'), feedback: on('feedback_settings'), rebook: on('rebooking_settings'), winBack: camp('winBack'), reactivation: camp('reactivation'), birthday: camp('birthday'),
      referral: on('referral_settings'), reviews: v.get('googleReviews')?.enabled === true && v.get('googleReviews')?.connected === true,
    });
  }

  /**
   * rt723 — what THIS shop's own rows say: visits by weekday, new clients, who came back, reviews, what is connected,
   * how it pays. One tenant's rows only; a table that cannot be read leaves its number out instead of guessing it.
   */
  private async factsOf(tenantId: string, s: Shop, today: string, extra: string[] = []): Promise<{ facts: ShopFacts; running: Map<string, unknown> } | null> {
    if (!playGroup(s.trade) || !this.growth) return null;
    const z = async <T>(f: () => Promise<T> | undefined, d: T): Promise<T> => { try { return (await f()) ?? d; } catch { return d; } };
    const t: Row = await z(() => this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true, commissionPct: true } }), null as Row); const tz = t?.timezone || 'UTC';
    const from = addDaysToKey(today, -55); const far = startOfDayTz(addDaysToKey(today, -200), tz); const soon = new Date(Date.now() + 86_400_000);
    const person = { select: { createdAt: true, importedVisits: true, email: true } };
    const [days, appts, walks, sets, services, staff, techs, booked60, rating, chat, voice, pay, birthdays] = await Promise.all([
      z(() => this.growth!.countRange(tenantId, tz, from, today), new Map() as Awaited<ReturnType<GrowthService['countRange']>>),
      z(() => this.db.appointment.findMany({ where: { tenantId, status: { in: ['ARRIVED', 'COMPLETED'] }, startTime: { gte: far, lte: soon } }, select: { customerId: true, startTime: true, status: true, customer: person }, orderBy: { startTime: 'desc' }, take: 8000 }) as Promise<Row[]>, [] as Row[]),
      z(() => this.db.walkIn.findMany({ where: { tenantId, status: 'DONE', customerId: { not: null }, appointmentId: null, createdAt: { gte: far } }, select: { customerId: true, createdAt: true, customer: person }, orderBy: { createdAt: 'desc' }, take: 8000 }) as Promise<Row[]>, [] as Row[]),
      z(() => this.db.setting.findMany({ where: { tenantId, key: { in: [...BOARD_SETTINGS, 'booking_rules'] } }, select: { key: true, value: true } }) as Promise<Row[]>, [] as Row[]),
      z(() => this.db.service.findMany({ where: { tenantId, isActive: true, archivedAt: null }, select: { name: true, walkInOnly: true, durationMinutes: true, category: { select: { name: true } } }, take: 400 }) as Promise<Row[]>, [] as Row[]),
      z(() => this.db.staffMember.count({ where: { tenantId, isActive: true, takesAppointments: true } }) as Promise<number>, 0),
      z(() => this.db.staffMember.findMany({ where: { tenantId, isActive: true, payType: 'COMMISSION', commissionPercent: { gt: 0 } }, select: { commissionPercent: true }, take: 100 }) as Promise<Row[]>, [] as Row[]),
      z(() => this.db.appointment.count({ where: { tenantId, createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } } }) as Promise<number>, 0),
      z(() => this.db.googleReview.aggregate({ where: { tenantId }, _count: { _all: true }, _avg: { starRating: true } }) as Promise<Row>, null as Row),
      z(() => this.db.messengerConnection.findUnique({ where: { tenantId }, select: { enabled: true } }) as Promise<Row>, null as Row),
      z(() => this.db.voiceLine.count({ where: { tenantId } }) as Promise<number>, 0),
      z(() => this.settings?.hasOnlineProvider(tenantId), false),
      z(() => this.db.customer.count({ where: { tenantId, birthDate: { not: null }, email: { not: null } } }) as Promise<number>, 0),
    ]);
    const running = new Map<string, unknown>(sets.map((r) => [String(r.key), r.value])); running.set(CHANNELS, { page: !!chat, chat: chat?.enabled === true, voice: voice > 0 });
    const hours = (running.get('booking_rules') as Row)?.businessHours;
    const pays = techs.map((x) => Number(x.commissionPercent)).filter((n) => n >= 20 && n <= 90).sort((a, b) => a - b);
    const shopPct = Number(t?.commissionPct); const own = Number.isFinite(shopPct) && shopPct >= 20 && shopPct <= 90;
    const visit = (c: Row, at: Date, completed: boolean): VisitRow => ({ customerId: c?.customerId ?? null, day: salonYmd(new Date(at), tz), completed, email: !!c?.customer?.email, since: c?.customer?.createdAt ? salonYmd(new Date(c.customer.createdAt), tz) : null, imported: Number(c?.customer?.importedVisits) > 0 });
    const online = services.filter((x) => !x.walkInOnly); const total = Number(rating?._count?._all) || 0;
    const facts = readFacts({
      trades: [s.trade, ...extra], ...(isBeauty(s.trade) ? { away: TRADE_LINES[s.trade].away } : {}),
      today, days: [...days].map(([day, m]) => ({ day, visits: m.visits, newClients: m.newClients, returning: m.returning, showed: m.showed, autoNoShow: m.autoNoShow, unclosed: m.unclosed, reviews: m.reviews })),
      visits: [...appts.map((a) => visit(a, a.startTime, a.status === 'COMPLETED')), ...walks.map((w) => visit(w, w.createdAt, false))],
      open: Array.isArray(hours) && hours.length === 7 ? hours.map((h: Row) => h?.closed !== true) : null,
      menu: services.map((x) => ({ name: String(x.name ?? ''), cat: x.category?.name ?? null })),
      bookable: bookingReady({ services: online.length, zeroMinutes: online.filter((x) => !(Number(x.durationMinutes) > 0)).length, staff }, false).state === 'ready', booked60,
      reviews: total > 0 ? { total, avg: Number(rating._avg?.starRating) || 0 } : null,
      google: (running.get('googleReviews') as Row)?.connected === true, chat: chat?.enabled === true, page: !!chat, voice: voice > 0, pay, birthdays,
      pct: own ? { value: Math.round(shopPct), from: 'shop' } : pays.length ? { value: pays[Math.floor(pays.length / 2)], from: 'staff' } : null,
    });
    return { facts, running };
  }
  /** The saved program with this shop's own numbers where nobody has saved one, and its plan. */
  private async forShop(tenantId: string, s: Shop, c: PlaysConfig, menu: Priced[], today: string): Promise<ForShop> {
    const g = playGroup(s.trade)!; const all = guessFrom(g, menu, s.currency); const guess = c.extra.length ? { ...all, main: guessFor(s.trade, menu, s.currency) ?? all.main } : all; const more = Object.fromEntries(c.extra.map((t) => [t, guessFor(t, menu, s.currency)])); const read = c.board ? await this.factsOf(tenantId, s, today, c.extra) : null;
    const fill = (x: PlaysConfig) => seedNums(x, s.currency, { ...guess, more, trade: s.trade, pct: read?.facts.pct?.value ?? null, lv: read ? (price, pct) => seedLevels(c.nums.lv, read.facts, price, pct, s.currency === 'VND', read.running) : null });
    // `config` = what is really known; `view` = the same with a usual price where the shop has none, for reading only
    const real = fill(c); const u = withUsual(real, s.trade, s.currency); const config = u.usual ? fill(u.config) : real; const out = { config: real, view: config, usual: u.usual };
    if (!read) return { ...out, facts: null, road: null };
    const plays = this.playsOf(s, config, today).filter((p) => !config.off.includes(p.key) || chosenKeys(config.decision).includes(p.key));
    const facts = u.usual ? { ...read.facts, unpriced: true } : read.facts;
    return { ...out, facts, road: buildRoad(plays, facts, boardStates(plays, read.running as Map<string, never>, config.nums.lv, today, s.trade), today, s.trade) };
  }
  /** rt725: the salon's public account page, so the owner can open what their clients open. */
  private withAccount<T extends { board: boolean } | null>(s: Shop, v: T): T { return v?.board && s.slug ? { ...v, accountUrl: `${publicWebBase()}/c/${s.slug}` } : v; }
  private own(x: { facts: ShopFacts | null; road: Road | null; usual?: boolean }, c: PlaysConfig) { return { usual: x.usual === true, road: x.road, realPct: !!x.facts?.pct && x.facts.pct.value === c.nums.pct }; }

  /** A picture of the shop's own work for the first card: the service's photo, else the newest checked photo in its stock. */
  private async photoOf(tenantId: string, c: PlaysConfig): Promise<string | null> {
    const web = (u: unknown) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
    if (c.nums.main) {
      const s: Row = await this.db.service.findFirst({ where: { tenantId, name: c.nums.main.name, archivedAt: null, imageUrl: { not: null } }, select: { imageUrl: true } }).catch(() => null);
      if (web(s?.imageUrl)) return web(s.imageUrl);
      const d: Row = await this.db.menuItem.findFirst({ where: { tenantId, name: c.nums.main.name, imageUrl: { not: null } }, select: { imageUrl: true } }).catch(() => null);
      if (web(d?.imageUrl)) return web(d.imageUrl);
    }
    const a: Row = await this.db.autopilotAsset.findFirst({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] }, category: { in: ['result', 'product', 'food'] }, quality: { gte: 7 }, flags: { isEmpty: true }, purgedAt: null }, select: { url: true }, orderBy: [{ quality: 'desc' }, { createdAt: 'desc' }] }).catch(() => null);
    return web(a?.url);
  }

  private async tradeFor(tenantId: string, s: Shop, c: PlaysConfig): Promise<TradeState> {
    const beauty = isBeauty(s.trade);
    return tradeState(s.trade, s.picked, beauty ? (await this.menu(tenantId, false)).map((m) => m.name) : [], c.tradeOk, c.extra);
  }

  private async oldTable(tenantId: string): Promise<Row> {
    const r: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: CLIENT_PROGRAMS_KEY } }, select: { value: true } }).catch(() => null);
    return r?.value?.enabled === true ? r.value : null;
  }
  private async closeOld(tenantId: string) {
    const old = await this.oldTable(tenantId);
    if (old) await this.db.setting.updateMany({ where: { tenantId, key: CLIENT_PROGRAMS_KEY }, data: { value: { ...old, enabled: false } } });
  }
  /** What the client's link shows of these programs now: sent by the team, standing in for the old table (rt714), or not at all. 'hold' = a person must say which trade first (rt733: the old table itself is never shown again). */
  private async shown(tenantId: string, s: Shop, saved: PlaysConfig, read?: ForShop): Promise<{ on: 'sent' | 'auto' | 'hold' | 'none'; config: PlaysConfig | null; why: string | null; usual?: boolean; road?: Road | null; facts?: ShopFacts | null }> {
    const today = await salonDay(this.prisma, tenantId, new Date());
    const g = playGroup(s.trade); const list = () => (g ? this.menu(tenantId, g === 'FOOD' || g === 'CAFE') : Promise.resolve([] as Priced[]));
    if (saved.sent) { const mine = read ?? await this.forShop(tenantId, s, saved, saved.nums.main || saved.ready ? [] : await list(), today); return { on: 'sent', config: mine.view, usual: mine.usual, why: null, road: mine.road, facts: mine.facts }; }
    if (!g || !(await this.oldTable(tenantId))) return { on: 'none', config: null, why: null };
    const menu = await list(); const mine = read ?? await this.forShop(tenantId, s, saved, menu, today);
    const a = autoConfig(s.trade, s.currency, mine.view, menu, tradeShown(await this.tradeFor(tenantId, s, saved), s.name));
    return a.config ? { on: 'auto', config: a.config, usual: mine.usual, why: null, road: mine.road, facts: mine.facts } : { on: 'hold', config: null, why: a.why };
  }

  // ------------------------------------------------------------ the team

  async getForUser(user: AuthenticatedUser) { const id = this.team(user); return this.page(id, await this.shop(id)); }

  private async page(tenantId: string, s: Shop) {
    const group = playGroup(s.trade);
    if (!group) return { salon: s.name, trade: s.trade, group: null, tradeInfo: await this.tradeFor(tenantId, s, await this.read(tenantId, s)) };
    const [saved, menu, auto, today] = await Promise.all([this.read(tenantId, s), this.menu(tenantId, group === 'FOOD' || group === 'CAFE'), this.autoOf(tenantId, s.trade), salonDay(this.prisma, tenantId, new Date())]);
    // Before the first save the shop's own menu, bookings and pay split fill the numbers in; the team confirms them by saving.
    const mine = await this.forShop(tenantId, s, saved, menu, today); const c = mine.config;
    const plays = this.playsOf(s, mine.view, today);
    const help = NUM_HELP[group]; const chosen = chosenKeys(c.decision); const changed = changedSince(plays, c.decision);
    const running = chosen.filter((k) => c.run[k] && !c.run[k].to);
    const link = await this.shown(tenantId, s, saved, mine);
    return {
      hood: c.board && isBeauty(s.trade) ? await this.hoodOf(tenantId).catch(() => null) : null,
      board: c.board ? await this.boardOf(tenantId, s, mine.view, plays, today) : null, older: !c.board, road: mine.road, read: mine.facts ? { pct: mine.facts.pct, closed: mine.facts.closed, silent: mine.facts.silent, perDay: mine.facts.perDay, word: mine.facts.word } : null,
      link: link.on, linkWhy: link.why, usual: mine.usual,
      salon: s.name, trade: s.trade, tradeInfo: await this.tradeFor(tenantId, s, c), group, currency: s.currency, more: c.extra.map((t) => ({ key: t, vi: kitOf(t).name.vi, label: mainLabel(t) })), levels: isBeauty(s.trade), help: { main: c.extra.length ? mainLabel(s.trade) : help.main, side: help.side, pct: help.pct, gift: help.gift },
      edits: this.editsFor(s, mine.view, plays, today), due: c.due,
      sent: c.sent, sentAt: c.sentAt, ready: c.ready, nums: c.nums, off: c.off, text: c.text, plays, locked: lockedPlays(s.trade), auto, menu, blockers: blockers(s.trade, s.currency, c),
      decision: c.decision ? { ...c.decision, terms: undefined } : null, ask: c.ask, changed, done: c.done, run: Object.fromEntries(Object.entries(c.run).map(([k, r]) => [k, { ...r, day: runDay(r, today) }])),
      stage: !c.sent ? 'draft' : c.ask ? 'ask' : !chosen.length || changed.length ? 'sent' : running.length ? 'running' : 'setup',
      preview: this.withAccount(s, clientView(s.trade, s.currency, { ...mine.view, sent: true }, auto, await this.photoOf(tenantId, c), today, s.south, this.own(mine, c), await this.liveOf(tenantId, s, mine.view, plays, today))),
      updatedAt: c.updatedAt, updatedBy: c.updatedBy,
    };
  }

  /** What the team typed, laid over what is stored. Ready = the shop's own price is there; without it the link reads at a usual one (rt733). */
  private edited(user: AuthenticatedUser, s: Shop, c: PlaysConfig, b: Record<string, unknown>): { config: PlaysConfig; stop: string | null } {
    const after = cleanPlays({ ...c, nums: { ...c.nums, ...((b.nums ?? {}) as object), lv: { ...((b.nums as Row)?.lv ?? c.nums.lv), own: !!(b.nums as Row)?.lv || c.nums.lv.own } }, off: b.off ?? c.off, text: b.text ?? c.text, ask: null, updatedAt: new Date().toISOString(), updatedBy: user.email ?? user.userId }, s.trade, s.currency);
    const u = withUsual(after, s.trade, s.currency);
    return { config: { ...after, ready: !u.usual }, stop: blockers(s.trade, s.currency, u.config)[0] ?? null };
  }

  async save(user: AuthenticatedUser, body: unknown) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    // Only what the team may write. The owner's answer, the ticks and the run have their own doors.
    const next = await this.change(tenantId, s, (c) => {
      const { config, stop } = this.edited(user, s, c, b);
      if (c.sent && stop) throw new BadRequestException(`Khách đang xem link nên hệ thống chưa thể lưu. ${stop}`);
      return config;
    });
    await this.audit(tenantId, user.userId, 'client_plays.saved', { off: next.off, edited: Object.keys(next.text) });
    return this.page(tenantId, s);
  }

  /** Confirm the trade, or put it right. A change moves the whole shop, exactly as in Settings; the old trade's offers go with it. */
  async setTrade(user: AuthenticatedUser, raw: unknown, others: unknown = []) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); const key = String(raw ?? '').toUpperCase(); const before = await this.read(tenantId, s);
    const extra = isBeauty(key) && Array.isArray(others) ? [...new Set(others.map((x) => String(x).toUpperCase()))].filter((x) => isBeauty(x) && x !== key) as BeautyKey[] : [];
    if (!(await this.tradeFor(tenantId, s, before)).options.some((o) => o.key === key)) throw new BadRequestException('Ngành này cần đổi trong Cài đặt của tiệm.');
    const file = key === 'WASH' ? 'SPA' : key;
    if (file !== s.filed || !s.picked) {
      await writeIndustry(this.prisma as never, tenantId, file);
      await this.audit(tenantId, user.userId, 'settings.industry_updated', { from: s.filed, industry: file, by: 'programs' });
    }
    await this.dropOffers(user, tenantId, s.trade === key ? null : s.trade, extra);
    const now: Shop = { ...(await this.shop(tenantId)), trade: key };
    await this.change(tenantId, now, (c) => ({ ...c, tradeOk: key, asSpa: key === 'SPA', extra }));
    await this.audit(tenantId, user.userId, 'client_plays.trade_confirmed', { trade: key, extra });
    return this.page(tenantId, now);
  }

  /** A trade the shop no longer does stops giving: its gifts, its pair and its try leave the booking page. What clients were promised for their next visits stays theirs. */
  private async dropOffers(user: AuthenticatedUser, tenantId: string, was: string | null, extra: BeautyKey[]) {
    const set = this.settings; if (!set?.getNewOffers) return;
    if (was) { const h = await set.getHouseOffers(tenantId); if (Object.keys(h).length) await set.updateHouseOffers(user, Object.fromEntries(Object.keys(h).map((k) => [k, null]))); }
    const o = await set.getNewOffers(tenantId); const shut = { enabled: false };
    const gone = (Object.keys(o.more) as BeautyKey[]).filter((t) => !extra.includes(t) && [o.more[t]!.off, o.more[t]!.art, o.more[t]!.duo, o.more[t]!.tryNail, o.more[t]!.redo].some((x) => x.enabled)); const left = was && isBeauty(was) && o.trade === was;
    if (!gone.length && !left) return;
    const today = await salonDay(this.prisma, tenantId, new Date());
    await set.updateNewOffers(user, {
      ...(left ? { ...(o.gain.enabled ? { gain: { enabled: false, to: today } } : {}), trio: shut, soon: shut, duo: shut, art: shut, redo: shut, off: shut, tryNail: shut } : {}),
      more: Object.fromEntries(gone.map((t) => [t, { off: shut, art: shut, duo: shut, tryNail: shut, redo: shut }])),
    });
    const ids = [...gone.map((t) => o.more[t]!.tryNail.serviceId), left ? o.tryNail.serviceId : null].filter((x): x is string => !!x);
    if (ids.length) await this.db.service.updateMany({ where: { tenantId, id: { in: ids } }, data: { isActive: false } });
  }

  /** Show it on the client's link, or take it off. The old table steps aside the first time. */
  async send(user: AuthenticatedUser, on: boolean, body: unknown = {}) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const saved = await this.read(tenantId, s); const sure = !on || (await this.tradeFor(tenantId, s, saved)).sure; const b = { ...((body && typeof body === 'object' ? body : {}) as Record<string, unknown>) };
    if (on && !b.nums && !saved.ready) { const g = playGroup(s.trade); b.nums = (await this.forShop(tenantId, s, saved, await this.menu(tenantId, g === 'FOOD' || g === 'CAFE'), await salonDay(this.prisma, tenantId, new Date()))).config.nums; }
    await this.change(tenantId, s, (c) => {
      if (!on) return { ...c, sent: false };
      if (!sure) throw new BadRequestException('Xác nhận ngành của tiệm trước để khách nhận đúng chương trình.');
      // rt734: one press — what is on the screen is saved and shown together
      const { config, stop } = this.edited(user, s, c, b); if (stop) throw new BadRequestException(stop);
      return { ...config, ask: c.ask, sent: true, sentAt: new Date().toISOString() };
    });
    await this.closeOld(tenantId); // sent: this page took its place · hidden: nothing is left standing in
    await this.audit(tenantId, user.userId, on ? 'client_plays.sent' : 'client_plays.hidden', {});
    return this.page(tenantId, s);
  }

  private agreed(s: Shop, c: PlaysConfig, key: string) {
    if (!chosenKeys(c.decision).includes(key)) throw new BadRequestException('Khách chưa chốt chương trình này.');
    const plays = this.playsOf(s, c);
    const play = plays.find((p) => p.key === key);
    if (play && !changedSince(plays, c.decision).includes(key)) return play;
    // rt733: agreed at a usual price, and the shop's own one is still not here: the price is what is missing, not a yes
    const u = withUsual(c, s.trade, s.currency);
    if (u.usual && !changedSince(this.playsOf(s, u.config), c.decision).includes(key)) throw new BadRequestException('Vui lòng nhập giá thật của tiệm và bấm Lưu trước khi bật.');
    throw new BadRequestException('Nội dung đã thay đổi sau khi khách chốt. Vui lòng nhờ khách xem và chốt lại.');
  }

  async tick(user: AuthenticatedUser, body: { play?: unknown; task?: unknown; done?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const key = String(body?.play ?? ''); const task = String(body?.task ?? ''); const on = body?.done === true;
    await this.change(tenantId, s, (c) => {
      const play = this.agreed(s, c, key);
      if (!play.tasks.some((t) => t.key === task)) throw new NotFoundException('Không tìm thấy việc này.');
      const mine = { ...(c.done[key] ?? {}) };
      if (on) mine[task] = { at: new Date().toISOString(), by: user.email ?? user.userId }; else delete mine[task];
      return { ...c, done: { ...c.done, [key]: mine } };
    });
    await this.audit(tenantId, user.userId, on ? 'client_plays.task_done' : 'client_plays.task_undone', { play: key, task });
    return this.page(tenantId, s);
  }

  /** Start the count of days, or stop. It switches nothing on: the ticks say who did that, and where. */
  async runPlay(user: AuthenticatedUser, body: { play?: unknown; on?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const key = String(body?.play ?? ''); const on = body?.on === true; const today = await salonDay(this.prisma, tenantId, new Date());
    await this.change(tenantId, s, (c) => {
      if (!on) { const r = c.run[key]; if (!r) throw new BadRequestException('Chương trình này chưa chạy.'); return { ...c, run: { ...c.run, [key]: { ...r, to: today } } }; }
      const play = this.agreed(s, c, key);
      if (play.board && play.board.how !== 'open') throw new BadRequestException('Chương trình này có nút bật riêng.');
      if (play.tasks.some((t) => !c.done[key]?.[t.key])) throw new BadRequestException('Còn việc chưa xong. Vui lòng hoàn tất trước khi bắt đầu.');
      return { ...c, run: { ...c.run, [key]: { from: today, to: null } } };
    });
    await this.audit(tenantId, user.userId, on ? 'client_plays.started' : 'client_plays.stopped', { play: key, day: today });
    return this.page(tenantId, s);
  }

  // ------------------------------------------------------------ rt722: the nail board

  private playsOf(s: Shop, c: PlaysConfig, today?: string): Play[] { return buildPlays(s.trade, s.currency, c.nums, c.text, { board: c.board, extra: c.extra, south: s.south, ...(today ? { today } : {}) }); }
  private async statesOf(tenantId: string, s: Shop, c: PlaysConfig, plays: Play[], today: string): Promise<Record<string, BoardState>> {
    const [rows, channels] = await Promise.all([this.db.setting.findMany({ where: { tenantId, key: { in: BOARD_SETTINGS } }, select: { key: true, value: true } }).catch(() => []) as Promise<Row[]>, this.channelsOf(tenantId)]);
    return boardStates(plays, new Map([...rows.map((r) => [r.key, r.value] as [string, Row]), [CHANNELS, channels] as [string, Row]]), c.nums.lv, today, s.trade);
  }
  /** What answers messages and calls at this shop. */
  private async channelsOf(tenantId: string): Promise<{ page: boolean; chat: boolean; voice: boolean }> {
    const [chat, voice] = await Promise.all([Promise.resolve(this.db.messengerConnection?.findUnique({ where: { tenantId }, select: { enabled: true } })).catch(() => null) as Promise<Row>, Promise.resolve(this.db.voiceLine?.count({ where: { tenantId } })).catch(() => 0) as Promise<number>]);
    return { page: !!chat, chat: chat?.enabled === true, voice: Number(voice) > 0 };
  }
  /**
   * rt753: what each line did in the last 30 days, from this shop's own rows, and how many clients a letter can reach.
   * Only for what can be counted honestly; the others show nothing.
   */
  private async didOf(tenantId: string, plays: Play[], run: PlaysConfig['run']): Promise<ClientLive['did']> {
    const from = new Date(Date.now() - 30 * 86_400_000); const z = async <T>(f: () => Promise<T> | undefined, d: T): Promise<T> => { try { return (await f()) ?? d; } catch { return d; } };
    const has = (k: string) => plays.some((p) => p.key === k); const live = (k: string) => !!run[k] && !run[k].to;
    const [used, mail, cards, joined, friends, people, email] = await Promise.all([
      this.usedOf(tenantId),
      Object.keys(LETTER).some((k) => has(k) && live(k)) ? z(() => this.db.notification.groupBy({ by: ['relatedType'], where: { tenantId, relatedType: { in: Object.values(LETTER) }, status: { not: 'FAILED' }, createdAt: { gte: from } }, _count: { _all: true } }) as Promise<Row[]>, [] as Row[]) : ([] as Row[]),
      live('gc') ? z(() => this.db.giftCard.count({ where: { tenantId, status: { not: 'VOID' }, createdAt: { gte: from } } }) as Promise<number>, 0) : 0,
      live('hood') ? z(() => this.db.customer.count({ where: { tenantId, neighborAt: { gte: from } } }) as Promise<number>, 0) : 0,
      live('invite') ? z(() => this.db.customer.count({ where: { tenantId, referralRewardedAt: { gte: from } } }) as Promise<number>, 0) : 0,
      z(() => this.db.customer.count({ where: { tenantId } }) as Promise<number>, 0), z(() => this.db.customer.count({ where: { tenantId, AND: [{ email: { not: null } }, { email: { not: '' } }] } }) as Promise<number>, 0),
    ]);
    const out: ClientLive['did'] = {}; const say = (k: string, vi: string, en: string) => { out[k] = { vi, en }; };
    for (const [k, n] of Object.entries(used)) if (n > 0) say(k, `${n} lịch hẹn trong 30 ngày`, `${n} booking${n === 1 ? '' : 's'} in 30 days`);
    for (const [k, t] of Object.entries(LETTER)) {
      if (!has(k)) continue; const n = Number(mail.find((r) => r.relatedType === t)?._count?._all) || 0;
      if (live(k)) say(k, `Đã gửi ${n} thư trong 30 ngày`, `${n} message${n === 1 ? '' : 's'} sent in 30 days`);
      else if (people > 0) say(k, `Gửi được cho ${email} trên ${people} khách có để lại email`, `Reaches ${email} of ${people} clients who left an email`);
    }
    if (live('gc')) say('gc', `Đã bán ${cards} thẻ trong 30 ngày`, `${cards} card${cards === 1 ? '' : 's'} sold in 30 days`);
    if (live('hood')) say('hood', `${joined} thành viên mới trong 30 ngày`, `${joined} joined in 30 days`);
    if (live('invite')) say('invite', `${friends} khách mới được giới thiệu trong 30 ngày`, `${friends} new client${friends === 1 ? '' : 's'} invited in 30 days`);
    return out;
  }
  /** Each line's real state, and where each event stands. */
  private async boardOf(tenantId: string, s: Shop, c: PlaysConfig, plays: Play[], today: string) {
    const [on, promo] = await Promise.all([
      this.statesOf(tenantId, s, c, plays, today),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: PROMO_RUNS_KEY } }, select: { value: true } }).catch(() => null) as Promise<Row>,
    ]);
    const cur = currentRun(readStore(promo?.value), today);
    const events = Object.fromEntries(plays.filter((p) => p.board?.span).map((p) => {
      const sp = p.board!.span!; const mine = !!cur && cur.kind === eventAsk(p, today, s.trade)?.body.kind && cur.startDate <= sp.to && cur.endDate >= sp.from && (cur.kind === 'card' || cur.gift.toLowerCase() === p.head.toLowerCase());
      const wait = Math.round((Date.parse(sp.from) - Date.parse(today)) / 86_400_000) - EVENT_AHEAD;
      return [p.key, mine ? cur!.status : wait > 0 ? 'later' : cur ? 'busy' : 'make'];
    }));
    return { on, events, ahead: EVENT_AHEAD, used: await this.usedOf(tenantId) };
  }

  /** rt729: visits given each new-client offer in the last 30 days, so nobody has to guess which one brings people in. Cancelled ones and no-shows do not count. */
  private async usedOf(tenantId: string): Promise<Record<string, number>> {
    const rows: Row[] = await Promise.resolve(this.db.appointment?.findMany?.({ where: { tenantId, newOffer: { not: null }, status: { notIn: ['CANCELLED', 'REJECTED', 'NO_SHOW'] }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, select: { newOffer: true }, take: 5000 })).catch(() => []) ?? [];
    const out: Record<string, number> = {}; for (const r of rows) { const t = readTag(r.newOffer)?.key; if (t) { const k = t.replace(/^try/, 'try1'); out[k] = (out[k] ?? 0) + 1; } }
    return out;
  }

  /** Start one agreed line, or stop it. The write goes through the feature's own service. */
  async switchLine(user: AuthenticatedUser, body: { key?: unknown; on?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const c = await this.read(tenantId, s); const today = await salonDay(this.prisma, tenantId, new Date()); const on = body?.on === true;
    await this.turn(user, tenantId, s, c, String(body?.key ?? ''), on, today, on ? (await this.forShop(tenantId, s, c, [], today)).road : null);
    return this.page(tenantId, s);
  }
  /**
   * rt734 — everything the owner said yes to, in one press. Each line passes the same checks as when it is pressed alone;
   * one that cannot start yet stays off and says why. Nothing the owner did not choose is touched.
   */
  async switchAll(user: AuthenticatedUser) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const c = await this.read(tenantId, s); const today = await salonDay(this.prisma, tenantId, new Date());
    if (!c.sent || !c.decision?.picks?.length) throw new BadRequestException('Khách chưa chốt chương trình.');
    const road = (await this.forShop(tenantId, s, c, [], today)).road; const plays = this.playsOf(s, c, today);
    // points first: the neighbours' gift and the invitation are paid in points
    const first = ['pts', 'hood']; const keys = [...first.filter((k) => c.decision!.picks!.includes(k)), ...c.decision.picks.filter((k) => !first.includes(k))];
    const skipped: { title: string; why: string }[] = []; let on = 0;
    for (const key of keys) {
      const p = plays.find((x) => x.key === key); if (p && p.board?.how !== 'switch') continue;
      if (c.run[key] && !c.run[key].to && p && !c.due.includes(key) && (await this.statesOf(tenantId, s, c, plays, today))[key] === 'on') continue;
      try { await this.turn(user, tenantId, s, c, key, true, today, road); on += 1; }
      catch (e) { if (!(e instanceof HttpException)) throw e; skipped.push({ title: p?.title ?? 'Một phần khách đã chọn', why: e.message }); }
    }
    return { ...(await this.page(tenantId, s)), bulk: { on, skipped } };
  }
  private async turn(user: AuthenticatedUser, tenantId: string, s: Shop, c: PlaysConfig, key: string, on: boolean, today: string, road: Road | null) {
    if (!c.board) throw new BadRequestException('Tiệm này đang dùng bộ chương trình trước.');
    const plays = this.playsOf(s, c, today); const play = on ? this.agreed(s, c, key) : plays.find((p) => p.key === key);
    if (play?.board?.how !== 'switch') throw new BadRequestException('Chương trình này cần mở đúng mục để bật.');
    const state = (await this.statesOf(tenantId, s, c, plays, today))[key];
    const due = c.due.includes(key);
    if (on && state === 'other' && !due) throw new BadRequestException(`Tiệm đang chạy mức khác cho “${play.title}”. Vui lòng bấm Mở để kiểm tra trước.`);
    if (on && play.loss) throw new BadRequestException(play.loss);
    if (on && play.board.thin) throw new BadRequestException(`${play.board.thin}. Vui lòng kiểm tra giá, phần chia cho thợ và vật tư.`);
    // rt723: a reward counted by visits, where nobody marks a visit, would never come — or go to the wrong person
    if (on) { const k = road?.blocked[key]; if (k && HOLDS.includes(k)) throw new BadRequestException(`Cần chuẩn bị trước: ${road!.needs.find((n: Need) => n.key === k)?.vi ?? ''}.`); }
    if (on ? state !== 'on' || due : state === 'on' || due) await this.write(user, tenantId, s, c, plays, key, on, today);
    await this.change(tenantId, s, (now) => {
      const run = { ...now.run }; const r = run[key];
      if (on) { if (!r || r.to) run[key] = { from: today, to: null }; } else if (r) run[key] = { ...r, to: today };
      return { ...now, run, due: now.due.filter((k) => k !== key) };
    });
    await this.audit(tenantId, user.userId, on ? 'client_plays.line_on' : 'client_plays.line_off', { key });
  }
  private async write(user: AuthenticatedUser, tenantId: string, s: Shop, c: PlaysConfig, plays: Play[], key: string, on: boolean, today: string) {
    const v = c.nums.lv; const vn = s.currency === 'VND'; const set = this.settings; const line = plays.find((p) => p.key === key); const main = isBeauty(s.trade) ? s.trade : 'NAIL';
    const need = <T>(x: T | undefined): T => { if (!x) throw new BadRequestException('Vui lòng bấm Mở để bật ở đúng mục.'); return x; };
    const fresh = { startDate: null, endDate: null }; const give = plays.find((p) => p.key === key)?.board?.give ?? { cents: 0, min: 0 };
    const offers = (patch: OffersPatch) => need(set).updateNewOffers(user, { trade: main, ...patch });
    const other = splitKey(key);
    if (line?.board?.house) {
      // the staff honour it: the same words as agreed, on the booking page and in the chat
      await need(set).updateHouseOffers(user, { [key]: on ? { title: line.head, sub: line.big, from: line.board.span?.from ?? null, to: line.board.span?.to ?? null } : null });
    } else if (other.trade) {
      const t = other.trade; const s0 = startLevels(vn, t); const kit = kitOf(t); const say = (x: { vi: string; en: string }) => (vn ? x.vi : x.en);
      const x = other.base === 'off' ? { off: { enabled: on, gift: say(kit.off), min: give.min } } : other.base === 'art' ? { art: { enabled: on, gift: say(kit.art), min: give.min } } : other.base === 'duo' ? { duo: { enabled: on, cents: give.cents, min: give.min } }
        : other.base === 'redo' ? { redo: { enabled: on, days: s0.redo } } : { tryNail: { enabled: on, perDay: s0.tries, serviceId: await this.tryService(user, tenantId, s, on, t) } };
      await offers({ more: { [t]: x } });
    } else if (key === 'recall') {
      await need(this.campaigns).updateSettings(user, { reactivation: on ? { enabled: true, email: true, sms: false, daysSince: RECALL_DAYS, offer: { enabled: false } } : { enabled: false } } as never);
    } else if (key === 'off' || key === 'visits') {
      const cur = await need(set).getFirstVisitDiscount(tenantId);
      await need(set).updateFirstVisitDiscount(user, visitPatch(cur, today, key === 'off' ? { gift: on ? giftWords(plays.find((p) => p.key === 'off')) : '' } : { tiers: on ? visitTiers(v) : [] }, vn));
      if (key === 'off') await offers({ off: { enabled: on, min: give.min } });
    } else if (key === 'gain') {
      // stopped: whoever came in while it ran still gets what they were told
      const cur = await need(set).getNewOffers(tenantId);
      await offers({ gain: on ? { enabled: true, each: give.cents, min: give.min, times: GAIN_TIMES, days: TRADE_LINES[main].gainDays, from: cur.gain.from ?? today, to: null } : { enabled: false, to: today } });
    } else if (key === 'trio') {
      await offers({ trio: { enabled: on, each: give.cents, min: give.min } });
    } else if (key === 'soon') {
      await offers({ soon: { enabled: on, cents: give.cents, hours: 2, min: give.min } });
    } else if (key === 'duo') {
      await offers({ duo: { enabled: on, cents: give.cents, min: give.min } });
    } else if (key === 'art') {
      await offers({ art: { enabled: on, gift: c.text.art?.head ?? (vn ? kitOf(main).art.vi : kitOf(main).art.en), min: give.min } });
    } else if (key === 'redo') {
      await offers({ redo: { enabled: on, days: v.redo } });
    } else if (key === 'try1') {
      const serviceId = await this.tryService(user, tenantId, s, on, main);
      await offers({ tryNail: { enabled: on, perDay: v.tries, serviceId } });
    } else if (key === 'quiet') {
      await need(set).updateWeekdayDiscounts(user, on ? { enabled: true, rules: v.days.map((day) => ({ day, categoryId: null, percent: v.quiet })), appliesTo: 'online', message: vn ? 'Ngày thoáng, giá nhẹ hơn' : 'Book on a quieter day and save!', ...fresh } : { enabled: false });
    } else if (key === 'two') {
      await need(set).updateGroupDiscount(user, on ? { enabled: true, tiers: tiersOf(v), message: vn ? 'Đi cùng nhau, cả hai được giảm' : 'Bring your friends and save!', appliesTo: 'all', ...fresh } : { enabled: false });
    } else if (key === 'pts') {
      await need(set).updateLoyalty(user, on ? { enabled: true, earnPointsPerDollar: 1, redeemCentsPerPoint: 5, minRedeemPoints: 100 } : { enabled: false });
    } else if (key === 'invite') {
      if (on) {
        const l = await need(set).getLoyaltySettings(tenantId);
        if (!l.enabled) throw new BadRequestException('Thưởng rủ bạn được cộng bằng điểm. Vui lòng bật tích điểm trước.');
        const n = pointsFor(v.back, l.redeemCentsPerPoint); if (!n) throw new BadRequestException('Điểm của tiệm chưa có giá trị quy đổi. Vui lòng mở Cài đặt để kiểm tra.');
        await need(this.referral).updateSettings(user, { enabled: true, referrerPoints: n, refereePoints: n });
      } else await need(this.referral).updateSettings(user, { enabled: false });
    } else if (key === 'gc') {
      const sale = await need(this.giftCards).getSale(user);
      await need(this.giftCards).setSale(user, on ? { enabled: true, bonusPercent: v.card, amounts: [...new Set([...sale.amounts, give.cents || (vn ? 500_000 : 10_000)])] } : { enabled: false });
    } else if (key === 'birth' || key === 'back') {
      const field = key === 'birth' ? 'birthday' : 'winBack';
      // email only: a text needs the client's own consent, and that is switched on by hand on its own screen
      const code = on ? await this.codeOf(tenantId, field, key === 'back' ? 'BACK' : 'BDAY') : {};
      await need(this.campaigns).updateSettings(user, { [field]: on ? { enabled: true, email: true, sms: false, ...(key === 'back' ? { daysSince: v.away } : {}), offer: key === 'back' ? { enabled: true, kind: 'amount', value: v.back, expiryDays: 21, ...code } : { enabled: true, kind: 'gift', gift: c.text.birth?.head ?? birthGift(s.trade, vn), expiryDays: 30, ...code } } : { enabled: false } } as never);
    } else if (key === 'remind') {
      await need(set).updateReminderSettings(user, on ? { enabled: true, hoursBefore1: 24, hoursBefore2: 3 } : { enabled: false });
    } else if (key === 'refill') {
      await need(set).updateRebooking(user, on ? { enabled: true, daysAfter: v.refill, email: true, sms: false } : { enabled: false });
    } else if (key === 'asked') {
      await need(this.campaigns).updateSettings(user, { askedNotBooked: on ? { enabled: true, email: true, sms: false, daysSince: 2 } : { enabled: false } } as never);
    } else if (key === 'long') {
      await need(this.campaigns).updateSettings(user, { reactivation: on ? { enabled: true, email: true, sms: false, daysSince: 120, offer: { enabled: true, kind: 'amount', value: v.back, expiryDays: 21, ...await this.codeOf(tenantId, 'reactivation', 'HELLO') } } : { enabled: false } } as never);
    } else if (key === 'fix') {
      if (on) await this.needHood(tenantId);
      await need(set).updateNearbyPerks(user, { fix: { enabled: on, days: v.fix, only: true, trade: main } });
    } else if (key === 'hood') {
      // off = nobody can join and nothing is given; who joined stays on file for the day it comes back
      if (!on) { await need(set).updateNearbyPerks(user, { hood: { enabled: false } }); return; }
      const l = await need(set).getLoyaltySettings(tenantId);
      if (!l.enabled) throw new BadRequestException('Quà thành viên khu vực được cộng bằng điểm. Vui lòng bật tích điểm trước.');
      const { zips, tick } = await this.hoodOf(tenantId);
      if (!zips.length && !tick) throw new BadRequestException('Chưa có mã vùng quanh tiệm. Vui lòng nhập ở mục "Nội dung", phần "Mức ưu đãi".');
      await need(set).updateNearbyPerks(user, { hood: { enabled: true, zips, welcome: pointsFor(v.hood, l.redeemCentsPerPoint) } });
    } else if (key === 'dbl') {
      if (on) { await this.needHood(tenantId); if (!(await need(set).getLoyaltySettings(tenantId)).enabled) throw new BadRequestException('Vui lòng bật tích điểm trước.'); }
      await need(set).updateNearbyPerks(user, { hood: { double: on } });
    } else if (key === 'wait') {
      await need(set).updateNearbyPerks(user, { wait: { enabled: on } });
    } else if (key === 'pre') {
      if (!on) { await need(set).updateNearbyPerks(user, { prebook: { enabled: false } }); return; }
      const l = await need(set).getLoyaltySettings(tenantId);
      if (!l.enabled) throw new BadRequestException('Thưởng đặt sẵn được cộng bằng điểm. Vui lòng bật tích điểm trước.');
      const n = pointsFor(v.pre, l.redeemCentsPerPoint); if (!n) throw new BadRequestException('Điểm của tiệm chưa có giá trị quy đổi. Vui lòng mở Cài đặt để kiểm tra.');
      await need(set).updateNearbyPerks(user, { prebook: { enabled: true, points: n } });
    } else if (key === 'rev') {
      // both halves of the line, or neither: asking how it went, and answering what people write
      const g: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'googleReviews' } }, select: { value: true } }).catch(() => null);
      if (on && g?.value?.connected !== true) throw new BadRequestException('Vui lòng kết nối trang Google của tiệm trước, để hệ thống đọc và trả lời được đánh giá.');
      await need(this.feedback).updateSettings(user, { enabled: on }); if (g?.value?.connected === true) await need(this.google).updateSettings(user, { enabled: on });
    } else if (key === 'ans') {
      const ch = await this.channelsOf(tenantId);
      if (on && !ch.page && !ch.voice) throw new BadRequestException('Vui lòng kết nối Facebook của tiệm hoặc gắn số tổng đài trước.');
      if (ch.page) { await this.db.messengerConnection.updateMany({ where: { tenantId }, data: { enabled: on } }); await this.audit(tenantId, user.userId, on ? 'client_plays.replies_on' : 'client_plays.replies_off', {}); }
    } else if (key === 'photo') {
      const cur: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: DESIGN_KEY } }, select: { value: true } }); const value = { ...(cur?.value && typeof cur.value === 'object' ? cur.value : {}), enabled: on };
      await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: DESIGN_KEY } }, create: { tenantId, key: DESIGN_KEY, value }, update: { value } });
    } else if (key === 'thanks') {
      await need(this.campaigns).updateSettings(user, { thanks: on ? { enabled: true, email: true, sms: false, daysSince: 1 } : { enabled: false } } as never);
    } else throw new NotFoundException('Không tìm thấy chương trình này.');
  }
  /** rt729: the free nail is a line of its own on this salon's menu, so it takes a real chair, a real technician and the usual reminders. One per salon; off = taken off the menu, kept for the visits that point at it. */
  private async tryService(user: AuthenticatedUser, tenantId: string, s: Shop, on: boolean, trade: BeautyKey): Promise<string | null> {
    const o = await this.settings!.getNewOffers(tenantId); const id = o.trade === trade ? o.tryNail.serviceId : o.more[trade]?.tryNail.serviceId ?? null; const kit = kitOf(trade).try; const vn = s.currency === 'VND';
    const have: Row = id ? await this.db.service.findFirst({ where: { id, tenantId }, select: { id: true } }) : null;
    if (!on) { if (have) await this.db.service.updateMany({ where: { id: have.id, tenantId }, data: { isActive: false } }); }
    const data = { name: vn ? kit.title.vi : kit.title.en, description: vn ? kit.desc.vi : kit.desc.en, durationMinutes: kit.minutes, priceCents: 0, isFree: true, isActive: true, archivedAt: null };
    if (on && have) await this.db.service.updateMany({ where: { id: have.id, tenantId }, data });
    const made: Row = on && !have ? await this.db.service.create({ data: { ...data, tenantId, currency: s.currency, sortOrder: 9999, turnValue: 0 }, select: { id: true } }) : null;
    // the chat, the calls and the booking page read the menu again
    await this.db.auditLog?.create({ data: { tenantId, userId: user.userId, action: on ? (made ? 'service.created' : 'service.updated') : 'service.updated', resourceType: 'service', resourceId: made?.id ?? have?.id ?? null, metadata: { freeNail: on } } }).catch(() => undefined);
    return made?.id ?? have?.id ?? null;
  }
  /** rt728: the postal codes around the shop: what the team wrote, else what Lumio has on file for the shop. `tick`: people there do not go by codes. */
  private async hoodOf(tenantId: string): Promise<{ zips: string[]; tick: boolean; saved: boolean }> {
    const [p, t, extra] = await Promise.all([this.settings?.getNearbyPerks(tenantId), this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true, postalCode: true, nearbyZips: true } }).catch(() => null) as Promise<Row | null>, Promise.resolve(this.settings?.getCompanyExtra?.(tenantId)).catch(() => null)]);
    if (String(t?.market ?? '').toUpperCase() === 'VN') return { zips: [], tick: true, saved: true };
    if (p?.hood.zips.length) return { zips: p.hood.zips, tick: false, saved: true };
    const near = String(t?.nearbyZips ?? '').split(/[\s,;]+/); const own = t?.postalCode || parseAddress(extra?.address, (t?.market ?? 'US') as never)?.postalCode;
    return { zips: cleanZips([own ?? '', ...near]), tick: false, saved: false };
  }
  private async needHood(tenantId: string) { if (!(await this.settings?.getNearbyPerks(tenantId))?.hood.enabled) throw new BadRequestException('Vui lòng bật "Đăng ký thành viên khu vực" trước.'); }
  /** The team writes the codes around the shop. */
  async setHoodZips(user: AuthenticatedUser, body: { zips?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s); const zips = cleanZips(body?.zips);
    if (!zips.length) throw new BadRequestException('Chưa đọc được mã nào. Ví dụ: 77002, 77006.');
    await this.settings!.updateNearbyPerks(user, { hood: { zips } });
    return this.page(tenantId, s);
  }
  /** rt726: an offer needs a code, or it never shows in the client's account and never reaches the booking. A code the salon already uses stays. */
  private async codeOf(tenantId: string, field: 'winBack' | 'birthday' | 'reactivation', word: string): Promise<{ code?: string }> {
    const cur = await this.campaigns?.getForTenant?.(tenantId); return cur?.[field]?.offer?.code ? {} : { code: word };
  }

  /** An event of the board becomes a dated promotion: the posts are made there, and the owner sees them before anything runs. */
  async makeEvent(user: AuthenticatedUser, body: { key?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s);
    const key = String(body?.key ?? ''); const today = await salonDay(this.prisma, tenantId, new Date()); const c = await this.read(tenantId, s);
    this.agreed(s, c, key); const plays = this.playsOf(s, c, today); const play = plays.find((p) => p.key === key)!; const ask = eventAsk(play, today, s.trade);
    if (!ask || !this.promos) throw new BadRequestException('Chương trình này không phải sự kiện.');
    const where = (await this.boardOf(tenantId, s, c, plays, today)).events[key];
    if (where === 'busy') throw new BadRequestException('Tiệm đang có một khuyến mãi khác. Vui lòng hoàn tất hoặc dừng khuyến mãi đó trước.');
    if (where === 'make' || where === 'later') {
      const cats: Row[] = ask.body.kind === 'gift' ? await this.db.serviceCategory.findMany({ where: { tenantId }, select: { id: true, name: true } }).catch(() => []) : [];
      const cat = cats.find((x) => ask.goes.test(String(x.name)));
      try { await this.promos.create(user, { ...ask.body, categoryId: cat?.id ?? null }); }
      // a category named in another language than the shop's posts cannot be printed: the gift then goes with any service
      catch (e) { if (!cat || !(e instanceof BadRequestException)) throw e; await this.promos.create(user, { ...ask.body, categoryId: null }); }
      await this.audit(tenantId, user.userId, 'client_plays.event_made', { key, from: ask.body.startDate, to: ask.body.endDate });
    }
    return this.page(tenantId, s);
  }

  /** A shop that agreed to the older set moves to the board. The old yes stays on file until the owner answers again. */
  async moveToBoard(user: AuthenticatedUser) {
    const tenantId = this.team(user); const s = await this.shop(tenantId);
    this.needGroup(s);
    // ticks and words of the older set say nothing about the board's lines
    await this.change(tenantId, s, (c) => ({ ...c, board: true, ...(playGroup(s.trade) !== 'NAIL' && !c.board ? { off: [], text: {}, run: {}, done: {} } : {}) }));
    await this.audit(tenantId, user.userId, 'client_plays.board_on', {});
    return this.page(tenantId, s);
  }

  private needGroup(s: Shop) { if (!playGroup(s.trade)) throw new BadRequestException('Ngành này chưa có bộ chương trình.'); }

  // ------------------------------------------------------------ rt753: the owner changes a line

  private async liveOf(tenantId: string, s: Shop, c: PlaysConfig, plays: Play[], today: string): Promise<ClientLive | null> {
    if (!c.board) return null; const [on, did] = await Promise.all([this.statesOf(tenantId, s, c, plays, today), this.didOf(tenantId, plays, c.run)]); return { on, did };
  }
  /** The terms are the words read at a usual price where the shop has none, as when the owner said yes. */
  private readable(s: Shop, c: PlaysConfig) { return this.playsOf(s, withUsual(c, s.trade, s.currency).config); }
  /** Every request still open or just settled, with what stands now beside what is asked. */
  private editsFor(s: Shop, c: PlaysConfig, plays: Play[], today: string) {
    const now = Date.now(); const build = (x: PlaysConfig) => this.playsOf(s, x, today);
    return Object.entries(c.edits).filter(([, e]) => shownEdit(e, now)).flatMap(([key, e]) => {
      const p = plays.find((x) => x.key === key); if (!p) return [];
      const asked = Object.keys(e.set).length ? tryChange(c, key, e.set, {}, s.trade, s.currency, build) : null; const offered = e.offer ? tryChange(c, key, e.offer.set, e.offer.words, s.trade, s.currency, build) : null;
      return [{ key, kind: e.kind, state: e.state, by: e.by, at: e.at, want: e.want, reply: e.reply, repliedBy: e.repliedBy, running: !!c.run[key] && !c.run[key].to, now: wordsOf(p), ask: asked?.words ?? null, loss: asked?.loss ?? null, shared: asked?.shared ?? [], offer: offered?.words ?? null, set: e.set }];
    }).sort((a, b) => Number(openEdit(c.edits[b.key])) - Number(openEdit(c.edits[a.key])) || b.at.localeCompare(a.at));
  }

  /**
   * The owner, on the plan link. The salon is the link's, never the request's. It writes a request beside the program and
   * changes no setting of the shop; saying yes to Lumio's offer changes the agreed words only.
   */
  async editFromLink(tenantId: string, body: unknown) {
    const s = await this.shop(tenantId); const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>; const key = String(o.key ?? ''); const act = String(o.action ?? '');
    const gone = () => new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
    if (!playGroup(s.trade)) throw gone();
    const shown = await this.shown(tenantId, s, await this.read(tenantId, s)); const seen = shown.config; if (!seen?.board) throw gone();
    const today = await salonDay(this.prisma, tenantId, new Date()); const build = (x: PlaysConfig) => this.playsOf(s, x, today);
    const line = build(seen).find((p) => p.key === key); const picked = chosenKeys(seen.decision).includes(key);
    if (!line || line.board?.how === 'ready' || (!picked && (seen.off.includes(key) || shown.road?.hide[key] || line.board?.thin))) throw gone();
    const vn = isVnd(s.currency); let set = moved(cleanSet(key, o.set, vn, s.trade), seen.nums.lv);
    let t = tryChange(seen, key, set, {}, s.trade, s.currency, build)!;
    // the price carries less than what was asked: the most it can carry is what is shown, and what is sent
    if (t.most !== null) { const f = (['gain', 'trio', 'soon', 'duo'] as const).find((x) => set[x] !== undefined)!; set = moved({ ...set, [f]: t.most }, seen.nums.lv); t = { ...tryChange(seen, key, set, {}, s.trade, s.currency, build)!, most: t.most }; }
    if (act === 'preview') return { preview: { words: t.words, loss: !!t.loss, most: t.most === null ? null : playMoney(t.most, s.currency), shared: t.shared, same: !Object.keys(set).length } };
    const by = String(o.name ?? '').trim().slice(0, 60); if (by.length < 2) throw new BadRequestException('Anh/chị vui lòng cho em xin tên.');
    const kind: LineEdit['kind'] = o.kind === 'stop' || o.kind === 'start' ? o.kind : 'change'; const want = stripFlags(String(o.want ?? '')).trim().slice(0, 300); const at = new Date().toISOString();
    if (!['send', 'cancel', 'accept'].includes(act)) throw new BadRequestException('Em chưa nhận được lựa chọn của anh/chị.');
    if (act === 'send' && kind === 'change' && !Object.keys(set).length && want.length < 2) throw new BadRequestException('Anh/chị chưa đổi gì. Vui lòng chỉnh con số hoặc ghi điều mong muốn.');
    const next = await this.change(tenantId, s, (now) => {
      const c = this.asShown(now, shown); if (!c) throw gone(); const e = c.edits[key]; const run = c.run[key]; const live = !!run && !run.to;
      if (act === 'cancel') { const { [key]: _x, ...edits } = c.edits; return { ...c, edits }; }
      if (act === 'accept') {
        if (e?.state !== 'offer' || !e.offer) throw new BadRequestException('Đề nghị này vừa được cập nhật. Anh/chị vui lòng tải lại trang.');
        // what is agreed is exactly what the page showed
        if (typeof o.seen === 'string' && o.seen !== e.repliedAt) throw new BadRequestException('Đề nghị này vừa được cập nhật. Anh/chị vui lòng tải lại trang.');
        return { ...applyChange(c, key, e.offer.set, e.offer.words, s.trade, s.currency, (x) => this.readable(s, x)), edits: { ...c.edits, [key]: { ...e, state: 'done', repliedAt: at } } };
      }
      if (kind === 'stop' && !live) throw new BadRequestException('Chương trình này hiện chưa chạy.');
      if (kind === 'start' && (!run?.to || !picked)) throw new BadRequestException('Chương trình này không ở trạng thái tạm dừng.');
      return { ...c, edits: { ...c.edits, [key]: { kind, set: kind === 'change' ? set : {}, want, by, at, state: 'new', offer: null, reply: '', repliedAt: null, repliedBy: null } } };
    });
    if (shown.on === 'auto') await this.closeOld(tenantId);
    await this.audit(tenantId, null, act === 'send' ? 'client_plays.edit_asked' : act === 'accept' ? 'client_plays.edit_accepted' : 'client_plays.edit_withdrawn', { key, by, ...(act === 'send' ? { kind, set, want: want.slice(0, 200) } : {}) });
    const say = act === 'accept' ? `Đồng ý mức mới: ${line.title}${next.due.includes(key) ? '. Cần bấm áp dụng' : ''}` : kind === 'stop' ? `Muốn tạm dừng: ${line.title}` : kind === 'start' ? `Muốn chạy lại: ${line.title}` : `Muốn đổi “${line.title}”${Object.keys(set).length ? ` thành “${t.words.title.vi}, ${t.words.sub.vi}”` : ''}${want ? `. ${want}` : ''}`;
    if (act !== 'cancel') void this.chat?.alertTeam(tenantId, 'programs', say, by).catch(() => undefined);
    return { plays: await this.viewForLink(tenantId) };
  }
  /** The stored program as the link shows it: standing in for the old table, it becomes the shop's own with the first word the owner sends. */
  private asShown(now: PlaysConfig, shown: { on: string; config: PlaysConfig | null; usual?: boolean }): PlaysConfig | null {
    const seen = shown.config; if (!seen) return null; const lv = { ...seen.nums.lv, own: true };
    if (now.sent) return { ...now, nums: { ...now.nums, lv: now.nums.lv.own ? now.nums.lv : lv } };
    // a usual price is only for reading: it is never kept as this shop's own
    return shown.on === 'auto' ? { ...now, nums: { ...(shown.usual ? now.nums : seen.nums), lv }, off: seen.off, sent: true, sentAt: new Date().toISOString() } : null;
  }

  /**
   * Lumio's answer to one request. agree = exactly what the owner asked in numbers; offer = other numbers, or the words
   * of a wish, which go back for their yes; keep = as it is, with a reason. Agreed and already running = switched over now.
   */
  async decideEdit(user: AuthenticatedUser, body: { key?: unknown; action?: unknown; set?: unknown; words?: unknown; reply?: unknown }) {
    const tenantId = this.team(user); const s = await this.shop(tenantId); this.needGroup(s); const key = String(body?.key ?? ''); const act = String(body?.action ?? ''); const reply = String(body?.reply ?? '').trim().slice(0, 300);
    const vn = isVnd(s.currency); const at = new Date().toISOString(); const today = await salonDay(this.prisma, tenantId, new Date()); const by = user.email ?? user.userId;
    const set = cleanSet(key, body?.set, vn, s.trade); const raw = cleanWords(body?.words); const words = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, stripFlags(v as string).trim()]).filter(([, v]) => v)) as typeof raw;
    if (!['agree', 'offer', 'keep'].includes(act)) throw new BadRequestException('Chưa chọn cách trả lời.');
    if (act === 'keep' && reply.length < 2) throw new BadRequestException('Vui lòng ghi lý do để chủ hiểu.');
    const lang = vn ? 'vi' : 'en'; for (const x of [words.head, words.big]) if (x && phraseWrong(x, lang)) throw new BadRequestException(`Khách của tiệm đọc ${LANG_NAME[lang].vi}. Vui lòng ghi câu khách đọc bằng ${LANG_NAME[lang].vi}.`);
    let kind = 'change' as LineEdit['kind'];
    const after = await this.change(tenantId, s, (c) => {
      const e = c.edits[key]; if (!e || e.state === 'done' || e.state === 'kept') throw new BadRequestException('Yêu cầu này đã được trả lời.'); kind = e.kind;
      const put = (x: Partial<LineEdit>) => ({ ...c.edits, [key]: { ...e, reply, repliedAt: at, repliedBy: by, ...x } });
      if (act === 'keep') return { ...c, edits: put({ state: 'kept', offer: null }) };
      if (act === 'agree') {
        if (e.kind !== 'change') return { ...c, edits: put({ state: 'done' }) };
        if (e.state !== 'new') throw new BadRequestException('Đang chờ chủ trả lời đề nghị của Lumio.');
        if (!Object.keys(e.set).length || e.want) throw new BadRequestException('Chủ có ghi mong muốn bằng lời. Vui lòng soạn lại nội dung và gửi chủ xem trước.');
        this.canGive(s, c, key, e.set, {}, today);
        return { ...applyChange(c, key, e.set, {}, s.trade, s.currency, (x) => this.readable(s, x)), edits: put({ state: 'done' }) };
      }
      const mine = moved(set, c.nums.lv); if (e.kind !== 'change') throw new BadRequestException('Yêu cầu này chỉ cần đồng ý hoặc giữ như cũ.');
      if (!Object.keys(mine).length && !Object.keys(words).length) throw new BadRequestException('Đề nghị đang giống mức hiện tại. Vui lòng đổi con số hoặc nội dung, hoặc bấm Giữ như cũ.');
      this.canGive(s, c, key, mine, words, today);
      return { ...c, edits: put({ state: 'offer', offer: { set: mine, words } }) };
    });
    await this.audit(tenantId, user.userId, `client_plays.edit_${act === 'agree' ? 'agreed' : act === 'offer' ? 'offered' : 'kept'}`, { key, kind, ...(act === 'offer' ? { set, words: Object.keys(words) } : {}), reply: reply.slice(0, 200) });
    let late: string | null = null;
    if (act === 'agree') {
      const todo = kind === 'change' ? after.due : [key]; const c = after; const road = kind === 'stop' ? null : (await this.forShop(tenantId, s, c, [], today)).road;
      for (const k of todo) try { await this.turn(user, tenantId, s, c, k, kind !== 'stop', today, road); } catch (e) { if (!(e instanceof HttpException)) throw e; late = e.message; }
    }
    return { ...(await this.page(tenantId, s)), late };
  }
  /** No loss, nothing the price cannot carry, no promise and no gift for a review: the same rules as when the team writes it. */
  private canGive(s: Shop, c: PlaysConfig, key: string, set: LineEdit['set'], words: ReturnType<typeof cleanWords>, today: string) {
    const x = withUsual(c, s.trade, s.currency).config; const t = tryChange(x, key, set, words, s.trade, s.currency, (y) => this.playsOf(s, y, today));
    if (!t) throw new BadRequestException('Không tìm thấy chương trình này.'); if (t.loss) throw new BadRequestException(t.loss);
    if (t.most !== null) throw new BadRequestException(`Với giá của tiệm, mức cao nhất là ${playMoney(t.most, s.currency)}.`);
    const bad = wordsStop(t.words); if (bad) throw new BadRequestException(bad);
  }

  // ------------------------------------------------------------ the client's link

  /** This shop's trade has a program, so the old table has nothing to add on its link. */
  async covers(tenantId: string): Promise<boolean> { return !!playGroup((await this.shop(tenantId)).trade); }

  async viewForLink(tenantId: string) {
    const s = await this.shop(tenantId);
    if (!playGroup(s.trade)) return null;
    const saved = await this.read(tenantId, s).catch(() => null);
    const shown = saved && (await this.shown(tenantId, s, saved)); const c = shown?.config;
    if (!c) return null;
    const [auto, photo, today] = await Promise.all([this.autoOf(tenantId, s.trade), this.photoOf(tenantId, c), salonDay(this.prisma, tenantId, new Date())]);
    return this.withAccount(s, clientView(s.trade, s.currency, c, auto, photo, today, s.south, this.own({ facts: shown?.facts ?? null, road: shown?.road ?? null, usual: shown?.usual }, c), await this.liveOf(tenantId, s, c, this.playsOf(s, c, today), today)));
  }

  async answerFromLink(tenantId: string, body: unknown) {
    const s = await this.shop(tenantId);
    if (!playGroup(s.trade)) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
    // Standing in for the old table: the yes is to the prices on the screen, so those are what is kept.
    const auto = await this.shown(tenantId, s, await this.read(tenantId, s));
    const seen = auto.config; const here = seen?.board ? await (async () => { const today = await salonDay(this.prisma, tenantId, new Date()); return { today, on: await this.statesOf(tenantId, s, seen, this.playsOf(s, seen, today), today) }; })() : null;
    const next = await this.change(tenantId, s, (now) => {
      const c = now.sent ? { ...now, nums: seen?.board ? { ...(auto.usual ? seen.nums : now.nums), lv: { ...seen.nums.lv, own: true } } : now.nums } : auto.on === 'auto' && auto.config ? { ...now, nums: { ...auto.config.nums, lv: { ...auto.config.nums.lv, own: true } }, off: auto.config.off, sent: true, sentAt: new Date().toISOString() } : null;
      if (!c) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
      const plays = this.playsOf(s, c).filter((p) => !c.off.includes(p.key) && !auto.road?.hide[p.key] && !p.board?.thin);
      try {
        // a usual price is only for reading: it is never kept as this shop's own
        const kept = auto.usual ? { ...c, nums: { ...c.nums, main: now.nums.main, side: now.nums.side, more: now.nums.more } } : c;
        const a = cleanAnswer(plays, body, new Date()); if (!('yes' in a)) return { ...kept, ask: a.ask };
        // a line the shop already runs exactly as agreed is running, not waiting for somebody
        const run = { ...c.run }; for (const k of a.yes.picks ?? []) if (here && plays.find((p) => p.key === k)?.board?.how === 'switch' && here.on[k] === 'on' && !(run[k] && !run[k].to)) run[k] = { from: here.today, to: null };
        return { ...kept, decision: a.yes, ask: null, run };
      } catch (e) { throw new BadRequestException(e instanceof Error ? e.message : 'Không hợp lệ'); }
    });
    if (auto.on === 'auto') await this.closeOld(tenantId);
    if (next.ask) {
      await this.audit(tenantId, null, 'client_plays.asked', { by: next.ask.by, note: next.ask.note.slice(0, 200) });
      void this.chat?.alertTeam(tenantId, 'programs', `Muốn điều chỉnh chương trình: ${next.ask.note}`, next.ask.by).catch(() => undefined);
    } else {
      const d = next.decision!; const plays = this.playsOf(s, next).filter((p) => !next.off.includes(p.key));
      const left = d.picks ? plays.filter((p) => !d.picks!.includes(p.key)).map((p) => p.title) : [];
      const names = d.picks ? `${d.picks.length}/${plays.length} phần${left.length ? `. Chưa chọn: ${left.slice(0, 4).join(' · ')}${left.length > 4 ? '…' : ''}` : ''}` : chosenKeys(d).map((k) => plays.find((p) => p.key === k)?.title).filter(Boolean).join(' · ');
      await this.audit(tenantId, null, 'client_plays.agreed', { by: d.by, ...(d.picks ? { picks: d.picks } : {}), rush: d.rush, first: d.first, keep: d.keep, card: d.card, auto: d.auto, note: d.note.slice(0, 200) });
      void this.chat?.alertTeam(tenantId, 'programs', `Đã chốt chương trình: ${names}`, d.by).catch(() => undefined);
    }
    return { plays: await this.viewForLink(tenantId) };
  }
}
