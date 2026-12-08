import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { SUPPORT_ROLE } from '../support/support.service';
import { AutopilotService } from './autopilot.service';

/**
 * rt360: Lumio's spot check of autopilot posts — step 6 of the autopilot.
 * Platform staff only (Lumio support accounts and Super Admin): a salon's own
 * login never reaches this, and the queue carries no customer data, only the
 * posts themselves and the salon's name.
 */
@Controller('support/autopilot-qa')
export class AutopilotQaController {
  constructor(private readonly svc: AutopilotService) {}

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get()
  queue(@Query('limit') limit?: string) { return this.svc.qaQueue(Number(limit) || 60); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post(':id')
  @HttpCode(200)
  decide(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { ok?: unknown; note?: unknown }) {
    return this.svc.qaDecide(user, id, body ?? {});
  }
}
