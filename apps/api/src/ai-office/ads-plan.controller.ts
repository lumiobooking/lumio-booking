import { Body, Controller, Get, HttpCode, Injectable, Logger, OnModuleDestroy, OnModuleInit, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { AdsPlanService } from './ads-plan.service';

/**
 * rt363: Khoa's ad plans (Meta Marketing API). Behind the AI office switch.
 * Tenant from the token only. Owner approves, starts and stops; a manager may
 * draft. See ads-plan.ts for the rails.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office/ad-plans')
export class AdsPlanController {
  constructor(private readonly svc: AdsPlanService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) { return this.svc.list(user); }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.create(user, body ?? {}); }

  /** rt405: the analyst's first plan from the salon's own facts. Saves nothing. */
  @Post('suggest')
  @HttpCode(200)
  suggest(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.suggest(user, body ?? {}); }

  /** rt406: one press approves this budget and this plan (owner only). */
  @Post('quick')
  @HttpCode(200)
  quick(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.quick(user, body ?? {}); }

  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.update(user, id, body ?? {}); }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.approve(user, id); }

  @Post(':id/launch')
  @HttpCode(200)
  launch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.launch(user, id); }

  @Post(':id/stop')
  @HttpCode(200)
  stop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.stop(user, id); }
}

/** The overspend rail, every 6 hours. Only ever pauses. */
@Injectable()
export class AdsGuardScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AdsGuardScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly svc: AdsPlanService) {}
  onModuleInit() {
    if (process.env.META_ADS_WRITE_ENABLED !== 'true') return;
    this.timer = setInterval(() => void this.svc.guard().then((n) => n && this.log.warn(`paused ${n} overspending plan(s)`)).catch(() => undefined), 6 * 3600 * 1000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
