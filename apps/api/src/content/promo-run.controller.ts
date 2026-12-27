import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { PromoRunService } from './promo-run.service';

/** rt711 — "Chạy khuyến mãi". The salon comes from the login; who may do what is checked in the service. */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('marketing')
@Controller('content/promo-run')
export class PromoRunController {
  constructor(private readonly promos: PromoRunService) {}
  @Get() state(@CurrentUser() user: AuthenticatedUser) { return this.promos.state(user); }
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.promos.create(user, body); }
  @Post(':id/post/:n') makePost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Param('n') n: string) { return this.promos.makePost(user, id, Number(n)); }
  @Post(':id/send') send(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.promos.send(user, id); }
  @Post(':id/reopen') reopen(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.promos.reopen(user, id); }
  @Post(':id/agree') agree(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.promos.agree(user, id); }
  @Post(':id/stop') stop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.promos.stop(user, id); }
}

/** The owner's link. No login: the code is the credential, and it opens one promotion of one salon. */
@Public()
@Controller('public/promo')
export class PromoRunPublicController {
  constructor(private readonly promos: PromoRunService) {}
  @Get(':code') @RateLimit(60, 60_000) view(@Param('code') code: string) { return this.promos.publicView(String(code ?? '')); }
  @Post(':code/agree') @RateLimit(10, 60_000) agree(@Param('code') code: string) { return this.promos.publicAgree(String(code ?? '')); }
  @Post(':code/change') @RateLimit(10, 60_000) change(@Param('code') code: string, @Body() body: { note?: unknown }) { return this.promos.publicChange(String(code ?? ''), body?.note); }
}
