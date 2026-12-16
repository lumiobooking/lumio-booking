import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { GrowthService } from './growth.service';

/**
 * rt430 — the salon's growth book. Read-only: every number is counted from the
 * salon's own rows, scoped to the signed-in salon (or the salon a Lumio staff
 * member is supporting). Staff of a salon do not see the money.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@Controller('growth')
export class GrowthController {
  constructor(private readonly svc: GrowthService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser, @Query('month') month?: string) { return this.svc.view(user, month ?? null); }
}
