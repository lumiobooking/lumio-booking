import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { dayKeyTz } from '../common/salon-time';
import { GrowthService } from '../growth/growth.service';
import { isLumioTeam } from '../growth/team-only.guard';
import { PrismaService } from '../prisma/prisma.service';
import { capsFor, levelOf } from '../support/support-scope';
import { cleanTeam } from '../support/support-teams';
import { AUTOPILOT_KEY, cleanSettings } from './autopilot';
import { PlanDraftService } from './plan-draft.service';
import { PLAN_SHEET_KEY } from './plan-sheet';
import { START_KEY, cleanStart, startSteps, weekOf, type StartStep } from './shop-start';
import { SocialPublishService } from './social-publish.service';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface StartView { state: 'new' | 'on' | 'off'; /** rt748, a running shop: posts a month when its package is not by the week, and why no plan is being written (null = it is) */ perMonth?: number; stuck?: { vi: string; en: string; href: string } | null; ready: boolean; week: { photos: number; videos: number } | null; steps: StartStep[] }

/** rt746 — starting a new shop (shop-start.ts). The Lumio team only; one shop at a time, always the one in the token. */
@Injectable()
export class ShopStartService {
  private readonly log = new Logger(ShopStartService.name);
  constructor(private readonly prisma: PrismaService, private readonly growth: GrowthService, private readonly drafts: PlanDraftService, private readonly publisher: SocialPublishService, @Optional() private readonly audit?: AuditService) {}
  private get db(): Row { return this.prisma as Row; }

  private team(user: AuthenticatedUser): string {
    if (!isLumioTeam(user)) throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    if (!user.tenantId) throw new BadRequestException('Mở một tiệm trước.');
    return user.tenantId;
  }

