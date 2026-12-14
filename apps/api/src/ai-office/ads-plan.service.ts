import { applyCommand, type Command, COMMAND_MAX, COMMAND_SYSTEM, mergeCommand, parseCommand } from './ads-command';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StaffRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { decryptSecret } from '../payments-hub/crypto.util';
import { getJson } from '../marketing/connectors/social-connector.interface';
import { bookingLinkFor } from '../common/booking-link';
import { addDaysToKey, dayKeyTz, wallTimeToUtcTz } from '../common/salon-time';
import { currentApproved } from './ads-watch';
import { type MetaCall, type PlanInput, fillIds, metaCalls, planProblems, shouldPause, writesEnabled } from './ads-plan';
import { type SalonFacts, ANALYST_SYSTEM, analystPrompt, pickPhoto, suggestion } from './ads-analyst';
import { agentModel, forModel } from '../common/ai-model';
import { firstJson } from './ads-json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const G = () => 'https://graph.facebook.com/' + (process.env.META_GRAPH_VERSION || 'v21.0');

/**
 * rt363 — Khoa's ad plans through Meta's Marketing API (rules: ./ads-plan.ts).
 * Owner/manager may draft; only the owner approves, starts or stops. Every
 * query is fenced by the caller's tenant; the token never leaves this class.
 */
