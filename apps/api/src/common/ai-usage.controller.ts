import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { AiUsageService } from './ai-usage.service';
import { aiEngines, aiFeatures } from './ai-engines';

/**
 * "Why is the balance going down when nobody is using it?" — answered here.
 *
 * Super Admin only, and platform-wide by nature: it names every salon, which
 * is exactly what no salon-scoped screen may ever do.
 */
@Roles(UserRole.SUPER_ADMIN)
@Controller('admin/ai-usage')
export class AiUsageController {
  constructor(private readonly usage: AiUsageService) {}

  /** rt349: every AI engine the platform uses, its models and whether it is switched on. */
  @Get('engines')
  engines() {
    return { engines: aiEngines(), features: aiFeatures() };
  }

  @Get()
  report(@Query('days') days?: string) {
    return this.usage.report(Number(days) || 7);
  }
}
