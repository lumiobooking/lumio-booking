import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { ContentChatService } from './content-chat.service';
import { synthVoice } from '../ai-video/av.voice';
import { prepItems, ADS_PROPOSAL_KEY, currencyOf, proposalFor, ratesFor, ECONOMICS_VN, moneyText, type AdsCurrency, readinessOf, returnRateOf, trialSpeech, averageTicket, cleanDecision, cleanEconomics, cleanProposal, DEFAULT_PROPOSAL, ECONOMICS, marketWord, type AdsProposalConfig } from './ads-proposal';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

/**
 * The ads proposal on the client's plan link (see ads-proposal.ts).
 * Public side: tenant from the verified link token only. Team side: tenant
 * from the login; only Lumio (Super Admin or a support session) writes it —
 * the owner answers through the link, never edits the plan.
 */
@Injectable()
export class AdsProposalService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly chat?: ContentChatService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  private async audit(data: Record<string, unknown>) {
    try { await this.db.auditLog?.create({ data }); } catch { /* best effort */ }
  }

  /** rt548: the tenant's money and trade — a Vietnamese café reads đồng and café words, never dollars. */
  private async shopOf(tenantId: string): Promise<{ cur: AdsCurrency; market: string; restaurant: boolean; cafe: boolean; name: string; businessType: string }> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, market: true, businessType: true } }).catch(() => null);
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: 'industry' }, select: { value: true } }).catch(() => null);
    const key = String((ind?.value as { key?: string } | null)?.key ?? ind?.value ?? '').toUpperCase();
    const market = String(t?.market ?? '').toUpperCase();
    const restaurant = String(t?.businessType ?? '') === 'RESTAURANT';
    return { cur: currencyOf(market), market, restaurant, cafe: restaurant && key === 'CAFE', name: String(t?.name ?? ''), businessType: String(t?.businessType ?? '') };
  }

  async configOf(tenantId: string, cur?: AdsCurrency): Promise<AdsProposalConfig> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: ADS_PROPOSAL_KEY }, select: { value: true } }).catch(() => null);
    return proposalFor(row?.value ?? {}, cur ?? (await this.shopOf(tenantId)).cur);
  }

  private async save(tenantId: string, cfg: AdsProposalConfig) {
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: ADS_PROPOSAL_KEY } },
      create: { tenantId, key: ADS_PROPOSAL_KEY, value: cfg as never },
      update: { value: cfg as never },
    });
  }

  /** The salon's own average ticket over the last 120 days of finished bookings. */
  private async ticketOf(tenantId: string, cur: AdsCurrency = 'USD'): Promise<number | null> {
    const rows: Row[] = await this.db.appointment.findMany({
      where: { tenantId, status: 'COMPLETED', priceCents: { gt: 0 }, startTime: { gte: new Date(Date.now() - 120 * 24 * 3600 * 1000) } },
      select: { priceCents: true }, take: 2000,
    }).catch(() => []);
    return averageTicket(rows.map((r) => Number(r.priceCents)), cur);
  }

  /** rt388: is this salon ready for ads — from its own Google rating, booking page and returning customers. All reads scoped to the one salon. */
  async readinessFor(tenantId: string, cfg: AdsProposalConfig, restaurant: boolean) {
    const now = new Date();
    // each read on its own: one failing never hides the others (and never the page)
    const safe = <T,>(f: () => Promise<T>, d: T): Promise<T> => Promise.resolve().then(f).catch(() => d);
    const month = new Date(now.getTime() - 30 * 86_400_000);
    const [g, svc, zero, staff, visits, reminders, posts] = await Promise.all([
      safe<Row>(() => this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'googleReviews' } }, select: { value: true } }), null),
      safe<number>(() => this.db.service.count({ where: { tenantId, isActive: true, walkInOnly: false } }), 0),
      safe<number>(() => this.db.service.count({ where: { tenantId, isActive: true, walkInOnly: false, durationMinutes: { lte: 0 } } }), 0),
      safe<number>(() => this.db.staffMember.count({ where: { tenantId, isActive: true, takesAppointments: true } }), 0),
      safe<Row[]>(() => this.db.appointment.findMany({
        where: { tenantId, status: 'COMPLETED', startTime: { gte: new Date(now.getTime() - 240 * 86_400_000) } },
        select: { customerId: true, startTime: true }, take: 8000,
      }), []),
      // rt389: proof of the groundwork already running — counted, scoped to this salon
      safe<number>(() => this.db.appointment.count({ where: { tenantId, remind1SentAt: { gte: month } } }), 0),
      safe<number>(() => this.db.scheduledPost.count({ where: { tenantId, status: 'posted', scheduledAt: { gte: month } } }), 0),
    ]);
    const gv = (g?.value ?? {}) as { connected?: boolean; googleRating?: number | null; googleTotal?: number | null };
    const rating = gv.connected && typeof gv.googleRating === 'number' ? gv.googleRating : null;
    const reviews = rating !== null && typeof gv.googleTotal === 'number' ? gv.googleTotal : null;
    const rr = returnRateOf((visits as Row[]).map((v) => ({ customerId: String(v.customerId), at: new Date(v.startTime) })), now);
    return readinessOf({ rating, reviews, services: Number(svc), zeroMinutes: Number(zero), staff: Number(staff), returnPct: rr.returnPct, firstTimers: rr.firstTimers, restaurant, reminders: Number(reminders), posts: Number(posts) }, cfg.readiness);
  }

  /** What the link shows — or nothing, while the team has not switched it on for this salon. */
  async viewForLink(tenantId: string) {
    const shop = await this.shopOf(tenantId);
    const cfg = await this.configOf(tenantId, shop.cur);
    if (!cfg.enabled) return { proposal: null };
    const t: Row = { name: shop.name, market: shop.market, businessType: shop.businessType };
    const own = cfg.ticket === null ? await this.ticketOf(tenantId, shop.cur) : null;
    return {
      proposal: {
        title: cfg.title, greetName: cfg.greetName, salonName: String(t?.name ?? ''), staffName: cfg.staffName, staffPhone: cfg.staffPhone,
        budget: cfg.budget, min: cfg.min, max: cfg.max,
        ticket: cfg.ticket ?? own ?? 55, ticketFrom: cfg.ticket !== null ? 'team' : own !== null ? 'bookings' : 'default',
        keepPct: cfg.keepPct, payer: cfg.payer,
        // rt382: always today's market rates — a config saved earlier kept older, pricier ones ($4.60 a click) and made every salon look worse
        rates: ratesFor(shop.cur), market: marketWord(t?.market),
        // rt548: every money field above is in this unit ('VND' = 1.000đ)
        currency: shop.cur, cafe: shop.cafe,
        // rt379: what a visit really leaves the salon, by line of business unless the team set the salon's own
        kind: t?.businessType === 'RESTAURANT' ? 'restaurant' : 'salon',
        economics: cleanEconomics(cfg.economics ?? {}, (shop.cur === 'VND' ? ECONOMICS_VN : ECONOMICS)[t?.businessType === 'RESTAURANT' ? 'RESTAURANT' : 'SALON']),
        // rt388: the salon's own readiness and the trial the team offers
        readiness: await this.readinessFor(tenantId, cfg, t?.businessType === 'RESTAURANT'),
        trial: { days: cfg.trialDays, daily: cfg.trialDaily, stop: cfg.stopCost },
        // rt389: only what the team ticked as done
        prep: prepItems(cfg, { restaurant: t?.businessType === 'RESTAURANT', metric: shop.market === 'CA' || shop.market === 'AU', vn: shop.cur === 'VND', cafe: shop.cafe }),
        decision: cfg.decision,
      },
    };
  }

  /** rt381: the letter read aloud by the AI voice, for one budget — cached, built from the salon's own plan only. */
  private voiceCache = new Map<string, Buffer>();
  async voiceFor(tenantId: string, budgetRaw: unknown, langRaw: unknown): Promise<Buffer> {
    const shop = await this.shopOf(tenantId);
    const cfg = await this.configOf(tenantId, shop.cur);
    if (!cfg.enabled) throw new NotFoundException('Kế hoạch này không còn.');
    void budgetRaw; // rt388: the letter reads the team's trial terms, not a budget from the visitor
    const lang = langRaw === 'en' ? 'en' : 'vi';
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true } }).catch(() => null);
    const ready = (await this.readinessFor(tenantId, cfg, t?.businessType === 'RESTAURANT')).ready;
    const text = trialSpeech(cfg.greetName, cfg.staffName, ready, { days: cfg.trialDays, daily: cfg.trialDaily, stop: cfg.stopCost }, lang, { cur: shop.cur, food: shop.restaurant });
    const key = `${tenantId}|${lang}|${text}`;
    const hit = this.voiceCache.get(key);
    if (hit) return hit;
    const { wav } = await synthVoice({
      text, voice: 'Sulafat',
      style: lang === 'vi'
        ? 'Giọng nữ người Việt miền Nam, ấm áp, nói chậm và rõ như đang nói chuyện thân tình với chủ tiệm lớn tuổi.'
        : 'A warm, friendly female voice, speaking slowly and clearly to a small-business owner.',
    });
    if (this.voiceCache.size > 200) this.voiceCache.delete(this.voiceCache.keys().next().value as string);
    this.voiceCache.set(key, wav);
    return wav;
  }

  /** The owner's answer from the link. The team hears about it in the salon's chat. */
  async decideFromLink(tenantId: string, body: unknown) {
    const cfg = await this.configOf(tenantId);
    if (!cfg.enabled) throw new NotFoundException('Kế hoạch này không còn — nhắn đội Lumio nhé.');
    let decision;
    try { decision = cleanDecision(cfg, body, new Date()); } catch (e) { throw new BadRequestException(e instanceof Error ? e.message : 'Không hợp lệ'); }
    await this.save(tenantId, { ...cfg, decision });
    await this.audit({ tenantId, userId: null, action: decision.choice === 'approve' ? 'ads.proposal_approved' : 'ads.proposal_callback', resourceType: 'ads_proposal', metadata: { by: decision.by, budget: decision.budget, plan: decision.plan ?? null } });
    // rt393e: the team reads what was agreed — the groundwork carries no daily amount
    const msg = decision.choice !== 'approve' ? 'Nhờ gọi lại về kế hoạch quảng cáo'
      : decision.plan === 'foundation' ? 'Đồng ý làm phần nền trước (review, Google Maps, đặt hẹn online, nhắc lịch) — chưa chạy quảng cáo'
        : `Đồng ý chạy quảng cáo đều mỗi ngày: ${moneyText(decision.budget, cfg.currency ?? 'USD')}/ngày (khoảng ${moneyText(decision.budget * 30, cfg.currency ?? 'USD')}/tháng)`;
    void this.chat?.alertTeam(tenantId, 'general', msg, decision.by).catch(() => undefined);
    return { ok: true, decision };
  }

  // ---- the team (logged in) ------------------------------------------------

  private tenantOf(user: AuthenticatedUser): string {
    const t = resolveTenantScope(user);
    if (!t) throw new ForbiddenException('Chọn tiệm trước.');
    return t;
  }

  private isTeam(user: AuthenticatedUser): boolean {
    return user.role === UserRole.SUPER_ADMIN || !!user.supportSession;
  }

  async getForUser(user: AuthenticatedUser) {
    const tenantId = this.tenantOf(user);
    const cfg = await this.configOf(tenantId);
    const shop = await this.shopOf(tenantId);
    return { config: cfg, ownTicket: await this.ticketOf(tenantId, shop.cur), canEdit: this.isTeam(user), currency: shop.cur };
  }

  async saveForUser(user: AuthenticatedUser, body: unknown) {
    if (!this.isTeam(user)) throw new ForbiddenException('Chỉ đội Lumio soạn kế hoạch quảng cáo.');
    const tenantId = this.tenantOf(user);
    const before = await this.configOf(tenantId);
    const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    // The owner's answer is the owner's: the team cannot write one, only clear it to ask again.
    const next = cleanProposal({ ...o, currency: before.currency, decision: o.clearDecision === true ? null : undefined }, before); // rt548: the unit follows the tenant's market, never the form
    await this.save(tenantId, next);
    await this.audit({ tenantId, userId: user.userId, action: 'ads.proposal_saved', resourceType: 'ads_proposal', metadata: { enabled: next.enabled, budget: next.budget } });
    return { config: next };
  }
}