  /** Has this shop's plan ever been laid out, or its auto posting turned on? The same signs the daily plan goes by. */
  private async stateOf(tenantId: string): Promise<StartView['state']> {
    const [own, sheet, ap] = await Promise.all([
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: START_KEY } }, select: { value: true } }),
      this.db.setting.findFirst({ where: { tenantId, key: { startsWith: `${PLAN_SHEET_KEY}:` } }, select: { id: true } }),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: AUTOPILOT_KEY } }, select: { value: true } }),
    ]);
    const saved = cleanStart(own?.value); if (saved) return saved.state;
    return sheet || cleanSettings(ap?.value ?? null).mode !== 'off' ? 'on' : 'new';
  }

  private async viewOf(tenantId: string): Promise<StartView> {
    const state = await this.stateOf(tenantId);
    if (state === 'off') return { state, ready: false, week: null, steps: [] };
    if (state === 'on') {
      const g = await this.growth.startFacts(tenantId); const hold = g.gate.ok ? null : startSteps({ active: true, gate: g.gate, trade: g.trade, packageSet: true, channels: { facebook: false, instagram: false, google: false, tiktok: false }, logo: true, photos: 0, videos: 0 }).find((s) => s.key === 'trade')!;
      return { state, ready: false, week: g.week, perMonth: g.perMonth, stuck: hold && { ...hold.note, href: hold.href! }, steps: [] };
    }
    const [t, plan, channels, photos, videos] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { status: true, branding: true } }),
      this.growth.startFacts(tenantId), this.publisher.connectedNow(tenantId),
      this.db.autopilotAsset.count({ where: { tenantId, status: 'ready', purgedAt: null, mediaType: 'photo' } }), this.db.autopilotAsset.count({ where: { tenantId, status: 'ready', purgedAt: null, mediaType: 'video' } }),
    ]);
    const steps = startSteps({ active: t?.status === 'ACTIVE', gate: plan.gate, trade: plan.trade, packageSet: plan.packageSet, channels, logo: /^https:\/\//i.test(String((t?.branding as Row)?.logoUrl ?? '')), photos, videos });
    return { state, ready: steps.every((s) => s.ok || !s.must), week: plan.week, steps };
  }

  view(user: AuthenticatedUser): Promise<StartView> { return this.viewOf(this.team(user)); }

  /**
   * The button. The plan of this month and the two after it is laid out at once (no AI, seconds); the first posts are
   * then written in the background, as many as one morning's run makes. Pressed twice, it starts once.
   */
  async begin(user: AuthenticatedUser, body: unknown): Promise<{ ok: true; days: number; already?: true }> {
    const tenantId = this.team(user); const now = await this.viewOf(tenantId);
    if (now.state === 'on') return { ok: true, days: 0, already: true };
    const week = weekOf((body as Row)?.week); const v = now.state === 'off' ? null : now;
    if (!v) throw new BadRequestException('Tiệm này đang đánh dấu không làm content. Bấm "Bật lại" trước.');
    const lacking = v.steps.filter((s) => s.must && !s.ok && !(s.key === 'package' && week));
    if (lacking.length) throw new BadRequestException(`Còn thiếu: ${lacking.map((s) => s.label.vi).join(', ')}.`);
    const by = String(user.email ?? 'Lumio').split('@')[0].slice(0, 60);
    // the claim: a second press finds the row there and stops
    try { await this.db.setting.create({ data: { tenantId, key: START_KEY, value: { state: 'on', at: new Date().toISOString(), by } } }); }
    catch (e) { if ((e as Row)?.code === 'P2002') return { ok: true, days: 0, already: true }; throw e; }
    let days = 0;
    try {
      if (week) await this.growth.setPostsPerMonth(tenantId, user.userId ?? null, 15, week);
      const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
      const [y, m] = dayKeyTz(new Date(), t?.timezone || 'UTC').split('-').map(Number);
      for (let i = 0; i < 3; i += 1) days += (await this.growth.fillPlanFor(tenantId, new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7), 'Lumio')).added;
      if (!days) throw new BadRequestException('Chưa lên được ngày nào trong plan. Kiểm tra lại ngành và gói bài.');
    } catch (e) {
      await this.db.setting.deleteMany({ where: { tenantId, key: START_KEY } }).catch(() => undefined); // not started: the button stays
      throw e;
    }
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: 'content.shop_started', resourceType: 'setting', resourceId: START_KEY, metadata: { days, week } }).catch(() => undefined);
    void this.drafts.startShop(tenantId).then((n) => this.log.log(`Shop started ${tenantId}: ${days} days, ${n} posts drafted.`)).catch((e) => this.log.warn(`shop start ${tenantId}: ${(e as Error).message}`));
    return { ok: true, days };
  }

  /** "Tiệm này không làm content": it leaves the list and the daily plan never starts it. Taken back the same way. */
  private async mark(tenantId: string, off: boolean, user: AuthenticatedUser): Promise<{ ok: true }> {
    const state = await this.stateOf(tenantId);
    if (off) {
      if (state === 'on') throw new BadRequestException('Tiệm này đã vận hành rồi.');
      const value = { state: 'off', at: new Date().toISOString(), by: String(user.email ?? 'Lumio').split('@')[0].slice(0, 60) };
      await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: START_KEY } }, create: { tenantId, key: START_KEY, value }, update: { value } });
    } else if (state === 'off') await this.db.setting.deleteMany({ where: { tenantId, key: START_KEY } });
    await this.audit?.log({ tenantId, userId: user.userId ?? null, action: off ? 'content.shop_start_off' : 'content.shop_start_reopened', resourceType: 'setting', resourceId: START_KEY }).catch(() => undefined);
    return { ok: true };
  }
  setOff(user: AuthenticatedUser, off: unknown) { return this.mark(this.team(user), off === true, user); }

  // ---- the agency page (no shop open): platform staff only

  private async staff(user: AuthenticatedUser): Promise<{ all: boolean; team: string | null; marketing: boolean }> {
    if (user.role !== UserRole.SUPER_ADMIN && (user.role as string) !== 'SUPPORT') throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    const me: Row = user.userId ? await this.db.user.findUnique({ where: { id: user.userId }, select: { supportTeam: true, supportLevel: true, supportCaps: true } }).catch(() => null) : null;
    const boss = user.role === UserRole.SUPER_ADMIN; const team = cleanTeam(me?.supportTeam) || null;
    return { all: boss && !team, team, marketing: boss || capsFor(levelOf(me?.supportLevel ?? null), me?.supportCaps ?? null).includes('marketing' as never) };
  }

  /** rt747: my team's shops, and those no team has yet — a new shop is usually not given to a team when it has to be started. */
  private seen(me: { all: boolean; team: string | null }): Row { return me.all ? {} : { OR: [...(me.team ? [{ supportTeam: me.team }] : []), { supportTeam: null }, { supportTeam: '' }] }; }

  /** Working shops of my team (and of none) nobody has started, newest first. Names only. */
  async waiting(user: AuthenticatedUser): Promise<{ items: { id: string; name: string; since: string; unassigned: boolean }[] }> {
    const me = await this.staff(user); if (!me.marketing) return { items: [] };
    const shops: Row[] = await this.db.tenant.findMany({ where: { deletedAt: null, status: 'ACTIVE', ...this.seen(me) }, select: { id: true, name: true, createdAt: true, supportTeam: true }, orderBy: { createdAt: 'desc' }, take: 2000 });
    if (!shops.length) return { items: [] };
    const rows: Row[] = await this.db.setting.findMany({ where: { tenantId: { in: shops.map((s) => s.id) }, OR: [{ key: { in: [START_KEY] } }, { key: { startsWith: `${PLAN_SHEET_KEY}:` } }] }, select: { tenantId: true }, distinct: ['tenantId'] });
    const autos: Row[] = await this.db.setting.findMany({ where: { tenantId: { in: shops.map((s) => s.id) }, key: AUTOPILOT_KEY }, select: { tenantId: true, value: true } });
    const known = new Set([...rows.map((r) => r.tenantId), ...autos.filter((a) => cleanSettings(a.value).mode !== 'off').map((a) => a.tenantId)]);
    return { items: shops.filter((s) => !known.has(s.id)).map((s) => ({ id: s.id, name: s.name, since: new Date(s.createdAt).toISOString(), unassigned: !cleanTeam(s.supportTeam) })) };
  }

  async setOffFor(user: AuthenticatedUser, tenantId: string): Promise<{ ok: true }> {
    const me = await this.staff(user); if (!me.marketing) throw new ForbiddenException('Tài khoản này không có quyền marketing.');
    const t: Row = await this.db.tenant.findFirst({ where: { id: tenantId, deletedAt: null, ...this.seen(me) }, select: { id: true } });
    if (!t) throw new NotFoundException('Không tìm thấy tiệm.');
    return this.mark(t.id, true, user);
  }
}
