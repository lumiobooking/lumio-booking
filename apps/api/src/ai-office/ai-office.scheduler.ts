import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { FeaturePolicyService } from '../feature-policy/feature-policy.service';
import { AuditService } from '../audit/audit.service';
import { AiOfficeService } from './ai-office.service';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';
import { briefPush, briefDue } from './brief-push';

const SENT_KEY = 'ai_office_brief_sent';

/**
 * Thư's 8 a.m. brief, sent (rt335). Every 15 minutes: for each salon whose AI
 * office is open, once its own clock is between 8:00 and 11:00 and it has not
 * had today's brief, push one short note to the salon's OWNER logins only —
 * never a technician's phone — linking to the full brief. A salon whose office
 * is closed gets nothing (every salon until launch). Every read is that
 * salon's own; HOUSEKEEPING_ENABLED=false turns it off.
 */
@Injectable()
export class AiOfficeScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('AiOfficeBrief');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly office: AiOfficeService,
    private readonly policy: FeaturePolicyService,
    private readonly audit: AuditService,
    @Optional() private readonly push?: PushService,
  ) {}

  onModuleInit() {
    const enabled = process.env.HOUSEKEEPING_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (enabled !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 15 * 60 * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick(now = new Date()): Promise<number> {
    if (!this.push || this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const tenants = await this.prisma.tenant.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, timezone: true, market: true, featurePolicy: true },
        take: 5000,
      }).catch(() => []);
      for (const t of tenants) {
        const fp = (t.featurePolicy ?? {}) as Record<string, unknown>;
        if (fp.aiOffice !== 'salon') continue; // cheap first look; the policy decides below
        try {
          const p = await this.policy.resolve(t.id);
          if (p.aiOffice !== 'salon') continue;
          const last = await this.prisma.setting.findUnique({ where: { tenantId_key: { tenantId: t.id, key: SENT_KEY } } }).catch(() => null);
          const due = briefDue(now, t.timezone || 'UTC', (last?.value as { day?: string } | null)?.day ?? null);
          if (!due) continue;
          // Mark first: a crash after the push must not send it twice.
          await this.prisma.setting.upsert({
            where: { tenantId_key: { tenantId: t.id, key: SENT_KEY } },
            update: { value: { day: due } }, create: { tenantId: t.id, key: SENT_KEY, value: { day: due } },
          });
          const owners = await this.prisma.user.findMany({ where: { tenantId: t.id, role: UserRole.SALON_ADMIN }, select: { id: true } }).catch(() => []);
          if (!owners.length) continue;
          const system = { userId: owners[0].id, tenantId: t.id, role: UserRole.SALON_ADMIN, email: '' } as AuthenticatedUser;
          const b = await this.office.brief(system);
          const msg = briefPush(b, true); // owners read the app in Vietnamese
          await this.push.sendToTenant(t.id, { ...msg, url: '/salon/office/brief', tag: `ai-brief-${due}` }, { onlyUserIds: owners.map((o) => o.id) });
          // Khoa's daily look at the ad account, with the brief: findings go to the tray.
          await this.office.adsAlerts(t.id).catch(() => 0);
          await this.audit.log({ tenantId: t.id, userId: null, action: 'ai_office.brief_sent', resourceType: 'ai_office', metadata: { day: due, agent: 'thu' } });
          sent++;
        } catch (e) {
          this.logger.warn(`Brief failed for ${t.id}: ${String(e).slice(0, 140)}`);
        }
      }
    } finally {
      this.running = false;
    }
    if (sent) this.logger.log(`Morning briefs sent: ${sent}`);
    return sent;
  }
}
