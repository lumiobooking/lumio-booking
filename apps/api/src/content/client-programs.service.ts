import { ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';
import { CLIENT_PROGRAMS_KEY, defaultsFor, programsFor, tradeOf, viewOf, type ClientProgramsConfig } from './client-programs';
import { currencyOf } from './ads-proposal';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

/**
 * rt562 — the client-programs table on the plan link (client-programs.ts).
 * Team side: tenant from the login; only Lumio (Super Admin or a support
 * session) edits it. Public side: tenant from the verified link token only,
 * and only when the team switched it on.
 */
@Injectable()
export class ClientProgramsService {
  constructor(private readonly prisma: PrismaService) {}
  private get db(): Row { return this.prisma as Row; }

  private async shop(tenantId: string): Promise<{ trade: string; vnd: boolean }> {
    const t: Row = await this.db.tenant.findUnique({ where: { id: tenantId }, select: { market: true, businessType: true } }).catch(() => null);
    const ind: Row = await this.db.setting.findFirst({ where: { tenantId, key: 'industry' }, select: { value: true } }).catch(() => null);
    return { trade: tradeOf(ind?.value, t?.businessType), vnd: currencyOf(String(t?.market ?? '').toUpperCase()) === 'VND' };
  }

  async configOf(tenantId: string): Promise<ClientProgramsConfig> {
    const row: Row = await this.db.setting.findFirst({ where: { tenantId, key: CLIENT_PROGRAMS_KEY }, select: { value: true } }).catch(() => null);
    const s = await this.shop(tenantId);
    return programsFor(row?.value ?? null, s.trade, s.vnd);
  }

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
    const s = await this.shop(tenantId);
    return { config: await this.configOf(tenantId), trade: s.trade, canEdit: this.isTeam(user) };
  }

  async saveForUser(user: AuthenticatedUser, body: unknown) {
    if (!this.isTeam(user)) throw new ForbiddenException('Chỉ đội Lumio soạn chương trình cho khách.');
    const tenantId = this.tenantOf(user);
    const s = await this.shop(tenantId);
    const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    // "Khôi phục mẫu theo ngành": the trade's default rows, keeping the switch as it is.
    const input = o.reset === true ? { ...o, rows: defaultsFor(s.trade, s.vnd), trade: s.trade } : o;
    const next = programsFor({ ...input, updatedAt: new Date().toISOString(), updatedBy: user.email ?? user.userId ?? null }, s.trade, s.vnd);
    await this.db.setting.upsert({
      where: { tenantId_key: { tenantId, key: CLIENT_PROGRAMS_KEY } },
      create: { tenantId, key: CLIENT_PROGRAMS_KEY, value: next as never },
      update: { value: next as never },
    });
    try {
      await this.db.auditLog?.create({ data: { tenantId, userId: user.userId, action: 'client_programs.saved', resourceType: 'client_programs', metadata: { enabled: next.enabled, rows: next.rows.length } } });
    } catch { /* best effort */ }
    return { config: next, trade: s.trade, canEdit: true };
  }

  /** The link: nothing unless the team switched it on. */
  async viewForLink(tenantId: string) {
    return { programs: viewOf(await this.configOf(tenantId)) };
  }
}