@Injectable()
export class AdsPlanService {
  private readonly log = new Logger(AdsPlanService.name);

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No tenant context');
    if (user.role === UserRole.STAFF && user.staffRole !== StaffRole.MANAGER) throw new ForbiddenException('Chỉ chủ tiệm hoặc quản lý mới mở được mục này.');
    return tenantId;
  }

  private ownerOnly(user: AuthenticatedUser) {
    if (user.role !== UserRole.SALON_ADMIN && user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Chỉ chủ tiệm mới duyệt, bật hoặc dừng quảng cáo.');
  }

  private async tz(tenantId: string): Promise<string> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } }).catch(() => null);
    return String(t?.timezone || 'UTC');
  }

  private async approvedOf(tenantId: string, tz: string) {
    const tasks: Row[] = await this.db.aiTask.findMany({
      where: { tenantId, kind: 'ad_budget', status: 'approved' }, orderBy: { decidedAt: 'desc' }, take: 5,
      select: { title: true, payload: true, decidedAt: true },
    }).catch(() => []);
    return currentApproved(tasks, (d) => dayKeyTz(d, tz));
  }

  /** The connected ad account and its token — or why there is none. Never returned to a caller. */
  private async account(tenantId: string): Promise<{ act: string; token: string } | null> {
    const conn: Row = await this.db.marketingChannelConnection.findUnique({ where: { tenantId_platform: { tenantId, platform: 'meta' } } }).catch(() => null);
    if (!conn?.credentialEnc || !conn.externalAccountId || conn.status === 'REVOKED') return null;
    let token = '';
    try { token = (JSON.parse(decryptSecret(conn.credentialEnc)) as { token?: string }).token ?? ''; } catch { token = ''; }
    if (!token) return null;
    const id = String(conn.externalAccountId).trim();
    return { act: id.startsWith('act_') ? id : `act_${id}`, token };
  }

  private async scopes(token: string): Promise<string[]> {
    const r = await getJson(`${G()}/me/permissions?access_token=${encodeURIComponent(token)}`).catch(() => ({ ok: false, status: 0, json: null }));
    const rows = ((r.json as { data?: { permission: string; status: string }[] } | null)?.data ?? []);
    return rows.filter((x) => x.status === 'granted').map((x) => x.permission);
  }

  private async defaults(tenantId: string) {
    const [t, extra, page, link]: Row[] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true } }).catch(() => null),
      this.db.setting.findFirst({ where: { tenantId, key: 'company_extra' }, select: { value: true } }).catch(() => null),
      this.db.messengerPage.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' }, select: { pageId: true } }).catch(() => null),
      // rt407: an ad never points at a Lumio booking page the salon does not use.
      bookingLinkFor(this.prisma, tenantId).catch(() => ({ url: null })),
    ]);
    return {
      address: String((extra?.value as { address?: string } | null)?.address ?? ''),
      destination: String(link?.url ?? ''),
      pageId: page?.pageId ? String(page.pageId) : null,
      salon: String(t?.name ?? ''),
    };
  }

  // ------------------------------------------------------------------ read

  async list(user: AuthenticatedUser) {
    const tenantId = this.scope(user);
    const tz = await this.tz(tenantId);
    const [plans, approved, d, acc]: Row[] = await Promise.all([
      this.db.adPlan.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 30 }).catch(() => []),
      this.approvedOf(tenantId, tz),
      this.defaults(tenantId),
      this.account(tenantId),
    ]);
    return {
      canDecide: user.role === UserRole.SALON_ADMIN || user.role === UserRole.SUPER_ADMIN,
      connected: !!acc,
      hasPage: !!d.pageId,
      writesOn: process.env.META_ADS_WRITE_ENABLED === 'true',
      approved,
      defaults: { address: d.address, destination: d.destination, startDay: addDaysToKey(dayKeyTz(new Date(), tz), 1), radiusMi: 6, ageMin: 20, ageMax: 60, gender: 'women' },
      plans: plans.map((p: Row) => ({
        id: p.id, name: p.name, status: p.status, input: p.input, lastError: p.lastError ?? null,
        approvedAt: p.approvedAt ? new Date(p.approvedAt).toISOString() : null, launchedAt: p.launchedAt ? new Date(p.launchedAt).toISOString() : null,
        problems: planProblems(p.input as PlanInput, approved), calls: p.status === 'dry_run' ? p.calls : null,
      })),
    };
  }

  // --------------------------------------------------------------- analyst

  /**
   * rt405: the analyst's first plan for THIS salon, from its own facts. Nothing
   * is saved: the form is filled, the owner reads, edits, saves and approves.
   */
  async suggest(user: AuthenticatedUser, body: Record<string, unknown> = {}) {
    const tenantId = this.scope(user);
    const tz = await this.tz(tenantId);
    const [t, d, approved, services, reviews, assets]: Row[] = await Promise.all([
      this.db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true } }).catch(() => null),
      this.defaults(tenantId),
      this.approvedOf(tenantId, tz),
      this.db.service.findMany({ where: { tenantId, isActive: true }, select: { name: true, priceCents: true }, orderBy: { name: 'asc' }, take: 40 }).catch(() => []),
      this.db.setting.findFirst({ where: { tenantId, key: 'googleReviews' }, select: { value: true } }).catch(() => null),
      this.db.autopilotAsset.findMany({ where: { tenantId, mediaType: 'photo', status: { in: ['ready', 'used'] } }, orderBy: { createdAt: 'desc' }, take: 60,
        select: { url: true, mediaType: true, category: true, subject: true, quality: true, flags: true, faceOk: true, status: true } }).catch(() => []),
    ]);
    const g = (reviews?.value ?? {}) as { googleRating?: number | null; googleTotal?: number | null };
    const facts: SalonFacts = {
      salon: String(t?.name ?? d.salon ?? ''), businessType: String(t?.businessType ?? 'SALON'), trade: '',
      address: d.address, destination: d.destination,
      services: (services as Row[]).map((s) => ({ name: String(s.name), priceCents: Number(s.priceCents) || 0 })),
      googleRating: typeof g.googleRating === 'number' ? g.googleRating : null, googleTotal: typeof g.googleTotal === 'number' ? g.googleTotal : null,
      photo: pickPhoto(assets as never), startDay: addDaysToKey(dayKeyTz(new Date(), tz), 1),
    };
    // rt408: the owner's own sentence. Rules read the numbers, a model may only fill what the rules missed, a plan's limits always hold.
    const text = String(body?.command ?? '').replace(/\s+/g, ' ').trim().slice(0, COMMAND_MAX);
    const today = dayKeyTz(new Date(), tz);
    let cmd: Command = {};
    if (text) {
      const ruled = parseCommand(text, today, facts.services.map((s) => s.name));
      cmd = mergeCommand(ruled, await this.askAnalyst(tenantId, text, COMMAND_SYSTEM, 200), text);
    }
    const ai = await this.askAnalyst(tenantId, analystPrompt(facts) + (cmd.focus ? `\nThe owner wants this ad to promote: ${cmd.focus}` : ''));
    const base = suggestion(facts, approved, ai);
    const laid = applyCommand(base.input, cmd, today);
    const setsBudget = cmd.dailyCents != null || cmd.totalCents != null || cmd.days != null;
    const out = {
      ...base, input: laid.input, understood: laid.understood, adjusted: laid.adjusted, command: text,
      why: setsBudget ? ['Ngân sách và số ngày theo câu lệnh của anh/chị. Bấm "Đồng ý" là duyệt đúng mức này, không hơn.', ...base.why.slice(1)] : base.why,
    };
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_suggested', resourceType: 'ad_plan', resourceId: tenantId, metadata: { wordsBy: out.wordsBy, missing: out.missing.length, command: text ? text.slice(0, 200) : undefined, understood: laid.understood.length } });
    return out;
  }

  private async askAnalyst(tenantId: string, prompt: string, system: string = ANALYST_SYSTEM, maxTokens = 400): Promise<Record<string, unknown> | null> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(forModel({ model: agentModel(), max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] })),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { content?: { text?: string }[] };
      return firstJson((data.content ?? []).map((c) => c.text ?? '').join(''));
    } catch { return null; }
  }

  // ------------------------------------------------------------------ write

  private clean(raw: Record<string, unknown>): PlanInput {
    const s = (k: string, max = 300) => String(raw[k] ?? '').trim().slice(0, max);
    const n = (k: string) => Math.round(Number(raw[k]));
    return {
      name: s('name', 80) || 'Quảng cáo đặt lịch', dailyCents: n('dailyCents'), days: n('days'), startDay: s('startDay', 10),
      address: s('address', 200), radiusMi: Number(raw.radiusMi), ageMin: n('ageMin'), ageMax: n('ageMax'), gender: s('gender', 8) || 'all',
      destination: s('destination', 500), message: s('message', 1200), headline: s('headline', 80), imageUrl: s('imageUrl', 500),
    };
  }

  async create(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const input = this.clean(body ?? {});
    const row: Row = await this.db.adPlan.create({ data: { tenantId, name: input.name, status: 'draft', input: input as never } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_created', resourceType: 'ad_plan', resourceId: row.id, metadata: { dailyCents: input.dailyCents, days: input.days } });
    return { id: row.id };
  }

  /**
   * rt406 — ONE "ĐỒNG Ý" FOR THE BUDGET AND THE PLAN. The owner is shown the
   * plan with its daily budget, its days and its total, and presses once: that
   * press IS the budget approval and the plan approval (owner only, both
   * audited). Nothing is spent by this; the campaign is still built as a draft
   * and published by the owner.
   */
  async quick(user: AuthenticatedUser, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    if (body?.agree !== true) throw new BadRequestException('Cần anh/chị bấm đồng ý với ngân sách và kế hoạch.');
    const input = this.clean((body?.input ?? {}) as Record<string, unknown>);
    const tz = await this.tz(tenantId);
    // The approval this press gives: exactly this daily amount for exactly these days, starting today.
    const until = addDaysToKey(dayKeyTz(new Date(), tz), Math.max(1, input.days) - 1 + daysBetween(dayKeyTz(new Date(), tz), input.startDay));
    const span = daysBetween(dayKeyTz(new Date(), tz), until) + 1;
    const approved = { dailyCents: input.dailyCents, until, title: `Quảng cáo ${input.name}` };
    const problems = planProblems(input, approved);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const task: Row = await this.db.aiTask.create({
      data: {
        tenantId, agentKey: 'khoa', kind: 'ad_budget', title: approved.title, status: 'approved',
        detail: `${(input.dailyCents / 100).toFixed(2)}/ngày × ${input.days} ngày = tối đa ${((input.dailyCents * input.days) / 100).toFixed(2)}. Chủ tiệm đồng ý khi duyệt kế hoạch.`,
        payload: { dailyCents: input.dailyCents, days: span } as never, createdBy: user.userId ?? null, decidedBy: user.userId ?? null, decidedAt: new Date(),
      },
    });
    const row: Row = await this.db.adPlan.create({ data: { tenantId, name: input.name, status: 'approved', input: input as never, approvedAt: new Date(), approvedBy: user.email ?? 'owner' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.budget_approved', resourceType: 'ai_task', resourceId: task.id, metadata: { dailyCents: input.dailyCents, days: input.days, totalCents: input.dailyCents * input.days } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_approved', resourceType: 'ad_plan', resourceId: row.id, metadata: { quick: true } });
    return { id: row.id };
  }

  async update(user: AuthenticatedUser, id: string, body: Record<string, unknown>) {
    const tenantId = this.scope(user);
    const p: Row = await this.db.adPlan.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!p) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (!['draft', 'approved', 'dry_run'].includes(p.status)) throw new BadRequestException('Kế hoạch đã chạy — dừng rồi tạo kế hoạch mới.');
    const input = this.clean({ ...(p.input as object), ...(body ?? {}) });
    // Any change takes the owner's yes away: they approve what will actually run.
    await this.db.adPlan.updateMany({ where: { id: p.id, tenantId }, data: { name: input.name, input: input as never, status: 'draft', approvedAt: null, approvedBy: null, calls: null } });
    return { ok: true };
  }

  async approve(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const p: Row = await this.db.adPlan.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!p) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (p.status !== 'draft') throw new BadRequestException('Kế hoạch không ở trạng thái nháp.');
    const problems = planProblems(p.input as PlanInput, await this.approvedOf(tenantId, await this.tz(tenantId)));
    if (problems.length) throw new BadRequestException(problems.join(' '));
    await this.db.adPlan.updateMany({ where: { id: p.id, tenantId, status: 'draft' }, data: { status: 'approved', approvedAt: new Date(), approvedBy: user.email ?? 'owner' } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_approved', resourceType: 'ad_plan', resourceId: p.id });
    return { ok: true };
  }

  /**
   * "Bật chạy". With writes off (or Meta not granting ads_management) this is a
   * dry run: the four requests are built and stored for the owner to see,
   * nothing is sent. With writes on: build paused, then switch on.
   */
  async launch(user: AuthenticatedUser, id: string) {
    const tenantId = this.scope(user);
    this.ownerOnly(user);
    const p: Row = await this.db.adPlan.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!p) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (!['approved', 'dry_run'].includes(p.status)) throw new BadRequestException('Chủ tiệm cần duyệt kế hoạch trước.');
    const tz = await this.tz(tenantId);
    const input = p.input as PlanInput;
    const problems = planProblems(input, await this.approvedOf(tenantId, tz));
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const d = await this.defaults(tenantId);
    const acc = await this.account(tenantId);
    const startIso = wallTimeToUtcTz(input.startDay, '00:00', tz).toISOString();
    const endIso = wallTimeToUtcTz(addDaysToKey(input.startDay, input.days - 1), '23:59', tz).toISOString();
    const calls = metaCalls(input, { act: acc?.act ?? 'act_<chưa nối>', pageId: d.pageId ?? '<chưa nối Page>', startIso, endIso });
    const gate = acc ? writesEnabled(process.env, await this.scopes(acc.token)) : { ok: false, why: 'Tiệm chưa nối tài khoản quảng cáo Meta.' };
    if (!gate.ok || !acc || !d.pageId) {
      const why = gate.why ?? 'Tiệm chưa nối Facebook Page.';
      await this.db.adPlan.updateMany({ where: { id: p.id, tenantId }, data: { status: 'dry_run', calls: calls as never, lastError: why } });
      await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_dry_run', resourceType: 'ad_plan', resourceId: p.id, metadata: { why } });
      return { ok: true, dryRun: true, why };
    }
    const ids: Record<string, string> = {};
    try {
      for (const c of calls) {
        const out = await this.post(`${G()}/${c.path}`, fillIds(c.body, ids), acc.token);
        ids[`${c.step}_id`] = out.id;
      }
      // Built paused; the owner's press switches it on, ad → ad set → campaign.
      for (const objId of [ids.ad_id, ids.adset_id, ids.campaign_id]) await this.post(`${G()}/${objId}`, { status: 'ACTIVE' }, acc.token);
    } catch (e) {
      const msg = String(e instanceof Error ? e.message : e).slice(0, 300);
      // Anything half-built stays PAUSED; say so.
      await this.db.adPlan.updateMany({ where: { id: p.id, tenantId }, data: { status: 'failed', lastError: msg, metaCampaignId: ids.campaign_id ?? null, metaAdsetId: ids.adset_id ?? null, metaAdId: ids.ad_id ?? null } });
      await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_failed', resourceType: 'ad_plan', resourceId: p.id, metadata: { msg } });
      throw new BadRequestException(`Meta từ chối: ${msg}`);
    }
    await this.db.adPlan.updateMany({ where: { id: p.id, tenantId }, data: { status: 'live', launchedAt: new Date(), lastError: null, metaCampaignId: ids.campaign_id, metaAdsetId: ids.adset_id, metaAdId: ids.ad_id, calls: calls as never } });
    await this.audit.log({ tenantId, userId: user.userId, action: 'ads.plan_live', resourceType: 'ad_plan', resourceId: p.id, metadata: { campaign: ids.campaign_id } });
    return { ok: true, dryRun: false };
  }

  /** Stop: pause the campaign on Meta (if it exists), mark the plan. */
  async stop(user: AuthenticatedUser | null, id: string, tenantIdArg?: string, why = 'Chủ tiệm dừng.') {
    const tenantId = user ? this.scope(user) : String(tenantIdArg);
    if (user) this.ownerOnly(user);
    const p: Row = await this.db.adPlan.findFirst({ where: { id: String(id ?? ''), tenantId } });
    if (!p) throw new NotFoundException('Không tìm thấy kế hoạch.');
    if (p.metaCampaignId) {
      const acc = await this.account(tenantId);
      if (acc) await this.post(`${G()}/${p.metaCampaignId}`, { status: 'PAUSED' }, acc.token).catch((e) => this.log.warn(`pause ${p.id}: ${String(e)}`));
    }
    await this.db.adPlan.updateMany({ where: { id: p.id, tenantId }, data: { status: p.metaCampaignId ? 'paused' : 'stopped', lastError: why } });
    await this.audit.log({ tenantId, userId: user?.userId ?? null, action: 'ads.plan_stopped', resourceType: 'ad_plan', resourceId: p.id, metadata: { why } });
    return { ok: true };
  }

  /** The daily rail: pause a live plan that overspent yesterday (only ever stops spending). */
  async guard(): Promise<number> {
    const live: Row[] = await this.db.adPlan.findMany({ where: { status: 'live', metaCampaignId: { not: null } }, take: 500 }).catch(() => []);
    let n = 0;
    for (const p of live) {
      const acc = await this.account(p.tenantId);
      if (!acc) continue;
      const r = await getJson(`${G()}/${p.metaCampaignId}/insights?fields=spend&date_preset=yesterday&access_token=${encodeURIComponent(acc.token)}`).catch(() => ({ ok: false, status: 0, json: null }));
      const spend = Math.round(Number(((r.json as { data?: { spend?: string }[] } | null)?.data?.[0]?.spend) ?? 0) * 100);
      if (shouldPause({ status: p.status, dailyCents: (p.input as PlanInput).dailyCents }, spend)) {
        await this.stop(null, p.id, p.tenantId, `Khoa tạm dừng: hôm qua chi ${(spend / 100).toFixed(2)}, vượt 115% ngân sách ngày.`).catch(() => undefined);
        n += 1;
      }
    }
    return n;
  }

  private async post(url: string, body: Record<string, unknown>, token: string): Promise<{ id: string }> {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) form.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    form.set('access_token', token);
    const res = await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
    const json = (await res.json().catch(() => ({}))) as { id?: string; success?: boolean; error?: { message?: string; error_user_msg?: string } };
    if (!res.ok || json.error) throw new Error(json.error?.error_user_msg || json.error?.message || `HTTP ${res.status}`);
    return { id: String(json.id ?? '') };
  }
}

export type { MetaCall };

/** Whole days from one YYYY-MM-DD to another (0 when the same day; never negative). */
export function daysBetween(a: string, b: string): number {
  const n = Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86_400_000);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
