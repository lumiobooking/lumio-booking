import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { PostReviewService } from './post-review.service';
import { PlanPinGuard } from './plan-pin.guard';
import { ClientEvalService } from './client-eval.service';
import { SeoReportService } from './seo-report.service';
import { GrowthService } from '../growth/growth.service';
import { VisibilityService } from '../growth/visibility.service';

/** rt421 — "Đánh giá & kế hoạch": written inside the salon's account (its owner, or Lumio's staff in a support session). */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/client-eval')
export class ClientEvalController {
  constructor(private readonly svc: ClientEvalService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Post('notes')
  @HttpCode(200)
  notes(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.saveNotes(user, body ?? {}); }

  @Post('rewrite')
  @HttpCode(200)
  @RateLimit(15, 60 * 60_000)
  rewrite(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.rewrite(user, body ?? {}); }

  @Post('draft')
  @HttpCode(200)
  draft(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.saveDraft(user, body ?? {}); }

  @Post('publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthenticatedUser) { return this.svc.publish(user); }

  @Post('unpublish')
  @HttpCode(200)
  unpublish(@CurrentUser() user: AuthenticatedUser) { return this.svc.unpublish(user); }
}

/**
 * The client's plan link also carries the assessment and the results report.
 * Same door as the rest of the link: the token is the credential, resolved on
 * every call to the one salon it belongs to.
 */
@Public()
@UseGuards(PlanPinGuard)
@Controller('public/review')
export class ClientEvalLinkController {
  constructor(private readonly review: PostReviewService, private readonly evals: ClientEvalService, private readonly report: SeoReportService, private readonly growth: GrowthService, private readonly vis: VisibilityService) {}

  private async tenantOf(token: string): Promise<string> {
    const tenantId = await this.review.resolveToken(String(token ?? ''));
    if (!tenantId) throw new NotFoundException('Link không còn hiệu lực. Nhắn đội Lumio để nhận link mới nhé.');
    return tenantId;
  }

  // Three path segments on purpose: `public/review/:slug/:staffId` (the staff review page, reviews.controller) owns every two-segment path here.
  @Get(':token/eval/view')
  @RateLimit(60, 60_000)
  async evalOf(@Param('token') token: string) { return this.evals.forLink(await this.tenantOf(token)); }

  @Get(':token/report/view')
  @RateLimit(30, 60_000)
  async reportOf(@Param('token') token: string) { return this.report.forLink(await this.tenantOf(token)); }

  /** rt430 — the growth book, read-only, through the same token. */
  @Get(':token/growth/view')
  @RateLimit(30, 60_000)
  async growthOf(@Param('token') token: string, @Query('month') month?: string) { return this.growth.forLink(await this.tenantOf(token), month ?? null); }

  /** rt480 — the owner agrees to the 90-day plan. The token is the credential; it resolves to one salon. */
  @Post(':token/growth/plan/approve')
  @HttpCode(200)
  @RateLimit(10, 60 * 60_000)
  async approvePlan(@Param('token') token: string, @Body() body: Record<string, unknown>) { return this.growth.approvePlan(await this.tenantOf(token), body?.name); }

  /** rt447 — Google Maps position and AI mentions, read-only (measuring stays with the salon and Lumio). */
  @Get(':token/growth/visibility')
  @RateLimit(30, 60_000)
  async visibilityOf(@Param('token') token: string) { return this.vis.view(await this.tenantOf(token)); }
}
