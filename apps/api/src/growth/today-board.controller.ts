import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { TeamOnlyGuard } from './team-only.guard';
import { TodayBoardService } from './today-board.service';
import { ApprovalWatchService } from './approval-watch.service';

/** rt530 — "Hôm nay" for the salon in scope. Lumio team only, like the plan & report. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(TeamOnlyGuard)
@Controller('growth/today')
export class TodayBoardController {
  constructor(private readonly svc: TodayBoardService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.forSalon(user); }

  /** Tick an item off (a rollout step is marked done in the rollout too). */
  @Post('done')
  @HttpCode(200)
  done(@CurrentUser() user: AuthenticatedUser, @Body() body: { key?: string; stepKey?: string }) { return this.svc.markDone(user, body ?? {}); }
}

/**
 * rt530 — "Việc của tôi hôm nay": the same list across every salon of my team,
 * read from the agency (no salon session). Lumio employees and Super Admin only.
 */
@Roles('SUPPORT' as UserRole, UserRole.SUPER_ADMIN)
@Controller('support/my-day')
export class MyDayController {
  constructor(private readonly svc: TodayBoardService, private readonly watch: ApprovalWatchService) {}

  /** rt710: posts of my team's salons that are coming up (or went by) without an approval */
  @Get('approvals')
  approvals(@CurrentUser() user: AuthenticatedUser) { return this.watch.mine(user); }

  @Get()
  view(@CurrentUser() user: AuthenticatedUser, @Query('all') all?: string) { return this.svc.mine(user, all === '1'); }
}
