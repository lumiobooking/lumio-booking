import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { samePersonOf, splitSpend } from '../common/same-person';
import { perksOf } from '../customers/neighbors';
import { bookedAhead, cleanPerks, NEARBY_PERKS_KEY } from '../settings/nearby-perks';

// Accepts either the base client or a transaction client so callers can run
// earn/redeem inside their own transaction.
type Db = Prisma.TransactionClient;

const isNeighbor = async (db: any, tenantId: string, id: string): Promise<boolean> => !!(await db.customer.findFirst({ where: { id, tenantId }, select: { neighborAt: true } }))?.neighborAt; // eslint-disable-line @typescript-eslint/no-explicit-any

@Injectable()
export class LoyaltyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Award points for a paid amount. Returns points awarded (0 if off/no customer). */
  async award(db: Db, tenantId: string, customerId: string | null | undefined, amountCents: number, refType: string, refId: string): Promise<number> {
    if (!customerId) return 0;
    const s = await this.settings.getLoyaltySettings(tenantId);
    if (!s.enabled) return 0;
    let points = Math.floor((amountCents / 100) * s.earnPointsPerDollar);
    if (points <= 0) return 0;
    // rt728: a neighbour earns twice, where the salon gives that
    const twice = await this.settings.getNearbyPerks?.(tenantId).then((p) => p.hood.double).catch(() => false);
    const c = await db.customer.findFirst({ where: { id: customerId, tenantId }, select: { loyaltyPoints: true, ...(twice ? { neighborAt: true } : {}) } as { loyaltyPoints: true } }) as { loyaltyPoints: number; neighborAt?: Date | null } | null;
    if (!c) return 0;
    if (twice && c.neighborAt) points *= 2;
    const balanceAfter = c.loyaltyPoints + points;
    await db.customer.update({ where: { id: customerId }, data: { loyaltyPoints: balanceAfter } });
    await db.loyaltyTransaction.create({
      data: { tenantId, customerId, points, balanceAfter, reason: `Earned on ${refType} payment`, refType, refId },
    });
    return points;
  }

  /**
   * Credit a fixed number of points with a custom reason (e.g. a referral bonus).
   * Unlike `award`, this is not derived from a dollar amount and is not gated on
   * the loyalty earn rate — the calling program (e.g. referrals) decides the amount.
   */
  async credit(db: Db, tenantId: string, customerId: string | null | undefined, points: number, reason: string, refType: string, refId: string): Promise<number> {
    if (!customerId || points <= 0) return 0;
    const c = await db.customer.findFirst({ where: { id: customerId, tenantId }, select: { loyaltyPoints: true } });
    if (!c) return 0;
    const balanceAfter = c.loyaltyPoints + points;
    await db.customer.update({ where: { id: customerId }, data: { loyaltyPoints: balanceAfter } });
    await db.loyaltyTransaction.create({ data: { tenantId, customerId, points, balanceAfter, reason, refType, refId } });
    return points;
  }

  /**
   * rt465: the points one PERSON holds at this salon — every profile with the
   * same phone or email — the same number the client sees on their phone.
   */
  async personBalance(tenantId: string, customerId: string): Promise<number> {
    const p = await samePersonOf(this.prisma as never, tenantId, customerId);
    return p?.points ?? 0;
  }

  /** Validate a redemption (no write) and return the discount it would give, in cents. */
  async previewRedeem(tenantId: string, customerId: string, points: number): Promise<{ discountCents: number }> {
    const s = await this.settings.getLoyaltySettings(tenantId);
    if (!s.enabled) throw new BadRequestException('Loyalty program is off');
    if (points < s.minRedeemPoints) throw new BadRequestException(`Minimum ${s.minRedeemPoints} points to redeem`);
    if ((await this.personBalance(tenantId, customerId)) < points) throw new BadRequestException('Customer does not have enough points');
    return { discountCents: points * s.redeemCentsPerPoint };
  }

  /**
   * Deduct points for a redemption (inside the caller's transaction). Returns
   * discount cents. rt465: spent from the chosen profile first, then the same
   * person's other profiles, so what the client sees is what they can use.
   */
  async redeem(db: Db, tenantId: string, customerId: string, points: number, refType: string, refId: string): Promise<number> {
    const s = await this.settings.getLoyaltySettings(tenantId);
    const p = await samePersonOf(db as never, tenantId, customerId);
    const plan = p ? splitSpend(customerId, p.byId, points) : [];
    if (!plan.length) throw new BadRequestException('Customer does not have enough points');
    for (const part of plan) {
      const c = await db.customer.findFirst({ where: { id: part.id, tenantId }, select: { loyaltyPoints: true } });
      if (!c || c.loyaltyPoints < part.take) throw new BadRequestException('Customer does not have enough points');
      const balanceAfter = c.loyaltyPoints - part.take;
      await db.customer.update({ where: { id: part.id }, data: { loyaltyPoints: balanceAfter } });
      await db.loyaltyTransaction.create({
        data: { tenantId, customerId: part.id, points: -part.take, balanceAfter, reason: 'Redeemed for discount', refType, refId },
      });
    }
    return points * s.redeemCentsPerPoint;
  }

  /**
   * rt465: points for the visit itself, for salons that show no prices or
   * take the money on another till — "+10 points every visit". Once per
   * appointment; taken back if the visit is reopened (see payments).
   */
  async creditVisit(db: Db, tenantId: string, customerId: string | null | undefined, appointmentId: string): Promise<number> {
    if (!customerId) return 0;
    const s = await this.settings.getLoyaltySettings(tenantId);
    const per = Math.floor(Number(s.earnPointsPerVisit) || 0);
    if (!s.enabled || per <= 0) return 0;
    const done = await db.loyaltyTransaction.findMany({ where: { tenantId, refId: appointmentId, refType: { in: ['visit', 'visit-reversal'] } }, select: { points: true } });
    if (done.reduce((a, t) => a + t.points, 0) > 0) return 0;
    return this.credit(db, tenantId, customerId, (await this.twice(tenantId)) && (await isNeighbor(db, tenantId, customerId)) ? per * 2 : per, 'Visit', 'visit', appointmentId);
  }

  private async twice(tenantId: string): Promise<boolean> { return Promise.resolve(this.settings.getNearbyPerks?.(tenantId)).then((p) => p?.hood.double === true).catch(() => false); }
  /**
   * rt754: a walk-in whose money was taken on another till: the same points a booking gets when it is closed that way,
   * once per ticket. Rung up here after all, the sale's own points take their place (see pos).
   */
  async creditElsewhere(db: Db, tenantId: string, customerId: string | null | undefined, walkInId: string, cents: number): Promise<number> {
    if (!customerId || (await db.loyaltyTransaction.findMany({ where: { tenantId, refId: walkInId, refType: { in: ['walk_in', 'visit'] } }, select: { points: true }, take: 1 })).length) return 0;
    return await this.creditVisit(db, tenantId, customerId, walkInId) + await this.award(db, tenantId, customerId, Math.max(0, cents), 'walk_in', walkInId);
  }

  /** rt727, rt728: what a finished visit earns besides its price. Every caller that completes a visit uses this one. */
  async creditExtras(db: Db, tenantId: string, who: string | null | undefined, appointmentId: string): Promise<number> {
    return await this.creditPrebook(db, tenantId, who, appointmentId) + await this.creditWelcome(db, tenantId, who, appointmentId);
  }
  /** rt728: a new neighbour's points, once per person, with the first visit finished after joining. */
  async creditWelcome(db: Db, tenantId: string, who: string | null | undefined, appointmentId: string): Promise<number> {
    const { hood } = await perksOf(db, tenantId);
    if (!hood.enabled || hood.welcome <= 0 || !(await this.settings.getLoyaltySettings(tenantId)).enabled) return 0;
    const customerId = who || (await db.appointment.findFirst({ where: { id: appointmentId, tenantId }, select: { customerId: true } }))?.customerId;
    if (!customerId) return 0;
    const c = await db.customer.findFirst({ where: { id: customerId, tenantId }, select: { neighborAt: true } as never }) as { neighborAt?: Date | null } | null;
    if (!c?.neighborAt) return 0;
    const ids = (await samePersonOf(db as never, tenantId, customerId))?.ids ?? [customerId];
    if ((await db.loyaltyTransaction.findMany({ where: { tenantId, customerId: { in: ids }, refType: 'neighbor' }, select: { points: true }, take: 1 })).length) return 0;
    return this.credit(db, tenantId, customerId, hood.welcome, 'Neighbor welcome', 'neighbor', customerId);
  }

  /**
   * rt727: this visit was booked before leaving the last one (or within two
   * days of it): the points the salon gives for that, once the visit is done.
   * Once per appointment; taken back with refType 'prebook' if it is reopened.
   */
  async creditPrebook(db: Db, tenantId: string, who: string | null | undefined, appointmentId: string): Promise<number> {
    const row = await db.setting.findUnique({ where: { tenantId_key: { tenantId, key: NEARBY_PERKS_KEY } }, select: { value: true } });
    const p = cleanPerks(row?.value).prebook;
    if (!p.enabled || !(await this.settings.getLoyaltySettings(tenantId)).enabled) return 0;
    const me = await db.appointment.findFirst({ where: { id: appointmentId, tenantId, ...(who ? { customerId: who } : {}) }, select: { createdAt: true, startTime: true, customerId: true } });
    const customerId = who || me?.customerId;
    if (!me || !customerId) return 0;
    const prev = await db.appointment.findFirst({ where: { tenantId, customerId, id: { not: appointmentId }, status: 'COMPLETED', startTime: { lt: me.startTime } }, orderBy: { startTime: 'desc' }, select: { startTime: true, endTime: true } });
    if (!bookedAhead(me, prev)) return 0;
    const done = await db.loyaltyTransaction.findMany({ where: { tenantId, refId: appointmentId, refType: { in: ['prebook', 'prebook-reversal'] } }, select: { points: true } });
    if (done.reduce((a, t) => a + t.points, 0) > 0) return 0;
    return this.credit(db, tenantId, customerId, p.points, 'Booked ahead', 'prebook', appointmentId);
  }

  /**
   * Reverse every loyalty effect of one reference (e.g. a voided/deleted order):
   * undo the points EARNED and restore the points REDEEMED, per customer, with a
   * compensating ledger entry. Idempotent against itself — reversal entries are
   * written under `${refType}-reversal`, so re-running finds nothing to undo (the
   * caller also guards this to a live PAID sale). Balance is clamped at 0.
   */
  async reverseForRef(db: Db, tenantId: string, refType: string, refId: string, reason = 'Sale reversed'): Promise<void> {
    // Include prior reversals for the same ref: a booking can be completed,
    // reopened (reversed) and completed again, and each reversal must only undo
    // what is still outstanding — not the whole history.
    const txns = await db.loyaltyTransaction.findMany({
      where: { tenantId, refId, refType: { in: [refType, `${refType}-reversal`] } },
    });
    if (txns.length === 0) return;
    // Net points each customer gained from this ref (earned positive, redeemed negative).
    const byCustomer = new Map<string, number>();
    for (const t of txns) byCustomer.set(t.customerId, (byCustomer.get(t.customerId) ?? 0) + t.points);
    for (const [customerId, net] of byCustomer) {
      if (net === 0) continue;
      const c = await db.customer.findFirst({ where: { id: customerId, tenantId }, select: { loyaltyPoints: true } });
      if (!c) continue;
      const balanceAfter = Math.max(0, c.loyaltyPoints - net); // undo the net effect
      const applied = balanceAfter - c.loyaltyPoints; // actual delta written (may be clamped)
      await db.customer.update({ where: { id: customerId }, data: { loyaltyPoints: balanceAfter } });
      await db.loyaltyTransaction.create({
        data: { tenantId, customerId, points: applied, balanceAfter, reason, refType: `${refType}-reversal`, refId },
      });
    }
  }

  history(tenantId: string, customerId: string) {
    return this.prisma.loyaltyTransaction.findMany({
      where: { tenantId, customerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
