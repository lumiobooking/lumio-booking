import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { canOpenInbox } from './chat-turns.service';

/** A route a staff member may call even with the Inbox closed (it tells the app whether to show it). */
export const INBOX_OPEN_KEY = 'inbox:any-staff';
export const AnyStaffMayAsk = () => SetMetadata(INBOX_OPEN_KEY, true);

/**
 * rt265 — the server keeps the Inbox closed to a staff login the owner did not
 * give it ("Xem tin nhắn" unticked), not just the menu. Owners and Lumio
 * support pass; a staff member passes only by canOpenInbox — their own list,
 * else their role's preset, else being ticked in the Chia turn list. Each
 * check reads this person's own salon only.
 */
@Injectable()
export class InboxAccessGuard implements CanActivate {
  private readonly listed = new Map<string, { at: number; ids: string[] }>();

  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(INBOX_OPEN_KEY, [ctx.getHandler(), ctx.getClass()])) return true;
    const user = ctx.switchToHttp().getRequest().user as (AuthenticatedUser & { staffCaps?: unknown; supportSession?: boolean }) | undefined;
    if (!user || String(user.role) !== 'STAFF' || user.supportSession) return true;
    const own = Array.isArray(user.staffCaps);
    const role = String(user.staffRole ?? '');
    let isListed = false;
    if (!own && !['CHAT', 'RECEPTIONIST', 'MANAGER'].includes(role) && user.tenantId) isListed = (await this.agentIds(user.tenantId)).includes(user.userId);
    if (canOpenInbox('STAFF', role, own ? user.staffCaps : null, isListed)) return true;
    throw new ForbiddenException('Chủ tiệm chưa cho tài khoản này xem tin nhắn khách. / The owner has not given this account the Inbox.');
  }

  private async agentIds(tenantId: string): Promise<string[]> {
    const hit = this.listed.get(tenantId);
    if (hit && Date.now() - hit.at < 60_000) return hit.ids;
    const c = await this.prisma.messengerConnection.findUnique({ where: { tenantId }, select: { chatAgentIds: true } as never }).catch(() => null) as { chatAgentIds?: unknown } | null;
    const ids = Array.isArray(c?.chatAgentIds) ? (c!.chatAgentIds as unknown[]).map(String) : [];
    this.listed.set(tenantId, { at: Date.now(), ids });
    if (this.listed.size > 2000) this.listed.clear();
    return ids;
  }
}
