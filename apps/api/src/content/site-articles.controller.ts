import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { ApiKeyGuard } from '../common/guards/api-key.guard';
import { ApiTenantId } from '../common/decorators/api-tenant.decorator';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { SiteArticlesService } from './site-articles.service';

/** rt413 — "Bài viết website": the owner's screen. A manager reads; only the owner changes. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/site-articles')
export class SiteArticlesController {
  constructor(private readonly svc: SiteArticlesService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser, @Query('week') week?: string) { return this.svc.view(user, week); }

  @Post('settings')
  @HttpCode(200)
  settings(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.saveSettings(user, body); }

  @Post('write')
  @HttpCode(200)
  @RateLimit(12, 60 * 60_000)
  write(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.writeNow(user, body ?? {}); }

  /** rt425: drop everything not yet on the website and plan again (optionally in another language). */
  @Post('plan/reset')
  @HttpCode(200)
  @RateLimit(4, 60 * 60_000)
  resetPlan(@CurrentUser() user: AuthenticatedUser, @Body() body: { lang?: unknown }) { return this.svc.resetPlan(user, body?.lang); }

  /** rt415 — the month's keywords: the AI proposes, the owner edits. */
  @Post('plan/generate')
  @HttpCode(200)
  @RateLimit(6, 60 * 60_000)
  makePlan(@CurrentUser() user: AuthenticatedUser) { return this.svc.makePlan(user); }

  /** rt418 — a business with no price list in Lumio (an agency, a marketing-only client) describes itself once. */
  @Post('brief')
  @HttpCode(200)
  brief(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.saveBrief(user, body ?? {}); }

  /** rt420 — the researched industry keyword list, pasted in (cluster, keyword). */
  @Post('industry')
  @HttpCode(200)
  industry(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.saveIndustry(user, body ?? {}); }

  @Post('plan')
  @HttpCode(200)
  savePlan(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.savePlan(user, body ?? {}); }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.get(user, id); }

  @Post(':id/edit')
  @HttpCode(200)
  edit(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: unknown) { return this.svc.edit(user, id, body); }

  @Post(':id/topic')
  @HttpCode(200)
  topic(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { topic?: unknown }) { return this.svc.retopic(user, id, body?.topic); }

  @Post(':id/rewrite')
  @HttpCode(200)
  @RateLimit(12, 60 * 60_000)
  rewrite(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.rewrite(user, id); }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { now?: unknown }) { return this.svc.approve(user, id, body?.now === true); }

  @Post(':id/drop')
  @HttpCode(200)
  drop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.drop(user, id); }
}

/** The Lumio plugin on the salon's WordPress site. The salon is the API key's salon — never a value the caller sends. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('public/site-articles')
export class SiteArticlesPluginController {
  constructor(private readonly svc: SiteArticlesService) {}

  @Post('hello')
  @HttpCode(200)
  hello(@ApiTenantId() tenantId: string, @Body() body: Record<string, unknown>) { return this.svc.hello(tenantId, body ?? {}); }

  @Get('due')
  due(@ApiTenantId() tenantId: string) { return this.svc.due(tenantId); }

  @Post(':id/result')
  @HttpCode(200)
  result(@ApiTenantId() tenantId: string, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.result(tenantId, id, body ?? {}); }
}
