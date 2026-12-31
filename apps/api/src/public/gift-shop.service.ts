import { loadPromos, salonDay } from '../promotions/promo-read';
import { cardBonus } from '../promotions/promo-run';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus, PaymentType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { PaymentOrchestrator } from '../payments-hub/payment-orchestrator.service';
import { OnlineDepositService } from './online-deposit.service';
import { publicWebBase } from '../common/public-url.util';
import { cleanGiftMessage, newShareToken } from '../gift-cards/gift-share';
import { GIFT_SALE_KEY, cleanOrder, cleanSale, giftCode, giftSaleOf, pendingNote, readPending, valueFor, type GiftSale } from '../gift-cards/gift-shop';

/**
 * rt546 — the salon's online gift card shop (public, by slug).
 * Every read and write is scoped to the one salon the slug resolved to; an
 * order id from another salon is simply not found.
 */
@Injectable()
export class GiftShopService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly hub: PaymentOrchestrator,
    private readonly online: OnlineDepositService,
  ) {}

  private get db(): any { return this.prisma as any; }

  async sale(tenantId: string): Promise<GiftSale> {
    const row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: GIFT_SALE_KEY } } }).catch(() => null);
    const cur = await this.currencyOf(tenantId); const sale = cleanSale(row?.value ?? {}, giftSaleOf(cur), { vnd: cur === 'VND' });
    // rt711: a running gift-card promotion raises the extra for its days; the better of the two, never both
    const promos = sale.enabled ? await loadPromos(this.prisma, tenantId) : null;
    const extra = promos?.runs.some((r) => r.status === 'running' && r.kind === 'card') ? cardBonus(promos, await salonDay(this.prisma, tenantId, new Date())) : 0;
    return extra > sale.bonusPercent ? { ...sale, bonusPercent: extra } : sale;
  }

  private async currencyOf(tenantId: string): Promise<string> {
    const rules = await Promise.resolve(this.settings.getBookingRules?.(tenantId)).catch(() => null) as { currency?: string } | null;
    return String(rules?.currency || 'USD').toUpperCase();
  }

  /** What the shop page shows; `open:false` when the salon does not sell online or has no online provider. */
  async view(tenantId: string) {
    const sale = await this.sale(tenantId);
    const provider = sale.enabled ? await this.hub.onlineProviderFor(tenantId).catch(() => null) : null;
    const t = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }).catch(() => null);
    if (!sale.enabled || !provider) return { open: false, salonName: t?.name ?? '' };
    return {
      open: true, salonName: t?.name ?? '', currency: await this.currencyOf(tenantId), message: sale.message, bonusPercent: sale.bonusPercent,
      amounts: sale.amounts.map((a) => ({ payCents: a, valueCents: valueFor(a, sale.bonusPercent) })),
    };
  }

  async order(tenantId: string, raw: unknown) {
    const sale = await this.sale(tenantId);
    if (!sale.enabled || !(await this.hub.onlineProviderFor(tenantId).catch(() => null))) throw new BadRequestException('Gift cards are not sold online here.');
    let o;
    try { o = cleanOrder(raw, sale); } catch (e) { throw new BadRequestException((e as Error).message); }
    let code = '';
    for (let i = 0; i < 8 && !code; i++) {
      const c = giftCode();
      if (!(await this.db.giftCard.findFirst({ where: { tenantId, code: c }, select: { id: true } }))) code = c;
    }
    if (!code) throw new BadRequestException('Please try again.');
    const card = await this.db.giftCard.create({
      data: {
        tenantId, code, status: 'VOID', currency: await this.currencyOf(tenantId),
        initialCents: valueFor(o.amountCents, sale.bonusPercent), balanceCents: 0,
        purchaserName: o.buyerName, recipientName: o.recipientName || null, recipientContact: o.recipientContact || null,
        giftMessage: cleanGiftMessage(o.message), note: pendingNote(o.amountCents, o.buyerEmail),
      },
      select: { id: true },
    });
    return { orderId: card.id };
  }

  private async pending(tenantId: string, id: string) {
    const card = await this.db.giftCard.findFirst({ where: { id: String(id ?? ''), tenantId }, select: { id: true, status: true, note: true, currency: true, initialCents: true, shareToken: true, purchaserName: true } });
    if (!card) throw new NotFoundException('Order not found');
    return card;
  }

  async checkout(tenantId: string, slug: string, id: string) {
    const card = await this.pending(tenantId, id);
    const p = readPending(card.note);
    if (card.status !== 'VOID' || !p) throw new BadRequestException('This order is already paid.');
    const amountCents = await this.online.withCardSurcharge(tenantId, p.paidCents);
    const t = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, branding: true } }).catch(() => null);
    return this.hub.onlineStart(tenantId, amountCents, card.currency, card.id, {
      returnUrl: `${publicWebBase()}/gift-shop/${encodeURIComponent(slug)}?o=${encodeURIComponent(card.id)}`,
      description: 'Gift card',
      customerName: card.purchaserName ?? undefined,
      brandName: t?.name ?? undefined,
      brandColor: this.settings.brandingFrom(t?.branding).accentColor ?? undefined,
    });
  }

  /** Verified with the provider; only then the card is turned on. Safe to call again. */
  async confirm(tenantId: string, id: string) {
    const card = await this.pending(tenantId, id);
    if (card.status === 'ACTIVE' && card.shareToken) return { ok: true, url: `${publicWebBase()}/g/${card.shareToken}` };
    const p = readPending(card.note);
    if (!p) return { ok: false };
    const r = await this.hub.onlineLookup(tenantId, card.id).catch(() => null) as { approved?: boolean; amountCents?: number; provider?: string; transactionId?: string } | null;
    if (!r?.approved || (typeof r.amountCents === 'number' && r.amountCents < p.paidCents)) return { ok: false };
    const token = newShareToken();
    await this.prisma.$transaction(async (tx: any) => {
      const done = await tx.giftCard.updateMany({
        where: { id: card.id, tenantId, status: 'VOID' },
        data: { status: 'ACTIVE', balanceCents: card.initialCents, note: `Bán online · ${p.buyerEmail}`.slice(0, 300), shareToken: token },
      });
      if (!done.count) return;
      await tx.giftCardTransaction.create({ data: { tenantId, giftCardId: card.id, kind: 'ISSUE', amountCents: card.initialCents } });
      await tx.payment.create({
        data: {
          tenantId, amountCents: p.paidCents, currency: card.currency, type: PaymentType.PAY_ONLINE, status: PaymentStatus.PAID,
          provider: r.provider ?? 'online', providerReference: `giftcard:${card.id}`, paidAt: new Date(),
        },
      });
    });
    const after = await this.pending(tenantId, id);
    return { ok: after.status === 'ACTIVE', url: after.shareToken ? `${publicWebBase()}/g/${after.shareToken}` : null };
  }
}
