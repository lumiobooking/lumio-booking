import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { PaymentStatus, PaymentType, Prisma } from '@prisma/client';
import { samePersonOf } from '../common/same-person';
import { cardIsTheirs } from '../customer-account/customer-account';
import { PrismaService } from '../prisma/prisma.service';
import { addDaysToKey, startOfDayTz } from '../common/salon-time';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { PaymentOrchestrator } from '../payments-hub/payment-orchestrator.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { IssueGiftCardDto, AdjustGiftCardDto, UpdateGiftCardDto } from './dto/gift-card.dto';
import { GIFT_THEME_KEY, cleanGiftTheme } from './gift-card-theme';
import { cleanGiftMessage, giftPage, isShareToken, newShareToken } from './gift-share';
import { publicWebBase } from '../common/public-url.util';
import { GIFT_SALE_KEY, PENDING, cleanSale, giftSaleOf, valueFor } from './gift-shop';
import { loadPromos, salonDay } from '../promotions/promo-read';
import { cardBonus } from '../promotions/promo-run';
import { ForbiddenException } from '@nestjs/common';

/**
 * Gift cards belong to exactly one tenant; codes are unique within the tenant.
 * Every query is scoped by tenantId so one salon can never see, redeem or void
 * another salon's cards. Balance changes always write a GiftCardTransaction so
 * there is a full audit trail.
 *
 * Revenue model (cash-basis, no double-counting):
 *  - Selling a card records a PAID Payment (provider pos-cash/card/transfer) →
 *    counted in dashboard/chain revenue at sale time.
 *  - Redeeming a card at the POS is NOT new revenue (handled in PosService: the
 *    Payment mirror excludes the gift-card-applied portion).
 */
/**
 * Which cards the salon's list shows: every card of THIS salon except an
 * online order not paid yet (rt546 — that is not a card).
 *
 * rt616: the first version of this said `NOT: { note: { startsWith: PENDING } }`.
 * In SQL that is `NOT (note LIKE '…%')`, which is NULL — not true — for a card
 * with NO note, so every card without a note (nearly all of them: the note is
 * optional) vanished from the list on 21/12/2026. The cards and their money
 * were never touched; they simply were not listed. A card with no note is
 * named here in so many words. Pure.
 */
export function listWhere(tenantId: string, status?: string): Prisma.GiftCardWhereInput {
  const where: Prisma.GiftCardWhereInput = { tenantId, OR: [{ note: null }, { NOT: { note: { startsWith: PENDING } } }] };
  if (status === 'ACTIVE' || status === 'REDEEMED' || status === 'VOID') where.status = status;
  return where;
}

