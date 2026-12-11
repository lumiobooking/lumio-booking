import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InvoiceStatus, InvoiceType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { BillingService } from './billing.service';
import { onTrial } from './trial-window';
import { emitBillingEvent, onBillingEvent } from './billing-events';
import { registerUsageGate } from './usage-gate-hook';
import {
  blockedKinds, creditBalance, gateDecision, gateReasonText, remainingCents,
  TOPUP_CHOICES, TOPUP_MAX, TOPUP_MIN, type GateState, type UsageKind,
} from './usage-gate';

export const USAGE_GATE_KEY = 'usage_gate';
export const AUTO_TOPUP_KEY = 'usage_auto_topup';

/** How long one process trusts its numbers before re-reading (other API processes spend too). */
const TTL_MS = 30_000;

type Cached = { at: number; month: string; s: GateState; currency: string; auto: { enabled: boolean; amountCents: number }; opened: OpenRecord | null };

/** rt398: who opened a salon's overage, until when, and what the salon agreed to. */
export interface OpenRecord { until: string | null; note: string | null; by: string | null; at: string | null }

const monthStartOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/**
 * rt264 — usage beyond the plan runs only on paid credit (usage-gate.ts).
 * Asked by SMS sending, the AI Hotline and the chatbot through usage-gate-hook.
 * Every read is this one salon's own rows; nothing here crosses tenants.
 */
