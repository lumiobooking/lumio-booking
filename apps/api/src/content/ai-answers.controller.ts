import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { AiAnswersService } from './ai-answers.service';

/** rt412 — "Được AI giới thiệu": the salon's questions and answers, and its profile links. Owner changes; a manager reads. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/ai-answers')
export class AiAnswersController {
  constructor(private readonly svc: AiAnswersService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Post()
  @HttpCode(200)
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.save(user, body ?? {}); }

  @Post('suggest')
  @HttpCode(200)
  @RateLimit(6, 60 * 60_000)
  suggest(@CurrentUser() user: AuthenticatedUser) { return this.svc.suggest(user); }
}
