import { Body, Controller, Get, HttpCode, Ip, Param, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { RolloutService } from './rollout.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** rt755 — "Triển khai cho khách" on the agency page. Platform staff only; the service narrows each call to the viewer's own shops, and keeps the boss's buttons for a Super Admin. */
@Roles('SUPPORT' as UserRole, UserRole.SUPER_ADMIN)
@Controller('support/rollout')
export class RolloutController {
  constructor(private readonly svc: RolloutService) {}
  @Get('board') board(@CurrentUser() u: AuthenticatedUser, @Query('day') day?: string) { return this.svc.board(u, day); }
  @Get('mine') mine(@CurrentUser() u: AuthenticatedUser) { return this.svc.mine(u); }
  @Post('spread') @HttpCode(200) spread(@CurrentUser() u: AuthenticatedUser, @Body() b: any) { return this.svc.spreadAll(u, b?.userIds); }
  @Post('target') @HttpCode(200) target(@CurrentUser() u: AuthenticatedUser, @Body() b: any) { return this.svc.setTarget(u, b?.target); }
  @Get('shops/:tenantId') one(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string) { return this.svc.one(u, id); }
  @Post('shops/:tenantId/call') @HttpCode(200) call(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.call(u, id, b); }
  @Post('shops/:tenantId/step') @HttpCode(200) step(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.step(u, id, b); }
  @Post('shops/:tenantId/skip') @HttpCode(200) skip(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.skip(u, id, b); }
  @Post('shops/:tenantId/remind') @HttpCode(200) remind(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string) { return this.svc.remind(u, id); }
  @Post('shops/:tenantId/owner') @HttpCode(200) owner(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.setOwner(u, id, b); }
  @Post('shops/:tenantId/owner/decide') @HttpCode(200) decide(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.decideOwner(u, id, b?.ok); }
  @Post('shops/:tenantId/assign') @HttpCode(200) assign(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.assign(u, id, b?.userId); }
  @Post('shops/:tenantId/settle') @HttpCode(200) settle(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string) { return this.svc.settle(u, id); }
  @Post('shops/:tenantId/off') @HttpCode(200) off(@CurrentUser() u: AuthenticatedUser, @Param('tenantId') id: string, @Body() b: any) { return this.svc.setOff(u, id, b?.off); }
}

/** The owner's page, /confirm/{code}. The link names one shop or nothing; only a code sent to the owner says yes. */
@Public()
@Controller('public/rollout')
export class RolloutPublicController {
  constructor(private readonly svc: RolloutService) {}
  @Get(':code') @RateLimit(40, 60_000) view(@Param('code') c: string) { return this.svc.view(c); }
  @Post(':code/send') @HttpCode(200) @RateLimit(6, 60_000) send(@Param('code') c: string, @Body() b: any, @Ip() ip?: string) { return this.svc.sendCode(c, b, ip); }
  @Post(':code/confirm') @HttpCode(200) @RateLimit(10, 60_000) confirm(@Param('code') c: string, @Body() b: any, @Ip() ip?: string) { return this.svc.confirm(c, b, ip); }
  @Post(':code/change') @HttpCode(200) @RateLimit(6, 60_000) change(@Param('code') c: string, @Body() b: any, @Ip() ip?: string) { return this.svc.change(c, b, ip); }
  @Post(':code/denied') @HttpCode(200) @RateLimit(6, 60_000) denied(@Param('code') c: string, @Ip() ip?: string) { return this.svc.deny(c, ip); }
}
