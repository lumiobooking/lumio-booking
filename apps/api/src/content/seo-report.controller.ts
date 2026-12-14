import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { UseGuards } from '@nestjs/common';
import { RateLimit } from '../common/security/rate-limit.guard';
import { SeoReportService } from './seo-report.service';
import { GoogleSetupService } from './google-setup.service';

/** rt416 — "Báo cáo SEO": the owner's screen. Only the owner changes anything. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/seo-report')
export class SeoReportController {
  constructor(private readonly svc: SeoReportService, private readonly gs: GoogleSetupService) {}

  /** rt423: connecting the site to Search Console and GA4 by itself. */
  @Get('google')
  google(@CurrentUser() user: AuthenticatedUser) { return this.gs.view(user); }

  @Post('google/run')
  @HttpCode(200)
  @RateLimit(6, 60 * 60_000)
  googleRun(@CurrentUser() user: AuthenticatedUser) { return this.gs.runNow(user); }

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Post('refresh')
  @HttpCode(200)
  @RateLimit(10, 60 * 60_000)
  refresh(@CurrentUser() user: AuthenticatedUser) { return this.svc.refresh(user); }

  @Post('settings')
  @HttpCode(200)
  @RateLimit(20, 60 * 60_000)
  settings(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.saveSettings(user, body ?? {}); }

  @Post('link')
  @HttpCode(200)
  link(@CurrentUser() user: AuthenticatedUser, @Body() body: { on?: unknown }) { return this.svc.link(user, body?.on !== false); }

  @Post('checklist/:id')
  @HttpCode(200)
  setStd(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.setStd(user, id, body ?? {}); }

  @Post('log')
  @HttpCode(200)
  addLog(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.addLog(user, body ?? {}); }

  @Post('log/:id')
  @HttpCode(200)
  setLog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.setLog(user, id, body ?? {}); }
}

/** The report link: no login, the token is the credential; a guessing attack hits the rate limit. */
@Public()
@Controller('public/seo-report')
export class SeoReportPublicController {
  constructor(private readonly svc: SeoReportService) {}

  @Get(':token')
  @RateLimit(60, 10 * 60_000)
  report(@Param('token') token: string) { return this.svc.publicReport(token); }
}
