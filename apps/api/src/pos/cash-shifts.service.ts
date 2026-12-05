import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { bucketFor } from './payment-methods';
import { DEFAULT_CATEGORIES } from '../finance/finance-calc';
import { ensureFinanceSetup, type SetupDb } from '../finance/finance-setup';
import { dayKeyTz } from '../common/salon-time';
import { UserRole } from '@prisma/client';
import { cleanAlerts, varianceMatters } from '../restaurant/night-alerts';
import { cleanStaffCaps, hasCapability } from '../auth/capabilities';

const FOOD_TRADES = new Set(['RESTAURANT', 'CAFE', 'BAKERY', 'BUBBLE_TEA', 'FAST_FOOD']);

/**
 * Cashier shifts — "ca thu ngân".
 *
 * A till is opened with a counted float, every sale rung up while it is open
 * carries the shift id, cash put in or taken out is logged with a reason, and
 * at close the cashier counts the drawer against what the system expects:
 *
 *     expected = opening float + cash tendered − change given + cash in − cash out
 *
 * The close freezes a summary on the row. Printed hand-over sheets are read
 * from that snapshot, so a sale voided next week does not silently rewrite
 * what the cashier signed for last night.
 *
 * One open shift per salon (tenant) at a time. Branches are separate tenants,
 * so a chain gets one drawer per shop, which is how the money actually sits.
 */

export type MovementKind = 'IN' | 'OUT';

export interface ShiftSummary {
  orders: number;
  revenueCents: number;
  tipsCents: number;
  byMethod: { cashCents: number; cardCents: number; otherCents: number; giftCardCents: number };
  byTender: Record<string, number>;
  changeCents: number;
  cashInCents: number;
  cashOutCents: number;
  expectedCashCents: number;
  movements: { id: string; kind: MovementKind; amountCents: number; reason: string | null; byName: string | null; at: string; categoryId?: string | null; source?: string }[];
  /** Restaurants: bills still open on tables (their money is not in this shift yet). */
  openChecks?: { count: number; totalCents: number; labels: string[] };
  /** Restaurants: dishes taken back after the kitchen had them, during this shift. */
  voidedItems?: { count: number; totalCents: number; list: { name: string; quantity: number; amountCents: number; reason: string | null; at: string }[] };
  /** Bills voided during this shift (after or before payment). */
  voidedBills?: { count: number; totalCents: number };
  /** Paid bills discounted by `pct`% or more. */
  bigDiscounts?: { count: number; pct: number };
  /** Paid bills with a transfer / QR / wallet tender, and how many. */
  otherBills?: number;
  /** Restaurants with the bank feed connected: money the bank matched to this shift's bills. */
  bank?: { connected: boolean; matchedCents: number };
}

type ShiftRow = {
  id: string; tenantId: string; status: string;
  openedByUserId: string | null; openedByName: string | null; openedAt: Date; openingCents: number; openNote: string | null;
  closedByUserId: string | null; closedByName: string | null; closedAt: Date | null;
  expectedCashCents: number | null; countedCents: number | null; varianceCents: number | null; closeNote: string | null;
  summary: ShiftSummary | null;
};

const MAX_CENTS = 100_000_000_00; // a hundred million in the salon's currency — a typo guard, not a business rule