@Injectable()
export class UsageGateService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('UsageGate');
  private readonly cache = new Map<string, Cached>();
  private readonly noted = new Map<string, number>();
  private readonly topupAsked = new Map<string, number>();
  private off: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    registerUsageGate((t, k, n) => this.check(t, k, n));
    this.off = onBillingEvent('usage_paid', (t) => this.invalidate(t));
  }

  onModuleDestroy(): void {
    registerUsageGate(null);
    this.off?.();
  }

  invalidate(tenantId: string): void {
    this.cache.delete(tenantId);
  }

  /** The salon's gate numbers, re-read at most every 30 s per process. */
  async read(tenantId: string, fresh = false): Promise<Cached> {
    const now = new Date();
    const ms = monthStartOf(now);
    const month = ms.toISOString().slice(0, 7);
    const hit = this.cache.get(tenantId);
    if (!fresh && hit && hit.month === month && Date.now() - hit.at < TTL_MS) return hit;

    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { billingExempt: true, subscriptionStatus: true, createdAt: true, plan: { select: { trialDays: true, currency: true } } } as never,
    }) as unknown as { billingExempt?: boolean; subscriptionStatus?: string; createdAt?: Date; plan?: { trialDays?: number | null; currency?: string } | null } | null;
    if (!t) throw new NotFoundException('Salon not found');

    const [cur, chat, hotFrom, gateRow, autoRow, invoices] = await Promise.all([
      this.billing.smsAndMinutesOverageForMonth(tenantId, ms),
      this.billing.chatOverageForMonth(tenantId, ms).catch(() => null),
      this.billing.hotlineBillingFrom(tenantId).catch(() => null),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: USAGE_GATE_KEY } }, select: { value: true } }).catch(() => null),
      this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId, key: AUTO_TOPUP_KEY } }, select: { value: true } }).catch(() => null),
      this.prisma.invoice.findMany({
        where: { tenantId, type: { in: [InvoiceType.TOPUP, InvoiceType.OVERAGE] } },
        select: { type: true, status: true, totalCents: true, lineItems: true, periodStart: true },
        take: 500,
      }),
    ]);
    const currency = cur.currency || t.plan?.currency || 'USD';
    const chatInCurrency = !!chat && chat.currency.toUpperCase() === currency.toUpperCase();
    const hotlineFree = !!hotFrom && month < hotFrom;

    // Overage used and not invoiced yet: this month, and last month until its invoice exists (days 1–3).
    let pending = cur.sms.overageCents + cur.minutes.overageCents + (chatInCurrency && chat ? chat.overageCents : 0);
    if (now.getUTCDate() <= 5) {
      const prev = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() - 1, 1));
      const prevEnd = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth(), 0));
      const billed = invoices.some((r) => r.type === InvoiceType.OVERAGE && r.periodStart && new Date(r.periodStart).getTime() === prev.getTime());
      if (!billed && !t.billingExempt && !onTrial(t as never, prevEnd)) {
        const [p, pc] = await Promise.all([
          this.billing.smsAndMinutesOverageForMonth(tenantId, prev).catch(() => null),
          this.billing.chatOverageForMonth(tenantId, prev).catch(() => null),
        ]);
        if (p) pending += p.sms.overageCents + p.minutes.overageCents;
        if (pc && pc.currency.toUpperCase() === currency.toUpperCase()) pending += pc.overageCents;
      }
    }

    const gate = (gateRow?.value ?? {}) as { mode?: string; until?: string; note?: string; by?: string; at?: string };
    const open = gate.mode === 'open' && (!gate.until || !/^\d{4}-\d{2}$/.test(gate.until) || month <= gate.until);
    const autoV = (autoRow?.value ?? {}) as { enabled?: boolean; amountCents?: number };
    const auto = { enabled: autoV.enabled === true, amountCents: clampTopup(autoV.amountCents) ?? TOPUP_CHOICES[1] };
    const unpaidRows = invoices.filter((r) => r.type === InvoiceType.OVERAGE && r.status === InvoiceStatus.OPEN);

    const s: GateState = {
      exempt: !!t.billingExempt,
      trial: onTrial(t as never, now),
      open,
      unpaid: { count: unpaidRows.length, cents: unpaidRows.reduce((n, r) => n + r.totalCents, 0) },
      balanceCents: creditBalance(invoices as never),
      pendingCents: pending,
      lines: {
        sms: { included: cur.sms.included, used: cur.sms.used, centsPer: cur.sms.centsPer, billable: cur.sms.centsPer > 0, unpriced: cur.sms.source === 'unset', needsAllowance: true },
        // a free Hotline month is Super Admin's decision, not a missing price
        minutes: { included: cur.minutes.included, used: cur.minutes.used, centsPer: cur.minutes.centsPer, billable: cur.minutes.centsPer > 0 && !hotlineFree, unpriced: cur.minutes.source === 'unset' && !hotlineFree },
        chat: {
          included: chat?.included ?? 0, used: chat?.used ?? 0, centsPer: chat?.centsPer ?? 0,
          billable: !!chat?.active && !chat?.hardCap && chatInCurrency && (chat?.centsPer ?? 0) > 0,
          hardCap: !!chat?.active && !!chat?.hardCap,
        },
      },
    };
    const opened: OpenRecord | null = open ? { until: gate.until ?? null, note: typeof gate.note === 'string' ? gate.note : null, by: typeof gate.by === 'string' ? gate.by : null, at: typeof gate.at === 'string' ? gate.at : null } : null;
    const c: Cached = { at: Date.now(), month, s, currency, auto, opened };
    this.cache.set(tenantId, c);
    if (this.cache.size > 5000) this.cache.clear();
    return c;
  }

  /** May these units go out? Counted locally at once so a burst cannot outrun the credit. */
  async check(tenantId: string, kind: UsageKind, units = 1): Promise<{ allow: boolean; reason?: string }> {
    let c: Cached;
    try {
      c = await this.read(tenantId);
    } catch (e) {
      // rt397: the numbers could not be read. A salon whose numbers we already
      // hold is judged on them (so a stopped salon stays stopped and a counted
      // one keeps counting) instead of being let through without limit; one
      // never read yet goes through, as before — a database hiccup must not
      // cost a customer a booking confirmation. Either way the team hears of it.
      this.noteReadError(tenantId, e);
      const stale = this.cache.get(tenantId);
      if (!stale) throw e;
      c = stale;
    }
    const d = gateDecision(c.s, kind, units);
    if (d.allow) {
      c.s.lines[kind].used += Math.max(1, Math.round(units));
      if (d.overage) c.s.pendingCents += d.costCents;
      if (d.overage && d.costCents > 0) this.maybeAutoTopUp(tenantId, c);
      return { allow: true };
    }
    this.noteBlocked(tenantId, kind, d.reason!);
    if (d.reason === 'no_credit') this.maybeAutoTopUp(tenantId, c, true);
    return { allow: false, reason: gateReasonText(kind, d.reason!) };
  }

  /** The salon's automatic top-up, when it chose one: asked before the credit runs out. */
  private maybeAutoTopUp(tenantId: string, c: Cached, empty = false): void {
    if (!c.auto.enabled || c.s.exempt || c.s.open || c.s.trial || c.s.unpaid.count > 0) return;
    const left = remainingCents(c.s);
    if (!empty && left > Math.max(200, Math.round(c.auto.amountCents * 0.2))) return;
    const last = this.topupAsked.get(tenantId) ?? 0;
    if (Date.now() - last < 10 * 60_000) return;
    this.topupAsked.set(tenantId, Date.now());
    if (this.topupAsked.size > 2000) this.topupAsked.clear();
    emitBillingEvent('topup_needed', tenantId, { amountCents: c.auto.amountCents });
  }

  private noteReadError(tenantId: string, e: unknown): void {
    const key = `${tenantId}|read_error`;
    const last = this.noted.get(key) ?? 0;
    if (Date.now() - last < 3_600_000) return;
    this.noted.set(key, Date.now());
    const msg = e instanceof Error ? e.message : String(e);
    this.logger.error(`usage gate could not read ${tenantId}: ${msg.slice(0, 200)}`);
    void this.audit.log({ tenantId, userId: null, action: 'usage.gate_read_error', resourceType: 'tenant', resourceId: tenantId, metadata: { error: msg.slice(0, 200) } as never }).catch(() => undefined);
  }

  private noteBlocked(tenantId: string, kind: UsageKind, reason: string): void {
    const key = `${tenantId}|${kind}|${reason}`;
    const last = this.noted.get(key) ?? 0;
    if (Date.now() - last < 6 * 3_600_000) return;
    this.noted.set(key, Date.now());
    if (this.noted.size > 5000) this.noted.clear();
    this.logger.warn(`overage paused for ${tenantId}: ${kind} (${reason})`);
    void this.audit.log({ tenantId, userId: null, action: 'usage.overage_blocked', resourceType: 'tenant', resourceId: tenantId, metadata: { kind, reason } as never }).catch(() => undefined);
    emitBillingEvent('usage_blocked', tenantId, { kind, reason });
  }

  // ------------------------------------------------------------------ views

  /** One salon's gate, as its own screen and Super Admin show it. */
  async view(tenantId: string, fresh = true) {
    const c = await this.read(tenantId, fresh);
    const s = c.s;
    const [unpaid, topups] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { tenantId, type: InvoiceType.OVERAGE, status: InvoiceStatus.OPEN },
        orderBy: { createdAt: 'desc' }, take: 12,
        select: { number: true, token: true, totalCents: true, currency: true, periodStart: true },
      }),
      this.prisma.invoice.findMany({
        where: { tenantId, type: InvoiceType.TOPUP, status: { not: InvoiceStatus.VOID } },
        orderBy: { createdAt: 'desc' }, take: 12,
        select: { number: true, token: true, totalCents: true, currency: true, status: true, paidAt: true, provider: true, createdAt: true },
      }),
    ]);
    const blocked = blockedKinds(s).map((b) => ({ ...b, text: gateReasonText(b.kind, b.reason) }));
    const line = (k: UsageKind) => ({ included: s.lines[k].included, used: s.lines[k].used, centsPer: s.lines[k].centsPer, billable: s.lines[k].billable, unpriced: !!s.lines[k].unpriced, over: s.lines[k].included > 0 ? Math.max(0, s.lines[k].used - s.lines[k].included) : 0 });
    return {
      currency: c.currency,
      exempt: s.exempt, trial: s.trial, open: s.open,
      // rt398: until when it is open and what the salon agreed to (Super Admin's note)
      opened: c.opened ? { until: c.opened.until, note: c.opened.note, at: c.opened.at } : null,
      balanceCents: s.balanceCents, pendingCents: s.pendingCents, remainingCents: remainingCents(s),
      unpaid: unpaid.map((u) => ({ ...u, periodStart: u.periodStart ? u.periodStart.toISOString().slice(0, 7) : null })),
      blocked,
      lines: { sms: line('sms'), minutes: line('minutes'), chat: line('chat') },
      autoTopUp: c.auto,
      choices: TOPUP_CHOICES,
      topups: topups.map((t) => ({ ...t, provider: t.provider ? String(t.provider).split(':')[0] : null })),
    };
  }

  async mine(user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No salon');
    const [v, pm] = await Promise.all([this.view(tenantId), this.billing.paymentMethod(tenantId).catch(() => null)]);
    const hasPaymentMethod = !!pm && ((!!pm.card && pm.card.status !== 'removed') || pm.autoUsage);
    // the note is Super Admin's own record; the salon sees only until when it is open
    return { ...v, opened: v.opened ? { until: v.opened.until } : null, hasPaymentMethod, paymentLabel: pm?.card?.label ?? (pm?.provider ?? null) };
  }

  /** The salon's own automatic top-up (owner only). */
  async setAutoTopUp(user: AuthenticatedUser, dto: { enabled?: unknown; amountCents?: unknown }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No salon');
    const amount = clampTopup(dto.amountCents);
    if (dto.amountCents !== undefined && amount === null) throw new BadRequestException(`Số tiền nạp từ ${TOPUP_MIN / 100} đến ${TOPUP_MAX / 100}.`);
    const value = { enabled: dto.enabled === true, amountCents: amount ?? TOPUP_CHOICES[1] };
    await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: AUTO_TOPUP_KEY } },
      update: { value: value as never }, create: { tenantId, key: AUTO_TOPUP_KEY, value: value as never },
    });
    await this.audit.log({ tenantId, userId: user.userId ?? null, action: 'usage.auto_topup', resourceType: 'tenant', resourceId: tenantId, metadata: value as never }).catch(() => undefined);
    this.invalidate(tenantId);
    return value;
  }

  /** Super Admin: let a trusted salon run overage without paying first (billed at month end), or put it back. */
  async setMode(actorId: string | null, tenantId: string, dto: { mode?: unknown; until?: unknown; note?: unknown }) {
    const t = await this.prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } });
    if (!t) throw new NotFoundException('Salon not found');
    const mode = dto.mode === 'open' ? 'open' : 'prepaid';
    const thisMonth = new Date().toISOString().slice(0, 7);
    // rt398: opening is a promise that the salon will be billed for what it
    // uses. It is only made with the salon's agreement written down (who agreed,
    // how, when), and it ends with the month unless Super Admin says otherwise:
    // 'none' keeps it open until switched off, 'YYYY-MM' through that month.
    const note = typeof dto.note === 'string' ? dto.note.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    if (mode === 'open' && note.length < 8) throw new BadRequestException('Ghi rõ tiệm đã đồng ý trả phí phát sinh qua đâu, ngày nào (ít nhất 8 ký tự) trước khi mở.');
    const until = dto.until === 'none' ? null
      : typeof dto.until === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(dto.until) && dto.until >= thisMonth ? dto.until
        : thisMonth;
    const value = { mode, until, note, by: actorId, at: new Date().toISOString() };
    if (mode === 'prepaid') await this.prisma.setting.deleteMany({ where: { tenantId, key: USAGE_GATE_KEY } });
    else await this.prisma.setting.upsert({
      where: { tenantId_key: { tenantId, key: USAGE_GATE_KEY } },
      update: { value: value as never }, create: { tenantId, key: USAGE_GATE_KEY, value: value as never },
    });
    await this.audit.log({ tenantId, userId: actorId, action: 'usage.gate_mode', resourceType: 'tenant', resourceId: tenantId, metadata: (mode === 'open' ? { mode, until, note } : { mode }) as never });
    this.invalidate(tenantId);
    return mode === 'open' ? { mode, until, note } : { mode, until: null };
  }

  /** Super Admin: every live salon's gate this month (computed per salon, in small batches). */
  async all() {
    const tenants = await this.prisma.tenant.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 1000 });
    const out: Record<string, unknown>[] = [];
    for (let i = 0; i < tenants.length; i += 10) {
      const part = await Promise.all(tenants.slice(i, i + 10).map(async (t) => {
        try {
          const v = await this.view(t.id, false);
          return { tenantId: t.id, name: t.name, currency: v.currency, exempt: v.exempt, trial: v.trial, open: v.open, balanceCents: v.balanceCents, pendingCents: v.pendingCents, remainingCents: v.remainingCents, unpaidCents: v.unpaid.reduce((n, u) => n + u.totalCents, 0), unpaid: v.unpaid.length, blocked: v.blocked.map((b) => ({ kind: b.kind, reason: b.reason })), autoTopUp: v.autoTopUp.enabled, opened: v.opened, noPlanSms: v.lines.sms.included <= 0, unpriced: (['sms', 'minutes'] as const).filter((k) => v.lines[k].unpriced) };
        } catch (e) {
          return { tenantId: t.id, name: t.name, error: (e as Error).message };
        }
      }));
      out.push(...part);
    }
    return { month: new Date().toISOString().slice(0, 7), rows: out };
  }
}

export function clampTopup(v: unknown): number | null {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < TOPUP_MIN || n > TOPUP_MAX) return null;
  return n;
}
