import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { loadPromos } from '../promotions/promo-read';
import { cleanTeam } from '../support/support-teams';
import { DIGEST_AHEAD_H, HOUR, MISSED_H, cleanState, watch, type WatchPost } from './approval-watch';

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
export const WATCH_KEY = 'approval_watch';

/**
 * rt710 — tells the LUMIO TEAM about posts coming up that nobody has approved (approval-watch says what and when). It
 * reads across salons, as the publishing sweep does, and speaks only to Lumio accounts (PushService.sendToTeam): no
 * salon and no end customer is ever sent another salon's name. Reads and pushes only — it never publishes, approves or
 * changes a post. No AI call. APPROVAL_WATCH=false turns the messages off; the list on the agency page stays.
 */
@Injectable()
export class ApprovalWatchService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ApprovalWatchService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly prisma: PrismaService, @Optional() private readonly push?: PushService) {}
  private get db(): Row { return this.prisma as Row; }

  onModuleInit() {
    const on = process.env.APPROVAL_WATCH ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 10 * 60 * 1000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Unapproved posts of working salons between two moments: drafts, and the autopilot's posts still waiting for their yes. */
  private async unapproved(from: Date, to: Date, where: Row = {}): Promise<Row[]> {
    const salons: Row[] = await this.db.tenant.findMany({ where: { deletedAt: null, status: { notIn: ['CANCELLED', 'SUSPENDED'] }, ...where }, select: { id: true, name: true, timezone: true }, take: 2000 });
    const of = new Map(salons.map((s) => [s.id, s])); if (!of.size) return [];
    const rows: Row[] = await this.db.scheduledPost.findMany({
      where: { tenantId: { in: [...of.keys()] }, scheduledAt: { gte: from, lte: to }, OR: [{ status: 'draft' }, { status: 'scheduled', autopilot: true, approvedAt: null }] },
      orderBy: { scheduledAt: 'asc' }, take: 1000, select: { id: true, tenantId: true, scheduledAt: true, message: true, status: true, designState: true, media: true, heldAt: true, designSpec: true },
    });
    // rt711: a promotion's posts wait for the owner's yes, not for the team's "Duyệt" — they are not listed until it runs
    const pid = (r: Row) => (r.designSpec as { promo?: { id?: unknown } } | null)?.promo?.id;
    const held = new Set<string>();
    for (const t of new Set<string>(rows.filter((r) => r.status === 'draft' && pid(r)).map((r) => String(r.tenantId)))) for (const x of (await loadPromos(this.prisma, t)).runs) if (x.status !== 'running') held.add(x.id);
    return rows.filter((r) => of.has(r.tenantId) && !held.has(String(pid(r) ?? ''))).map(({ designSpec: _d, ...r }) => ({ ...r, salon: of.get(r.tenantId)!.name, tz: of.get(r.tenantId)!.timezone || 'UTC' }));
  }

  async tick(now = new Date()): Promise<number> {
    if (this.running || !this.push) return 0;
    this.running = true;
    try {
      const rows = await this.unapproved(new Date(now.getTime() - MISSED_H * HOUR), new Date(now.getTime() + DIGEST_AHEAD_H * HOUR));
      const saved: Row = await this.db.platformConfig.findUnique({ where: { key: WATCH_KEY } });
      let was: unknown = {}; try { was = saved?.value ? JSON.parse(String(saved.value)) : {}; } catch { was = {}; }
      const posts: WatchPost[] = rows.map((r) => ({ id: r.id, tenantId: r.tenantId, salon: r.salon, scheduledAt: new Date(r.scheduledAt) }));
      const { messages, state } = watch(posts, cleanState(was), now);
      const value = JSON.stringify(state);
      // remembered BEFORE it is sent: a message lost once is better than the same one every ten minutes
      if (value !== String(saved?.value ?? '')) await this.db.platformConfig.upsert({ where: { key: WATCH_KEY }, create: { key: WATCH_KEY, value }, update: { value } });
      for (const m of messages) await this.push.sendToTeam({ title: m.title, body: m.body, url: '/agency', tag: `approve-${m.kind}` });
      return messages.length;
    } catch (e) { this.log.warn(`approval watch: ${e instanceof Error ? e.message : e}`); return 0; }
    finally { this.running = false; }
  }

  /** The list on the agency page: my team's salons (every salon for a Super Admin without a team), soonest first. */
  async mine(user: AuthenticatedUser, now = new Date()) {
    const me: Row = user.userId ? await this.db.user.findUnique({ where: { id: user.userId }, select: { supportTeam: true } }).catch(() => null) : null;
    const team = cleanTeam(me?.supportTeam) || null;
    const rows = await this.unapproved(new Date(now.getTime() - 3 * 24 * HOUR), new Date(now.getTime() + DIGEST_AHEAD_H * HOUR), !team && user.role === UserRole.SUPER_ADMIN ? {} : { supportTeam: team });
    return {
      at: now.toISOString(),
      items: rows.map((r) => {
        const has = Array.isArray(r.media) && r.media.length > 0;
        return {
          id: String(r.id), tenantId: String(r.tenantId), salon: String(r.salon), tz: String(r.tz), scheduledAt: new Date(r.scheduledAt).toISOString(),
          text: String(r.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 90),
          state: new Date(r.scheduledAt).getTime() <= now.getTime() ? 'missed' : r.designState === 'todo' ? 'designing' : !has ? 'nopic' : 'ready',
        };
      }),
    };
  }
}
