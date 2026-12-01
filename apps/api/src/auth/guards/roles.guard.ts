import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/tenant/tenant-context';

/**
 * rt258 — deleting is the owner's job. A staff login (manager, receptionist,
 * technician, waiter…) may not DELETE anything, whatever its capabilities,
 * except taking a line off a bill or ticket that is still open, cancelling its
 * own time-off request and dropping a bill it parked. Those edit work in
 * progress; they do not erase a record. Route templates without the /api prefix.
 */
export const STAFF_DELETE_ALLOWED = new Set<string>([
  '/walkins/:id/services/:lineId',
  '/my-chair/:id/services/:lineId',
  '/restaurant/checks/:id/lines/:lineId',
  '/time-off/me/:id',
  '/pos/held/:id',
]);

export function staffMayDelete(routePath: string | undefined | null): boolean {
  const p = String(routePath ?? '').replace(/^\/api(?=\/)/, '').replace(/\/+$/, '');
  return STAFF_DELETE_ALLOWED.has(p);
}

/**
 * Role-based access control. Reads the @Roles() metadata and rejects the
 * request if the authenticated user's role is not allowed. Registered as an
 * APP_GUARD (runs after JwtAuthGuard).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest();
    const user = req?.user as AuthenticatedUser | undefined;
    // rt258: only the owner (or Lumio) deletes. Checked before @Roles so no route can forget it.
    if (user?.role === UserRole.STAFF && String(req?.method ?? '').toUpperCase() === 'DELETE' && !staffMayDelete(req?.route?.path)) {
      throw new ForbiddenException('Chỉ chủ tiệm (admin) mới được xoá. · Only the salon owner can delete.');
    }

    // No @Roles() on the route -> any authenticated user passes.
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    if (!user || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Insufficient role for this action');
    }
    return true;
  }
}
