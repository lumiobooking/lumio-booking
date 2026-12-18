import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { consumeForSale } from '../supplies/stock-links';
import { onSale, salePrice } from '../common/discount';
import { PAY_KEY as CHAT_PAY_KEY, applyBankCredit, cleanRequests as cleanPayRequests, payCodeInText } from '../messenger/chat-pay';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { OrderItemKind, PaymentMethod, PrintJobStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { resolvePayAccount } from '../settings/pay-account';
import { bankLabel, qrLine, vietQrPayload } from '../common/vietqr';
import { PosService } from '../pos/pos.service';
import { MENU_CATEGORIES_KEY, allCategories, cleanCategoryList, orderByCategories } from '../menu/menu-categories';
import { PushService } from '../push/push.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { hasCapability } from '../auth/capabilities';
import { cleanLayout, withDefaults } from '../tables/floor';
import { lowersPrintedBill, reasonOf, shortOfPrinted, voidNeedsReason } from './prebill-guard';
import { foldBankCredit, overpaidCents } from './bank-fold';
import { SlipFacts, slipControl, slipUserIds } from './slip-facts';
import {
  CALL_REASONS, CallReason, DEFAULT_SETTINGS, Lang, LineLike, RestaurantSettings, SETTINGS_KEY, bankCredits, checkLabel, checkTotals, chosenOf,
  cleanGuestOrder, cleanNote, cleanOptionGroups, cleanSettings, clockText, groupForSend, langFor, moneyText, optionsKey, payCodeIn, payCodeOf,
  pickOptions, prebillText, qty, areaOf, hmText, dmyText, serviceChargeOf, billOf, ymdIn, soldOutNow, stationFor, stationName, stationsCooking, silentForSend, NO_PRINT, ticketText, vatInside, vietQrUrl,
} from './check-logic';

const LIVE = ['OPEN', 'PAYING'];
const MAX_TABLES = 6;
/** Where the bank-feed hook id and the hash of its secret live (never sent to the till). */
const BANK_FEED_KEY = 'restaurant_bank_feed';
const sha = (x: string) => createHash('sha256').update(x).digest('hex');

/**
 * Table service for restaurants: open a bill on a table (or a to-go bill),
 * add dishes with their options, send the new ones to the kitchen (one ticket
 * per prep station), take a sent dish back with a reason, print the guest
 * check, move, merge and split bills, and pay — the payment is the till's
 * ordinary checkout (PosService.createOrder), so shifts, tenders, the ledger,
 * loyalty and reports work exactly as for any other sale.
 *
 * Every read and write is scoped to the caller's tenantId, and every table,
 * dish, bill and line id from the request is looked up under that tenantId
 * first: another restaurant's id is simply "not found". Refusals are codes
 * (CHECK_NOT_FOUND, LINE_SENT…) that the till puts into the cashier's language.
 */
@Injectable()
export class RestaurantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly pos: PosService,
    @Optional() private readonly push?: PushService,
  ) {}

  /** Best effort: a phone in the restaurant buzzes. A failed push never fails the action. */
  private ping(tenantId: string, title: string, body: string) {
    void this.push?.sendToTenant(tenantId, { title, body, url: '/salon/pos', tag: `rt-${title}` }).catch(() => undefined);
  }

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('NO_TENANT');
    return id;
  }

  async getSettings(tenantId: string): Promise<RestaurantSettings> {
    const [row, pos] = await Promise.all([
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: SETTINGS_KEY } } }).catch(() => null),
      Promise.resolve().then(() => this.settings.getPosSettings(tenantId)).catch(() => null),
    ]);
    const clean = cleanSettings(row?.value ?? DEFAULT_SETTINGS);
    // The account lives once, in Settings › Payments; this till's older one is the fallback.
    const pay = resolvePayAccount(pos, clean.bank);
    return { ...clean, bank: pay.bank, printPayQr: pay.printPayQr };
  }

  async readSettings(user: AuthenticatedUser) {
    return this.getSettings(this.tenantId(user));
  }

  /** Owner only (controller). Unknown keys and junk are dropped by cleanSettings; cashiers must be this restaurant's people. */
  async saveSettings(user: AuthenticatedUser, raw: unknown) {
    const tenantId = this.tenantId(user);
    const clean = cleanSettings(raw);
    if (clean.cashierUserIds.length) {
      const mine = await this.prisma.user.findMany({ where: { tenantId, id: { in: clean.cashierUserIds } }, select: { id: true } });
      const ok = new Set(mine.map((u) => u.id));
      clean.cashierUserIds = clean.cashierUserIds.filter((id) => ok.has(id));
    }
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: SETTINGS_KEY } },
      update: { value: clean as never },
      create: { tenantId, key: SETTINGS_KEY, value: clean as never },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.settings_updated', resourceType: 'tenant', resourceId: tenantId });
    return clean;
  }

  /** The people the owner can name as cashiers: this restaurant's staff logins. */
  async people(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const rows = await this.prisma.user.findMany({
      where: { tenantId, role: UserRole.STAFF, isActive: true } as never,
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: { firstName: 'asc' },
    });
    return rows.map((u) => ({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email }));
  }

  private async nameOf(user: AuthenticatedUser): Promise<string | null> {
    const u = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { firstName: true, email: true } }).catch(() => null);
    if (!u) return null;
    return (u.firstName ?? '').trim() || (u.email ? u.email.split('@')[0] : null);
  }

  private async context(tenantId: string) {
    const [rules, tenant] = await Promise.all([
      this.settings.getBookingRules(tenantId).catch(() => ({ currency: 'USD' } as { currency?: string })),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null),
    ]);
    const currency = (rules as { currency?: string }).currency || 'USD';
    return { currency, tz: tenant?.timezone || 'UTC', lang: langFor(currency) as Lang };
  }

  /** The owner's category order (Thực đơn › Danh mục), for the till and the guest QR menu. */
  private async categoryOrder(tenantId: string): Promise<string[]> {
    try {
      const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: MENU_CATEGORIES_KEY } } });
      return cleanCategoryList(row?.value ?? []);
    } catch { return []; }
  }

  /** rt292: each table's area ("Sân vườn"), for the printed bills. */
  private async tableAreas(tenantId: string): Promise<Map<string, string | null>> {
    const rows = await this.prisma.restaurantTable.findMany({ where: { tenantId }, select: { id: true, area: true } }).catch(() => [] as { id: string; area: string | null }[]);
    return new Map(rows.map((t) => [t.id, t.area]));
  }

  /**
   * rt292: the table, the people, the times and the CONTROL facts of one bill,
   * read from this tenant's own rows for this bill only.
   */
  private async slipFacts(tenantId: string, check: { id: string; number: number; tableIds: string[]; guests: number; serverName: string | null; openedAt: Date; splitFrom: string | null },
    ctx: { tz: string; lang: Lang }, cashier: string | null, closedAt: Date, paid: { manualCents: number; paidCents: number; overpaidCents?: number }): Promise<SlipFacts> {
    const [names, areas, rows, split] = await Promise.all([
      this.tableNames(tenantId), this.tableAreas(tenantId),
      this.prisma.auditLog.findMany({
        where: { tenantId, resourceType: 'table_check', resourceId: check.id, action: { in: ['restaurant.prebill_printed', 'restaurant.after_prebill_change', 'restaurant.item_voided', 'restaurant.checks_merged'] } },
        orderBy: { createdAt: 'asc' }, take: 300, select: { action: true, userId: true, createdAt: true, metadata: true },
      }).catch(() => [] as { action: string; userId: string | null; createdAt: Date; metadata: unknown }[]),
      check.splitFrom ? this.prisma.tableCheck.findFirst({ where: { id: check.splitFrom, tenantId }, select: { number: true } }).catch(() => null) : Promise.resolve(null),
    ]);
    const ids = slipUserIds(rows);
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids }, tenantId }, select: { id: true, firstName: true, email: true } }).catch(() => [] as { id: string; firstName: string | null; email: string | null }[]) : [];
    const who = new Map(users.map((u) => [u.id, (u.firstName ?? '').trim() || (u.email ? u.email.split('@')[0] : null)] as [string, string | null]));
    return {
      table: {
        label: checkLabel(check.tableIds, names, check.number, ctx.lang), area: areaOf(check.tableIds, areas), checkNumber: check.number,
        guests: check.guests || null, openedAt: hmText(check.openedAt, ctx.tz), closedAt: hmText(closedAt, ctx.tz), server: check.serverName, cashier,
        date: dmyText(closedAt, ctx.tz),
      },
      payCode: payCodeOf(check.number),
      control: slipControl(rows, who, ctx.tz, { ...paid, splitFrom: split?.number ?? null }),
    };
  }

  private async tableNames(tenantId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.restaurantTable.findMany({ where: { tenantId }, select: { id: true, name: true } });
    return new Map(rows.map((t) => [t.id, t.name]));
  }

  /** The caller's bill, or 404 — never another restaurant's. */
  private async loadCheck(tenantId: string, id: string) {
    const check = await this.prisma.tableCheck.findFirst({
      where: { id, tenantId },
      include: { lines: { where: { tenantId }, orderBy: { createdAt: 'asc' } } },
    });
    if (!check) throw new NotFoundException('CHECK_NOT_FOUND');
    return check;
  }

  private assertOpen(check: { status: string }) {
    if (check.status !== 'OPEN') throw new ConflictException(check.status === 'PAYING' ? 'CHECK_PAYING' : 'CHECK_CLOSED');
  }

  private view(check: Awaited<ReturnType<RestaurantService['loadCheck']>>, names: Map<string, string>, lang: Lang, settings: RestaurantSettings = DEFAULT_SETTINGS, ymd: string = ymdIn('UTC')) {
    const totals = checkTotals(check.lines as LineLike[]);
    // Service, the day's surcharge and discount: one rule everywhere (check-logic billOf).
    const parts = billOf(totals.subtotalCents, settings, ymd);
    const serviceCents = parts.serviceCents;
    // rt298: a discount given on the open bill comes off what the guest pays —
    // the guest check, its QR and the till all show the same amount.
    const discountCents = Math.min(Math.max(0, check.discountCents ?? 0), parts.billCents);
    const billCents = parts.billCents - discountCents;
    const payCode = payCodeOf(check.number);
    return {
      id: check.id,
      number: check.number,
      status: check.status,
      tableIds: check.tableIds,
      takeaway: check.tableIds.length === 0,
      tables: checkLabel(check.tableIds, names, check.number, lang),
      guests: check.guests,
      serverName: check.serverName,
      customerId: check.customerId,
      note: check.note,
      openedAt: check.openedAt,
      sendCount: check.sendCount,
      preBilledAt: check.preBilledAt,
      preBillCount: check.preBillCount,
      changedAfterPrebill: check.changedAfterPrebill,
      payRequestedAt: check.payRequestedAt,
      callReason: check.callReason,
      callAt: check.callAt,
      orderId: check.orderId,
      ...totals,
      serviceChargePercent: settings.serviceChargePercent,
      serviceCents,
      surcharge: parts.surcharge,
      promo: parts.promo,
      discountCents,
      discountNote: check.discountNote ?? null,
      discountBy: check.discountBy ?? null,
      billCents,
      vatPercent: settings.vatPercent,
      vatIncluded: settings.vatIncluded,
      vatCents: settings.vatIncluded ? vatInside(billCents, settings.vatPercent) : 0,
      payCode,
      bankPaidCents: check.bankPaidCents,
      bankPaidAt: check.bankPaidAt,
      invoiceInfo: check.invoiceInfo ?? null,
      lines: check.lines.map((l) => ({
        id: l.id, menuItemId: l.menuItemId, name: l.name, unitPriceCents: l.unitPriceCents, quantity: l.quantity,
        note: l.note, options: chosenOf(l.options).map((o) => o.name), station: l.station, state: l.state, batch: l.batch,
        held: l.held, readyAt: l.readyAt, source: l.source,
        sentAt: l.sentAt, sentByName: l.sentByName, voidReason: l.voidReason, voidedAt: l.voidedAt,
      })),
    };
  }

  /** Tables, their spots, the bills on them right now (to-go bills too), the stations and timers. */
  async floor(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const [tables, layoutRow, checks, settings, ctx] = await Promise.all([
      this.prisma.restaurantTable.findMany({ where: { tenantId, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'table_layout' } } }).catch(() => null),
      this.prisma.tableCheck.findMany({
        where: { tenantId, status: { in: LIVE } },
        include: { lines: { where: { tenantId }, select: { state: true, quantity: true, unitPriceCents: true, held: true } } },
        orderBy: { openedAt: 'asc' },
      }),
      this.getSettings(tenantId),
      this.context(tenantId),
    ]);
    const layout = withDefaults(tables, cleanLayout(layoutRow?.value ?? {}, tables.map((t) => t.id)));
    const names = new Map(tables.map((t) => [t.id, t.name]));
    return {
      currency: ctx.currency,
      settings,
      canPay: this.canPay(user, settings),
      tables: tables.map((t) => ({ id: t.id, name: t.name, seats: t.seats, area: t.area })),
      layout,
      checks: checks.map((c) => ({
        id: c.id, number: c.number, status: c.status, tableIds: c.tableIds, takeaway: c.tableIds.length === 0,
        tables: checkLabel(c.tableIds, names, c.number, ctx.lang),
        guests: c.guests, serverName: c.serverName, openedAt: c.openedAt, preBilledAt: c.preBilledAt, payRequestedAt: c.payRequestedAt,
        callReason: c.callReason, callAt: c.callAt, bankPaidCents: c.bankPaidCents,
        ...checkTotals(c.lines.map((l, i) => ({ id: String(i), name: '', station: '', ...l }))),
      })),
    };
  }

  /** The dishes the till can sell: station, options, and whether they are sold out today. */
  async menu(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const [raw, settings, ctx, order] = await Promise.all([
      this.prisma.menuItem.findMany({ where: { tenantId, isActive: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }] }),
      this.getSettings(tenantId),
      this.context(tenantId),
      this.categoryOrder(tenantId),
    ]);
    const items = orderByCategories(raw, allCategories(order, raw.map((m) => m.category)));
    const now = new Date();
    return items.map((m) => ({
      // The price the till charges is the sale price; the old one rides along for the strike-through.
      id: m.id, name: m.name, category: m.category, priceCents: salePrice(m), ...(onSale(m) ? { origPriceCents: m.priceCents } : {}), imageUrl: m.imageUrl,
      station: stationFor(m.category, settings, m.name), options: cleanOptionGroups(m.options),
      soldOut: soldOutNow(m.soldOutAt, settings.soldOutReset, ctx.tz, now),
    }));
  }

  /** Mark a dish sold out (86) or back. Anyone at the till; every change is logged. */
  async setSoldOut(user: AuthenticatedUser, itemId: string, soldOut: boolean) {
    const tenantId = this.tenantId(user);
    const r = await this.prisma.menuItem.updateMany({ where: { id: itemId, tenantId }, data: { soldOutAt: soldOut ? new Date() : null } });
    if (r.count === 0) throw new NotFoundException('DISH_NOT_FOUND');
    await this.audit.log({ tenantId, userId: user.userId, action: soldOut ? 'restaurant.sold_out' : 'restaurant.back_in_stock', resourceType: 'menu_item', resourceId: itemId });
    return this.menu(user);
  }

  async getCheck(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const [check, names, ctx, settings] = await Promise.all([this.loadCheck(tenantId, id), this.tableNames(tenantId), this.context(tenantId), this.getSettings(tenantId)]);
    const v = this.view(check, names, ctx.lang, settings, ymdIn(ctx.tz));
    return { ...v, qrUrl: v.billCents > 0 ? vietQrUrl(settings.bank, v.billCents - Math.min(v.bankPaidCents, v.billCents), v.payCode) : null };
  }

  /** Checks a set of table ids: all this restaurant's, active, and free. */
  private async freeTables(tenantId: string, raw: unknown, exceptCheckId?: string): Promise<string[]> {
    const ids = [...new Set((Array.isArray(raw) ? raw : []).map((x) => String(x ?? '').trim()).filter(Boolean))];
    if (!ids.length) throw new BadRequestException('TABLE_REQUIRED');
    if (ids.length > MAX_TABLES) throw new BadRequestException('TOO_MANY_TABLES');
    const found = await this.prisma.restaurantTable.findMany({ where: { tenantId, id: { in: ids }, isActive: true }, select: { id: true } });
    if (found.length !== ids.length) throw new NotFoundException('TABLE_NOT_FOUND');
    const busy = await this.prisma.tableCheck.findFirst({
      where: { tenantId, status: { in: LIVE }, tableIds: { hasSome: ids }, ...(exceptCheckId ? { id: { not: exceptCheckId } } : {}) },
      select: { id: true, number: true },
    });
    if (busy) throw new ConflictException(`TABLE_BUSY:${busy.id}`);
    return ids;
  }

  private async nextNumber(tenantId: string): Promise<number> {
    const last = await this.prisma.tableCheck.findFirst({ where: { tenantId }, orderBy: { number: 'desc' }, select: { number: true } });
    return (last?.number ?? 0) + 1;
  }

  /** A new bill: on free tables, or a to-go bill with no table. */
  async openCheck(user: AuthenticatedUser, dto: { tableIds?: unknown; guests?: unknown; note?: unknown; takeaway?: unknown }) {
    const tenantId = this.tenantId(user);
    const takeaway = dto.takeaway === true;
    const tableIds = takeaway ? [] : await this.freeTables(tenantId, dto.tableIds);
    const guests = qty(dto.guests ?? 1) ?? 1;
    const serverName = await this.nameOf(user);
    let created: { id: string } | null = null;
    for (let attempt = 0; attempt < 3 && !created; attempt++) {
      try {
        created = await this.prisma.tableCheck.create({
          data: { tenantId, number: await this.nextNumber(tenantId), tableIds, guests, serverUserId: user.userId, serverName, note: cleanNote(dto.note) },
          select: { id: true },
        });
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002' || attempt === 2) throw e;
      }
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_opened', resourceType: 'table_check', resourceId: created!.id, metadata: { tableIds, guests, takeaway } });
    return this.getCheck(user, created!.id);
  }

  async updateCheck(user: AuthenticatedUser, id: string, dto: { guests?: unknown; note?: unknown; customerId?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const data: Record<string, unknown> = {};
    if (dto.guests !== undefined) {
      const g = qty(dto.guests);
      if (!g) throw new BadRequestException('BAD_GUESTS');
      data.guests = g;
    }
    if (dto.note !== undefined) data.note = cleanNote(dto.note);
    if (dto.customerId !== undefined) {
      const cid = dto.customerId ? String(dto.customerId) : null;
      if (cid) {
        const c = await this.prisma.customer.findFirst({ where: { id: cid, tenantId }, select: { id: true } });
        if (!c) throw new NotFoundException('CUSTOMER_NOT_FOUND');
      }
      data.customerId = cid;
    }
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId }, data });
    return this.getCheck(user, id);
  }

  /** A change after the guest check was printed is allowed, and remembered. */
  private async touchAfterPrebill(tenantId: string, user: AuthenticatedUser, check: { id: string; preBilledAt: Date | null; changedAfterPrebill: boolean }, what: string, extra: Record<string, unknown> = {}) {
    if (!check.preBilledAt) return;
    if (!check.changedAfterPrebill) await this.prisma.tableCheck.updateMany({ where: { id: check.id, tenantId }, data: { changedAfterPrebill: true } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.after_prebill_change', resourceType: 'table_check', resourceId: check.id, metadata: { what, ...extra } });
  }

  /** rt234: the bill amount on the last guest check printed for this bill (null when none). */
  private async lastPrintedCents(tenantId: string, checkId: string): Promise<number | null> {
    let row: { metadata: unknown } | null = null;
    try {
      row = await this.prisma.auditLog.findFirst({
        where: { tenantId, action: 'restaurant.prebill_printed', resourceType: 'table_check', resourceId: checkId },
        orderBy: { createdAt: 'desc' }, select: { metadata: true },
      });
    } catch { row = null; }
    const m = (row?.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>;
    const v = typeof m.billCents === 'number' ? m.billCents : typeof m.totalCents === 'number' ? m.totalCents : null;
    return v;
  }

  async addLine(user: AuthenticatedUser, id: string, dto: { menuItemId?: unknown; quantity?: unknown; note?: unknown; options?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const n = qty(dto.quantity ?? 1);
    if (!n) throw new BadRequestException('BAD_QUANTITY');
    const item = await this.prisma.menuItem.findFirst({ where: { id: String(dto.menuItemId ?? ''), tenantId, isActive: true } });
    if (!item) throw new NotFoundException('DISH_NOT_FOUND');
    const [settings, ctx] = await Promise.all([this.getSettings(tenantId), this.context(tenantId)]);
    if (soldOutNow(item.soldOutAt, settings.soldOutReset, ctx.tz)) throw new ConflictException('SOLD_OUT');
    let picked: ReturnType<typeof pickOptions>;
    try { picked = pickOptions(cleanOptionGroups(item.options), dto.options); } catch (e) { throw new BadRequestException((e as Error).message); }
    const note = cleanNote(dto.note);
    const unit = salePrice(item) + picked.extraCents;
    const key = optionsKey(picked.chosen);
    const same = check.lines.find((l) => l.state === 'UNSENT' && l.menuItemId === item.id && (l.note ?? null) === note && l.unitPriceCents === unit && optionsKey(chosenOf(l.options)) === key);
    if (same) {
      await this.prisma.tableCheckLine.updateMany({ where: { id: same.id, tenantId, state: 'UNSENT' }, data: { quantity: Math.min(999, same.quantity + n) } });
    } else {
      await this.prisma.tableCheckLine.create({
        data: {
          tenantId, checkId: check.id, menuItemId: item.id, name: item.name, unitPriceCents: unit, quantity: n, note,
          options: picked.chosen as never, station: stationFor(item.category, settings, item.name), createdByUserId: user.userId,
        },
      });
    }
    await this.touchAfterPrebill(tenantId, user, check, `add ${n} x ${item.name}`);
    return this.getCheck(user, id);
  }

  private async unsentLine(tenantId: string, checkId: string, lineId: string) {
    const line = await this.prisma.tableCheckLine.findFirst({ where: { id: lineId, checkId, tenantId } });
    if (!line) throw new NotFoundException('LINE_NOT_FOUND');
    if (line.state !== 'UNSENT') throw new ConflictException('LINE_SENT');
    return line;
  }

  /** Only a dish the kitchen has not seen can be edited. Quantity 0 removes it. */
  async updateLine(user: AuthenticatedUser, id: string, lineId: string, dto: { quantity?: unknown; note?: unknown; reason?: unknown; approvalPin?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const line = await this.unsentLine(tenantId, id, lineId);
    // rt234: after the guest check was printed, taking dishes off needs a reason (and approval where turned on).
    const newQty = dto.quantity !== undefined ? Math.max(0, Math.round(Number(dto.quantity)) || 0) : line.quantity;
    let guard: Record<string, unknown> = {};
    if (dto.quantity !== undefined && lowersPrintedBill(check, line.quantity, newQty)) {
      const reason = reasonOf(dto.reason);
      if (!reason) throw new BadRequestException('PREBILL_REASON_REQUIRED');
      const approverId = await this.approval(user, tenantId, await this.getSettings(tenantId), dto.approvalPin);
      guard = { reason, approvedBy: approverId, minusCents: (line.quantity - newQty) * line.unitPriceCents, name: line.name, quantity: line.quantity - newQty, lowered: true };
    }
    if (dto.quantity !== undefined && Math.round(Number(dto.quantity)) === 0) {
      await this.prisma.tableCheckLine.deleteMany({ where: { id: line.id, tenantId, state: 'UNSENT' } });
    } else {
      const data: Record<string, unknown> = {};
      if (dto.quantity !== undefined) {
        const n = qty(dto.quantity);
        if (!n) throw new BadRequestException('BAD_QUANTITY');
        data.quantity = n;
      }
      if (dto.note !== undefined) data.note = cleanNote(dto.note);
      await this.prisma.tableCheckLine.updateMany({ where: { id: line.id, tenantId, state: 'UNSENT' }, data });
    }
    await this.touchAfterPrebill(tenantId, user, check, `edit ${line.name}`, guard);
    return this.getCheck(user, id);
  }

  async removeLine(user: AuthenticatedUser, id: string, lineId: string, dto: { reason?: unknown; approvalPin?: unknown } = {}) {
    return this.updateLine(user, id, lineId, { quantity: 0, reason: dto.reason, approvalPin: dto.approvalPin });
  }

  /**
   * Send the new dishes to the kitchen. Only UNSENT lines go, one ticket per
   * station; the bill's send counter moves with a compare-and-set, so two
   * phones pressing at once print each dish once.
   */
  async send(user: AuthenticatedUser, id: string, opts: { held?: boolean } = {}) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const settings = await this.getSettings(tenantId);
    const fire = opts.held === true;
    const groups = groupForSend(check.lines as LineLike[], settings, fire);
    const silent = silentForSend(check.lines as LineLike[], fire);
    if (!groups.length && !silent.length) return { sent: 0, batch: null, stations: [], check: await this.getCheck(user, id) };
    const [ctx, names, by] = await Promise.all([this.context(tenantId), this.tableNames(tenantId), this.nameOf(user)]);
    const batch = check.sendCount + 1;
    const now = new Date();
    const ids = [...groups.flatMap((g) => g.lines.map((l) => l.id)), ...silent.map((l) => l.id)];
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    const optionsOf = new Map(check.lines.map((l) => [l.id, chosenOf(l.options).map((o) => o.name)]));
    const sent = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN', sendCount: check.sendCount }, data: { sendCount: batch } });
      if (moved.count === 0) return 0;
      const res = await tx.tableCheckLine.updateMany({ where: { tenantId, checkId: id, id: { in: ids }, state: 'UNSENT' }, data: { state: 'SENT', held: false, batch, sentAt: now, sentByName: by } });
      for (const g of groups) {
        const text = ticketText({
          kind: fire ? 'FIRE' : 'NEW', lang: ctx.lang, stationName: stationName(g.station, settings), tables: label, takeaway: check.tableIds.length === 0,
          checkNumber: check.number, batch, guests: check.guests, server: check.serverName, at: clockText(now, ctx.tz, ctx.lang),
          lines: g.lines.map((l) => ({ quantity: l.quantity, name: l.name, note: l.note, options: optionsOf.get(l.id) })),
        });
        await tx.printJob.create({ data: { tenantId, station: g.station, title: `${stationName(g.station, settings)} · ${label} · #${check.number}/${batch}`, text, copies: settings.kitchenCopies, createdById: user.userId } });
      }
      return res.count;
    });
    if (!sent) return { sent: 0, batch: null, stations: [], check: await this.getCheck(user, id) };
    await this.audit.log({ tenantId, userId: user.userId, action: fire ? 'restaurant.fired_held' : 'restaurant.sent_to_kitchen', resourceType: 'table_check', resourceId: id, metadata: { batch, lines: ids.length } });
    return { sent, batch, stations: groups.map((g) => g.station), check: await this.getCheck(user, id) };
  }

  /** Who approves taking back a sent dish: the caller with pos.void, or a manager's PIN. */
  private async approval(user: AuthenticatedUser, tenantId: string, settings: RestaurantSettings, pin?: unknown, always = false): Promise<string> {
    if (!settings.voidNeedsApproval) return user.userId;
    return this.pos.approverFor(user, tenantId, pin == null ? undefined : String(pin), { always });
  }

  private async userName(tenantId: string, userId: string): Promise<string | null> {
    const u = await this.prisma.user.findFirst({ where: { id: userId, tenantId }, select: { firstName: true, email: true } }).catch(() => null);
    return u ? ((u.firstName ?? '').trim() || (u.email ? u.email.split('@')[0] : null)) : null;
  }

  /**
   * WHAT WAS TAKEN BACK, AND BY WHOM (18/11/2026). An owner found 11 million
   * dong missing from one night's till; the shift sheet said 476 dishes had
   * been taken back after the kitchen had them, worth 24 million, and showed
   * only the first fifty with no names. This is the full list for a window:
   * every dish voided after it was sent, who took it back, who approved it,
   * the reason, the table — and the tables closed without a bill. This
   * restaurant's rows only; names only of this restaurant's own users.
   */
  async voidsReport(user: AuthenticatedUser, fromStr?: string, toStr?: string) {
    const tenantId = this.tenantId(user);
    const from = new Date(String(fromStr ?? ''));
    const to = new Date(String(toStr ?? ''));
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) throw new BadRequestException('BAD_RANGE');
    if (to.getTime() - from.getTime() > 45 * 86_400_000) throw new BadRequestException('RANGE_TOO_LONG');
    const MAX = 5000;
    const [lines, checks, ctx, names] = await Promise.all([
      this.prisma.tableCheckLine.findMany({
        where: { tenantId, state: 'VOID', voidedAt: { gte: from, lte: to }, NOT: { voidReason: 'MERGED' } },
        select: { name: true, quantity: true, unitPriceCents: true, voidReason: true, voidByUserId: true, voidApprovedBy: true, voidedAt: true, sentAt: true, check: { select: { number: true, tableIds: true, status: true } } },
        orderBy: { voidedAt: 'asc' }, take: MAX + 1,
      }),
      this.prisma.tableCheck.findMany({
        where: { tenantId, status: 'VOID', closedAt: { gte: from, lte: to }, NOT: { voidReason: 'MERGED' } },
        select: { number: true, tableIds: true, openedAt: true, closedAt: true, voidReason: true },
        orderBy: { closedAt: 'asc' }, take: 500,
      }),
      this.context(tenantId),
      this.tableNames(tenantId),
    ]);
    const truncated = lines.length > MAX;
    const rows = lines.slice(0, MAX);
    const ids = [...new Set(rows.flatMap((l) => [l.voidByUserId, l.voidApprovedBy]).filter((x): x is string => !!x))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, firstName: true, email: true } }) : [];
    const who = new Map(users.map((u) => [u.id, (u.firstName ?? '').trim() || (u.email ? u.email.split('@')[0] : '')]));
    const nameOf = (id: string | null) => (id ? who.get(id) || null : null);
    const out = rows.map((l) => ({
      at: (l.voidedAt ?? new Date()).toISOString(),
      name: l.name, quantity: l.quantity, amountCents: l.quantity * l.unitPriceCents,
      reason: l.voidReason, by: nameOf(l.voidByUserId), approvedBy: l.voidApprovedBy && l.voidApprovedBy !== l.voidByUserId ? nameOf(l.voidApprovedBy) : null,
      table: checkLabel(l.check.tableIds, names, l.check.number, ctx.lang), checkNumber: l.check.number,
      sentAt: l.sentAt ? l.sentAt.toISOString() : null, wholeCheck: l.check.status === 'VOID',
    }));
    const group = (key: (r: (typeof out)[number]) => string) => {
      const m = new Map<string, { key: string; items: number; amountCents: number }>();
      for (const r of out) { const k = key(r); const x = m.get(k) ?? { key: k, items: 0, amountCents: 0 }; x.items += r.quantity; x.amountCents += r.amountCents; m.set(k, x); }
      return [...m.values()].sort((a, b) => b.amountCents - a.amountCents);
    };
    return {
      from: from.toISOString(), to: to.toISOString(), truncated,
      totals: { items: out.reduce((s, r) => s + r.quantity, 0), amountCents: out.reduce((s, r) => s + r.amountCents, 0), lines: out.length },
      byReason: group((r) => (r.reason ?? '').trim().toLowerCase() || '—'),
      byUser: group((r) => r.by ?? '—'),
      lines: out,
      checks: checks.map((c) => ({
        number: c.number, table: checkLabel(c.tableIds, names, c.number, ctx.lang),
        openedAt: c.openedAt.toISOString(), closedAt: c.closedAt ? c.closedAt.toISOString() : null, reason: c.voidReason,
      })),
    };
  }

  /**
   * Take back a dish the kitchen already has. A reason is required, approval
   * per the restaurant's rule, and the station gets a CANCEL ticket. Part of a
   * line can be taken back: the rest stays sent.
   */
  async voidLine(user: AuthenticatedUser, id: string, lineId: string, dto: { quantity?: unknown; reason?: unknown; approvalPin?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const line = check.lines.find((l) => l.id === lineId);
    if (!line) throw new NotFoundException('LINE_NOT_FOUND');
    if (line.state === 'UNSENT') throw new ConflictException('LINE_NOT_SENT');
    if (line.state !== 'SENT') throw new ConflictException('LINE_VOID');
    const n = qty(dto.quantity ?? line.quantity);
    if (!n || n > line.quantity) throw new BadRequestException('BAD_QUANTITY');
    const reason = cleanNote(dto.reason);
    if (!reason || reason.length < 2) throw new BadRequestException('VOID_REASON_REQUIRED');
    const settings = await this.getSettings(tenantId);
    const approverId = await this.approval(user, tenantId, settings, dto.approvalPin);
    const [ctx, names, by, approver] = await Promise.all([
      this.context(tenantId), this.tableNames(tenantId), this.nameOf(user),
      approverId === user.userId ? Promise.resolve(null) : this.userName(tenantId, approverId),
    ]);
    const now = new Date();
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    await this.prisma.$transaction(async (tx) => {
      if (n === line.quantity) {
        const r = await tx.tableCheckLine.updateMany({ where: { id: line.id, tenantId, state: 'SENT' }, data: { state: 'VOID', voidReason: reason, voidByUserId: user.userId, voidApprovedBy: approverId, voidedAt: now } });
        if (r.count === 0) throw new ConflictException('LINE_CHANGED');
      } else {
        const r = await tx.tableCheckLine.updateMany({ where: { id: line.id, tenantId, state: 'SENT', quantity: line.quantity }, data: { quantity: line.quantity - n } });
        if (r.count === 0) throw new ConflictException('LINE_CHANGED');
        await tx.tableCheckLine.create({
          data: {
            tenantId, checkId: check.id, menuItemId: line.menuItemId, name: line.name, unitPriceCents: line.unitPriceCents, quantity: n, note: line.note,
            options: (line.options ?? []) as never, station: line.station, state: 'VOID', batch: line.batch, sentAt: line.sentAt, sentByName: line.sentByName,
            voidReason: reason, voidByUserId: user.userId, voidApprovedBy: approverId, voidedAt: now, createdByUserId: line.createdByUserId,
          },
        });
      }
      if (settings.printVoid && line.station !== NO_PRINT) {
        // rt354: what the table owes now, printed on the cancel slip — the old slip
        // only listed the dish, and at a shop with one printer it read like a bill
        // that still charged for it.
        const after = billOf(Math.max(0, checkTotals(check.lines as LineLike[]).subtotalCents - n * line.unitPriceCents), settings, ymdIn(ctx.tz, now));
        const left = Math.max(0, after.billCents - Math.min(Math.max(0, check.discountCents ?? 0), after.billCents));
        const text = ticketText({
          kind: 'VOID', lang: ctx.lang, stationName: stationName(line.station, settings), tables: label, takeaway: check.tableIds.length === 0,
          checkNumber: check.number, at: clockText(now, ctx.tz, ctx.lang), reason, by, approver, billLeft: moneyText(left, ctx.currency),
          lines: [{ quantity: n, name: line.name, note: line.note, options: chosenOf(line.options).map((o) => o.name), sentAt: line.sentAt ? clockText(line.sentAt, ctx.tz, ctx.lang) : null }],
        });
        await tx.printJob.create({ data: { tenantId, station: line.station, title: `VOID · ${label} · #${check.number}`, text, createdById: user.userId } });
      }
    });
    await this.audit.log({
      tenantId, userId: user.userId, action: 'restaurant.item_voided', resourceType: 'table_check', resourceId: id,
      metadata: { lineId: line.id, name: line.name, quantity: n, amountCents: n * line.unitPriceCents, reason, approvedBy: approverId },
    });
    await this.touchAfterPrebill(tenantId, user, check, `void ${n} x ${line.name}`);
    return this.getCheck(user, id);
  }

  /** The guest check (tạm tính), to the counter printer. Not a receipt. */
  async prebill(user: AuthenticatedUser, id: string, dto: { print?: unknown } = {}) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const totals = checkTotals(check.lines as LineLike[]);
    if (totals.itemCount === 0) throw new BadRequestException('EMPTY_CHECK');
    const [ctx, names, profile, cashier, areas] = await Promise.all([
      this.context(tenantId), this.tableNames(tenantId), this.settings.receiptProfile(tenantId).catch(() => null), this.nameOf(user), this.tableAreas(tenantId),
    ]);
    const now = new Date();
    const count = check.preBillCount + 1;
    const live = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING');
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    const settings = await this.getSettings(tenantId);
    const parts = billOf(totals.subtotalCents, settings, ymdIn(ctx.tz, now));
    const service = parts.serviceCents;
    // rt298: the bill's own discount is on the guest check and in its QR.
    const disc = Math.min(Math.max(0, check.discountCents ?? 0), parts.billCents);
    const bill = parts.billCents - disc;
    const text = prebillText({
      lang: ctx.lang, business: profile?.shop.name ?? '', address: profile?.shop.address, phone: profile?.shop.phone,
      tables: label, takeaway: check.tableIds.length === 0, checkNumber: check.number, count, at: clockText(now, ctx.tz, ctx.lang), cashier,
      guests: check.guests, server: check.serverName, area: areaOf(check.tableIds, areas), openedAt: hmText(check.openedAt, ctx.tz),
      lines: mergeForGuest(live.map((l) => ({ quantity: l.quantity, name: l.name, unitPriceCents: l.unitPriceCents, options: chosenOf(l.options).map((o) => o.name) }))),
      serviceCents: service, servicePercent: settings.serviceChargePercent,
      subtotalCents: totals.subtotalCents, surcharge: parts.surcharge, promo: parts.promo,
      manual: disc > 0 ? { cents: disc, note: check.discountNote ?? null } : null,
      vatPercent: settings.vatPercent, vatIncluded: settings.vatIncluded, vatCents: settings.vatIncluded ? vatInside(bill, settings.vatPercent) : 0,
      payCode: settings.bank ? payCodeOf(check.number) : null,
      payQr: payQrBlock(settings, bill, payCodeOf(check.number), ctx.currency),
      totalCents: bill, money: (c) => moneyText(c, ctx.currency),
    });
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId }, data: { preBilledAt: now, preBillCount: count, changedAfterPrebill: false } });
    if (dto.print !== false) {
      await this.prisma.printJob.create({ data: { tenantId, station: null, title: `${ctx.lang === 'vi' ? 'Tạm tính' : 'Guest check'} · ${label} · #${check.number}`, text, createdById: user.userId } });
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.prebill_printed', resourceType: 'table_check', resourceId: id, metadata: { count, totalCents: totals.subtotalCents, billCents: bill } });
    return { text, check: await this.getCheck(user, id) };
  }

  /**
   * rt298: A DISCOUNT ON THE OPEN BILL, before the guest check is printed.
   *
   * A discount typed only at payment never reached the guest check, so a guest
   * who paid by QR straight from the check paid the full amount, and the till
   * then closed the bill for less: the difference vanished. Given here, the
   * discount is on the guest check and its QR. Needs the "pos.discount" right;
   * 0 takes it off. Given after a guest check was printed, the bill is marked
   * changed (the till asks for a new guest check) and the control block lists it.
   */
  async setDiscount(user: AuthenticatedUser, id: string, dto: { cents?: number; note?: string | null }) {
    const tenantId = this.tenantId(user);
    if (!hasCapability(user.role, user.staffRole, 'pos.discount', user.staffCaps)) throw new ForbiddenException('DISCOUNT_NOT_ALLOWED');
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const cents = Math.max(0, Math.round(Number(dto.cents ?? 0)) || 0);
    const note = typeof dto.note === 'string' ? dto.note.replace(/\s+/g, ' ').trim().slice(0, 60) || null : null;
    const by = cents > 0 ? await this.nameOf(user) : null;
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN' }, data: { discountCents: cents, discountNote: cents > 0 ? note : null, discountBy: by } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_discount', resourceType: 'table_check', resourceId: id, metadata: { fromCents: check.discountCents ?? 0, cents, note } });
    if (cents !== (check.discountCents ?? 0)) {
      await this.touchAfterPrebill(tenantId, user, check, `discount ${cents}`, cents > (check.discountCents ?? 0) ? { lowered: true, name: note ? `Giảm giá (${note})` : 'Giảm giá', quantity: 1, minusCents: cents - (check.discountCents ?? 0) } : {});
    }
    return this.getCheck(user, id);
  }

  /** Print MOVED tickets for a bill's cooking dishes, now under a new name. */
  private async printMoved(tx: Pick<PrismaService, 'printJob'>, tenantId: string, user: AuthenticatedUser, lines: LineLike[], from: string, to: string, number: number, settings: RestaurantSettings, ctx: { lang: Lang; tz: string }, by: string | null) {
    if (!settings.printMove) return;
    const now = new Date();
    for (const station of stationsCooking(lines)) {
      const text = ticketText({
        kind: 'MOVE', lang: ctx.lang, stationName: stationName(station, settings), tables: to, fromTables: from, checkNumber: number,
        server: by, at: clockText(now, ctx.tz, ctx.lang),
        lines: lines.filter((l) => l.state === 'SENT' && l.station === station).map((l) => ({ quantity: l.quantity, name: l.name })),
      });
      await tx.printJob.create({ data: { tenantId, station, title: `MOVE · ${from} → ${to}`, text, createdById: user.userId } });
    }
  }

  /** Move the bill to other (free) tables; stations still cooking are told. */
  async move(user: AuthenticatedUser, id: string, dto: { tableIds?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const to = await this.freeTables(tenantId, dto.tableIds, id);
    const [settings, ctx, names, by] = await Promise.all([this.getSettings(tenantId), this.context(tenantId), this.tableNames(tenantId), this.nameOf(user)]);
    const from = checkLabel(check.tableIds, names, check.number, ctx.lang);
    const toLabel = checkLabel(to, names, check.number, ctx.lang);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN' }, data: { tableIds: to } });
      if (r.count === 0) throw new ConflictException('CHECK_CLOSED');
      await this.printMoved(tx, tenantId, user, check.lines as LineLike[], from, toLabel, check.number, settings, ctx, by);
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_moved', resourceType: 'table_check', resourceId: id, metadata: { from: check.tableIds, to } });
    return this.getCheck(user, id);
  }

  /**
   * Merge another open bill into this one (two tables pushed together, or a
   * party that joined its friends). Its dishes, tables and guests come over;
   * it closes as MERGED. Neither bill may be being paid.
   */
  async merge(user: AuthenticatedUser, id: string, dto: { fromCheckId?: unknown }) {
    const tenantId = this.tenantId(user);
    const fromId = String(dto.fromCheckId ?? '');
    if (!fromId || fromId === id) throw new BadRequestException('MERGE_SAME');
    const [into, from] = await Promise.all([this.loadCheck(tenantId, id), this.loadCheck(tenantId, fromId)]);
    this.assertOpen(into);
    this.assertOpen(from);
    const [settings, ctx, names, by] = await Promise.all([this.getSettings(tenantId), this.context(tenantId), this.tableNames(tenantId), this.nameOf(user)]);
    const tableIds = [...new Set([...into.tableIds, ...from.tableIds])].slice(0, MAX_TABLES * 2);
    const fromLabel = checkLabel(from.tableIds, names, from.number, ctx.lang);
    const toLabel = checkLabel(tableIds, names, into.number, ctx.lang);
    await this.prisma.$transaction(async (tx) => {
      const closed = await tx.tableCheck.updateMany({ where: { id: from.id, tenantId, status: 'OPEN' }, data: { status: 'VOID', closedAt: new Date(), voidReason: 'MERGED', mergedInto: into.id } });
      if (closed.count === 0) throw new ConflictException('CHECK_CLOSED');
      const kept = await tx.tableCheck.updateMany({ where: { id: into.id, tenantId, status: 'OPEN' }, data: { tableIds, guests: Math.min(99, into.guests + from.guests) } });
      if (kept.count === 0) throw new ConflictException('CHECK_CLOSED');
      await tx.tableCheckLine.updateMany({ where: { tenantId, checkId: from.id }, data: { checkId: into.id } });
      await this.printMoved(tx, tenantId, user, from.lines as LineLike[], fromLabel, toLabel, into.number, settings, ctx, by);
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.checks_merged', resourceType: 'table_check', resourceId: into.id, metadata: { from: from.id, fromNumber: from.number } });
    return this.getCheck(user, into.id);
  }

  /**
   * Split some dishes onto a new bill on the same tables (separate payers).
   * Part of a line can move ("1 of the 2 beers"). The new bill is paid on its
   * own; the kitchen is not told — nothing changes for it.
   */
  async split(user: AuthenticatedUser, id: string, dto: { lines?: { lineId?: unknown; quantity?: unknown }[] }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const picks = new Map<string, number>();
    for (const p of Array.isArray(dto.lines) ? dto.lines : []) {
      const line = check.lines.find((l) => l.id === String(p?.lineId ?? ''));
      if (!line) throw new NotFoundException('LINE_NOT_FOUND');
      if (line.state === 'VOID') throw new ConflictException('LINE_VOID');
      if (line.state === 'PENDING') throw new ConflictException('QR_PENDING');
      const n = qty(p?.quantity ?? line.quantity);
      if (!n || n > line.quantity) throw new BadRequestException('BAD_QUANTITY');
      picks.set(line.id, n);
    }
    if (!picks.size) throw new BadRequestException('SPLIT_EMPTY');
    const left = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING').reduce((s, l) => s + l.quantity - (picks.get(l.id) ?? 0), 0);
    if (left <= 0) throw new BadRequestException('SPLIT_ALL');
    const serverName = await this.nameOf(user);
    let newId = '';
    for (let attempt = 0; attempt < 3 && !newId; attempt++) {
      try {
        newId = await this.prisma.$transaction(async (tx) => {
          const still = await tx.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN' }, data: { guests: check.guests } });
          if (still.count === 0) throw new ConflictException('CHECK_CLOSED');
          const created = await tx.tableCheck.create({
            // rt234: a bill split off a printed one stays "printed", so it cannot be voided without a reason.
            data: { tenantId, number: await this.nextNumber(tenantId), tableIds: check.tableIds, guests: 1, serverUserId: user.userId, serverName, note: check.note, splitFrom: check.id, ...(check.preBilledAt ? { preBilledAt: check.preBilledAt, changedAfterPrebill: true } : {}) },
            select: { id: true },
          });
          for (const [lineId, n] of picks) {
            const line = check.lines.find((l) => l.id === lineId)!;
            if (n === line.quantity) {
              const r = await tx.tableCheckLine.updateMany({ where: { id: lineId, tenantId, checkId: id, quantity: line.quantity }, data: { checkId: created.id } });
              if (r.count === 0) throw new ConflictException('LINE_CHANGED');
            } else {
              const r = await tx.tableCheckLine.updateMany({ where: { id: lineId, tenantId, checkId: id, quantity: line.quantity }, data: { quantity: line.quantity - n } });
              if (r.count === 0) throw new ConflictException('LINE_CHANGED');
              await tx.tableCheckLine.create({
                data: {
                  tenantId, checkId: created.id, menuItemId: line.menuItemId, name: line.name, unitPriceCents: line.unitPriceCents, quantity: n, note: line.note,
                  options: (line.options ?? []) as never, station: line.station, state: line.state, batch: line.batch, sentAt: line.sentAt, sentByName: line.sentByName,
                  createdByUserId: line.createdByUserId,
                },
              });
            }
          }
          return created.id;
        });
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002' || attempt === 2) throw e;
      }
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_split', resourceType: 'table_check', resourceId: id, metadata: { newCheckId: newId, lines: [...picks.entries()] } });
    return { from: await this.getCheck(user, id), to: await this.getCheck(user, newId) };
  }

  /** A server says the table wants to pay; the cashier's floor shows it. */
  async requestPay(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId }, data: { payRequestedAt: new Date() } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.pay_requested', resourceType: 'table_check', resourceId: id });
    const [names, ctx] = await Promise.all([this.tableNames(tenantId), this.context(tenantId)]);
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    this.ping(tenantId, ctx.lang === 'vi' ? 'Bàn gọi thanh toán' : 'Table wants to pay', ctx.lang === 'vi' ? `${label} muốn thanh toán.` : `${label} is ready to pay.`);
    return this.getCheck(user, id);
  }

  /**
   * Cancel the whole bill (a table opened by mistake, guests who left). A
   * bill with dishes the kitchen has needs a reason and approval, and each
   * station gets a CANCEL ticket.
   */
  async voidCheck(user: AuthenticatedUser, id: string, dto: { reason?: unknown; approvalPin?: unknown }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const cooking = check.lines.filter((l) => l.state === 'SENT');
    const reason = cleanNote(dto.reason);
    const settings = await this.getSettings(tenantId);
    let approverId: string | null = null;
    // rt234: a printed guest check counts like dishes in the kitchen: reason + approval.
    if (voidNeedsReason(check, cooking.length)) {
      if (!reason || reason.length < 2) throw new BadRequestException('VOID_REASON_REQUIRED');
      // rt301: cancelling a whole bill takes a PIN every time, the owner's own included.
      approverId = await this.approval(user, tenantId, settings, dto.approvalPin, true);
    }
    const printedCents = check.preBilledAt ? await this.lastPrintedCents(tenantId, id) : null;
    const [ctx, names, by] = await Promise.all([this.context(tenantId), this.tableNames(tenantId), this.nameOf(user)]);
    const now = new Date();
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN' }, data: { status: 'VOID', closedAt: now, voidReason: reason } });
      if (r.count === 0) throw new ConflictException('CHECK_CLOSED');
      await tx.tableCheckLine.deleteMany({ where: { tenantId, checkId: id, state: { in: ['UNSENT', 'PENDING'] } } });
      if (cooking.length) {
        await tx.tableCheckLine.updateMany({ where: { tenantId, checkId: id, state: 'SENT' }, data: { state: 'VOID', voidReason: reason, voidByUserId: user.userId, voidApprovedBy: approverId, voidedAt: now } });
        if (settings.printVoid) {
          for (const station of stationsCooking(check.lines as LineLike[])) {
            const text = ticketText({
              kind: 'VOID', lang: ctx.lang, stationName: stationName(station, settings), tables: label, takeaway: check.tableIds.length === 0, checkNumber: check.number,
              at: clockText(now, ctx.tz, ctx.lang), reason, by,
              lines: cooking.filter((l) => l.station === station).map((l) => ({ quantity: l.quantity, name: l.name, note: l.note, options: chosenOf(l.options).map((o) => o.name) })),
            });
            await tx.printJob.create({ data: { tenantId, station, title: `VOID · ${label} · #${check.number}`, text, createdById: user.userId } });
          }
        }
      }
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_voided', resourceType: 'table_check', resourceId: id, metadata: { reason, approvedBy: approverId, sentLines: cooking.length, ...(check.preBilledAt ? { afterPrebill: true, prebillCount: check.preBillCount, printedCents } : {}) } });
    return this.getCheck(user, id);
  }

  /** The owner may name who takes money; everyone else at the till asks for payment instead. */
  private canPay(user: AuthenticatedUser, settings: RestaurantSettings): boolean {
    if (user.role !== UserRole.STAFF) return true;
    return settings.cashierUserIds.length === 0 || settings.cashierUserIds.includes(user.userId);
  }

  /**
   * Pay the bill. The sale is rung up through the till's own checkout, so the
   * shift, tenders, change, the ledger, loyalty and the receipt number work as
   * for any sale. The bill is locked (PAYING) while that runs, so two cashiers
   * cannot take the same table's money twice; a failed payment unlocks it.
   */
  async pay(user: AuthenticatedUser, id: string, dto: {
    tenders?: { method: PaymentMethod; amountCents: number }[]; discountCents?: number; manualDiscountCents?: number;
    overpay?: 'refund_cash';
    customerId?: string; allowUnsent?: boolean; note?: string;
    invoice?: { company?: string; taxCode?: string; address?: string; email?: string } | null;
  }) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const settings = await this.getSettings(tenantId);
    if (!this.canPay(user, settings)) throw new ForbiddenException('PAY_NOT_ALLOWED');
    if (check.lines.some((l) => l.state === 'PENDING')) throw new ConflictException('QR_PENDING');
    const live = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING' && l.quantity > 0);
    if (!live.length) throw new BadRequestException('EMPTY_CHECK');
    if (!dto.allowUnsent && live.some((l) => l.state === 'UNSENT')) throw new ConflictException('UNSENT_LINES');
    const invoice = cleanInvoice(dto.invoice);
    const sent = Array.isArray(dto.tenders) ? dto.tenders.filter((t) => t && Number(t.amountCents) >= 0) : [];
    if (!sent.length) throw new BadRequestException('TENDER_REQUIRED');
    // rt235: what the bank already received for this bill is a bank tender, never cash.
    // rt298: the bill as it will be rung up — the open bill's discount plus what
    // the cashier types now. When the bank already got MORE than that (the guest
    // paid the guest check's QR, then a discount was given), the cashier must
    // choose: give the difference back in cash, or take the discount off.
    const ctx0 = await this.context(tenantId);
    const live0 = check.lines.filter((l) => l.state !== 'VOID' && l.state !== 'PENDING' && l.quantity > 0);
    const parts0 = billOf(live0.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0), settings, ymdIn(ctx0.tz));
    const manual0 = Math.min(Math.max(0, check.discountCents ?? 0) + (Math.max(0, Math.round(Number(dto.manualDiscountCents ?? 0)) || 0)), parts0.billCents);
    const overCents = overpaidCents(check.bankPaidCents ?? 0, parts0.billCents - manual0);
    if (overCents > 0 && dto.overpay !== 'refund_cash') throw new ConflictException('BANK_OVERPAID');
    const folded = foldBankCredit(sent.map((t) => ({ method: String(t.method), amountCents: Math.round(Number(t.amountCents)) })), (check.bankPaidCents ?? 0) - overCents,
      sent.some((t) => String(t.method) === 'TRANSFER') ? 'TRANSFER' : 'VIETQR');
    const tenders = folded.tenders as { method: PaymentMethod; amountCents: number }[];
    if (!tenders.length) throw new BadRequestException('TENDER_REQUIRED');
    if ((dto.manualDiscountCents ?? 0) > 0 && !hasCapability(user.role, user.staffRole, 'pos.discount', user.staffCaps)) {
      throw new ForbiddenException('DISCOUNT_NOT_ALLOWED');
    }
    const customerId = dto.customerId ?? check.customerId ?? undefined;
    if (customerId) {
      const c = await this.prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } });
      if (!c) throw new NotFoundException('CUSTOMER_NOT_FOUND');
    }
    const locked = await this.prisma.tableCheck.updateMany({ where: { id, tenantId, status: 'OPEN' }, data: { status: 'PAYING' } });
    if (locked.count === 0) throw new ConflictException('CHECK_PAYING');
    const [names, ctx] = await Promise.all([this.tableNames(tenantId), this.context(tenantId)]);
    const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
    const subtotal = live.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
    // The same bill the guest check showed: service, the day's surcharge and discount.
    const parts = billOf(subtotal, settings, ymdIn(ctx.tz));
    const service = parts.serviceCents;
    const vi = ctx.lang === 'vi';
    // A discount typed at the till (pos.discount), on top of the day's discount, never below 0.
    // rt298: the open bill's own discount, plus what the cashier typed now.
    const manual = Math.min(Math.max(0, check.discountCents ?? 0) + (Math.max(0, Math.round(Number(dto.manualDiscountCents ?? 0)) || 0)), parts.billCents);
    let order: { id: string; status?: string; orderNumber?: number } | null = null;
    try {
      order = await this.pos.createOrder(user, {
        items: [...live.map((l) => {
          const extra = [...chosenOf(l.options).map((o) => o.name), ...(l.note ? [l.note] : [])].join(', ');
          return {
            kind: OrderItemKind.PRODUCT,
            name: (extra ? `${l.name} (${extra})` : l.name).slice(0, 160),
            unitPriceCents: l.unitPriceCents,
            quantity: l.quantity,
          };
        }), ...(service > 0 ? [{ kind: OrderItemKind.PRODUCT, name: `${vi ? 'Phí phục vụ' : 'Service charge'} ${settings.serviceChargePercent}%`, unitPriceCents: service, quantity: 1 }] : []),
        ...(parts.surcharge ? [{ kind: OrderItemKind.PRODUCT, name: `${parts.surcharge.name} +${parts.surcharge.percent}%`.slice(0, 160), unitPriceCents: parts.surcharge.cents, quantity: 1 }] : [])],
        tenders: tenders.map((t) => ({ method: t.method, amountCents: Math.round(Number(t.amountCents)) })),
        // The day's discount (Settings › price rules) plus what the cashier typed.
        discountCents: (parts.promo?.cents ?? 0) + manual || undefined,
        manualDiscountCents: manual || undefined,
        customerId,
        note: [`${label} · #${check.number}`, check.note, dto.note, invoice ? `HĐ VAT: ${[invoice.company, invoice.taxCode && `MST ${invoice.taxCode}`, invoice.email].filter(Boolean).join(', ')}` : null].filter(Boolean).join(' · ').slice(0, 500),
      } as never) as unknown as { id: string; status?: string; orderNumber?: number };
      if (!order || order.status !== 'PAID') throw new BadRequestException('NOT_PAID');
    } catch (e) {
      await this.prisma.tableCheck.updateMany({ where: { id, tenantId, status: 'PAYING' }, data: { status: 'OPEN' } });
      throw e;
    }
    const closedAt = new Date();
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId, status: 'PAYING' }, data: { status: 'PAID', orderId: order.id, closedAt, ...(invoice ? { invoiceInfo: invoice as never } : {}) } });
    // rt298: the bank got more than the bill: the difference goes back to the guest
    // in cash, out of the drawer, so the drawer and the bank both add up.
    let refund: { cents: number; shift: boolean } | null = null;
    if (overCents > 0) {
      const shift = await this.prisma.cashShift.findFirst({ where: { tenantId, status: 'OPEN' }, select: { id: true } }).catch(() => null) as { id: string } | null;
      const by = await this.nameOf(user);
      if (shift) {
        await this.prisma.cashMovement.create({ data: { tenantId, shiftId: shift.id, kind: 'OUT', amountCents: overCents, reason: `${vi ? 'Trả lại khách chuyển dư · bill' : 'Overpaid transfer given back · bill'} #${check.number}`.slice(0, 200), source: 'overpay', byUserId: user.userId, byName: by } });
      }
      await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.bank_overpaid_refunded', resourceType: 'table_check', resourceId: id, metadata: { orderId: order.id, orderNumber: order.orderNumber, bankPaidCents: check.bankPaidCents, billCents: parts.billCents - manual, amountCents: overCents, shift: !!shift } });
      refund = { cents: overCents, shift: !!shift };
    }
    if (folded.addedCents > 0) {
      await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.bank_tender_folded', resourceType: 'table_check', resourceId: id, metadata: { orderId: order.id, bankCents: folded.addedCents, sent: sent.map((t) => ({ method: t.method, amountCents: t.amountCents })) } });
    }
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_paid', resourceType: 'table_check', resourceId: id, metadata: { orderId: order.id, orderNumber: order.orderNumber, ...(manual ? { manualDiscountCents: manual } : {}), ...(parts.promo ? { promo: parts.promo } : {}), ...(parts.surcharge ? { surcharge: parts.surcharge } : {}) } });
    // rt234: rung up for less than the last guest check the guest was shown.
    if (check.preBilledAt) {
      const printedCents = await this.lastPrintedCents(tenantId, id);
      const short = shortOfPrinted(printedCents, parts.billCents - manual);
      if (short > 0) {
        await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.paid_below_prebill', resourceType: 'table_check', resourceId: id, metadata: { orderId: order.id, orderNumber: order.orderNumber, printedCents, paidCents: parts.billCents - manual, amountCents: short, prebillCount: check.preBillCount, ...(manual ? { manualDiscountCents: manual } : {}) } });
      }
    }
    // rt305: the dishes take their supplies out of the Kho vật tư. Never fails the payment.
    await this.takeSupplies(tenantId, user.userId, live, order, `${vi ? 'Bán' : 'Sold'} · ${vi ? 'Bill' : 'Bill'} #${order.orderNumber ?? check.number} · ${label}`).catch(() => undefined);
    // rt292: what the printed bill says about the table, the people and the control facts.
    // The bill is already paid: a failure here must never fail the payment — the bill then prints without them.
    let slip: SlipFacts | null = null;
    try { slip = await this.slipFacts(tenantId, check, ctx, await this.nameOf(user), closedAt, { manualCents: manual, paidCents: parts.billCents - manual, overpaidCents: overCents }); } catch { slip = null; }
    return { order, slip, refund, check: await this.getCheck(user, id) };
  }

  /** rt305: a paid bill's dishes use their linked supplies; owners hear when one runs low. */
  private async takeSupplies(tenantId: string, userId: string, live: { menuItemId: string | null; quantity: number }[], order: { id: string }, note: string) {
    const ids = [...new Set(live.map((l) => l.menuItemId).filter((x): x is string => !!x))];
    if (!ids.length) return;
    const dishes = await this.prisma.menuItem.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, stockLinks: true } });
    const links = new Map(dishes.map((d) => [d.id, d.stockLinks]));
    const lines = live.filter((l) => l.menuItemId && links.has(l.menuItemId)).map((l) => ({ quantity: l.quantity, links: links.get(l.menuItemId!) }));
    const low = await consumeForSale(this.prisma as never, tenantId, userId, lines, `order:${order.id}`, note);
    if (!low.length || !this.push) return;
    const owners = await this.prisma.user.findMany({ where: { tenantId, isActive: true, role: 'SALON_ADMIN' }, select: { id: true } });
    const ctx = await this.context(tenantId);
    const vi = ctx.lang === 'vi';
    const what = low.map((x) => `${x.name}: ${vi ? 'còn' : ''} ${x.stockQty} ${x.unit}`.replace(/\s+/g, ' ')).join(', ');
    await this.push.sendToTenant(tenantId, {
      title: vi ? '⚠ Vật tư sắp hết' : '⚠ Supplies running low',
      body: `${what} — ${vi ? 'nên đặt thêm' : 'time to reorder'}`.slice(0, 180),
      url: '/salon/inventory', tag: 'supplies-low',
    }, { onlyUserIds: owners.map((o) => o.id) }).catch(() => undefined);
  }

  /**
   * FIX A PAID BILL WITHOUT TYPING IT AGAIN (Nẫu Chill Đêm, 15/11: three bills
   * voided and keyed in again by hand).
   *
   * The sale is voided exactly as Orders › Huỷ bill does it (reason, a
   * manager's PIN when the cashier lacks "refund & void", the same day window,
   * stock and gift cards back) and the table's own check opens again with
   * every dish as it was — sent dishes stay sent, so the kitchen gets nothing
   * new. The cashier changes what was wrong and takes the money again; that
   * makes a new bill number. A table that has new guests by now is not taken
   * over: the check comes back as a takeaway bill instead.
   */
  /**
   * rt352: the table facts of a paid bill, for "In lại" on Đơn hàng — so the
   * reprint is laid out like the bill from the till (table, times, people,
   * the ruled dish table). This restaurant's own bill only; no control block
   * (that is printed once, on liên 2, when the bill is paid).
   */
  async slipForOrder(user: AuthenticatedUser, orderId: string) {
    const tenantId = this.tenantId(user);
    const check = await this.prisma.tableCheck.findFirst({
      where: { tenantId, orderId },
      select: { id: true, number: true, tableIds: true, guests: true, serverName: true, openedAt: true, closedAt: true },
    });
    if (!check) throw new NotFoundException('NOT_A_TABLE_BILL');
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { createdByUserId: true, paidAt: true, createdAt: true } });
    if (!order) throw new NotFoundException('NOT_A_TABLE_BILL');
    const [names, areas, ctx, cashier] = await Promise.all([
      this.tableNames(tenantId), this.tableAreas(tenantId), this.context(tenantId),
      order.createdByUserId
        ? this.prisma.user.findFirst({ where: { id: order.createdByUserId, tenantId }, select: { firstName: true, email: true } }).catch(() => null)
        : Promise.resolve(null),
    ]);
    const closedAt = check.closedAt ?? order.paidAt ?? order.createdAt;
    return {
      table: {
        label: checkLabel(check.tableIds, names, check.number, ctx.lang), area: areaOf(check.tableIds, areas), checkNumber: check.number,
        guests: check.guests || null, openedAt: hmText(check.openedAt, ctx.tz), closedAt: hmText(closedAt, ctx.tz), server: check.serverName,
        cashier: cashier ? ((cashier.firstName ?? '').trim() || (cashier.email ? cashier.email.split('@')[0] : null)) : null,
        date: dmyText(closedAt, ctx.tz), printedAt: hmText(new Date(), ctx.tz),
      },
      payCode: payCodeOf(check.number),
    };
  }

  async reopenPaid(user: AuthenticatedUser, orderId: string, dto: { reason?: string; approvalPin?: string }) {
    const tenantId = this.tenantId(user);
    const reason = String(dto.reason ?? '').trim().slice(0, 120);
    if (reason.length < 2) throw new BadRequestException('REASON_REQUIRED');
    const check = await this.prisma.tableCheck.findFirst({ where: { tenantId, orderId, status: 'PAID' }, select: { id: true, number: true, tableIds: true } });
    if (!check) throw new NotFoundException('NOT_A_TABLE_BILL');
    // Void first: if the PIN, the day window or a part refund says no, nothing on the floor moves.
    await this.pos.voidOrder(user, orderId, { reason, note: `Sửa bill → mở lại bill bàn #${check.number}`, approvalPin: dto.approvalPin });
    const taken = check.tableIds.length
      ? await this.prisma.tableCheck.findFirst({ where: { tenantId, id: { not: check.id }, status: { in: ['OPEN', 'PAYING'] }, tableIds: { hasSome: check.tableIds } }, select: { id: true } })
      : null;
    const reopened = await this.prisma.tableCheck.updateMany({
      where: { id: check.id, tenantId, status: 'PAID', orderId },
      data: { status: 'OPEN', orderId: null, closedAt: null, payRequestedAt: null, ...(taken ? { tableIds: [] } : {}) },
    });
    if (reopened.count === 0) throw new ConflictException('CHECK_CHANGED');
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.check_reopened', resourceType: 'table_check', resourceId: check.id, metadata: { orderId, reason, asTakeaway: !!taken } });
    return { check: await this.getCheck(user, check.id), asTakeaway: !!taken };
  }

  // ------------------------------------------------------------ hold / fire --

  /** Keep an unsent dish back (the mains after the starters), or let it go with the next send. */
  async setHold(user: AuthenticatedUser, id: string, lineId: string, held: boolean) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const line = await this.unsentLine(tenantId, id, lineId);
    await this.prisma.tableCheckLine.updateMany({ where: { id: line.id, tenantId, state: 'UNSENT' }, data: { held } });
    return this.getCheck(user, id);
  }

  // -------------------------------------------------------- kitchen display --

  /**
   * What the kitchen (or one station) is cooking: sent dishes not yet marked
   * ready, one ticket per bill and send round, oldest first, with dishes
   * cancelled in the last 15 minutes struck through so nobody keeps cooking
   * them. Recently finished tickets come back separately.
   */
  async kitchen(user: AuthenticatedUser, station?: string) {
    const tenantId = this.tenantId(user);
    const st = station && /^[A-Z0-9_]{2,20}$/.test(station) ? station : undefined;
    const [checks, names, ctx, settings] = await Promise.all([
      this.prisma.tableCheck.findMany({
        where: { tenantId, status: { in: [...LIVE, 'PAID'] }, openedAt: { gte: new Date(Date.now() - 18 * 3600_000) } },
        include: { lines: { where: { tenantId, state: { in: ['SENT', 'VOID'] }, ...(st ? { station: st } : { station: { not: NO_PRINT } }) }, orderBy: { createdAt: 'asc' } } },
        orderBy: { openedAt: 'asc' },
      }),
      this.tableNames(tenantId),
      this.context(tenantId),
      this.getSettings(tenantId),
    ]);
    const now = Date.now();
    type T = { key: string; checkId: string; number: number; label: string; takeaway: boolean; guests: number; server: string | null; batch: number; sentAt: Date | null; lines: unknown[] };
    const open: T[] = []; const done: (T & { readyAt: Date })[] = [];
    for (const c of checks) {
      const byBatch = new Map<number, typeof c.lines>();
      for (const l of c.lines) {
        if (l.state === 'VOID' && (!l.sentAt || !l.voidedAt || now - l.voidedAt.getTime() > 15 * 60_000)) continue;
        byBatch.set(l.batch ?? 0, [...(byBatch.get(l.batch ?? 0) ?? []), l]);
      }
      for (const [batch, ls] of byBatch) {
        const cooking = ls.filter((l) => l.state === 'SENT' && !l.readyAt);
        const t: T = {
          key: `${c.id}:${batch}`, checkId: c.id, number: c.number, label: checkLabel(c.tableIds, names, c.number, ctx.lang), takeaway: c.tableIds.length === 0,
          guests: c.guests, server: c.serverName, batch, sentAt: ls[0].sentAt,
          lines: ls.map((l) => ({ id: l.id, name: l.name, quantity: l.quantity, note: l.note, options: chosenOf(l.options).map((o) => o.name), station: l.station, state: l.state, readyAt: l.readyAt, voidReason: l.voidReason })),
        };
        if (cooking.length && (c.status === 'OPEN' || c.status === 'PAYING' || c.status === 'PAID')) open.push(t);
        else {
          const last = ls.filter((l) => l.readyAt).map((l) => l.readyAt!.getTime()).sort((a, b) => b - a)[0];
          if (last && now - last < 30 * 60_000) done.push({ ...t, readyAt: new Date(last) });
        }
      }
    }
    open.sort((a, b) => (a.sentAt?.getTime() ?? 0) - (b.sentAt?.getTime() ?? 0));
    done.sort((a, b) => b.readyAt.getTime() - a.readyAt.getTime());
    return { stations: settings.stations, warnMinutes: 15, tickets: open, done: done.slice(0, 20) };
  }

  /** The kitchen marks dishes ready (or takes the mark back). Only this restaurant's sent dishes. */
  async markReady(user: AuthenticatedUser, lineIds: unknown, ready = true) {
    const tenantId = this.tenantId(user);
    const ids = (Array.isArray(lineIds) ? lineIds : []).map((x) => String(x)).filter((x) => /^[A-Za-z0-9_-]{2,64}$/.test(x)).slice(0, 100);
    if (!ids.length) throw new BadRequestException('LINE_REQUIRED');
    const r = await this.prisma.tableCheckLine.updateMany({ where: { tenantId, id: { in: ids }, state: 'SENT' }, data: { readyAt: ready ? new Date() : null } });
    return { updated: r.count };
  }

  // --------------------------------------------------------- QR at the table --

  /** Every active table's QR token (made on first use). Owner only. */
  async qrCodes(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const tables = await this.prisma.restaurantTable.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true, area: true, qrToken: true } });
    for (const t of tables) {
      if (!t.qrToken) {
        t.qrToken = randomBytes(12).toString('base64url');
        await this.prisma.restaurantTable.updateMany({ where: { id: t.id, tenantId }, data: { qrToken: t.qrToken } });
      }
    }
    return tables.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((t) => ({ id: t.id, name: t.name, area: t.area, token: t.qrToken }));
  }

  /** A new QR for one table: the old printed code stops working at once. */
  async resetQr(user: AuthenticatedUser, tableId: string) {
    const tenantId = this.tenantId(user);
    const token = randomBytes(12).toString('base64url');
    const r = await this.prisma.restaurantTable.updateMany({ where: { id: tableId, tenantId }, data: { qrToken: token } });
    if (r.count === 0) throw new NotFoundException('TABLE_NOT_FOUND');
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.qr_reset', resourceType: 'restaurant_table', resourceId: tableId });
    return { id: tableId, token };
  }

  /** The table behind a printed QR, its restaurant's rules, and the actor that stands for the guest. */
  private async tableByToken(token: string) {
    if (!/^[A-Za-z0-9_-]{12,40}$/.test(String(token ?? ''))) throw new NotFoundException('TABLE_NOT_FOUND');
    const table = await this.prisma.restaurantTable.findFirst({ where: { qrToken: token, isActive: true }, select: { id: true, name: true, tenantId: true } });
    if (!table) throw new NotFoundException('TABLE_NOT_FOUND');
    const settings = await this.getSettings(table.tenantId);
    if (settings.qrOrdering === 'off') throw new ForbiddenException('QR_OFF');
    const guest = { userId: null, email: '', role: UserRole.SALON_ADMIN, tenantId: table.tenantId } as unknown as AuthenticatedUser;
    return { table, settings, guest, tenantId: table.tenantId };
  }

  private openCheckOn(tenantId: string, tableId: string) {
    return this.prisma.tableCheck.findFirst({ where: { tenantId, status: 'OPEN', tableIds: { has: tableId } }, orderBy: { openedAt: 'desc' }, select: { id: true, number: true } });
  }

  /** The restaurant behind a table QR — for the guest's live stream (nothing else leaves here). */
  async guestStreamTenant(token: string): Promise<string> {
    return (await this.tableByToken(token)).tenantId;
  }

  /**
   * A short fingerprint of what THIS table's guest screen shows that can
   * change while they look at it: each dish's state (waiting / cooking /
   * ready) and how many dishes are sold out. The guest's stream sends a
   * nudge only when it changes — a restaurant's other tables never make
   * this phone refetch.
   */
  async guestStamp(token: string): Promise<string> {
    const { table, tenantId } = await this.tableByToken(token);
    const [open, soldOut] = await Promise.all([
      this.openCheckOn(tenantId, table.id),
      this.prisma.menuItem.count({ where: { tenantId, isActive: true, soldOutAt: { not: null } } }),
    ]);
    const lines = open ? await this.prisma.tableCheckLine.findMany({ where: { tenantId, checkId: open.id }, select: { id: true, state: true, quantity: true, readyAt: true }, orderBy: { createdAt: 'asc' } }) : [];
    return [open?.id ?? '-', soldOut, ...lines.map((l) => `${l.id.slice(-6)}${l.state[0]}${l.quantity}${l.readyAt ? 'r' : ''}`)].join('|');
  }

  /** What a guest sees after scanning: the restaurant, the table, the menu, and what this table has ordered. */
  async guestMenu(token: string) {
    const { table, settings, tenantId } = await this.tableByToken(token);
    const [tenant, raw, ctx, open, order] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, branding: true } }),
      this.prisma.menuItem.findMany({ where: { tenantId, isActive: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }] }),
      this.context(tenantId),
      this.openCheckOn(tenantId, table.id),
      this.categoryOrder(tenantId),
    ]);
    const items = orderByCategories(raw, allCategories(order, raw.map((m) => m.category)));
    const lines = open ? await this.prisma.tableCheckLine.findMany({ where: { tenantId, checkId: open.id, state: { not: 'VOID' } }, select: { name: true, quantity: true, state: true, unitPriceCents: true, readyAt: true }, orderBy: { createdAt: 'asc' } }) : [];
    const now = new Date();
    return {
      restaurant: tenant?.name ?? '', table: table.name, currency: ctx.currency, lang: ctx.lang, mode: settings.qrOrdering,
      // The restaurant's own colour and logo on the guest's phone (white-label), never Lumio's.
      ...guestBrand(tenant?.branding),
      menu: items.map((m) => ({
        id: m.id, name: m.name, category: m.category, priceCents: salePrice(m), ...(onSale(m) ? { origPriceCents: m.priceCents } : {}), imageUrl: m.imageUrl, description: m.description,
        options: cleanOptionGroups(m.options), soldOut: soldOutNow(m.soldOutAt, settings.soldOutReset, ctx.tz, now),
      })),
      ordered: lines.map((l) => ({ name: l.name, quantity: l.quantity, status: l.state === 'PENDING' ? 'waiting' : l.readyAt ? 'ready' : l.state === 'SENT' ? 'cooking' : 'ordered' })),
      totalCents: lines.filter((l) => l.state !== 'PENDING').reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0),
    };
  }

  /**
   * A guest orders from the table QR. Names and prices come from the menu,
   * never from the request; sold-out dishes are skipped and said so. With
   * staff confirmation (the default) the dishes wait on the bill as PENDING;
   * with "auto" they go straight to the kitchen.
   */
  async guestOrder(token: string, dto: { lines?: unknown; note?: unknown }) {
    const { table, settings, guest, tenantId } = await this.tableByToken(token);
    const wanted = cleanGuestOrder(dto.lines);
    if (!wanted.length) throw new BadRequestException('EMPTY_ORDER');
    let open = await this.openCheckOn(tenantId, table.id);
    if (!open) {
      for (let attempt = 0; attempt < 3 && !open; attempt++) {
        try {
          open = await this.prisma.tableCheck.create({
            data: { tenantId, number: await this.nextNumber(tenantId), tableIds: [table.id], guests: 1, serverName: 'QR' },
            select: { id: true, number: true },
          });
        } catch (e) {
          if ((e as { code?: string }).code !== 'P2002' || attempt === 2) throw e;
        }
      }
    }
    const waiting = await this.prisma.tableCheckLine.count({ where: { tenantId, checkId: open!.id, state: 'PENDING' } });
    if (waiting + wanted.length > 60) throw new ConflictException('QR_TOO_MANY');
    const ctx = await this.context(tenantId);
    const ids = [...new Set(wanted.map((w) => w.menuItemId))];
    const items = await this.prisma.menuItem.findMany({ where: { tenantId, id: { in: ids }, isActive: true } });
    const byId = new Map(items.map((m) => [m.id, m]));
    const state = settings.qrOrdering === 'auto' ? 'UNSENT' : 'PENDING';
    const skipped: string[] = [];
    let added = 0;
    for (const w of wanted) {
      const item = byId.get(w.menuItemId);
      if (!item) continue;
      if (soldOutNow(item.soldOutAt, settings.soldOutReset, ctx.tz)) { skipped.push(item.name); continue; }
      let picked: ReturnType<typeof pickOptions>;
      try { picked = pickOptions(cleanOptionGroups(item.options), w.options); } catch (e) { throw new BadRequestException((e as Error).message); }
      await this.prisma.tableCheckLine.create({
        data: {
          tenantId, checkId: open!.id, menuItemId: item.id, name: item.name, unitPriceCents: salePrice(item) + picked.extraCents, quantity: w.quantity,
          note: w.note, options: picked.chosen as never, station: stationFor(item.category, settings, item.name), state, source: 'QR',
        },
      });
      added += w.quantity;
    }
    if (!added) throw new ConflictException(skipped.length ? 'SOLD_OUT' : 'EMPTY_ORDER');
    await this.audit.log({ tenantId, action: 'restaurant.qr_order', resourceType: 'table_check', resourceId: open!.id, metadata: { table: table.name, items: added, skipped } });
    if (state === 'UNSENT') await this.send(guest, open!.id).catch(() => undefined);
    this.ping(tenantId, ctx.lang === 'vi' ? 'Khách gọi món qua QR' : 'QR order', ctx.lang === 'vi'
      ? `Bàn ${table.name}: ${added} món${state === 'PENDING' ? ' · chờ xác nhận' : ''}`
      : `Table ${table.name}: ${added} items${state === 'PENDING' ? ' · waiting for you' : ''}`);
    return { ok: true, added, skipped, waitingForStaff: state === 'PENDING' };
  }

  /** A guest taps "call staff" / "the bill" on the table page. */
  async guestCall(token: string, reason: unknown) {
    const { table, tenantId } = await this.tableByToken(token);
    const why: CallReason = (CALL_REASONS as readonly string[]).includes(String(reason)) ? (String(reason) as CallReason) : 'staff';
    const open = await this.openCheckOn(tenantId, table.id);
    if (open) {
      await this.prisma.tableCheck.updateMany({ where: { id: open.id, tenantId }, data: { callReason: why, callAt: new Date(), ...(why === 'bill' ? { payRequestedAt: new Date() } : {}) } });
    }
    const ctx = await this.context(tenantId);
    const words: Record<CallReason, [string, string]> = { staff: ['gọi nhân viên', 'needs a server'], bill: ['muốn thanh toán', 'wants the bill'], water: ['xin thêm nước', 'wants water'], cutlery: ['xin thêm chén đũa', 'wants cutlery'] };
    this.ping(tenantId, ctx.lang === 'vi' ? `Bàn ${table.name}` : `Table ${table.name}`, ctx.lang === 'vi' ? `Khách ${words[why][0]}.` : `Guest ${words[why][1]}.`);
    await this.audit.log({ tenantId, action: 'restaurant.guest_call', resourceType: 'restaurant_table', resourceId: table.id, metadata: { reason: why } });
    return { ok: true };
  }

  /** Staff saw the call. */
  async clearCall(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    await this.loadCheck(tenantId, id);
    await this.prisma.tableCheck.updateMany({ where: { id, tenantId }, data: { callReason: null, callAt: null } });
    return this.getCheck(user, id);
  }

  /** Accept the guests' QR dishes onto the bill (and, usually, straight to the kitchen). */
  async acceptQr(user: AuthenticatedUser, id: string, sendNow = true) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const r = await this.prisma.tableCheckLine.updateMany({ where: { tenantId, checkId: id, state: 'PENDING' }, data: { state: 'UNSENT', createdByUserId: user.userId } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.qr_accepted', resourceType: 'table_check', resourceId: id, metadata: { lines: r.count } });
    if (sendNow && r.count) return (await this.send(user, id)).check;
    return this.getCheck(user, id);
  }

  /** Turn the guests' QR dishes down (a prank, a double tap). */
  async rejectQr(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const check = await this.loadCheck(tenantId, id);
    this.assertOpen(check);
    const r = await this.prisma.tableCheckLine.deleteMany({ where: { tenantId, checkId: id, state: 'PENDING' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.qr_rejected', resourceType: 'table_check', resourceId: id, metadata: { lines: r.count } });
    return this.getCheck(user, id);
  }

  // ------------------------------------------------------------ the bank feed --

  /** Is a bank feed set up (never the secret)? Owner only. */
  async bankFeed(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: BANK_FEED_KEY } } }).catch(() => null);
    const v = (row?.value ?? {}) as { hookId?: string; provider?: string; secretHash?: string; lastAt?: string };
    return { configured: !!(v.hookId && v.secretHash), provider: v.provider ?? null, hookId: v.hookId ?? null, lastAt: v.lastAt ?? null };
  }

  /**
   * Set up (or rotate) the bank feed: a webhook address for this restaurant
   * and a fresh secret, shown once. The owner pastes both into SePay (API
   * key) or Casso (secure token). Only a hash of the secret is kept.
   */
  async setupBankFeed(user: AuthenticatedUser, provider: unknown) {
    const tenantId = this.tenantId(user);
    const p = provider === 'casso' ? 'casso' : 'sepay';
    const current = await this.bankFeed(user);
    const hookId = current.hookId ?? randomBytes(12).toString('base64url');
    const secret = randomBytes(18).toString('base64url');
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: BANK_FEED_KEY } },
      update: { value: { hookId, provider: p, secretHash: sha(secret) } },
      create: { tenantId, key: BANK_FEED_KEY, value: { hookId, provider: p, secretHash: sha(secret) } },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'restaurant.bank_feed_set', resourceType: 'tenant', resourceId: tenantId, metadata: { provider: p } });
    return { provider: p, hookId, secret, path: `/public/bank-feed/${hookId}` };
  }

  /**
   * Money arriving on the restaurant's bank account (SePay / Casso webhook).
   * A transfer whose description carries a bill code (LM57) is recorded on
   * that open bill; the cashier's screen sees it and closes the bill in one
   * tap. Each bank transaction counts once. Nothing here closes a bill or
   * touches another restaurant: the hook id names the restaurant, and the
   * secret proves the caller is its bank feed.
   */
  async bankWebhook(hookId: string, headers: Record<string, unknown>, body: unknown) {
    if (!/^[A-Za-z0-9_-]{12,40}$/.test(String(hookId ?? ''))) throw new NotFoundException('HOOK_NOT_FOUND');
    const row = await this.prisma.setting.findFirst({ where: { key: BANK_FEED_KEY, value: { path: ['hookId'], equals: hookId } } as never });
    if (!row) throw new NotFoundException('HOOK_NOT_FOUND');
    const tenantId = row.tenantId;
    const v = (row.value ?? {}) as { provider?: string; secretHash?: string };
    const auth = String(headers['authorization'] ?? '').replace(/^Apikey\s+/i, '').trim();
    const token = String(headers['secure-token'] ?? headers['x-secure-token'] ?? '').trim();
    const given = v.provider === 'casso' ? token || auth : auth || token;
    const a = Buffer.from(sha(given || '-')); const b = Buffer.from(v.secretHash ?? '');
    if (!v.secretHash || a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('BAD_SECRET');
    const ctx = await this.context(tenantId);
    const names = await this.tableNames(tenantId);
    let matched = 0;
    for (const credit of bankCredits(body)) {
      try {
        await this.prisma.paymentWebhookEvent.create({ data: { tenantId, provider: `bankfeed:${v.provider ?? 'sepay'}`, externalEventId: `${tenantId}:${credit.id}`, type: 'credit', payload: credit as never } });
      } catch (e) {
        if ((e as { code?: string }).code === 'P2002') continue; // this transaction was already counted
        throw e;
      }
      // A deposit QR sent in the chat (messenger/chat-pay): its code "LB482913" in the note.
      const chatCode = payCodeInText(credit.description);
      if (chatCode) {
        if (await this.creditChatDeposit(tenantId, chatCode, credit, ctx.lang, ctx.currency)) matched++;
        continue;
      }
      const number = payCodeIn(credit.description);
      if (number == null) continue;
      const check = await this.prisma.tableCheck.findFirst({ where: { tenantId, number, status: { in: LIVE } }, select: { id: true, number: true, tableIds: true } });
      if (!check) continue;
      await this.prisma.tableCheck.updateMany({ where: { id: check.id, tenantId }, data: { bankPaidCents: { increment: credit.amount }, bankPaidAt: new Date(), bankRef: credit.id.slice(0, 80) } });
      matched++;
      const label = checkLabel(check.tableIds, names, check.number, ctx.lang);
      this.ping(tenantId, ctx.lang === 'vi' ? 'Đã nhận chuyển khoản' : 'Bank transfer received', `${label}: ${moneyText(credit.amount, ctx.currency)}`);
      await this.audit.log({ tenantId, action: 'restaurant.bank_credit', resourceType: 'table_check', resourceId: check.id, metadata: { amount: credit.amount, ref: credit.id } });
    }
    await this.prisma.setting.updateMany({ where: { id: row.id, tenantId }, data: { value: { ...(row.value as object), lastAt: new Date().toISOString() } as never } });
    return { success: true, matched };
  }

  /**
   * Money for a chat deposit QR: noted on THIS salon's request (paid / short),
   * the owner's phone told, the Inbox shows it beside the conversation. It
   * does not mark the booking paid — a person confirms that.
   */
  private async creditChatDeposit(tenantId: string, code: string, credit: { id: string; amount: number }, lang: string, currency: string): Promise<boolean> {
    const row = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: CHAT_PAY_KEY } } }).catch(() => null);
    const { list, hit } = applyBankCredit(cleanPayRequests(row?.value), code, credit.amount, credit.id.slice(0, 80), new Date().toISOString());
    if (!hit) return false;
    const value = list as never;
    await this.prisma.setting.upsert({ where: { tenantId_key: { tenantId, key: CHAT_PAY_KEY } }, create: { tenantId, key: CHAT_PAY_KEY, value }, update: { value } });
    const vi = lang === 'vi';
    this.ping(tenantId, vi ? 'Đã nhận tiền cọc qua chat' : 'Chat deposit received', `${code}: ${moneyText(credit.amount, currency)}${hit.status === 'partial' ? (vi ? ' (chưa đủ)' : ' (short)') : ''}`);
    await this.audit.log({ tenantId, action: 'messenger.pay_bank_credit', resourceType: 'messenger', resourceId: hit.threadId, metadata: { code, amount: credit.amount, ref: credit.id, status: hit.status } });
    return true;
  }

  /** Print jobs that did not come out, so the till can say so and reprint. */
  async failedPrints(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const since = new Date(Date.now() - 12 * 3600_000);
    return this.prisma.printJob.findMany({
      where: { tenantId, createdAt: { gte: since }, status: PrintJobStatus.FAILED },
      select: { id: true, title: true, station: true, error: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: 20,
    });
  }

  /** Put a failed ticket back in the queue. */
  async reprint(user: AuthenticatedUser, jobId: string) {
    const tenantId = this.tenantId(user);
    const r = await this.prisma.printJob.updateMany({ where: { id: jobId, tenantId }, data: { status: PrintJobStatus.PENDING, error: null } });
    if (r.count === 0) throw new NotFoundException('PRINT_NOT_FOUND');
    return { ok: true };
  }
}