@Injectable()
export class GiftCardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Optional() private readonly hub?: PaymentOrchestrator,
  ) {}

  /** rt563: can the salon take an online payment (Helcim…)? Without one the shop page stays closed. */
  private async paymentReady(tenantId: string): Promise<boolean> {
    if (!this.hub) return false;
    return !!(await this.hub.onlineProviderFor(tenantId).catch(() => null));
  }

  /**
   * "Expires 2026-12-31" means THROUGH that day at the salon. Parsing the bare
   * date as UTC midnight refused cards a whole day early at the till.
   */
  private async expiryOf(tenantId: string, raw: string): Promise<Date> {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
      return new Date(startOfDayTz(addDaysToKey(raw, 1), t?.timezone || 'UTC').getTime() - 1);
    }
    return new Date(raw);
  }

  private tenantId(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  private normalize(code: string): string {
    return code.trim().toUpperCase();
  }

  // Unambiguous alphabet (no 0/O/1/I) so codes are easy to read off a card.
  private randomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 8; i++) s += alphabet[randomInt(alphabet.length)];
    return `GC${s}`;
  }

  private async uniqueCode(tenantId: string): Promise<string> {
    for (let i = 0; i < 8; i++) {
      const code = this.randomCode();
      const exists = await this.prisma.giftCard.findFirst({ where: { tenantId, code }, select: { id: true } });
      if (!exists) return code;
    }
    throw new BadRequestException('Could not generate a unique code, please try again');
  }

  list(user: AuthenticatedUser, status?: string) {
    const tenantId = this.tenantId(user);
    const where = listWhere(tenantId, status);
    return this.prisma.giftCard.findMany({ where, orderBy: { createdAt: 'desc' } });
  }

  /** Look up a card by code (balance check / before redeeming). Tenant-scoped. */
  async lookup(user: AuthenticatedUser, code: string) {
    const tenantId = this.tenantId(user);
    const card = await this.prisma.giftCard.findFirst({
      where: { tenantId, code: this.normalize(code) },
    });
    if (!card) throw new NotFoundException('Gift card not found');
    return card;
  }

  /** Issue (sell) a gift card. Records the sale as revenue unless recordSale=false. */
  /**
   * rt465 — the cards one client holds here (made out to any phone or email of
   * the same person), for the till: pick one instead of typing its code.
   */
  async forCustomer(user: AuthenticatedUser, customerId: string) {
    const tenantId = this.tenantId(user);
    const p = await samePersonOf(this.prisma as never, tenantId, customerId);
    if (!p) throw new NotFoundException('Customer not found');
    const now = new Date();
    const cards = await this.prisma.giftCard.findMany({
      where: { tenantId, status: 'ACTIVE', balanceCents: { gt: 0 }, recipientContact: { not: null } },
      select: { code: true, balanceCents: true, initialCents: true, currency: true, expiresAt: true, recipientContact: true },
      take: 2000,
    });
    return cards
      .filter((g) => p.byId.some((r) => cardIsTheirs(g.recipientContact, r.phone ?? null, r.email ?? null)))
      .filter((g) => !g.expiresAt || g.expiresAt > now)
      .map(({ recipientContact: _rc, ...g }) => g);
  }

  /** The extra a card sold today carries, in percent; 0 = the programme is off. A dated promotion raises it for its days, the better of the two. */
  private async deskBonus(tenantId: string): Promise<number> {
    const row = await (this.prisma as any).setting.findUnique({ where: { tenantId_key: { tenantId, key: GIFT_SALE_KEY } } }).catch(() => null); const sale = cleanSale(row?.value ?? {});
    if (!sale.enabled) return 0;
    const promos = await loadPromos(this.prisma as never, tenantId).catch(() => null); const extra = promos?.runs.some((r) => r.status === 'running' && r.kind === 'card') ? cardBonus(promos, await salonDay(this.prisma as never, tenantId, new Date())) : 0;
    return Math.max(sale.bonusPercent, extra);
  }

  async issue(user: AuthenticatedUser, dto: IssueGiftCardDto) {
    const tenantId = this.tenantId(user);
    const amount = Math.round(dto.amountCents);
    if (amount <= 0) throw new BadRequestException('Amount must be greater than 0');

    let code = dto.code ? this.normalize(dto.code) : '';
    if (code) {
      const exists = await this.prisma.giftCard.findFirst({ where: { tenantId, code }, select: { id: true } });
      if (exists) throw new ConflictException('A gift card with this code already exists');
    } else {
      code = await this.uniqueCode(tenantId);
    }

    const rules = await this.settings.getBookingRules(tenantId);
    const currency = rules.currency || 'USD';
    const recordSale = dto.recordSale !== false;
    const method = dto.paymentMethod;
    // rt753: the gift card programme runs at the desk too: what is paid is the sale, what the card holds is that plus the extra
    const bonus = dto.withBonus === true && recordSale ? await this.deskBonus(tenantId) : 0; const worth = valueFor(amount, bonus);
    const provider = method === 'CASH' ? 'pos-cash' : method === 'CARD' ? 'pos-card' : 'pos-transfer';

    const card = await this.prisma.$transaction(async (tx) => {
      const c = await tx.giftCard.create({
        data: {
          tenantId,
          code,
          initialCents: worth,
          balanceCents: worth,
          currency,
          purchaserName: dto.purchaserName?.trim() || null,
          recipientName: dto.recipientName?.trim() || null,
          recipientContact: dto.recipientContact?.trim() || null,
          note: dto.note?.trim() || null,
          expiresAt: dto.expiresAt ? await this.expiryOf(tenantId, dto.expiresAt) : null,
          createdByUserId: user.userId,
          // rt532: the giver's words and the recipient's page.
          giftMessage: cleanGiftMessage(dto.giftMessage),
          shareToken: newShareToken(),
        } as never,
      });
      await tx.giftCardTransaction.create({
        data: { tenantId, giftCardId: c.id, kind: 'ISSUE', amountCents: worth, createdByUserId: user.userId },
      });
      if (recordSale) {
        // Mirror into the Payment ledger so the sale shows in dashboard revenue.
        await tx.payment.create({
          data: {
            tenantId,
            amountCents: amount,
            currency,
            type: PaymentType.PAY_LATER,
            status: PaymentStatus.PAID,
            provider,
            providerReference: `giftcard:${c.id}`,
            paidAt: new Date(),
          },
        });
      }
      return c;
    });

    await this.audit.log({
      tenantId,
      userId: user.userId,
      action: 'giftcard.issued',
      resourceType: 'gift_card',
      resourceId: card.id,
      metadata: { code, amountCents: amount, recordSale, ...(worth !== amount ? { valueCents: worth, bonusPercent: bonus } : {}) },
    });
    return card;
  }

  /** Cancel a card: zeroes the balance, marks VOID. Does not refund money taken. */
  async void(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const card = await this.prisma.giftCard.findFirst({ where: { id, tenantId } });
    if (!card) throw new NotFoundException('Gift card not found');
    if (card.status === 'VOID') return card;

    await this.prisma.$transaction(async (tx) => {
      await tx.giftCard.updateMany({ where: { id, tenantId }, data: { status: 'VOID', balanceCents: 0 } });
      if (card.balanceCents !== 0) {
        await tx.giftCardTransaction.create({
          data: { tenantId, giftCardId: id, kind: 'VOID', amountCents: -card.balanceCents, createdByUserId: user.userId },
        });
      }
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'giftcard.voided', resourceType: 'gift_card', resourceId: id });
    return this.prisma.giftCard.findFirst({ where: { id, tenantId } });
  }

  /** Manual top-up / correction. */
  async adjust(user: AuthenticatedUser, id: string, dto: AdjustGiftCardDto) {
    const tenantId = this.tenantId(user);
    const card = await this.prisma.giftCard.findFirst({ where: { id, tenantId } });
    if (!card) throw new NotFoundException('Gift card not found');
    if (card.status === 'VOID') throw new BadRequestException('Cannot adjust a voided card');
    const delta = Math.round(dto.amountCents);
    if (!delta) throw new BadRequestException('Enter a non-zero amount');
    const newBalance = card.balanceCents + delta;
    if (newBalance < 0) throw new BadRequestException('Adjustment would make the balance negative');

    await this.prisma.$transaction(async (tx) => {
      await tx.giftCard.updateMany({
        where: { id, tenantId },
        data: { balanceCents: newBalance, status: newBalance <= 0 ? 'REDEEMED' : 'ACTIVE' },
      });
      await tx.giftCardTransaction.create({
        data: { tenantId, giftCardId: id, kind: 'ADJUST', amountCents: delta, createdByUserId: user.userId, note: dto.reason?.trim().slice(0, 200) || null },
      });
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'giftcard.adjusted', resourceType: 'gift_card', resourceId: id, metadata: { delta, reason: dto.reason?.trim() || null, fromCents: card.balanceCents, toCents: newBalance } });
    return this.prisma.giftCard.findFirst({ where: { id, tenantId } });
  }

  /**
   * rt300: correct a card's details — its code (a typo, a pre-printed number),
   * who bought it, who it is for, how to reach them, the note, the expiry. The
   * balance never changes here (that is adjust(), with a reason). A code must
   * stay unique in the salon. Every change is logged, old → new.
   */
  async update(user: AuthenticatedUser, id: string, dto: UpdateGiftCardDto) {
    const tenantId = this.tenantId(user);
    const card = await this.prisma.giftCard.findFirst({ where: { id, tenantId } });
    if (!card) throw new NotFoundException('Gift card not found');
    const text = (v: string | null | undefined, max: number) => (v == null ? null : v.replace(/\s+/g, ' ').trim().slice(0, max) || null);
    const data: Record<string, unknown> = {};
    if (dto.code !== undefined) {
      const code = this.normalize(String(dto.code ?? ''));
      if (!code) throw new BadRequestException('A gift card needs a code');
      if (code !== card.code) {
        const taken = await this.prisma.giftCard.findFirst({ where: { tenantId, code, id: { not: id } }, select: { id: true } });
        if (taken) throw new ConflictException('GIFT_CODE_TAKEN');
        data.code = code;
      }
    }
    if (dto.purchaserName !== undefined) data.purchaserName = text(dto.purchaserName, 120);
    if (dto.recipientName !== undefined) data.recipientName = text(dto.recipientName, 120);
    if (dto.recipientContact !== undefined) data.recipientContact = text(dto.recipientContact, 160);
    if (dto.note !== undefined) data.note = text(dto.note, 300);
    if (dto.giftMessage !== undefined) data.giftMessage = cleanGiftMessage(dto.giftMessage);
    if (dto.expiresAt !== undefined) {
      const raw = String(dto.expiresAt ?? '').trim();
      if (!raw) data.expiresAt = null;
      else {
        const d = await this.expiryOf(tenantId, raw);
        if (isNaN(d.getTime())) throw new BadRequestException('Invalid expiry date');
        data.expiresAt = d;
      }
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(data)) {
      const was = (card as Record<string, unknown>)[k];
      const same = was instanceof Date && v instanceof Date ? was.getTime() === v.getTime() : was === v;
      if (!same) changes[k] = { from: was instanceof Date ? was.toISOString() : was ?? null, to: v instanceof Date ? v.toISOString() : v ?? null };
      else delete data[k];
    }
    if (!Object.keys(data).length) return card;
    await this.prisma.giftCard.updateMany({ where: { id, tenantId }, data: data as Prisma.GiftCardUpdateManyMutationInput });
    await this.audit.log({ tenantId, userId: user.userId, action: 'giftcard.updated', resourceType: 'gift_card', resourceId: id, metadata: { changes } as never });
    return this.prisma.giftCard.findFirst({ where: { id, tenantId } });
  }

  /** rt300: a card's history — sold, used (which order), adjusted (why, by whom), voided. */
  async history(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const card = await this.prisma.giftCard.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!card) throw new NotFoundException('Gift card not found');
    const rows = await this.prisma.giftCardTransaction.findMany({ where: { tenantId, giftCardId: id }, orderBy: { createdAt: 'asc' }, take: 200 });
    const userIds = [...new Set(rows.map((r) => r.createdByUserId).filter((x): x is string => !!x))];
    const orderIds = [...new Set(rows.map((r) => r.orderId).filter((x): x is string => !!x))];
    const [users, orders] = await Promise.all([
      userIds.length ? this.prisma.user.findMany({ where: { id: { in: userIds }, tenantId }, select: { id: true, firstName: true, email: true } }).catch(() => []) : [],
      orderIds.length ? this.prisma.order.findMany({ where: { id: { in: orderIds }, tenantId }, select: { id: true, orderNumber: true } }).catch(() => []) : [],
    ]);
    const who = new Map((users as { id: string; firstName: string | null; email: string | null }[]).map((u) => [u.id, (u.firstName ?? '').trim() || (u.email ?? '').split('@')[0] || null]));
    const num = new Map((orders as { id: string; orderNumber: number }[]).map((o) => [o.id, o.orderNumber]));
    return rows.map((r) => ({ at: r.createdAt, kind: r.kind, amountCents: r.amountCents, note: r.note ?? null, by: r.createdByUserId ? who.get(r.createdByUserId) ?? null : null, orderNumber: r.orderId ? num.get(r.orderId) ?? null : null }));
  }

  /**
   * Read a card's redeemable balance (tenant-scoped) BEFORE an order is built, so
   * the POS can compute how much to apply. Returns 0 if not usable.
   */
  async redeemableBalance(tenantId: string, code: string): Promise<{ id: string; applicable: number; balanceCents: number } | null> {
    const card = await this.prisma.giftCard.findFirst({ where: { tenantId, code: this.normalize(code) } });
    if (!card) return null;
    if (card.status !== 'ACTIVE' || card.balanceCents <= 0) return { id: card.id, applicable: 0, balanceCents: card.balanceCents };
    if (card.expiresAt && card.expiresAt.getTime() < Date.now()) return { id: card.id, applicable: 0, balanceCents: card.balanceCents };
    return { id: card.id, applicable: card.balanceCents, balanceCents: card.balanceCents };
  }

  /**
   * Authoritative, race-safe deduction. Runs INSIDE the caller's POS order
   * transaction (tx). Returns the cents actually applied. Throws if the card is
   * not usable. The conditional decrement (balanceCents >= applied) prevents any
   * double-spend even under concurrent checkouts.
   */
  async redeemInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    code: string,
    maxCents: number,
    orderId: string,
    userId?: string,
  ): Promise<number> {
    const card = await tx.giftCard.findFirst({ where: { tenantId, code: this.normalize(code) } });
    if (!card) throw new BadRequestException('Gift card not found');
    if (card.status !== 'ACTIVE' || card.balanceCents <= 0) throw new BadRequestException('Gift card has no balance');
    if (card.expiresAt && card.expiresAt.getTime() < Date.now()) throw new BadRequestException('Gift card has expired');

    const applied = Math.min(card.balanceCents, Math.max(0, Math.round(maxCents)));
    if (applied <= 0) return 0;
    const willBeZero = card.balanceCents - applied <= 0;

    const upd = await tx.giftCard.updateMany({
      where: { id: card.id, tenantId, status: 'ACTIVE', balanceCents: { gte: applied } },
      data: { balanceCents: { decrement: applied }, status: willBeZero ? 'REDEEMED' : 'ACTIVE' },
    });
    if (upd.count === 0) throw new BadRequestException('Gift card balance changed, please retry');

    await tx.giftCardTransaction.create({
      data: { tenantId, giftCardId: card.id, kind: 'REDEEM', amountCents: -applied, orderId, createdByUserId: userId ?? null },
    });
    return applied;
  }

  /** rt526 — the salon's gift card finish (noir · champ · rose · emer). */
  /** rt532: the recipient's page address for one card of this salon; mints the token the first time. */
  async share(user: AuthenticatedUser, id: string) {
    const tenantId = this.tenantId(user);
    const card: any = await (this.prisma as any).giftCard.findFirst({ where: { id, tenantId }, select: { id: true, shareToken: true } });
    if (!card) throw new NotFoundException('Gift card not found');
    let token = card.shareToken as string | null;
    if (!token) {
      token = newShareToken();
      await (this.prisma as any).giftCard.update({ where: { id: card.id }, data: { shareToken: token } });
    }
    return { url: `${publicWebBase()}/g/${token}` };
  }

  /** rt532: the public gift page. One card, found by its own token; nothing else of the salon. */
  async publicGift(token: string) {
    if (!isShareToken(token)) throw new NotFoundException('Gift not found');
    const c: any = await (this.prisma as any).giftCard.findFirst({
      where: { shareToken: token, tenant: { deletedAt: null } },
      select: { tenantId: true, code: true, initialCents: true, balanceCents: true, currency: true, status: true, purchaserName: true, recipientName: true, giftMessage: true, expiresAt: true,
        tenant: { select: { name: true, slug: true, market: true } } },
    });
    if (!c) throw new NotFoundException('Gift not found');
    const themeRow = await (this.prisma as any).setting.findUnique({ where: { tenantId_key: { tenantId: c.tenantId, key: GIFT_THEME_KEY } } }).catch(() => null);
    return {
      salon: c.tenant.name, slug: c.tenant.slug, vi: String(c.tenant.market ?? '').toUpperCase() === 'VN',
      theme: cleanGiftTheme(themeRow?.value), ...giftPage(c),
    };
  }

  async theme(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    const row = await (this.prisma as any).setting.findUnique({ where: { tenantId_key: { tenantId, key: GIFT_THEME_KEY } } }).catch(() => null);
    return { theme: cleanGiftTheme(row?.value) };
  }

  /** rt546: the online gift card shop's settings (amounts, bonus %). */
  async getSale(user: AuthenticatedUser) {
    const tenantId = this.tenantId(user);
    const row = await (this.prisma as any).setting.findUnique({ where: { tenantId_key: { tenantId, key: GIFT_SALE_KEY } } }).catch(() => null);
    const cur = await this.currency(tenantId);
    return { ...cleanSale(row?.value ?? {}, giftSaleOf(cur), { vnd: cur === 'VND' }), currency: cur, shopUrl: await this.shopUrl(tenantId), paymentReady: await this.paymentReady(tenantId) };
  }

  async setSale(user: AuthenticatedUser, raw: unknown) {
    if (user.role === 'STAFF') throw new ForbiddenException('Only the salon owner can change online gift card sales.');
    const tenantId = this.tenantId(user);
    const cur = await this.getSale(user);
    const { shopUrl: _u, paymentReady: _p, currency, ...was } = cur; void _u; void _p;
    const value = cleanSale(raw, was, { vnd: currency === 'VND' });
    await (this.prisma as any).setting.upsert({
      where: { tenantId_key: { tenantId, key: GIFT_SALE_KEY } },
      update: { value }, create: { tenantId, key: GIFT_SALE_KEY, value },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'giftcard.sale_updated', resourceType: 'setting', resourceId: GIFT_SALE_KEY, metadata: value as never });
    return { ...value, currency, shopUrl: await this.shopUrl(tenantId), paymentReady: await this.paymentReady(tenantId) };
  }

  private async currency(tenantId: string): Promise<string> { return String((await Promise.resolve(this.settings.getBookingRules?.(tenantId)).catch(() => null))?.currency || 'USD').toUpperCase(); }
  private async shopUrl(tenantId: string): Promise<string | null> {
    const t = await (this.prisma as any).tenant.findUnique({ where: { id: tenantId }, select: { slug: true } }).catch(() => null);
    return t?.slug ? `${publicWebBase()}/gift-shop/${t.slug}` : null;
  }

  /** Only the owner (or support acting as the owner) picks the finish. */
  async setTheme(user: AuthenticatedUser, raw: unknown) {
    if (user.role === 'STAFF') throw new ForbiddenException('Only the salon owner can change the gift card design.');
    const tenantId = resolveTenantScope(user);
    const theme = cleanGiftTheme(raw);
    await (this.prisma as any).setting.upsert({
      where: { tenantId_key: { tenantId, key: GIFT_THEME_KEY } },
      update: { value: { theme } },
      create: { tenantId, key: GIFT_THEME_KEY, value: { theme } },
    });
    await this.audit.log({ tenantId, userId: user.userId, action: 'giftcard.theme_updated', resourceType: 'setting', resourceId: GIFT_THEME_KEY, metadata: { theme } });
    return { theme };
  }
}