@Injectable()
export class CashShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  // The generated client on some machines predates these tables; the loose
  // handle keeps the build green there and costs nothing on Render, where the
  // client is regenerated on every deploy.
  private get db() { return this.prisma as unknown as Record<string, any>; }

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  private async nameOf(user: AuthenticatedUser): Promise<string | null> {
    const u = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { firstName: true, lastName: true, email: true } }).catch(() => null);
    if (!u) return null;
    return [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || null;
  }

  private cents(v: unknown, what: string): number {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0 || n > MAX_CENTS) throw new BadRequestException(`${what}: số tiền không hợp lệ.`);
    return n;
  }

  /** The salon's open shift, or null. Used by checkout to tag the sale. */
  async openShiftId(tenantId: string): Promise<string | null> {
    const row = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' }, select: { id: true } }) as { id: string } | null;
    return row?.id ?? null;
  }

  /** Live totals for a shift — sales tagged with it (paid only) plus its cash movements. */
  async summarize(tenantId: string, shift: { id: string; openingCents: number }): Promise<ShiftSummary> {
    type OrderLite = { id?: string; totalCents: number; tipCents: number; changeCents: number | null; giftCardAppliedCents: number | null; subtotalCents?: number; discountCents?: number; tenders: { method: string; amountCents: number }[] };
    type MoveRow = { id: string; kind: MovementKind; amountCents: number; reason: string | null; byName: string | null; createdAt: Date; categoryId?: string | null; source?: string | null };
    const [orders, moves] = await Promise.all([
      this.db.order.findMany({
        // 'PAID' only: a voided or refunded sale put no money in the drawer.
        where: { tenantId, status: 'PAID', shiftId: shift.id },
        select: { id: true, totalCents: true, tipCents: true, changeCents: true, giftCardAppliedCents: true, subtotalCents: true, discountCents: true, tenders: { select: { method: true, amountCents: true } } },
      }) as Promise<OrderLite[]>,
      this.db.cashMovement.findMany({ where: { tenantId, shiftId: shift.id }, orderBy: { createdAt: 'asc' } }) as Promise<MoveRow[]>,
    ]);
    const byMethod = { cashCents: 0, cardCents: 0, otherCents: 0, giftCardCents: 0 };
    const byTender: Record<string, number> = {};
    let revenue = 0, tips = 0, change = 0;
    for (const o of orders) {
      revenue += o.totalCents;
      tips += o.tipCents;
      byMethod.giftCardCents += o.giftCardAppliedCents ?? 0;
      let cashHere = false;
      for (const t of o.tenders ?? []) {
        const b = bucketFor(t.method);
        if (b === 'cash') { byMethod.cashCents += t.amountCents; cashHere = true; }
        else if (b === 'card') byMethod.cardCents += t.amountCents;
        else byMethod.otherCents += t.amountCents;
        byTender[t.method] = (byTender[t.method] ?? 0) + t.amountCents;
      }
      // Change only ever leaves the drawer when cash came in on that bill.
      if (cashHere) change += o.changeCents ?? 0;
    }
    let cashIn = 0, cashOut = 0;
    for (const m of moves) { if (m.kind === 'IN') cashIn += m.amountCents; else cashOut += m.amountCents; }
    const expected = shift.openingCents + byMethod.cashCents - change + cashIn - cashOut;
    const restaurant = await this.restaurantPart(tenantId, shift as { id: string; openedAt?: Date; closedAt?: Date | null });
    const extra = await this.moneyChecks(tenantId, shift.id, orders);
    return {
      ...restaurant,
      ...extra,
      orders: orders.length,
      revenueCents: revenue,
      tipsCents: tips,
      byMethod,
      byTender,
      changeCents: change,
      cashInCents: cashIn,
      cashOutCents: cashOut,
      expectedCashCents: expected,
      movements: moves.map((m: MoveRow) => ({ id: m.id, kind: m.kind, amountCents: m.amountCents, reason: m.reason, byName: m.byName, at: m.createdAt.toISOString(), categoryId: m.categoryId ?? null, ...(m.source ? { source: m.source } : {}) })),
    };
  }

  /**
   * The money checks the shift-close screen shows (19/11/2026, mockup "Đóng
   * ca có đếm két"): bills voided in this shift, big discounts, how many bills
   * were paid by transfer / QR, and — when the restaurant connected its bank
   * feed — what the bank actually received for this shift's bills. Any
   * failure reads as "nothing to say", never as a broken close.
   */
  private async moneyChecks(tenantId: string, shiftId: string, paid: { id?: string; subtotalCents?: number; discountCents?: number; tenders: { method: string; amountCents: number }[] }[]) {
    try {
      const out: Pick<ShiftSummary, 'voidedBills' | 'bigDiscounts' | 'otherBills' | 'bank'> = {};
      const orderDb = this.db as unknown as { order: { findMany: (a: unknown) => Promise<{ totalCents: number }[]> } };
      const voided = await Promise.resolve().then(() => orderDb.order.findMany({ where: { tenantId, status: 'VOID', shiftId }, select: { totalCents: true } })).catch(() => [] as { totalCents: number }[]);
      if (voided.length) out.voidedBills = { count: voided.length, totalCents: voided.reduce((s, o) => s + (o.totalCents ?? 0), 0) };
      const alerts = await Promise.resolve().then(() => this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'restaurant.alerts' } } })).catch(() => null);
      const pct = cleanAlerts(alerts?.value ?? {}).discountPct;
      const big = paid.filter((o) => (o.discountCents ?? 0) > 0 && (o.subtotalCents ?? 0) > 0 && (o.discountCents as number) * 100 >= (o.subtotalCents as number) * pct).length;
      if (big) out.bigDiscounts = { count: big, pct };
      out.otherBills = paid.filter((o) => (o.tenders ?? []).some((t) => bucketFor(t.method) === 'other' && t.amountCents > 0)).length;
      const feed = await Promise.resolve().then(() => this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'restaurant_bank_feed' } } })).catch(() => null);
      if (feed) {
        const ids = paid.map((o) => o.id).filter((x): x is string => !!x);
        const db = this.db as unknown as { tableCheck?: { findMany: (a: unknown) => Promise<{ bankPaidCents: number }[]> } };
        const rows = ids.length && db.tableCheck ? await db.tableCheck.findMany({ where: { tenantId, orderId: { in: ids } }, select: { bankPaidCents: true } }).catch(() => []) : [];
        out.bank = { connected: true, matchedCents: rows.reduce((s, r) => s + (r.bankPaidCents ?? 0), 0) };
      }
      return out;
    } catch {
      return {};
    }
  }

  /**
   * What a restaurant's shift close must also say: tables still running (not
   * in this drawer yet) and dishes cancelled after the kitchen had them. A
   * salon has neither and gets nothing extra; any failure reads as nothing.
   */
  private async restaurantPart(tenantId: string, shift: { id: string; openedAt?: Date; closedAt?: Date | null }) {
    try {
      if (!shift.openedAt) {
        const row = await this.db.cashShift.findFirst({ where: { id: shift.id, tenantId }, select: { openedAt: true, closedAt: true } }) as { openedAt: Date; closedAt: Date | null } | null;
        if (!row) return {};
        shift = { ...shift, openedAt: row.openedAt, closedAt: row.closedAt };
      }
      const openedAt = shift.openedAt as Date;
      const db = this.db as unknown as {
        tableCheck: { findMany: (a: unknown) => Promise<{ number: number; tableIds: string[]; lines: { quantity: number; unitPriceCents: number; state: string }[] }[]> };
        tableCheckLine: { findMany: (a: unknown) => Promise<{ name: string; quantity: number; unitPriceCents: number; voidReason: string | null; voidedAt: Date | null }[]> };
        restaurantTable: { findMany: (a: unknown) => Promise<{ id: string; name: string }[]> };
      };
      if (!db.tableCheck || !db.tableCheckLine) return {};
      const [open, voided] = await Promise.all([
        db.tableCheck.findMany({ where: { tenantId, status: { in: ['OPEN', 'PAYING'] } }, select: { number: true, tableIds: true, lines: { where: { tenantId }, select: { quantity: true, unitPriceCents: true, state: true } } } }),
        db.tableCheckLine.findMany({
          where: { tenantId, state: 'VOID', voidedAt: { gte: openedAt, ...(shift.closedAt ? { lte: shift.closedAt } : {}) }, NOT: { voidReason: 'MERGED' } },
          select: { name: true, quantity: true, unitPriceCents: true, voidReason: true, voidedAt: true }, orderBy: { voidedAt: 'asc' }, take: 5000,
        }),
      ]);
      if (!open.length && !voided.length) return {};
      const names = open.length && db.restaurantTable ? new Map((await db.restaurantTable.findMany({ where: { tenantId }, select: { id: true, name: true } })).map((t) => [t.id, t.name])) : new Map<string, string>();
      return {
        openChecks: {
          count: open.length,
          totalCents: open.reduce((s, c) => s + c.lines.filter((l) => l.state !== 'VOID').reduce((a, l) => a + l.quantity * l.unitPriceCents, 0), 0),
          labels: open.slice(0, 20).map((c) => (c.tableIds.length ? c.tableIds.map((id) => names.get(id) ?? '?').join('+') : `#${c.number}`)),
        },
        voidedItems: {
          count: voided.reduce((s, l) => s + l.quantity, 0),
          totalCents: voided.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0),
          list: voided.slice(0, 50).map((l) => ({ name: l.name, quantity: l.quantity, amountCents: l.quantity * l.unitPriceCents, reason: l.voidReason, at: (l.voidedAt ?? new Date()).toISOString() })),
        },
      };
    } catch {
      return {};
    }
  }

  private view(s: ShiftRow) {
    return {
      id: s.id, status: s.status,
      openedByName: s.openedByName, openedAt: s.openedAt.toISOString(), openingCents: s.openingCents, openNote: s.openNote,
      closedByName: s.closedByName, closedAt: s.closedAt ? s.closedAt.toISOString() : null,
      expectedCashCents: s.expectedCashCents, countedCents: s.countedCents, varianceCents: s.varianceCents, closeNote: s.closeNote,
    };
  }

  /** What the till shows: the open shift with live totals, or nothing — plus whether a shift is required to sell. */
  async current(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const pos = await this.settings.getPosSettings(tenantId);
    const requireShift = Boolean((pos as { requireShift?: boolean }).requireShift);
    const s = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' } }) as ShiftRow | null;
    if (!s) return { requireShift, shift: null, summary: null };
    const rules = await this.closeRules(tenantId);
    return {
      requireShift, shift: this.view(s), summary: await this.summarize(tenantId, s),
      closeRules: { witness: rules.witness, noteFromCents: rules.noteFromCents },
    };
  }

  /**
   * The owner's rules for closing a shift (Thông báo › restaurant.alerts,
   * 19/11/2026): a second person's PIN, and a written reason when the drawer
   * is off by more than the limit. Food businesses get the reason rule by
   * default; other salons only once they saved the settings.
   */
  private async closeRules(tenantId: string): Promise<{ witness: boolean; noteFromCents: number | null }> {
    const [row, industry] = await Promise.all([
      Promise.resolve().then(() => this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'restaurant.alerts' } } })).catch(() => null),
      Promise.resolve().then(() => this.settings.getIndustry(tenantId)).catch(() => ''),
    ]);
    if (!row && !FOOD_TRADES.has(String(industry))) return { witness: false, noteFromCents: null };
    const a = cleanAlerts(row?.value ?? {});
    return { witness: a.witnessOnClose, noteFromCents: a.varianceCents };
  }

  /**
   * The person who checked the drawer: an owner or a manager of THIS salon,
   * not the one closing, by their own approval PIN (the default 0000 does not
   * count — a witness must have set a real PIN).
   */
  private async witnessFor(tenantId: string, pin: unknown, closerId: string): Promise<{ id: string; name: string }> {
    const clean = String(pin ?? '').trim();
    if (!clean) throw new BadRequestException('WITNESS_PIN_REQUIRED: cần PIN của chủ hoặc quản lý kiểm két.');
    const people = await this.prisma.user.findMany({
      where: { tenantId, isActive: true, id: { not: closerId }, approvalPinHash: { not: null } } as never,
      select: { id: true, role: true, firstName: true, email: true, approvalPinHash: true } as never,
    }) as unknown as { id: string; role: string; firstName: string | null; email: string; approvalPinHash: string }[];
    const cards = people.length
      ? await this.prisma.staffMember.findMany({ where: { tenantId, userId: { in: people.map((p) => p.id) } }, select: { userId: true, staffRole: true, permissions: true } as never }) as unknown as { userId: string; staffRole: string | null; permissions: unknown }[]
      : [];
    const { verifySecret } = await import('../auth/password.util');
    for (const p of people) {
      const sm = cards.find((c) => c.userId === p.id);
      const may = p.role === 'SALON_ADMIN' || (p.role === 'STAFF' && hasCapability(UserRole.STAFF, (sm?.staffRole ?? null) as never, 'pos.void', cleanStaffCaps(sm?.permissions) ?? undefined));
      if (may && await verifySecret(clean, p.approvalPinHash)) return { id: p.id, name: (p.firstName ?? '').trim() || p.email.split('@')[0] };
    }
    throw new BadRequestException('WITNESS_PIN_WRONG: PIN không đúng, hoặc là PIN của chính người đóng ca.');
  }

  async open(user: AuthenticatedUser, dto: { openingCents?: number; note?: string }) {
    const tenantId = this.tenantId(user);
    const opening = this.cents(dto.openingCents ?? 0, 'Tiền đầu ca');
    const existing = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' }, select: { id: true, openedByName: true } }) as { id: string; openedByName: string | null } | null;
    if (existing) throw new BadRequestException(`Đang có ca mở${existing.openedByName ? ` (${existing.openedByName})` : ''} — chốt ca đó trước.`);
    const name = await this.nameOf(user);
    const s = await this.db.cashShift.create({
      data: { tenantId, status: 'OPEN', openedByUserId: user.userId, openedByName: name, openingCents: opening, openNote: (dto.note ?? '').toString().trim().slice(0, 300) || null },
    }) as ShiftRow;
    await this.audit.log({ tenantId, userId: user.userId, action: 'pos.shift_opened', resourceType: 'cash_shift', resourceId: s.id, metadata: { openingCents: opening } });
    return { shift: this.view(s), summary: await this.summarize(tenantId, s) };
  }

  /**
   * What drawer money can be for (Thu & Chi categories), for the till's
   * picker. The cashier needs no access to the books to say "laundry".
   */
  async drawerCategories(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true, market: true } as never }).catch(() => null) as { timezone?: string; market?: string } | null;
    await ensureFinanceSetup(this.db as unknown as SetupDb, tenantId, String(t?.market ?? '').toUpperCase() === 'VN', dayKeyTz(new Date(), t?.timezone || 'UTC'));
    const rows = await this.db.cashCategory.findMany({ where: { tenantId, hidden: false }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] }) as { id: string; direction: string; group: string; name: string; systemKey: string | null }[];
    const system = new Set(DEFAULT_CATEGORIES.filter((c) => c.system).map((c) => c.key));
    return rows.filter((c) => !c.systemKey || !system.has(c.systemKey)).map((c) => ({ id: c.id, direction: c.direction, group: c.group, name: c.name, systemKey: c.systemKey }));
  }

  async addMovement(user: AuthenticatedUser, dto: { kind?: string; amountCents?: number; reason?: string; categoryId?: string }) {
    const tenantId = this.tenantId(user);
    const s = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' } }) as ShiftRow | null;
    if (!s) throw new BadRequestException('Chưa vào ca — vào ca trước khi ghi thu/chi.');
    const kind: MovementKind = dto.kind === 'OUT' ? 'OUT' : dto.kind === 'IN' ? 'IN' : (() => { throw new BadRequestException('Loại phải là IN hoặc OUT.'); })();
    const amount = this.cents(dto.amountCents, 'Số tiền');
    if (amount === 0) throw new BadRequestException('Số tiền phải lớn hơn 0.');
    // What it was for: a category of THIS salon, the right way round.
    let categoryId: string | null = null;
    let catName = '';
    if (dto.categoryId) {
      const c = await this.db.cashCategory.findFirst({ where: { id: String(dto.categoryId), tenantId } }) as { id: string; direction: string; name: string; systemKey: string | null } | null;
      const system = new Set(DEFAULT_CATEGORIES.filter((d) => d.system).map((d) => d.key));
      if (!c || c.direction !== kind || (c.systemKey && system.has(c.systemKey))) throw new BadRequestException('Loại thu/chi không hợp lệ.');
      categoryId = c.id; catName = c.name;
    }
    const reason = ((dto.reason ?? '').toString().trim() || catName).slice(0, 200);
    if (!reason) throw new BadRequestException('Ghi lý do thu/chi.');
    const name = await this.nameOf(user);
    const m = await this.db.cashMovement.create({ data: { tenantId, shiftId: s.id, kind, amountCents: amount, reason, categoryId, byUserId: user.userId, byName: name } });
    await this.audit.log({ tenantId, userId: user.userId, action: kind === 'IN' ? 'pos.cash_in' : 'pos.cash_out', resourceType: 'cash_shift', resourceId: s.id, metadata: { amountCents: amount, reason, categoryId, movementId: m.id } });
    return { shift: this.view(s), summary: await this.summarize(tenantId, s) };
  }

  /**
   * rt303 — the opening float was typed wrong (840 for 840.000). While the
   * shift is open the owner or a manager fixes it with their PIN (typed every
   * time, the owner's 0000 included). Logged old → new with the reason; the
   * drawer's "should hold" follows the new figure.
   */
  async updateOpening(user: AuthenticatedUser, dto: { openingCents?: number; reason?: string; approvalPin?: string }) {
    const tenantId = this.tenantId(user);
    const s = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' } }) as ShiftRow | null;
    if (!s) throw new BadRequestException('Không có ca nào đang mở.');
    const opening = this.cents(dto.openingCents ?? -1, 'Tiền đầu ca');
    const reason = String(dto.reason ?? '').trim().slice(0, 200);
    if (!reason) throw new BadRequestException('Ghi lý do sửa tiền đầu ca.');
    const { approvalPinCheck } = await import('./pos.service');
    const approvedBy = await approvalPinCheck(this.prisma, user, tenantId, dto.approvalPin, { always: true });
    const before = s.openingCents;
    if (opening !== before) {
      await this.db.cashShift.updateMany({ where: { id: s.id, tenantId, status: 'OPEN' }, data: { openingCents: opening } });
      await this.audit.log({ tenantId, userId: user.userId, action: 'pos.shift_opening_updated', resourceType: 'cash_shift', resourceId: s.id, metadata: { fromCents: before, toCents: opening, reason, approvedByUserId: approvedBy } });
    }
    const fresh = { ...s, openingCents: opening };
    return { shift: this.view(fresh), summary: await this.summarize(tenantId, fresh) };
  }

  /**
   * rt300 — fix a drawer in/out while the shift is still open: amount, kind,
   * reason, category. Lines the till wrote itself (a refund, a bank overpay
   * given back) follow a payment record and are not edited here. Every change
   * is logged old → new; the close report counts the new figures.
   */
  async updateMovement(user: AuthenticatedUser, id: string, dto: { kind?: string; amountCents?: number; reason?: string; categoryId?: string | null }) {
    const tenantId = this.tenantId(user);
    const m = await this.db.cashMovement.findFirst({ where: { id, tenantId }, include: { shift: true } }) as
      ({ id: string; shiftId: string; kind: string; amountCents: number; reason: string | null; categoryId: string | null; source: string | null; shift: ShiftRow } | null);
    if (!m) throw new NotFoundException('Không thấy khoản thu/chi này.');
    if (m.shift.status !== 'OPEN') throw new BadRequestException('Ca đã chốt — không sửa được nữa.');
    if (m.source) throw new BadRequestException('Khoản này do hệ thống ghi theo thanh toán — không sửa tay được.');
    const kind: MovementKind = dto.kind === undefined ? (m.kind === 'OUT' ? 'OUT' : 'IN')
      : dto.kind === 'OUT' ? 'OUT' : dto.kind === 'IN' ? 'IN' : (() => { throw new BadRequestException('Loại phải là IN hoặc OUT.'); })();
    const amount = dto.amountCents === undefined ? m.amountCents : this.cents(dto.amountCents, 'Số tiền');
    if (amount === 0) throw new BadRequestException('Số tiền phải lớn hơn 0.');
    let categoryId: string | null = dto.categoryId === undefined ? m.categoryId : null;
    let catName = '';
    if (dto.categoryId) {
      const c = await this.db.cashCategory.findFirst({ where: { id: String(dto.categoryId), tenantId } }) as { id: string; direction: string; name: string; systemKey: string | null } | null;
      const system = new Set(DEFAULT_CATEGORIES.filter((d) => d.system).map((d) => d.key));
      if (!c || c.direction !== kind || (c.systemKey && system.has(c.systemKey))) throw new BadRequestException('Loại thu/chi không hợp lệ.');
      categoryId = c.id; catName = c.name;
    } else if (categoryId && kind !== m.kind) {
      // Flipped Thu ↔ Chi: the old category was for the other way round.
      categoryId = null;
    }
    const reason = ((dto.reason === undefined ? m.reason ?? '' : dto.reason ?? '').toString().trim() || catName).slice(0, 200);
    if (!reason) throw new BadRequestException('Ghi lý do thu/chi.');
    const before = { kind: m.kind, amountCents: m.amountCents, reason: m.reason, categoryId: m.categoryId };
    const after = { kind, amountCents: amount, reason, categoryId };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(after) as (keyof typeof after)[]) if (before[k] !== after[k]) changes[k] = { from: before[k], to: after[k] };
    if (Object.keys(changes).length) {
      await this.db.cashMovement.update({ where: { id: m.id }, data: after });
      await this.audit.log({ tenantId, userId: user.userId, action: 'pos.cash_movement_updated', resourceType: 'cash_shift', resourceId: m.shiftId, metadata: { movementId: m.id, changes } as never });
    }
    return { shift: this.view(m.shift), summary: await this.summarize(tenantId, m.shift) };
  }

  async removeMovement(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const m = await this.db.cashMovement.findFirst({ where: { id, tenantId }, include: { shift: true } }) as ({ id: string; shiftId: string; shift: ShiftRow } | null);
    if (!m) throw new NotFoundException('Không thấy khoản thu/chi này.');
    if (m.shift.status !== 'OPEN') throw new BadRequestException('Ca đã chốt — không sửa được nữa.');
    await this.db.cashMovement.delete({ where: { id: m.id } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'pos.cash_movement_removed', resourceType: 'cash_shift', resourceId: m.shiftId, metadata: { movementId: m.id } });
    return { shift: this.view(m.shift), summary: await this.summarize(tenantId, m.shift) };
  }

  async close(user: AuthenticatedUser, dto: { countedCents?: number; note?: string; witnessPin?: string }) {
    const tenantId = this.tenantId(user);
    const s = await this.db.cashShift.findFirst({ where: { tenantId, status: 'OPEN' } }) as ShiftRow | null;
    if (!s) throw new BadRequestException('Không có ca nào đang mở.');
    const counted = this.cents(dto.countedCents, 'Tiền đếm được');
    const summary = await this.summarize(tenantId, s);
    const note = (dto.note ?? '').toString().trim().slice(0, 500);
    const rules = await this.closeRules(tenantId);
    if (rules.noteFromCents !== null && varianceMatters(counted - summary.expectedCashCents, rules.noteFromCents) && !note) {
      throw new BadRequestException('NOTE_REQUIRED: két lệch — ghi lý do chênh lệch trước khi đóng ca.');
    }
    const witness = rules.witness ? await this.witnessFor(tenantId, dto.witnessPin, user.userId) : null;
    if (witness) (summary as unknown as { witnessName?: string }).witnessName = witness.name;
    const name = await this.nameOf(user);
    const closed = await this.db.cashShift.update({
      where: { id: s.id },
      data: {
        status: 'CLOSED', closedByUserId: user.userId, closedByName: name, closedAt: new Date(),
        expectedCashCents: summary.expectedCashCents, countedCents: counted, varianceCents: counted - summary.expectedCashCents,
        closeNote: note || null,
        summary: summary as unknown as object,
      },
    }) as ShiftRow;
    await this.audit.log({ tenantId, userId: user.userId, action: 'pos.shift_closed', resourceType: 'cash_shift', resourceId: s.id, metadata: { expectedCashCents: summary.expectedCashCents, countedCents: counted, varianceCents: counted - summary.expectedCashCents, ...(witness ? { witnessUserId: witness.id } : {}), ...(note ? { note } : {}) } });
    return { shift: this.view(closed), summary };
  }

  /** Past shifts, newest first. */
  async list(user: AuthenticatedUser, fromStr?: string, toStr?: string, take = 60) {
    const tenantId = this.tenantId(user);
    const from = fromStr ? new Date(fromStr) : new Date(Date.now() - 60 * 86400000);
    const to = toStr ? new Date(toStr) : new Date(Date.now() + 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('Khoảng ngày không hợp lệ.');
    const rows = await this.db.cashShift.findMany({
      where: { tenantId, openedAt: { gte: from, lte: to } },
      orderBy: { openedAt: 'desc' },
      take: Math.min(200, Math.max(1, take)),
    }) as ShiftRow[];
    return rows.map((s) => ({
      ...this.view(s),
      orders: s.summary?.orders ?? null,
      revenueCents: s.summary?.revenueCents ?? null,
      cashCents: s.summary?.byMethod?.cashCents ?? null,
    }));
  }

  /** One shift with its summary — frozen if closed, live if still open. */
  async detail(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const s = await this.db.cashShift.findFirst({ where: { id, tenantId } }) as ShiftRow | null;
    if (!s) throw new NotFoundException('Không thấy ca này.');
    const summary = s.status === 'CLOSED' && s.summary ? s.summary : await this.summarize(tenantId, s);
    return { shift: this.view(s), summary };
  }
}
