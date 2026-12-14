import { Body, Controller, Get, Header, Headers, HttpCode, Param, Post, StreamableFile, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RateLimit } from '../common/security/rate-limit.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { AdsRunService } from './ads-run.service';

/**
 * rt404: the OWNER's side of an AI build in their own browser. Tenant from the
 * signed-in user only; owner only. Rules: ads-run.ts.
 */
@Roles(UserRole.SALON_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/ad-runs')
export class AdsRunController {
  constructor(private readonly svc: AdsRunService) {}

  @Get()
  latest(@CurrentUser() user: AuthenticatedUser) { return this.svc.latest(user); }

  @Post()
  start(@CurrentUser() user: AuthenticatedUser, @Body() body: { planId?: string; kind?: string }) { return this.svc.start(user, String(body?.planId ?? ''), body?.kind); }

  /** rt406: the computers linked to this salon, and unlinking one. */
  @Get('links')
  links(@CurrentUser() user: AuthenticatedUser) { return this.svc.links(user); }

  /** rt409: the owner's switch for one automatic, read-only reading a day. */
  @Get('daily-read')
  dailyRead(@CurrentUser() user: AuthenticatedUser) { return this.svc.dailyRead(user); }

  @Post('daily-read')
  @HttpCode(200)
  setDailyRead(@CurrentUser() user: AuthenticatedUser, @Body() body: { on?: unknown }) { return this.svc.setDailyRead(user, body?.on); }

  @Post('links/:id/revoke')
  @HttpCode(200)
  unlink(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.unlink(user, id); }

  @Get(':id/frames')
  frames(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.frames(user, id); }

  @Get(':id/frames/:n')
  @Header('content-type', 'image/jpeg')
  @Header('cache-control', 'private, max-age=3600')
  async frame(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Param('n') n: string) { return new StreamableFile(await this.svc.frame(user, id, Number(n))); }

  @Get(':id')
  view(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.view(user, id); }

  @Post(':id/stop')
  @HttpCode(200)
  stop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.stop(user, id); }
}

/**
 * rt404: the HELPER's side. No Lumio login: a pairing code the owner typed buys
 * a token for exactly one run, and that token is the only thing these routes
 * accept. The salon is read from the run, never from the request.
 */
@Public()
@Controller('ads-helper')
export class AdsHelperController {
  constructor(private readonly svc: AdsRunService) {}

  // A code is 8 characters from 31: guessing needs far more tries than this allows.
  @RateLimit(10, 60_000)
  @Post('pair')
  @HttpCode(200)
  pair(@Body() body: { code?: string; label?: string; remember?: boolean }) { return this.svc.pair(body?.code, body?.label, body?.remember !== false); }

  /** rt406: a linked computer asks for a run the owner just started. */
  @RateLimit(30, 60_000)
  @Post('claim')
  @HttpCode(200)
  claim(@Headers('authorization') auth: string | undefined) { return this.svc.claim(String(auth ?? '').replace(/^Bearer\s+/i, '')); }

  @RateLimit(120, 60_000)
  @Post('frame')
  @HttpCode(200)
  frame(@Headers('authorization') auth: string | undefined, @Body() body: { jpeg?: string; note?: string }) { return this.svc.addFrame(String(auth ?? '').replace(/^Bearer\s+/i, ''), body ?? {}); }

  @RateLimit(10, 60_000)
  @Post('image')
  @HttpCode(200)
  image(@Headers('authorization') auth: string | undefined) { return this.svc.planImage(String(auth ?? '').replace(/^Bearer\s+/i, '')); }

  @RateLimit(90, 60_000)
  @Post('tick')
  @HttpCode(200)
  tick(@Headers('authorization') auth: string | undefined, @Body() body: Record<string, unknown>) {
    return this.svc.tick(String(auth ?? '').replace(/^Bearer\s+/i, ''), body ?? {});
  }
}