/** What a guest asked to be on their VAT invoice, made safe. Nothing filled = no invoice. */
export function cleanInvoice(raw: unknown): { company: string; taxCode: string; address: string; email: string } | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const t = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const out = { company: t(o.company, 160), taxCode: t(o.taxCode, 20).replace(/[^0-9-]/g, ''), address: t(o.address, 240), email: t(o.email, 160) };
  return out.company || out.taxCode ? out : null;
}

/**
 * The colour and logo a guest's phone shows: the restaurant's accent when it
 * is a plain hex colour (anything else falls back to the page's own), and a
 * hosted https / site-relative logo only. Pure.
 */
export function guestBrand(branding: unknown): { accent: string | null; logoUrl: string | null } {
  const b = (branding && typeof branding === 'object' ? branding : {}) as { accentColor?: unknown; logoUrl?: unknown };
  const accent = typeof b.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(b.accentColor.trim()) ? b.accentColor.trim() : null;
  const raw = typeof b.logoUrl === 'string' ? b.logoUrl.trim() : '';
  // A hosted logo, or one the owner uploaded (stored inline as an image data URL, size-capped).
  const logo = /^(https:\/\/|\/)[^\s"'<>]+$/i.test(raw) || (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(raw) && raw.length <= 400_000) ? raw : null;
  return { accent, logoUrl: logo };
}

/**
 * The VietQR printed under the total of a guest check: the exact amount and
 * the bill code, so the guest scans, the bank app fills everything in, and
 * the bank feed can match the transfer. Đồng only; off when the owner says so.
 */
export function payQrBlock(settings: Pick<RestaurantSettings, 'bank' | 'printPayQr'>, amountCents: number, code: string, currency: string | null | undefined): { line: string; bank: string; name: string; code: string } | null {
  if (!settings.bank || settings.printPayQr === false || String(currency ?? '').toUpperCase() !== 'VND' || amountCents <= 0) return null;
  const payload = vietQrPayload(settings.bank, amountCents, code);
  if (!payload) return null;
  return { line: qrLine(payload), bank: `${bankLabel(settings.bank.bin)} · ${settings.bank.accountNo}`, name: settings.bank.accountName, code };
}

/**
 * The guest reads one line per dish: the same dish ordered in two rounds
 * (same options, same price) is added up rather than printed twice.
 */
export function mergeForGuest(lines: { quantity: number; name: string; unitPriceCents: number; options: string[] }[]): { quantity: number; name: string; amountCents: number; options: string[] }[] {
  const out = new Map<string, { quantity: number; name: string; unitPriceCents: number; options: string[] }>();
  for (const l of lines) {
    const k = `${l.name}|${l.options.join(',')}|${l.unitPriceCents}`;
    const cur = out.get(k);
    if (cur) cur.quantity += l.quantity; else out.set(k, { ...l });
  }
  return [...out.values()].map((l) => ({ quantity: l.quantity, name: l.name, amountCents: l.quantity * l.unitPriceCents, options: l.options }));
}
