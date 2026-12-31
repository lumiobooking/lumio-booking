import { boardWaiting } from '../content/program-board';
import { Injectable, NotFoundException, Optional, BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { cleanTeam } from '../support/support-teams';
import { INDUSTRY_KEY, industryDef, resolveIndustry } from '../common/industry';
import { GrowthService } from './growth.service';
import { TASKS_KEY } from './team-tasks';
import { PLAN_SHEET_KEY } from '../content/plan-sheet';
import { DUE_H, HOUR, STUCK_H } from './approval-watch';
import {
  buildToday, cleanDone, countToday, emptyFacts, sortToday, TODAY_DONE_KEY, type TodayFacts, type TodayItem,
} from './today-board';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const DAY = 86_400_000;

/**
 * rt530 — "Hôm nay" (one salon) and "Việc của tôi hôm nay" (every salon of my
 * team). Reads each salon's own rows, always filtered by that salon's id;
 * decides nothing itself (see ./today-board).
 */
/** The owner asked for a change, or agreed to a program the team has not started. */
export function programsWaiting(v: Row): TodayFacts['programs'] {
  if (v?.sent !== true) return null;
  if (v.ask?.note && v.ask.at) return { kind: 'ask', by: String(v.ask.by ?? 'Tiệm'), at: String(v.ask.at), note: String(v.ask.note) };
  // rt753: a line they want changed, or a level agreed and not switched over yet
  const open = (Object.values(v.edits ?? {}) as Row[]).filter((e) => e?.state === 'new' && e.at).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (open.length) return { kind: 'ask', by: String(open[0].by ?? 'Tiệm'), at: String(open[0].at), note: open[0].want ? String(open[0].want) : `${open.length} yêu cầu thay đổi chương trình` };
  const d = v.decision; if (!d?.at) return null;
  if (Array.isArray(v.due) && v.due.length) return { kind: 'agreed', by: String(d.by ?? 'Tiệm'), at: String(d.at), note: '' };
  if (Array.isArray(d.picks)) return boardWaiting(d.picks.map(String), v.run).length ? { kind: 'agreed', by: String(d.by ?? 'Tiệm'), at: String(d.at), note: '' } : null; // rt722: the nail board
  // rt713: the first 7 days run alone; the offer for new clients starts after them, so it is not late yet
  const rush: string[] = Array.isArray(d.rush) ? d.rush : [];
  const inWeek = rush.some((k) => { const r = v.run?.[k]; return r?.from && !r.to && Date.now() - Date.parse(`${r.from}T00:00:00Z`) < 8 * 86_400_000; });
  return [...rush, inWeek ? null : d.first, d.keep, d.card ? 'card' : null].some((k) => k && !v.run?.[k]) ? { kind: 'agreed', by: String(d.by ?? 'Tiệm'), at: String(d.at), note: '' } : null;
}

@Injectable()
export class TodayBoardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly growth: GrowthService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private get db(): Row { return this.prisma as Row; }

  private scope(user: AuthenticatedUser): string {
    const id = resolveTenantScope(user);
    if (!id) throw new NotFoundException('No tenant context');
    return id;
  }

  /** The facts of ONE salon. Every query carries `tenantId`. */
  async factsFor(tenantId: string, now = new Date(), withSteps = false): Promise<TodayFacts> {
    const f = emptyFacts();
    const soon = new Date(now.getTime() + 3 * DAY);
    const two = new Date(now.getTime() - 2 * DAY);
    const posts = this.db.scheduledPost;
    const open = { notIn: ['posted', 'cancelled', 'expired'] };
    const [held, failed, coming, unapproved, reviews, threads, follow, stock, planned, taskRow] = await Promise.all([
      posts.findMany({ where: { tenantId, heldAt: { not: null }, status: open }, select: { id: true, message: true, heldAt: true, scheduledAt: true }, orderBy: { heldAt: 'asc' }, take: 20 }).catch(() => []),
      posts.findMany({ where: { tenantId, status: 'failed', scheduledAt: { gte: new Date(now.getTime() - 7 * DAY) } }, select: { id: true, message: true, lastError: true, scheduledAt: true }, orderBy: { scheduledAt: 'desc' }, take: 20 }).catch(() => []),
      posts.findMany({ where: { tenantId, status: 'draft', heldAt: null, scheduledAt: { gte: new Date(now.getTime() - 3 * DAY), lte: soon } }, select: { id: true, message: true, stage: true, scheduledAt: true, designState: true, designSpec: true, updatedAt: true }, orderBy: { scheduledAt: 'asc' }, take: 30 }).catch(() => []),
      posts.findMany({ where: { tenantId, stage: 'ready', status: { in: ['draft', 'scheduled'] }, approvedAt: null, heldAt: null, scheduledAt: { gte: now, lte: soon }, OR: [{ reviewRequestedAt: { lte: two } }, { reviewRequestedAt: null, updatedAt: { lte: two } }] }, select: { id: true, message: true, reviewRequestedAt: true, updatedAt: true, scheduledAt: true }, orderBy: { scheduledAt: 'asc' }, take: 20 }).catch(() => []),
      this.db.googleReview.findMany({ where: { tenantId, status: 'NEEDS_ATTENTION', createdAt: { gte: new Date(now.getTime() - 14 * DAY) } }, select: { id: true, starRating: true, reviewerName: true, comment: true, reviewCreatedAt: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 10 }).catch(() => []),
      this.db.messengerThread.findMany({ where: { tenantId, status: 'open', handoff: true, lastCustomerAt: { gte: new Date(now.getTime() - DAY) } }, select: { id: true, senderName: true, lastText: true, lastCustomerAt: true, readAt: true, lastMessageAt: true }, orderBy: { lastCustomerAt: 'desc' }, take: 20 }).catch(() => []),
      this.db.messengerThread.findMany({ where: { tenantId, status: 'open', followUpAt: { lte: new Date(now.getTime() + DAY), gte: new Date(now.getTime() - 7 * DAY) } }, select: { id: true, senderName: true, followUpAt: true, followUpNote: true }, take: 10 }).catch(() => []),
      this.db.autopilotAsset.count({ where: { tenantId, status: { in: ['new', 'ready'] } } }).catch(() => null),
      posts.count({ where: { tenantId, status: open, scheduledAt: { gte: now, lte: new Date(now.getTime() + 14 * DAY) } } }).catch(() => 0),
      this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: TASKS_KEY } } }).catch(() => null),
    ]);
    // What the client actually wrote under each held post: the newest salon-side line.
    const asks: Row[] = held.length ? await this.db.contentMessage.findMany({
      where: { tenantId, side: 'salon', subject: { in: held.map((p: Row) => `post:${p.id}`) } },
      select: { subject: true, body: true, authorName: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 60,
    }).catch(() => []) : [];
    const askOf = new Map<string, Row>();
    for (const a of asks) if (!askOf.has(a.subject)) askOf.set(a.subject, a);
    f.held = held.map((p: Row) => {
      const a = askOf.get(`post:${p.id}`);
      return { id: p.id, preview: p.message, heldAt: iso(p.heldAt), scheduledAt: iso(p.scheduledAt) ?? '', ask: a?.body ?? null, by: a?.authorName ?? null };
    });
    // Plan days the client asked to change (this month and next), still as they were when asked.
    const thisMonth = now.toISOString().slice(0, 7);
    const nx = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
    const sheets: Row[] = await this.db.setting.findMany({ where: { tenantId, key: { in: [`${PLAN_SHEET_KEY}:${thisMonth}`, `${PLAN_SHEET_KEY}:${nx}`] } }, select: { value: true } }).catch(() => []);
    for (const sh of sheets) {
      for (const [day, e] of Object.entries((sh?.value ?? {}) as Record<string, Row>)) {
        const c = e?.client;
        if (!c || c.state !== 'change' || !c.at) continue;
        if (e.updatedAt && String(e.updatedAt) > String(c.at)) continue; // the team already changed it
        f.ideaChanges.push({ day, topic: String(e.topic ?? ''), note: String(c.note ?? ''), by: String(c.by ?? 'Tiệm'), at: String(c.at) });
      }
    }
    // rt712: the owner answered about the programs on the plan link and nothing is set up yet
    const plays: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: 'client_plays' } }, select: { value: true } }).catch(() => null);
    f.programs = programsWaiting(plays?.value);
    f.failed = failed.map((p: Row) => ({ id: p.id, preview: p.message, error: p.lastError ?? null, scheduledAt: iso(p.scheduledAt) ?? '' }));
    // rt710: a draft is a post nobody approved. Its hour gone by → it did not go out; within a day → now; else → still to finish
    const row = (p: Row) => ({ id: p.id, preview: p.message, stage: p.stage, scheduledAt: iso(p.scheduledAt) ?? '' });
    const at = (p: Row) => new Date(p.scheduledAt).getTime() - now.getTime();
    f.missed = coming.filter((p: Row) => at(p) <= 0).map(row);
    f.due = coming.filter((p: Row) => at(p) > 0 && at(p) <= DUE_H * HOUR).map(row);
    f.unfinished = coming.filter((p: Row) => at(p) > DUE_H * HOUR).map(row);
    // a video is drawn by an open designer page: one waiting for hours means none is open
    f.stuck = coming.filter((p: Row) => p.designState === 'todo' && p.designSpec?.kind === 'reel' && at(p) > 0 && now.getTime() - new Date(p.updatedAt).getTime() >= STUCK_H * HOUR).map(row);
    f.unapproved = unapproved.map((p: Row) => ({ id: p.id, preview: p.message, sentAt: iso(p.reviewRequestedAt ?? p.updatedAt) ?? '', scheduledAt: iso(p.scheduledAt) ?? '' }));
    f.lowReviews = reviews.map((r: Row) => ({ id: r.id, stars: Number(r.starRating) || 1, name: r.reviewerName ?? null, text: r.comment ?? null, at: iso(r.reviewCreatedAt ?? r.createdAt) }));
    // Waiting = the customer wrote after a person last read it.
    const waiting = threads.filter((t: Row) => !t.readAt || new Date(t.readAt) < new Date(t.lastCustomerAt));
    f.threads = [
      ...waiting.map((t: Row) => ({ id: t.id, name: t.senderName ?? null, text: t.lastText ?? null, at: iso(t.lastCustomerAt), followUp: false, note: null })),
      ...follow.filter((t: Row) => !waiting.some((w: Row) => w.id === t.id))
        .map((t: Row) => ({ id: t.id, name: t.senderName ?? null, text: null, at: iso(t.followUpAt), followUp: true, note: t.followUpNote ?? null })),
    ];
    f.stock = typeof stock === 'number' ? stock : null;
    f.planned14 = Number(planned) || 0;
    const tasks = Array.isArray(taskRow?.value) ? taskRow.value : [];
    f.tasks = tasks.filter((t: Row) => t && t.id && t.status !== 'done')
      .map((t: Row) => ({ id: String(t.id), title: String(t.title ?? ''), due: t.due ? String(t.due).slice(0, 10) : null, owner: String(t.owner ?? '') }))
      .slice(0, 30);
    if (withSteps) {
      // The rollout as the report shows it; the first three steps not done yet.
      const v: Row = await this.growth.build(tenantId, null, now).catch(() => null);
      const steps = Array.isArray(v?.rollout) ? v.rollout : [];
      f.steps = steps.filter((s: Row) => s && s.status !== 'done').slice(0, 3)
        .map((s: Row) => ({ key: String(s.key), name: String(s.name ?? ''), work: String(s.work ?? ''), when: String(s.when ?? ''), status: String(s.status ?? 'todo') }));
    }
    return f;
  }

  private async doneOf(tenantId: string, now: Date): Promise<Record<string, string>> {
    const row: Row = await this.db.setting.findUnique({ where: { tenantId_key: { tenantId, key: TODAY_DONE_KEY } } }).catch(() => null);
    return cleanDone(row?.value, now);
  }

  /** "Hôm nay" for the salon in scope. */
  async forSalon(user: AuthenticatedUser, now = new Date()) {
    const tenantId = this.scope(user);
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true, name: true } });
    if (!t) throw new NotFoundException('Salon not found');
    const tz = t.timezone || 'UTC';
    const [facts, done] = await Promise.all([this.factsFor(tenantId, now, true), this.doneOf(tenantId, now)]);
    const items = buildToday(facts, now, tz, done);
    return { salon: t.name, tz, at: now.toISOString(), items, counts: countToday(items), stock: facts.stock, planned14: facts.planned14 };
  }

  /** Tick one item off. A rollout step is marked done in the rollout itself. */
  async markDone(user: AuthenticatedUser, body: { key?: unknown; stepKey?: unknown }, now = new Date()) {
    const tenantId = this.scope(user);
    const key = String(body?.key ?? '').slice(0, 600);
    if (!key) throw new BadRequestException('Thiếu việc cần đánh dấu.');
    if (body?.stepKey) await this.growth.markStep(user, String(body.stepKey), { status: 'done' });
    const done = { ...(await this.doneOf(tenantId, now)), [key]: now.toISOString() };
    const value = cleanDone(done, now);
    await this.db.setting.upsert({ where: { tenantId_key: { tenantId, key: TODAY_DONE_KEY } }, create: { tenantId, key: TODAY_DONE_KEY, value }, update: { value } });
    await this.audit?.log({ tenantId, userId: user.userId, action: 'growth.today_done', resourceType: 'setting', resourceId: key.slice(0, 120) }).catch(() => undefined);
    return { ok: true };
  }

  /**
   * "Việc của tôi hôm nay": the salons of my support team (all salons for a
   * Super Admin without a team, or when asked for `all`). Each salon read on
   * its own, with its own id; no rollout here (that needs the whole report).
   */
  async mine(user: AuthenticatedUser, all = false, now = new Date()) {
    const me: Row = user.userId
      ? await this.db.user.findUnique({ where: { id: user.userId }, select: { supportTeam: true, firstName: true } }).catch(() => null)
      : null;
    const team = cleanTeam(me?.supportTeam) || null;
    const everyone = all || (!team && user.role === UserRole.SUPER_ADMIN);
    const where: Row = { deletedAt: null, status: { notIn: ['CANCELLED', 'SUSPENDED'] } };
    if (!everyone) where.supportTeam = team; // no team → the salons no team owns yet
    const salons: Row[] = await this.db.tenant.findMany({
      where, select: { id: true, name: true, slug: true, timezone: true, businessType: true, market: true }, orderBy: { name: 'asc' }, take: 400, // rt710: was 80 — with more salons than that the last ones of the alphabet were never on the list
    }).catch(() => []);
    const ind: Row[] = salons.length ? await this.db.setting.findMany({ where: { tenantId: { in: salons.map((s) => s.id) }, key: INDUSTRY_KEY }, select: { tenantId: true, value: true } }).catch(() => []) : [];
    const indOf = new Map(ind.map((r) => [r.tenantId, r.value]));
    const tradeOf = (s: Row) => industryDef(resolveIndustry(indOf.get(s.id), s.businessType))?.vi ?? null;
    const rows: { tenantId: string; salon: string; trade: string | null; market: string | null; items: TodayItem[] }[] = [];
    for (let i = 0; i < salons.length; i += 8) {
      const batch = await Promise.all(salons.slice(i, i + 8).map(async (s) => {
        const tz = s.timezone || 'UTC';
        const [facts, done] = await Promise.all([this.factsFor(s.id, now, false), this.doneOf(s.id, now)]);
        return { tenantId: s.id, salon: s.name, trade: tradeOf(s), market: s.market ?? null, items: buildToday(facts, now, tz, done) };
      }));
      rows.push(...batch);
    }
    const flat = sortToday(rows.flatMap((r) => r.items.map((it) => ({ ...it, tenantId: r.tenantId, salon: r.salon, trade: r.trade, market: r.market }))));
    return {
      who: me?.firstName ?? null, team, everyone, at: now.toISOString(),
      salons: rows.length, idle: rows.filter((r) => r.items.length === 0).length,
      counts: countToday(flat), urgentSalons: new Set(flat.filter((x) => x.level === 'now').map((x) => x.tenantId)).size,
      items: flat.slice(0, 1000),
    };
  }

}

function iso(d: unknown): string | null {
  if (!d) return null;
  const t = new Date(d as string);
  return Number.isFinite(t.getTime()) ? t.toISOString() : null;
}
