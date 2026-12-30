import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { TeamOnlyGuard } from '../growth/team-only.guard';
import { ShopStartService } from './shop-start.service';

/** rt746 — "Bắt đầu vận hành" for the shop in the token. Lumio team only. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(TeamOnlyGuard)
@Controller('content/shop-start')
export class ShopStartController {
  constructor(private readonly svc: ShopStartService) {}
  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }
  @Post()
  @HttpCode(200)
  begin(@CurrentUser() user: AuthenticatedUser, @Body() body: { week?: unknown }) { return this.svc.begin(user, body ?? {}); }
  @Post('off')
  @HttpCode(200)
  off(@CurrentUser() user: AuthenticatedUser, @Body() body: { off?: unknown }) { return this.svc.setOff(user, body?.off); }
}

/** The agency page: my team's shops nobody has started yet. Platform staff only. */
@Roles('SUPPORT' as UserRole, UserRole.SUPER_ADMIN)
@Controller('support/shop-start')
export class ShopStartListController {
  constructor(private readonly svc: ShopStartService) {}
  @Get()
  waiting(@CurrentUser() user: AuthenticatedUser) { return this.svc.waiting(user); }
  @Post(':id/off')
  @HttpCode(200)
  off(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.setOffFor(user, id); }
}
