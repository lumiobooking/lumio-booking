import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { capsFor, levelOf } from '../support/support-scope';

/**
 * rt495 — the plan & report document is the Lumio team's working file for a
 * salon: Super Admin, or a Lumio support session (whose level must carry the
 * marketing permission). The salon's own accounts
 * never reach it here; the owner reads it only through the PIN-locked link.
 */
export function isLumioTeam(user: Partial<AuthenticatedUser> | undefined | null): boolean {
  if (!user) return false;
  if (user.role === UserRole.SUPER_ADMIN) return true;
  if (!user.supportSession) return false;
  // A support account sees it only if its level (or custom list) carries marketing.
  return capsFor(levelOf(user.supportLevel ?? null), user.supportCaps ?? null).includes('marketing' as never);
}

@Injectable()
export class TeamOnlyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const user = ctx.switchToHttp().getRequest().user as AuthenticatedUser | undefined;
    if (!isLumioTeam(user)) throw new ForbiddenException('Mục này chỉ dành cho đội Lumio.');
    return true;
  }
}
